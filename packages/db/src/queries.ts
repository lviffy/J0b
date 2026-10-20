import { and, cosineDistance, desc, eq, gte, sql } from 'drizzle-orm';
import { createDb, type Database } from './client.js';
import {
  applications,
  canonicalJds,
  emailAliases,
  roadmapTasks,
  tailoredResumes,
  usageLedger,
  users,
  vaultBullets,
  vaultItems,
} from './schema.js';
import {
  computeReadinessScore,
  PLAN_ENTITLEMENTS,
  type HiringVelocity,
  type PlanTier,
  type UsageActionType,
} from '@placementos/shared';

export function currentMonthPeriodKey(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function ensureEmailAlias(db: Database, userId: string) {
  const existing = await db.query.emailAliases?.findFirst({
    where: eq(emailAliases.userId, userId),
  });
  if (existing) return existing;

  const token = crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  const [inserted] = await db
    .insert(emailAliases)
    .values({ userId, aliasToken: token })
    .onConflictDoNothing()
    .returning();

  if (inserted) return inserted;
  const fallback = await db
    .select()
    .from(emailAliases)
    .where(eq(emailAliases.userId, userId))
    .limit(1);
  return fallback[0]!;
}

export async function checkAndRecordQuota(
  db: Database,
  userId: string,
  actionType: UsageActionType,
): Promise<{ allowed: boolean; used: number; limit: number; planTier: PlanTier }> {
  const [userRow] = await db
    .select({
      planTier: users.planTier,
      planExpiresAt: users.planExpiresAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) {
    return { allowed: false, used: 0, limit: 0, planTier: 'free' };
  }

  let effectiveTier: PlanTier = userRow.planTier;
  if (
    effectiveTier !== 'free' &&
    userRow.planExpiresAt &&
    userRow.planExpiresAt.getTime() < Date.now()
  ) {
    effectiveTier = 'free';
  }

  const ent = PLAN_ENTITLEMENTS[effectiveTier];
  const periodKey = currentMonthPeriodKey();

  const limitMap: Record<UsageActionType, number> = {
    jd_clip: ent.monthlyJdClips,
    resume_tailor: ent.monthlyTailoredResumes,
    qa_draft: ent.monthlyQaDrafts,
    roadmap_gen: effectiveTier === 'free' ? 3 : 30,
    repo_verify: ent.monthlyRepoVerifications,
  };
  const limit = limitMap[actionType];

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(usageLedger)
    .where(
      and(
        eq(usageLedger.userId, userId),
        eq(usageLedger.actionType, actionType),
        eq(usageLedger.periodKey, periodKey),
      ),
    );

  const used = countRow?.count ?? 0;
  if (used >= limit) {
    return { allowed: false, used, limit, planTier: effectiveTier };
  }

  await db.insert(usageLedger).values({
    userId,
    actionType,
    periodKey,
  });

  return { allowed: true, used: used + 1, limit, planTier: effectiveTier };
}

export async function retrieveTopVaultBullets(
  db: Database,
  userId: string,
  jdEmbedding: number[] | null,
  limit = 14,
) {
  if (jdEmbedding && jdEmbedding.length === 1536) {
    const similarity = sql<number>`1 - (${cosineDistance(vaultBullets.embedding, jdEmbedding)})`;
    const rows = await db
      .select({
        bullet: vaultBullets,
        item: vaultItems,
        similarity,
      })
      .from(vaultBullets)
      .innerJoin(vaultItems, eq(vaultBullets.vaultItemId, vaultItems.id))
      .where(eq(vaultBullets.userId, userId))
      .orderBy(desc(similarity), vaultBullets.sortOrder)
      .limit(limit);

    if (rows.length > 0) return rows;
  }

  return db
    .select({
      bullet: vaultBullets,
      item: vaultItems,
      similarity: sql<number>`0.5`,
    })
    .from(vaultBullets)
    .innerJoin(vaultItems, eq(vaultBullets.vaultItemId, vaultItems.id))
    .where(eq(vaultBullets.userId, userId))
    .orderBy(vaultBullets.sortOrder)
    .limit(limit);
}

export async function recomputeUserReadiness(db: Database, userId: string) {
  const [userItems, userBullets, userApps, userTasks, userTailors] = await Promise.all([
    db.select().from(vaultItems).where(eq(vaultItems.userId, userId)),
    db.select().from(vaultBullets).where(eq(vaultBullets.userId, userId)),
    db.select().from(applications).where(eq(applications.userId, userId)),
    db.select().from(roadmapTasks).where(eq(roadmapTasks.userId, userId)),
    db
      .select({ id: tailoredResumes.id })
      .from(tailoredResumes)
      .where(
        and(
          eq(tailoredResumes.userId, userId),
          eq(tailoredResumes.jobStatus, 'completed'),
        ),
      ),
  ]);

  const userSkills = Array.from(
    new Set(userBullets.flatMap((b) => b.skills)),
  );
  const requiredSkills = Array.from(
    new Set(userApps.flatMap((a) => a.jdParsedSkills)),
  );

  const breakdown = computeReadinessScore({
    requiredSkills,
    userSkills,
    vaultItems: userItems.map((i) => ({
      itemType: i.itemType,
      verificationTier: i.verificationTier,
    })),
    completedRoadmapTasks: userTasks.filter((t) => t.status === 'completed').length,
    totalRoadmapTasks: userTasks.length,
    tailoredApplicationCount: userTailors.length,
  });

  await db
    .update(users)
    .set({ readinessScore: breakdown.overallScore, updatedAt: new Date() })
    .where(eq(users.id, userId));

  return breakdown;
}

export function computeHiringVelocityFromCanonical(
  jd: typeof canonicalJds.$inferSelect,
): HiringVelocity {
  const daysSeen = Math.max(
    0,
    Math.floor((Date.now() - jd.firstSeenAt.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const applied = jd.reportedAppliedCount;
  const callbacks = jd.reportedOaCount + jd.reportedInterviewCount;
  const callbackRate =
    applied >= 3 ? Math.min(100, Math.round((callbacks / applied) * 100)) : null;

  let status: HiringVelocity['status'] = 'insufficient_data';
  if (applied >= 5 || jd.clipCount >= 5) {
    if (daysSeen > 45 && (callbackRate === null || callbackRate < 10)) {
      status = 'stale';
    } else if (callbackRate !== null && callbackRate >= 25) {
      status = 'active';
    } else if (daysSeen > 30) {
      status = 'slow';
    } else {
      status = 'active';
    }
  } else if (daysSeen <= 14) {
    status = 'active';
  }

  return {
    status,
    daysSeen,
    clipCount: jd.clipCount,
    reportedAppliedCount: applied,
    reportedOaCount: jd.reportedOaCount,
    reportedInterviewCount: jd.reportedInterviewCount,
    reportedCallbackRate: callbackRate,
    medianDaysToOa: jd.medianDaysToOa,
  };
}

export async function getUserUsageSummary(db: Database, userId: string) {
  const periodKey = currentMonthPeriodKey();
  const rows = await db
    .select({
      actionType: usageLedger.actionType,
      count: sql<number>`count(*)::int`,
    })
    .from(usageLedger)
    .where(and(eq(usageLedger.userId, userId), eq(usageLedger.periodKey, periodKey)))
    .groupBy(usageLedger.actionType);

  const counts: Record<UsageActionType, number> = {
    jd_clip: 0,
    resume_tailor: 0,
    qa_draft: 0,
    roadmap_gen: 0,
    repo_verify: 0,
  };
  for (const r of rows) {
    counts[r.actionType] = r.count;
  }
  return counts;
}

export async function getRecentCanonicalJds(db: Database, days = 30) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return db
    .select()
    .from(canonicalJds)
    .where(gte(canonicalJds.lastSeenAt, cutoff))
    .orderBy(desc(canonicalJds.clipCount))
    .limit(50);
}

export { createDb };
