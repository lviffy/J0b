'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  deleteVaultItem,
  importGithubRepoToVault,
  upsertVaultItemWithBullets,
} from '@/actions/vault';
import { UpgradeModal } from '@/components/UpgradeModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { VaultItemType, VerificationTier } from '@placementos/shared';

export interface VaultItemWithBullets {
  id: string;
  itemType: VaultItemType;
  title: string;
  organization: string | null;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  proofUrl: string | null;
  verificationTier: VerificationTier;
  bullets: Array<{
    id: string;
    rawText: string;
    skills: string[];
    extractedMetrics: string[];
    hasEmbedding: boolean;
  }>;
}

const TIER_BADGES: Record<
  VerificationTier,
  { label: string; variant: 'verified' | 'secondary' }
> = {
  benchmark_verified: {
    label: 'Benchmark Verified',
    variant: 'verified',
  },
  repo_verified: {
    label: 'Repo Verified',
    variant: 'verified',
  },
  self_reported: {
    label: 'Self Reported',
    variant: 'secondary',
  },
};

export function VaultClient({
  initialItems,
  maxBullets,
}: {
  initialItems: VaultItemWithBullets[];
  maxBullets: number;
}) {
  const [items, setItems] = useState(initialItems);
  const [showComposer, setShowComposer] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [itemType, setItemType] = useState<VaultItemType>('project');
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [bulletsText, setBulletsText] = useState('');
  const [saving, setSaving] = useState(false);

  const [repoUrl, setRepoUrl] = useState('');
  const [importingRepo, setImportingRepo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  const totalBullets = items.reduce((acc, i) => acc + i.bullets.length, 0);

  function startCreate() {
    setEditingId(null);
    setItemType('project');
    setTitle('');
    setOrganization('');
    setProofUrl('');
    setBulletsText('');
    setShowComposer(true);
  }

  function startEdit(item: VaultItemWithBullets) {
    setEditingId(item.id);
    setItemType(item.itemType);
    setTitle(item.title);
    setOrganization(item.organization ?? '');
    setProofUrl(item.proofUrl ?? '');
    setBulletsText(item.bullets.map((b) => b.rawText).join('\n'));
    setShowComposer(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const lines = bulletsText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length >= 8);

      if (lines.length === 0) {
        throw new Error('Add at least one bullet point (min 8 characters).');
      }

      await upsertVaultItemWithBullets({
        id: editingId ?? undefined,
        itemType,
        title,
        organization,
        proofUrl,
        isCurrent: false,
        verificationTier: 'self_reported',
        bullets: lines.map((rawText, idx) => ({ rawText, skills: [], sortOrder: idx })),
      });
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save Vault item';
      setError(msg);
      if (/quota|limit|upgrade/i.test(msg)) {
        setUpgradeReason(msg);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    await deleteVaultItem(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  async function handleImportRepo(e: React.FormEvent) {
    e.preventDefault();
    setImportingRepo(true);
    setError(null);
    try {
      await importGithubRepoToVault(repoUrl);
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub import failed';
      setError(msg);
      if (/quota|limit|upgrade/i.test(msg)) {
        setUpgradeReason(msg);
      }
    } finally {
      setImportingRepo(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
            Master Career Vault
          </h1>
          <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">
            Single source of truth for every tailored resume. Each bullet gets an immutable UUID and 1536-dim pgvector embedding.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Badge variant="outline" className="px-3 py-1 font-mono-code text-[12px] tabular-nums">
            {totalBullets} / {maxBullets} bullets
          </Badge>
          <Button type="button" onClick={startCreate}>
            <Plus className="h-4 w-4" />
            <span>Add Vault Item</span>
          </Button>
        </div>
      </div>

      {/* Quick GitHub Repo Verifier */}
      <Card>
        <CardContent className="px-5 py-3.5">
          <form onSubmit={handleImportRepo} className="flex flex-wrap items-center gap-3">
            <GitBranch className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <Input
              type="url"
              required
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="Paste public GitHub repo URL (https://github.com/owner/repo) to draft repo_verified bullets"
              className="min-w-[260px] flex-1"
            />
            <Button type="submit" variant="secondary" disabled={importingRepo}>
              {importingRepo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Verify & Import Repo</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-[var(--radius-md)] border border-[var(--destructive-border)] bg-[var(--destructive-soft)] p-3 text-[13.5px] text-[var(--destructive)]">
          {error}
        </div>
      )}

      {/* Composer Card */}
      {showComposer && (
        <Card className="border-[var(--accent-border)]">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-[16px]">
              {editingId ? 'Edit Vault Item' : 'New Master Vault Item'}
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowComposer(false)}
            >
              Cancel
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                    Type
                  </label>
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value as VaultItemType)}
                    className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[13.5px] text-[var(--ink-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20"
                  >
                    <option value="experience">Experience</option>
                    <option value="project">Project</option>
                    <option value="education">Education</option>
                    <option value="certification">Certification</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                    Title / Role
                  </label>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Backend Engineering Intern"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                    Organization
                  </label>
                  <Input
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="FinPay Core"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Optional Proof / Repo URL
                </label>
                <Input
                  type="url"
                  value={proofUrl}
                  onChange={(e) => setProofUrl(e.target.value)}
                  placeholder="https://github.com/..."
                />
              </div>

              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--ink-primary)]">
                  Atomic Bullets (one per line; include exact metrics like 42%, 18ms, 2,400 RPS)
                </label>
                <Textarea
                  required
                  rows={4}
                  value={bulletsText}
                  onChange={(e) => setBulletsText(e.target.value)}
                  placeholder="Reduced Redis cache latency by 42% (190ms to 110ms) using Go and PostgreSQL."
                />
              </div>

              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Save & Vector Index Bullets</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Items List */}
      {items.length === 0 ? (
        <Card>
          <CardContent className="space-y-2 p-8 text-center">
            <div className="text-[16px] font-semibold text-[var(--ink-primary)]">
              Your Master Career Vault is empty
            </div>
            <p className="text-[13.5px] text-[var(--ink-secondary)]">
              Add your first project/experience above or import a GitHub repo or resume in Onboarding.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const badge = TIER_BADGES[item.verificationTier];
            return (
              <Card key={item.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Badge variant="outline" className="bg-[var(--bg-surface)] font-mono-code uppercase">
                      {item.itemType}
                    </Badge>
                    <h2 className="m-0 text-[15.5px] font-bold text-[var(--ink-primary)]">
                      {item.title}
                    </h2>
                    {item.organization && (
                      <span className="text-[13.5px] text-[var(--ink-secondary)]">
                        · {item.organization}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant={badge.variant}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {badge.label}
                    </Badge>
                    {item.proofUrl && (
                      <a
                        href={item.proofUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-1.5 text-[12px] font-medium text-[var(--accent)] hover:underline"
                      >
                        <span>Proof</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => startEdit(item)}
                      className="h-7 px-2.5 text-[12px]"
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(item.id)}
                      className="h-7 w-7 p-0 text-[var(--ink-muted)] hover:text-[var(--destructive)]"
                      aria-label="Delete Vault item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {item.bullets.map((b) => (
                    <div key={b.id} className="space-y-2 px-5 py-3.5">
                      <p className="m-0 text-[14px] leading-relaxed text-[var(--ink-primary)]">
                        {b.rawText}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {b.extractedMetrics.map((m) => (
                            <Badge key={m} variant="verified" className="font-mono-code">
                              {m}
                            </Badge>
                          ))}
                          {b.skills.slice(0, 6).map((s) => (
                            <Badge key={s} variant="secondary" className="font-mono-code">
                              {s}
                            </Badge>
                          ))}
                          {b.skills.length > 6 && (
                            <span
                              title={b.skills.slice(6).join(', ')}
                              className="px-1.5 font-mono-code text-[11px] text-[var(--ink-muted)]"
                            >
                              +{b.skills.length - 6} more
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono-code text-[11px] text-[var(--ink-muted)]">
                          {b.hasEmbedding && (
                            <span className="inline-flex items-center gap-1 text-[var(--verified)]">
                              <CheckCircle2 className="h-3 w-3" />
                              1536d indexed
                            </span>
                          )}
                          <span>id:{b.id.slice(0, 8)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <UpgradeModal
        open={Boolean(upgradeReason)}
        onOpenChange={(open) => {
          if (!open) setUpgradeReason(null);
        }}
        reason={upgradeReason}
      />
    </div>
  );
}
