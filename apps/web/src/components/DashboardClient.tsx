'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BellRing,
  CheckCircle2,
  Clock,
  Mail,
  Plus,
  Sparkles,
} from 'lucide-react';
import { addBragDocEntry } from '@/actions/learn-crm';
import { PlacementBriefRenderer } from '@/components/openui/PlacementBriefRenderer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import type { ReadinessBreakdown } from '@placementos/shared';

interface DashboardProps {
  user: {
    fullName: string;
    dailyAppTarget: number;
    targetRoles: string[];
  };
  readiness: ReadinessBreakdown;
  stats: {
    appliedToday: number;
    totalApps: number;
    savedCount: number;
    appliedCount: number;
    oaCount: number;
    interviewCount: number;
    offerCount: number;
    completedTasks: number;
    totalTasks: number;
    vaultItemCount: number;
  };
  upcomingDeadlines: Array<{
    id: string;
    companyName: string;
    roleTitle: string;
    status: string;
    nextDeadline: string | null;
  }>;
  overdueFollowups: Array<{
    id: string;
    fullName: string;
    companyName: string;
    nextFollowUpAt: string | null;
  }>;
  recentEmailEvents: Array<{
    id: string;
    senderDomain: string;
    detectedCompany: string | null;
    detectedStage: string | null;
    confidenceScore: number | null;
    processedAt: string;
  }>;
  bragEntries: Array<{
    id: string;
    title: string;
    impactSummary: string;
    metrics: string[];
    weekLabel: string;
  }>;
}

