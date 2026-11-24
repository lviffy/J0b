import { desc, eq } from 'drizzle-orm';
import {
  applications,
  db,
  texDocuments,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { createTexDocumentFromSource } from '@/actions/tex';
import {
  TexPrismStudio,
  type TexDocRecord,
  type VaultBulletSnippet,
} from '@/components/TexPrismStudio';

export default async function TexStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  const user = await requireSessionUser();
  const { applicationId } = await searchParams;

  const [existingDocs, userItems, userBullets, userApps] = await Promise.all([
    db
      .select()
      .from(texDocuments)
      .where(eq(texDocuments.userId, user.id))
      .orderBy(desc(texDocuments.updatedAt)),
    db.select().from(vaultItems).where(eq(vaultItems.userId, user.id)),
    db.select().from(vaultBullets).where(eq(vaultBullets.userId, user.id)),
    db
      .select({
        id: applications.id,
        companyName: applications.companyName,
        roleTitle: applications.roleTitle,
      })
      .from(applications)
      .where(eq(applications.userId, user.id))
      .orderBy(desc(applications.createdAt)),
  ]);

  let docsList = existingDocs;

  // If user requested a specific application or has no TeX document yet, auto-seed one cleanly
  if (applicationId) {
    const matchForApp = docsList.find((d) => d.applicationId === applicationId);
    if (!matchForApp) {
      const created = await createTexDocumentFromSource({
        applicationId,
        skipRevalidate: true,
      });
      docsList = [created, ...docsList];
    } else {
      docsList = [matchForApp, ...docsList.filter((d) => d.id !== matchForApp.id)];
    }
  } else if (docsList.length === 0) {
    const firstApp = userApps[0];
    const created = await createTexDocumentFromSource({
      applicationId: firstApp?.id,
      skipRevalidate: true,
    });
    docsList = [created];
  }

  const itemTitleMap = new Map(userItems.map((i) => [i.id, i.title]));
  const bulletSnippets: VaultBulletSnippet[] = userBullets.map((b) => ({
    id: b.id,
    itemTitle: itemTitleMap.get(b.vaultItemId) ?? 'Master Vault Item',
    rawText: b.rawText,
    skills: b.skills,
  }));

  const serializedDocs: TexDocRecord[] = docsList.map((d) => ({
    id: d.id,
    applicationId: d.applicationId,
    title: d.title,
    latexSource: d.latexSource,
    hasPdf: Boolean(d.pdfStorageKey),
    lastCompileMs: d.lastCompileMs,
    lastCompileError: d.lastCompileError,
    unverifiedClaims: d.unverifiedClaims,
    citedBulletIds: d.citedBulletIds,
  }));

  return (
    <AppShell user={user}>
      <TexPrismStudio
        initialDocuments={serializedDocs}
        vaultBullets={bulletSnippets}
        applicationsList={userApps}
      />
    </AppShell>
  );
}
