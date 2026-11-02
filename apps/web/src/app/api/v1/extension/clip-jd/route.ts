import { NextResponse } from 'next/server';
import { eq, or, sql } from 'drizzle-orm';
import {
  applications,
  canonicalJds,
  checkAndRecordQuota,
  computeHiringVelocityFromCanonical,
  db,
  recomputeUserReadiness,
  vaultBullets,
} from '@placementos/db';
import { extractJdSignals, generateEmbedding } from '@placementos/ai';
import {
  canonicalizeJdUrl,
  ClipJdRequestSchema,
  computeJdContentHash,
  normalizeCompanyName,
  normalizeRoleTitle,
} from '@placementos/shared';
import { authenticateExtensionBearer, getSessionUser } from '@/lib/auth';
import { checkSlidingWindowRateLimit } from '@/lib/queues';

export async function OPTIONS(request: Request) {
  const origin = request.headers.get('origin') ?? '*';
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin') ?? '*';
  const corsHeaders = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  let userId: string | null = null;
  const bearer = await authenticateExtensionBearer(request);
  if (bearer) {
    userId = bearer.user.id;
  } else {
    const webUser = await getSessionUser();
    if (webUser) userId = webUser.id;
  }

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: corsHeaders });
  }

  const rl = await checkSlidingWindowRateLimit(userId, 'jd_clip', 20, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Slow down and try again shortly.' },
      { status: 429, headers: corsHeaders },
    );
  }

  const quota = await checkAndRecordQuota(db, userId, 'jd_clip');
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `Monthly JD clip quota reached (${quota.used}/${quota.limit} on ${quota.planTier}). Upgrade for higher volume.`,
      },
      { status: 403, headers: corsHeaders },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = ClipJdRequestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid JD payload', details: parsed.error.flatten() },
      { status: 400, headers: corsHeaders },
    );
  }

  const { url, company, role, jdText } = parsed.data;
  const canonicalUrl = canonicalizeJdUrl(url);
  const contentHash = computeJdContentHash(jdText);

  const whereClause = canonicalUrl
    ? or(
        eq(canonicalJds.canonicalUrl, canonicalUrl),
        eq(canonicalJds.contentHash, contentHash),
      )
    : eq(canonicalJds.contentHash, contentHash);

  const [existingCanonical] = await db
    .select()
    .from(canonicalJds)
    .where(whereClause)
    .limit(1);

  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  let canonical = existingCanonical;
  let cacheHit = false;

  if (canonical && canonical.lastSeenAt.getTime() >= thirtyDaysAgo) {
    cacheHit = true;
    const [updated] = await db
      .update(canonicalJds)
      .set({
        lastSeenAt: new Date(),
        clipCount: sql`${canonicalJds.clipCount} + 1`,
      })
      .where(eq(canonicalJds.id, canonical.id))
      .returning();
    if (updated) canonical = updated;
  } else {
    const signals = await extractJdSignals(jdText, company, role);
    const { embedding } = await generateEmbedding(
      `${role} ${signals.requiredSkills.join(' ')} ${jdText.slice(0, 2000)}`,
    );

    if (canonical) {
      const [updated] = await db
        .update(canonicalJds)
        .set({
          requiredSkills: signals.requiredSkills,
          niceToHaveSkills: signals.niceToHaveSkills,
          experienceLevel: signals.experienceLevel,
          jdEmbedding: embedding,
          lastSeenAt: new Date(),
          clipCount: sql`${canonicalJds.clipCount} + 1`,
        })
        .where(eq(canonicalJds.id, canonical.id))
        .returning();
      canonical = updated!;
    } else {
      const [inserted] = await db
        .insert(canonicalJds)
        .values({
          canonicalUrl,
          contentHash,
          companyNormalized: normalizeCompanyName(company),
          roleNormalized: normalizeRoleTitle(role),
          requiredSkills: signals.requiredSkills,
          niceToHaveSkills: signals.niceToHaveSkills,
          experienceLevel: signals.experienceLevel,
          jdEmbedding: embedding,
        })
        .onConflictDoNothing()
        .returning();
      if (inserted) {
        canonical = inserted;
      } else {
        const [refetched] = await db
          .select()
          .from(canonicalJds)
          .where(whereClause)
          .limit(1);
        canonical = refetched!;
      }
    }
  }

  // Compute match score against user's Vault skills + semantic overlap
  const userBullets = await db
    .select({ skills: vaultBullets.skills })
    .from(vaultBullets)
    .where(eq(vaultBullets.userId, userId));

  const userSkillsSet = new Set(
    userBullets.flatMap((b) => b.skills.map((s) => s.toLowerCase())),
  );

  const requiredSkills = canonical!.requiredSkills;
  const matchedSkills = requiredSkills.filter((s) =>
    userSkillsSet.has(s.toLowerCase()),
  );
  const missingSkills = requiredSkills.filter(
    (s) => !userSkillsSet.has(s.toLowerCase()),
  );
  const matchScore =
    requiredSkills.length === 0
      ? Math.min(80, userSkillsSet.size * 10)
      : Math.round((matchedSkills.length / requiredSkills.length) * 100);

  const hiringVelocity = computeHiringVelocityFromCanonical(canonical!);

  const [app] = await db
    .insert(applications)
    .values({
      userId,
      canonicalJdId: canonical!.id,
      companyName: company,
      roleTitle: role,
      sourceUrl: canonicalUrl ?? (url || null),
      jdRawText: jdText,
      jdParsedSkills: requiredSkills,
      matchScore,
      matchedSkills,
      missingSkills,
      status: 'saved',
      isGhostFlagged: hiringVelocity.status === 'stale',
    })
    .returning();

  await recomputeUserReadiness(db, userId);

  return NextResponse.json(
    {
      applicationId: app!.id,
      canonicalJdId: canonical!.id,
      matchScore,
      matchedSkills,
      missingSkills,
      hiringVelocity,
      cacheHit,
    },
    { status: 201, headers: corsHeaders },
  );
}
