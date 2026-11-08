'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import {
  clipManualJd,
  updateApplicationNotesAndDeadline,
  updateApplicationStage,
} from '@/actions/pipeline';
import {
  createContactAndLogOutreach,
  generateColdOutreachDraft,
  getMockQuestionsForApplication,
  logFollowUpOutreach,
  submitMockInterview,
} from '@/actions/learn-crm';
import { UpgradeModal } from '@/components/UpgradeModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import type {
  ApplicationStage,
  HiringVelocity,
  MockInterviewFeedback,
} from '@placementos/shared';

export interface PipelineApplication {
  id: string;
  companyName: string;
  roleTitle: string;
  sourceUrl: string | null;
  jdRawText: string;
  jdParsedSkills: string[];
  matchScore: number | null;
  matchedSkills: string[];
  missingSkills: string[];
  status: ApplicationStage;
  isGhostFlagged: boolean;
  nextDeadline: string | null;
  notes: string | null;
  hiringVelocity: HiringVelocity | null;
  tailoredResumes: Array<{
    id: string;
    jobStatus: string;
    atsKeywordScore: number | null;
    unverifiedCount: number;
    createdAt: string;
  }>;
  contacts: Array<{
    id: string;
    fullName: string;
    roleTitle: string | null;
    relationshipType: string;
    lastContactedAt: string | null;
    nextFollowUpAt: string | null;
    logs: Array<{
      id: string;
      channel: string;
      messageSummary: string;
      sentAt: string;
    }>;
  }>;
  mockInterviews: Array<{
    id: string;
    overallScore: number | null;
    feedback: MockInterviewFeedback | null;
    createdAt: string;
  }>;
}

