'use server';

import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import {
  applications,
  db,
  tailoredResumes,
  texDocuments,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import { auditLatexAgainstVault, editLatexWithPrismAi } from '@placementos/ai';
import {
  compileLatexToPdf,
  renderResumeToLatex,
  validateLatexSyntax,
} from '@placementos/pdf';
import {
  ResumeDocumentSchema,
  TexAiEditRequestSchema,
  normalizeSkillList,
  type ResumeDocument,
  type TexAiEditRequest,
  type TexAiEditResponse,
  type TexCompileResult,
} from '@placementos/shared';
import { requireActionUser } from '@/lib/auth';
import { checkSlidingWindowRateLimit } from '@/lib/queues';
import { putObjectBuffer } from '@/lib/storage';

async function loadUserVaultContext(userId: string) {
  const [items, bullets] = await Promise.all([
    db.select().from(vaultItems).where(eq(vaultItems.userId, userId)),
    db.select().from(vaultBullets).where(eq(vaultBullets.userId, userId)),
  ]);

  const bulletsByItem = new Map<string, typeof bullets>();
  for (const b of bullets) {
    const list = bulletsByItem.get(b.vaultItemId) ?? [];
    list.push(b);
    bulletsByItem.set(b.vaultItemId, list);
  }

  return {
    items: items.map((item) => ({
      ...item,
      bullets: (bulletsByItem.get(item.id) ?? []).sort(
        (a, b) => a.sortOrder - b.sortOrder,
      ),
    })),
    bullets,
  };
}

export async function buildResumeDocumentFromUserVault(
  user: {
    id: string;
    fullName: string;
    email: string;
    headline: string | null;
    location: string | null;
    phone: string | null;
    githubUrl: string | null;
    linkedinUrl: string | null;
    portfolioUrl: string | null;
    targetRoles: string[];
  },
): Promise<ResumeDocument> {
  const { items, bullets } = await loadUserVaultContext(user.id);
  const verifiedSkills = normalizeSkillList(bullets.flatMap((b) => b.skills)).slice(0, 18);

  const experience = items
    .filter((i) => i.itemType === 'experience')
    .slice(0, 4)
    .map((i) => ({
      vaultItemId: i.id,
      title: i.title,
      organization: i.organization ?? '',
      location: i.location ?? '',
      dateRange: [i.startDate ?? '', i.isCurrent ? 'Present' : i.endDate ?? '']
        .filter(Boolean)
        .join(' – '),
      bullets: i.bullets.slice(0, 4).map((b) => ({
        sourceBulletId: b.id,
        text: b.rawText,
        originalText: b.rawText,
        verificationStatus: 'verified' as const,
        flaggedTokens: [],
      })),
    }));

  const projects = items
    .filter((i) => i.itemType === 'project')
    .slice(0, 4)
    .map((i) => ({
      vaultItemId: i.id,
      title: i.title,
      techStack: normalizeSkillList(i.bullets.flatMap((b) => b.skills)).slice(0, 5),
      proofUrl: i.proofUrl ?? '',
      verificationTier: i.verificationTier,
      bullets: i.bullets.slice(0, 3).map((b) => ({
        sourceBulletId: b.id,
        text: b.rawText,
        originalText: b.rawText,
        verificationStatus: 'verified' as const,
        flaggedTokens: [],
      })),
    }));

  const education = items
    .filter((i) => i.itemType === 'education')
    .slice(0, 2)
    .map((i) => ({
      institution: i.organization || i.title,
      degree: i.title,
      dateRange: [i.startDate ?? '', i.endDate ?? ''].filter(Boolean).join(' – '),
      location: i.location ?? '',
      highlights: i.bullets.slice(0, 2).map((b) => b.rawText),
    }));

  const roleHeadline = user.targetRoles[0] || user.headline || 'Software Engineer';
  const summary =
    verifiedSkills.length > 0
      ? `${roleHeadline} grounded in verified deliverables across ${verifiedSkills.slice(0, 5).join(', ')}.`
      : 'Engineer with verified project and academic deliverables tracked in Master Career Vault.';

  return {
    templateId: 'classic-ats-v1',
    density: 'standard',
    header: {
      fullName: user.fullName,
      headline: user.headline ?? roleHeadline,
      email: user.email,
      phone: user.phone ?? '',
      location: user.location ?? '',
      githubUrl: user.githubUrl ?? '',
      linkedinUrl: user.linkedinUrl ?? '',
      portfolioUrl: user.portfolioUrl ?? '',
    },
    summary,
    experience,
    projects,
    education,
    skills: verifiedSkills,
  };
}

export async function createTexDocumentFromSource(params: {
  title?: string;
  applicationId?: string;
  skipRevalidate?: boolean;
}) {
  const user = await requireActionUser();
  const { bullets } = await loadUserVaultContext(user.id);

  let docTitle = params.title?.trim() || 'Master Career Vault Resume';
  let tailoredResumeId: string | null = null;
  let resumeDoc: ResumeDocument | null = null;

  if (params.applicationId) {
    const [app] = await db
      .select()
      .from(applications)
      .where(
        and(eq(applications.id, params.applicationId), eq(applications.userId, user.id)),
      )
      .limit(1);

    if (app) {
      docTitle = params.title?.trim() || `${app.companyName} — ${app.roleTitle}`;
      const [latestTailored] = await db
        .select()
        .from(tailoredResumes)
        .where(
          and(
            eq(tailoredResumes.applicationId, app.id),
            eq(tailoredResumes.userId, user.id),
            eq(tailoredResumes.jobStatus, 'completed'),
          ),
        )
        .orderBy(desc(tailoredResumes.createdAt))
        .limit(1);

      if (latestTailored) {
        const parsed = ResumeDocumentSchema.safeParse(latestTailored.generatedContent);
        if (parsed.success) {
          resumeDoc = parsed.data;
          tailoredResumeId = latestTailored.id;
        }
      }
    }
  }

  if (!resumeDoc) {
    resumeDoc = await buildResumeDocumentFromUserVault(user);
  }

  const latexSource = renderResumeToLatex(resumeDoc);
  const audit = auditLatexAgainstVault(
    latexSource,
    bullets.map((b) => ({
      id: b.id,
      userId: b.userId,
      vaultItemId: b.vaultItemId,
      rawText: b.rawText,
      skills: b.skills,
      extractedMetrics: b.extractedMetrics,
    })),
  );
  const compileRes = await compileLatexToPdf(latexSource);

  const [created] = await db
    .insert(texDocuments)
    .values({
      userId: user.id,
      applicationId: params.applicationId ?? null,
      tailoredResumeId,
      title: docTitle,
      latexSource,
      lastCompileMs: compileRes.compileMs,
      lastCompileError: compileRes.ok ? null : (compileRes.error ?? 'Compile failed'),
      unverifiedClaims: audit.unverifiedTokens,
      citedBulletIds: audit.citedBulletIds,
    })
    .returning();

  let pdfStorageKey: string | null = null;
  if (created && compileRes.ok && compileRes.pdfBuffer) {
    pdfStorageKey = `users/${user.id}/tex/${created.id}.pdf`;
    await putObjectBuffer(pdfStorageKey, compileRes.pdfBuffer, 'application/pdf');
    await db
      .update(texDocuments)
      .set({ pdfStorageKey })
      .where(and(eq(texDocuments.id, created.id), eq(texDocuments.userId, user.id)));
  }

  if (!params.skipRevalidate) {
    revalidatePath('/tex');
  }
  return {
    ...created!,
    pdfStorageKey,
  };
}

export async function saveAndCompileTexDocument(
  documentId: string,
  latexSource: string,
): Promise<TexCompileResult> {
  const user = await requireActionUser();

  const [existing] = await db
    .select()
    .from(texDocuments)
    .where(and(eq(texDocuments.id, documentId), eq(texDocuments.userId, user.id)))
    .limit(1);
  if (!existing) {
    throw new Error('TeX document not found.');
  }

  const { bullets } = await loadUserVaultContext(user.id);
  const audit = auditLatexAgainstVault(
    latexSource,
    bullets.map((b) => ({
      id: b.id,
      userId: b.userId,
      vaultItemId: b.vaultItemId,
      rawText: b.rawText,
      skills: b.skills,
      extractedMetrics: b.extractedMetrics,
    })),
  );

  const compileRes = await compileLatexToPdf(latexSource);
  let pdfStorageKey = existing.pdfStorageKey;

  if (compileRes.ok && compileRes.pdfBuffer) {
    pdfStorageKey = `users/${user.id}/tex/${existing.id}.pdf`;
    await putObjectBuffer(pdfStorageKey, compileRes.pdfBuffer, 'application/pdf');
  }

  await db
    .update(texDocuments)
    .set({
      latexSource,
      pdfStorageKey,
      lastCompileMs: compileRes.compileMs,
      lastCompileError: compileRes.ok
        ? null
        : `${compileRes.line ? `Line ${compileRes.line}: ` : ''}${compileRes.error ?? 'Compile failed'}`,
      unverifiedClaims: audit.unverifiedTokens,
      citedBulletIds: audit.citedBulletIds,
      updatedAt: new Date(),
    })
    .where(and(eq(texDocuments.id, existing.id), eq(texDocuments.userId, user.id)));

  revalidatePath('/tex');

  return {
    ok: compileRes.ok,
    engine: compileRes.engine,
    compileMs: compileRes.compileMs,
    error: compileRes.ok ? null : (compileRes.error ?? 'Compile error'),
    line: compileRes.line ?? null,
    unverifiedClaims: audit.unverifiedTokens,
    citedBulletIds: audit.citedBulletIds,
    pdfUrl: compileRes.ok ? `/api/v1/tex/${existing.id}/pdf?inline=1&v=${Date.now()}` : null,
  };
}

export async function askPrismAiToEditTex(
  rawInput: TexAiEditRequest,
): Promise<TexAiEditResponse> {
  const user = await requireActionUser();
  const input = TexAiEditRequestSchema.parse(rawInput);

  const rl = await checkSlidingWindowRateLimit(user.id, 'prism_tex_ai', 25, 60);
  if (!rl.allowed) {
    throw new Error('Prism AI rate limit reached. Please wait a minute before sending another instruction.');
  }

  const [doc] = await db
    .select()
    .from(texDocuments)
    .where(and(eq(texDocuments.id, input.documentId), eq(texDocuments.userId, user.id)))
    .limit(1);
  if (!doc) {
    throw new Error('TeX document not found.');
  }

  const [{ items }, appRow] = await Promise.all([
    loadUserVaultContext(user.id),
    doc.applicationId
      ? db
          .select()
          .from(applications)
          .where(
            and(eq(applications.id, doc.applicationId), eq(applications.userId, user.id)),
          )
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  const result = await editLatexWithPrismAi({
    currentLatex: input.currentLatex,
    instruction: input.instruction,
    selectedSnippet: input.selectedSnippet,
    vaultItems: items.map((item) => ({
      id: item.id,
      itemType: item.itemType,
      title: item.title,
      organization: item.organization,
      bullets: item.bullets.map((b) => ({
        id: b.id,
        userId: b.userId,
        vaultItemId: b.vaultItemId,
        rawText: b.rawText,
        skills: b.skills,
        extractedMetrics: b.extractedMetrics,
      })),
    })),
    targetRole: appRow?.roleTitle ?? user.targetRoles[0] ?? 'Software Engineer',
    targetSkills: appRow?.jdParsedSkills ?? [],
  });

  const syntax = validateLatexSyntax(result.updatedLatex);
  return {
    ...result,
    syntaxError: syntax.valid ? null : `${syntax.line ? `Line ${syntax.line}: ` : ''}${syntax.error}`,
  };
}

export async function regenerateTexFromVault(documentId: string) {
  const user = await requireActionUser();

  const [doc] = await db
    .select()
    .from(texDocuments)
    .where(and(eq(texDocuments.id, documentId), eq(texDocuments.userId, user.id)))
    .limit(1);
  if (!doc) {
    throw new Error('TeX document not found.');
  }

  let resumeDoc: ResumeDocument | null = null;
  if (doc.tailoredResumeId) {
    const [tr] = await db
      .select()
      .from(tailoredResumes)
      .where(
        and(eq(tailoredResumes.id, doc.tailoredResumeId), eq(tailoredResumes.userId, user.id)),
      )
      .limit(1);
    if (tr) {
      const parsed = ResumeDocumentSchema.safeParse(tr.generatedContent);
      if (parsed.success) resumeDoc = parsed.data;
    }
  }

  if (!resumeDoc) {
    resumeDoc = await buildResumeDocumentFromUserVault(user);
  }

  const freshLatex = renderResumeToLatex(resumeDoc);
  const compileResult = await saveAndCompileTexDocument(documentId, freshLatex);
  return { latexSource: freshLatex, compileResult };
}
