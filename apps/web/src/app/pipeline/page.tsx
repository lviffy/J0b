import { desc, eq, inArray } from 'drizzle-orm';
import {
  applications,
  canonicalJds,
  computeHiringVelocityFromCanonical,
  contacts,
  db,
  mockInterviews,
  outreachLogs,
  tailoredResumes,
} from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import {
  PipelineClient,
  type PipelineApplication,
} from '@/components/PipelineClient';
import type { AuditReport } from '@placementos/shared';

export default async function PipelinePage() {
  const user = await requireSessionUser();

  const [apps, userResumes, userContacts, userLogs, userMocks] = await Promise.all([
    db
      .select()
      .from(applications)
      .where(eq(applications.userId, user.id))
      .orderBy(desc(applications.updatedAt)),
    db
      .select()
      .from(tailoredResumes)
      .where(eq(tailoredResumes.userId, user.id))
      .orderBy(desc(tailoredResumes.createdAt)),
    db.select().from(contacts).where(eq(contacts.userId, user.id)),
    db.select().from(outreachLogs).where(eq(outreachLogs.userId, user.id)),
    db
      .select()
      .from(mockInterviews)
      .where(eq(mockInterviews.userId, user.id))
      .orderBy(desc(mockInterviews.createdAt)),
  ]);

  const canonicalIds = Array.from(
    new Set(apps.map((a) => a.canonicalJdId).filter((id): id is string => Boolean(id))),
  );
  const canonicalRows =
    canonicalIds.length > 0
      ? await db.select().from(canonicalJds).where(inArray(canonicalJds.id, canonicalIds))
      : [];
  const canonicalMap = new Map(canonicalRows.map((c) => [c.id, c]));

  const hydrated: PipelineApplication[] = apps.map((app) => {
    const cjd = app.canonicalJdId ? canonicalMap.get(app.canonicalJdId) : undefined;
    return {
      id: app.id,
      companyName: app.companyName,
      roleTitle: app.roleTitle,
      sourceUrl: app.sourceUrl,
      jdRawText: app.jdRawText,
      jdParsedSkills: app.jdParsedSkills,
      matchScore: app.matchScore,
      matchedSkills: app.matchedSkills,
      missingSkills: app.missingSkills,
      status: app.status,
      isGhostFlagged: app.isGhostFlagged,
      nextDeadline: app.nextDeadline?.toISOString() ?? null,
      notes: app.notes,
      hiringVelocity: cjd ? computeHiringVelocityFromCanonical(cjd) : null,
      tailoredResumes: userResumes
        .filter((r) => r.applicationId === app.id)
        .map((r) => ({
          id: r.id,
          jobStatus: r.jobStatus,
          atsKeywordScore: r.atsKeywordScore,
          unverifiedCount: (r.auditReport as AuditReport | null)?.unverifiedCount ?? 0,
          createdAt: r.createdAt.toISOString(),
        })),
      contacts: userContacts
        .filter(
          (c) =>
            c.applicationId === app.id ||
            c.companyName.toLowerCase() === app.companyName.toLowerCase(),
        )
        .map((c) => ({
          id: c.id,
          fullName: c.fullName,
          roleTitle: c.roleTitle,
          relationshipType: c.relationshipType,
          lastContactedAt: c.lastContactedAt?.toISOString() ?? null,
          nextFollowUpAt: c.nextFollowUpAt?.toISOString() ?? null,
          logs: userLogs
            .filter((l) => l.contactId === c.id)
            .map((l) => ({
              id: l.id,
              channel: l.channel,
              messageSummary: l.messageSummary,
              sentAt: l.sentAt.toISOString(),
            })),
        })),
      mockInterviews: userMocks
        .filter((m) => m.applicationId === app.id)
        .map((m) => ({
          id: m.id,
          overallScore: m.overallScore,
          feedback: m.feedback,
          createdAt: m.createdAt.toISOString(),
        })),
    };
  });

  return (
    <AppShell user={user}>
      <PipelineClient initialApps={hydrated} />
    </AppShell>
  );
}
