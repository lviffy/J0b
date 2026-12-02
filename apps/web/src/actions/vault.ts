'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  checkAndRecordQuota,
  db,
  recomputeUserReadiness,
  users,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import {
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeResumeDateToIso,
  normalizeSkillList,
  PLAN_ENTITLEMENTS,
  QUEUE_NAMES,
  VaultItemInputSchema,
  type VaultItemInput,
} from '@placementos/shared';
import { requireActionUser } from '@/lib/auth';
import { enqueueGithubVerify, enqueueVaultEmbed, getRedis } from '@/lib/queues';
import { runInlineGithubVerify, runInlineVaultEmbed } from '@/lib/inline-workers';
import { Queue } from 'bullmq';

export async function upsertVaultItemWithBullets(rawInput: VaultItemInput) {
  const user = await requireActionUser();
  const parsed = VaultItemInputSchema.parse(rawInput);

  // Enforce Free-tier bullet cap cleanly
  const ent = PLAN_ENTITLEMENTS[user.planTier];
  if (!parsed.id) {
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(vaultBullets)
      .where(eq(vaultBullets.userId, user.id));
    const currentCount = countRow?.count ?? 0;
    if (currentCount + parsed.bullets.length > ent.maxVaultBullets) {
      throw new Error(
        `Vault bullet limit (${ent.maxVaultBullets}) reached on ${ent.label}. Upgrade to add more bullets.`,
      );
    }
  }

  let itemId = parsed.id;

  if (itemId) {
    const [updated] = await db
      .update(vaultItems)
      .set({
        itemType: parsed.itemType,
        title: parsed.title,
        organization: parsed.organization || null,
        location: parsed.location || null,
        startDate: normalizeResumeDateToIso(parsed.startDate),
        endDate: normalizeResumeDateToIso(parsed.endDate),
        isCurrent: parsed.isCurrent,
        proofUrl: parsed.proofUrl || null,
        verificationTier: parsed.verificationTier,
        updatedAt: new Date(),
      })
      .where(and(eq(vaultItems.id, itemId), eq(vaultItems.userId, user.id)))
      .returning();

    if (!updated) throw new Error('Vault item not found or unauthorized.');
    await db
      .delete(vaultBullets)
      .where(and(eq(vaultBullets.vaultItemId, itemId), eq(vaultBullets.userId, user.id)));
  } else {
    const [inserted] = await db
      .insert(vaultItems)
      .values({
        userId: user.id,
        itemType: parsed.itemType,
        title: parsed.title,
        organization: parsed.organization || null,
        location: parsed.location || null,
        startDate: normalizeResumeDateToIso(parsed.startDate),
        endDate: normalizeResumeDateToIso(parsed.endDate),
        isCurrent: parsed.isCurrent,
        proofUrl: parsed.proofUrl || null,
        verificationTier: parsed.verificationTier,
      })
      .returning();
    itemId = inserted!.id;
  }

  const insertedBullets = await db
    .insert(vaultBullets)
    .values(
      parsed.bullets.map((b, idx) => ({
        vaultItemId: itemId!,
        userId: user.id,
        rawText: b.rawText,
        extractedMetrics: extractNumericMetrics(b.rawText),
        skills: normalizeSkillList([...b.skills, ...extractSkillsFromText(b.rawText)]),
        sortOrder: idx,
      })),
    )
    .returning({ id: vaultBullets.id });

  const bulletIds = insertedBullets.map((b) => b.id);
  const queue = new Queue(QUEUE_NAMES.VAULT_EMBED, { connection: getRedis() });
  const workers = await queue.getWorkers().catch(() => []);
  if (workers.length > 0) {
    await enqueueVaultEmbed({ userId: user.id, bulletIds });
  } else {
    await runInlineVaultEmbed(user.id, bulletIds);
  }

  revalidatePath('/vault');
  revalidatePath('/dashboard');
  revalidatePath('/learn');
  revalidatePath('/settings');
  revalidatePath('/tex');
  return { itemId, bulletIds };
}

