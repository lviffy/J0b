import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getObjectBuffer } from '@/lib/storage';

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { key } = await context.params;
  const decodedKey = key.map(decodeURIComponent).join('/');
  const expectedPrefix = `users/${user.id}/`;

  // Strict multi-tenant isolation on object storage paths
  if (!decodedKey.startsWith(expectedPrefix) || decodedKey.includes('..')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const buf = await getObjectBuffer(decodedKey);
    const isPdf = decodedKey.endsWith('.pdf');
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': isPdf ? 'application/pdf' : 'application/octet-stream',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }
}
