import { and, eq } from 'drizzle-orm';
import JSZip from 'jszip';
import { createDb, onboardingUploads } from '@placementos/db';
import { buildPdfCoordinatePageRenderer, parseResumeText } from '@placementos/ai';
import { ResumeParseJobSchema, type ResumeParseJob } from '@placementos/shared';
import { getObjectBuffer } from '../lib/storage.js';

async function extractPlainText(buffer: Buffer, mimeType: string): Promise<string> {
  if (mimeType === 'application/pdf') {
    const mod = await import('pdf-parse');
    const pdfParse = mod.default;
    const parsed = await pdfParse(buffer, {
      pagerender: buildPdfCoordinatePageRenderer(),
    });
    return parsed.text ?? '';
  }

  if (
    mimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType.includes('wordprocessingml')
  ) {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) return '';
    return docXml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .trim();
  }

  return buffer.toString('utf8');
}

export async function processResumeParse(payload: ResumeParseJob) {
  const input = ResumeParseJobSchema.parse(payload);
  const db = createDb();

  await db
    .update(onboardingUploads)
    .set({ status: 'processing', updatedAt: new Date() })
    .where(
      and(
        eq(onboardingUploads.id, input.uploadId),
        eq(onboardingUploads.userId, input.userId),
      ),
    );

  try {
    const buffer = await getObjectBuffer(input.storageKey);
    const text = await extractPlainText(buffer, input.mimeType);
    if (text.trim().length < 20) {
      throw new Error('Uploaded file did not contain readable text.');
    }

    const parsedDraft = await parseResumeText(text);

    await db
      .update(onboardingUploads)
      .set({
        status: 'completed',
        parsedDraft,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(onboardingUploads.id, input.uploadId),
          eq(onboardingUploads.userId, input.userId),
        ),
      );

    return { uploadId: input.uploadId, itemCount: parsedDraft.items.length };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Resume parsing failed unexpectedly.';
    await db
      .update(onboardingUploads)
      .set({
        status: 'failed',
        errorMessage: message,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(onboardingUploads.id, input.uploadId),
          eq(onboardingUploads.userId, input.userId),
        ),
      );
    throw error;
  }
}
