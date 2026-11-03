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

const CommitDraftSchema = z.object({
  targetRoles: z.array(z.string().trim().min(2)).min(1).max(3),
  headline: z.string().trim().optional(),
  items: z.array(VaultItemInputSchema).min(1),
});

export async function commitParsedResumeDraft(raw: z.infer<typeof CommitDraftSchema>) {
  const user = await requireActionUser();
  const parsed = CommitDraftSchema.parse(raw);

  await db
    .update(users)
    .set({
      targetRoles: parsed.targetRoles,
      ...(parsed.headline ? { headline: parsed.headline } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  for (const item of parsed.items) {
    await upsertVaultItemWithBullets(item);
  }

  revalidatePath('/onboarding');
  revalidatePath('/vault');
  revalidatePath('/dashboard');
  return { count: parsed.items.length };
}
