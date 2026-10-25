import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  applications,
  canonicalJds,
  createDb,
  emailEvents,
  getPool,
  tailoredResumes,
  users,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import { processVaultEmbed } from '../src/processors/vault-embed.js';
import { processResumeTailor } from '../src/processors/resume-tailor.js';
import { processEmailIngest } from '../src/processors/email-ingest.js';
import { processVelocityAggregate } from '../src/processors/velocity-aggregate.js';
import { getObjectBuffer, purgeUserObjects } from '../src/lib/storage.js';

const runIntegration = Boolean(process.env.DATABASE_URL || process.env.RUN_DB_TESTS);

describe.skipIf(!runIntegration)('Worker processors (embed, tailor+Typst PDF, email ingest)', () => {
  const db = createDb(
    process.env.DATABASE_URL ??
      'postgresql://placementos:placementos_dev_password@127.0.0.1:5435/placementos',
  );

  let userId = '';
  let bulletId = '';
  let appId = '';
  let tailoredId = '';

  beforeAll(async () => {
    const [u] = await db
      .insert(users)
      .values({
        email: `worker-${Date.now()}@test.local`,
        fullName: 'Worker Test Engineer',
        headline: 'Distributed Systems',
      })
      .returning();
    userId = u!.id;

    const [item] = await db
      .insert(vaultItems)
      .values({
        userId,
        itemType: 'experience',
        title: 'Systems Intern',
        organization: 'CacheFlow',
      })
      .returning();

    const [b] = await db
      .insert(vaultBullets)
      .values({
        userId,
        vaultItemId: item!.id,
        rawText: 'Reduced Redis API latency by 45% across 12,000 requests/sec using Go and PostgreSQL.',
        skills: ['Redis', 'Go', 'PostgreSQL'],
      })
      .returning();
    bulletId = b!.id;

    const [app] = await db
      .insert(applications)
      .values({
        userId,
        companyName: 'CloudScale',
        roleTitle: 'Backend Intern',
        jdRawText: 'Need Go, Redis, and PostgreSQL experience for low latency services.',
        jdParsedSkills: ['Go', 'Redis', 'PostgreSQL'],
        status: 'applied',
      })
      .returning();
    appId = app!.id;

    const [tr] = await db
      .insert(tailoredResumes)
      .values({
        userId,
        applicationId: appId,
        jobStatus: 'queued',
      })
      .returning();
    tailoredId = tr!.id;
  });

  afterAll(async () => {
    if (userId) {
      await purgeUserObjects(userId);
      await db.delete(users).where(eq(users.id, userId));
    }
    await getPool().end();
  });

  it('embeds vault bullets with 1536-dim vectors idempotently', async () => {
    const res = await processVaultEmbed({ userId, bulletIds: [bulletId] });
    expect(res.embeddedCount).toBe(1);

    const [updated] = await db
      .select()
      .from(vaultBullets)
      .where(eq(vaultBullets.id, bulletId));
    expect(updated?.embedding?.length).toBe(1536);
  });

  it('tailors resume with verified sourceBulletId lineage and compiles Typst PDF', async () => {
    const res = await processResumeTailor({
      userId,
      applicationId: appId,
      tailoredResumeId: tailoredId,
      templateId: 'classic-ats-v1',
    });
    expect(res.unverifiedCount).toBe(0);

    const [row] = await db
      .select()
      .from(tailoredResumes)
      .where(eq(tailoredResumes.id, tailoredId));
    expect(row?.jobStatus).toBe('completed');
    expect(row?.sourceBulletIds).toContain(bulletId);
    expect(row?.pdfStorageKey).toBeTruthy();

    const pdf = await getObjectBuffer(row!.pdfStorageKey!);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('classifies inbound OA email, advances Kanban stage, and stores zero raw email body', async () => {
    const secretBody = 'Dear candidate, complete your HackerRank online assessment for CloudScale within 48 hours. PRIVATE_TOKEN_DO_NOT_SAVE';
    const res = await processEmailIngest({
      userId,
      senderDomain: 'hackerrankforwork.com',
      subject: 'Your Online Assessment invitation from CloudScale',
      textBody: secretBody,
      receivedAt: new Date().toISOString(),
    });

    expect(res.ignored).toBe(false);
    expect(res.detectedStage).toBe('oa');

    const [app] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, appId));
    expect(app?.status).toBe('oa');
    expect(app?.nextDeadline).toBeTruthy();

    const events = await db
      .select()
      .from(emailEvents)
      .where(eq(emailEvents.userId, userId));
    expect(events.length).toBe(1);
    expect(JSON.stringify(events[0])).not.toContain('PRIVATE_TOKEN_DO_NOT_SAVE');
  });

  it('aggregates Hiring Velocity strictly from shareAnonymizedSignals=true users with zero PII', async () => {
    const stamp = Date.now();
    const [optOutUser] = await db
      .insert(users)
      .values({
        email: `optout-${stamp}@test.local`,
        fullName: 'OptOut Candidate',
        shareAnonymizedSignals: false,
      })
      .returning();

    const [jd] = await db
      .insert(canonicalJds)
      .values({
        canonicalUrl: `https://jobs.lever.co/velocitytest/role-${stamp}`,
        contentHash: `hash-${stamp}`,
        companyNormalized: 'VelocityTest',
        roleNormalized: 'Platform Intern',
        requiredSkills: ['Go', 'Redis'],
      })
      .returning();

    const now = Date.now();
    await db.insert(applications).values([
      {
        userId,
        canonicalJdId: jd!.id,
        companyName: 'VelocityTest',
        roleTitle: 'Platform Intern',
        jdRawText: 'Go Redis service role',
        status: 'oa',
        appliedAt: new Date(now - 5 * 86400 * 1000),
        oaAt: new Date(now - 1 * 86400 * 1000),
      },
      {
        userId: optOutUser!.id,
        canonicalJdId: jd!.id,
        companyName: 'VelocityTest',
        roleTitle: 'Platform Intern',
        jdRawText: 'Go Redis service role',
        status: 'interview',
        appliedAt: new Date(now - 20 * 86400 * 1000),
        oaAt: new Date(now - 2 * 86400 * 1000),
        interviewAt: new Date(now - 1 * 86400 * 1000),
      },
    ]);

    try {
      const aggRes = await processVelocityAggregate({
        canonicalJdIds: [jd!.id],
        reconcileExact: true,
      });
      expect(aggRes.updatedCanonicalCount).toBe(1);

      const [updatedJd] = await db
        .select()
        .from(canonicalJds)
        .where(eq(canonicalJds.id, jd!.id));
      expect(updatedJd?.reportedAppliedCount).toBe(1);
      expect(updatedJd?.reportedOaCount).toBe(1);
      expect(updatedJd?.reportedInterviewCount).toBe(0);
      expect(updatedJd?.medianDaysToOa).toBe(4);
      expect(JSON.stringify(updatedJd)).not.toContain('OptOut Candidate');
      expect(JSON.stringify(updatedJd)).not.toContain('Worker Test Engineer');
    } finally {
      await db.delete(users).where(eq(users.id, optOutUser!.id));
      await db.delete(canonicalJds).where(eq(canonicalJds.id, jd!.id));
    }
  });
});