export async function deleteVaultItem(itemId: string) {
  const user = await requireActionUser();
  await db
    .delete(vaultItems)
    .where(and(eq(vaultItems.id, itemId), eq(vaultItems.userId, user.id)));

  await recomputeUserReadiness(db, user.id);
  revalidatePath('/vault');
  revalidatePath('/dashboard');
  revalidatePath('/learn');
}

export async function importGithubRepoToVault(repoUrl: string) {
  const user = await requireActionUser();
  const validUrl = z.string().url().parse(repoUrl.trim());
  const quota = await checkAndRecordQuota(db, user.id, 'repo_verify');
  if (!quota.allowed) {
    throw new Error(
      `Monthly repo verification quota reached (${quota.used}/${quota.limit}).`,
    );
  }

  const enq = await enqueueGithubVerify({ userId: user.id, repoUrl: validUrl });
  if (!enq.hasWorker) {
    await runInlineGithubVerify(user.id, validUrl);
  }

  revalidatePath('/vault');
  revalidatePath('/onboarding');
  revalidatePath('/dashboard');
  return { queued: enq.hasWorker };
}

const BragSheetSchema = z.object({
  targetRoles: z.array(z.string().trim().min(2)).min(1).max(3),
  projectTitle: z.string().trim().min(2).max(120),
  problemSolved: z.string().trim().min(10).max(400),
  stackUsed: z.string().trim().min(2).max(200),
  bottleneckFixed: z.string().trim().min(10).max(400),
  measuredOutcome: z.string().trim().min(5).max(400),
  proofUrl: z.string().trim().optional(),
});

