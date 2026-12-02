import { and, eq, inArray, sql } from 'drizzle-orm';
import JSZip from 'jszip';
import {
  applications,
  canonicalJds,
  db,
  emailEvents,
  onboardingUploads,
  recomputeUserReadiness,
  retrieveTopVaultBullets,
  roadmapTasks,
  tailoredResumes,
  users,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import {
  buildPdfCoordinatePageRenderer,
  classifyInboundEmail,
  draftBulletsFromGithubMetadata,
  generateDomainTwistedRoadmap,
  generateEmbedding,
  generateEmbeddingsBatch,
  generateGroundedTailoredResume,
  parseResumeText,
} from '@placementos/ai';
import { compileResumePdf } from '@placementos/pdf';
import {
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeSkillList,
} from '@placementos/shared';
import { getObjectBuffer, putObjectBuffer } from './storage';

export async function runInlineVaultEmbed(userId: string, bulletIds: string[]) {
  if (bulletIds.length === 0) return;
  const rows = await db
    .select()
    .from(vaultBullets)
    .where(and(eq(vaultBullets.userId, userId), inArray(vaultBullets.id, bulletIds)));
  if (rows.length === 0) return;

  const { embeddings, model } = await generateEmbeddingsBatch(
    rows.map((r) => `${r.rawText} Skills: ${r.skills.join(', ')}`),
  );

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    await db
      .update(vaultBullets)
      .set({
        embedding: embeddings[i],
        embeddingModel: model,
        skills: normalizeSkillList([...row.skills, ...extractSkillsFromText(row.rawText)]),
        extractedMetrics: extractNumericMetrics(row.rawText),
        updatedAt: new Date(),
      })
      .where(and(eq(vaultBullets.id, row.id), eq(vaultBullets.userId, userId)));
  }

  await recomputeUserReadiness(db, userId);
}

export async function runInlineResumeParse(
  userId: string,
  uploadId: string,
  storageKey: string,
  mimeType: string,
) {
  await db
    .update(onboardingUploads)
    .set({ status: 'processing', updatedAt: new Date() })
    .where(and(eq(onboardingUploads.id, uploadId), eq(onboardingUploads.userId, userId)));

  try {
    const buffer = await getObjectBuffer(storageKey);
    let text = '';
    if (mimeType === 'application/pdf') {
      const mod = await import('pdf-parse');
      const parsed = await mod.default(buffer, {
        pagerender: buildPdfCoordinatePageRenderer(),
      });
      text = parsed.text ?? '';
    } else if (mimeType.includes('wordprocessingml')) {
      const zip = await JSZip.loadAsync(buffer);
      const xml = await zip.file('word/document.xml')?.async('string');
      text = (xml ?? '')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s+/g, '\n')
        .trim();
    } else {
      text = buffer.toString('utf8');
    }

    if (text.trim().length < 20) {
      throw new Error('Could not extract readable text from uploaded file.');
    }

    const parsedDraft = await parseResumeText(text);
    await db
      .update(onboardingUploads)
      .set({
        status: 'completed',
        parsedDraft,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(and(eq(onboardingUploads.id, uploadId), eq(onboardingUploads.userId, userId)));
  } catch (err) {
    await db
      .update(onboardingUploads)
      .set({
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : 'Resume parse failed.',
        updatedAt: new Date(),
      })
      .where(and(eq(onboardingUploads.id, uploadId), eq(onboardingUploads.userId, userId)));
  }
}

export async function runInlineResumeTailor(
  userId: string,
  applicationId: string,
  tailoredResumeId: string,
  templateId: 'classic-ats-v1' | 'compact-ats-v1',
) {
  await db
    .update(tailoredResumes)
    .set({ jobStatus: 'processing', errorMessage: null, updatedAt: new Date() })
    .where(
      and(eq(tailoredResumes.id, tailoredResumeId), eq(tailoredResumes.userId, userId)),
    );

  try {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const [app] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)))
      .limit(1);

    if (!user || !app) throw new Error('Application or user not found.');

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
      const res = await generateEmbedding(
        `${app.roleTitle} ${app.jdParsedSkills.join(' ')} ${app.jdRawText.slice(0, 1500)}`,
      );
      jdEmbedding = res.embedding;
    }

    const [retrieved, allBullets, allItems] = await Promise.all([
      retrieveTopVaultBullets(db, userId, jdEmbedding, 14),
      db.select({ skills: vaultBullets.skills }).from(vaultBullets).where(eq(vaultBullets.userId, userId)),
      db.select().from(vaultItems).where(eq(vaultItems.userId, userId)),
    ]);

    const candidateBullets = retrieved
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

    const education = allItems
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
      allUserVerifiedSkills: Array.from(new Set(allBullets.flatMap((b) => b.skills))),
      companyName: app.companyName,
      roleTitle: app.roleTitle,
      jdRawText: app.jdRawText,
      requiredSkills: app.jdParsedSkills,
      templateId,
    });

    const sourceBulletIds = Array.from(
      new Set([
        ...document.experience.flatMap((e) => e.bullets.map((b) => b.sourceBulletId)),
        ...document.projects.flatMap((p) => p.bullets.map((b) => b.sourceBulletId)),
      ]),
    );

    const { pdfBuffer } = await compileResumePdf(document);
    const pdfKey = `users/${userId}/resumes/${tailoredResumeId}.pdf`;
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
        and(eq(tailoredResumes.id, tailoredResumeId), eq(tailoredResumes.userId, userId)),
      );

    await recomputeUserReadiness(db, userId);
  } catch (err) {
    await db
      .update(tailoredResumes)
      .set({
        jobStatus: 'failed',
        errorMessage: err instanceof Error ? err.message : 'Tailoring failed.',
        updatedAt: new Date(),
      })
      .where(
        and(eq(tailoredResumes.id, tailoredResumeId), eq(tailoredResumes.userId, userId)),
      );
  }
}

