import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import {
  QUEUE_NAMES,
  type EmailIngestJob,
  type GithubVerifyJob,
  type ResumeParseJob,
  type ResumeTailorJob,
  type RoadmapGenerateJob,
  type VaultEmbedJob,
} from '@placementos/shared';

const DEFAULT_REDIS_URL = 'redis://127.0.0.1:6380';

const globalForRedis = globalThis as unknown as {
  __placementosRedis?: IORedis;
};

export function getRedis(): IORedis {
  if (!globalForRedis.__placementosRedis) {
    globalForRedis.__placementosRedis = new IORedis(
      process.env.REDIS_URL ?? DEFAULT_REDIS_URL,
      {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      },
    );
  }
  return globalForRedis.__placementosRedis;
}

function getQueue<T>(name: string) {
  return new Queue<T>(name, { connection: getRedis() });
}

/**
 * Redis sliding-window rate limiter protecting LLM endpoints from burst abuse.
 */
export async function checkSlidingWindowRateLimit(
  userId: string,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number }> {
  try {
    const redis = getRedis();
    const key = `rl:${bucket}:${userId}`;
    const now = Date.now();
    const windowStart = now - windowSeconds * 1000;

    const multi = redis.multi();
    multi.zremrangebyscore(key, 0, windowStart);
    multi.zadd(key, now, `${now}-${Math.random().toString(36).slice(2, 8)}`);
    multi.zcard(key);
    multi.expire(key, windowSeconds);
    const results = await multi.exec();

    const count = Number(results?.[2]?.[1] ?? 1);
    if (count > maxRequests) {
      return { allowed: false, remaining: 0 };
    }
    return { allowed: true, remaining: Math.max(0, maxRequests - count) };
  } catch {
    // Allow gracefully if Redis is momentarily unavailable; DB usage_ledger still enforces tier quotas.
    return { allowed: true, remaining: maxRequests };
  }
}

async function hasLiveWorker(queue: Queue): Promise<boolean> {
  try {
    const workers = await queue.getWorkers();
    return workers.length > 0;
  } catch {
    return false;
  }
}

export async function enqueueVaultEmbed(payload: VaultEmbedJob): Promise<string> {
  const queue = getQueue<VaultEmbedJob>(QUEUE_NAMES.VAULT_EMBED);
  const job = await queue.add('embed', payload, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
  });
  return String(job.id ?? '');
}

export async function enqueueResumeParse(payload: ResumeParseJob): Promise<string> {
  const queue = getQueue<ResumeParseJob>(QUEUE_NAMES.RESUME_PARSE);
  const job = await queue.add('parse', payload, { attempts: 2 });
  return String(job.id ?? '');
}

export async function enqueueResumeTailor(payload: ResumeTailorJob): Promise<{
  jobId: string;
  hasWorker: boolean;
}> {
  const queue = getQueue<ResumeTailorJob>(QUEUE_NAMES.RESUME_TAILOR);
  const hasWorker = await hasLiveWorker(queue);
  const job = await queue.add('tailor', payload, { attempts: 2 });
  return { jobId: String(job.id ?? ''), hasWorker };
}

export async function enqueueGithubVerify(payload: GithubVerifyJob): Promise<{
  jobId: string;
  hasWorker: boolean;
}> {
  const queue = getQueue<GithubVerifyJob>(QUEUE_NAMES.GITHUB_VERIFY);
  const hasWorker = await hasLiveWorker(queue);
  const job = await queue.add('verify', payload, { attempts: 2 });
  return { jobId: String(job.id ?? ''), hasWorker };
}

export async function enqueueRoadmapGenerate(payload: RoadmapGenerateJob): Promise<{
  jobId: string;
  hasWorker: boolean;
}> {
  const queue = getQueue<RoadmapGenerateJob>(QUEUE_NAMES.ROADMAP_GENERATE);
  const hasWorker = await hasLiveWorker(queue);
  const job = await queue.add('roadmap', payload, { attempts: 2 });
  return { jobId: String(job.id ?? ''), hasWorker };
}

export async function enqueueEmailIngest(payload: EmailIngestJob): Promise<{
  jobId: string;
  hasWorker: boolean;
}> {
  const queue = getQueue<EmailIngestJob>(QUEUE_NAMES.EMAIL_INGEST);
  const hasWorker = await hasLiveWorker(queue);
  const job = await queue.add('email', payload, { attempts: 3 });
  return { jobId: String(job.id ?? ''), hasWorker };
}
