'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  applications,
  bragEntries,
  checkAndRecordQuota,
  contacts,
  db,
  mockInterviews,
  outreachLogs,
  recomputeUserReadiness,
  roadmapTasks,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import {
  buildMockInterviewQuestions,
  draftVaultGroundedAnswer,
  evaluateMockInterview,
} from '@placementos/ai';
import {
  ContactRelationshipSchema,
  extractNumericMetrics,
  MockInterviewRequestSchema,
  OutreachChannelSchema,
} from '@placementos/shared';
import { requireActionUser } from '@/lib/auth';
import { enqueueGithubVerify, enqueueRoadmapGenerate } from '@/lib/queues';
import { runInlineGithubVerify, runInlineRoadmapGenerate } from '@/lib/inline-workers';

export async function refreshSkillGapAndRoadmap(targetRole?: string) {
  const user = await requireActionUser();
  const role =
    targetRole?.trim() || user.targetRoles[0] || 'Backend Software Engineer';

  const quota = await checkAndRecordQuota(db, user.id, 'roadmap_gen');
  if (!quota.allowed) {
    throw new Error(`Monthly roadmap refresh quota reached (${quota.used}/${quota.limit}).`);
  }

  const enq = await enqueueRoadmapGenerate({
    userId: user.id,
    targetRole: role,
    canonicalJdIds: [],
  });
  if (!enq.hasWorker) {
    await runInlineRoadmapGenerate(user.id, role);
  }

  const readiness = await recomputeUserReadiness(db, user.id);
  revalidatePath('/learn');
  revalidatePath('/dashboard');
  return readiness;
}

export async function completeRoadmapTask(taskId: string, proofUrl?: string) {
  const user = await requireActionUser();
  const [task] = await db
    .select()
    .from(roadmapTasks)
    .where(and(eq(roadmapTasks.id, taskId), eq(roadmapTasks.userId, user.id)))
    .limit(1);
  if (!task) throw new Error('Roadmap task not found.');

  if (task.taskType === 'micro_project' && proofUrl && proofUrl.trim().startsWith('http')) {
    const cleanUrl = proofUrl.trim();
    const enq = await enqueueGithubVerify({
      userId: user.id,
      repoUrl: cleanUrl,
      roadmapTaskId: task.id,
    });
    if (!enq.hasWorker) {
      await runInlineGithubVerify(user.id, cleanUrl, task.id);
    }
  } else {
    await db
      .update(roadmapTasks)
      .set({
        status: 'completed',
        ...(proofUrl ? { proofUrl: proofUrl.trim() } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(roadmapTasks.id, taskId), eq(roadmapTasks.userId, user.id)));
  }

  const readiness = await recomputeUserReadiness(db, user.id);
  revalidatePath('/learn');
  revalidatePath('/vault');
  revalidatePath('/dashboard');
  return readiness;
}

const ContactInputSchema = z.object({
  applicationId: z.string().uuid().optional().nullable(),
  companyName: z.string().trim().min(1).max(140),
  fullName: z.string().trim().min(2).max(140),
  roleTitle: z.string().trim().max(140).optional(),
  linkedinUrl: z.string().trim().optional(),
  email: z.string().trim().optional(),
  relationshipType: ContactRelationshipSchema.default('alumni'),
  initialMessage: z.string().trim().min(5).max(1000),
  channel: OutreachChannelSchema.default('linkedin'),
});

export async function createContactAndLogOutreach(
  rawInput: z.infer<typeof ContactInputSchema>,
) {
  const user = await requireActionUser();
  const input = ContactInputSchema.parse(rawInput);

  const now = new Date();
  const nextFollowUpAt = new Date(now.getTime() + 5 * 86400 * 1000);

  const [contact] = await db
    .insert(contacts)
    .values({
      userId: user.id,
      applicationId: input.applicationId || null,
      companyName: input.companyName,
      fullName: input.fullName,
      roleTitle: input.roleTitle || null,
      linkedinUrl: input.linkedinUrl || null,
      email: input.email || null,
      relationshipType: input.relationshipType,
      lastContactedAt: now,
      nextFollowUpAt,
    })
    .returning();

  await db.insert(outreachLogs).values({
    userId: user.id,
    contactId: contact!.id,
    channel: input.channel,
    messageSummary: input.initialMessage,
  });

  revalidatePath('/pipeline');
  revalidatePath('/dashboard');
  return contact!;
}

export async function logFollowUpOutreach(
  contactId: string,
  channel: 'linkedin' | 'email' | 'other',
  messageSummary: string,
) {
  const user = await requireActionUser();
  const now = new Date();
  const nextFollowUpAt = new Date(now.getTime() + 5 * 86400 * 1000);

  const [updated] = await db
    .update(contacts)
    .set({ lastContactedAt: now, nextFollowUpAt })
    .where(and(eq(contacts.id, contactId), eq(contacts.userId, user.id)))
    .returning();

  if (!updated) throw new Error('Contact not found.');

  await db.insert(outreachLogs).values({
    userId: user.id,
    contactId,
    channel,
    messageSummary: messageSummary.trim(),
  });

  revalidatePath('/pipeline');
  revalidatePath('/dashboard');
}

export async function generateColdOutreachDraft(applicationId: string) {
  const user = await requireActionUser();
  const [app] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.userId, user.id)))
    .limit(1);
  if (!app) throw new Error('Application not found.');

  const bullets = await db
    .select({
      id: vaultBullets.id,
      rawText: vaultBullets.rawText,
      itemTitle: vaultItems.title,
    })
    .from(vaultBullets)
    .innerJoin(vaultItems, eq(vaultBullets.vaultItemId, vaultItems.id))
    .where(eq(vaultBullets.userId, user.id))
    .limit(3);

  return draftVaultGroundedAnswer({
    questionText: `Write a crisp 2-sentence referral outreach DM for ${app.roleTitle} at ${app.companyName} referencing my verified work.`,
    companyName: app.companyName,
    roleTitle: app.roleTitle,
    candidateBullets: bullets,
    maxChars: 420,
  });
}

