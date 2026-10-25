import { and, eq } from 'drizzle-orm';
import {
  applications,
  createDb,
  recomputeUserReadiness,
  roadmapTasks,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import { generateDomainTwistedRoadmap } from '@placementos/ai';
import {
  RoadmapGenerateJobSchema,
  type RoadmapGenerateJob,
} from '@placementos/shared';

export async function processRoadmapGenerate(payload: RoadmapGenerateJob) {
  const input = RoadmapGenerateJobSchema.parse(payload);
  const db = createDb();

  const [userApps, userBullets, userItems] = await Promise.all([
    db.select().from(applications).where(eq(applications.userId, input.userId)),
    db
      .select({ skills: vaultBullets.skills })
      .from(vaultBullets)
      .where(eq(vaultBullets.userId, input.userId)),
    db
      .select({ title: vaultItems.title, itemType: vaultItems.itemType })
      .from(vaultItems)
      .where(eq(vaultItems.userId, input.userId)),
  ]);

  const userSkillSet = new Set(
    userBullets.flatMap((b) => b.skills.map((s) => s.toLowerCase())),
  );

  const frequency = new Map<string, number>();
  for (const app of userApps) {
    for (const skill of app.jdParsedSkills) {
      if (!userSkillSet.has(skill.toLowerCase())) {
        frequency.set(skill, (frequency.get(skill) ?? 0) + 1);
      }
    }
  }

  const missingSkills = Array.from(frequency.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([skill]) => skill);

  if (missingSkills.length === 0) {
    return { generatedCount: 0 };
  }

  const existingDomains = userItems
    .filter((i) => i.itemType === 'project' || i.itemType === 'experience')
    .map((i) => i.title);

  const draftedTasks = await generateDomainTwistedRoadmap({
    targetRole: input.targetRole,
    missingSkills,
    existingDomains,
  });

  if (draftedTasks.length > 0) {
    // Keep completed tasks intact; refresh pending todo tasks atomically
    await db
      .delete(roadmapTasks)
      .where(
        and(
          eq(roadmapTasks.userId, input.userId),
          eq(roadmapTasks.status, 'todo'),
        ),
      );

    await db.insert(roadmapTasks).values(
      draftedTasks.map((task) => ({
        userId: input.userId,
        skillName: task.skillName,
        taskType: task.taskType,
        title: task.title,
        description: task.description,
        benchmarkCriteria: task.benchmarkCriteria,
        status: 'todo' as const,
        sprintWeek: task.sprintWeek,
      })),
    );
  }

  await recomputeUserReadiness(db, input.userId);
  return { generatedCount: draftedTasks.length };
}
