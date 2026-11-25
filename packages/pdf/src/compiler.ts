import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ResumeDocument } from '@placementos/shared';
import { escapeTypst, sanitizeTypstUrl } from './escape.js';

const execFileAsync = promisify(execFile);

function findExecutableOnPath(cmd: string): string | null {
  const pathEnv = process.env.PATH ?? '';
  const separator = process.platform === 'win32' ? ';' : ':';
  for (const dir of pathEnv.split(separator)) {
    if (!dir) continue;
    const candidate = join(/*turbopackIgnore: true*/ dir, cmd);
    if (existsSync(/*turbopackIgnore: true*/ candidate)) return candidate;
  }
  return null;
}

export function resolveTypstBinary(explicitBin?: string): string {
  const exeName = process.platform === 'win32' ? 'typst.exe' : 'typst';
  const configured = explicitBin?.trim() || process.env.TYPST_BIN?.trim() || '';

  if (configured) {
    if (configured.includes('/') || configured.includes('\\')) {
      if (existsSync(/*turbopackIgnore: true*/ configured)) return configured;
    } else {
      const onPath = findExecutableOnPath(configured);
      if (onPath) return onPath;
    }
  }

  const onPath = findExecutableOnPath(exeName);
  if (onPath) return onPath;

  const fallbackCandidates = [
    join(/*turbopackIgnore: true*/ homedir(), '.local', 'bin', exeName),
    join(/*turbopackIgnore: true*/ homedir(), '.cargo', 'bin', exeName),
    join(/*turbopackIgnore: true*/ homedir(), '.nix-profile', 'bin', exeName),
    '/opt/homebrew/bin/typst',
    '/usr/local/bin/typst',
    '/usr/bin/typst',
    '/snap/bin/typst',
  ];
  for (const candidate of fallbackCandidates) {
    if (existsSync(/*turbopackIgnore: true*/ candidate)) return candidate;
  }

  return configured || exeName;
}

