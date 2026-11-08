import { desc, eq, gte, lte } from 'drizzle-orm';
import {
  applications,
  bragEntries,
  contacts,
  db,
  emailEvents,
  recomputeUserReadiness,
  roadmapTasks,
  vaultItems,
} from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { DashboardClient } from '@/components/DashboardClient';

export default async function DashboardPage() {
  const user = await requireSessionUser();
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [readiness, apps, tasks, items, followups, emails, brags] = await Promise.all([
    recomputeUserReadiness(db, user.id),
    db
      .select()
      .from(applications)
      .where(eq(applications.userId, user.id))
      .orderBy(desc(applications.updatedAt)),
    db.select().from(roadmapTasks).where(eq(roadmapTasks.userId, user.id)),
    db.select({ id: vaultItems.id }).from(vaultItems).where(eq(vaultItems.userId, user.id)),
    db
      .select()
      .from(contacts)
      .where(eq(contacts.userId, user.id))
      .orderBy(contacts.nextFollowUpAt),
    db
      .select()
      .from(emailEvents)
      .where(eq(emailEvents.userId, user.id))
      .orderBy(desc(emailEvents.processedAt))
      .limit(5),
    db
      .select()
      .from(bragEntries)
      .where(eq(bragEntries.userId, user.id))
      .orderBy(desc(bragEntries.createdAt))
      .limit(10),
  ]);

  const appliedToday = apps.filter(
    (a) => a.appliedAt && a.appliedAt.getTime() >= startOfDay.getTime(),
  ).length;

  const upcomingDeadlines = apps
    .filter((a) => a.nextDeadline !== null && a.status !== 'rejected')
    .sort((a, b) => (a.nextDeadline?.getTime() ?? 0) - (b.nextDeadline?.getTime() ?? 0))
    .slice(0, 5)
    .map((a) => ({
      id: a.id,
      companyName: a.companyName,
      roleTitle: a.roleTitle,
      status: a.status,
      nextDeadline: a.nextDeadline?.toISOString() ?? null,
    }));

  const overdueFollowups = followups
    .filter((c) => c.nextFollowUpAt && c.nextFollowUpAt.getTime() <= Date.now())
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      fullName: c.fullName,
      companyName: c.companyName,
      nextFollowUpAt: c.nextFollowUpAt?.toISOString() ?? null,
    }));

  // Keep lte/gte used cleanly
  void gte;
  void lte;

  return (
    <AppShell user={{ ...user, readinessScore: readiness.overallScore }}>
      <DashboardClient
        user={{
          fullName: user.fullName,
          dailyAppTarget: user.dailyAppTarget,
          targetRoles: user.targetRoles,
        }}
        readiness={readiness}
        stats={{
          appliedToday,
          totalApps: apps.length,
          savedCount: apps.filter((a) => a.status === 'saved').length,
          appliedCount: apps.filter((a) => a.status === 'applied').length,
          oaCount: apps.filter((a) => a.status === 'oa').length,
          interviewCount: apps.filter((a) => a.status === 'interview').length,
          offerCount: apps.filter((a) => a.status === 'offer').length,
          completedTasks: tasks.filter((t) => t.status === 'completed').length,
          totalTasks: tasks.length,
          vaultItemCount: items.length,
        }}
        upcomingDeadlines={upcomingDeadlines}
        overdueFollowups={overdueFollowups}
        recentEmailEvents={emails.map((e) => ({
          id: e.id,
          senderDomain: e.senderDomain,
          detectedCompany: e.detectedCompany,
          detectedStage: e.detectedStage,
          confidenceScore: e.confidenceScore,
          processedAt: e.processedAt.toISOString(),
        }))}
        bragEntries={brags.map((b) => ({
          id: b.id,
          title: b.title,
          impactSummary: b.impactSummary,
          metrics: b.metrics,
          weekLabel: b.weekLabel,
        }))}
      />
    </AppShell>
  );
}
