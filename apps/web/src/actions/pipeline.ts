'use server';

import { and, eq, or, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  applications,
  canonicalJds,
  checkAndRecordQuota,
  db,
  recomputeUserReadiness,
  tailoredResumes,
  vaultBullets,
} from '@placementos/db';
import { extractJdSignals, generateEmbedding, verifyTailoredResume } from '@placementos/ai';
import { compileResumePdf } from '@placementos/pdf';
import {
  ApplicationStageSchema,
  canonicalizeJdUrl,
  ClipJdRequestSchema,
  computeJdContentHash,
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeCompanyName,
  normalizeRoleTitle,
  normalizeSkillList,
  ResumeDocumentSchema,
  type ApplicationStage,
} from '@placementos/shared';
import { requireActionUser } from '@/lib/auth';
import { checkSlidingWindowRateLimit, enqueueResumeTailor } from '@/lib/queues';
import { runInlineResumeTailor, runInlineVaultEmbed } from '@/lib/inline-workers';
import { putObjectBuffer } from '@/lib/storage';

export async function updateApplicationStage(
  appId: string,
  newStatus: ApplicationStage,
) {
  const user = await requireActionUser();
  const stage = ApplicationStageSchema.parse(newStatus);

  const [existing] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.id, appId), eq(applications.userId, user.id)))
    .limit(1);

  if (!existing) throw new Error('Application not found.');

  const updates: Partial<typeof applications.$inferInsert> = {
    status: stage,
    updatedAt: new Date(),
  };
  if (stage === 'applied' && !existing.appliedAt) updates.appliedAt = new Date();
  if (stage === 'oa' && !existing.oaAt) updates.oaAt = new Date();
  if (stage === 'interview' && !existing.interviewAt) updates.interviewAt = new Date();

  const [updated] = await db
    .update(applications)
    .set(updates)
    .where(and(eq(applications.id, appId), eq(applications.userId, user.id)))
    .returning();

  // Anonymized crowd telemetry increment if user opted in
  if (user.shareAnonymizedSignals && existing.canonicalJdId && existing.status !== stage) {
    if (stage === 'applied') {
      await db
        .update(canonicalJds)
        .set({ reportedAppliedCount: sql`${canonicalJds.reportedAppliedCount} + 1` })
        .where(eq(canonicalJds.id, existing.canonicalJdId));
    } else if (stage === 'oa') {
      await db
        .update(canonicalJds)
        .set({ reportedOaCount: sql`${canonicalJds.reportedOaCount} + 1` })
        .where(eq(canonicalJds.id, existing.canonicalJdId));
    } else if (stage === 'interview') {
      await db
        .update(canonicalJds)
        .set({
          reportedInterviewCount: sql`${canonicalJds.reportedInterviewCount} + 1`,
        })
        .where(eq(canonicalJds.id, existing.canonicalJdId));
    }
  }

  revalidatePath('/pipeline');
  revalidatePath('/dashboard');
  return updated!;
}

