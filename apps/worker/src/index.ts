import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Queue, Worker, type Processor } from 'bullmq';

function loadRootEnvFallback() {
  const candidates = [resolve(process.cwd(), '../../.env'), resolve(process.cwd(), '.env')];
  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue;
    const content = readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (process.env[key] !== undefined) continue;
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
    break;
  }
}

loadRootEnvFallback();
import {
  QUEUE_NAMES,
  type EmailIngestJob,
  type GithubVerifyJob,
  type ResumeParseJob,
  type ResumeTailorJob,
  type RoadmapGenerateJob,
  type VaultEmbedJob,
  type VelocityAggregateJob,
} from '@placementos/shared';
import { createRedisConnection } from './lib/redis.js';
import { processResumeParse } from './processors/resume-parse.js';
import { processVaultEmbed } from './processors/vault-embed.js';
import { processResumeTailor } from './processors/resume-tailor.js';
import { processGithubVerify } from './processors/github-verify.js';
import { processRoadmapGenerate } from './processors/roadmap-gen.js';
import { processEmailIngest } from './processors/email-ingest.js';
import { processVelocityAggregate } from './processors/velocity-aggregate.js';

function createWorker<T>(name: string, processor: Processor<T>, concurrency = 3) {
  const connection = createRedisConnection();
  const worker = new Worker<T>(name, processor, {
    connection,
    concurrency,
  });

  worker.on('completed', (job) => {
    console.log(`[worker] ${name} completed job=${job.id}`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[worker] ${name} failed job=${job?.id}:`, err.message);
  });

  return { worker, connection };
}

async function main() {
  console.log('[worker] Starting PlacementOS BullMQ workers...');
  const instances = [
    createWorker<ResumeParseJob>(
      QUEUE_NAMES.RESUME_PARSE,
      (job) => processResumeParse(job.data),
      2,
    ),
    createWorker<VaultEmbedJob>(
      QUEUE_NAMES.VAULT_EMBED,
      (job) => processVaultEmbed(job.data),
      4,
    ),
    createWorker<ResumeTailorJob>(
      QUEUE_NAMES.RESUME_TAILOR,
      (job) => processResumeTailor(job.data),
      2,
    ),
    createWorker<GithubVerifyJob>(
      QUEUE_NAMES.GITHUB_VERIFY,
      (job) => processGithubVerify(job.data),
      2,
    ),
    createWorker<RoadmapGenerateJob>(
      QUEUE_NAMES.ROADMAP_GENERATE,
      (job) => processRoadmapGenerate(job.data),
      2,
    ),
    createWorker<EmailIngestJob>(
      QUEUE_NAMES.EMAIL_INGEST,
      (job) => processEmailIngest(job.data),
      4,
    ),
    createWorker<VelocityAggregateJob>(
      QUEUE_NAMES.VELOCITY_AGGREGATE,
      (job) => processVelocityAggregate(job.data),
      1,
    ),
  ];

  // Register scheduled 15-minute Hiring Velocity / Ghost-Job aggregation pass
  const velocitySchedulerConn = createRedisConnection();
  const velocityQueue = new Queue<VelocityAggregateJob>(
    QUEUE_NAMES.VELOCITY_AGGREGATE,
    { connection: velocitySchedulerConn },
  );
  await velocityQueue.upsertJobScheduler(
    'scheduled-velocity-aggregate',
    { every: 15 * 60 * 1000 },
    {
      name: 'aggregate',
      data: { reconcileExact: false },
    },
  );

  const shutdown = async () => {
    console.log('[worker] Graceful shutdown...');
    await velocityQueue.close();
    await velocitySchedulerConn.quit();
    await Promise.all(instances.map((i) => i.worker.close()));
    await Promise.all(instances.map((i) => i.connection.quit()));
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[worker] Fatal startup error:', err);
  process.exit(1);
});
