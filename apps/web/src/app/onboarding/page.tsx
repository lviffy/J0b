import { eq } from 'drizzle-orm';
import { db, vaultItems } from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { OnboardingClient } from '@/components/OnboardingClient';

export default async function OnboardingPage() {
  const user = await requireSessionUser();
  const items = await db
    .select({ id: vaultItems.id })
    .from(vaultItems)
    .where(eq(vaultItems.userId, user.id));

  return (
    <AppShell user={user}>
      <OnboardingClient
        initialTargetRoles={user.targetRoles}
        existingItemCount={items.length}
      />
    </AppShell>
  );
}