const STAGES: Array<{ id: ApplicationStage; label: string }> = [
  { id: 'saved', label: 'Saved' },
  { id: 'applied', label: 'Applied' },
  { id: 'oa', label: 'OA' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
  { id: 'rejected', label: 'Rejected' },
];

export function PipelineClient({
  initialApps,
}: {
  initialApps: PipelineApplication[];
}) {
  const [apps, setApps] = useState(initialApps);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'details' | 'resumes' | 'crm' | 'mock'>(
    'details',
  );
  const [showPasteJd, setShowPasteJd] = useState(false);

  // Paste JD form
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [jdText, setJdText] = useState('');
  const [clipping, setClipping] = useState(false);

  // Drawer notes & deadline
  const [notesDraft, setNotesDraft] = useState('');
  const [deadlineDraft, setDeadlineDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // CRM
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState('');
  const [contactRel, setContactRel] = useState<
    'alumni' | 'recruiter' | 'engineer' | 'referral' | 'cold'
  >('alumni');
  const [outreachMsg, setOutreachMsg] = useState('');
  const [draftingDm, setDraftingDm] = useState(false);

  // Mock Interview
  const [mockQuestions, setMockQuestions] = useState<
    Array<{ question: string; focusSkill: string }>
  >([]);
  const [mockAnswers, setMockAnswers] = useState<Record<number, string>>({});
  const [loadingMock, setLoadingMock] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

  const selectedApp = apps.find((a) => a.id === selectedAppId) ?? null;

  function openDrawer(app: PipelineApplication) {
    setSelectedAppId(app.id);
    setDrawerTab('details');
    setNotesDraft(app.notes ?? '');
    setDeadlineDraft(app.nextDeadline ? app.nextDeadline.slice(0, 10) : '');
    setMockQuestions([]);
    setMockAnswers({});
  }

  async function handleStageMove(appId: string, nextStage: ApplicationStage) {
    const prev = apps;
    setApps((curr) =>
      curr.map((a) => (a.id === appId ? { ...a, status: nextStage } : a)),
    );
    try {
      await updateApplicationStage(appId, nextStage);
    } catch (err) {
      setApps(prev);
      setError(err instanceof Error ? err.message : 'Failed to update stage');
    }
  }

  async function handleManualClip(e: React.FormEvent) {
    e.preventDefault();
    setClipping(true);
    setError(null);
    try {
      await clipManualJd({ company, role, url: sourceUrl, jdText });
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to clip JD';
      setError(msg);
      if (/quota|limit|upgrade/i.test(msg)) {
        setUpgradeReason(msg);
      }
      setClipping(false);
    }
  }

  async function handleSaveNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedApp) return;
    setSavingNotes(true);
    try {
      await updateApplicationNotesAndDeadline(
        selectedApp.id,
        notesDraft,
        deadlineDraft ? new Date(`${deadlineDraft}T18:00:00Z`).toISOString() : null,
      );
      setApps((curr) =>
        curr.map((a) =>
          a.id === selectedApp.id
            ? {
                ...a,
                notes: notesDraft,
                nextDeadline: deadlineDraft
                  ? new Date(`${deadlineDraft}T18:00:00Z`).toISOString()
                  : null,
              }
            : a,
        ),
      );
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleDraftColdDm() {
    if (!selectedApp) return;
    setDraftingDm(true);
    try {
      const res = await generateColdOutreachDraft(selectedApp.id);
      setOutreachMsg(res.draft);
    } finally {
      setDraftingDm(false);
    }
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedApp) return;
    await createContactAndLogOutreach({
      applicationId: selectedApp.id,
      companyName: selectedApp.companyName,
      fullName: contactName,
      roleTitle: contactRole,
      relationshipType: contactRel,
      initialMessage: outreachMsg,
      channel: 'linkedin',
    });
    window.location.reload();
  }

  async function handleFollowUp(contactId: string) {
    await logFollowUpOutreach(
      contactId,
      'linkedin',
      'Polite 5-day follow-up sharing updated benchmark repo.',
    );
    window.location.reload();
  }

  async function handleStartMock() {
    if (!selectedApp) return;
    setLoadingMock(true);
    try {
      const qs = await getMockQuestionsForApplication(selectedApp.id);
      setMockQuestions(qs);
    } finally {
      setLoadingMock(false);
    }
  }

  async function handleSubmitMock(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedApp || mockQuestions.length === 0) return;
    setLoadingMock(true);
    try {
      await submitMockInterview({
        applicationId: selectedApp.id,
        answers: mockQuestions.map((q, idx) => ({
          question: q.question,
          answer: mockAnswers[idx] ?? 'Explained architecture and latency trade-offs.',
        })),
      });
      window.location.reload();
    } finally {
      setLoadingMock(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
            Pipeline & Outreach CRM
          </h1>
          <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">
            Track clipped JDs, monitor Hiring Velocity badges, tailor grounded resumes, and manage 5-day referral follow-ups.
          </p>
        </div>

        <Button type="button" onClick={() => setShowPasteJd((v) => !v)}>
          <Plus className="h-4 w-4" />
          <span>Paste / Clip JD</span>
        </Button>
      </div>

      {error && (
        <div className="rounded-[var(--radius-md)] border border-[var(--destructive-border)] bg-[var(--destructive-soft)] p-3 text-[13.5px] text-[var(--destructive)]">
          {error}
        </div>
      )}

      {showPasteJd && (
        <Card className="border-[var(--accent-border)]">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-[16px]">Manual JD Clipper (Canonical Cache)</CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowPasteJd(false)}
            >
              Close
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleManualClip} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  required
                  placeholder="Company (e.g. Stripe)"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
                <Input
                  required
                  placeholder="Role (e.g. Backend SWE Intern)"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
                <Input
                  type="url"
                  placeholder="Optional job URL"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                />
              </div>
              <Textarea
                required
                rows={4}
                minLength={30}
                placeholder="Paste full job description text..."
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
              />
              <Button type="submit" disabled={clipping}>
                {clipping && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Compute Match & Save to Pipeline</span>
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* 6-Column Kanban Board */}
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-6">
        {STAGES.map((stage) => {
          const cards = apps.filter((a) => a.status === stage.id);
          return (
            <div
              key={stage.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const draggedId = e.dataTransfer.getData('text/plain');
                if (draggedId) void handleStageMove(draggedId, stage.id);
              }}
              className="min-h-[260px] space-y-2.5 border-t-2 border-t-[var(--border-strong)] bg-[var(--bg-rail)]/55 px-2.5 py-3"
            >
              <div className="flex items-center justify-between px-1 py-0.5">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
                  {stage.label}
                </span>
                <span className="font-mono-code text-[12px] font-semibold tabular-nums text-[var(--ink-muted)]">
                  {cards.length}
                </span>
              </div>

              {cards.length === 0 ? (
                <p className="py-10 text-center text-[12px] text-[var(--ink-muted)]">
                  No cards in stage
                </p>
              ) : (
                cards.map((card) => (
                  <div
                    key={card.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', card.id)}
                    className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 transition-colors hover:border-[var(--accent-border)]"
                  >
                    <button
                      type="button"
                      onClick={() => openDrawer(card)}
                      className="w-full cursor-pointer text-left"
                    >
                      <div className="text-[14px] font-semibold leading-snug text-[var(--ink-primary)]">
                        {card.companyName}
                      </div>
                      <div className="mt-0.5 text-[12.5px] leading-snug text-[var(--ink-secondary)]">
                        {card.roleTitle}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {card.matchScore !== null && (
                        <Badge variant="cobalt" className="font-mono-code tabular-nums">
                          {card.matchScore}% match
                        </Badge>
                      )}
                      {card.isGhostFlagged && (
                        <Badge variant="warning">
                          <AlertTriangle className="h-3 w-3" />
                          Stale
                        </Badge>
                      )}
                      {card.nextDeadline && (
                        <Badge variant="secondary" className="font-mono-code tabular-nums">
                          <Clock className="h-3 w-3 text-[var(--accent)]" />
                          {new Date(card.nextDeadline).toLocaleDateString()}
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2">
                      <select
                        aria-label={`Move ${card.companyName} stage`}
                        value={card.status}
                        onChange={(e) =>
                          void handleStageMove(card.id, e.target.value as ApplicationStage)
                        }
                        className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[12px] text-[var(--ink-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none"
                      >
                        {STAGES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <Link
                        href={`/applications/${card.id}/tailor`}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent)] no-underline hover:underline"
                      >
                        <span>Tailor</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>

      {/* Application Detail Sheet Drawer */}
      <Sheet
        open={Boolean(selectedApp)}
        onOpenChange={(open) => {
          if (!open) setSelectedAppId(null);
        }}
      >
        <SheetContent side="right" className="p-0">
          {selectedApp && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {selectedApp.companyName} — {selectedApp.roleTitle}
                </SheetTitle>
                <SheetDescription asChild>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                    <Badge variant="cobalt" className="font-mono-code tabular-nums">
                      {selectedApp.matchScore ?? 0}% Vault Match
                    </Badge>
                    {selectedApp.hiringVelocity && (
                      <Badge variant="verified">
                        {selectedApp.hiringVelocity.status} · {selectedApp.hiringVelocity.daysSeen}d seen
                        {selectedApp.hiringVelocity.reportedCallbackRate !== null
                          ? ` · ${selectedApp.hiringVelocity.reportedCallbackRate}% callback`
                          : ''}
                      </Badge>
                    )}
                  </div>
                </SheetDescription>
              </SheetHeader>

              <Tabs
                value={drawerTab}
                onValueChange={(v) => setDrawerTab(v as typeof drawerTab)}
                className="flex flex-1 flex-col"
              >
                <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] px-4 py-2">
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="details" className="text-[12px]">
                      JD & Notes
                    </TabsTrigger>
                    <TabsTrigger value="resumes" className="text-[12px]">
                      Resumes ({selectedApp.tailoredResumes.length})
                    </TabsTrigger>
                    <TabsTrigger value="crm" className="text-[12px]">
                      CRM ({selectedApp.contacts.length})
                    </TabsTrigger>
                    <TabsTrigger value="mock" className="text-[12px]">
                      Mock ({selectedApp.mockInterviews.length})
                    </TabsTrigger>
                  </TabsList>
                </div>

                <div className="flex-1 p-5">
                  <TabsContent value="details" className="mt-0 space-y-5">
                    <div className="flex flex-wrap gap-2">
                      <Button asChild>
                        <Link href={`/applications/${selectedApp.id}/tailor`} className="no-underline">
                          <FileText className="h-4 w-4" />
                          <span>Open Grounded Tailor Studio</span>
                        </Link>
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <div className="mb-1.5 text-[12px] font-semibold text-[var(--verified)]">
                          Matched Skills ({selectedApp.matchedSkills.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedApp.matchedSkills.map((s) => (
                            <Badge key={s} variant="verified">
                              {s}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="mb-1.5 text-[12px] font-semibold text-[var(--warning)]">
                          Missing Gaps ({selectedApp.missingSkills.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedApp.missingSkills.map((s) => (
                            <Badge key={s} variant="warning">
                              {s}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>

                    <form
                      onSubmit={handleSaveNotes}
                      className="space-y-3 border-t border-[var(--border-hairline)] pt-4"
                    >
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold text-[var(--ink-primary)]">
                          Next OA / Interview Deadline
                        </label>
                        <Input
                          type="date"
                          value={deadlineDraft}
                          onChange={(e) => setDeadlineDraft(e.target.value)}
                          className="max-w-[220px]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold text-[var(--ink-primary)]">
                          Application Notes
                        </label>
                        <Textarea
                          rows={3}
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                        />
                      </div>
                      <Button type="submit" disabled={savingNotes}>
                        {savingNotes ? 'Saving...' : 'Save Notes & Deadline'}
                      </Button>
                    </form>

                    <div className="border-t border-[var(--border-hairline)] pt-4">
                      <div className="mb-1.5 text-[12.5px] font-semibold text-[var(--ink-primary)]">
                        Clipped JD Text
                      </div>
                      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                        {selectedApp.jdRawText}
                      </p>
                    </div>
                  </TabsContent>

                  <TabsContent value="resumes" className="mt-0 space-y-3">
                    <Button asChild>
                      <Link href={`/applications/${selectedApp.id}/tailor`} className="no-underline">
                        <Sparkles className="h-4 w-4" />
                        <span>Tailor Grounded Resume</span>
                      </Link>
                    </Button>
                    {selectedApp.tailoredResumes.length === 0 ? (
                      <p className="text-[13.5px] text-[var(--ink-muted)]">
                        No tailored resume compiled for this application yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--border-hairline)] rounded-[var(--radius-md)] border border-[var(--border-hairline)]">
                        {selectedApp.tailoredResumes.map((tr) => (
                          <div key={tr.id} className="flex items-center justify-between p-3.5">
                            <div>
                              <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                                Status: {tr.jobStatus} · ATS {tr.atsKeywordScore ?? 0}%
                              </div>
                              <div className="text-[12px] text-[var(--ink-muted)]">
                                {tr.unverifiedCount > 0
                                  ? `${tr.unverifiedCount} unverified flag(s)`
                                  : 'Audit Verified'}
                              </div>
                            </div>
                            <Link
                              href={`/applications/${selectedApp.id}/tailor`}
                              className="text-[13px] font-semibold text-[var(--accent)] hover:underline"
                            >
                              Inspect Studio →
                            </Link>
                          </div>
                        ))}
                      </div>
                    )}
                  </TabsContent>

                  <TabsContent value="crm" className="mt-0 space-y-4">
                    <form
                      onSubmit={handleAddContact}
                      className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[13.5px] font-bold text-[var(--ink-primary)]">
                          <UserPlus className="h-4 w-4 text-[var(--accent)]" />
                          Log Referral / Recruiter Outreach
                        </span>
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          onClick={handleDraftColdDm}
                          disabled={draftingDm}
                          className="h-auto p-0 text-[12px]"
                        >
                          {draftingDm ? 'Drafting...' : 'Draft Vault-Grounded Cold DM'}
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Input
                          required
                          placeholder="Contact name"
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          className="h-9 text-[13px]"
                        />
                        <Input
                          placeholder="Role title"
                          value={contactRole}
                          onChange={(e) => setContactRole(e.target.value)}
                          className="h-9 text-[13px]"
                        />
                        <select
                          value={contactRel}
                          onChange={(e) => setContactRel(e.target.value as typeof contactRel)}
                          className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--ink-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none"
                        >
                          <option value="alumni">Alumni</option>
                          <option value="engineer">Engineer</option>
                          <option value="recruiter">Recruiter</option>
                          <option value="referral">Referral</option>
                          <option value="cold">Cold</option>
                        </select>
                      </div>
                      <Textarea
                        required
                        rows={3}
                        placeholder="Outreach message summary (sets 5-day follow-up reminder automatically)"
                        value={outreachMsg}
                        onChange={(e) => setOutreachMsg(e.target.value)}
                      />
                      <Button type="submit" size="sm">
                        <Send className="h-3.5 w-3.5" />
                        <span>Save Contact & Log Outreach</span>
                      </Button>
                    </form>

                    <div className="space-y-3">
                      {selectedApp.contacts.map((c) => (
                        <div
                          key={c.id}
                          className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-hairline)] p-3.5"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
                                {c.fullName}{' '}
                                <span className="text-[12px] font-normal text-[var(--ink-muted)]">
                                  ({c.relationshipType})
                                </span>
                              </div>
                              {c.roleTitle && (
                                <div className="text-[12.5px] text-[var(--ink-secondary)]">
                                  {c.roleTitle}
                                </div>
                              )}
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleFollowUp(c.id)}
                              className="h-7 px-2.5 text-[12px]"
                            >
                              Log Follow-up
                            </Button>
                          </div>
                          {c.logs.map((l) => (
                            <div
                              key={l.id}
                              className="rounded bg-[var(--bg-canvas)] p-2 text-[12.5px] text-[var(--ink-secondary)]"
                            >
                              [{l.channel}] {l.messageSummary}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </TabsContent>

                  <TabsContent value="mock" className="mt-0 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="m-0 text-[13px] text-[var(--ink-secondary)]">
                        Questions anchor directly to your Master Vault bullets and {selectedApp.companyName}&apos;s JD gaps.
                      </p>
                      <Button
                        type="button"
                        onClick={handleStartMock}
                        disabled={loadingMock}
                        size="sm"
                      >
                        <MessageSquare className="h-4 w-4" />
                        <span>{loadingMock ? 'Preparing...' : 'Generate Mock Session'}</span>
                      </Button>
                    </div>

                    {mockQuestions.length > 0 && (
                      <form onSubmit={handleSubmitMock} className="space-y-4">
                        {mockQuestions.map((q, idx) => (
                          <div key={idx} className="space-y-1.5">
                            <label className="block text-[13.5px] font-semibold text-[var(--ink-primary)]">
                              Q{idx + 1} ({q.focusSkill}): {q.question}
                            </label>
                            <Textarea
                              required
                              rows={3}
                              value={mockAnswers[idx] ?? ''}
                              onChange={(e) =>
                                setMockAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                              }
                              placeholder="Explain architecture, concrete trade-offs, and metrics..."
                            />
                          </div>
                        ))}
                        <Button type="submit" disabled={loadingMock}>
                          Score Rubric & Sync Drills
                        </Button>
                      </form>
                    )}

                    {selectedApp.mockInterviews.map((m) => (
                      <div
                        key={m.id}
                        className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <strong className="text-[14px] text-[var(--ink-primary)]">
                            Mock Rubric Evaluation
                          </strong>
                          <Badge variant="cobalt" className="font-mono-code tabular-nums">
                            {m.overallScore ?? 0}/100
                          </Badge>
                        </div>
                        {m.feedback && (
                          <div className="space-y-1 text-[12.5px] text-[var(--ink-secondary)]">
                            <div>
                              Depth: {m.feedback.rubric.technicalDepth}% · STAR Clarity:{' '}
                              {m.feedback.rubric.starClarity}% · Vault Alignment:{' '}
                              {m.feedback.rubric.vaultAlignment}%
                            </div>
                            <div>
                              <strong>Gaps:</strong> {m.feedback.gapAreas.join(' ')}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </TabsContent>
                </div>
              </Tabs>
            </>
          )}
        </SheetContent>
      </Sheet>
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
