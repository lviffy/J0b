import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import {
  applications,
  canonicalJds,
  computeHiringVelocityFromCanonical,
  createDb,
  users,
} from '@placementos/db';
import {
  VelocityAggregateJobSchema,
  type VelocityAggregateJob,
} from '@placementos/shared';

function computeMedian(numbers: number[]): number | null {
  if (numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw =
    sorted.length % 2 === 1
      ? sorted[mid]!
      : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return Math.round(raw * 10) / 10;
}

/**
 * Scheduled privacy-preserving Hiring Velocity & Ghost-Job aggregator.
 * Aggregates ONLY rows where users.shareAnonymizedSignals = true and never copies PII to canonical_jds.
 */
export async function processVelocityAggregate(
  payload: VelocityAggregateJob = { reconcileExact: false },
) {
  const input = VelocityAggregateJobSchema.parse(payload);
  const db = createDb();

  const jdRows =
    input.canonicalJdIds && input.canonicalJdIds.length > 0
      ? await db
          .select()
          .from(canonicalJds)
          .where(inArray(canonicalJds.id, input.canonicalJdIds))
      : await db.select().from(canonicalJds);

  if (jdRows.length === 0) {
    return { updatedCanonicalCount: 0, staleFlaggedApps: 0 };
  }

  const jdIds = jdRows.map((j) => j.id);

  // Strictly opt-in anonymized telemetry rows (no PII fields selected)
  const optedInApps = await db
    .select({
      canonicalJdId: applications.canonicalJdId,
      status: applications.status,
      appliedAt: applications.appliedAt,
      oaAt: applications.oaAt,
      interviewAt: applications.interviewAt,
    })
    .from(applications)
    .innerJoin(users, eq(applications.userId, users.id))
    .where(
      and(
        eq(users.shareAnonymizedSignals, true),
        isNotNull(applications.canonicalJdId),
        inArray(applications.canonicalJdId, jdIds),
      ),
    );

  const grouped = new Map<
    string,
    { applied: number; oa: number; interview: number; oaDurationsDays: number[] }
  >();

  for (const row of optedInApps) {
    const cid = row.canonicalJdId;
    if (!cid) continue;
    const acc = grouped.get(cid) ?? {
      applied: 0,
      oa: 0,
      interview: 0,
      oaDurationsDays: [],
    };

    const hasApplied =
      Boolean(row.appliedAt) ||
      row.status === 'applied' ||
      row.status === 'oa' ||
      row.status === 'interview' ||
      row.status === 'offer' ||
      row.status === 'rejected';
    const hasOa =
      Boolean(row.oaAt) ||
      row.status === 'oa' ||
      row.status === 'interview' ||
      row.status === 'offer';
    const hasInterview =
      Boolean(row.interviewAt) ||
      row.status === 'interview' ||
      row.status === 'offer';

    if (hasApplied) acc.applied += 1;
    if (hasOa) acc.oa += 1;
    if (hasInterview) acc.interview += 1;

    if (row.appliedAt && row.oaAt) {
      const days = Math.max(
        0,
        (row.oaAt.getTime() - row.appliedAt.getTime()) / (1000 * 60 * 60 * 24),
      );
      acc.oaDurationsDays.push(days);
    }

    grouped.set(cid, acc);
  }

  let updatedCanonicalCount = 0;
  let staleFlaggedApps = 0;

  for (const jd of jdRows) {
    const agg = grouped.get(jd.id);
    const nextApplied = input.reconcileExact
      ? (agg?.applied ?? 0)
      : Math.max(jd.reportedAppliedCount, agg?.applied ?? 0);
    const nextOa = input.reconcileExact
      ? (agg?.oa ?? 0)
      : Math.max(jd.reportedOaCount, agg?.oa ?? 0);
    const nextInterview = input.reconcileExact
      ? (agg?.interview ?? 0)
      : Math.max(jd.reportedInterviewCount, agg?.interview ?? 0);
    const computedMedian = computeMedian(agg?.oaDurationsDays ?? []);
    const nextMedian = computedMedian ?? jd.medianDaysToOa;

    const [updatedJd] = await db
      .update(canonicalJds)
      .set({
        reportedAppliedCount: nextApplied,
        reportedOaCount: nextOa,
        reportedInterviewCount: nextInterview,
        medianDaysToOa: nextMedian,
      })
      .where(eq(canonicalJds.id, jd.id))
      .returning();

    updatedCanonicalCount += 1;

    if (updatedJd) {
      const velocity = computeHiringVelocityFromCanonical(updatedJd);
      if (velocity.status === 'stale') {
        const flagged = await db
          .update(applications)
          .set({ isGhostFlagged: true, updatedAt: new Date() })
          .where(
            and(
              eq(applications.canonicalJdId, jd.id),
              eq(applications.isGhostFlagged, false),
            ),
          )
          .returning({ id: applications.id });
        staleFlaggedApps += flagged.length;
      }
    }
  }

  return { updatedCanonicalCount, staleFlaggedApps };
}
