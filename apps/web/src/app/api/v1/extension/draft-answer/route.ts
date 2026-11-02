import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import {
  applications,
  checkAndRecordQuota,
  db,
  retrieveTopVaultBullets,
} from '@placementos/db';
import { draftVaultGroundedAnswer, generateEmbedding } from '@placementos/ai';
import { DraftAnswerRequestSchema } from '@placementos/shared';
import { authenticateExtensionBearer, getSessionUser } from '@/lib/auth';
import { checkSlidingWindowRateLimit } from '@/lib/queues';

export async function POST(request: Request) {
  let userId: string | null = null;
  const bearer = await authenticateExtensionBearer(request);
  if (bearer) userId = bearer.user.id;
  else {
    const webUser = await getSessionUser();
    if (webUser) userId = webUser.id;
  }

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rl = await checkSlidingWindowRateLimit(userId, 'qa_draft', 20, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const quota = await checkAndRecordQuota(db, userId, 'qa_draft');
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Monthly Q&A draft limit reached (${quota.used}/${quota.limit}).` },
      { status: 403 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = DraftAnswerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid Q&A request', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  let appContext: { companyName?: string; roleTitle?: string } = {};
  if (parsed.data.applicationId) {
    const [app] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.id, parsed.data.applicationId),
          eq(applications.userId, userId),
        ),
      )
      .limit(1);
    if (app) {
      appContext = { companyName: app.companyName, roleTitle: app.roleTitle };
    }
  }

  const { embedding } = await generateEmbedding(parsed.data.questionText);
  const retrieved = await retrieveTopVaultBullets(db, userId, embedding, 5);

  const result = await draftVaultGroundedAnswer({
    questionText: parsed.data.questionText,
    companyName: appContext.companyName,
    roleTitle: appContext.roleTitle,
    candidateBullets: retrieved.map((r) => ({
      id: r.bullet.id,
      itemTitle: r.item.title,
      rawText: r.bullet.rawText,
    })),
    maxChars: parsed.data.maxChars,
  });

  return NextResponse.json(result);
}
