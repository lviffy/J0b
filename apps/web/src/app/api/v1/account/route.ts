import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, users } from '@placementos/db';
import { getSessionUser } from '@/lib/auth';
import { purgeUserObjects } from '@/lib/storage';

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await purgeUserObjects(user.id);
  await db.delete(users).where(eq(users.id, user.id));

  return NextResponse.json({ deleted: true });
}
