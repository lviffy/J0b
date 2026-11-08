import { asc, desc, eq } from 'drizzle-orm';
import { db, vaultBullets, vaultItems } from '@placementos/db';
import { PLAN_ENTITLEMENTS } from '@placementos/shared';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { VaultClient, type VaultItemWithBullets } from '@/components/VaultClient';

export default async function VaultPage() {
  const user = await requireSessionUser();

  const [items, bullets] = await Promise.all([
    db
      .select()
      .from(vaultItems)
      .where(eq(vaultItems.userId, user.id))
      .orderBy(desc(vaultItems.createdAt)),
    db
      .select()
      .from(vaultBullets)
      .where(eq(vaultBullets.userId, user.id))
      .orderBy(asc(vaultBullets.sortOrder)),
  ]);

  const byItem = new Map<string, typeof bullets>();
  for (const b of bullets) {
    const list = byItem.get(b.vaultItemId) ?? [];
    list.push(b);
    byItem.set(b.vaultItemId, list);
  }

  const hydrated: VaultItemWithBullets[] = items.map((item) => ({
    id: item.id,
    itemType: item.itemType,
    title: item.title,
    organization: item.organization,
    location: item.location,
    startDate: item.startDate,
    endDate: item.endDate,
    isCurrent: item.isCurrent,
    proofUrl: item.proofUrl,
    verificationTier: item.verificationTier,
    bullets: (byItem.get(item.id) ?? []).map((b) => ({
      id: b.id,
      rawText: b.rawText,
      skills: b.skills,
      extractedMetrics: b.extractedMetrics,
      hasEmbedding: Boolean(b.embedding && b.embedding.length === 1536),
    })),
  }));

  const ent = PLAN_ENTITLEMENTS[user.planTier];

  return (
    <AppShell user={user}>
      <VaultClient initialItems={hydrated} maxBullets={ent.maxVaultBullets} />
    </AppShell>
  );
}
