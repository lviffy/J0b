import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@placementos/shared',
    '@placementos/db',
    '@placementos/ai',
    '@placementos/pdf',
  ],
  serverExternalPackages: ['pdf-parse', 'bullmq', 'ioredis', 'pg'],
};

export default nextConfig;
