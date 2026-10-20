import { eq } from 'drizzle-orm';
import { createDb, getPool } from './client.js';
import {
  applications,
  bragEntries,
  canonicalJds,
  contacts,
  emailAliases,
  emailEvents,
  outreachLogs,
  roadmapTasks,
  tailoredResumes,
  users,
  vaultBullets,
  vaultItems,
} from './schema.js';
import {
  canonicalizeJdUrl,
  computeJdContentHash,
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeCompanyName,
  normalizeRoleTitle,
} from '@placementos/shared';
import { recomputeUserReadiness } from './queries.js';

function simpleEmbedding1536(text: string): number[] {
  const vec = new Array<number>(1536).fill(0);
  const tokens = text.toLowerCase().split(/\W+/).filter(Boolean);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    const idx = h % 1536;
    vec[idx] = (vec[idx] ?? 0) + 1;
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export async function seedSampleData() {
  const db = createDb();

  const demoEmail = 'riya@placementos.app';
  let [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, demoEmail))
    .limit(1);

  if (!user) {
    [user] = await db
      .insert(users)
      .values({
        email: demoEmail,
        emailVerified: true,
        fullName: 'Riya Kulkarni',
        headline: 'Final-Year CS · Backend & Distributed Systems',
        location: 'Bengaluru, IN',
        phone: '+91-9876543210',
        githubUrl: 'https://github.com/riya-kulkarni',
        linkedinUrl: 'https://linkedin.com/in/riya-kulkarni',
        portfolioUrl: 'https://riya.dev',
        graduationYear: 2026,
        targetRoles: ['Backend SWE Intern', 'Platform Engineer New Grad'],
        planTier: 'season_pass',
        planExpiresAt: new Date(Date.now() + 85 * 86400 * 1000),
        cohortName: 'NIT-2026-Systems',
        dailyAppTarget: 3,
      })
      .returning();
  }

  const userId = user!.id;

  const existingItems = await db
    .select()
    .from(vaultItems)
    .where(eq(vaultItems.userId, userId));

  if (existingItems.length === 0) {
    const [expItem] = await db
      .insert(vaultItems)
      .values({
        userId,
        itemType: 'experience',
        title: 'Backend Engineering Intern',
        organization: 'FinPay Core',
        location: 'Bengaluru',
        startDate: '2025-05-12',
        endDate: '2025-08-18',
        isCurrent: false,
        verificationTier: 'self_reported',
      })
      .returning();

    const [projItem] = await db
      .insert(vaultItems)
      .values({
        userId,
        itemType: 'project',
        title: 'PulseLimiter Gateway',
        organization: 'Open Source',
        proofUrl: 'https://github.com/riya-kulkarni/pulselimiter',
        verificationTier: 'benchmark_verified',
        verificationMetadata: {
          owner: 'riya-kulkarni',
          repo: 'pulselimiter',
          hasTests: true,
          hasReadme: true,
          languages: ['Go', 'TypeScript'],
          verifiedSkills: ['Go', 'Redis', 'Docker', 'k6'],
        },
      })
      .returning();

    const [eduItem] = await db
      .insert(vaultItems)
      .values({
        userId,
        itemType: 'education',
        title: 'B.Tech in Computer Science & Engineering (CGPA 8.9/10)',
        organization: 'National Institute of Technology',
        location: 'Karnataka',
        startDate: '2022-08-01',
        endDate: '2026-05-15',
      })
      .returning();

    const rawBullets = [
      {
        vaultItemId: expItem!.id,
        rawText:
          'Reduced checkout webhook p99 latency by 42% (from 190ms to 110ms) using Redis pipelining and PostgreSQL partial indexes in Node.js.',
        sortOrder: 0,
      },
      {
        vaultItemId: expItem!.id,
        rawText:
          'Processed 18,000 daily idempotent payment events with TypeScript workers and BullMQ retries, cutting duplicate alerts by 94%.',
        sortOrder: 1,
      },
      {
        vaultItemId: projItem!.id,
        rawText:
          'Engineered a sliding-window API rate limiter in Go and Redis sustaining 2,400 RPS under k6 load testing at 18ms p99.',
        sortOrder: 0,
      },
      {
        vaultItemId: projItem!.id,
        rawText:
          'Containerized multi-service deployment with Docker and automated CI/CD checks achieving 91% unit test coverage.',
        sortOrder: 1,
      },
      {
        vaultItemId: eduItem!.id,
        rawText:
          'Coursework in Distributed Systems, Operating Systems, Database Internals (PostgreSQL, SQL), and Computer Networks.',
        sortOrder: 0,
      },
    ];

    const insertedBullets = await db
      .insert(vaultBullets)
      .values(
        rawBullets.map((b) => ({
          userId,
          vaultItemId: b.vaultItemId,
          rawText: b.rawText,
          extractedMetrics: extractNumericMetrics(b.rawText),
          skills: extractSkillsFromText(b.rawText),
          sortOrder: b.sortOrder,
          embedding: simpleEmbedding1536(b.rawText),
          embeddingModel: 'local-deterministic-1536',
        })),
      )
      .returning();

    // Seed Canonical JDs & Applications
    const jd1Text =
      'Stripe is hiring a Backend SWE Intern to work on distributed payments infrastructure using Go, TypeScript, PostgreSQL, Redis, Docker, and Kubernetes. Experience with high-throughput APIs and automated testing required.';
    const jd2Text =
      'Razorpay seeks a Platform Engineer (New Grad) skilled in Go, Redis, PostgreSQL, Kafka, Docker, and Prometheus observability.';
    const jd3Text =
      'Linear is looking for a Full-Stack Product Engineer proficient in TypeScript, React, Next.js, PostgreSQL, and Node.js.';

    const [cjd1] = await db
      .insert(canonicalJds)
      .values({
        canonicalUrl: canonicalizeJdUrl('https://boards.greenhouse.io/stripe/jobs/49102'),
        contentHash: computeJdContentHash(jd1Text),
        companyNormalized: normalizeCompanyName('Stripe'),
        roleNormalized: normalizeRoleTitle('Backend SWE Intern'),
        requiredSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes'],
        niceToHaveSkills: ['k6'],
        experienceLevel: 'intern',
        jdEmbedding: simpleEmbedding1536(jd1Text),
        clipCount: 47,
        reportedAppliedCount: 38,
        reportedOaCount: 22,
        reportedInterviewCount: 11,
        medianDaysToOa: 4.5,
      })
      .onConflictDoNothing()
      .returning();

    const [cjd2] = await db
      .insert(canonicalJds)
      .values({
        canonicalUrl: canonicalizeJdUrl('https://jobs.lever.co/razorpay/platform-2026'),
        contentHash: computeJdContentHash(jd2Text),
        companyNormalized: normalizeCompanyName('Razorpay'),
        roleNormalized: normalizeRoleTitle('Platform Engineer New Grad'),
        requiredSkills: ['Go', 'Redis', 'PostgreSQL', 'Kafka', 'Docker', 'Prometheus'],
        niceToHaveSkills: [],
        experienceLevel: 'new_grad',
        jdEmbedding: simpleEmbedding1536(jd2Text),
        clipCount: 29,
        reportedAppliedCount: 24,
        reportedOaCount: 9,
        reportedInterviewCount: 4,
        medianDaysToOa: 6.0,
      })
      .onConflictDoNothing()
      .returning();

    const [cjd3] = await db
      .insert(canonicalJds)
      .values({
        canonicalUrl: canonicalizeJdUrl('https://jobs.ashbyhq.com/linear/fullstack-ng'),
        contentHash: computeJdContentHash(jd3Text),
        companyNormalized: normalizeCompanyName('Linear'),
        roleNormalized: normalizeRoleTitle('Full-Stack Product Engineer'),
        requiredSkills: ['TypeScript', 'React', 'Next.js', 'PostgreSQL', 'Node.js'],
        niceToHaveSkills: ['Tailwind CSS'],
        experienceLevel: 'new_grad',
        jdEmbedding: simpleEmbedding1536(jd3Text),
        clipCount: 64,
        reportedAppliedCount: 52,
        reportedOaCount: 4,
        reportedInterviewCount: 1,
        medianDaysToOa: 18,
        firstSeenAt: new Date(Date.now() - 54 * 86400 * 1000),
      })
      .onConflictDoNothing()
      .returning();

    const [app1] = await db
      .insert(applications)
      .values([
        {
          userId,
          canonicalJdId: cjd1?.id ?? null,
          companyName: 'Stripe',
          roleTitle: 'Backend SWE Intern',
          sourceUrl: 'https://boards.greenhouse.io/stripe/jobs/49102',
          jdRawText: jd1Text,
          jdParsedSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes'],
          matchScore: 83,
          matchedSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
          missingSkills: ['Kubernetes'],
          status: 'oa',
          appliedAt: new Date(Date.now() - 4 * 86400 * 1000),
          oaAt: new Date(Date.now() - 1 * 86400 * 1000),
          nextDeadline: new Date(Date.now() + 36 * 3600 * 1000),
          notes: 'HackerRank 90-min distributed key-value store prompt due in 36h.',
        },
        {
          userId,
          canonicalJdId: cjd2?.id ?? null,
          companyName: 'Razorpay',
          roleTitle: 'Platform Engineer New Grad',
          sourceUrl: 'https://jobs.lever.co/razorpay/platform-2026',
          jdRawText: jd2Text,
          jdParsedSkills: ['Go', 'Redis', 'PostgreSQL', 'Kafka', 'Docker', 'Prometheus'],
          matchScore: 67,
          matchedSkills: ['Go', 'Redis', 'PostgreSQL', 'Docker'],
          missingSkills: ['Kafka', 'Prometheus'],
          status: 'saved',
          notes: 'Finish Kafka consumer idempotency project before tailoring.',
        },
        {
          userId,
          canonicalJdId: cjd3?.id ?? null,
          companyName: 'Linear',
          roleTitle: 'Full-Stack Product Engineer',
          sourceUrl: 'https://jobs.ashbyhq.com/linear/fullstack-ng',
          jdRawText: jd3Text,
          jdParsedSkills: ['TypeScript', 'React', 'Next.js', 'PostgreSQL', 'Node.js'],
          matchScore: 40,
          matchedSkills: ['TypeScript', 'PostgreSQL', 'Node.js'],
          missingSkills: ['React', 'Next.js'],
          status: 'applied',
          isGhostFlagged: true,
          appliedAt: new Date(Date.now() - 9 * 86400 * 1000),
        },
      ])
      .returning();

    if (app1 && insertedBullets.length >= 3) {
      await db.insert(tailoredResumes).values({
        userId,
        applicationId: app1.id,
        jobStatus: 'completed',
        sourceBulletIds: insertedBullets.slice(0, 4).map((b) => b.id),
        templateId: 'classic-ats-v1',
        atsKeywordScore: 83,
        generatedContent: {
          templateId: 'classic-ats-v1',
          density: 'standard',
          header: {
            fullName: 'Riya Kulkarni',
            headline: 'Backend & Distributed Systems Engineer',
            email: demoEmail,
            phone: '+91-9876543210',
            location: 'Bengaluru, IN',
            githubUrl: 'https://github.com/riya-kulkarni',
            linkedinUrl: 'https://linkedin.com/in/riya-kulkarni',
            portfolioUrl: 'https://riya.dev',
          },
          summary:
            'Backend & distributed systems engineer with verified Go, TypeScript, PostgreSQL, Redis, and Docker benchmarks.',
          experience: [
            {
              vaultItemId: expItem!.id,
              title: 'Backend Engineering Intern',
              organization: 'FinPay Core',
              location: 'Bengaluru',
              dateRange: 'May 2025 – Aug 2025',
              bullets: insertedBullets.slice(0, 2).map((b) => ({
                sourceBulletId: b.id,
                text: b.rawText,
                originalText: b.rawText,
                verificationStatus: 'verified',
                flaggedTokens: [],
              })),
            },
          ],
          projects: [
            {
              vaultItemId: projItem!.id,
              title: 'PulseLimiter Gateway',
              techStack: ['Go', 'Redis', 'Docker', 'k6'],
              proofUrl: 'https://github.com/riya-kulkarni/pulselimiter',
              verificationTier: 'benchmark_verified',
              bullets: insertedBullets.slice(2, 4).map((b) => ({
                sourceBulletId: b.id,
                text: b.rawText,
                originalText: b.rawText,
                verificationStatus: 'verified',
                flaggedTokens: [],
              })),
            },
          ],
          education: [
            {
              institution: 'National Institute of Technology',
              degree: 'B.Tech in Computer Science & Engineering (CGPA 8.9/10)',
              dateRange: '2022 – 2026',
              location: 'Karnataka',
              highlights: [],
            },
          ],
          skills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'Node.js', 'BullMQ', 'k6'],
        },
        auditReport: {
          totalBullets: 4,
          verifiedCount: 4,
          unverifiedCount: 0,
          atsKeywordCoverage: 83,
          matchedKeywords: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
          missingKeywords: ['Kubernetes'],
          flags: [],
        },
      });
    }

    await db.insert(roadmapTasks).values([
      {
        userId,
        skillName: 'Kubernetes',
        taskType: 'concept',
        title: 'Kubernetes HPA, Pod Disruption Budgets & Readiness Probes',
        description:
          'Study zero-downtime rollout guarantees and horizontal autoscaling for stateless Go services.',
        benchmarkCriteria: 'Document liveness/readiness probe settings in PulseLimiter manifests.',
        status: 'completed',
        sprintWeek: 1,
      },
      {
        userId,
        skillName: 'Kafka',
        taskType: 'micro_project',
        title: 'Add Kafka dead-letter consumer + k6 replay test to PulseLimiter',
        description:
          'Extend PulseLimiter Gateway with an idempotent Kafka event consumer and reproducible lag benchmark.',
        benchmarkCriteria: 'Zero duplicate side effects across 5,000 replayed events; p99 < 30ms.',
        status: 'in_progress',
        sprintWeek: 1,
      },
      {
        userId,
        skillName: 'Prometheus',
        taskType: 'drill',
        title: 'Instrument Go HTTP histogram buckets for p95/p99 SLIs',
        description: 'Expose /metrics endpoint tracking rate-limit rejections and Redis round-trips.',
        benchmarkCriteria: 'PromQL query computes 5-minute p99 latency under load.',
        status: 'todo',
        sprintWeek: 2,
      },
    ]);

    const [contact] = await db
      .insert(contacts)
      .values({
        userId,
        applicationId: app1?.id ?? null,
        companyName: 'Stripe',
        fullName: 'Ananya Verma',
        roleTitle: 'Senior Backend Engineer (Payments)',
        linkedinUrl: 'https://linkedin.com/in/ananya-verma',
        relationshipType: 'alumni',
        lastContactedAt: new Date(Date.now() - 6 * 86400 * 1000),
        nextFollowUpAt: new Date(Date.now() - 1 * 86400 * 1000),
      })
      .returning();

    if (contact) {
      await db.insert(outreachLogs).values({
        userId,
        contactId: contact.id,
        channel: 'linkedin',
        messageSummary:
          'Shared PulseLimiter Go+Redis benchmark repo and asked for referral feedback ahead of Stripe OA.',
      });
    }

    await db
      .insert(emailAliases)
      .values({
        userId,
        aliasToken: 'riya9k2x7p',
        isActive: true,
        lastReceivedAt: new Date(Date.now() - 1 * 86400 * 1000),
      })
      .onConflictDoNothing();

    if (app1) {
      await db.insert(emailEvents).values({
        userId,
        applicationId: app1.id,
        senderDomain: 'hackerrankforwork.com',
        detectedCompany: 'Stripe',
        detectedStage: 'oa',
        detectedDeadline: new Date(Date.now() + 36 * 3600 * 1000),
        confidenceScore: 0.94,
      });
    }

    await db.insert(bragEntries).values({
      userId,
      title: 'Shipped PulseLimiter v1.2 with benchmark CI gate',
      impactSummary:
        'Verified 2,400 RPS sliding-window rate limiter on GitHub Actions with automated k6 regression thresholds.',
      metrics: ['2400rps', '18ms'],
      weekLabel: '2026-W48',
    });

    await recomputeUserReadiness(db, userId);
  }

  // Seed a second student in the same cohort so B2B /cohort analytics displays multi-candidate data
  const cohortPeerEmail = 'arjun@nit.edu';
  const [peer] = await db
    .select()
    .from(users)
    .where(eq(users.email, cohortPeerEmail))
    .limit(1);

  if (!peer) {
    const [insertedPeer] = await db
      .insert(users)
      .values({
        email: cohortPeerEmail,
        emailVerified: true,
        fullName: 'Arjun Menon',
        headline: 'Full-Stack & Cloud SWE',
        targetRoles: ['Full-Stack New Grad'],
        readinessScore: 72,
        cohortName: 'NIT-2026-Systems',
      })
      .returning();

    if (insertedPeer) {
      await db.insert(vaultItems).values({
        userId: insertedPeer.id,
        itemType: 'project',
        title: 'MeshTrace Telemetry Collector',
        proofUrl: 'https://github.com/arjun-menon/meshtrace',
        verificationTier: 'repo_verified',
      });

      await db.insert(applications).values([
        {
          userId: insertedPeer.id,
          companyName: 'Stripe',
          roleTitle: 'Backend SWE Intern',
          jdRawText: 'Go TypeScript PostgreSQL Redis Docker Kubernetes',
          jdParsedSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes'],
          matchScore: 70,
          matchedSkills: ['TypeScript', 'PostgreSQL', 'Docker'],
          missingSkills: ['Go', 'Redis', 'Kubernetes'],
          status: 'interview',
        },
      ]);
    }
  }

  console.log(`Seeded workspace for ${demoEmail} (${userId}).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedSampleData()
    .then(async () => {
      await getPool().end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await getPool().end();
      process.exit(1);
    });
}
