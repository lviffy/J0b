import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { billingEvents, db, users } from '@placementos/db';
import { computePlanExpiry, verifyRazorpayWebhookSignature } from '@/lib/billing';
import { PlanTierSchema } from '@placementos/shared';

export async function POST(request: Request) {
  const rawBody = await request.text();
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (secret) {
    const sig = request.headers.get('x-razorpay-signature') ?? '';
    if (!verifyRazorpayWebhookSignature(rawBody, sig, secret)) {
      return NextResponse.json({ error: 'Invalid Razorpay signature' }, { status: 401 });
    }
  }

  const event = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          amount?: number;
          notes?: { userId?: string; planTier?: string };
        };
      };
    };
  };

  const entity = event.payload?.payment?.entity;
  const externalId = entity?.id;
  const userId = entity?.notes?.userId;
  const parsedTier = PlanTierSchema.safeParse(entity?.notes?.planTier);

  if (!externalId || !userId || !parsedTier.success || parsedTier.data === 'free') {
    return NextResponse.json({ received: true });
  }

  const inserted = await db
    .insert(billingEvents)
    .values({
      userId,
      provider: 'razorpay',
      externalEventId: externalId,
      planTier: parsedTier.data,
      currency: 'INR',
      amountMinor: entity?.amount ?? 79900,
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
