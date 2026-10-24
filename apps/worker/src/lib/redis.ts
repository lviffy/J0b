import IORedis from 'ioredis';

const DEFAULT_REDIS_URL = 'redis://127.0.0.1:6380';

export function createRedisConnection() {
  return new IORedis(process.env.REDIS_URL ?? DEFAULT_REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
}
