import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@placementos/db';
import { getRedis } from '@/lib/queues';

export async function GET() {
  try {
    await db.execute(sql`SELECT 1`);
    const pong = await getRedis().ping();
    return NextResponse.json({
      ok: true,
      postgres: 'connected',
      redis: pong,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Healthcheck failed' },
      { status: 503 },
    );
  }
}
