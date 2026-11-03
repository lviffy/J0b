'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db, ensureEmailAlias, extensionTokens, users } from '@placementos/db';
import { PlanTierSchema } from '@placementos/shared';
import { mintExtensionToken, requireActionUser } from '@/lib/auth';
import { getBillingProvider } from '@/lib/billing';
import { runInlineEmailIngest } from '@/lib/inline-workers';

const ProfileSettingsSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  headline: z.string().trim().max(160).optional(),
  location: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  githubUrl: z.string().trim().max(240).optional(),
  linkedinUrl: z.string().trim().max(240).optional(),
  portfolioUrl: z.string().trim().max(240).optional(),
  targetRoles: z.array(z.string().trim().min(2)).max(5).default([]),
  dailyAppTarget: z.number().int().min(1).max(20).default(2),
  shareAnonymizedSignals: z.boolean().default(true),
  cohortName: z.string().trim().max(80).optional(),
});

export async function updateProfileSettings(
  rawInput: z.infer<typeof ProfileSettingsSchema>,
) {
  const user = await requireActionUser();
  const input = ProfileSettingsSchema.parse(rawInput);

  await db
    .update(users)
    .set({
      fullName: input.fullName,
      headline: input.headline || null,
      location: input.location || null,
      phone: input.phone || null,
      githubUrl: input.githubUrl || null,
      linkedinUrl: input.linkedinUrl || null,
      portfolioUrl: input.portfolioUrl || null,
      targetRoles: input.targetRoles,
      dailyAppTarget: input.dailyAppTarget,
      shareAnonymizedSignals: input.shareAnonymizedSignals,
      cohortName: input.cohortName || null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  revalidatePath('/settings');
  revalidatePath('/dashboard');
  revalidatePath('/cohort');
}

export async function createExtensionPairingToken(deviceLabel = 'Chrome Desktop') {
  const user = await requireActionUser();
  const { rawToken, record } = await mintExtensionToken(user.id, deviceLabel);
  revalidatePath('/settings');
  revalidatePath('/auth/extension-connect');
  return { rawToken, tokenId: record.id };
}

export async function revokeExtensionToken(tokenId: string) {
  const user = await requireActionUser();
  await db
    .update(extensionTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(extensionTokens.id, tokenId), eq(extensionTokens.userId, user.id)));

  revalidatePath('/settings');
}

export async function createBillingCheckout(
  planTier: 'pro_monthly' | 'season_pass' | 'cohort',
  currency: 'USD' | 'INR',
) {
  const user = await requireActionUser();
  const tier = PlanTierSchema.exclude(['free']).parse(planTier);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const provider = getBillingProvider(currency);

  return provider.createCheckout({
    userId: user.id,
    userEmail: user.email,
    planTier: tier,
    currency,
    successUrl: `${baseUrl}/settings?billing=success`,
    cancelUrl: `${baseUrl}/settings?billing=cancelled`,
  });
}

export async function simulateInboundEmailTest(
  subject: string,
  senderDomain: string,
  textBody: string,
) {
  const user = await requireActionUser();
  await ensureEmailAlias(db, user.id);
  const res = await runInlineEmailIngest({
    userId: user.id,
    senderDomain: senderDomain.trim() || 'hackerrankforwork.com',
    subject: subject.trim(),
    textBody,
  });

  revalidatePath('/settings');
  revalidatePath('/pipeline');
  revalidatePath('/dashboard');
  return res;
}
