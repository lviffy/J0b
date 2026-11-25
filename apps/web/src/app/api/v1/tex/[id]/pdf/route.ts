import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, texDocuments } from '@placementos/db';
import { compileLatexToPdf } from '@placementos/pdf';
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
  const [doc] = await db
    .select()
    .from(texDocuments)
    .where(and(eq(texDocuments.id, id), eq(texDocuments.userId, user.id)))
    .limit(1);

  if (!doc) {
    return NextResponse.json({ error: 'TeX document not found' }, { status: 404 });
  }

  const inline = new URL(request.url).searchParams.get('inline') === '1';

  // Enforce deterministic Vault verification gate on final PDF export download
  if (!inline && doc.unverifiedClaims.length > 0) {
    return NextResponse.json(
      {
        error: `Resolve or ground unverified LaTeX claims before downloading PDF: ${doc.unverifiedClaims.join(', ')}`,
      },
      { status: 409 },
    );
  }

  let pdfBuffer: Buffer | null = null;
  if (doc.pdfStorageKey) {
    pdfBuffer = await getObjectBuffer(doc.pdfStorageKey).catch(() => null);
  }

  if (!pdfBuffer) {
    const compiled = await compileLatexToPdf(doc.latexSource);
    if (!compiled.ok || !compiled.pdfBuffer) {
      await db
        .update(texDocuments)
        .set({
          lastCompileMs: compiled.compileMs,
          lastCompileError: compiled.error ?? 'Failed to compile TeX PDF.',
          updatedAt: new Date(),
        })
        .where(and(eq(texDocuments.id, doc.id), eq(texDocuments.userId, user.id)));
      return NextResponse.json(
        {
          error: compiled.error ?? 'Failed to compile TeX PDF.',
          line: compiled.line ?? null,
        },
        { status: 422 },
      );
    }
    pdfBuffer = compiled.pdfBuffer;
    const key = `users/${user.id}/tex/${doc.id}.pdf`;
    await putObjectBuffer(key, pdfBuffer, 'application/pdf');
    await db
      .update(texDocuments)
      .set({
        pdfStorageKey: key,
        lastCompileMs: compiled.compileMs,
        lastCompileError: null,
        updatedAt: new Date(),
      })
      .where(and(eq(texDocuments.id, doc.id), eq(texDocuments.userId, user.id)));
  }

  const safeName = doc.title.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 48) || 'Resume';

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="PlacementOS-${safeName}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
