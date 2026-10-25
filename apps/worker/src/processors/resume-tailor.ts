import { and, eq } from 'drizzle-orm';
import {
  applications,
  canonicalJds,
  createDb,
  recomputeUserReadiness,
  retrieveTopVaultBullets,
  tailoredResumes,
  users,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import { generateEmbedding, generateGroundedTailoredResume } from '@placementos/ai';
import { compileResumePdf } from '@placementos/pdf';
import {
  ResumeTailorJobSchema,
  type ResumeTailorJob,
} from '@placementos/shared';
import { putObjectBuffer } from '../lib/storage.js';

export async function processResumeTailor(payload: ResumeTailorJob) {
  const input = ResumeTailorJobSchema.parse(payload);
  const db = createDb();

  await db
    .update(tailoredResumes)
    .set({ jobStatus: 'processing', errorMessage: null, updatedAt: new Date() })
    .where(
      and(
        eq(tailoredResumes.id, input.tailoredResumeId),
        eq(tailoredResumes.userId, input.userId),
      ),
    );

  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);
    const [app] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.id, input.applicationId),
          eq(applications.userId, input.userId),
        ),
      )
      .limit(1);

    if (!user || !app) {
      throw new Error('Application or user not found for tailoring.');
    }

    let jdEmbedding: number[] | null = null;
    if (app.canonicalJdId) {
      const [cjd] = await db
        .select({ jdEmbedding: canonicalJds.jdEmbedding })
        .from(canonicalJds)
        .where(eq(canonicalJds.id, app.canonicalJdId))
        .limit(1);
      jdEmbedding = cjd?.jdEmbedding ?? null;
    }
    if (!jdEmbedding) {
      const { embedding } = await generateEmbedding(
        `${app.roleTitle} ${app.jdParsedSkills.join(' ')} ${app.jdRawText.slice(0, 2000)}`,
      );
      jdEmbedding = embedding;
    }

    const [retrievedRows, allUserBullets, allUserItems] = await Promise.all([
      retrieveTopVaultBullets(db, input.userId, jdEmbedding, 14),
      db
        .select({ skills: vaultBullets.skills })
        .from(vaultBullets)
        .where(eq(vaultBullets.userId, input.userId)),
      db
        .select()
        .from(vaultItems)
        .where(eq(vaultItems.userId, input.userId)),
    ]);

    const allVerifiedSkills = Array.from(
      new Set(allUserBullets.flatMap((b) => b.skills)),
    );

    const candidateBullets = retrievedRows
      .filter((r) => r.item.itemType === 'experience' || r.item.itemType === 'project')
      .map((r) => ({
        id: r.bullet.id,
        userId: r.bullet.userId,
        vaultItemId: r.bullet.vaultItemId,
        rawText: r.bullet.rawText,
        skills: r.bullet.skills,
        extractedMetrics: r.bullet.extractedMetrics,
        itemType: r.item.itemType,
        itemTitle: r.item.title,
        organization: r.item.organization ?? '',
        location: r.item.location ?? '',
        dateRange: [r.item.startDate, r.item.isCurrent ? 'Present' : r.item.endDate]
          .filter(Boolean)
          .join(' – '),
        proofUrl: r.item.proofUrl ?? '',
        verificationTier: r.item.verificationTier,
      }));

    const education = allUserItems
      .filter((i) => i.itemType === 'education')
      .map((i) => ({
        institution: i.organization || i.title,
        degree: i.title,
        dateRange: [i.startDate, i.isCurrent ? 'Present' : i.endDate]
          .filter(Boolean)
          .join(' – '),
        location: i.location ?? '',
        highlights: [],
      }));

    const { document, auditReport } = await generateGroundedTailoredResume({
      header: {
        fullName: user.fullName,
        headline: user.headline ?? '',
        email: user.email,
        phone: user.phone ?? '',
        location: user.location ?? '',
        githubUrl: user.githubUrl ?? '',
        linkedinUrl: user.linkedinUrl ?? '',
        portfolioUrl: user.portfolioUrl ?? '',
      },
      education,
      candidateBullets,
      allUserVerifiedSkills: allVerifiedSkills,
      companyName: app.companyName,
      roleTitle: app.roleTitle,
      jdRawText: app.jdRawText,
      requiredSkills: app.jdParsedSkills,
      templateId: input.templateId,
    });

    const sourceBulletIds = Array.from(
      new Set([
        ...document.experience.flatMap((e) => e.bullets.map((b) => b.sourceBulletId)),
        ...document.projects.flatMap((p) => p.bullets.map((b) => b.sourceBulletId)),
      ]),
    );

    const { pdfBuffer } = await compileResumePdf(document);
    const pdfKey = `users/${input.userId}/resumes/${input.tailoredResumeId}.pdf`;
    await putObjectBuffer(pdfKey, pdfBuffer, 'application/pdf');

    await db
      .update(tailoredResumes)
      .set({
        jobStatus: 'completed',
        sourceBulletIds,
        generatedContent: document,
        auditReport,
        pdfStorageKey: pdfKey,
        atsKeywordScore: auditReport.atsKeywordCoverage,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tailoredResumes.id, input.tailoredResumeId),
          eq(tailoredResumes.userId, input.userId),
        ),
      );

    await recomputeUserReadiness(db, input.userId);

    return {
      tailoredResumeId: input.tailoredResumeId,
      atsKeywordScore: auditReport.atsKeywordCoverage,
      unverifiedCount: auditReport.unverifiedCount,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Resume tailoring failed.';
    await db
      .update(tailoredResumes)
      .set({
        jobStatus: 'failed',
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tailoredResumes.id, input.tailoredResumeId),
          eq(tailoredResumes.userId, input.userId),
        ),
      );
    throw error;
  }
}
