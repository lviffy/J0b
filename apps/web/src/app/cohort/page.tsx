import { eq, inArray } from 'drizzle-orm';
import { applications, db, users, vaultItems } from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default async function CohortPage() {
  const user = await requireSessionUser();
  const cohortLabel = user.cohortName || 'NIT-2026-Systems';

  const cohortStudents = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      readinessScore: users.readinessScore,
      targetRoles: users.targetRoles,
    })
    .from(users)
    .where(eq(users.cohortName, cohortLabel));

  const studentIds = cohortStudents.map((s) => s.id);
  const [cohortApps, cohortItems] =
    studentIds.length > 0
      ? await Promise.all([
          db.select().from(applications).where(inArray(applications.userId, studentIds)),
          db.select().from(vaultItems).where(inArray(vaultItems.userId, studentIds)),
        ])
      : [[], []];

  const avgReadiness =
    cohortStudents.length > 0
      ? Math.round(
          cohortStudents.reduce((acc, s) => acc + s.readinessScore, 0) /
            cohortStudents.length,
        )
      : 0;

  const verifiedProjectCount = cohortItems.filter(
    (i) => i.verificationTier !== 'self_reported',
  ).length;

  const missingSkillCounts = new Map<string, number>();
  for (const app of cohortApps) {
    for (const s of app.missingSkills) {
      missingSkillCounts.set(s, (missingSkillCounts.get(s) ?? 0) + 1);
    }
  }
  const topGaps = Array.from(missingSkillCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const funnelCounts = {
    saved: cohortApps.filter((a) => a.status === 'saved').length,
    applied: cohortApps.filter((a) => a.status === 'applied').length,
    oa: cohortApps.filter((a) => a.status === 'oa').length,
    interview: cohortApps.filter((a) => a.status === 'interview').length,
    offer: cohortApps.filter((a) => a.status === 'offer').length,
  };

  return (
    <AppShell user={user}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
              Coordinator Cohort Analytics
            </h1>
            <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">
              Read-only readiness and verified proof-of-work summary for cohort{' '}
              <Badge variant="cobalt" className="ml-1 font-mono-code">
                {cohortLabel}
              </Badge>
              .
            </p>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { label: 'Active Cohort Candidates', value: cohortStudents.length },
            { label: 'Mean Readiness Score', value: `${avgReadiness}%` },
            { label: 'Repo-Verified Projects', value: verifiedProjectCount },
            { label: 'Total Tracked Applications', value: cohortApps.length },
          ].map((stat) => (
            <Card key={stat.label}>
              <CardContent className="p-4">
                <div className="text-[12.5px] font-medium text-[var(--ink-muted)]">
                  {stat.label}
                </div>
                <div className="mt-1 font-display text-[26px] font-extrabold tabular-nums text-[var(--ink-primary)]">
                  {stat.value}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Funnel Conversion */}
          <Card className="lg:col-span-6">
            <CardHeader className="border-b border-[var(--border-hairline)] pb-3">
              <CardTitle className="text-[16px]">Anonymized Cohort Funnel</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 pt-4">
              {(
                [
                  ['Saved JDs', funnelCounts.saved],
                  ['Applied', funnelCounts.applied],
                  ['Online Assessments (OA)', funnelCounts.oa],
                  ['Interviews', funnelCounts.interview],
                  ['Offers', funnelCounts.offer],
                ] as const
              ).map(([label, count]) => {
                const pct =
                  cohortApps.length > 0
                    ? Math.round((count / cohortApps.length) * 100)
                    : 0;
                return (
                  <div key={label} className="space-y-1.5">
                    <div className="flex justify-between text-[13px]">
                      <span className="font-medium text-[var(--ink-primary)]">{label}</span>
                      <span className="font-mono-code font-semibold tabular-nums text-[var(--accent)]">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <Progress value={pct} />
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Cohort Skill Gaps */}
          <Card className="lg:col-span-6">
            <CardHeader className="border-b border-[var(--border-hairline)] pb-3">
              <CardTitle className="text-[16px]">Top Recurring Batch Skill Gaps</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {topGaps.length === 0 ? (
                <p className="text-[13.5px] text-[var(--ink-muted)]">
                  No batch skill gaps recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {topGaps.map(([skill, count]) => (
                    <div
                      key={skill}
                      className="flex items-center justify-between py-2.5 text-[13.5px] first:pt-0 last:pb-0"
                    >
                      <span className="font-semibold text-[var(--ink-primary)]">{skill}</span>
                      <Badge variant="warning" className="font-mono-code tabular-nums">
                        {count} missing across cohort JDs
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Cohort Member Readiness Table */}
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] py-3.5">
            <CardTitle className="text-[15.5px]">Cohort Readiness Roster</CardTitle>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Candidate</TableHead>
                <TableHead>Target Roles</TableHead>
                <TableHead>Readiness</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cohortStudents.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.fullName}</TableCell>
                  <TableCell className="text-[var(--ink-secondary)]">
                    {s.targetRoles.join(', ') || 'General SWE'}
                  </TableCell>
                  <TableCell>
                    <Badge variant="cobalt" className="font-mono-code font-bold tabular-nums">
                      {s.readinessScore}%
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </AppShell>
  );
}
