import { and, eq, sql } from 'drizzle-orm';
import {
  applications,
  canonicalJds,
  createDb,
  emailEvents,
  users,
} from '@placementos/db';
import { classifyInboundEmail } from '@placementos/ai';
import { EmailIngestJobSchema, type EmailIngestJob } from '@placementos/shared';

export async function processEmailIngest(payload: EmailIngestJob) {
  const input = EmailIngestJobSchema.parse(payload);
  let transientBody = input.textBody;

  try {
    const classification = await classifyInboundEmail({
      subject: input.subject,
      senderDomain: input.senderDomain,
      textBody: transientBody,
    });

    if (!classification.isJobRelated) {
      return { ignored: true };
    }

    const db = createDb();
    const userApps = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, input.userId));

    const matchedApp = userApps.find((app) => {
      if (classification.company) {
        const c = classification.company.toLowerCase();
        if (
          app.companyName.toLowerCase().includes(c) ||
          c.includes(app.companyName.toLowerCase())
        ) {
          return true;
        }
      }
      return input.subject.toLowerCase().includes(app.companyName.toLowerCase());
    });

    const detectedDeadline = classification.deadlineIso
      ? new Date(classification.deadlineIso)
      : null;

    await db.insert(emailEvents).values({
      userId: input.userId,
      applicationId: matchedApp?.id ?? null,
      senderDomain: input.senderDomain,
      detectedCompany: classification.company ?? matchedApp?.companyName ?? null,
      detectedStage: classification.stage,
      detectedDeadline,
      confidenceScore: classification.confidence,
    });

    if (
      matchedApp &&
      classification.stage !== 'other' &&
      classification.confidence >= 0.7
    ) {
      const updates: Partial<typeof applications.$inferInsert> = {
        status: classification.stage,
        updatedAt: new Date(),
      };
      if (detectedDeadline) updates.nextDeadline = detectedDeadline;
      if (classification.stage === 'oa') updates.oaAt = new Date();
      if (classification.stage === 'interview') updates.interviewAt = new Date();

      await db
        .update(applications)
        .set(updates)
        .where(
          and(
            eq(applications.id, matchedApp.id),
            eq(applications.userId, input.userId),
          ),
        );

      const [user] = await db
        .select({ shareAnonymizedSignals: users.shareAnonymizedSignals })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (user?.shareAnonymizedSignals && matchedApp.canonicalJdId) {
        if (classification.stage === 'oa') {
          await db
            .update(canonicalJds)
            .set({ reportedOaCount: sql`${canonicalJds.reportedOaCount} + 1` })
            .where(eq(canonicalJds.id, matchedApp.canonicalJdId));
        } else if (classification.stage === 'interview') {
          await db
            .update(canonicalJds)
            .set({
              reportedInterviewCount: sql`${canonicalJds.reportedInterviewCount} + 1`,
            })
            .where(eq(canonicalJds.id, matchedApp.canonicalJdId));
        }
      }
    }

    return {
      ignored: false,
      matchedApplicationId: matchedApp?.id ?? null,
      detectedStage: classification.stage,
    };
  } finally {
    // SECURITY INVARIANT: Drop raw inbound email body immediately after classification.
    transientBody = '';
  }
}
