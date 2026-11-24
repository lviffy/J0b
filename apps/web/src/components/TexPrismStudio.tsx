'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  FileText,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  askPrismAiToEditTex,
  createTexDocumentFromSource,
  regenerateTexFromVault,
  saveAndCompileTexDocument,
} from '@/actions/tex';
import { CodeMirrorTexEditor } from '@/components/CodeMirrorTexEditor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { TexAiEditResponse } from '@placementos/shared';

export interface TexDocRecord {
  id: string;
  applicationId: string | null;
  title: string;
  latexSource: string;
  hasPdf?: boolean;
  lastCompileMs: number | null;
  lastCompileError: string | null;
  unverifiedClaims: string[];
  citedBulletIds: string[];
}

export interface VaultBulletSnippet {
  id: string;
  itemTitle: string;
  rawText: string;
  skills: string[];
}

interface ChatExchange {
  id: string;
  prompt: string;
  selectionLabel: string | null;
  response: TexAiEditResponse;
  applied: boolean;
  dismissed: boolean;
}

interface DiffLine {
  type: 'add' | 'del';
  text: string;
}

function escapeLatexText(raw: string): string {
  return raw
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\$/g, '\\$')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/\r?\n/g, ' ');
}

function computeChangedLines(before: string, after: string): DiffLine[] {
  const beforeLines = before.split(/\r?\n/);
  const afterLines = after.split(/\r?\n/);
  const beforeSet = new Set(beforeLines);
  const afterSet = new Set(afterLines);
  const diff: DiffLine[] = [];

  for (const line of beforeLines) {
    if (line.trim() && !afterSet.has(line)) {
      diff.push({ type: 'del', text: line });
    }
  }
  for (const line of afterLines) {
    if (line.trim() && !beforeSet.has(line)) {
      diff.push({ type: 'add', text: line });
    }
  }
  return diff.slice(0, 14);
}

const PRISM_QUICK_PROMPTS = [
  {
    label: 'Tighten to 1 Page',
    prompt: 'Tighten margins and spacing cleanly so the resume fits comfortably on one page.',
  },
  {
    label: 'Add Quantified Vault Bullet',
    prompt: 'Insert my strongest quantified Master Vault bullet missing from the resume right now.',
  },
  {
    label: 'Align Summary to Role',
    prompt: 'Rewrite the Summary section to align tightly with my target role and verified Vault skills.',
  },
];

