import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  BillingCheckoutInput,
  BillingCheckoutResult,
  BillingProvider,
  PlanTier,
} from '@placementos/shared';

const PLAN_PRICES: Record<
  Exclude<PlanTier, 'free'>,
  { usdCents: number; inrPaise: number; usdDisplay: string; inrDisplay: string }
> = {
  pro_monthly: {
    usdCents: 1500,
    inrPaise: 39900,
    usdDisplay: '$15.00',
    inrDisplay: '₹399',
  },
  season_pass: {
    usdCents: 2900,
    inrPaise: 79900,
    usdDisplay: '$29.00',
    inrDisplay: '₹799',
  },
  cohort: {
    usdCents: 40000,
    inrPaise: 1495000,
    usdDisplay: '$400.00 (50 seats)',
    inrDisplay: '₹14,950 (50 seats)',
  },
};

export class StripeBillingProvider implements BillingProvider {
  readonly name = 'stripe' as const;

  async createCheckout(input: BillingCheckoutInput): Promise<BillingCheckoutResult> {
    const price = PLAN_PRICES[input.planTier];
    const secret = process.env.STRIPE_SECRET_KEY;

    if (secret) {
      const params = new URLSearchParams({
        mode: input.planTier === 'pro_monthly' ? 'subscription' : 'payment',
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        customer_email: input.userEmail,
        'metadata[userId]': input.userId,
        'metadata[planTier]': input.planTier,
        'line_items[0][quantity]': '1',
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][unit_amount]': String(price.usdCents),
        'line_items[0][price_data][product_data][name]': `PlacementOS ${input.planTier}`,
      });

      const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secret}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      if (res.ok) {
        const json = (await res.json()) as { id: string; url: string };
        return {
          provider: 'stripe',
          checkoutId: json.id,
          checkoutUrl: json.url,
          mode: 'live',
          amountDisplay: price.usdDisplay,
        };
      }
    }

    const checkoutId = `cs_sandbox_${crypto.randomUUID().slice(0, 12)}`;
    return {
      provider: 'stripe',
      checkoutId,
      checkoutUrl: `/api/v1/billing/sandbox-complete?provider=stripe&planTier=${input.planTier}&currency=USD&checkoutId=${checkoutId}`,
      mode: 'sandbox',
      amountDisplay: price.usdDisplay,
    };
  }
}

export class RazorpayBillingProvider implements BillingProvider {
  readonly name = 'razorpay' as const;

  async createCheckout(input: BillingCheckoutInput): Promise<BillingCheckoutResult> {
    const price = PLAN_PRICES[input.planTier];
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (keyId && keySecret) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: price.inrPaise,
          currency: 'INR',
          description: `PlacementOS ${input.planTier}`,
          customer: { email: input.userEmail },
          notes: { userId: input.userId, planTier: input.planTier },
          callback_url: input.successUrl,
          callback_method: 'get',
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { id: string; short_url: string };
        return {
          provider: 'razorpay',
          checkoutId: json.id,
          checkoutUrl: json.short_url,
          mode: 'live',
          amountDisplay: price.inrDisplay,
        };
      }
    }

    const checkoutId = `rzp_sandbox_${crypto.randomUUID().slice(0, 12)}`;
    return {
      provider: 'razorpay',
      checkoutId,
      checkoutUrl: `/api/v1/billing/sandbox-complete?provider=razorpay&planTier=${input.planTier}&currency=INR&checkoutId=${checkoutId}`,
      mode: 'sandbox',
      amountDisplay: price.inrDisplay,
    };
  }
}

export function getBillingProvider(currency: 'USD' | 'INR'): BillingProvider {
  return currency === 'INR'
    ? new RazorpayBillingProvider()
    : new StripeBillingProvider();
}

export function computePlanExpiry(planTier: Exclude<PlanTier, 'free'>): Date {
  const days =
    planTier === 'season_pass' ? 90 : planTier === 'cohort' ? 180 : 30;
  return new Date(Date.now() + days * 86400 * 1000);
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  header: string,
  secret: string,
): boolean {
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const idx = p.indexOf('=');
      return idx === -1 ? [p, ''] : [p.slice(0, idx), p.slice(idx + 1)];
    }),
  );
  if (!parts.t || !parts.v1) return false;
  const expected = createHmac('sha256', secret)
    .update(`${parts.t}.${rawBody}`)
    .digest('hex');
  try {
    return timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
  } catch {
    return false;
  }
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}
