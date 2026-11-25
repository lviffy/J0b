import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db, texDocuments } from '@placementos/db';
import { getSessionUser } from '@/lib/auth';

export async function GET(
  _request: Request,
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

  const safeName = doc.title.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 48) || 'Resume';

  return new NextResponse(doc.latexSource, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-tex; charset=utf-8',
      'Content-Disposition': `attachment; filename="PlacementOS-${safeName}.tex"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