export async function runInlineGithubVerify(
  userId: string,
  repoUrl: string,
  roadmapTaskId?: string,
) {
  const parsedUrl = new URL(repoUrl);
  if (parsedUrl.hostname !== 'github.com' && parsedUrl.hostname !== 'www.github.com') {
    throw new Error('Only public github.com repository URLs are supported.');
  }
  const parts = parsedUrl.pathname.split('/').filter(Boolean);
  const owner = parts[0];
  const repo = parts[1]?.replace(/\.git$/, '');
  if (!owner || !repo) throw new Error('Invalid GitHub repository URL.');

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PlacementOS-Web/1.0',
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  let description: string | null = null;
  let stars = 0;
  const languages: string[] = [];
  let readmeExcerpt = '';
  let hasTests = false;
  let hasReadme = false;
  let fallbackSelfReported = false;

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: AbortSignal.timeout(7000),
    });
    if (!repoRes.ok) throw new Error(`GitHub API ${repoRes.status}`);
    const repoJson = (await repoRes.json()) as {
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
    };
    description = repoJson.description ?? null;
    stars = repoJson.stargazers_count ?? 0;
    if (repoJson.language) languages.push(repoJson.language);

    const [readmeRes, contentsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
        headers,
        signal: AbortSignal.timeout(5000),
      }).catch(() => null),
      fetch(`https://api.github.com/repos/${owner}/${repo}/contents`, {
        headers,
        signal: AbortSignal.timeout(5000),
      }).catch(() => null),
    ]);

    if (readmeRes?.ok) {
      const rJson = (await readmeRes.json()) as { content?: string };
      if (rJson.content) {
        readmeExcerpt = Buffer.from(rJson.content, 'base64').toString('utf8').slice(0, 5000);
        hasReadme = true;
      }
    }
    if (contentsRes?.ok) {
      const entries = (await contentsRes.json()) as Array<{ name: string }>;
      const names = entries.map((e) => e.name.toLowerCase());
      hasTests = names.some((n) => n.includes('test') || n.includes('spec'));
      if (names.includes('dockerfile')) languages.push('Docker');
      if (names.includes('package.json')) languages.push('Node.js');
      if (names.includes('go.mod')) languages.push('Go');
    }
  } catch {
    fallbackSelfReported = true;
  }

  const detectedSkills = normalizeSkillList([
    ...languages,
    ...extractSkillsFromText(`${description ?? ''} ${readmeExcerpt}`),
  ]);
  const drafted = draftBulletsFromGithubMetadata({
    repoName: repo,
    description,
    readmeExcerpt,
    detectedSkills,
    hasTests,
    stars,
  });

  const [item] = await db
    .insert(vaultItems)
    .values({
      userId,
      itemType: 'project',
      title: repo,
      organization: 'GitHub Proof-of-Work',
      proofUrl: `https://github.com/${owner}/${repo}`,
      verificationTier: fallbackSelfReported ? 'self_reported' : drafted.verificationTier,
      verificationMetadata: {
        owner,
        repo,
        stars,
        languages: normalizeSkillList(languages),
        hasTests,
        hasReadme,
        verifiedSkills: detectedSkills,
      },
    })
    .returning();

  const { embeddings, model } = await generateEmbeddingsBatch(drafted.bullets);
  await db.insert(vaultBullets).values(
    drafted.bullets.map((rawText, idx) => ({
      userId,
      vaultItemId: item!.id,
      rawText,
      extractedMetrics: extractNumericMetrics(rawText),
      skills: normalizeSkillList([...detectedSkills, ...extractSkillsFromText(rawText)]),
      sortOrder: idx,
      embedding: embeddings[idx],
      embeddingModel: model,
    })),
  );

  if (roadmapTaskId) {
    await db
      .update(roadmapTasks)
      .set({
        status: 'completed',
        proofUrl: `https://github.com/${owner}/${repo}`,
        convertedVaultItemId: item!.id,
        updatedAt: new Date(),
      })
      .where(and(eq(roadmapTasks.id, roadmapTaskId), eq(roadmapTasks.userId, userId)));
  }

  await recomputeUserReadiness(db, userId);
  return item!;
}

