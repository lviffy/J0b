'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  GitBranch,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface SpecimenCase {
  id: string;
  company: string;
  role: string;
  sourceLabel: string;
  velocityBadge: string;
  velocityTone: 'active' | 'stale';
  matchedSkills: string[];
  missingSkills: string[];
  matchScore: number;
  sourceBulletId: string;
  vaultOriginal: string;
  tailoredLine: string;
  flaggedDraftLine: string;
  flaggedMetric: string;
}

const SPECIMENS: SpecimenCase[] = [
  {
    id: 'stripe',
    company: 'Stripe',
    role: 'Backend SWE Intern',
    sourceLabel: 'boards.greenhouse.io · Cache Hit',
    velocityBadge: 'Active · 4.5d median to OA',
    velocityTone: 'active',
    matchedSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
    missingSkills: ['Kubernetes'],
    matchScore: 83,
    sourceBulletId: 'vb_91c2…e408',
    vaultOriginal:
      'Engineered a sliding-window API rate limiter in Go and Redis sustaining 2,400 RPS under k6 load testing at 18ms p99.',
    tailoredLine:
      'Built sliding-window API rate limiter in Go and Redis sustaining 2,400 RPS at 18ms p99 under k6 load tests.',
    flaggedDraftLine:
      'Built sliding-window API rate limiter in Go and Redis sustaining 9,500 RPS across Kubernetes clusters.',
    flaggedMetric: '9,500 RPS + Kubernetes',
  },
  {
    id: 'razorpay',
    company: 'Razorpay',
    role: 'Platform Engineer (New Grad)',
    sourceLabel: 'jobs.lever.co · Cache Hit',
    velocityBadge: 'Active · 6.0d median to OA',
    velocityTone: 'active',
    matchedSkills: ['Go', 'Redis', 'PostgreSQL', 'Docker'],
    missingSkills: ['Kafka', 'Prometheus'],
    matchScore: 67,
    sourceBulletId: 'vb_44a7…12d9',
    vaultOriginal:
      'Processed 18,000 daily idempotent payment events with TypeScript workers and BullMQ retries, cutting duplicate alerts by 94%.',
    tailoredLine:
      'Processed 18,000 daily idempotent payment events via TypeScript queue workers, reducing duplicate alerts by 94%.',
    flaggedDraftLine:
      'Processed 180,000 daily Kafka payment events reducing duplicate alerts by 99%.',
    flaggedMetric: '180,000 + Kafka + 99%',
  },
  {
    id: 'linear',
    company: 'Linear',
    role: 'Full-Stack Product Engineer',
    sourceLabel: 'jobs.ashbyhq.com · Telemetry',
    velocityBadge: 'Stale > 54d · 8% callback',
    velocityTone: 'stale',
    matchedSkills: ['TypeScript', 'PostgreSQL', 'Node.js'],
    missingSkills: ['React', 'Next.js'],
    matchScore: 60,
    sourceBulletId: 'vb_78f1…03b1',
    vaultOriginal:
      'Reduced checkout webhook p99 latency by 42% (190ms to 110ms) using Redis pipelining and PostgreSQL partial indexes in Node.js.',
    tailoredLine:
      'Cut webhook p99 latency by 42% (190ms to 110ms) with Node.js and PostgreSQL partial indexes.',
    flaggedDraftLine:
      'Cut Next.js edge latency by 75% using GraphQL caching and PostgreSQL.',
    flaggedMetric: '75% + Next.js + GraphQL',
  },
];

