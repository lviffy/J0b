import { desc, eq } from 'drizzle-orm';
import {
  db,
  ensureEmailAlias,
  extensionTokens,
  getUserUsageSummary,
} from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { SettingsClient } from '@/components/SettingsClient';

export default async function SettingsPage() {
  const user = await requireSessionUser();
  const [alias, usageCounts, tokens] = await Promise.all([
    ensureEmailAlias(db, user.id),
    getUserUsageSummary(db, user.id),
    db
      .select()
      .from(extensionTokens)
      .where(eq(extensionTokens.userId, user.id))
      .orderBy(desc(extensionTokens.createdAt)),
  ]);

  const domain = process.env.INBOUND_EMAIL_DOMAIN ?? 'inbound.placementos.app';
  const aliasAddress = `track+${alias.aliasToken}@${domain}`;

  return (
    <AppShell user={user}>
      <SettingsClient
        user={{
          fullName: user.fullName,
          email: user.email,
          headline: user.headline,
          location: user.location,
          phone: user.phone,
          githubUrl: user.githubUrl,
          linkedinUrl: user.linkedinUrl,
          portfolioUrl: user.portfolioUrl,
          targetRoles: user.targetRoles,
          dailyAppTarget: user.dailyAppTarget,
          shareAnonymizedSignals: user.shareAnonymizedSignals,
          cohortName: user.cohortName,
          planTier: user.planTier,
          planExpiresAt: user.planExpiresAt?.toISOString() ?? null,
        }}
        aliasAddress={aliasAddress}
        usageCounts={usageCounts}
        tokens={tokens.map((t) => ({
          id: t.id,
          deviceLabel: t.deviceLabel,
          lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
          expiresAt: t.expiresAt.toISOString(),
          revokedAt: t.revokedAt?.toISOString() ?? null,
        }))}
      />
    </AppShell>
  );
}
