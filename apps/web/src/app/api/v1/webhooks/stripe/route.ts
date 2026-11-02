import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { billingEvents, db, users } from '@placementos/db';
import { computePlanExpiry, verifyStripeWebhookSignature } from '@/lib/billing';
import { PlanTierSchema } from '@placementos/shared';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (secret) {
    const sig = request.headers.get('stripe-signature') ?? '';
    if (!verifyStripeWebhookSignature(rawBody, sig, secret)) {
      return NextResponse.json({ error: 'Invalid Stripe signature' }, { status: 401 });
    }
  }

  const event = JSON.parse(rawBody) as {
    id?: string;
    type?: string;
    data?: {
      object?: {
        metadata?: { userId?: string; planTier?: string };
        amount_total?: number;
      };
    };
  };

  if (event.type !== 'checkout.session.completed' || !event.id) {
    return NextResponse.json({ received: true });
  }

  const userId = event.data?.object?.metadata?.userId;
  const parsedTier = PlanTierSchema.safeParse(event.data?.object?.metadata?.planTier);
  if (!userId || !parsedTier.success || parsedTier.data === 'free') {
    return NextResponse.json({ received: true });
  }

  const inserted = await db
    .insert(billingEvents)
    .values({
      userId,
      provider: 'stripe',
      externalEventId: event.id,
      planTier: parsedTier.data,
      currency: 'USD',
      amountMinor: event.data?.object?.amount_total ?? 2900,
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
      .where(eq(users.id, userId));
  }

  return NextResponse.json({ received: true });
}
