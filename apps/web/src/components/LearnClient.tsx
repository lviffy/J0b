'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Download,
  FileUp,
  GitBranch,
  Loader2,
  RefreshCw,
  Share2,
} from 'lucide-react';
import {
  completeRoadmapTask,
  refreshSkillGapAndRoadmap,
} from '@/actions/learn-crm';
import { PlacementBriefRenderer } from '@/components/openui/PlacementBriefRenderer';
import {
  ResumeAutoFillPanel,
  type AutoFillUserProfile,
} from '@/components/ResumeAutoFillPanel';
import { UpgradeModal } from '@/components/UpgradeModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ReadinessBreakdown } from '@placementos/shared';

interface RoadmapTaskItem {
  id: string;
  skillName: string;
  taskType: 'concept' | 'drill' | 'micro_project';
  title: string;
  description: string | null;
  benchmarkCriteria: string | null;
  status: 'todo' | 'in_progress' | 'completed';
  proofUrl: string | null;
  convertedVaultItemId: string | null;
  sprintWeek: number;
}

interface SkillGapRow {
  skill: string;
  demandCount: number;
  inVault: boolean;
}

function escOpenUi(val: string) {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function LearnClient({
  userFullName,
  targetRoles,
  targetRole,
  currentProfile,
  readiness,
  vaultSkills,
  skillGaps,
  tasks: initialTasks,
}: {
  userFullName: string;
  targetRoles: string[];
  targetRole: string;
  currentProfile: AutoFillUserProfile;
  readiness: ReadinessBreakdown;
  vaultSkills: string[];
  skillGaps: SkillGapRow[];
  tasks: RoadmapTaskItem[];
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [suggestedRoles, setSuggestedRoles] = useState<string[]>(targetRoles);
  const [showResumeImport, setShowResumeImport] = useState(vaultSkills.length === 0);
  const [weekFilter, setWeekFilter] = useState<number | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [verifyingTaskId, setVerifyingTaskId] = useState<string | null>(null);
  const [repoInputs, setRepoInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

  const sprintBriefCode = useMemo(() => {
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const total = tasks.length;
    const missing = skillGaps.filter((g) => !g.inVault).slice(0, 3).map((g) => g.skill);
    const tone = missing.length === 0 ? 'verified' : 'cobalt';
    const insightTitle =
      missing.length > 0
        ? `Target Next Proof-of-Work: ${missing[0]}`
        : 'JD Skill Matrix Fully Covered';
    const insightSummary =
      missing.length > 0
        ? `${completed} of ${total} roadmap deliverables finished. Shipping a verified repo for ${missing.join(', ')} converts missing JD gaps directly into Master Vault bullets.`
        : `All ${skillGaps.length} tracked JD skills exist in your Master Vault.`;
    const tagExpr =
      missing.length > 0
        ? `[${missing.map((s) => `"${escOpenUi(s)}"`).join(', ')}]`
        : '["100% Covered"]';

    return [
      `root = BriefCard("Skill Engine Brief — ${escOpenUi(targetRole)}", [m1, m2, c1], "Weighted readiness ${readiness.overallScore}% across ${skillGaps.length} JD skills")`,
      `m1 = MetricBar("Core Tech Stack", ${readiness.coreTechStackScore}, "${readiness.matchedSkills.length} Vault skills matched")`,
      `m2 = MetricBar("Proof-of-Work Sprints", ${readiness.proofOfWorkScore}, "${completed} of ${total} tasks completed")`,
      `c1 = InsightCallout("${tone}", "${escOpenUi(insightTitle)}", "${escOpenUi(insightSummary)}", ${tagExpr})`,
    ].join('\n');
  }, [tasks, skillGaps, targetRole, readiness]);

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      await refreshSkillGapAndRoadmap(targetRole);
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to refresh roadmap';
      setError(msg);
      if (/quota|limit|upgrade/i.test(msg)) {
        setUpgradeReason(msg);
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleComplete(task: RoadmapTaskItem) {
    setVerifyingTaskId(task.id);
    setError(null);
    try {
      const proofUrl = repoInputs[task.id]?.trim();
      if (task.taskType === 'micro_project' && (!proofUrl || !proofUrl.startsWith('http'))) {
        throw new Error('Provide a public GitHub repository URL to verify this Proof-of-Work project.');
      }
      await completeRoadmapTask(task.id, proofUrl);
      setTasks((curr) =>
        curr.map((t) => (t.id === task.id ? { ...t, status: 'completed' } : t)),
      );
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify task';
      setError(msg);
      if (/quota|limit|upgrade/i.test(msg)) {
        setUpgradeReason(msg);
      }
    } finally {
      setVerifyingTaskId(null);
    }
  }

  function handleDownloadProofCard() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="440" viewBox="0 0 840 440">
  <rect width="840" height="440" fill="#F5F6FB"/>
  <rect x="28" y="28" width="784" height="384" rx="12" fill="#FFFFFF" stroke="#DCE0EF" stroke-width="2"/>
  <rect x="60" y="62" width="38" height="38" rx="8" fill="#0007CD"/>
  <text x="79" y="88" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#FFFFFF">T</text>
  <text x="112" y="88" font-family="sans-serif" font-size="20" font-weight="700" fill="#0B102B">PlacementOS Proof-of-Work Card</text>
  <text x="60" y="148" font-family="sans-serif" font-size="34" font-weight="800" fill="#0B102B">${userFullName.replace(/[<>&"]/g, '')}</text>
  <text x="60" y="182" font-family="sans-serif" font-size="18" fill="#3B4266">Target Track: ${targetRole.replace(/[<>&"]/g, '')}</text>
  <rect x="60" y="218" width="220" height="120" rx="8" fill="#EEF0FF" stroke="#C5CAFF"/>
  <text x="82" y="256" font-family="sans-serif" font-size="14" fill="#3B4266">READINESS SCORE</text>
  <text x="82" y="308" font-family="sans-serif" font-size="44" font-weight="800" fill="#0007CD">${readiness.overallScore}%</text>
  <rect x="304" y="218" width="476" height="120" rx="8" fill="#F5F6FB" stroke="#DCE0EF"/>
  <text x="326" y="256" font-family="sans-serif" font-size="14" fill="#646C92">VERIFIED SKILLS IN VAULT</text>
  <text x="326" y="294" font-family="monospace" font-size="16" font-weight="600" fill="#0B102B">${readiness.matchedSkills.slice(0, 6).join(' · ') || 'Active Sprint'}</text>
  <text x="326" y="322" font-family="sans-serif" font-size="14" fill="#0D7A56">Core Stack ${readiness.coreTechStackScore}% · Proof-of-Work ${readiness.proofOfWorkScore}%</text>
  <text x="60" y="384" font-family="sans-serif" font-size="13" fill="#646C92">Verified via PlacementOS Master Career Vault &amp; GitHub Repo Inspection</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'placementos-readiness-card.svg';
    a.click();
    URL.revokeObjectURL(url);
  }

  const weekNumbers = useMemo(
    () => Array.from(new Set(tasks.map((t) => t.sprintWeek))).sort((a, b) => a - b),
    [tasks],
  );
  const visibleTasks = useMemo(
    () => (weekFilter === 'all' ? tasks : tasks.filter((t) => t.sprintWeek === weekFilter)),
    [tasks, weekFilter],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
            JD-Driven Skill Engine
          </h1>
          <p className="mt-1 max-w-[68ch] text-[14.5px] text-[var(--ink-secondary)]">
            Aggregates missing skills across your saved JDs, builds domain-twisted Proof-of-Work sprints, and converts verified GitHub repos into Master Vault bullets.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowResumeImport((v) => !v)}
          >
            <FileUp className="h-4 w-4" />
            <span>{showResumeImport ? 'Hide Resume Import' : 'Import Resume'}</span>
          </Button>
          <Button type="button" variant="outline" onClick={handleDownloadProofCard}>
            <Share2 className="h-4 w-4" />
            <span>Export Proof Card (.svg)</span>
          </Button>
          <Button type="button" onClick={handleRefresh} disabled={refreshing}>
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            <span>Regenerate Sprint Plan</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-[var(--radius-md)] border border-[var(--destructive-border)] bg-[var(--destructive-soft)] p-3 text-[13.5px] text-[var(--destructive)]">
          {error}
        </div>
      )}

      {/* Balanced Opening Row: Brief + Readiness Proof Summary */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <PlacementBriefRenderer code={sprintBriefCode} />
        </div>

        <Card className="flex flex-col bg-[var(--accent-soft)]/55 lg:col-span-4">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-[16px]">Readiness Proof Card</CardTitle>
              <Badge variant="cobalt" className="font-mono-code tabular-nums">
                {readiness.overallScore}% Ready
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] bg-[var(--bg-surface)] py-3 text-center">
                <div className="px-2">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Core Stack</div>
                  <div className="mt-0.5 font-mono-code text-[16px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {readiness.coreTechStackScore}%
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Repo Proof</div>
                  <div className="mt-0.5 font-mono-code text-[16px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {readiness.proofOfWorkScore}%
                  </div>
                </div>
                <div className="px-2">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Prep</div>
                  <div className="mt-0.5 font-mono-code text-[16px] font-bold tabular-nums text-[var(--ink-primary)]">
                    {readiness.interviewPrepScore}%
                  </div>
                </div>
              </div>
              <p className="text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                Download a verifiable SVG snapshot of your {targetRole} Vault skills and verified benchmark coverage.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadProofCard}
              className="w-full bg-[var(--bg-surface)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Proof Card SVG</span>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Resume Import -> Auto-Fill Profile & Extract Verified Skills */}
      {showResumeImport ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <div>
              <CardTitle className="text-[16px]">
                Auto-Fill Profile &amp; Skills from Resume
              </CardTitle>
              <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                Upload your resume (PDF, DOCX, or LaTeX .tex) to auto-fill contact info, links, education, and mark covered skills across your JD matrix.
              </p>
            </div>
            {vaultSkills.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowResumeImport(false)}
              >
                Collapse
              </Button>
            )}
          </CardHeader>
          <CardContent className="pt-5">
            <ResumeAutoFillPanel
              mode="skills"
              targetRoles={suggestedRoles}
              currentProfile={currentProfile}
              onTargetRolesSuggested={(roles) => setSuggestedRoles(roles)}
              onCommitted={() => {
                router.refresh();
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <Card className="bg-[var(--bg-canvas)]/70">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-3 text-[13.5px]">
              <FileUp className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span className="text-[var(--ink-secondary)]">
                Have an updated resume? Upload it to auto-fill profile details and refresh your {vaultSkills.length} extracted Vault skills.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowResumeImport(true)}
            >
              Upload Resume (.pdf / .docx / .tex)
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Full-Width Compact Skill Gap Matrix */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
          <CardTitle className="text-[16px]">Skill Gap Matrix (Saved JDs)</CardTitle>
          <div className="flex items-center gap-3 text-[12px] text-[var(--ink-muted)] tabular-nums">
            <span>{vaultSkills.length} Vault skills</span>
            <span>{skillGaps.filter((g) => g.inVault).length} matched</span>
            <span>{skillGaps.filter((g) => !g.inVault).length} missing gaps</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-4">
          {vaultSkills.length > 0 && (
            <div className="space-y-2 border-b border-[var(--border-hairline)] pb-4">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Your Resume &amp; Vault Skills ({vaultSkills.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {vaultSkills.map((sk) => (
                  <Badge key={sk} variant="verified" className="text-[12px]">
                    {sk}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {skillGaps.length === 0 ? (
            <p className="text-[13.5px] text-[var(--ink-secondary)]">
              Clip or paste at least 1 JD in Pipeline to compare your extracted resume skills against live job requirements.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {skillGaps.map((row) => (
                <div
                  key={row.skill}
                  className="flex items-center justify-between gap-3 bg-[var(--bg-canvas)] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                      {row.skill}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                      {row.demandCount} target JD(s)
                    </div>
                  </div>
                  {row.inVault ? (
                    <Badge variant="verified" className="shrink-0">
                      In Vault
                    </Badge>
                  ) : (
                    <Badge variant="warning" className="shrink-0">
                      Gap
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Full-Width Sprint Roadmap & Verification */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <CardTitle className="text-[16px]">
            Sprint Roadmap &amp; Proof-of-Work Verification
          </CardTitle>
          {weekNumbers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={weekFilter === 'all' ? 'default' : 'outline'}
                onClick={() => setWeekFilter('all')}
                className="h-7 px-2.5 text-[12px]"
              >
                All ({tasks.length})
              </Button>
              {weekNumbers.map((wk) => (
                <Button
                  key={wk}
                  type="button"
                  size="sm"
                  variant={weekFilter === wk ? 'default' : 'outline'}
                  onClick={() => setWeekFilter(wk)}
                  className="h-7 px-2.5 text-[12px]"
                >
                  Week {wk}
                </Button>
              ))}
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {visibleTasks.length === 0 ? (
            <div className="space-y-2 px-5 py-8 text-center">
              <p className="text-[14px] text-[var(--ink-secondary)]">
                No sprint tasks generated yet. Click <strong>Regenerate Sprint Plan</strong> to turn missing JD skills into personalized builds.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {visibleTasks.map((task) => {
                const done = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    className={`space-y-2.5 p-5 ${
                      done ? 'bg-[var(--verified-soft)]/60' : 'bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="bg-[var(--bg-surface)] font-mono-code uppercase">
                          Week {task.sprintWeek} · {task.taskType}
                        </Badge>
                        <Badge variant="cobalt">{task.skillName}</Badge>
                      </div>

                      {done && (
                        <Badge variant="verified">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {task.convertedVaultItemId ? 'Verified in Vault' : 'Completed'}
                        </Badge>
                      )}
                    </div>

                    <h3 className="m-0 text-balance text-[15px] font-bold text-[var(--ink-primary)]">
                      {task.title}
                    </h3>
                    {task.description && (
                      <p className="m-0 max-w-[76ch] text-[13.5px] text-[var(--ink-secondary)]">
                        {task.description}
                      </p>
                    )}
                    {task.benchmarkCriteria && (
                      <div className="bg-[var(--bg-canvas)] px-3.5 py-2 font-mono-code text-[12.5px] text-[var(--ink-primary)]">
                        Benchmark: {task.benchmarkCriteria}
                      </div>
                    )}

                    {!done && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {task.taskType === 'micro_project' && (
                          <div className="flex min-w-[240px] flex-1 items-center gap-2">
                            <GitBranch className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            <Input
                              type="url"
                              placeholder="https://github.com/owner/repo"
                              value={repoInputs[task.id] ?? ''}
                              onChange={(e) =>
                                setRepoInputs((prev) => ({
                                  ...prev,
                                  [task.id]: e.target.value,
                                }))
                              }
                              className="h-9 bg-[var(--bg-surface)] text-[13px]"
                            />
                          </div>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={verifyingTaskId === task.id}
                          onClick={() => handleComplete(task)}
                        >
                          {verifyingTaskId === task.id && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>
                            {task.taskType === 'micro_project'
                              ? 'Verify Repo & Commit to Vault'
                              : 'Mark Complete'}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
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