export function LandingMechanismDemo() {
  const [selectedId, setSelectedId] = useState<string>('stripe');
  const [simulateHallucination, setSimulateHallucination] = useState<boolean>(false);
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');

  const active = SPECIMENS.find((s) => s.id === selectedId) ?? SPECIMENS[0]!;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Top Navigation */}
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 no-underline shrink-0">
            <BrandMark size={30} />
            <span className="font-display font-bold text-[18px] tracking-tight text-[var(--ink-primary)]">
              PlacementOS
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-[14px] font-medium text-[var(--ink-secondary)]">
            <a href="#mechanism" className="hover:text-[var(--accent)] no-underline transition-colors">
              Closed Loop
            </a>
            <a href="#pricing" className="hover:text-[var(--accent)] no-underline transition-colors">
              Pricing
            </a>
            <Link href="/login" className="hover:text-[var(--accent)] no-underline transition-colors">
              Sign in
            </Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Button asChild variant="default" size="default">
              <Link href="/login?demo=1" className="no-underline">
                <span className="sm:hidden">Try Demo</span>
                <span className="hidden sm:inline">Explore Demo Workspace</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* First Viewport: Asymmetric Placement Dossier & Live Mechanism Proof */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left Thesis Column */}
          <div className="lg:col-span-5 space-y-6">
            <h1 className="font-display text-[36px] sm:text-[44px] lg:text-[48px] font-extrabold tracking-[-0.03em] leading-[1.06] text-[var(--ink-primary)]">
              Job descriptions write your sprint. Verified repos write your resume.
            </h1>

            <p className="text-[16px] leading-[1.65] text-[var(--ink-secondary)] max-w-[52ch]">
              PlacementOS connects live JD requirements to your Master Career Vault, verifies GitHub proof-of-work projects, enforces a deterministic anti-hallucination gate before Typst PDF export, and keeps your applications out of ban-prone auto-apply bots.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/login?mode=signup"
                className="inline-flex items-center gap-2 h-10 px-5 text-[14.5px] font-semibold rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors no-underline"
              >
                <span>Start Free Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login?demo=1"
                className="inline-flex items-center gap-2 h-10 px-4 text-[14.5px] font-semibold rounded-md bg-[var(--bg-surface)] text-[var(--accent)] border border-[var(--accent-border)] hover:bg-[var(--accent-soft)] transition-colors no-underline"
              >
                <span>Inspect Seeded Demo</span>
              </Link>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-5 border-t border-[var(--border-hairline)]">
              <div className="min-w-0">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Lineage Lock
                </dt>
                <dd className="mt-1 font-mono-code text-[14px] font-semibold text-[var(--accent)] truncate">
                  sourceBulletId
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Typst Export
                </dt>
                <dd className="mt-1 font-mono-code text-[14px] font-semibold text-[var(--ink-primary)] tabular-nums">
                  &lt; 50ms PDF
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Auto-Submit
                </dt>
                <dd className="mt-1 font-mono-code text-[14px] font-semibold text-[var(--verified)]">
                  Zero (Human)
                </dd>
              </div>
            </dl>
          </div>

          {/* Right Specimen Sheet: Interactive Lineage & Deterministic Verifier */}
          <Card className="lg:col-span-7 overflow-hidden">
            <CardHeader className="bg-[var(--bg-rail)] flex-row flex-wrap items-center justify-between gap-3 py-3 space-y-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
                <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                  Illustrative Demonstration Workspace · Lineage Audit
                </span>
              </div>
              <Tabs value={active.id} onValueChange={setSelectedId}>
                <TabsList className="bg-[var(--bg-surface)] h-8 p-0.5">
                  {SPECIMENS.map((spec) => (
                    <TabsTrigger
                      key={spec.id}
                      value={spec.id}
                      className="text-[12px] px-2.5 py-1 data-[state=active]:bg-[var(--accent)] data-[state=active]:text-white"
                    >
                      {spec.company}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Clipped JD Summary Row */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
                <div>
                  <div className="text-[17px] font-bold text-[var(--ink-primary)]">
                    {active.company} — {active.role}
                  </div>
                  <div className="font-mono-code text-[12px] text-[var(--ink-muted)] mt-1">
                    {active.sourceLabel}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant={active.velocityTone === 'stale' ? 'warning' : 'verified'}>
                    {active.velocityBadge}
                  </Badge>
                  <Badge variant="default" className="font-mono-code font-bold tabular-nums">
                    {active.matchScore}% Match
                  </Badge>
                </div>
              </div>

              {/* Matched vs Missing Skill Ledger */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-2">
                    Verified in Master Vault ({active.matchedSkills.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {active.matchedSkills.map((skill) => (
                      <Badge key={skill} variant="verified">
                        {skill}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[12px] font-semibold text-[var(--ink-secondary)] mb-2">
                    Routed to Skill Sprint ({active.missingSkills.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {active.missingSkills.map((skill) => (
                      <Badge key={skill} variant="warning">
                        {skill} → Weekend Proof
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>

              {/* Grounded Bullet Citation + Verifier Toggle */}
              <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12px]">
                    <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span className="font-mono-code font-medium text-[var(--ink-secondary)]">
                      Source: {active.sourceBulletId}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={simulateHallucination ? 'secondary' : 'outline'}
                    onClick={() => setSimulateHallucination((v) => !v)}
                  >
                    {simulateHallucination
                      ? 'Showing Blocked Hallucination'
                      : 'Simulate Unverified Metric'}
                  </Button>
                </div>

                <div className="text-[12.5px] text-[var(--ink-muted)] leading-relaxed">
                  <strong className="text-[var(--ink-secondary)] font-semibold">
                    Master Vault Original:
                  </strong>{' '}
                  {active.vaultOriginal}
                </div>

                <div
                  className={`p-3.5 text-[13.5px] leading-relaxed border-l-2 ${
                    simulateHallucination
                      ? 'bg-[var(--warning-soft)] border-l-[var(--warning)] text-[var(--ink-primary)]'
                      : 'bg-[var(--bg-canvas)] border-l-[var(--accent)] text-[var(--ink-primary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[12px] font-semibold flex items-center gap-1.5">
                      {simulateHallucination ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning)]" />
                          <span className="text-[var(--warning)]">
                            Export Locked — Ungrounded Claim ({active.flaggedMetric})
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--verified)]" />
                          <span className="text-[var(--verified)]">
                            Deterministic Audit Passed · Ready for Typst PDF
                          </span>
                        </>
                      )}
                    </span>
                    <span className="font-mono-code text-[12px] text-[var(--ink-muted)]">
                      classic-ats-v1
                    </span>
                  </div>
                  {simulateHallucination ? active.flaggedDraftLine : active.tailoredLine}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Closed-Loop Execution Strip */}
      <section
        id="mechanism"
        className="border-y border-[var(--border-hairline)] bg-[var(--bg-surface)] py-12"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-[26px] font-bold tracking-tight text-[var(--ink-primary)] mb-7">
            One closed loop across learning, tailoring, and tracking
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-5 border border-[var(--border-hairline)] rounded-lg overflow-hidden divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
            {[
              {
                title: 'Master Career Vault',
                detail:
                  'Atomic bullets indexed with pgvector (1536d) from PDF/DOCX uploads, GitHub repos, or the 5-step Brag Wizard.',
                icon: FileText,
              },
              {
                title: 'Canonical JD Clipper',
                detail:
                  'Active-tab WXT extension deduplicates JDs across campuses and reveals Ghost-Job & OA velocity signals.',
                icon: Link2,
              },
              {
                title: 'Repo Proof-of-Work',
                detail:
                  'Missing JD skills generate domain-twisted weekend projects; public repo verification creates repo_verified bullets.',
                icon: GitBranch,
              },
              {
                title: 'Deterministic Tailoring',
                detail:
                  'Every generated line cites sourceBulletId and passes numeric/skill diff checks before Typst compiles ATS PDF.',
                icon: ShieldCheck,
              },
              {
                title: 'Command Center',
                detail:
                  'Kanban pipeline, 5-day referral CRM, mock interviews, and zero-body-retention inbound email alias sync.',
                icon: CheckCircle2,
              },
            ].map((stage, i) => {
              const Icon = stage.icon;
              return (
                <div key={stage.title} className="p-5 bg-[var(--bg-surface)]">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <h3 className="text-[15px] font-bold text-[var(--ink-primary)] m-0">
                      {i + 1}. {stage.title}
                    </h3>
                    <Icon className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-[var(--ink-secondary)] m-0">
                    {stage.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dual-Region PPP Pricing */}
      <section id="pricing" className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
              Aligned with hiring cycles, priced by purchasing power
            </h2>
            <p className="text-[15px] text-[var(--ink-secondary)] mt-1.5 max-w-[64ch]">
              Start free to build your Vault and clip JDs. Unlock the 90-Day Placement Pass for full placement-season runs, or switch to Brag Doc Mode once you sign an offer.
            </p>
          </div>
          <Tabs value={currency} onValueChange={(v) => setCurrency(v as 'USD' | 'INR')}>
            <TabsList>
              <TabsTrigger value="USD">Global (USD)</TabsTrigger>
              <TabsTrigger value="INR">India PPP (INR)</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            {
              name: 'Starter',
              price: currency === 'USD' ? '$0' : '₹0',
              cadence: 'forever',
              points: [
                'Up to 15 Master Vault bullets',
                '10 JD clips / month',
                '3 tailored Typst PDFs / month',
                'Kanban up to 25 cards',
              ],
              cta: 'Start Free',
              featured: false,
            },
            {
              name: 'Pro Monthly',
              price: currency === 'USD' ? '$15' : '₹399',
              cadence: 'per month',
              points: [
                'Unlimited Vault bullets',
                '60 JD clips & 30 Typst PDFs / mo',
                'Tier-1 Autofill & Side-Panel Q&A',
                'Inbound Email Sync + Outreach CRM',
              ],
              cta: 'Choose Monthly',
              featured: false,
            },
            {
              name: '90-Day Placement Pass',
              price: currency === 'USD' ? '$29' : '₹799',
              cadence: 'one-time · 90 days',
              points: [
                '150 JD clips & 75 Typst PDFs / mo',
                '25 Mock Interview rubric sessions',
                'GitHub Proof-of-Work verifier',
                'Post-Placement Brag Doc retention',
              ],
              cta: 'Get 90-Day Pass',
              featured: true,
            },
            {
              name: 'Campus Cohort',
              price: currency === 'USD' ? '$8' : '₹299',
              cadence: 'per seat / semester',
              points: [
                'Min 50 seats · B2B T&P view',
                'Cohort Readiness heatmap',
                'Repo-verified proof audits',
                'Bulk onboarding & funnel export',
              ],
              cta: 'Open Cohort View',
              featured: false,
            },
          ].map((tier) => (
            <Card
              key={tier.name}
              className={`p-5 flex flex-col justify-between ${
                tier.featured
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)] bg-[var(--accent-soft)]/35'
                  : ''
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[15px] font-bold text-[var(--ink-primary)]">
                    {tier.name}
                  </div>
                  {tier.featured && <Badge variant="solid">Recommended</Badge>}
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-display text-[30px] font-extrabold tabular-nums text-[var(--ink-primary)]">
                    {tier.price}
                  </span>
                  <span className="text-[12.5px] text-[var(--ink-muted)]">
                    {tier.cadence}
                  </span>
                </div>
                <ul className="mt-4 space-y-2 text-[13.5px] text-[var(--ink-secondary)] pl-4 list-disc">
                  {tier.points.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </div>
              <Link
                href="/login?mode=signup"
                className={`mt-6 block text-center py-2 px-3 rounded-md text-[13.5px] font-semibold no-underline transition-colors ${
                  tier.featured
                    ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)]'
                }`}
              >
                {tier.cta}
              </Link>
            </Card>
          ))}
        </div>
      </section>

      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] py-8">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-[13px] text-[var(--ink-muted)]">
          <span>PlacementOS (theWAR) · Zero-Hallucination & Human-in-the-Loop Career OS</span>
          <div className="flex items-center gap-5">
            <Link href="/login" className="text-[var(--ink-secondary)] hover:text-[var(--accent)]">
              Sign In
            </Link>
            <Link href="/cohort" className="text-[var(--ink-secondary)] hover:text-[var(--accent)]">
              Coordinator View
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
