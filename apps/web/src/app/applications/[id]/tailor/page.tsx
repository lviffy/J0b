import { and, desc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { applications, db, tailoredResumes } from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { TailorStudioClient } from '@/components/TailorStudioClient';
import type { AuditReport, ResumeDocument } from '@placementos/shared';

export default async function TailorStudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  const [app] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.id, id), eq(applications.userId, user.id)))
    .limit(1);

  if (!app) {
    notFound();
  }

  const [latestResume] = await db
    .select()
    .from(tailoredResumes)
    .where(
      and(
        eq(tailoredResumes.applicationId, app.id),
        eq(tailoredResumes.userId, user.id),
      ),
    )
    .orderBy(desc(tailoredResumes.createdAt))
    .limit(1);

  const parsedDoc =
    latestResume && Object.keys(latestResume.generatedContent).length > 0
      ? (latestResume.generatedContent as ResumeDocument)
      : null;
  const parsedAudit =
    latestResume && Object.keys(latestResume.auditReport).length > 0
      ? (latestResume.auditReport as AuditReport)
      : null;

  return (
    <AppShell user={user}>
      <TailorStudioClient
        application={{
          id: app.id,
          companyName: app.companyName,
          roleTitle: app.roleTitle,
          jdParsedSkills: app.jdParsedSkills,
        }}
        initialResume={
          latestResume
            ? {
                id: latestResume.id,
                jobStatus: latestResume.jobStatus,
                templateId: latestResume.templateId,
                atsKeywordScore: latestResume.atsKeywordScore,
                generatedContent: parsedDoc,
                auditReport: parsedAudit,
                errorMessage: latestResume.errorMessage,
              }
            : null
        }
      />
    </AppShell>
  );
}
