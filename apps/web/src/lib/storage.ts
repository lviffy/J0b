import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

function hasS3Config(): boolean {
  return Boolean(
    process.env.S3_ENDPOINT &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY,
  );
}

function createS3Client(): S3Client {
  return new S3Client({
    region: 'auto',
    endpoint: process.env.S3_ENDPOINT,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    },
    forcePathStyle: true,
  });
}

function getLocalStorageRoot(): string {
  const configured = process.env.LOCAL_STORAGE_DIR ?? '.local-storage';
  if (configured.startsWith('/')) return configured;
  const cwd = process.cwd();
  if (cwd.endsWith('/apps/web') || cwd.endsWith('/apps/worker')) {
    return resolve(/*turbopackIgnore: true*/ cwd, '../..', configured);
  }
  return resolve(/*turbopackIgnore: true*/ cwd, configured);
}

function safeLocalPath(key: string): string {
  const root = getLocalStorageRoot();
  const normalized = key.replace(/^\/+/, '').replace(/\.\./g, '');
  return join(/*turbopackIgnore: true*/ root, normalized);
}

export async function putObjectBuffer(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  if (hasS3Config()) {
    const client = createS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET ?? 'placementos-pdfs',
        Key: key,
        Body: body,
        ContentType: contentType,
        ServerSideEncryption: 'AES256',
      }),
    );
    return;
  }

  const dest = safeLocalPath(key);
  await mkdir(/*turbopackIgnore: true*/ dirname(dest), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ dest, body);
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  if (hasS3Config()) {
    const client = createS3Client();
    const res = await client.send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET ?? 'placementos-pdfs',
        Key: key,
      }),
    );
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Object not found: ${key}`);
    return Buffer.from(bytes);
  }

  const src = safeLocalPath(key);
  if (!existsSync(/*turbopackIgnore: true*/ src)) {
    throw new Error(`Object not found: ${key}`);
  }
  return readFile(/*turbopackIgnore: true*/ src);
}

export async function getPresignedDownloadUrl(key: string): Promise<string> {
  if (hasS3Config()) {
    const client = createS3Client();
    return getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET ?? 'placementos-pdfs',
        Key: key,
      }),
      { expiresIn: 300 },
    );
  }
  return `/api/v1/files/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export async function purgeUserObjects(userId: string): Promise<void> {
  const prefix = `users/${userId}/`;
  if (hasS3Config()) {
    const client = createS3Client();
    const bucket = process.env.S3_BUCKET ?? 'placementos-pdfs';
    const listed = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }),
    );
    const objects = (listed.Contents ?? [])
      .map((obj) => obj.Key)
      .filter((k): k is string => Boolean(k))
      .map((Key) => ({ Key }));
    if (objects.length > 0) {
      await client.send(
        new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects } }),
      );
    }
    return;
  }

  await rm(/*turbopackIgnore: true*/ safeLocalPath(prefix), {
    recursive: true,
    force: true,
  });
}