export async function commitBragSheetOnboarding(rawInput: z.infer<typeof BragSheetSchema>) {
  const user = await requireActionUser();
  const input = BragSheetSchema.parse(rawInput);

  await db
    .update(users)
    .set({
      targetRoles: input.targetRoles,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  const skills = extractSkillsFromText(
    `${input.stackUsed} ${input.problemSolved} ${input.bottleneckFixed}`,
  );
  const bullets = [
    `Built ${input.projectTitle} using ${input.stackUsed} to solve: ${input.problemSolved}.`,
    `Resolved core technical bottleneck: ${input.bottleneckFixed}.`,
    `Achieved measurable outcome: ${input.measuredOutcome}.`,
  ];

  await upsertVaultItemWithBullets({
    itemType: 'project',
    title: input.projectTitle,
    organization: 'Guided Brag Sheet',
    proofUrl: input.proofUrl && input.proofUrl.startsWith('http') ? input.proofUrl : undefined,
    verificationTier: 'self_reported',
    isCurrent: false,
    bullets: bullets.map((rawText, idx) => ({ rawText, skills, sortOrder: idx })),
  });

  revalidatePath('/onboarding');
  revalidatePath('/vault');
  revalidatePath('/dashboard');
  return { ok: true };
}

const OptionalUrlSchema = z
  .string()
  .trim()
  .max(240)
  .optional()
  .transform((v) => {
    if (!v) return undefined;
    if (/^https?:\/\//i.test(v)) return v;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(v)) return `https://${v}`;
    return undefined;
  });

const CommitDraftSchema = z.object({
  targetRoles: z.array(z.string().trim().min(2)).min(1).max(3).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  headline: z.string().trim().max(160).optional(),
  location: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  graduationYear: z.number().int().min(1990).max(2040).optional().nullable(),
  githubUrl: OptionalUrlSchema,
  linkedinUrl: OptionalUrlSchema,
  portfolioUrl: OptionalUrlSchema,
  skills: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
  items: z.array(VaultItemInputSchema).min(1),
});

export async function commitParsedResumeDraft(raw: z.infer<typeof CommitDraftSchema>) {
  const user = await requireActionUser();
  const parsed = CommitDraftSchema.parse(raw);

  const profilePatch: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (parsed.fullName) profilePatch.fullName = parsed.fullName;
  if (parsed.headline) profilePatch.headline = parsed.headline;
  if (parsed.location) profilePatch.location = parsed.location;
  if (parsed.phone) profilePatch.phone = parsed.phone;
  if (typeof parsed.graduationYear === 'number') {
    profilePatch.graduationYear = parsed.graduationYear;
  }
  if (parsed.githubUrl) profilePatch.githubUrl = parsed.githubUrl;
  if (parsed.linkedinUrl) profilePatch.linkedinUrl = parsed.linkedinUrl;
  if (parsed.portfolioUrl) profilePatch.portfolioUrl = parsed.portfolioUrl;
  if (parsed.targetRoles && parsed.targetRoles.length > 0) {
    profilePatch.targetRoles = parsed.targetRoles;
  }

  await db.update(users).set(profilePatch).where(eq(users.id, user.id));

  const existingItems = await db
    .select({ id: vaultItems.id, title: vaultItems.title, itemType: vaultItems.itemType })
    .from(vaultItems)
    .where(eq(vaultItems.userId, user.id));
  const existingMap = new Map(
    existingItems.map((it) => [`${it.itemType}:${it.title.trim().toLowerCase()}`, it.id]),
  );

  const ent = PLAN_ENTITLEMENTS[user.planTier];
  const [bulletCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(vaultBullets)
    .where(eq(vaultBullets.userId, user.id));
  let currentBullets = bulletCountRow?.count ?? 0;

  const itemsToSave = [...parsed.items];
  const extractedSkills = normalizeSkillList([
    ...(parsed.skills ?? []),
    ...parsed.items.flatMap((it) =>
      it.bullets.flatMap((b) => [...b.skills, ...extractSkillsFromText(b.rawText)]),
    ),
  ]);
  const bulletOnlySkills = new Set(
    parsed.items
      .flatMap((it) => it.bullets.flatMap((b) => extractSkillsFromText(b.rawText)))
      .map((s) => s.toLowerCase()),
  );
  const uncoveredSkills = extractedSkills.filter((s) => !bulletOnlySkills.has(s.toLowerCase()));
  if (uncoveredSkills.length > 0) {
    const skillBullets = [];
    for (let i = 0; i < uncoveredSkills.length; i += 25) {
      const slice = uncoveredSkills.slice(i, i + 25);
      skillBullets.push({
        rawText: `Verified technical skills from uploaded resume: ${slice.join(', ')}.`,
        skills: slice,
        sortOrder: i / 25,
      });
    }
    itemsToSave.unshift({
      itemType: 'certification',
      title: 'Technical Skills Inventory',
      organization: 'Extracted from Resume',
      isCurrent: false,
      verificationTier: 'self_reported',
      bullets: skillBullets,
    });
  }

  let savedCount = 0;
  let skippedForQuota = 0;

  for (const item of itemsToSave) {
    const matchKey = `${item.itemType}:${item.title.trim().toLowerCase()}`;
    const existingId = item.id ?? existingMap.get(matchKey);

    if (!existingId && currentBullets + item.bullets.length > ent.maxVaultBullets) {
      skippedForQuota += 1;
      continue;
    }

    await upsertVaultItemWithBullets({
      ...item,
      id: existingId,
    });
    if (!existingId) {
      currentBullets += item.bullets.length;
    }
    savedCount += 1;
  }

  const updatedFields = [
    parsed.fullName ? 'name' : null,
    parsed.headline ? 'headline' : null,
    parsed.phone ? 'phone' : null,
    parsed.location ? 'location' : null,
    parsed.graduationYear ? 'graduation year' : null,
    parsed.githubUrl || parsed.linkedinUrl || parsed.portfolioUrl ? 'links' : null,
    parsed.targetRoles?.length ? 'target roles' : null,
    extractedSkills.length > 0 ? `${extractedSkills.length} skills` : null,
  ].filter(Boolean) as string[];

  revalidatePath('/onboarding');
  revalidatePath('/learn');
  revalidatePath('/vault');
  revalidatePath('/dashboard');
  revalidatePath('/settings');
  revalidatePath('/pipeline');
  revalidatePath('/tex');
  return {
    count: savedCount,
    skippedForQuota,
    updatedFields,
    extractedSkills,
  };
}
