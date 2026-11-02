import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, tailoredResumes } from '@placementos/db';
import { compileResumePdf } from '@placementos/pdf';
import { ResumeDocumentSchema } from '@placementos/shared';
import { getSessionUser } from '@/lib/auth';
import { getObjectBuffer, putObjectBuffer } from '@/lib/storage';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const [resume] = await db
    .select()
    .from(tailoredResumes)
    .where(and(eq(tailoredResumes.id, id), eq(tailoredResumes.userId, user.id)))
    .limit(1);

  if (!resume) {
    return NextResponse.json({ error: 'Tailored resume not found' }, { status: 404 });
  }

  const audit = resume.auditReport as { unverifiedCount?: number } | null;
  if ((audit?.unverifiedCount ?? 0) > 0) {
    return NextResponse.json(
      {
        error:
          'Resolve or revert all unverified resume metrics/skills before exporting PDF.',
      },
      { status: 409 },
    );
  }

  let pdfBuffer: Buffer | null = null;
  if (resume.pdfStorageKey) {
    pdfBuffer = await getObjectBuffer(resume.pdfStorageKey).catch(() => null);
  }

  if (!pdfBuffer) {
    const parsedDoc = ResumeDocumentSchema.safeParse(resume.generatedContent);
    if (!parsedDoc.success) {
      return NextResponse.json(
        { error: 'Resume document AST is incomplete.' },
        { status: 422 },
      );
    }
    try {
      const compiled = await compileResumePdf(parsedDoc.data);
      pdfBuffer = compiled.pdfBuffer;
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'PDF compiler failed to render resume.',
        },
        { status: 500 },
      );
    }
    const key = `users/${user.id}/resumes/${resume.id}.pdf`;
    await putObjectBuffer(key, pdfBuffer, 'application/pdf');
    await db
      .update(tailoredResumes)
      .set({ pdfStorageKey: key, updatedAt: new Date() })
      .where(and(eq(tailoredResumes.id, resume.id), eq(tailoredResumes.userId, user.id)));
  }

  const inline = new URL(request.url).searchParams.get('inline') === '1';

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="PlacementOS-Resume-${resume.id.slice(0, 8)}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
