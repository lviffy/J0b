'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  FileUp,
  Loader2,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { commitParsedResumeDraft } from '@/actions/vault';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { ParsedResumeDraft } from '@placementos/db';

export interface AutoFillUserProfile {
  fullName: string;
  headline: string | null;
  phone: string | null;
  location: string | null;
  graduationYear: number | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
}

interface ResumeAutoFillPanelProps {
  mode: 'onboarding' | 'skills';
  targetRoles: string[];
  currentProfile: AutoFillUserProfile;
  onTargetRolesSuggested?: (roles: string[]) => void;
  onCommitted?: (summary: {
    count: number;
    updatedFields: string[];
    extractedSkills: string[];
  }) => void;
}

export function ResumeAutoFillPanel({
  mode,
  targetRoles,
  currentProfile,
  onTargetRolesSuggested,
  onCommitted,
}: ResumeAutoFillPanelProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');

  const [parsedDraft, setParsedDraft] = useState<ParsedResumeDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  // Editable auto-filled profile fields synced from parsed resume
  const [fullName, setFullName] = useState(currentProfile.fullName);
  const [headline, setHeadline] = useState(currentProfile.headline ?? '');
  const [phone, setPhone] = useState(currentProfile.phone ?? '');
  const [location, setLocation] = useState(currentProfile.location ?? '');
  const [graduationYear, setGraduationYear] = useState(
    currentProfile.graduationYear ? String(currentProfile.graduationYear) : '',
  );
  const [githubUrl, setGithubUrl] = useState(currentProfile.githubUrl ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(currentProfile.linkedinUrl ?? '');
  const [portfolioUrl, setPortfolioUrl] = useState(currentProfile.portfolioUrl ?? '');

  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  function applyDraftToForm(draft: ParsedResumeDraft) {
    setParsedDraft(draft);
    if (draft.fullName) setFullName(draft.fullName);
    if (draft.headline) setHeadline(draft.headline);
    if (draft.phone) setPhone(draft.phone);
    if (draft.location) setLocation(draft.location);
    if (draft.graduationYear) setGraduationYear(String(draft.graduationYear));
    if (draft.githubUrl) setGithubUrl(draft.githubUrl);
    if (draft.linkedinUrl) setLinkedinUrl(draft.linkedinUrl);
    if (draft.portfolioUrl) setPortfolioUrl(draft.portfolioUrl);
    if (draft.suggestedTargetRoles && draft.suggestedTargetRoles.length > 0) {
      onTargetRolesSuggested?.(draft.suggestedTargetRoles);
    }
  }

  async function pollUploadJob(uploadId: string) {
    setUploadStatus('Extracting profile details, links, skills & quantified bullets...');
    for (let attempt = 0; attempt < 24; attempt++) {
      const jobRes = await fetch(`/api/v1/jobs/${uploadId}`);
      const jobJson = (await jobRes.json()) as {
        status: string;
        parsedDraft?: ParsedResumeDraft;
        error?: string;
      };
      if (jobJson.status === 'completed' && jobJson.parsedDraft) {
        applyDraftToForm(jobJson.parsedDraft);
        const skillCount = jobJson.parsedDraft.skills?.length ?? 0;
        setUploadStatus(
          `Extracted profile fields, ${skillCount} technical skills, and ${jobJson.parsedDraft.items.length} Vault entries. Review below and confirm to auto-fill.`,
        );
        return;
      }
      if (jobJson.status === 'failed') {
        throw new Error(jobJson.error || 'Resume parsing failed.');
      }
      await new Promise((r) => setTimeout(r, 750));
    }
    throw new Error('Resume parsing timed out. Please try again.');
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    setUploadStatus(`Uploading ${file.name}...`);

    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/v1/onboarding/upload', {
        method: 'POST',
        body: form,
      });
      const json = (await res.json()) as { uploadId?: string; error?: string };
      if (!res.ok || !json.uploadId) {
        throw new Error(json.error || 'Upload failed');
      }
      await pollUploadJob(json.uploadId);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse resume.',
      });
      setUploadStatus(null);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handlePasteParse() {
    if (pastedText.trim().length < 20) {
      setMessage({ type: 'err', text: 'Paste at least 20 characters of resume text or LaTeX.' });
      return;
    }
    setUploading(true);
    setMessage(null);
    setUploadStatus('Parsing pasted resume...');
    try {
      const res = await fetch('/api/v1/onboarding/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: pastedText }),
      });
      const json = (await res.json()) as { uploadId?: string; error?: string };
      if (!res.ok || !json.uploadId) {
        throw new Error(json.error || 'Unable to process pasted resume.');
      }
      await pollUploadJob(json.uploadId);
      setShowPasteBox(false);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse pasted text.',
      });
      setUploadStatus(null);
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmCommit() {
    if (!parsedDraft || parsedDraft.items.length === 0) return;
    setSavingDraft(true);
    setMessage(null);
    try {
      const parsedGrad = graduationYear.trim() ? Number(graduationYear.trim()) : undefined;
      const result = await commitParsedResumeDraft({
        targetRoles: targetRoles.length > 0 ? targetRoles.slice(0, 3) : undefined,
        fullName: fullName.trim() || undefined,
        headline: headline.trim() || undefined,
        location: location.trim() || undefined,
        phone: phone.trim() || undefined,
        graduationYear:
          parsedGrad && Number.isInteger(parsedGrad) && parsedGrad >= 1990 && parsedGrad <= 2040
            ? parsedGrad
            : undefined,
        githubUrl: githubUrl.trim() || undefined,
        linkedinUrl: linkedinUrl.trim() || undefined,
        portfolioUrl: portfolioUrl.trim() || undefined,
        skills: parsedDraft.skills,
        items: parsedDraft.items.map((item) => ({
          itemType: item.itemType,
          title: item.title,
          organization: item.organization ?? '',
          location: item.location ?? '',
          startDate: item.startDate ?? '',
          endDate: item.endDate ?? '',
          isCurrent: Boolean(item.isCurrent),
          proofUrl: item.proofUrl ?? '',
          verificationTier: 'self_reported',
          bullets: item.bullets.map((rawText, idx) => ({
            rawText,
            skills: item.skills ?? [],
            sortOrder: idx,
          })),
        })),
      });

      const summaryNote =
        result.skippedForQuota > 0
          ? `Auto-filled profile (${result.updatedFields.join(', ')}) and synced ${result.count} Vault items (${result.skippedForQuota} skipped due to Free-tier bullet cap).`
          : `Auto-filled profile (${result.updatedFields.join(', ')}) and indexed ${result.count} Vault items.`;
      setMessage({ type: 'ok', text: summaryNote });
      onCommitted?.(result);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to apply auto-fill.',
      });
    } finally {
      setSavingDraft(false);
    }
  }

  return (
    <div className="space-y-5">
      {message && (
        <div
          className={`rounded-[var(--radius-md)] border p-3 text-[13.5px] ${
            message.type === 'ok'
              ? 'border-[var(--verified-border)] bg-[var(--verified-soft)] text-[var(--verified)]'
              : 'border-[var(--destructive-border)] bg-[var(--destructive-soft)] text-[var(--destructive)]'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 py-6 text-center">
        <FileUp className="mx-auto mb-2 h-6 w-6 text-[var(--accent)]" />
        <div className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
          Upload PDF, DOCX, Overleaf LaTeX (.tex), or TXT resume (max 5 MB)
        </div>
        <p className="mx-auto mt-1 mb-4 max-w-[58ch] text-[13px] text-[var(--ink-muted)]">
          Automatically extracts your name, contact details, links, graduation year, verified skills, and Master Vault items.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-4 py-2 text-[13.5px] font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]">
            {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{uploading ? 'Parsing Resume...' : 'Select Resume File'}</span>
            <input
              type="file"
              accept=".pdf,.docx,.tex,.txt,.md"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowPasteBox((v) => !v)}
            disabled={uploading}
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>{showPasteBox ? 'Hide Paste Box' : 'Paste .tex / Resume Text'}</span>
          </Button>
        </div>

        {uploadStatus && (
          <div className="mt-3 text-[13px] font-medium text-[var(--accent)]">{uploadStatus}</div>
        )}
      </div>

      {showPasteBox && (
        <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <label className="block text-[13px] font-medium text-[var(--ink-primary)]">
            Paste plain resume text or raw Overleaf <code className="font-mono-code">.tex</code> source
          </label>
          <Textarea
            rows={7}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste your resume text or \documentclass{article} LaTeX source here..."
            className="font-mono-code text-[12.5px]"
          />
          <div className="flex justify-end">
            <Button type="button" onClick={handlePasteParse} disabled={uploading}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>Parse &amp; Preview Auto-Fill</span>
            </Button>
          </div>
        </div>
      )}

      {parsedDraft && (
        <div className="space-y-5 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5">
          {/* Section A: Auto-Filled User Profile Fields */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[var(--accent)]" />
                <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                  Auto-Filled Profile Details
                </h3>
              </div>
              <Badge variant="cobalt">Synced across Settings, TeX &amp; Autofill</Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Full Name
                </label>
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Headline / Track
                </label>
                <Input value={headline} onChange={(e) => setHeadline(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Phone
                </label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Location
                </label>
                <Input value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Graduation Year
                </label>
                <Input
                  type="number"
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  placeholder="2028"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  GitHub URL
                </label>
                <Input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  LinkedIn URL
                </label>
                <Input value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[var(--ink-secondary)]">
                  Portfolio Website
                </label>
                <Input value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} />
              </div>
            </div>
          </div>

          {/* Section B: Extracted Skills */}
          {parsedDraft.skills && parsedDraft.skills.length > 0 && (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                  Extracted Technical Skills ({parsedDraft.skills.length})
                </span>
                <span className="text-[12px] text-[var(--ink-muted)]">
                  Will update Readiness Score &amp; Skill Gap Matrix
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {parsedDraft.skills.map((skill) => (
                  <Badge key={skill} variant="secondary" className="text-[12px]">
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Section C: Extracted Experience, Projects & Education */}
          <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                Review Extracted Vault Items ({parsedDraft.items.length})
              </h3>
              <Button
                type="button"
                onClick={handleConfirmCommit}
                disabled={savingDraft || parsedDraft.items.length === 0}
                className="bg-[var(--verified)] text-white hover:bg-[var(--verified)]/90"
              >
                {savingDraft ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>
                  {mode === 'skills'
                    ? 'Apply Auto-Fill & Update Skills Matrix'
                    : 'Confirm Auto-Fill & Save to Vault'}
                </span>
              </Button>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {parsedDraft.items.map((item, idx) => (
                <div key={idx} className="space-y-2 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-[var(--ink-primary)]">
                      <Badge variant="cobalt" className="uppercase">
                        {item.itemType}
                      </Badge>
                      <span>
                        {item.organization &&
                        item.organization.trim().toLowerCase() !== item.title.trim().toLowerCase()
                          ? `${item.organization} · ${item.title}`
                          : item.title}
                      </span>
                      {item.proofUrl && (
                        <Badge variant="outline" className="font-mono-code text-[11px]">
                          {item.proofUrl}
                        </Badge>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setParsedDraft({
                          ...parsedDraft,
                          items: parsedDraft.items.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-[var(--ink-muted)] hover:text-[var(--destructive)]"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <ul className="space-y-1 pl-4 text-[13px] text-[var(--ink-secondary)]">
                    {item.bullets.map((b, bIdx) => (
                      <li key={bIdx} className="list-disc">
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
