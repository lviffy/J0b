import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { hashPassword } from 'better-auth/crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  accounts,
  db,
  extensionTokens,
  sessions,
  users,
  verifications,
} from '@placementos/db';

const googleConfigured = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
);

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
  secret:
    process.env.BETTER_AUTH_SECRET ??
    'dev-placementos-better-auth-secret-change-in-prod-32chars',
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  user: {
    fields: {
      name: 'fullName',
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  ...(googleConfigured
    ? {
        socialProviders: {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          },
        },
      }
    : {}),
  advanced: {
    database: {
      generateId: () => crypto.randomUUID(),
    },
  },
});

export async function getSessionUser() {
  const hdrs = await headers();
  const session = await auth.api.getSession({ headers: hdrs }).catch(() => null);
  if (!session?.user?.id) return null;

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  return userRow ?? null;
}

export async function requireSessionUser() {
  const user = await getSessionUser();
  if (!user) {
    redirect('/login');
  }
  return user;
}

export async function requireActionUser() {
  const user = await getSessionUser();
  if (!user) {
    throw new Error('Authentication required.');
  }
  return user;
}

export function hashExtensionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export async function mintExtensionToken(userId: string, deviceLabel = 'Chrome Extension') {
  const rawToken = `pos_ext_${randomBytes(24).toString('hex')}`;
  const tokenHash = hashExtensionToken(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const [record] = await db
    .insert(extensionTokens)
    .values({
      userId,
      tokenHash,
      deviceLabel,
      expiresAt,
    })
    .returning();

  return { rawToken, record: record! };
}

export async function authenticateExtensionBearer(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) return null;

  const tokenHash = hashExtensionToken(rawToken);
  const [tokenRow] = await db
    .select()
    .from(extensionTokens)
    .where(
      and(
        eq(extensionTokens.tokenHash, tokenHash),
        isNull(extensionTokens.revokedAt),
        gt(extensionTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!tokenRow) return null;

  await db
    .update(extensionTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(extensionTokens.id, tokenRow.id));

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, tokenRow.userId))
    .limit(1);

  if (!userRow) return null;
  return { user: userRow, tokenRecord: tokenRow };
}

export async function ensureDemoPasswordAccount(email: string, password: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user) return null;

  const [existingAcc] = await db
    .select()
    .from(accounts)
    .where(
      and(eq(accounts.userId, user.id), eq(accounts.providerId, 'credential')),
    )
    .limit(1);

  if (!existingAcc) {
    const passwordHash = await hashPassword(password);
    await db.insert(accounts).values({
      userId: user.id,
      accountId: user.id,
      providerId: 'credential',
      password: passwordHash,
    });
  }
  return user;
}
