import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  applications,
  createDb,
  getPool,
  retrieveTopVaultBullets,
  tailoredResumes,
  users,
  vaultBullets,
  vaultItems,
} from '../src/index.js';

const runIntegration = Boolean(process.env.DATABASE_URL || process.env.RUN_DB_TESTS);

describe.skipIf(!runIntegration)('PostgreSQL + pgvector multi-tenant isolation & cascade', () => {
  const db = createDb(
    process.env.DATABASE_URL ??
      'postgresql://placementos:placementos_dev_password@127.0.0.1:5435/placementos',
  );

  let userAId = '';
  let userBId = '';

  const unitVector = (hotIdx: number) => {
    const arr = new Array<number>(1536).fill(0);
    arr[hotIdx] = 1;
    return arr;
  };

  beforeAll(async () => {
    const suffix = Date.now();
    const [uA] = await db
      .insert(users)
      .values({ email: `usera-${suffix}@test.local`, fullName: 'User Alpha' })
      .returning();
    const [uB] = await db
      .insert(users)
      .values({ email: `userb-${suffix}@test.local`, fullName: 'User Beta' })
      .returning();

    userAId = uA!.id;
    userBId = uB!.id;

    const [itemA] = await db
      .insert(vaultItems)
      .values({ userId: userAId, itemType: 'project', title: 'Alpha Redis Proxy' })
      .returning();
    const [itemB] = await db
      .insert(vaultItems)
      .values({ userId: userBId, itemType: 'project', title: 'Beta Secret Kernel' })
      .returning();

    await db.insert(vaultBullets).values([
      {
        userId: userAId,
        vaultItemId: itemA!.id,
        rawText: 'Built Redis cache hitting 99% hit ratio.',
        skills: ['Redis'],
        embedding: unitVector(10),
      },
      {
        userId: userBId,
        vaultItemId: itemB!.id,
        rawText: 'Built secret multi-tenant kernel driver.',
        skills: ['Rust'],
        embedding: unitVector(10), // Identical vector to ensure isolation filters strictly by userId!
      },
    ]);

    const [appB] = await db
      .insert(applications)
      .values({
        userId: userBId,
        companyName: 'SecretCorp',
        roleTitle: 'Staff Engineer',
        jdRawText: 'Rust kernel role',
      })
      .returning();

    await db.insert(tailoredResumes).values({
      userId: userBId,
      applicationId: appB!.id,
      jobStatus: 'completed',
    });
  });

  afterAll(async () => {
    if (userAId) await db.delete(users).where(eq(users.id, userAId));
    if (userBId) await db.delete(users).where(eq(users.id, userBId));
    await getPool().end();
  });

  it('pgvector retrieval strictly isolates User A from User B even on identical vectors', async () => {
    const retrievedForA = await retrieveTopVaultBullets(db, userAId, unitVector(10), 10);
    expect(retrievedForA.length).toBe(1);
    expect(retrievedForA[0]?.bullet.userId).toBe(userAId);
    expect(retrievedForA[0]?.item.title).toBe('Alpha Redis Proxy');
  });

  it('one-click account deletion cascades all vault, application, and resume rows', async () => {
    await db.delete(users).where(eq(users.id, userBId));
    const remainingItems = await db
      .select()
      .from(vaultItems)
      .where(eq(vaultItems.userId, userBId));
    const remainingApps = await db
      .select()
      .from(applications)
      .where(eq(applications.userId, userBId));
    const remainingResumes = await db
      .select()
      .from(tailoredResumes)
      .where(eq(tailoredResumes.userId, userBId));

    expect(remainingItems).toHaveLength(0);
    expect(remainingApps).toHaveLength(0);
    expect(remainingResumes).toHaveLength(0);
    userBId = '';
  });
});
