'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Loader2,
  Mail,
  Plug,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  createBillingCheckout,
  createExtensionPairingToken,
  revokeExtensionToken,
  simulateInboundEmailTest,
  updateProfileSettings,
} from '@/actions/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PLAN_ENTITLEMENTS, type PlanTier, type UsageActionType } from '@placementos/shared';

interface SettingsProps {
  user: {
    fullName: string;
    email: string;
    headline: string | null;
    location: string | null;
    phone: string | null;
    githubUrl: string | null;
    linkedinUrl: string | null;
    portfolioUrl: string | null;
    targetRoles: string[];
    dailyAppTarget: number;
    shareAnonymizedSignals: boolean;
    cohortName: string | null;
    planTier: PlanTier;
    planExpiresAt: string | null;
  };
  aliasAddress: string;
  usageCounts: Record<UsageActionType, number>;
  tokens: Array<{
    id: string;
    deviceLabel: string | null;
    lastUsedAt: string | null;
    expiresAt: string;
    revokedAt: string | null;
  }>;
}

export function SettingsClient({
  user,
  aliasAddress,
  usageCounts,
  tokens: initialTokens,
}: SettingsProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [headline, setHeadline] = useState(user.headline ?? '');
  const [location, setLocation] = useState(user.location ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [githubUrl, setGithubUrl] = useState(user.githubUrl ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(user.linkedinUrl ?? '');
  const [portfolioUrl, setPortfolioUrl] = useState(user.portfolioUrl ?? '');
  const [targetRolesText, setTargetRolesText] = useState(user.targetRoles.join(', '));
  const [dailyAppTarget, setDailyAppTarget] = useState(user.dailyAppTarget);
  const [shareSignals, setShareSignals] = useState(user.shareAnonymizedSignals);
  const [cohortName, setCohortName] = useState(user.cohortName ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [tokens, setTokens] = useState(initialTokens);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copiedAlias, setCopiedAlias] = useState(false);

  // Inbound Email Test
  const [testSubject, setTestSubject] = useState(
    'Stripe Online Assessment Invitation (HackerRank)',
  );
  const [testSender, setTestSender] = useState('hackerrankforwork.com');
  const [testBody, setTestBody] = useState(
    'Please complete your Stripe HackerRank assessment within 48 hours.',
  );
  const [testingEmail, setTestingEmail] = useState(false);

  // Billing
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [checkingOut, setCheckingOut] = useState<string | null>(null);

  // Account Erasure
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);

  const ent = PLAN_ENTITLEMENTS[user.planTier];

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      await updateProfileSettings({
        fullName,
        headline,
        location,
        phone,
        githubUrl,
        linkedinUrl,
        portfolioUrl,
        targetRoles: targetRolesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        dailyAppTarget,
        shareAnonymizedSignals: shareSignals,
        cohortName,
      });
      setNotice('Profile and privacy settings saved.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleMintToken() {
    const res = await createExtensionPairingToken('Chrome Browser');
    setNewToken(res.rawToken);
    setNotice('Extension token minted.');
  }

  async function handleRevoke(id: string) {
    await revokeExtensionToken(id);
    setTokens((curr) =>
      curr.map((t) => (t.id === id ? { ...t, revokedAt: new Date().toISOString() } : t)),
    );
  }

  async function handleTestEmail(e: React.FormEvent) {
    e.preventDefault();
    setTestingEmail(true);
    setNotice(null);
    try {
      const res = await simulateInboundEmailTest(testSubject, testSender, testBody);
      setNotice(
        res.ignored
          ? 'Email ignored by non-job pre-filter.'
          : `Inbound email processed -> detected stage "${res.detectedStage}". Raw body was discarded.`,
      );
    } finally {
      setTestingEmail(false);
    }
  }

  async function handleCheckout(planTier: 'pro_monthly' | 'season_pass') {
    setCheckingOut(planTier);
    try {
      const session = await createBillingCheckout(planTier, currency);
      window.location.href = session.checkoutUrl;
    } finally {
      setCheckingOut(null);
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirm !== 'DELETE') return;
    setDeletingAccount(true);
    const res = await fetch('/api/v1/account', { method: 'DELETE' });
    if (res.ok) {
      window.location.href = '/';
    } else {
      setDeletingAccount(false);
    }
  }

  return (
    <div className="max-w-[960px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
          Settings, Email Sync & Billing
        </h1>
        <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">
          Configure your autofill identity, private inbound tracking alias, Chrome extension sessions, and PPP plan entitlements.
        </p>
      </div>

      {notice && (
        <div className="rounded-[var(--radius-md)] border border-[var(--verified-border)] bg-[var(--verified-soft)] p-3 text-[13.5px] text-[var(--verified)]">
          {notice}
        </div>
      )}

      {/* Profile & Privacy */}
      <Card>
        <CardHeader className="border-b border-[var(--border-hairline)] pb-3">
          <CardTitle className="text-[16px]">Identity & Autofill Profile</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Full Name
                </label>
                <Input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Headline
                </label>
                <Input
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Location
                </label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Phone
                </label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  GitHub URL
                </label>
                <Input
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  LinkedIn URL
                </label>
                <Input
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Portfolio URL
                </label>
                <Input
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Target Roles (comma separated)
                </label>
                <Input
                  value={targetRolesText}
                  onChange={(e) => setTargetRolesText(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Daily Application Target
                </label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={dailyAppTarget}
                  onChange={(e) => setDailyAppTarget(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Campus / Bootcamp Cohort Tag
                </label>
                <Input
                  value={cohortName}
                  onChange={(e) => setCohortName(e.target.value)}
                  placeholder="NIT-2026-Systems"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-[13.5px] text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={shareSignals}
                onChange={(e) => setShareSignals(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>
                Contribute zero-PII stage timestamps to crowd Hiring Velocity / Ghost-Job badges
              </span>
            </label>

            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? 'Saving...' : 'Save Settings'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Inbound Tracking Email Alias */}
      <Card id="email-sync">
        <CardHeader className="border-b border-[var(--border-hairline)] pb-3">
          <CardTitle className="flex items-center gap-2 text-[16px]">
            <Mail className="h-4 w-4 text-[var(--accent)]" />
            <span>Zero-Body-Retention Inbound Tracking Alias</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <p className="m-0 text-[13.5px] text-[var(--ink-secondary)]">
            Create one Gmail/Outlook forwarding filter matching{' '}
            <code className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-code text-[12px] text-[var(--ink-primary)]">
              subject:(application OR assessment OR hackerrank OR interview OR offer)
            </code>{' '}
            to your private alias below. Raw email bodies are dropped immediately after stage classification.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[260px] flex-1 bg-[var(--bg-canvas)] px-3 py-2 font-mono-code text-[13px] text-[var(--ink-primary)]">
              {aliasAddress}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(aliasAddress);
                setCopiedAlias(true);
                setTimeout(() => setCopiedAlias(false), 1800);
              }}
            >
              {copiedAlias ? (
                <Check className="h-4 w-4 text-[var(--verified)]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>{copiedAlias ? 'Copied' : 'Copy Alias'}</span>
            </Button>
          </div>

          <form
            onSubmit={handleTestEmail}
            className="space-y-2.5 border-t border-[var(--border-hairline)] pt-4"
          >
            <div className="text-[12.5px] font-bold text-[var(--ink-primary)]">
              Test Inbound Classification Pipeline
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                value={testSubject}
                onChange={(e) => setTestSubject(e.target.value)}
                className="h-9 bg-[var(--bg-surface)] text-[13px]"
              />
              <Input
                value={testSender}
                onChange={(e) => setTestSender(e.target.value)}
                className="h-9 bg-[var(--bg-surface)] text-[13px]"
              />
            </div>
            <Textarea
              rows={2}
              value={testBody}
              onChange={(e) => setTestBody(e.target.value)}
              className="bg-[var(--bg-surface)] text-[13px]"
            />
            <Button type="submit" size="sm" disabled={testingEmail}>
              {testingEmail ? 'Classifying...' : 'Simulate Inbound Email'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Extension Tokens */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <CardTitle className="flex items-center gap-2 text-[16px]">
            <Plug className="h-4 w-4 text-[var(--accent)]" />
            <span>Chrome Extension Sessions</span>
          </CardTitle>
          <Button type="button" size="sm" onClick={handleMintToken}>
            Mint New Token
          </Button>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          {newToken && (
            <div className="break-all rounded-[var(--radius-md)] border border-[var(--verified-border)] bg-[var(--verified-soft)] p-3 font-mono-code text-[12px] text-[var(--verified)]">
              New Token (copy now): {newToken}
            </div>
          )}

          <div className="divide-y divide-[var(--border-hairline)]">
            {tokens.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between py-2.5 text-[13px] first:pt-0 last:pb-0"
              >
                <div>
                  <div className="font-semibold text-[var(--ink-primary)]">
                    {t.deviceLabel ?? 'Chrome Extension'}
                  </div>
                  <div className="text-[12px] text-[var(--ink-muted)]">
                    Expires {new Date(t.expiresAt).toLocaleDateString()} ·{' '}
                    {t.revokedAt ? 'Revoked' : 'Active'}
                  </div>
                </div>
                {!t.revokedAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleRevoke(t.id)}
                    className="h-7 border-[var(--destructive-border)] px-2.5 text-[12px] text-[var(--destructive)] hover:bg-[var(--destructive-soft)]"
                  >
                    Revoke
                  </Button>
                ) : (
                  <Badge variant="secondary">Revoked</Badge>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Billing & Usage Metering */}
      <Card id="billing">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-[16px]">
              <CreditCard className="h-4 w-4 text-[var(--accent)]" />
              <span>Plan Entitlements & Monthly Usage ({ent.label})</span>
            </CardTitle>
            {user.planExpiresAt && (
              <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                Active through {new Date(user.planExpiresAt).toLocaleDateString()}
              </div>
            )}
          </div>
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
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="grid grid-cols-2 divide-y divide-[var(--border-hairline)] bg-[var(--bg-canvas)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {[
              ['JD Clips', usageCounts.jd_clip, ent.monthlyJdClips],
              ['Tailored PDFs', usageCounts.resume_tailor, ent.monthlyTailoredResumes],
              ['Q&A Drafts', usageCounts.qa_draft, ent.monthlyQaDrafts],
              ['Repo Verifies', usageCounts.repo_verify, ent.monthlyRepoVerifications],
            ].map(([label, used, max]) => (
              <div key={String(label)} className="px-4 py-3">
                <div className="text-[12px] text-[var(--ink-muted)]">{label}</div>
                <div className="mt-1 font-mono-code text-[16px] font-bold tabular-nums text-[var(--ink-primary)]">
                  {used} / {max}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={checkingOut !== null}
              onClick={() => handleCheckout('pro_monthly')}
            >
              {checkingOut === 'pro_monthly' && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Upgrade Pro Monthly ({currency === 'USD' ? '$15/mo' : '₹399/mo'})</span>
            </Button>
            <Button
              type="button"
              disabled={checkingOut !== null}
              onClick={() => handleCheckout('season_pass')}
            >
              {checkingOut === 'season_pass' && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Get 90-Day Placement Pass ({currency === 'USD' ? '$29' : '₹799'})</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Danger Zone: One-Click Cascading Erasure */}
      <Card className="border-[var(--destructive-border)]">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-[16px] text-[var(--destructive)]">
            <ShieldAlert className="h-4 w-4" />
            <span>One-Click Right to Erasure</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="m-0 text-[13.5px] text-[var(--ink-secondary)]">
            Permanently deletes your user record, Master Career Vault, tailored PDFs in object storage, contacts, and email tracking history. Type <strong>DELETE</strong> to confirm.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="Type DELETE"
              className="max-w-[200px] border-[var(--destructive-border)]"
            />
            <Button
              type="button"
              variant="destructive"
              disabled={deleteConfirm !== 'DELETE' || deletingAccount}
              onClick={handleDeleteAccount}
            >
              <Trash2 className="h-4 w-4" />
              <span>{deletingAccount ? 'Erasing...' : 'Delete Account Permanently'}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
