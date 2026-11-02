import { NextResponse } from 'next/server';
import { db, onboardingUploads } from '@placementos/db';
import { getSessionUser } from '@/lib/auth';
import { putObjectBuffer } from '@/lib/storage';
import { runInlineResumeParse } from '@/lib/inline-workers';
import { enqueueResumeParse, getRedis } from '@/lib/queues';
import { QUEUE_NAMES } from '@placementos/shared';
import { Queue } from 'bullmq';

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const formData = await request.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Missing file field' }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  const uploadId = crypto.randomUUID();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const mimeType = file.type || 'application/pdf';
  const storageKey = `users/${user.id}/uploads/${uploadId}-${safeName}`;
  await putObjectBuffer(storageKey, buffer, mimeType);
  await db.insert(onboardingUploads).values({
    id: uploadId,
    userId: user.id,
    fileName: safeName,
    mimeType,
    storageKey,
    status: 'queued',
  });
  const queue = new Queue(QUEUE_NAMES.RESUME_PARSE, { connection: getRedis() });
  const workers = await queue.getWorkers().catch(() => []);
  if (workers.length > 0) {
    await enqueueResumeParse({ userId: user.id, uploadId, storageKey, mimeType });
  } else {
    await runInlineResumeParse(user.id, uploadId, storageKey, mimeType);
  }
  return NextResponse.json({ uploadId, storageKey }, { status: 202 });
}