export async function clipManualJd(rawInput: z.infer<typeof ClipJdRequestSchema>) {
  const user = await requireActionUser();
  const parsed = ClipJdRequestSchema.parse(rawInput);

  const quota = await checkAndRecordQuota(db, user.id, 'jd_clip');
  if (!quota.allowed) {
    throw new Error(`Monthly JD clip quota reached (${quota.used}/${quota.limit}).`);
  }

  const canonicalUrl = canonicalizeJdUrl(parsed.url);
  const contentHash = computeJdContentHash(parsed.jdText);
  const whereClause = canonicalUrl
    ? or(
        eq(canonicalJds.canonicalUrl, canonicalUrl),
        eq(canonicalJds.contentHash, contentHash),
      )
    : eq(canonicalJds.contentHash, contentHash);

  const [existing] = await db.select().from(canonicalJds).where(whereClause).limit(1);
  let canonical = existing;

  if (!canonical) {
    const signals = await extractJdSignals(parsed.jdText, parsed.company, parsed.role);
    const { embedding } = await generateEmbedding(
      `${parsed.role} ${signals.requiredSkills.join(' ')} ${parsed.jdText.slice(0, 1500)}`,
    );
    const [inserted] = await db
      .insert(canonicalJds)
      .values({
        canonicalUrl,
        contentHash,
        companyNormalized: normalizeCompanyName(parsed.company),
        roleNormalized: normalizeRoleTitle(parsed.role),
        requiredSkills: signals.requiredSkills,
        niceToHaveSkills: signals.niceToHaveSkills,
        experienceLevel: signals.experienceLevel,
        jdEmbedding: embedding,
      })
      .onConflictDoNothing()
      .returning();
    canonical = inserted ?? (await db.select().from(canonicalJds).where(whereClause).limit(1))[0];
  } else {
    await db
      .update(canonicalJds)
      .set({
        lastSeenAt: new Date(),
        clipCount: sql`${canonicalJds.clipCount} + 1`,
      })
      .where(eq(canonicalJds.id, canonical.id));
  }

  const userBullets = await db
    .select({ skills: vaultBullets.skills })
    .from(vaultBullets)
    .where(eq(vaultBullets.userId, user.id));
  const userSkills = new Set(
    userBullets.flatMap((b) => b.skills.map((s) => s.toLowerCase())),
  );

  const requiredSkills = canonical!.requiredSkills;
  const matchedSkills = requiredSkills.filter((s) => userSkills.has(s.toLowerCase()));
  const missingSkills = requiredSkills.filter((s) => !userSkills.has(s.toLowerCase()));
  const matchScore =
    requiredSkills.length === 0
      ? Math.min(80, userSkills.size * 10)
      : Math.round((matchedSkills.length / requiredSkills.length) * 100);

  const [app] = await db
    .insert(applications)
    .values({
      userId: user.id,
      canonicalJdId: canonical!.id,
      companyName: parsed.company,
      roleTitle: parsed.role,
      sourceUrl: canonicalUrl ?? (parsed.url || null),
      jdRawText: parsed.jdText,
      jdParsedSkills: requiredSkills,
      matchScore,
      matchedSkills,
      missingSkills,
      status: 'saved',
    })
    .returning();

  await recomputeUserReadiness(db, user.id);
  revalidatePath('/pipeline');
  revalidatePath('/dashboard');
  revalidatePath('/learn');
  return app!;
}

export async function updateApplicationNotesAndDeadline(
  appId: string,
  notes: string,
  nextDeadlineIso?: string | null,
) {
  const user = await requireActionUser();
  const nextDeadline = nextDeadlineIso ? new Date(nextDeadlineIso) : null;

  await db
    .update(applications)
    .set({
      notes: notes.slice(0, 4000),
      nextDeadline,
      updatedAt: new Date(),
    })
    .where(and(eq(applications.id, appId), eq(applications.userId, user.id)));

  revalidatePath('/pipeline');
  revalidatePath('/dashboard');
}

export async function triggerResumeTailor(
  applicationId: string,
  templateId: 'classic-ats-v1' | 'compact-ats-v1' = 'classic-ats-v1',
) {
  const user = await requireActionUser();

  const [app] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.userId, user.id)))
    .limit(1);
  if (!app) throw new Error('Application not found.');

  const rl = await checkSlidingWindowRateLimit(user.id, 'resume_tailor', 10, 60);
  if (!rl.allowed) throw new Error('Too many tailor requests; please wait a minute.');

  const quota = await checkAndRecordQuota(db, user.id, 'resume_tailor');
  if (!quota.allowed) {
    throw new Error(
      `Monthly tailored resume quota reached (${quota.used}/${quota.limit}). Upgrade to continue.`,
    );
  }

  const [created] = await db
    .insert(tailoredResumes)
    .values({
      userId: user.id,
      applicationId,
      jobStatus: 'queued',
      templateId,
    })
    .returning();

  const tailoredResumeId = created!.id;
  const enq = await enqueueResumeTailor({
    userId: user.id,
    applicationId,
    tailoredResumeId,
    templateId,
  });

  if (!enq.hasWorker) {
    await runInlineResumeTailor(user.id, applicationId, tailoredResumeId, templateId);
  }

  revalidatePath(`/applications/${applicationId}/tailor`);
  revalidatePath('/pipeline');
  return { tailoredResumeId, jobId: tailoredResumeId };
}

