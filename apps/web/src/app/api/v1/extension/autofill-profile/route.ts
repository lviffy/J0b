import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db, vaultBullets, vaultItems } from '@placementos/db';
import { authenticateExtensionBearer } from '@/lib/auth';
import type { AutofillProfile } from '@placementos/shared';

export async function GET(request: Request) {
  const authCtx = await authenticateExtensionBearer(request);
  if (!authCtx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { user } = authCtx;
  const [items, bullets] = await Promise.all([
    db
      .select()
      .from(vaultItems)
      .where(eq(vaultItems.userId, user.id))
      .orderBy(desc(vaultItems.isCurrent), desc(vaultItems.startDate)),
    db
      .select({ vaultItemId: vaultBullets.vaultItemId, rawText: vaultBullets.rawText, skills: vaultBullets.skills })
      .from(vaultBullets)
      .where(eq(vaultBullets.userId, user.id)),
  ]);

  const nameParts = user.fullName.trim().split(/\s+/);
  const firstName = nameParts[0] ?? user.fullName;
  const lastName = nameParts.slice(1).join(' ') || '';

  const education = items
    .filter((i) => i.itemType === 'education')
    .map((i) => ({
      institution: i.organization || i.title,
      degree: i.title,
      startDate: i.startDate,
      endDate: i.endDate,
    }));

  const latestExp = items.find((i) => i.itemType === 'experience');
  const expBullets = latestExp
    ? bullets
        .filter((b) => b.vaultItemId === latestExp.id)
        .map((b) => b.rawText)
        .join(' ')
    : '';

  const profile: AutofillProfile = {
    fullName: user.fullName,
    firstName,
    lastName,
    email: user.email,
    phone: user.phone,
    location: user.location,
    githubUrl: user.githubUrl,
    linkedinUrl: user.linkedinUrl,
    portfolioUrl: user.portfolioUrl,
    graduationYear: user.graduationYear,
    education,
    latestExperience: latestExp
      ? {
          title: latestExp.title,
          organization: latestExp.organization,
          startDate: latestExp.startDate,
          endDate: latestExp.endDate,
          isCurrent: latestExp.isCurrent,
          summary: expBullets,
        }
      : null,
    verifiedSkills: Array.from(new Set(bullets.flatMap((b) => b.skills))),
  };

  return NextResponse.json(profile);
}