export async function getMockQuestionsForApplication(applicationId: string) {
  const user = await requireActionUser();
  const [app] = await db
    .select()
    .from(applications)
    .where(and(eq(applications.id, applicationId), eq(applications.userId, user.id)))
    .limit(1);
  if (!app) throw new Error('Application not found.');

  const bullets = await db
    .select({
      id: vaultBullets.id,
      rawText: vaultBullets.rawText,
      skills: vaultBullets.skills,
      itemTitle: vaultItems.title,
    })
    .from(vaultBullets)
    .innerJoin(vaultItems, eq(vaultBullets.vaultItemId, vaultItems.id))
    .where(eq(vaultBullets.userId, user.id))
    .limit(6);

  return buildMockInterviewQuestions({
    companyName: app.companyName,
    roleTitle: app.roleTitle,
    jdSkills: app.jdParsedSkills,
    vaultBullets: bullets,
  });
}

export async function submitMockInterview(
  rawInput: z.infer<typeof MockInterviewRequestSchema>,
) {
  const user = await requireActionUser();
  const input = MockInterviewRequestSchema.parse(rawInput);

  const [app] = await db
    .select()
    .from(applications)
    .where(
      and(eq(applications.id, input.applicationId), eq(applications.userId, user.id)),
    )
    .limit(1);
  if (!app) throw new Error('Application not found.');

  const feedback = await evaluateMockInterview({
    roleTitle: app.roleTitle,
    companyName: app.companyName,
    jdSkills: app.jdParsedSkills,
    answers: input.answers,
  });

  const [saved] = await db
    .insert(mockInterviews)
    .values({
      userId: user.id,
      applicationId: app.id,
      questions: input.answers.map((a) => ({
        question: a.question,
        focusSkill: app.jdParsedSkills[0] ?? 'Engineering',
      })),
      feedback,
      overallScore: feedback.overallScore,
    })
    .returning();

  if (feedback.suggestedDrills.length > 0) {
    await db.insert(roadmapTasks).values(
      feedback.suggestedDrills.map((d) => ({
        userId: user.id,
        skillName: d.skillName,
        taskType: 'drill' as const,
        title: d.title,
        description: d.description,
        benchmarkCriteria: 'Practice 90-second STAR response with quantified outcome.',
        status: 'todo' as const,
        sprintWeek: 1,
      })),
    );
  }

  revalidatePath('/pipeline');
  revalidatePath('/learn');
  return saved!;
}

const BragEntrySchema = z.object({
  title: z.string().trim().min(3).max(160),
  impactSummary: z.string().trim().min(10).max(600),
  weekLabel: z.string().trim().min(3).max(40),
  applicationId: z.string().uuid().optional().nullable(),
});

export async function addBragDocEntry(rawInput: z.infer<typeof BragEntrySchema>) {
  const user = await requireActionUser();
  const input = BragEntrySchema.parse(rawInput);

  const [entry] = await db
    .insert(bragEntries)
    .values({
      userId: user.id,
      applicationId: input.applicationId || null,
      title: input.title,
      impactSummary: input.impactSummary,
      metrics: extractNumericMetrics(input.impactSummary),
      weekLabel: input.weekLabel,
    })
    .returning();

  revalidatePath('/dashboard');
  return entry!;
}
