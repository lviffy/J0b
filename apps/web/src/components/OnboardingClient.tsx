'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileUp,
  GitBranch,
  Loader2,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  commitBragSheetOnboarding,
  importGithubRepoToVault,
} from '@/actions/vault';
import {
  ResumeAutoFillPanel,
  type AutoFillUserProfile,
} from '@/components/ResumeAutoFillPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const ROLE_PRESETS = [
  'Backend SWE Intern',
  'Full-Stack New Grad',
  'Platform / Infra Engineer',
  'Data / ML Engineer',
  'Frontend Product Engineer',
];

export function OnboardingClient({
  initialTargetRoles,
  existingItemCount,
  currentProfile,
}: {
  initialTargetRoles: string[];
  existingItemCount: number;
  currentProfile: AutoFillUserProfile;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'resume' | 'github' | 'brag'>('resume');
  const [targetRoles, setTargetRoles] = useState<string[]>(
    initialTargetRoles.length > 0 ? initialTargetRoles : ['Backend SWE Intern'],
  );
  const [customRole, setCustomRole] = useState('');

  // Tab 2: GitHub Repo Import
  const [repoUrl, setRepoUrl] = useState('');
  const [importingRepo, setImportingRepo] = useState(false);

  // Tab 3: 5-Question Brag Sheet
  const [projectTitle, setProjectTitle] = useState('');
  const [problemSolved, setProblemSolved] = useState('');
  const [stackUsed, setStackUsed] = useState('');
  const [bottleneckFixed, setBottleneckFixed] = useState('');
  const [measuredOutcome, setMeasuredOutcome] = useState('');
  const [bragProofUrl, setBragProofUrl] = useState('');
  const [savingBrag, setSavingBrag] = useState(false);

  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  function toggleRole(role: string) {
    setTargetRoles((prev) =>
      prev.includes(role)
        ? prev.length > 1
          ? prev.filter((r) => r !== role)
          : prev
        : [...prev.slice(0, 2), role],
    );
  }

  function addCustomRole() {
    const clean = customRole.trim();
    if (!clean) return;
    if (!targetRoles.includes(clean)) {
      setTargetRoles((prev) => [...prev.slice(0, 2), clean]);
    }
    setCustomRole('');
  }

  async function handleGithubImport(e: React.FormEvent) {
    e.preventDefault();
    setImportingRepo(true);
    setMessage(null);
    try {
      await importGithubRepoToVault(repoUrl);
      setRepoUrl('');
      setMessage({
        type: 'ok',
        text: 'Repository scanned and drafted into your Master Vault.',
      });
      router.push('/vault');
      router.refresh();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'GitHub import failed.',
      });
    } finally {
      setImportingRepo(false);
    }
  }

  async function handleBragSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingBrag(true);
    setMessage(null);
    try {
      await commitBragSheetOnboarding({
        targetRoles,
        projectTitle,
        problemSolved,
        stackUsed,
        bottleneckFixed,
        measuredOutcome,
        proofUrl: bragProofUrl || undefined,
      });
      setMessage({ type: 'ok', text: 'Brag sheet converted into Vault bullets!' });
      router.push('/vault');
      router.refresh();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save Brag Sheet.',
      });
    } finally {
      setSavingBrag(false);
    }
  }

  return (
    <div className="max-w-[920px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
            Build Your Master Career Vault
          </h1>
          <p className="mt-1 max-w-[64ch] text-[14.5px] text-[var(--ink-secondary)]">
            Import your existing resume, scan public GitHub repositories, or complete the 5-question Brag Sheet so every tailored resume cites verified Vault facts.
          </p>
        </div>
        {existingItemCount > 0 && (
          <Badge variant="cobalt" className="shrink-0 font-mono-code tabular-nums">
            {existingItemCount} Vault items active
          </Badge>
        )}
      </div>

      {/* Target Roles Selector */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-[15px]">1. Select 1–3 Target Roles</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {ROLE_PRESETS.map((role) => {
              const active = targetRoles.includes(role);
              return (
                <Button
                  key={role}
                  type="button"
                  size="sm"
                  variant={active ? 'default' : 'outline'}
                  onClick={() => toggleRole(role)}
                >
                  {role}
                </Button>
              );
            })}
            {targetRoles
              .filter((r) => !ROLE_PRESETS.includes(r))
              .map((custom) => (
                <Button
                  key={custom}
                  type="button"
                  size="sm"
                  variant="default"
                  onClick={() => toggleRole(custom)}
                >
                  {custom}
                </Button>
              ))}
          </div>
          <div className="flex max-w-[420px] gap-2">
            <Input
              type="text"
              placeholder="Add custom role (e.g. SRE Intern)"
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value)}
            />
            <Button type="button" variant="outline" size="icon" onClick={addCustomRole} aria-label="Add custom role">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Import Path Tabs */}
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as 'resume' | 'github' | 'brag')}
        className="space-y-0"
      >
        <Card className="overflow-hidden">
          <TabsList className="grid h-auto w-full grid-cols-1 rounded-none border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] p-1.5 sm:grid-cols-3">
            <TabsTrigger value="resume" className="gap-2 py-2.5">
              <FileUp className="h-4 w-4" />
              <span>Upload Resume (PDF/DOCX/TeX)</span>
            </TabsTrigger>
            <TabsTrigger value="github" className="gap-2 py-2.5">
              <GitBranch className="h-4 w-4" />
              <span>Import GitHub Repo</span>
            </TabsTrigger>
            <TabsTrigger value="brag" className="gap-2 py-2.5">
              <Sparkles className="h-4 w-4" />
              <span>5-Question Brag Sheet</span>
            </TabsTrigger>
          </TabsList>

          <CardContent className="p-6">
            {message && (
              <div
                className={`mb-4 rounded-[var(--radius-md)] border p-3 text-[13.5px] ${
                  message.type === 'ok'
                    ? 'border-[var(--verified-border)] bg-[var(--verified-soft)] text-[var(--verified)]'
                    : 'border-[var(--destructive-border)] bg-[var(--destructive-soft)] text-[var(--destructive)]'
                }`}
              >
                {message.text}
              </div>
            )}

            <TabsContent value="resume" className="mt-0 space-y-5">
              <ResumeAutoFillPanel
                mode="onboarding"
                targetRoles={targetRoles}
                currentProfile={currentProfile}
                onTargetRolesSuggested={(suggested) => {
                  if (suggested.length > 0) setTargetRoles(suggested);
                }}
                onCommitted={() => {
                  router.push('/vault');
                  router.refresh();
                }}
              />
            </TabsContent>

            <TabsContent value="github" className="mt-0">
              <form onSubmit={handleGithubImport} className="max-w-[560px] space-y-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    Import Public GitHub Repository
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                    We inspect README, package manifests, languages, and test presence without requesting risky OAuth write scopes, drafting verified project bullets automatically.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-[13px] font-medium text-[var(--ink-secondary)]">
                    Public Repository URL
                  </label>
                  <Input
                    type="url"
                    required
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    placeholder="https://github.com/vercel/next.js"
                  />
                </div>
                <Button type="submit" disabled={importingRepo} size="lg">
                  {importingRepo && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Analyze Repo & Create Verified Vault Item</span>
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="brag" className="mt-0">
              <form onSubmit={handleBragSubmit} className="space-y-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    5-Question Guided Brag Sheet
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[var(--ink-secondary)]">
                    No updated resume yet? Answer five concrete prompts and we structure them into metric-ready Master Vault bullets.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--ink-primary)]">
                      1. Project or Internship Name
                    </label>
                    <Input
                      required
                      value={projectTitle}
                      onChange={(e) => setProjectTitle(e.target.value)}
                      placeholder="Distributed Cache Gateway"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--ink-primary)]">
                      2. Core Tech Stack Used
                    </label>
                    <Input
                      required
                      value={stackUsed}
                      onChange={(e) => setStackUsed(e.target.value)}
                      placeholder="Go, Redis, PostgreSQL, Docker"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[13px] font-medium text-[var(--ink-primary)]">
                    3. What problem did you build it to solve?
                  </label>
                  <Input
                    required
                    value={problemSolved}
                    onChange={(e) => setProblemSolved(e.target.value)}
                    placeholder="Prevent API burst abuse across multi-tenant endpoints without database lock contention"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[13px] font-medium text-[var(--ink-primary)]">
                    4. What broke or slowed down, and how did you fix it?
                  </label>
                  <Input
                    required
                    value={bottleneckFixed}
                    onChange={(e) => setBottleneckFixed(e.target.value)}
                    placeholder="Replaced per-request SQL counts with atomic Redis Lua sliding-window scripts"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--ink-primary)]">
                      5. Measured outcome (latency, RPS, % drop, users)
                    </label>
                    <Input
                      required
                      value={measuredOutcome}
                      onChange={(e) => setMeasuredOutcome(e.target.value)}
                      placeholder="Sustained 2,400 RPS at 18ms p99 latency under k6"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--ink-primary)]">
                      Optional GitHub / Demo Proof URL
                    </label>
                    <Input
                      type="url"
                      value={bragProofUrl}
                      onChange={(e) => setBragProofUrl(e.target.value)}
                      placeholder="https://github.com/..."
                    />
                  </div>
                </div>

                <Button type="submit" disabled={savingBrag} size="lg">
                  {savingBrag && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Generate & Commit Vault Bullets</span>
                </Button>
              </form>
            </TabsContent>
          </CardContent>
        </Card>
      </Tabs>
    </div>
  );
}