export async function resolveTailoredBulletFlag(
  tailoredResumeId: string,
  sourceBulletId: string,
  action: 'revert' | 'confirm_to_vault',
) {
  const user = await requireActionUser();
  const [resume] = await db
    .select()
    .from(tailoredResumes)
    .where(and(eq(tailoredResumes.id, tailoredResumeId), eq(tailoredResumes.userId, user.id)))
    .limit(1);
  if (!resume) throw new Error('Tailored resume not found.');

  const parsedDoc = ResumeDocumentSchema.parse(resume.generatedContent);
  const [sourceBullet] = await db
    .select()
    .from(vaultBullets)
    .where(and(eq(vaultBullets.id, sourceBulletId), eq(vaultBullets.userId, user.id)))
    .limit(1);
  if (!sourceBullet) throw new Error('Source Vault bullet not found.');

  let updatedText = sourceBullet.rawText;

  const updateList = <T extends { bullets: typeof parsedDoc.experience[number]['bullets'] }>(
    entries: T[],
  ): T[] =>
    entries.map((entry) => ({
      ...entry,
      bullets: entry.bullets.map((b) => {
        if (b.sourceBulletId !== sourceBulletId) return b;
        if (action === 'revert') {
          return {
            ...b,
            text: sourceBullet.rawText,
            originalText: sourceBullet.rawText,
            verificationStatus: 'verified' as const,
            flaggedTokens: [],
            userAction: 'reverted' as const,
          };
        }
        updatedText = b.text;
        return {
          ...b,
          verificationStatus: 'verified' as const,
          flaggedTokens: [],
          userAction: 'confirmed_to_vault' as const,
        };
      }),
    }));

  if (action === 'confirm_to_vault') {
    const newSkills = normalizeSkillList([
      ...sourceBullet.skills,
      ...extractSkillsFromText(updatedText),
    ]);
    await db
      .update(vaultBullets)
      .set({
        rawText: updatedText,
        extractedMetrics: extractNumericMetrics(updatedText),
        skills: newSkills,
        updatedAt: new Date(),
      })
      .where(and(eq(vaultBullets.id, sourceBulletId), eq(vaultBullets.userId, user.id)));

    await runInlineVaultEmbed(user.id, [sourceBulletId]);
  }

  const nextDoc = {
    ...parsedDoc,
    experience: updateList(parsedDoc.experience),
    projects: updateList(parsedDoc.projects),
  };

  const [allBullets, app] = await Promise.all([
    db.select().from(vaultBullets).where(eq(vaultBullets.userId, user.id)),
    db
      .select()
      .from(applications)
      .where(and(eq(applications.id, resume.applicationId), eq(applications.userId, user.id)))
      .limit(1),
  ]);

  const { document: verifiedDoc, auditReport } = verifyTailoredResume(
    nextDoc,
    allBullets.map((b) => ({
      id: b.id,
      userId: b.userId,
      vaultItemId: b.vaultItemId,
      rawText: b.rawText,
      skills: b.skills,
      extractedMetrics: b.extractedMetrics,
    })),
    Array.from(new Set(allBullets.flatMap((b) => b.skills))),
    app[0]?.jdParsedSkills ?? [],
  );

  let pdfKey = resume.pdfStorageKey;
  if (auditReport.unverifiedCount === 0) {
    const { pdfBuffer } = await compileResumePdf(verifiedDoc);
    pdfKey = `users/${user.id}/resumes/${resume.id}.pdf`;
    await putObjectBuffer(pdfKey, pdfBuffer, 'application/pdf');
  }

  await db
    .update(tailoredResumes)
    .set({
      generatedContent: verifiedDoc,
      auditReport,
      pdfStorageKey: pdfKey,
      atsKeywordScore: auditReport.atsKeywordCoverage,
      updatedAt: new Date(),
    })
    .where(and(eq(tailoredResumes.id, resume.id), eq(tailoredResumes.userId, user.id)));

  revalidatePath(`/applications/${resume.applicationId}/tailor`);
  revalidatePath('/vault');
  return { auditReport };
}

export async function updateTailorDensity(
  tailoredResumeId: string,
  density: 'compact' | 'standard',
) {
  const user = await requireActionUser();
  const [resume] = await db
    .select()
    .from(tailoredResumes)
    .where(and(eq(tailoredResumes.id, tailoredResumeId), eq(tailoredResumes.userId, user.id)))
    .limit(1);
  if (!resume) throw new Error('Tailored resume not found.');

  const parsedDoc = ResumeDocumentSchema.parse(resume.generatedContent);
  const templateId: 'compact-ats-v1' | 'classic-ats-v1' =
    density === 'compact' ? 'compact-ats-v1' : 'classic-ats-v1';
  const nextDoc = { ...parsedDoc, density, templateId };

  const { pdfBuffer } = await compileResumePdf(nextDoc);
  const pdfKey = `users/${user.id}/resumes/${resume.id}.pdf`;
  await putObjectBuffer(pdfKey, pdfBuffer, 'application/pdf');

  await db
    .update(tailoredResumes)
    .set({
      generatedContent: nextDoc,
      templateId,
      pdfStorageKey: pdfKey,
      updatedAt: new Date(),
    })
    .where(and(eq(tailoredResumes.id, resume.id), eq(tailoredResumes.userId, user.id)));

  revalidatePath(`/applications/${resume.applicationId}/tailor`);
  return { density };
}
