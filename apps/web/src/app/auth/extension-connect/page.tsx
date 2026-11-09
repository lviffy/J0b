import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { ExtensionConnectClient } from '@/components/ExtensionConnectClient';

export default async function ExtensionConnectPage() {
  const user = await requireSessionUser();
  return (
    <AppShell user={user}>
      <ExtensionConnectClient />
    </AppShell>
  );
}
