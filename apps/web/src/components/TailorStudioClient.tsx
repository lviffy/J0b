'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  resolveTailoredBulletFlag,
  triggerResumeTailor,
  updateTailorDensity,
} from '@/actions/pipeline';
import { PlacementBriefRenderer } from '@/components/openui/PlacementBriefRenderer';
import { UpgradeModal } from '@/components/UpgradeModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { AuditReport, ResumeDocument, TailoredBullet } from '@placementos/shared';

interface TailorStudioProps {
  application: {
    id: string;
    companyName: string;
    roleTitle: string;
    jdParsedSkills: string[];
  };
  initialResume: {
    id: string;
    jobStatus: string;
    templateId: string;
    atsKeywordScore: number | null;
    generatedContent: ResumeDocument | null;
    auditReport: AuditReport | null;
    errorMessage: string | null;
  } | null;
}

function escOpenUi(val: string) {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function TailorStudioClient({
  application,
  initialResume,
}: TailorStudioProps) {
  const resume = initialResume;
  const [generating, setGenerating] = useState(false);
  const [busyBulletId, setBusyBulletId] = useState<string | null>(null);
  const [updatingDensity, setUpdatingDensity] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  async function handleGenerate(templateId: 'classic-ats-v1' | 'compact-ats-v1' = 'classic-ats-v1') {
    setGenerating(true);
    setError(null);
    try {
      const { tailoredResumeId } = await triggerResumeTailor(application.id, templateId);
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`/api/v1/jobs/${tailoredResumeId}`);
        const json = (await res.json()) as { status: string; error?: string };
        if (json.status === 'completed') {
          window.location.reload();
          return;
        }
        if (json.status === 'failed') {
          throw new Error(json.error || 'Resume generation failed.');
        }
        await new Promise((r) => setTimeout(r, 750));
      }
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to tailor resume';
      setError(msg);
      if (/quota|limit|upgrade/i.test(msg)) {
        setUpgradeReason(msg);
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleResolveBullet(
    sourceBulletId: string,
    action: 'revert' | 'confirm_to_vault',
  ) {
    if (!resume) return;
    setBusyBulletId(sourceBulletId);
    setError(null);
    try {
      await resolveTailoredBulletFlag(resume.id, sourceBulletId, action);
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update bullet audit');
    } finally {
      setBusyBulletId(null);
    }
  }

  async function handleDensityChange(density: 'compact' | 'standard') {
    if (!resume) return;
    setUpdatingDensity(true);
    try {
      await updateTailorDensity(resume.id, density);
      window.location.reload();
    } finally {
      setUpdatingDensity(false);
    }
  }

  const doc = resume?.generatedContent;
  const audit = resume?.auditReport;
  const unverifiedCount = audit?.unverifiedCount ?? 0;

  const auditBriefCode = useMemo(() => {
    if (!audit) return null;
    const total = audit.verifiedCount + audit.unverifiedCount;
    const groundedPct = total > 0 ? Math.round((audit.verifiedCount / total) * 100) : 100;
    const tone = unverifiedCount > 0 ? 'warning' : 'verified';
    const title =
      unverifiedCount > 0
        ? `${unverifiedCount} Unverified Claim(s) Locked PDF Export`
        : '100% Lineage Verified — Ready for Typst Export';
    const summary =
      unverifiedCount > 0
        ? 'Revert flagged numbers/tokens back to your Vault text or explicitly commit them into your Master Vault before exporting.'
        : `All ${audit.verifiedCount} tailored bullets trace deterministically to immutable Master Vault UUIDs with zero hallucinated metrics.`;

    return [
      `root = BriefCard("Deterministic Audit Summary", [m1, m2, c1], "${escOpenUi(application.companyName)} · ${escOpenUi(application.roleTitle)}")`,
      `m1 = MetricBar("Vault Lineage Grounding", ${groundedPct}, "${audit.verifiedCount} verified / ${total} bullets")`,
      `m2 = MetricBar("ATS Keyword Coverage", ${audit.atsKeywordCoverage}, "${audit.matchedKeywords.length} matched JD tokens")`,
      `c1 = InsightCallout("${tone}", "${escOpenUi(title)}", "${escOpenUi(summary)}", ["Typst ATS"])`,
    ].join('\n');
  }, [audit, unverifiedCount, application.companyName, application.roleTitle]);

  const renderBulletRow = (b: TailoredBullet) => {
    const isWarn = b.verificationStatus !== 'verified';
    return (
      <div
        key={`${b.sourceBulletId}-${b.text.slice(0, 12)}`}
        className={`space-y-2 py-3.5 ${
          isWarn
            ? 'border-l-2 border-l-[var(--warning)] bg-[var(--warning-soft)]/70 px-3.5'
            : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex cursor-help items-center gap-1 bg-[var(--bg-rail)] px-2 py-0.5 font-mono-code text-[var(--ink-secondary)]">
                <Link2 className="h-3 w-3 text-[var(--accent)]" />
                sourceBulletId: {b.sourceBulletId.slice(0, 8)}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <div className="space-y-1">
                <div className="font-mono-code text-[11px] text-[#C5CAFF]">
                  UUID: {b.sourceBulletId}
                </div>
                {b.originalText && (
                  <div className="text-[12px]">Vault Source: {b.originalText}</div>
                )}
              </div>
            </TooltipContent>
          </Tooltip>

          {isWarn ? (
            <Badge variant="warning">
              <AlertTriangle className="h-3.5 w-3.5" />
              {b.verificationStatus === 'warning_unverified_metric'
                ? 'Unverified Metric'
                : 'Unverified Skill'}
              : {b.flaggedTokens.join(', ')}
            </Badge>
          ) : (
            <Badge variant="verified">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verified
            </Badge>
          )}
        </div>

        <p className="m-0 text-[13.5px] leading-relaxed text-[var(--ink-primary)]">
          {b.text}
        </p>

        {b.originalText && b.originalText !== b.text && (
          <div className="border-t border-[var(--border-hairline)] pt-2 text-[12px] text-[var(--ink-muted)]">
            <strong>Vault Original:</strong> {b.originalText}
          </div>
        )}

        {isWarn && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyBulletId === b.sourceBulletId}
              onClick={() => handleResolveBullet(b.sourceBulletId, 'revert')}
              className="h-7 px-2.5 text-[12px]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Revert to Vault Text</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busyBulletId === b.sourceBulletId}
              onClick={() => handleResolveBullet(b.sourceBulletId, 'confirm_to_vault')}
              className="h-7 px-2.5 text-[12px]"
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>Confirm & Commit to Master Vault</span>
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/pipeline"
              className="mb-1 inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--accent)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Pipeline</span>
            </Link>
            <h1 className="font-display text-[26px] font-bold tracking-tight text-[var(--ink-primary)]">
              Tailor Studio: {application.companyName} — {application.roleTitle}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {doc && (
              <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={doc.density === 'standard' ? 'default' : 'ghost'}
                  disabled={updatingDensity}
                  onClick={() => handleDensityChange('standard')}
                  className="h-8 text-[12.5px]"
                >
                  Standard 1-Page
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={doc.density === 'compact' ? 'default' : 'ghost'}
                  disabled={updatingDensity}
                  onClick={() => handleDensityChange('compact')}
                  className="h-8 text-[12.5px]"
                >
                  Compact 1-Page
                </Button>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              onClick={() => handleGenerate(doc?.templateId ?? 'classic-ats-v1')}
              disabled={generating}
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              )}
              <span>{resume ? 'Re-Tailor from Vault' : 'Generate Tailored Resume'}</span>
            </Button>

            <Button asChild variant="outline">
              <Link href={`/tex?applicationId=${application.id}`} className="no-underline">
                <FileCode2 className="h-4 w-4 text-[var(--accent)]" />
                <span>Edit TeX + AI (Prism)</span>
              </Link>
            </Button>

            {resume && doc && (
              <Button
                asChild={unverifiedCount === 0}
                disabled={unverifiedCount > 0}
                variant={unverifiedCount > 0 ? 'outline' : 'default'}
              >
                {unverifiedCount > 0 ? (
                  <span>
                    <Download className="h-4 w-4" />
                    <span>Resolve Flags for PDF</span>
                  </span>
                ) : (
                  <a href={`/api/v1/resumes/${resume.id}/pdf`} className="no-underline">
                    <Download className="h-4 w-4" />
                    <span>Download Typst PDF</span>
                  </a>
                )}
              </Button>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-[var(--radius-md)] border border-[var(--destructive-border)] bg-[var(--destructive-soft)] p-3 text-[13.5px] text-[var(--destructive)]">
            {error}
          </div>
        )}

        {!resume || !doc ? (
          <Card>
            <CardContent className="space-y-3 p-10 text-center">
              <ShieldCheck className="mx-auto h-7 w-7 text-[var(--accent)]" />
              <h2 className="text-[18px] font-bold text-[var(--ink-primary)]">
                Generate your grounded, citation-verified resume
              </h2>
              <p className="mx-auto max-w-[56ch] text-[14px] text-[var(--ink-secondary)]">
                PlacementOS retrieves your top pgvector-matching Master Vault bullets, constructs a structured ATS AST, verifies every numeric claim deterministically, and compiles via Typst.
              </p>
              <Button
                type="button"
                size="lg"
                onClick={() => handleGenerate('classic-ats-v1')}
                disabled={generating}
              >
                {generating && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Start Grounded Tailoring</span>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-5">
            {auditBriefCode && <PlacementBriefRenderer code={auditBriefCode} />}

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              {/* Left Pane: Lineage Inspector & Deterministic Audit */}
              <Card className="lg:col-span-6">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                  <CardTitle className="text-[16px]">Source Lineage & Metric Audit</CardTitle>
                  {unverifiedCount > 0 ? (
                    <Badge variant="warning">
                      {unverifiedCount} Flagged — Resolve to Unlock PDF
                    </Badge>
                  ) : (
                    <Badge variant="verified">
                      100% Vault Grounded ({audit?.verifiedCount ?? 0} bullets)
                    </Badge>
                  )}
                </CardHeader>

                <CardContent className="space-y-5 pt-4">
                  {doc.experience.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-[12px] font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                        Experience Bullets
                      </h3>
                      {doc.experience.map((exp, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                            {exp.title} — {exp.organization}
                          </div>
                          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
                            {exp.bullets.map(renderBulletRow)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {doc.projects.length > 0 && (
                    <div className="space-y-4 border-t border-[var(--border-hairline)] pt-4">
                      <h3 className="text-[12px] font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                        Project Bullets
                      </h3>
                      {doc.projects.map((proj, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                            {proj.title}
                          </div>
                          <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
                            {proj.bullets.map(renderBulletRow)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Right Pane: Typst ATS Sheet Preview + Keyword Coverage */}
              <div className="space-y-4 lg:col-span-6">
                {audit && (
                  <Card>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                          ATS Keyword Coverage
                        </span>
                        <span className="font-mono-code text-[15px] font-bold tabular-nums text-[var(--accent)]">
                          {audit.atsKeywordCoverage}%
                        </span>
                      </div>
                      <Progress value={audit.atsKeywordCoverage} />
                      <div className="flex flex-wrap gap-1.5">
                        {audit.matchedKeywords.map((kw) => (
                          <Badge key={kw} variant="verified">
                            ✓ {kw}
                          </Badge>
                        ))}
                        {audit.missingKeywords.map((kw) => (
                          <Badge key={kw} variant="warning">
                            Gap: {kw}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Specimen Preview / Compiled Typst PDF Viewer Tabs */}
                <Tabs defaultValue="specimen" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <TabsList>
                      <TabsTrigger value="specimen" className="gap-1.5 text-[12.5px]">
                        <FileText className="h-3.5 w-3.5" />
                        <span>ATS Specimen</span>
                      </TabsTrigger>
                      <TabsTrigger value="pdf" className="gap-1.5 text-[12.5px]">
                        <Download className="h-3.5 w-3.5" />
                        <span>Compiled Typst PDF</span>
                      </TabsTrigger>
                    </TabsList>
                    <Badge variant="outline" className="font-mono-code text-[12px]">
                      {doc.templateId}
                    </Badge>
                  </div>

                  <TabsContent value="specimen" className="mt-0">
                    {/* Live Paper Resume Specimen Preview (Strict Monochrome ATS Print Spec) */}
                    <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-white p-7 text-[#0B102B]">
                      <div className="border-b border-[#DCE0EF] pb-3 text-center">
                        <div className="text-[20px] font-bold">{doc.header.fullName}</div>
                        {doc.header.headline && (
                          <div className="text-[12.5px] text-[#3B4266]">{doc.header.headline}</div>
                        )}
                        <div className="mt-1 text-[12px] text-[#4F5880]">
                          {[doc.header.location, doc.header.email, doc.header.phone]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>

                      {doc.summary && (
                        <div>
                          <div className="mb-1 border-b border-[#DCE0EF] pb-0.5 text-[12px] font-bold uppercase tracking-wider text-[#0B102B]">
                            Summary
                          </div>
                          <p className="m-0 text-[12.5px] leading-snug">{doc.summary}</p>
                        </div>
                      )}

                      {doc.skills.length > 0 && (
                        <div>
                          <div className="mb-1 border-b border-[#DCE0EF] pb-0.5 text-[12px] font-bold uppercase tracking-wider text-[#0B102B]">
                            Technical Skills
                          </div>
                          <p className="m-0 text-[12px] leading-snug">{doc.skills.join(' · ')}</p>
                        </div>
                      )}

                      {doc.experience.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="border-b border-[#DCE0EF] pb-0.5 text-[12px] font-bold uppercase tracking-wider text-[#0B102B]">
                            Experience
                          </div>
                          {doc.experience.map((exp, i) => (
                            <div key={i}>
                              <div className="flex justify-between text-[12.5px] font-semibold">
                                <span>
                                  {exp.title} — {exp.organization}
                                </span>
                                <span className="font-normal text-[#4F5880]">{exp.dateRange}</span>
                              </div>
                              <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] leading-snug">
                                {exp.bullets.map((b, bi) => (
                                  <li key={bi}>{b.text}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}

                      {doc.projects.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="border-b border-[#DCE0EF] pb-0.5 text-[12px] font-bold uppercase tracking-wider text-[#0B102B]">
                            Projects
                          </div>
                          {doc.projects.map((p, i) => (
                            <div key={i}>
                              <div className="flex justify-between text-[12.5px] font-semibold">
                                <span>
                                  {p.title}{' '}
                                  {p.techStack.length > 0 && (
                                    <span className="font-normal text-[#4F5880]">
                                      ({p.techStack.join(', ')})
                                    </span>
                                  )}
                                </span>
                                <span className="text-[12px] font-normal text-[#4F5880]">
                                  {p.verificationTier}
                                </span>
                              </div>
                              <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] leading-snug">
                                {p.bullets.map((b, bi) => (
                                  <li key={bi}>{b.text}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}

                      {doc.education.length > 0 && (
                        <div>
                          <div className="mb-1 border-b border-[#DCE0EF] pb-0.5 text-[12px] font-bold uppercase tracking-wider text-[#0B102B]">
                            Education
                          </div>
                          {doc.education.map((ed, i) => (
                            <div key={i} className="flex justify-between text-[12px]">
                              <span>
                                <strong>{ed.institution}</strong> — {ed.degree}
                              </span>
                              <span className="text-[#4F5880]">{ed.dateRange}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </TabsContent>

                  <TabsContent value="pdf" className="mt-0">
                    {unverifiedCount > 0 ? (
                      <Card className="border-[var(--warning-border)] bg-[var(--warning-soft)]">
                        <CardContent className="space-y-2 p-8 text-center">
                          <Lock className="mx-auto h-6 w-6 text-[var(--warning)]" />
                          <div className="text-[15px] font-bold text-[var(--ink-primary)]">
                            Compiled PDF Viewer Locked
                          </div>
                          <p className="m-0 text-[13.5px] text-[var(--ink-secondary)]">
                            Resolve or revert {unverifiedCount} flagged bullet claim(s) on the left to unlock live Typst PDF viewing and export.
                          </p>
                        </CardContent>
                      </Card>
                    ) : (
                      <iframe
                        src={`/api/v1/resumes/${resume.id}/pdf?inline=1`}
                        title="Compiled Typst Resume PDF"
                        className="h-[740px] w-full rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-white"
                      />
                    )}
                  </TabsContent>
                </Tabs>
              </div>
            </div>
          </div>
        )}
      </div>
      <UpgradeModal
        open={Boolean(upgradeReason)}
        onOpenChange={(open) => {
          if (!open) setUpgradeReason(null);
        }}
        reason={upgradeReason}
      />
    </TooltipProvider>
  );
}
