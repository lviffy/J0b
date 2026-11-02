import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  computePlanExpiry,
  getBillingProvider,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from '../src/lib/billing';

describe('@placementos/web billing & auth contracts', () => {
  it('routes USD checkout to Stripe and INR checkout to Razorpay', async () => {
    const usd = getBillingProvider('USD');
    const inr = getBillingProvider('INR');

    const stripeSession = await usd.createCheckout({
      userId: '11111111-1111-4111-8111-111111111111',
      userEmail: 'riya@placementos.app',
      planTier: 'season_pass',
      currency: 'USD',
      successUrl: 'http://localhost:3000/settings?billing=success',
      cancelUrl: 'http://localhost:3000/settings?billing=cancelled',
    });

    const razorpaySession = await inr.createCheckout({
      userId: '11111111-1111-4111-8111-111111111111',
      userEmail: 'riya@placementos.app',
      planTier: 'season_pass',
      currency: 'INR',
      successUrl: 'http://localhost:3000/settings?billing=success',
      cancelUrl: 'http://localhost:3000/settings?billing=cancelled',
    });

    expect(stripeSession.provider).toBe('stripe');
    expect(stripeSession.amountDisplay).toBe('$29.00');
    expect(razorpaySession.provider).toBe('razorpay');
    expect(razorpaySession.amountDisplay).toBe('₹799');
  });

  it('verifies Stripe and Razorpay HMAC webhook signatures and computes plan expiries', () => {
    const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const stripeSecret = 'whsec_test_stripe';
    const ts = '1764700000';
    const stripeDigest = createHmac('sha256', stripeSecret)
      .update(`${ts}.${body}`)
      .digest('hex');

    expect(verifyStripeWebhookSignature(body, `t=${ts},v1=${stripeDigest}`, stripeSecret)).toBe(
      true,
    );
    expect(verifyStripeWebhookSignature(`${body}tampered`, `t=${ts},v1=${stripeDigest}`, stripeSecret)).toBe(
      false,
    );

    const rzpSecret = 'rzp_whsec_test';
    const rzpDigest = createHmac('sha256', rzpSecret).update(body).digest('hex');
    expect(verifyRazorpayWebhookSignature(body, rzpDigest, rzpSecret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(body, 'invalid_hex', rzpSecret)).toBe(false);

    const seasonExpiry = computePlanExpiry('season_pass');
    const proExpiry = computePlanExpiry('pro_monthly');
    expect(seasonExpiry.getTime() - Date.now()).toBeGreaterThan(88 * 86400 * 1000);
    expect(proExpiry.getTime() - Date.now()).toBeGreaterThan(28 * 86400 * 1000);
  });
});