function escOpenUi(val: string) {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function DashboardClient({
  user,
  readiness,
  stats,
  upcomingDeadlines,
  overdueFollowups,
  recentEmailEvents,
  bragEntries: initialBrags,
}: DashboardProps) {
  const [bragEntries, setBragEntries] = useState(initialBrags);
  const [showBragMode, setShowBragMode] = useState(stats.offerCount > 0);
  const [bragTitle, setBragTitle] = useState('');
  const [bragSummary, setBragSummary] = useState('');
  const [bragWeek, setBragWeek] = useState('2026-W49');
  const [savingBrag, setSavingBrag] = useState(false);

  async function handleAddBrag(e: React.FormEvent) {
    e.preventDefault();
    setSavingBrag(true);
    try {
      const created = await addBragDocEntry({
        title: bragTitle,
        impactSummary: bragSummary,
        weekLabel: bragWeek,
      });
      setBragEntries((prev) => [
        {
          id: created.id,
          title: created.title,
          impactSummary: created.impactSummary,
          metrics: created.metrics,
          weekLabel: created.weekLabel,
        },
        ...prev,
      ]);
      setBragTitle('');
      setBragSummary('');
    } finally {
      setSavingBrag(false);
    }
  }

  const dailyPct = Math.min(
    100,
    Math.round((stats.appliedToday / Math.max(1, user.dailyAppTarget)) * 100),
  );

  const briefCode = useMemo(() => {
    const missing = readiness.missingSkills.slice(0, 3);
    const tone =
      missing.length === 0 ? 'verified' : overdueFollowups.length > 0 ? 'warning' : 'cobalt';
    const insightTitle =
      missing.length > 0
        ? `Primary Gap: ${missing[0]}`
        : 'All Tracked Core Skills Verified';
    const insightSummary =
      missing.length > 0
        ? `Complete a proof sprint or link a verified project for ${missing.join(', ')} to raise your composite score above ${readiness.overallScore}%.`
        : `${stats.vaultItemCount} Master Vault items anchor your target roles with zero unverified claims.`;
    const tagList = missing.length > 0 ? `[${missing.map((s) => `"${escOpenUi(s)}"`).join(', ')}]` : '["Vault Grounded"]';

    return [
      `root = BriefCard("Readiness Brief — ${readiness.overallScore}%", [m1, m2, m3, c1], "Composite weighted readiness across ${escOpenUi(user.targetRoles[0] ?? 'target roles')}")`,
      `m1 = MetricBar("Core Tech Stack (45%)", ${readiness.coreTechStackScore}, "${readiness.matchedSkills.length} matched skills in Vault")`,
      `m2 = MetricBar("Projects & Repo Proof (35%)", ${readiness.proofOfWorkScore}, "${stats.vaultItemCount} structured Vault blocks")`,
      `m3 = MetricBar("Sprint & Tailoring Prep (20%)", ${readiness.interviewPrepScore}, "${stats.completedTasks} of ${stats.totalTasks} sprint tasks closed")`,
      `c1 = InsightCallout("${tone}", "${escOpenUi(insightTitle)}", "${escOpenUi(insightSummary)}", ${tagList})`,
    ].join('\n');
  }, [readiness, stats, overdueFollowups.length, user.targetRoles]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
            Command Center
          </h1>
          <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">
            Daily execution hub for {user.targetRoles.join(' · ') || 'your target roles'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant={showBragMode ? 'secondary' : 'outline'}
            onClick={() => setShowBragMode((v) => !v)}
            className={
              showBragMode
                ? 'border border-[var(--verified-border)] bg-[var(--verified-soft)] text-[var(--verified)] hover:bg-[var(--verified-soft)]'
                : undefined
            }
          >
            <Award className="h-4 w-4" />
            <span>{showBragMode ? 'Brag Doc Mode Active' : 'Post-Placement Brag Mode'}</span>
          </Button>
          <Button asChild>
            <Link href="/pipeline" className="no-underline">
              <span>Open Pipeline</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Offer Celebration / Brag Doc Mode Banner */}
      {showBragMode && (
        <Card className="border-[var(--verified-border)] bg-[var(--bg-surface)]">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-[17px] text-[var(--verified)]">
              <Sparkles className="h-4 w-4" />
              <span>First-90-Days Career Brag Vault</span>
            </CardTitle>
            <p className="text-[13.5px] text-[var(--ink-secondary)]">
              Keep your Master Vault alive after landing an offer—log weekly engineering wins with metrics for performance reviews and future jumps.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddBrag} className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <Input
                required
                placeholder="Win title (e.g. Cut CI build duration by 38%)"
                value={bragTitle}
                onChange={(e) => setBragTitle(e.target.value)}
                className="md:col-span-4"
              />
              <Input
                required
                placeholder="Quantified impact summary (latency, revenue, reliability...)"
                value={bragSummary}
                onChange={(e) => setBragSummary(e.target.value)}
                className="md:col-span-5"
              />
              <Input
                required
                value={bragWeek}
                onChange={(e) => setBragWeek(e.target.value)}
                className="font-mono-code text-[13px] md:col-span-1"
              />
              <Button
                type="submit"
                disabled={savingBrag}
                className="bg-[var(--verified)] hover:bg-[var(--verified)]/90 md:col-span-2"
              >
                <Plus className="h-4 w-4" />
                <span>Log Win</span>
              </Button>
            </form>

            {bragEntries.length > 0 && (
              <div className="divide-y divide-[var(--border-hairline)] rounded-[var(--radius-md)] border border-[var(--border-hairline)]">
                {bragEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3"
                  >
                    <div>
                      <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                        {entry.title}
                      </div>
                      <div className="text-[13px] text-[var(--ink-secondary)]">
                        {entry.impactSummary}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.metrics.map((m) => (
                        <Badge key={m} variant="verified" className="font-mono-code">
                          {m}
                        </Badge>
                      ))}
                      <span className="font-mono-code text-[12px] text-[var(--ink-muted)]">
                        {entry.weekLabel}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Primary Execution Ledger Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* OpenUI Readiness Brief */}
        <div className="space-y-3 lg:col-span-5">
          <PlacementBriefRenderer code={briefCode} />
          <div className="flex items-center justify-between px-1 text-[13px]">
            <span className="text-[var(--ink-secondary)]">
              Matched:{' '}
              <strong className="font-medium text-[var(--ink-primary)]">
                {readiness.matchedSkills.slice(0, 4).join(', ') || 'Sync Vault to score'}
              </strong>
            </span>
            <Link
              href="/learn"
              className="shrink-0 whitespace-nowrap font-semibold text-[var(--accent)] hover:underline"
            >
              Bridge Gaps →
            </Link>
          </div>
        </div>

        {/* Daily Momentum & Pipeline Funnel */}
        <Card className="lg:col-span-7 flex flex-col justify-between">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="text-[16px]">Daily Application Target</CardTitle>
              <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
                {stats.appliedToday} of {user.dailyAppTarget} tailored applications logged today
              </p>
            </div>
            <Badge variant="cobalt" className="font-mono-code text-[13px] tabular-nums">
              {dailyPct}%
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between space-y-5">
            <div className="space-y-4">
              <Progress value={dailyPct} className="h-2.5" />

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {[
                  { label: 'Saved', value: stats.savedCount },
                  { label: 'Applied', value: stats.appliedCount },
                  { label: 'OA', value: stats.oaCount },
                  { label: 'Interview', value: stats.interviewCount },
                  { label: 'Offer', value: stats.offerCount },
                  {
                    label: 'Tasks Done',
                    value: `${stats.completedTasks}/${stats.totalTasks}`,
                  },
                ].map((cell) => (
                  <div
                    key={cell.label}
                    className="rounded-[var(--radius-md)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="text-[12px] font-medium text-[var(--ink-muted)]">
                      {cell.label}
                    </div>
                    <div className="mt-1 font-display text-[20px] font-bold tabular-nums text-[var(--ink-primary)]">
                      {cell.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-3">
              <div>
                <div className="text-[12px] text-[var(--ink-muted)]">Master Vault Depth</div>
                <div className="mt-0.5 font-mono-code text-[14px] font-semibold tabular-nums text-[var(--ink-primary)]">
                  {stats.vaultItemCount} verified blocks
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--ink-muted)]">Tracked Pipeline</div>
                <div className="mt-0.5 font-mono-code text-[14px] font-semibold tabular-nums text-[var(--ink-primary)]">
                  {stats.totalApps} active JDs
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--ink-muted)]">Next Action</div>
                <div className="mt-0.5 text-[13px] font-semibold text-[var(--accent)]">
                  <Link href="/vault" className="hover:underline">
                    Inspect Vault Lineage →
                  </Link>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action Queues: Deadlines, 5-Day Follow-ups, Inbound Email Events */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-[15px]">
              <Clock className="h-4 w-4 text-[var(--accent)]" />
              <span>OA & Interview Deadlines</span>
            </CardTitle>
            <Link href="/pipeline" className="text-[12px] font-medium text-[var(--accent)] hover:underline">
              View board
            </Link>
          </CardHeader>
          <CardContent>
            {upcomingDeadlines.length === 0 ? (
              <p className="text-[13px] text-[var(--ink-muted)]">
                No active OA or interview deadlines logged yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {upcomingDeadlines.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                        {d.companyName} · {d.roleTitle}
                      </div>
                      <div className="text-[12px] uppercase text-[var(--ink-muted)]">
                        {d.status}
                      </div>
                    </div>
                    <Badge variant="warning" className="shrink-0 font-mono-code tabular-nums">
                      {d.nextDeadline ? new Date(d.nextDeadline).toLocaleDateString() : 'Due'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-[15px]">
              <BellRing className="h-4 w-4 text-[var(--warning)]" />
              <span>5-Day Referral Follow-ups</span>
            </CardTitle>
            <Link href="/learn" className="text-[12px] font-medium text-[var(--accent)] hover:underline">
              Open CRM
            </Link>
          </CardHeader>
          <CardContent>
            {overdueFollowups.length === 0 ? (
              <p className="text-[13px] text-[var(--ink-muted)]">
                All outreach contacts are followed up inside the 5-day window.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {overdueFollowups.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                        {c.fullName}
                      </div>
                      <div className="truncate text-[12px] text-[var(--ink-muted)]">
                        {c.companyName}
                      </div>
                    </div>
                    <Badge variant="cobalt" className="shrink-0">
                      Follow up due
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-[15px]">
              <Mail className="h-4 w-4 text-[var(--verified)]" />
              <span>Inbound Alias Sync Events</span>
            </CardTitle>
            <Link href="/settings#email-sync" className="text-[12px] font-medium text-[var(--accent)] hover:underline">
              Alias setup
            </Link>
          </CardHeader>
          <CardContent>
            {recentEmailEvents.length === 0 ? (
              <p className="text-[13px] text-[var(--ink-muted)]">
                Forward ATS confirmations to your private alias in Settings to auto-update cards.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {recentEmailEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                        {ev.detectedCompany ?? ev.senderDomain}
                      </div>
                      <div className="font-mono-code text-[12px] text-[var(--ink-muted)]">
                        {ev.senderDomain} · conf {Math.round((ev.confidenceScore ?? 0) * 100)}%
                      </div>
                    </div>
                    <Badge variant="verified" className="shrink-0 uppercase">
                      <CheckCircle2 className="h-3 w-3" />
                      {ev.detectedStage}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