export function TexPrismStudio({
  initialDocuments,
  vaultBullets,
  applicationsList,
}: {
  initialDocuments: TexDocRecord[];
  vaultBullets: VaultBulletSnippet[];
  applicationsList: Array<{ id: string; companyName: string; roleTitle: string }>;
}) {
  const [docs, setDocs] = useState<TexDocRecord[]>(initialDocuments);
  const [activeId, setActiveId] = useState<string>(initialDocuments[0]?.id ?? '');
  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeId) ?? docs[0] ?? null,
    [docs, activeId],
  );

  const [latexDraft, setLatexDraft] = useState<string>(activeDoc?.latexSource ?? '');
  const [pdfVersion, setPdfVersion] = useState<number>(1);
  const [hasPdf, setHasPdf] = useState<boolean>(
    activeDoc ? (activeDoc.hasPdf ?? !activeDoc.lastCompileError) : false,
  );
  const [compileMs, setCompileMs] = useState<number | null>(activeDoc?.lastCompileMs ?? null);
  const [compileError, setCompileError] = useState<string | null>(
    activeDoc?.lastCompileError ?? null,
  );
  const [compileEngine, setCompileEngine] = useState<string>('typst-tex-bridge');
  const [unverifiedClaims, setUnverifiedClaims] = useState<string[]>(
    activeDoc?.unverifiedClaims ?? [],
  );
  const [citedBulletIds, setCitedBulletIds] = useState<string[]>(
    activeDoc?.citedBulletIds ?? [],
  );

  const [compiling, setCompiling] = useState(false);
  const [creatingDoc, setCreatingDoc] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [showVaultBar, setShowVaultBar] = useState(false);

  // Selection context + Prism AI Copilot state
  const [selectedSnippet, setSelectedSnippet] = useState('');
  const [selectionLabel, setSelectionLabel] = useState<string | null>(null);
  const [instruction, setInstruction] = useState('');
  const [askingAi, setAskingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [exchanges, setExchanges] = useState<ChatExchange[]>([]);

  // Mobile/Tablet active panel
  const [mobilePane, setMobilePane] = useState<'editor' | 'pdf' | 'ai'>('editor');

  function selectDocument(docId: string) {
    const next = docs.find((d) => d.id === docId);
    if (!next) return;
    setActiveId(next.id);
    setLatexDraft(next.latexSource);
    setHasPdf(next.hasPdf ?? !next.lastCompileError);
    setCompileMs(next.lastCompileMs);
    setCompileError(next.lastCompileError);
    setUnverifiedClaims(next.unverifiedClaims);
    setCitedBulletIds(next.citedBulletIds);
    setExchanges([]);
    setPdfVersion((v) => v + 1);
  }

  async function handleCompile(sourceOverride?: string) {
    if (!activeDoc) return;
    const sourceToCompile = sourceOverride ?? latexDraft;
    setCompiling(true);
    try {
      const result = await saveAndCompileTexDocument(activeDoc.id, sourceToCompile);
      setCompileMs(result.compileMs);
      setCompileEngine(result.engine);
      setCompileError(
        result.ok
          ? null
          : `${result.line ? `Line ${result.line}: ` : ''}${result.error ?? 'Unable to render PDF'}`,
      );
      setUnverifiedClaims(result.unverifiedClaims);
      setCitedBulletIds(result.citedBulletIds);
      if (result.ok) {
        setHasPdf(true);
      }
      setDocs((curr) =>
        curr.map((d) =>
          d.id === activeDoc.id
            ? {
                ...d,
                latexSource: sourceToCompile,
                hasPdf: result.ok ? true : d.hasPdf,
                lastCompileMs: result.compileMs,
                lastCompileError: result.ok ? null : (result.error ?? 'Unable to render PDF'),
                unverifiedClaims: result.unverifiedClaims,
                citedBulletIds: result.citedBulletIds,
              }
            : d,
        ),
      );
      if (result.ok) {
        setPdfVersion((v) => v + 1);
      }
    } catch (err) {
      setCompileError(err instanceof Error ? err.message : 'Unable to compile PDF.');
    } finally {
      setCompiling(false);
    }
  }

  async function handleCreateNew(applicationId?: string) {
    setCreatingDoc(true);
    try {
      const app = applicationsList.find((a) => a.id === applicationId);
      const title = app
        ? `${app.companyName} — ${app.roleTitle}`
        : `Master Vault TeX (${docs.length + 1})`;
      const created = await createTexDocumentFromSource({ title, applicationId });
      const record: TexDocRecord = {
        id: created.id,
        applicationId: created.applicationId,
        title: created.title,
        latexSource: created.latexSource,
        hasPdf: Boolean(created.pdfStorageKey),
        lastCompileMs: created.lastCompileMs,
        lastCompileError: created.lastCompileError,
        unverifiedClaims: created.unverifiedClaims,
        citedBulletIds: created.citedBulletIds,
      };
      setDocs((curr) => [record, ...curr]);
      setActiveId(record.id);
      setLatexDraft(record.latexSource);
      setHasPdf(Boolean(created.pdfStorageKey));
      setCompileMs(record.lastCompileMs);
      setCompileError(record.lastCompileError);
      setUnverifiedClaims(record.unverifiedClaims);
      setCitedBulletIds(record.citedBulletIds);
      setExchanges([]);
      setPdfVersion((v) => v + 1);
    } finally {
      setCreatingDoc(false);
    }
  }

  async function handleRegenerate() {
    if (!activeDoc) return;
    setRegenerating(true);
    try {
      const res = await regenerateTexFromVault(activeDoc.id);
      setLatexDraft(res.latexSource);
      setHasPdf(res.compileResult.ok);
      setCompileMs(res.compileResult.compileMs);
      setCompileError(res.compileResult.error);
      setUnverifiedClaims(res.compileResult.unverifiedClaims);
      setCitedBulletIds(res.compileResult.citedBulletIds);
      setPdfVersion((v) => v + 1);
    } finally {
      setRegenerating(false);
    }
  }

  function handleInsertBullet(bullet: VaultBulletSnippet) {
    const itemLine = `  \\resumeItem{${escapeLatexText(bullet.rawText)}} % sourceBulletId:${bullet.id}`;
    const idx = latexDraft.lastIndexOf('\\end{itemize}');
    const nextTex =
      idx !== -1
        ? `${latexDraft.slice(0, idx)}${itemLine}\n${latexDraft.slice(idx)}`
        : `${latexDraft}\n${itemLine}`;
    setLatexDraft(nextTex);
    void handleCompile(nextTex);
  }

  async function runAiPrompt(promptText: string) {
    if (!activeDoc || promptText.trim().length < 3) return;
    setAskingAi(true);
    setAiError(null);
    const cleanPrompt = promptText.trim();
    setInstruction('');
    try {
      const response = await askPrismAiToEditTex({
        documentId: activeDoc.id,
        currentLatex: latexDraft,
        instruction: cleanPrompt,
        selectedSnippet: selectedSnippet || undefined,
      });
      setExchanges((curr) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          prompt: cleanPrompt,
          selectionLabel,
          response,
          applied: false,
          dismissed: false,
        },
        ...curr,
      ]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Prism AI request failed.');
    } finally {
      setAskingAi(false);
    }
  }

  async function handleApplyAiPatch(exchangeId: string, updatedLatex: string) {
    setLatexDraft(updatedLatex);
    setExchanges((curr) =>
      curr.map((ex) => (ex.id === exchangeId ? { ...ex, applied: true } : ex)),
    );
    await handleCompile(updatedLatex);
  }

  const exportLocked = Boolean(compileError) || unverifiedClaims.length > 0;

  return (
    <div className="space-y-4">
      {/* Header & Top Action Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[var(--ink-primary)]">
            Prism TeX Resume Studio
          </h1>
          <p className="mt-1 text-[14.5px] text-[var(--ink-secondary)]">
            Edit LaTeX directly with live PDF compilation and a Vault-grounded AI assistant.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeDoc && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRegenerate}
                disabled={regenerating}
              >
                {regenerating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Reset from Vault</span>
              </Button>

              <Button asChild variant="outline" size="sm">
                <a href={`/api/v1/tex/${activeDoc.id}/source`} className="no-underline">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>Export .tex</span>
                </a>
              </Button>

              <Button
                asChild={!exportLocked}
                disabled={exportLocked}
                variant="outline"
                size="sm"
              >
                {exportLocked ? (
                  <span>
                    <Lock className="h-3.5 w-3.5" />
                    <span>Resolve Claims for PDF</span>
                  </span>
                ) : (
                  <a href={`/api/v1/tex/${activeDoc.id}/pdf`} className="no-underline">
                    <Download className="h-3.5 w-3.5" />
                    <span>Download PDF</span>
                  </a>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={() => void handleCompile()}
                disabled={compiling}
              >
                {compiling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>Compile PDF (Ctrl+Enter)</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Document Switcher & Status Ribbon */}
      {activeDoc && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="tex-doc-select" className="text-[12.5px] font-semibold text-[var(--ink-secondary)]">
              Document:
            </label>
            <select
              id="tex-doc-select"
              value={activeDoc.id}
              onChange={(e) => selectDocument(e.target.value)}
              className="h-8 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] focus-visible:border-[var(--accent)] focus-visible:outline-none"
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}.tex
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={creatingDoc}
              onClick={() => void handleCreateNew(activeDoc.applicationId ?? undefined)}
              className="h-8 text-[12px]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Draft</span>
            </Button>

            {applicationsList.length > 0 && (
              <select
                aria-label="Create TeX from Application"
                defaultValue=""
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) void handleCreateNew(id);
                  e.target.value = '';
                }}
                className="h-8 max-w-[230px] truncate rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-secondary)] focus-visible:border-[var(--accent)] focus-visible:outline-none"
              >
                <option value="">+ Seed from Pipeline Role...</option>
                {applicationsList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.companyName} — {a.roleTitle}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {compileError ? (
              <Badge variant="destructive">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Compile Error</span>
              </Badge>
            ) : (
              <Badge variant="verified" className="font-mono-code tabular-nums">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {compileEngine} · {compileMs ?? 0}ms
                </span>
              </Badge>
            )}

            {unverifiedClaims.length > 0 ? (
              <Badge variant="warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{unverifiedClaims.length} Unverified Claim(s)</span>
              </Badge>
            ) : (
              <Badge variant="cobalt" className="font-mono-code tabular-nums">
                {citedBulletIds.length} Vault Citations Verified
              </Badge>
            )}
          </div>
        </div>
      )}

      {/* Tablet / Mobile Pane Switcher */}
      <div className="xl:hidden">
        <Tabs
          value={mobilePane}
          onValueChange={(v) => setMobilePane(v as 'editor' | 'pdf' | 'ai')}
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="editor" className="gap-1.5">
              <Code2 className="h-3.5 w-3.5" />
              <span>.tex Code</span>
            </TabsTrigger>
            <TabsTrigger value="pdf" className="gap-1.5">
              <FileText className="h-3.5 w-3.5" />
              <span>PDF Viewer</span>
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Prism AI</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* 3-Pane Prism IDE Grid */}
      {activeDoc && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
          {/* Pane 1: CodeMirror .tex Editor + Vault Snippet Inserter */}
          <section
            className={`xl:col-span-5 flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
              mobilePane === 'editor' ? 'block' : 'hidden xl:flex'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)]">
                <Code2 className="h-4 w-4 text-[var(--accent)]" />
                <span>resume.tex</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowVaultBar((v) => !v)}
                className="h-7 px-2.5 text-[12px]"
              >
                <Plus className="h-3 w-3" />
                <span>{showVaultBar ? 'Hide Vault Bullets' : 'Insert Vault Bullet'}</span>
              </Button>
            </div>

            {showVaultBar && (
              <div className="max-h-[180px] divide-y divide-[var(--border-hairline)] overflow-y-auto border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                {vaultBullets.length === 0 ? (
                  <div className="p-3 text-[12.5px] text-[var(--ink-muted)]">
                    Add bullets in Master Vault to insert verified citations here.
                  </div>
                ) : (
                  vaultBullets.map((vb) => (
                    <div
                      key={vb.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2 text-[12px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink-primary)] truncate">
                          {vb.itemTitle}
                        </div>
                        <div className="text-[var(--ink-secondary)] truncate">{vb.rawText}</div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleInsertBullet(vb)}
                        className="h-7 shrink-0 px-2 text-[12px]"
                      >
                        Insert
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}

            <CodeMirrorTexEditor
              value={latexDraft}
              onChange={setLatexDraft}
              onSelectionChange={(snippet, label) => {
                setSelectedSnippet(snippet);
                setSelectionLabel(label);
              }}
              onCompileShortcut={() => void handleCompile()}
            />
          </section>

          {/* Pane 2: Compiled PDF Viewer + Verification Diagnostics */}
          <section
            className={`xl:col-span-4 flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
              mobilePane === 'pdf' ? 'block' : 'hidden xl:flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)]">
                <FileText className="h-4 w-4 text-[var(--accent)]" />
                <span>Compiled PDF Preview</span>
              </div>
              <a
                href={`/api/v1/tex/${activeDoc.id}/pdf?inline=1&v=${pdfVersion}`}
                target="_blank"
                rel="noreferrer"
                className="text-[12px] font-medium text-[var(--accent)] hover:underline"
              >
                Open Tab
              </a>
            </div>

            {compileError && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--destructive-border)] bg-[var(--destructive-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--destructive)]">
                <div className="min-w-0 flex-1 font-mono-code">{compileError}</div>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={askingAi}
                  onClick={() =>
                    void runAiPrompt(
                      `Fix this LaTeX compile error: ${compileError}`,
                    )
                  }
                  className="h-7 shrink-0 px-2.5 text-[12px]"
                >
                  <Wrench className="h-3 w-3" />
                  <span>Fix with AI</span>
                </Button>
              </div>
            )}

            {unverifiedClaims.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--warning-border)] bg-[var(--warning-soft)] px-3.5 py-2 text-[12px] text-[var(--warning)]">
                <span>
                  Unverified claims detected ({unverifiedClaims.join(', ')}). Download stays locked until grounded in Vault.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void runAiPrompt(
                      `Replace unverified tokens (${unverifiedClaims.join(', ')}) using only verified Master Vault bullets and metrics.`,
                    )
                  }
                  className="h-7 px-2 text-[12px]"
                >
                  Ground in Vault
                </Button>
              </div>
            )}

            {compileError && !hasPdf ? (
              <div className="flex h-[640px] flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-6 text-center">
                <AlertTriangle className="h-7 w-7 text-[var(--destructive)]" />
                <div className="text-[14.5px] font-bold text-[var(--ink-primary)]">
                  PDF Compilation Failed
                </div>
                <p className="m-0 max-w-[46ch] font-mono-code text-[12.5px] text-[var(--destructive)]">
                  {compileError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleCompile()}
                    disabled={compiling}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Retry Compile</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={askingAi}
                    onClick={() =>
                      void runAiPrompt(`Fix this LaTeX compile error: ${compileError}`)
                    }
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Fix with Prism AI</span>
                  </Button>
                </div>
              </div>
            ) : (
              <iframe
                key={`${activeDoc.id}-${pdfVersion}`}
                src={`/api/v1/tex/${activeDoc.id}/pdf?inline=1&v=${pdfVersion}`}
                title="Compiled Resume PDF Viewer"
                className="h-[640px] w-full bg-white"
              />
            )}
          </section>

          {/* Pane 3: Docked OpenAI Prism AI Copilot */}
          <aside
            className={`xl:col-span-3 flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
              mobilePane === 'ai' ? 'block' : 'hidden xl:flex'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)]">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                <span>Prism AI Copilot</span>
              </div>
              <Badge variant="cobalt" className="text-[12px]">
                Vault Grounded
              </Badge>
            </div>

            <div className="flex flex-1 flex-col justify-between p-3.5 space-y-3">
              {/* Quick Prompts */}
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {PRISM_QUICK_PROMPTS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      disabled={askingAi}
                      onClick={() => void runAiPrompt(q.prompt)}
                      className="cursor-pointer rounded-[var(--radius-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent)] transition-colors hover:bg-[#DFE3FF] disabled:opacity-50"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>

                {selectionLabel && (
                  <div className="rounded bg-[var(--bg-canvas)] px-2.5 py-1 font-mono-code text-[12px] text-[var(--accent)]">
                    Targeting {selectionLabel}
                  </div>
                )}
              </div>

              {/* Conversation & Proposed LaTeX Patches */}
              <div className="max-h-[430px] flex-1 space-y-3 overflow-y-auto pr-1">
                {aiError && (
                  <div className="rounded-[var(--radius-md)] border border-[var(--destructive-border)] bg-[var(--destructive-soft)] p-2.5 text-[12.5px] text-[var(--destructive)]">
                    {aiError}
                  </div>
                )}

                {exchanges.length === 0 ? (
                  <div className="border-t border-[var(--border-hairline)] pt-3 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                    Highlight any lines in <code className="font-mono-code">resume.tex</code> or enter an instruction below. Proposed patches inspect diffs and check Master Vault lineage before updating your PDF.
                  </div>
                ) : (
                  exchanges.map((ex) => {
                    const diff = computeChangedLines(latexDraft, ex.response.updatedLatex);
                    return (
                      <div
                        key={ex.id}
                        className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3"
                      >
                        <div className="rounded-[var(--radius-md)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-primary)]">
                          {ex.prompt}
                          {ex.selectionLabel && (
                            <span className="ml-1.5 font-mono-code text-[12px] text-[var(--accent)]">
                              ({ex.selectionLabel})
                            </span>
                          )}
                        </div>

                        <p className="m-0 text-[12.5px] leading-relaxed text-[var(--ink-secondary)]">
                          {ex.response.explanation}
                        </p>

                        {ex.response.citedBulletIds.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {ex.response.citedBulletIds.map((bid) => (
                              <Badge key={bid} variant="verified" className="font-mono-code">
                                id:{bid.slice(0, 8)}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {ex.response.addedUnverifiedTokens.length > 0 && (
                          <div className="rounded bg-[var(--warning-soft)] px-2 py-1 text-[12px] text-[var(--warning)]">
                            Unverified tokens: {ex.response.addedUnverifiedTokens.join(', ')}
                          </div>
                        )}

                        {!ex.applied && !ex.dismissed && diff.length > 0 && (
                          <div className="overflow-x-auto rounded bg-[#0B102B] p-2 font-mono-code text-[12px] leading-snug text-white">
                            {diff.map((d, di) => (
                              <div
                                key={di}
                                className={
                                  d.type === 'add'
                                    ? 'text-[#6EE7B7]'
                                    : 'text-[#FDA4AF] line-through'
                                }
                              >
                                {d.type === 'add' ? '+ ' : '- '}
                                {d.text}
                              </div>
                            ))}
                          </div>
                        )}

                        {ex.applied ? (
                          <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--verified)]">
                            <Check className="h-3.5 w-3.5" />
                            <span>Applied &amp; Compiled</span>
                          </div>
                        ) : ex.dismissed ? (
                          <div className="text-[12px] text-[var(--ink-muted)]">Dismissed</div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                void handleApplyAiPatch(ex.id, ex.response.updatedLatex)
                              }
                              className="h-7 flex-1 text-[12px]"
                            >
                              Apply &amp; Compile
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setExchanges((curr) =>
                                  curr.map((item) =>
                                    item.id === ex.id ? { ...item, dismissed: true } : item,
                                  ),
                                )
                              }
                              className="h-7 text-[12px]"
                            >
                              Discard
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Instruction Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAiPrompt(instruction);
                }}
                className="flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3"
              >
                <Input
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="Ask Prism AI to edit..."
                  disabled={askingAi}
                  className="h-9 text-[12.5px]"
                />
                <Button
                  type="submit"
                  size="icon"
                  disabled={askingAi || instruction.trim().length < 3}
                  aria-label="Send Prism AI instruction"
                  className="h-9 w-9 shrink-0"
                >
                  {askingAi ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </form>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
