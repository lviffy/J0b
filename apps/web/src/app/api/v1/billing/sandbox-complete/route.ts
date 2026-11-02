import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { billingEvents, db, users } from '@placementos/db';
import { getSessionUser } from '@/lib/auth';
import { computePlanExpiry } from '@/lib/billing';
import { PlanTierSchema } from '@placementos/shared';

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  const url = new URL(request.url);
  const provider = url.searchParams.get('provider') === 'razorpay' ? 'razorpay' : 'stripe';
  const currency = url.searchParams.get('currency') === 'INR' ? 'INR' : 'USD';
  const checkoutId = url.searchParams.get('checkoutId') ?? `sandbox_${crypto.randomUUID()}`;
  const parsedTier = PlanTierSchema.safeParse(url.searchParams.get('planTier'));

  if (!parsedTier.success || parsedTier.data === 'free') {
    return NextResponse.redirect(new URL('/settings?billing=invalid', request.url));
  }

  const inserted = await db
    .insert(billingEvents)
    .values({
      userId: user.id,
      provider,
      externalEventId: checkoutId,
      planTier: parsedTier.data,
      currency,
      amountMinor: parsedTier.data === 'season_pass' ? (currency === 'INR' ? 79900 : 2900) : currency === 'INR' ? 39900 : 1500,
      status: 'succeeded',
    })
    .onConflictDoNothing()
    .returning();

  if (inserted.length > 0) {
    await db
      .update(users)
      .set({
        planTier: parsedTier.data,
        planExpiresAt: computePlanExpiry(parsedTier.data),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
  }

  return NextResponse.redirect(new URL('/settings?billing=success', request.url));
}
