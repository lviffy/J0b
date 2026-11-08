'use client';

import { useState } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { CheckCircle2, CreditCard, Loader2, Sparkles, X } from 'lucide-react';
import { createBillingCheckout } from '@/actions/settings';
import { PLAN_ENTITLEMENTS } from '@placementos/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function UpgradeModal({
  open,
  onOpenChange,
  reason,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: string | null;
}) {
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [checkingOut, setCheckingOut] = useState<'pro_monthly' | 'season_pass' | null>(
    null,
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  async function startCheckout(planTier: 'pro_monthly' | 'season_pass') {
    setCheckingOut(planTier);
    setCheckoutError(null);
    try {
      const session = await createBillingCheckout(planTier, currency);
      window.location.href = session.checkoutUrl;
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Unable to start checkout session.',
      );
      setCheckingOut(null);
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#0B102B]/40 backdrop-blur-[1px]" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 w-[94vw] max-w-[540px] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div>
              <DialogPrimitive.Title className="m-0 flex items-center gap-2 font-display text-[20px] font-bold text-[var(--ink-primary)]">
                <Sparkles className="h-5 w-5 text-[var(--accent)]" />
                <span>Upgrade PlacementOS Quota</span>
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 m-0 text-[13.5px] text-[var(--ink-secondary)]">
                {reason ||
                  'Unlock higher monthly resume tailoring, JD clipping, GitHub verifications, and Q&A drafts.'}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="Close upgrade modal"
              className="cursor-pointer rounded-md border border-[var(--border-hairline)] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12.5px] font-medium text-[var(--ink-secondary)]">
                Regional PPP Currency
              </span>
              <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={currency === 'USD' ? 'default' : 'ghost'}
                  onClick={() => setCurrency('USD')}
                  className="h-7 px-2.5 text-[12px]"
                >
                  USD (Stripe)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={currency === 'INR' ? 'default' : 'ghost'}
                  onClick={() => setCurrency('INR')}
                  className="h-7 px-2.5 text-[12px]"
                >
                  INR (Razorpay)
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col justify-between space-y-4 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <strong className="text-[15px] text-[var(--ink-primary)]">
                      Pro Monthly
                    </strong>
                    <Badge variant="outline">Flexible</Badge>
                  </div>
                  <div className="font-display text-[24px] font-extrabold tabular-nums text-[var(--ink-primary)]">
                    {currency === 'USD' ? '$15' : '₹399'}
                    <span className="text-[13px] font-normal text-[var(--ink-muted)]">
                      /mo
                    </span>
                  </div>
                  <ul className="space-y-1.5 pl-0 text-[12.5px] text-[var(--ink-secondary)] list-none m-0">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--verified)]" />
                      <span>{PLAN_ENTITLEMENTS.pro_monthly.monthlyTailoredResumes} Tailored PDFs / mo</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--verified)]" />
                      <span>{PLAN_ENTITLEMENTS.pro_monthly.monthlyJdClips} JD Clips &amp; {PLAN_ENTITLEMENTS.pro_monthly.monthlyQaDrafts} Q&amp;A Drafts</span>
                    </li>
                  </ul>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={checkingOut !== null}
                  onClick={() => startCheckout('pro_monthly')}
                >
                  {checkingOut === 'pro_monthly' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                  <span>Choose Pro</span>
                </Button>
              </div>

              <div className="flex flex-col justify-between space-y-4 rounded-[var(--radius-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <strong className="text-[15px] text-[var(--ink-primary)]">
                      90-Day Pass
                    </strong>
                    <Badge variant="solid">Best Value</Badge>
                  </div>
                  <div className="font-display text-[24px] font-extrabold tabular-nums text-[var(--accent)]">
                    {currency === 'USD' ? '$29' : '₹799'}
                    <span className="text-[13px] font-normal text-[var(--ink-secondary)]">
                      {' '}
                      one-time
                    </span>
                  </div>
                  <ul className="space-y-1.5 pl-0 text-[12.5px] text-[var(--ink-secondary)] list-none m-0">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--verified)]" />
                      <span>{PLAN_ENTITLEMENTS.season_pass.monthlyTailoredResumes} Tailored PDFs / mo</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--verified)]" />
                      <span>{PLAN_ENTITLEMENTS.season_pass.monthlyRepoVerifications} Repo Verifications · {PLAN_ENTITLEMENTS.season_pass.monthlyJdClips} Clips</span>
                    </li>
                  </ul>
                </div>
                <Button
                  type="button"
                  disabled={checkingOut !== null}
                  onClick={() => startCheckout('season_pass')}
                >
                  {checkingOut === 'season_pass' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                  <span>Activate 90-Day Pass</span>
                </Button>
              </div>
            </div>

            {checkoutError && (
              <div className="rounded-[var(--radius-md)] border border-[var(--destructive-border)] bg-[var(--destructive-soft)] p-2.5 text-[12.5px] text-[var(--destructive)]">
                {checkoutError}
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