export async function runInlineRoadmapGenerate(userId: string, targetRole: string) {
  const [userApps, userBullets, userItems] = await Promise.all([
    db.select().from(applications).where(eq(applications.userId, userId)),
    db.select({ skills: vaultBullets.skills }).from(vaultBullets).where(eq(vaultBullets.userId, userId)),
    db.select({ title: vaultItems.title }).from(vaultItems).where(eq(vaultItems.userId, userId)),
  ]);

  const have = new Set(userBullets.flatMap((b) => b.skills.map((s) => s.toLowerCase())));
  const counts = new Map<string, number>();
  for (const app of userApps) {
    for (const s of app.jdParsedSkills) {
      if (!have.has(s.toLowerCase())) {
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
  }
  const missing = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([skill]) => skill);

  if (missing.length === 0) return 0;

  const tasks = await generateDomainTwistedRoadmap({
    targetRole,
    missingSkills: missing,
    existingDomains: userItems.map((i) => i.title),
  });

  await db
    .delete(roadmapTasks)
    .where(and(eq(roadmapTasks.userId, userId), eq(roadmapTasks.status, 'todo')));

  if (tasks.length > 0) {
    await db.insert(roadmapTasks).values(
      tasks.map((t) => ({
        userId,
        skillName: t.skillName,
        taskType: t.taskType,
        title: t.title,
        description: t.description,
        benchmarkCriteria: t.benchmarkCriteria,
        status: 'todo' as const,
        sprintWeek: t.sprintWeek,
      })),
    );
  }
  await recomputeUserReadiness(db, userId);
  return tasks.length;
}

export async function runInlineEmailIngest(params: {
  userId: string;
  senderDomain: string;
  subject: string;
  textBody: string;
}) {
  let bodyRef = params.textBody;
  try {
    const cls = await classifyInboundEmail({
      subject: params.subject,
      senderDomain: params.senderDomain,
      textBody: bodyRef,
    });
    if (!cls.isJobRelated) return { ignored: true };

    const userApps = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, params.userId));

    const matchedApp = userApps.find((app) => {
      if (cls.company) {
        const c = cls.company.toLowerCase();
        if (
          app.companyName.toLowerCase().includes(c) ||
          c.includes(app.companyName.toLowerCase())
        ) {
          return true;
        }
      }
      return params.subject.toLowerCase().includes(app.companyName.toLowerCase());
    });

    const detectedDeadline = cls.deadlineIso ? new Date(cls.deadlineIso) : null;
    await db.insert(emailEvents).values({
      userId: params.userId,
      applicationId: matchedApp?.id ?? null,
      senderDomain: params.senderDomain,
      detectedCompany: cls.company ?? matchedApp?.companyName ?? null,
      detectedStage: cls.stage,
      detectedDeadline,
      confidenceScore: cls.confidence,
    });

    if (matchedApp && cls.stage !== 'other' && cls.confidence >= 0.7) {
      await db
        .update(applications)
        .set({
          status: cls.stage,
          nextDeadline: detectedDeadline ?? matchedApp.nextDeadline,
          updatedAt: new Date(),
        })
        .where(and(eq(applications.id, matchedApp.id), eq(applications.userId, params.userId)));

      if (matchedApp.canonicalJdId && (cls.stage === 'oa' || cls.stage === 'interview')) {
        await db
          .update(canonicalJds)
          .set(
            cls.stage === 'oa'
              ? { reportedOaCount: sql`${canonicalJds.reportedOaCount} + 1` }
              : { reportedInterviewCount: sql`${canonicalJds.reportedInterviewCount} + 1` },
          )
          .where(eq(canonicalJds.id, matchedApp.canonicalJdId));
      }
    }

    return { ignored: false, detectedStage: cls.stage, matchedApplicationId: matchedApp?.id };
  } finally {
    bodyRef = '';
  }
}
