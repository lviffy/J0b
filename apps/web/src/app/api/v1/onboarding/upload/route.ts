import { NextResponse } from 'next/server';
import { db, onboardingUploads } from '@placementos/db';
import { getSessionUser } from '@/lib/auth';
import { putObjectBuffer } from '@/lib/storage';
import { runInlineResumeParse } from '@/lib/inline-workers';
import { enqueueResumeParse, getRedis } from '@/lib/queues';
import { QUEUE_NAMES } from '@placementos/shared';
import { Queue } from 'bullmq';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/x-tex',
  'application/x-tex',
  'application/x-latex',
]);

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType.includes('wordprocessingml')) {
    return buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b; // PK zip header
  }
  return true;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let buffer: Buffer;
  let safeName: string;
  let mimeType: string;

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => null)) as
      | { rawText?: unknown; fileName?: unknown }
      | null;
    const rawText = typeof body?.rawText === 'string' ? body.rawText.trim() : '';
    if (rawText.length < 20 || rawText.length > 200_000) {
      return NextResponse.json(
        { error: 'Pasted resume text must be between 20 and 200,000 characters.' },
        { status: 400 },
      );
    }
    const providedName =
      typeof body?.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim()
        : rawText.includes('\\documentclass')
          ? 'pasted-resume.tex'
          : 'pasted-resume.txt';
    safeName = providedName.replace(/[^a-zA-Z0-9._-]/g, '_');
    mimeType = safeName.endsWith('.tex') ? 'text/x-tex' : 'text/plain';
    buffer = Buffer.from(rawText, 'utf8');
  } else {
    const formData = await request.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing file field' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'File must be between 1 byte and 5 MB.' },
        { status: 400 },
      );
    }

    const lowerName = file.name.toLowerCase();
    mimeType =
      file.type ||
      (lowerName.endsWith('.pdf')
        ? 'application/pdf'
        : lowerName.endsWith('.tex')
          ? 'text/x-tex'
          : 'text/plain');
    const isAllowedExt = /\.(pdf|docx|txt|md|tex)$/.test(lowerName);
    if (!ALLOWED_TYPES.has(mimeType) && !isAllowedExt) {
      return NextResponse.json(
        { error: 'Only PDF, DOCX, LaTeX (.tex), or TXT/MD resumes are supported.' },
        { status: 415 },
      );
    }

    buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidMagicBytes(buffer, mimeType)) {
      return NextResponse.json(
        { error: 'File header does not match declared PDF/DOCX signature.' },
        { status: 400 },
      );
    }

    safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  const uploadId = crypto.randomUUID();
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
