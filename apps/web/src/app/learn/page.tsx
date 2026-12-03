import { asc, eq } from 'drizzle-orm';
import {
  applications,
  db,
  recomputeUserReadiness,
  roadmapTasks,
  vaultBullets,
} from '@placementos/db';
import { requireSessionUser } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { LearnClient } from '@/components/LearnClient';

export default async function LearnPage() {
  const user = await requireSessionUser();
  const [readiness, apps, bullets, tasks] = await Promise.all([
    recomputeUserReadiness(db, user.id),
    db.select().from(applications).where(eq(applications.userId, user.id)),
    db.select({ skills: vaultBullets.skills }).from(vaultBullets).where(eq(vaultBullets.userId, user.id)),
    db
      .select()
      .from(roadmapTasks)
      .where(eq(roadmapTasks.userId, user.id))
      .orderBy(asc(roadmapTasks.sprintWeek), asc(roadmapTasks.createdAt)),
  ]);

  const vaultSkills = Array.from(
    new Set(bullets.flatMap((b) => b.skills)),
  ).sort((a, b) => a.localeCompare(b));

  const userSkillSet = new Set(vaultSkills.map((s) => s.toLowerCase()));

  const demandMap = new Map<string, number>();
  for (const app of apps) {
    for (const s of app.jdParsedSkills) {
      demandMap.set(s, (demandMap.get(s) ?? 0) + 1);
    }
  }

  const skillGaps = Array.from(demandMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([skill, demandCount]) => ({
      skill,
      demandCount,
      inVault: userSkillSet.has(skill.toLowerCase()),
    }));

  return (
    <AppShell user={{ ...user, readinessScore: readiness.overallScore }}>
      <LearnClient
        userFullName={user.fullName}
        targetRoles={user.targetRoles}
        targetRole={user.targetRoles[0] ?? 'Backend Software Engineer'}
        currentProfile={{
          fullName: user.fullName,
          headline: user.headline,
          phone: user.phone,
          location: user.location,
          graduationYear: user.graduationYear,
          githubUrl: user.githubUrl,
          linkedinUrl: user.linkedinUrl,
          portfolioUrl: user.portfolioUrl,
        }}
        readiness={readiness}
        vaultSkills={vaultSkills}
        skillGaps={skillGaps}
        tasks={tasks.map((t) => ({
          id: t.id,
          skillName: t.skillName,
          taskType: t.taskType,
          title: t.title,
          description: t.description,
          benchmarkCriteria: t.benchmarkCriteria,
          status: t.status,
          proofUrl: t.proofUrl,
          convertedVaultItemId: t.convertedVaultItemId,
          sprintWeek: t.sprintWeek,
        }))}
      />
    </AppShell>
  );
}