export function renderResumeToTypst(doc: ResumeDocument): string {
  const isCompact = doc.density === 'compact' || doc.templateId === 'compact-ats-v1';
  const margin = isCompact ? '0.45in' : '0.58in';
  const fontSize = isCompact ? '9.5pt' : '10pt';
  const headingGap = isCompact ? '8pt' : '11pt';

  const contactParts: string[] = [];
  if (doc.header.location) contactParts.push(escapeTypst(doc.header.location));
  if (doc.header.email) contactParts.push(escapeTypst(doc.header.email));
  if (doc.header.phone) contactParts.push(escapeTypst(doc.header.phone));

  for (const [label, rawUrl] of [
    ['GitHub', doc.header.githubUrl],
    ['LinkedIn', doc.header.linkedinUrl],
    ['Portfolio', doc.header.portfolioUrl],
  ] as const) {
    if (rawUrl) {
      const safe = sanitizeTypstUrl(rawUrl);
      if (safe) {
        contactParts.push(`#link("${safe}")[${label}]`);
      }
    }
  }

  const lines: string[] = [
    `#set page(paper: "us-letter", margin: (x: ${margin}, y: ${margin}))`,
    `#set text(font: ("Liberation Sans", "DejaVu Sans", "New Computer Modern"), size: ${fontSize}, fill: rgb("#141413"))`,
    `#set par(leading: ${isCompact ? '0.48em' : '0.56em'}, justify: false)`,
    `#show heading.where(level: 2): it => [`,
    `  #v(${headingGap})`,
    `  #text(size: 10pt, weight: "bold", tracking: 0.06em, fill: rgb("#141413"))[#upper(it.body)]`,
    `  #v(-6pt)`,
    `  #line(length: 100%, stroke: 0.6pt + rgb("#9CA3AF"))`,
    `  #v(3pt)`,
    `]`,
    '',
    `#align(center)[`,
    `  #text(size: 18pt, weight: "bold")[${escapeTypst(doc.header.fullName)}]`,
    doc.header.headline
      ? `  \\ #text(size: 10pt, fill: rgb("#4B5563"))[${escapeTypst(doc.header.headline)}]`
      : '',
    contactParts.length > 0
      ? `  \\ #text(size: 9pt, fill: rgb("#374151"))[${contactParts.join('  |  ')}]`
      : '',
    `]`,
    '',
  ];

  if (doc.summary.trim()) {
    lines.push(`== Summary`);
    lines.push(escapeTypst(doc.summary));
    lines.push('');
  }

  if (doc.skills.length > 0) {
    lines.push(`== Technical Skills`);
    lines.push(doc.skills.map((s) => escapeTypst(s)).join(' · '));
    lines.push('');
  }

  if (doc.experience.length > 0) {
    lines.push(`== Experience`);
    for (const exp of doc.experience) {
      const left = `*${escapeTypst(exp.title)}*${exp.organization ? ` — ${escapeTypst(exp.organization)}` : ''}`;
      const rightParts = [exp.location, exp.dateRange].filter(Boolean).map(escapeTypst);
      const right = rightParts.join(' · ');
      lines.push(`#grid(columns: (1fr, auto), [${left}], [#text(size: 9pt, fill: rgb("#4B5563"))[${right}]])`);
      lines.push(`#v(1pt)`);
      for (const b of exp.bullets) {
        lines.push(`- ${escapeTypst(b.text)}`);
      }
      lines.push(`#v(4pt)`);
    }
    lines.push('');
  }

  if (doc.projects.length > 0) {
    lines.push(`== Projects`);
    for (const proj of doc.projects) {
      const stack =
        proj.techStack.length > 0
          ? ` _(${proj.techStack.map(escapeTypst).join(', ')})_`
          : '';
      const badge =
        proj.verificationTier === 'benchmark_verified'
          ? ' [Benchmark Verified]'
          : proj.verificationTier === 'repo_verified'
            ? ' [Repo Verified]'
            : '';
      const safeUrl = proj.proofUrl ? sanitizeTypstUrl(proj.proofUrl) : null;
      const right = safeUrl ? `#link("${safeUrl}")[Repository]` : '';
      lines.push(
        `#grid(columns: (1fr, auto), [*${escapeTypst(proj.title)}*${stack}${escapeTypst(badge)}], [#text(size: 9pt, fill: rgb("#4B5563"))[${right}]])`,
      );
      lines.push(`#v(1pt)`);
      for (const b of proj.bullets) {
        lines.push(`- ${escapeTypst(b.text)}`);
      }
      lines.push(`#v(4pt)`);
    }
    lines.push('');
  }

  if (doc.education.length > 0) {
    lines.push(`== Education`);
    for (const edu of doc.education) {
      const left = `*${escapeTypst(edu.institution)}* — ${escapeTypst(edu.degree)}`;
      const right = [edu.location, edu.dateRange].filter(Boolean).map(escapeTypst).join(' · ');
      lines.push(`#grid(columns: (1fr, auto), [${left}], [#text(size: 9pt, fill: rgb("#4B5563"))[${right}]])`);
      for (const h of edu.highlights) {
        lines.push(`- ${escapeTypst(h)}`);
      }
      lines.push(`#v(3pt)`);
    }
  }

  return lines.filter((l) => l !== undefined).join('\n');
}

export async function compileResumePdf(
  doc: ResumeDocument,
  typstBin?: string,
): Promise<{ pdfBuffer: Buffer; typstSource: string; compileMs: number }> {
  const typstSource = renderResumeToTypst(doc);
  const workDir = await mkdtemp(join(tmpdir(), 'placementos-typst-'));
  const inputPath = join(workDir, 'resume.typ');
  const outputPath = join(workDir, 'resume.pdf');
  const binary = resolveTypstBinary(typstBin);
  const startedAt = Date.now();

  try {
    await writeFile(inputPath, typstSource, 'utf8');
    await execFileAsync(binary, ['compile', inputPath, outputPath], {
      timeout: 9000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const pdfBuffer = await readFile(outputPath);
    if (!pdfBuffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
      throw new Error('Typst did not produce a valid PDF header.');
    }
    return {
      pdfBuffer,
      typstSource,
      compileMs: Date.now() - startedAt,
    };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
