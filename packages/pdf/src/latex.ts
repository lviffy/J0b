import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ResumeDocument } from '@placementos/shared';
import { resolveTypstBinary } from './compiler.js';
import { escapeTypst, sanitizeTypstUrl } from './escape.js';

const execFileAsync = promisify(execFile);

export function escapeLatex(raw: string): string {
  return raw
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\$/g, '\\$')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/\r?\n/g, ' ');
}

export function sanitizeLatexUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'mailto:'
    ) {
      return null;
    }
    return parsed
      .toString()
      .replace(/\\/g, '')
      .replace(/([%#{}])/g, '\\$1');
  } catch {
    return null;
  }
}

function unescapeLatexUrlArg(rawUrl: string): string {
  return rawUrl.trim().replace(/\\([%#{}&_])/g, '$1');
}

function groupSkillsForBaseTemplate(
  rawSkills: string[],
): Array<{ category: string; items: string[] }> {
  const buckets: Record<string, string[]> = {
    'Languages': [],
    'Frontend': [],
    'Backend & Databases': [],
    'AI & Systems': [],
    'Cloud & DevOps': [],
    'Tools & Platforms': [],
  };

  const langSet = new Set([
    'java', 'typescript', 'sql', 'python', 'c++', 'c#', 'c', 'javascript', 'rust', 'go', 'golang', 'solidity', 'move', 'kotlin', 'swift', 'php', 'ruby',
  ]);
  const feSet = new Set([
    'react', 'react.js', 'next.js', 'vue.js', 'vue', 'react native', 'tailwind', 'tailwind css', 'html', 'css', 'angular', 'svelte',
  ]);
  const beSet = new Set([
    'fastapi', 'rest', 'rest apis', 'spring boot', 'graphql', 'postgresql', 'postgres', 'mongodb', 'redis', 'mysql', 'node.js', 'express', 'grpc', 'kafka', 'bullmq', 'drizzle', 'prisma',
  ]);
  const aiSet = new Set([
    'multi-agent systems', 'llm', 'llm integration', 'rag', 'rag pipelines', 'guardrails', 'llm evals', 'agentops', 'pytorch', 'tensorflow', 'pgvector', 'langchain',
  ]);
  const devopsSet = new Set([
    'aws', 'kubernetes', 'k8s', 'docker', 'terraform', 'argocd', 'ci/cd', 'github actions', 'k6', 'prometheus', 'grafana', 'nginx', 'helm',
  ]);

  for (const skill of rawSkills) {
    const clean = skill.trim();
    if (!clean) continue;
    const low = clean.toLowerCase();
    if (langSet.has(low)) buckets['Languages']!.push(clean);
    else if (feSet.has(low)) buckets['Frontend']!.push(clean);
    else if (beSet.has(low)) buckets['Backend & Databases']!.push(clean);
    else if (aiSet.has(low)) buckets['AI & Systems']!.push(clean);
    else if (devopsSet.has(low) || low.startsWith('aws')) buckets['Cloud & DevOps']!.push(clean);
    else buckets['Tools & Platforms']!.push(clean);
  }

  return Object.entries(buckets)
    .filter(([, list]) => list.length > 0)
    .map(([category, items]) => ({ category, items }));
}

export function renderResumeToLatex(doc: ResumeDocument): string {
  const isCompact = doc.density === 'compact' || doc.templateId === 'compact-ats-v1';
  const verticalPad = isCompact ? '-.75in' : '-.65in';
  const ptSize = isCompact ? '10pt' : '11pt';

  const contactItems: string[] = [];
  if (doc.header.phone) {
    contactItems.push(`\\raisebox{-0.1\\height}\\faPhone\\ ${escapeLatex(doc.header.phone)}`);
  }
  if (doc.header.portfolioUrl) {
    const safe = sanitizeLatexUrl(doc.header.portfolioUrl);
    const label = escapeLatex(
      doc.header.portfolioUrl.replace(/^https?:\/\//i, '').replace(/\/$/, ''),
    );
    if (safe) {
      contactItems.push(
        `\\href{${safe}}{\\raisebox{-0.2\\height}\\faGlobe\\ \\color{accentblue} ${label}}`,
      );
    }
  }
  if (doc.header.email) {
    const mailHref = sanitizeLatexUrl(`mailto:${doc.header.email}`);
    contactItems.push(
      mailHref
        ? `\\href{${mailHref}}{\\raisebox{-0.2\\height}\\faEnvelope\\ \\color{accentblue} ${escapeLatex(doc.header.email)}}`
        : escapeLatex(doc.header.email),
    );
  }
  if (doc.header.linkedinUrl) {
    const safe = sanitizeLatexUrl(doc.header.linkedinUrl);
    if (safe) {
      contactItems.push(
        `\\href{${safe}}{\\raisebox{-0.2\\height}\\faLinkedin\\ \\color{accentblue} LinkedIn}`,
      );
    }
  }
  if (doc.header.githubUrl) {
    const safe = sanitizeLatexUrl(doc.header.githubUrl);
    if (safe) {
      contactItems.push(
        `\\href{${safe}}{\\raisebox{-0.2\\height}\\faGithub\\ \\color{accentblue} GitHub}`,
      );
    }
  }
  if (contactItems.length === 0 && doc.header.location) {
    contactItems.push(escapeLatex(doc.header.location));
  }

  const lines: string[] = [
    `%-------------------------`,
    `% Resume in LaTeX`,
    `% Base Template : PlacementOS Prism (${doc.templateId})`,
    `%------------------------`,
    '',
    `\\documentclass[letterpaper,${ptSize}]{article}`,
    '',
    `\\usepackage{latexsym}`,
    `\\usepackage[empty]{fullpage}`,
    `\\usepackage{titlesec}`,
    `\\usepackage{marvosym}`,
    `\\usepackage[usenames,dvipsnames]{color}`,
    `\\usepackage{verbatim}`,
    `\\usepackage{enumitem}`,
    `\\usepackage[hidelinks]{hyperref}`,
    `\\usepackage{fancyhdr}`,
    `\\usepackage[english]{babel}`,
    `\\usepackage{tabularx}`,
    `\\usepackage{fontawesome5}`,
    `\\usepackage{multicol}`,
    `\\usepackage{xcolor}`,
    `\\setlength{\\multicolsep}{-3.0pt}`,
    `\\setlength{\\columnsep}{-1pt}`,
    '',
    `% Define custom colors`,
    `\\definecolor{primaryblue}{RGB}{70, 110, 155}`,
    `\\definecolor{accentblue}{RGB}{50, 90, 135}`,
    `\\definecolor{darkgray}{RGB}{60, 60, 60}`,
    '',
    `\\pagestyle{fancy}`,
    `\\fancyhf{}`,
    `\\fancyfoot{}`,
    `\\renewcommand{\\headrulewidth}{0pt}`,
    `\\renewcommand{\\footrulewidth}{0pt}`,
    '',
    `% Adjust margins`,
    `\\addtolength{\\oddsidemargin}{-0.6in}`,
    `\\addtolength{\\evensidemargin}{-0.5in}`,
    `\\addtolength{\\textwidth}{1.19in}`,
    `\\addtolength{\\topmargin}{${verticalPad}}`,
    `\\addtolength{\\textheight}{1.4in}`,
    '',
    `\\urlstyle{same}`,
    `\\raggedbottom`,
    `\\raggedright`,
    `\\setlength{\\tabcolsep}{0in}`,
    '',
    `% Sections formatting`,
    `\\titleformat{\\section}{`,
    `  \\vspace{-4pt}\\scshape\\raggedright\\large\\bfseries\\color{black}`,
    `}{}{0em}{}[\\color{black}\\titlerule \\vspace{-5pt}]`,
    '',
    `% Custom commands`,
    `\\newcommand{\\resumeItem}[1]{`,
    `  \\item\\small{`,
    `    {#1 \\vspace{-2pt}}`,
    `  }`,
    `}`,
    '',
    `\\newcommand{\\resumeSubheading}[4]{`,
    `  \\vspace{-2pt}\\item`,
    `    \\begin{tabular*}{1.0\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}`,
    `      \\textbf{\\color{accentblue}#1} & \\textbf{\\small #2} \\\\`,
    `      \\textit{\\small#3} & \\textit{\\small #4} \\\\`,
    `    \\end{tabular*}\\vspace{-7pt}`,
    `}`,
    '',
    `\\newcommand{\\resumeSubSubheading}[2]{`,
    `    \\item`,
    `    \\begin{tabular*}{0.97\\textwidth}{l@{\\extracolsep{\\fill}}r}`,
    `      \\textit{\\small#1} & \\textit{\\small #2} \\\\`,
    `    \\end{tabular*}\\vspace{-7pt}`,
    `}`,
    '',
    `\\newcommand{\\resumeProjectHeading}[2]{`,
    `    \\item`,
    `    \\begin{tabular*}{1.001\\textwidth}{l@{\\extracolsep{\\fill}}r}`,
    `      \\small#1 & \\small#2\\\\`,
    `    \\end{tabular*}\\vspace{-7pt}`,
    `}`,
    '',
    `\\newcommand{\\resumeSubItem}[1]{\\resumeItem{#1}\\vspace{-4pt}}`,
    `\\newcommand{\\resumeSubHeadingListStart}{\\begin{itemize}[leftmargin=0.0in, label={}]}` ,
    `\\newcommand{\\resumeSubHeadingListEnd}{\\end{itemize}}`,
    `\\newcommand{\\resumeItemListStart}{\\begin{itemize}}`,
    `\\newcommand{\\resumeItemListEnd}{\\end{itemize}\\vspace{-5pt}}`,
    '',
    `%-------------------------------------------`,
    `%%%%%%  RESUME STARTS HERE  %%%%%%%%%%%%`,
    '',
    `\\begin{document}`,
    '',
    `%----------HEADING----------`,
    `\\begin{center}`,
    `    {\\Huge \\scshape \\color{primaryblue} ${escapeLatex(doc.header.fullName)}} \\\\ \\vspace{1pt}`,
    ...(doc.header.headline
      ? [`    \\small \\textit{${escapeLatex(doc.header.headline)}} \\\\ \\vspace{5pt}`]
      : []),
    ...(contactItems.length > 0
      ? [`    \\small ${contactItems.join(' ~ \n    ')}`]
      : []),
    `    \\vspace{-8pt}`,
    `\\end{center}`,
    '',
  ];

  if (doc.summary.trim()) {
    lines.push(`%-----------SUMMARY-----------`);
    lines.push(`\\section{Summary}`);
    lines.push(`\\small ${escapeLatex(doc.summary.trim())}`);
    lines.push('');
  }

  if (doc.experience.length > 0) {
    lines.push(`%-----------EXPERIENCE-----------`);
    lines.push(`\\section{Work Experience}`);
    lines.push(`\\vspace{4pt}`);
    lines.push(`\\resumeSubHeadingListStart`);
    for (const exp of doc.experience) {
      lines.push(`  \\resumeSubheading`);
      lines.push(
        `    {${escapeLatex(exp.organization || exp.title)} $|$ ${escapeLatex(exp.title)}}{${escapeLatex(exp.dateRange)}}`,
      );
      lines.push(`    {}{${escapeLatex(exp.location ?? '')}}`);
      lines.push(`    \\resumeItemListStart`);
      for (const b of exp.bullets) {
        lines.push(`      \\resumeItem{${escapeLatex(b.text)}} % sourceBulletId:${b.sourceBulletId}`);
      }
      lines.push(`    \\resumeItemListEnd`);
    }
    lines.push(`\\resumeSubHeadingListEnd`);
    lines.push('');
  }

  if (doc.projects.length > 0) {
    lines.push(`%-----------PROJECTS-----------`);
    lines.push(`\\section{Projects}`);
    lines.push(`\\vspace{-4pt}`);
    lines.push(`\\resumeSubHeadingListStart`);
    for (const proj of doc.projects) {
      const stackText =
        proj.techStack.length > 0 ? ` (${proj.techStack.map(escapeLatex).join(', ')})` : '';
      const safeUrl = proj.proofUrl ? sanitizeLatexUrl(proj.proofUrl) : null;
      const right = safeUrl
        ? `\\emph{\\href{${safeUrl}}{\\color{accentblue}\\faGithub\\ Project Link}}`
        : '';
      lines.push(`  \\resumeProjectHeading`);
      lines.push(`    {\\textbf{\\color{accentblue}${escapeLatex(proj.title)}${stackText}}}`);
      lines.push(`    {${right}}`);
      lines.push(`    \\resumeItemListStart`);
      for (const b of proj.bullets) {
        lines.push(`      \\resumeItem{${escapeLatex(b.text)}} % sourceBulletId:${b.sourceBulletId}`);
      }
      lines.push(`    \\resumeItemListEnd`);
    }
    lines.push(`\\resumeSubHeadingListEnd`);
    lines.push('');
  }

  if (doc.skills.length > 0) {
    const grouped = groupSkillsForBaseTemplate(doc.skills);
    lines.push(`%-----------TECHNICAL SKILLS-----------`);
    lines.push(`\\section{Technical Skills}`);
    lines.push(`\\vspace{3pt}`);
    lines.push(`{\\small`);
    lines.push(`\\begin{tabularx}{\\textwidth}{@{}>{\\bfseries\\color{accentblue}}l X@{}}`);
    for (const row of grouped) {
      lines.push(`${escapeLatex(row.category)} & ${row.items.map(escapeLatex).join(', ')} \\\\`);
    }
    lines.push(`\\end{tabularx}}`);
    lines.push('');
  }

  if (doc.education.length > 0) {
    lines.push(`%-----------EDUCATION-----------`);
    lines.push(`\\section{Education}`);
    lines.push(`\\vspace{3pt}`);
    lines.push(`\\resumeSubHeadingListStart`);
    for (const edu of doc.education) {
      lines.push(`  \\resumeSubheading`);
      lines.push(
        `    {${escapeLatex(edu.institution)}}{${escapeLatex(edu.dateRange)}}`,
      );
      lines.push(
        `    {${escapeLatex(edu.degree)}}{${escapeLatex(edu.location ?? '')}}`,
      );
      if (edu.highlights.length > 0) {
        lines.push(`    \\resumeItemListStart`);
        for (const h of edu.highlights) {
          lines.push(`      \\resumeItem{${escapeLatex(h)}}`);
        }
        lines.push(`    \\resumeItemListEnd`);
      }
    }
    lines.push(`\\resumeSubHeadingListEnd`);
    lines.push('');
  }

  lines.push(`\\end{document}`);
  return lines.join('\n');
}

export interface LatexSyntaxValidationResult {
  valid: boolean;
  error?: string;
  line?: number;
}

const UNSAFE_TEX_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\\write\s*18\b/, reason: 'Unsafe shell execution primitive \\write18 is blocked.' },
  { pattern: /\\immediate\s*\\write\b/, reason: 'Unsafe stream write primitive is blocked.' },
  { pattern: /\\open(?:in|out)\b/, reason: 'Unsafe filesystem stream primitive is blocked.' },
  { pattern: /\\(?:input|include)\s*\{\s*(?:\/|\.\.)/, reason: 'External path includes are blocked.' },
  { pattern: /\\catcode\b/, reason: 'Unsafe \\catcode manipulation is blocked.' },
];

function isEscaped(line: string, idx: number): boolean {
  let backslashes = 0;
  for (let j = idx - 1; j >= 0 && line[j] === '\\'; j--) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function stripCommentFromLine(line: string): string {
  let inUrlBraceDepth = 0;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '\\' && !isEscaped(line, i)) {
      if (line.startsWith('\\href{', i) || line.startsWith('\\url{', i)) {
        const braceIdx = line.indexOf('{', i);
        if (braceIdx !== -1) {
          inUrlBraceDepth = 1;
          i = braceIdx;
          continue;
        }
      }
      i += 1;
      continue;
    }

    if (inUrlBraceDepth > 0) {
      if (ch === '{') inUrlBraceDepth += 1;
      else if (ch === '}') inUrlBraceDepth -= 1;
      continue;
    }

    if (ch === '%' && !isEscaped(line, i)) {
      return line.slice(0, i);
    }
  }
  return line;
}

export function validateLatexSyntax(tex: string): LatexSyntaxValidationResult {
  if (!tex.trim()) {
    return { valid: false, error: 'LaTeX source cannot be empty.', line: 1 };
  }

  const lines = tex.split(/\r?\n/);
  const braceStack: number[] = [];
  const envStack: Array<{ name: string; line: number }> = [];
  let hasBeginDoc = false;
  let hasEndDoc = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const active = stripCommentFromLine(lines[idx]!);

    for (const rule of UNSAFE_TEX_PATTERNS) {
      if (rule.pattern.test(active)) {
        return { valid: false, error: rule.reason, line: lineNo };
      }
    }

    for (let i = 0; i < active.length; i++) {
      const ch = active[i];
      if (ch === '\\') {
        i += 1; // skip escaped character
        continue;
      }
      if (ch === '{') braceStack.push(lineNo);
      else if (ch === '}') {
        if (braceStack.length === 0) {
          return { valid: false, error: 'Unexpected closing brace `}`.', line: lineNo };
        }
        braceStack.pop();
      }
    }

    const envRegex = /\\(begin|end)\{([^}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = envRegex.exec(active)) !== null) {
      const kind = m[1]!;
      const envName = m[2]!.trim();
      if (kind === 'begin') {
        if (envName === 'document') hasBeginDoc = true;
        envStack.push({ name: envName, line: lineNo });
      } else {
        if (envName === 'document') hasEndDoc = true;
        const top = envStack.pop();
        if (!top) {
          return {
            valid: false,
            error: `Unexpected \\end{${envName}} without matching \\begin.`,
            line: lineNo,
          };
        }
        if (top.name !== envName) {
          return {
            valid: false,
            error: `Environment mismatch: expected \\end{${top.name}} (opened line ${top.line}), found \\end{${envName}}.`,
            line: lineNo,
          };
        }
      }
    }
  }

  if (braceStack.length > 0) {
    return {
      valid: false,
      error: `Unclosed opening brace \`{\` opened at line ${braceStack[braceStack.length - 1]}.`,
      line: braceStack[braceStack.length - 1],
    };
  }

  if (envStack.length > 0) {
    const top = envStack[envStack.length - 1]!;
    return {
      valid: false,
      error: `Unclosed environment \\begin{${top.name}} opened at line ${top.line}.`,
      line: top.line,
    };
  }

  if (!hasBeginDoc || !hasEndDoc) {
    return {
      valid: false,
      error: 'LaTeX resume must contain \\begin{document} and \\end{document}.',
      line: hasBeginDoc ? lines.length : 1,
    };
  }

  return { valid: true };
}

function readBalancedArg(
  input: string,
  startIdx: number,
): { value: string; nextIndex: number } | null {
  let i = startIdx;
  while (i < input.length && /\s/.test(input[i]!)) i++;
  if (input[i] !== '{') return null;

  let depth = 0;
  let value = '';
  for (let p = i; p < input.length; p++) {
    const ch = input[p]!;
    if (ch === '\\' && p + 1 < input.length) {
      value += ch + input[p + 1]!;
      p += 1;
      continue;
    }
    if (ch === '{') {
      if (depth > 0) value += ch;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return { value, nextIndex: p + 1 };
      }
      value += ch;
    } else {
      value += ch;
    }
  }
  return null;
}

function readOptionalBracketArg(
  input: string,
  startIdx: number,
): { value: string; nextIndex: number } | null {
  let i = startIdx;
  while (i < input.length && /\s/.test(input[i]!)) i++;
  if (input[i] !== '[') return null;

  let depth = 0;
  let value = '';
  for (let p = i; p < input.length; p++) {
    const ch = input[p]!;
    if (ch === '\\' && p + 1 < input.length) {
      value += ch + input[p + 1]!;
      p += 1;
      continue;
    }
    if (ch === '[') {
      if (depth > 0) value += ch;
      depth += 1;
    } else if (ch === ']') {
      depth -= 1;
      if (depth === 0) return { value, nextIndex: p + 1 };
      value += ch;
    } else {
      value += ch;
    }
  }
  return null;
}

const NON_PRINTING_TEX_COMMANDS = new Set([
  'small',
  'footnotesize',
  'scriptsize',
  'tiny',
  'normalsize',
  'large',
  'Large',
  'LARGE',
  'huge',
  'Huge',
  'bfseries',
  'itshape',
  'mdseries',
  'normalfont',
  'noindent',
  'raggedright',
  'raggedbottom',
  'centering',
  'medskip',
  'smallskip',
  'bigskip',
  'newline',
  'linebreak',
  'par',
  'hline',
  'titlerule',
  'vfill',
  'resumeItemListStart',
  'resumeItemListEnd',
  'resumeSubHeadingListStart',
  'resumeSubHeadingListEnd',
]);

function renderFontAwesomeTypstIcon(_cmd: string, _colorHex: string): string {
  return '';
}

const TWO_ARG_SILENT_COMMANDS = new Set([
  'setlength',
  'addtolength',
  'renewcommand',
  'newcommand',
  'providecommand',
]);

const DEFAULT_LATEX_COLORS: Record<string, string> = {
  black: '#0B102B',
  white: '#FFFFFF',
  gray: '#4F5880',
  darkgray: '#3C3C3C',
  blue: '#0007CD',
  primaryblue: '#466E9B',
  accentblue: '#325A87',
};

function extractLatexColors(texSource: string): Map<string, string> {
  const map = new Map<string, string>(Object.entries(DEFAULT_LATEX_COLORS));

  const rgbRegex =
    /\\definecolor\{([^}]+)\}\{RGB\}\{\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = rgbRegex.exec(texSource)) !== null) {
    const name = m[1]!.trim();
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    map.set(name, `#${toHex(m[2]!)}${toHex(m[3]!)}${toHex(m[4]!)}`);
  }

  const htmlRegex = /\\definecolor\{([^}]+)\}\{HTML\}\{\s*([0-9A-Fa-f]{6})\s*\}/g;
  while ((m = htmlRegex.exec(texSource)) !== null) {
    map.set(m[1]!.trim(), `#${m[2]!}`);
  }

  return map;
}

function wrapStrongIfNeeded(typstInline: string): string {
  const trimmed = typstInline.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#strong[') && trimmed.endsWith(']')) {
    let depth = 0;
    let coversAll = true;
    for (let i = '#strong'.length; i < trimmed.length; i++) {
      const ch = trimmed[i]!;
      if (ch === '\\' && i + 1 < trimmed.length) {
        i += 1;
        continue;
      }
      if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0 && i < trimmed.length - 1) {
          coversAll = false;
          break;
        }
      }
    }
    if (coversAll && depth === 0) return trimmed;
  }
  return `#strong[${trimmed}]`;
}

function unwrapOuterStrong(typstInline: string): string {
  const trimmed = typstInline.trim();
  if (trimmed.startsWith('#strong[') && trimmed.endsWith(']')) {
    const wrapped = wrapStrongIfNeeded(trimmed);
    if (wrapped === trimmed) {
      return trimmed.slice('#strong['.length, -1);
    }
  }
  return trimmed;
}

function convertInlineLatexToTypst(
  raw: string,
  colorMap: Map<string, string> = new Map(Object.entries(DEFAULT_LATEX_COLORS)),
): string {
  let out = '';
  let activeColor: string | null = null;
  let isSmallCaps = false;
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i]!;

    if (ch === '{') {
      const grp = readBalancedArg(raw, i);
      if (grp) {
        out += convertInlineLatexToTypst(grp.value, colorMap);
        i = grp.nextIndex;
        continue;
      }
      i += 1;
      continue;
    }

    if (ch === '}') {
      i += 1;
      continue;
    }

    if (ch === '$') {
      const endMath = raw.indexOf('$', i + 1);
      if (endMath !== -1) {
        const inner = raw.slice(i + 1, endMath);
        const trimmedInner = inner.trim();
        if (
          trimmedInner.length > 0 &&
          trimmedInner.length <= 28 &&
          !/\n/.test(inner) &&
          !/^\d/.test(trimmedInner)
        ) {
          if (trimmedInner === '\\cdot') out += '·';
          else if (trimmedInner === '\\times') out += '×';
          else if (trimmedInner === '|') out += '|';
          else out += escapeTypst(trimmedInner.replace(/\\cdot/g, '·').replace(/\\/g, ''));
          i = endMath + 1;
          continue;
        }
      }
      out += escapeTypst('$');
      i += 1;
      continue;
    }

    if (ch === '\\') {
      const rest = raw.slice(i);
      if (rest.startsWith('\\\\')) {
        out += '\n';
        i += 2;
        const opt = readOptionalBracketArg(raw, i);
        if (opt && /^[-0-9.\s]+(?:pt|em|in|cm|mm|ex)$/.test(opt.value.trim())) {
          i = opt.nextIndex;
        }
        continue;
      }
      if (rest.startsWith('\\|')) {
        out += '|';
        i += 2;
        continue;
      }
      if (rest.startsWith('\\href')) {
        const u = readBalancedArg(raw, i + 5);
        const label = u ? readBalancedArg(raw, u.nextIndex) : null;
        if (u && label) {
          const safeUrl = sanitizeTypstUrl(unescapeLatexUrlArg(u.value));
          const renderedLabel = convertInlineLatexToTypst(label.value, colorMap);
          out += safeUrl ? `#link("${safeUrl}")[${renderedLabel}]` : renderedLabel;
          i = label.nextIndex;
          continue;
        }
      }
      if (rest.startsWith('\\url')) {
        const u = readBalancedArg(raw, i + 4);
        if (u) {
          const cleanUrl = unescapeLatexUrlArg(u.value);
          const safeUrl = sanitizeTypstUrl(cleanUrl);
          out += safeUrl ? `#link("${safeUrl}")[${escapeTypst(cleanUrl)}]` : escapeTypst(cleanUrl);
          i = u.nextIndex;
          continue;
        }
      }

      const cmdMatch = rest.match(/^\\([a-zA-Z]+)\*?/);
      if (cmdMatch) {
        const cmd = cmdMatch[1]!;
        const afterCmd = i + cmdMatch[0].length;
        if (cmd === 'scshape') {
          isSmallCaps = true;
          i = afterCmd;
          if (raw[i] === ' ') i += 1;
          continue;
        }
        if (cmd === 'textsc') {
          const arg = readBalancedArg(raw, afterCmd);
          if (arg) {
            const inner = convertInlineLatexToTypst(arg.value, colorMap);
            if (inner) out += `#smallcaps[${inner}]`;
            i = arg.nextIndex;
            continue;
          }
        }
        if (cmd === 'textbf' || cmd === 'bf') {
          const arg = readBalancedArg(raw, afterCmd);
          if (arg) {
            const inner = convertInlineLatexToTypst(arg.value, colorMap);
            if (inner) out += `#strong[${inner}]`;
            i = arg.nextIndex;
            continue;
          }
        }
        if (cmd === 'emph' || cmd === 'textit' || cmd === 'underline' || cmd === 'it') {
          const arg = readBalancedArg(raw, afterCmd);
          if (arg) {
            const inner = convertInlineLatexToTypst(arg.value, colorMap);
            if (inner) out += `#emph[${inner}]`;
            i = arg.nextIndex;
            continue;
          }
        }
        if (cmd === 'texttt') {
          const arg = readBalancedArg(raw, afterCmd);
          if (arg) {
            out += `#raw(${JSON.stringify(arg.value)})`;
            i = arg.nextIndex;
            continue;
          }
        }
        if (cmd === 'color') {
          const colorArg = readBalancedArg(raw, afterCmd);
          if (colorArg) {
            const hex = colorMap.get(colorArg.value.trim());
            if (hex) activeColor = hex;
            i = colorArg.nextIndex;
            if (raw[i] === ' ') i += 1;
            continue;
          }
        }
        if (cmd === 'textcolor') {
          const colorArg = readBalancedArg(raw, afterCmd);
          const textArg = colorArg ? readBalancedArg(raw, colorArg.nextIndex) : null;
          if (textArg) {
            const hex = colorMap.get(colorArg!.value.trim());
            const rendered = convertInlineLatexToTypst(textArg.value, colorMap);
            if (rendered) {
              out += hex ? `#text(fill: rgb("${hex}"))[${rendered}]` : rendered;
            }
            i = textArg.nextIndex;
            continue;
          }
        }
        if (cmd === 'raisebox') {
          let p = afterCmd;
          const liftArg = readBalancedArg(raw, p);
          if (liftArg) {
            p = liftArg.nextIndex;
            const optH = readOptionalBracketArg(raw, p);
            if (optH) p = optH.nextIndex;
            const optD = readOptionalBracketArg(raw, p);
            if (optD) p = optD.nextIndex;
          }
          i = p;
          continue;
        }
        if (TWO_ARG_SILENT_COMMANDS.has(cmd)) {
          let p = afterCmd;
          const a1 = readBalancedArg(raw, p);
          const a2 = a1 ? readBalancedArg(raw, a1.nextIndex) : null;
          if (a2) p = a2.nextIndex;
          else if (a1) p = a1.nextIndex;
          i = p;
          continue;
        }
        if (/^fa[A-Z]/.test(cmd)) {
          const icon = renderFontAwesomeTypstIcon(cmd, activeColor ?? '#111827');
          if (icon) out += `${icon} `;
          i = afterCmd;
          if (raw.slice(i, i + 2) === '\\ ') i += 2;
          else if (raw[i] === ' ') i += 1;
          continue;
        }
        if (cmd === 'textgreater') {
          out += escapeTypst('>');
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textless') {
          out += escapeTypst('<');
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textamp') {
          out += '&';
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textbar') {
          out += '|';
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textendash') {
          out += '–';
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textemdash') {
          out += '—';
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textbullet') {
          out += '•';
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'LaTeX' || cmd === 'TeX') {
          out += cmd;
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (NON_PRINTING_TEX_COMMANDS.has(cmd)) {
          i = afterCmd;
          if (cmd === 'vspace' || cmd === 'hspace') {
            const arg = readBalancedArg(raw, i);
            if (arg) i = arg.nextIndex;
          } else if (raw[i] === ' ') {
            i += 1;
          }
          continue;
        }
        if (cmd === 'vspace' || cmd === 'hspace') {
          const arg = readBalancedArg(raw, afterCmd);
          i = arg ? arg.nextIndex : afterCmd;
          continue;
        }
        if (cmd === 'textbackslash') {
          out += escapeTypst('\\');
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textasciitilde') {
          out += escapeTypst('~');
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        if (cmd === 'textasciicircum') {
          out += '^';
          i = afterCmd;
          if (raw.slice(i, i + 2) === '{}') i += 2;
          continue;
        }
        const genericArg = readBalancedArg(raw, afterCmd);
        if (genericArg) {
          out += convertInlineLatexToTypst(genericArg.value, colorMap);
          i = genericArg.nextIndex;
          continue;
        }
        i = afterCmd;
        continue;
      }

      if (i + 1 < raw.length) {
        const nextCh = raw[i + 1]!;
        if (nextCh === ' ') {
          out += ' ';
        } else {
          out += escapeTypst(nextCh);
        }
        i += 2;
        continue;
      }
    }

    if (raw.startsWith('---', i)) {
      out += '—';
      i += 3;
      continue;
    }
    if (raw.startsWith('--', i)) {
      out += '–';
      i += 2;
      continue;
    }

    if (ch === '~') {
      out += ' ';
      i += 1;
      continue;
    }

    out += ch === ';' ? '\\;' : escapeTypst(ch);
    i += 1;
  }

  let trimmed = out.trim();
  if (!trimmed) return '';
  if (isSmallCaps) {
    trimmed = `#smallcaps[${trimmed}]`;
  }
  return activeColor ? `#text(fill: rgb("${activeColor}"))[${trimmed}]` : trimmed;
}

function stripLatexComments(tex: string): string {
  return tex
    .split(/\r?\n/)
    .map(stripCommentFromLine)
    .join('\n');
}

function splitUnescapedAmpersands(row: string): string[] {
  const cells: string[] = [];
  let start = 0;
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '&' && !isEscaped(row, i)) {
      cells.push(row.slice(start, i));
      start = i + 1;
    }
  }
  cells.push(row.slice(start));
  return cells;
}

export function transpileLatexResumeToTypst(texSource: string): string {
  const colorMap = extractLatexColors(texSource);
  const accentHex = colorMap.get('accentblue') ?? '#0B102B';

  const hasWideExpand = /\\addtolength\{\\textwidth\}/.test(texSource);
  const marginMatch = texSource.match(/\bmargin\s*=\s*([0-9.]+in)/);
  let explicitMargin = marginMatch?.[1] ?? '';
  if (explicitMargin) {
    const parsedM = parseFloat(explicitMargin);
    if (!Number.isFinite(parsedM) || parsedM < 0.28) explicitMargin = '0.4in';
  }
  const pageMarginExpr = explicitMargin
    ? explicitMargin
    : hasWideExpand
      ? '(x: 0.39in, top: 0.28in, bottom: 0.24in)'
      : '(x: 0.45in, y: 0.4in)';

  const baseFontPt = hasWideExpand ? '9.55pt' : '9.5pt';
  const parLeading = hasWideExpand ? '0.40em' : '0.44em';
  const headingTopGap = hasWideExpand ? '5pt' : '6.5pt';
  const defaultListIndent = hasWideExpand ? '13pt' : '11pt';

  const titleFormatBlock =
    texSource.match(/\\titleformat\{\\section\}\{([\s\S]*?)\}/)?.[1] ?? '';
  const sectionHasBold = /\\bfseries\b/.test(titleFormatBlock);
  const sectionHasSmallCaps = /\\scshape\b/.test(titleFormatBlock);
  // In LaTeX's standard Computer Modern encoding (`article`), `\scshape\bfseries` has no
  // bold-smallcaps glyph and falls back to CMBX12 Bold Title Case (`Work Experience`).
  const sectionHeadingBody =
    sectionHasSmallCaps && !sectionHasBold ? '#smallcaps(it.body)' : '#it.body';
  const sectionHeadingWeight = sectionHasBold || !titleFormatBlock ? 'bold' : 'regular';
  const sectionHeadingSize = sectionHasSmallCaps && !sectionHasBold ? '10.8pt' : '11.4pt';

  const clean = stripLatexComments(texSource);
  const startDocMatch = clean.indexOf('\\begin{document}');
  const endDocMatch = clean.lastIndexOf('\\end{document}');
  const body =
    startDocMatch !== -1
      ? clean.slice(
          startDocMatch + '\\begin{document}'.length,
          endDocMatch > startDocMatch ? endDocMatch : undefined,
        )
      : clean;

  const typLines: string[] = [
    `#set page(paper: "us-letter", margin: ${pageMarginExpr})`,
    `#set text(font: ("Liberation Serif", "DejaVu Serif"), size: ${baseFontPt}, fill: rgb("#000000"))`,
    `#set par(leading: ${parLeading}, spacing: 0.46em, justify: false)`,
    `#set list(indent: ${defaultListIndent}, body-indent: 5pt, spacing: 2.1pt, tight: true, marker: box(baseline: -1.6pt, circle(radius: 1.25pt, fill: rgb("#000000"))))`,
    `#show heading.where(level: 2): it => [`,
    `  #v(${headingTopGap})`,
    `  #text(size: ${sectionHeadingSize}, weight: "${sectionHeadingWeight}", fill: rgb("#000000"))[${sectionHeadingBody}]`,
    `  #v(-7.0pt)`,
    `  #line(length: 100%, stroke: 0.45pt + rgb("#000000"))`,
    `  #v(0pt)`,
    `]`,
    '',
  ];

  // Parse center header block first if present
  let cursorBody = body.trim();
  const centerMatch = cursorBody.match(/\\begin\{center\}([\s\S]*?)\\end\{center\}/);
  if (centerMatch) {
    const rawCenter = centerMatch[1]!;
    const firstHeaderRaw = rawCenter.split(/\\\\(?:\[[-0-9.\s]+(?:pt|em|in|cm|mm|ex)\])?|\n{2,}/)[0] ?? '';
    const titleIsBold = /\\(?:textbf|bfseries)\b/.test(firstHeaderRaw);
    const hasIcons = /\\fa[A-Z]/.test(rawCenter);
    const joinSeparator = hasIcons ? ' #h(7pt) ' : ' · ';
    const headerLines = rawCenter
      .split(/\\\\(?:\[[-0-9.\s]+(?:pt|em|in|cm|mm|ex)\])?|\n{2,}/)
      .map((lineStr) =>
        lineStr
          .split(/\s*~\s*(?:\n\s*)*/)
          .map((part) => convertInlineLatexToTypst(part, colorMap))
          .filter(Boolean)
          .join(joinSeparator),
      )
      .filter(Boolean);
    if (headerLines.length > 0) {
      const titleText = unwrapOuterStrong(headerLines[0]!);
      typLines.push(`#align(center)[`);
      typLines.push(
        titleIsBold
          ? `  #text(size: 20.5pt, weight: "bold")[${titleText}]`
          : `  #text(size: 21.5pt, weight: "regular")[${titleText}]`,
      );
      headerLines.slice(1).forEach((extra, idx) => {
        const lineGap = idx === 0 ? '1pt' : '2.5pt';
        typLines.push(`  \\ #v(${lineGap}) #text(size: 9pt, fill: rgb("#111827"))[${extra}]`);
      });
      typLines.push(`]`);
      typLines.push(`#v(-1.5pt)`);
      typLines.push('');
    }
    cursorBody = cursorBody.replace(centerMatch[0], '');
  }

  let i = 0;
  let bufferParagraph = '';
  const flushParagraph = () => {
    const trimmed = bufferParagraph.replace(/\s+/g, ' ').trim();
    if (trimmed) {
      const rendered = convertInlineLatexToTypst(trimmed, colorMap);
      if (rendered) typLines.push(rendered);
      typLines.push('');
    }
    bufferParagraph = '';
  };

  while (i < cursorBody.length) {
    if (cursorBody.startsWith('\\section', i)) {
      flushParagraph();
      let p = i + '\\section'.length;
      if (cursorBody[p] === '*') p += 1;
      const arg = readBalancedArg(cursorBody, p);
      if (arg) {
        typLines.push(
          `== ${unwrapOuterStrong(convertInlineLatexToTypst(arg.value, colorMap))}`,
        );
        i = arg.nextIndex;
        continue;
      }
    }

    if (
      cursorBody.startsWith('\\begin{tabularx}', i) ||
      cursorBody.startsWith('\\begin{tabular*}', i) ||
      cursorBody.startsWith('\\begin{tabular}', i)
    ) {
      flushParagraph();
      const envName = cursorBody.startsWith('\\begin{tabularx}', i)
        ? 'tabularx'
        : cursorBody.startsWith('\\begin{tabular*}', i)
          ? 'tabular*'
          : 'tabular';
      let p = i + `\\begin{${envName}}`.length;
      if (envName === 'tabular*' || envName === 'tabularx') {
        const widthArg = readBalancedArg(cursorBody, p);
        if (widthArg) p = widthArg.nextIndex;
      }
      const specArg = readBalancedArg(cursorBody, p);
      const specText = specArg?.value ?? '';
      if (specArg) p = specArg.nextIndex;

      let col1Color = '';
      const specColorMatch = specText.match(/\\color\{([^}]+)\}/);
      if (specColorMatch?.[1] && colorMap.has(specColorMatch[1].trim())) {
        col1Color = colorMap.get(specColorMatch[1].trim())!;
      }
      const col1Bold = /\\bfseries/.test(specText) || Boolean(col1Color);

      const endTag = `\\end{${envName}}`;
      const endIdx = cursorBody.indexOf(endTag, p);
      const tableBody = endIdx !== -1 ? cursorBody.slice(p, endIdx) : cursorBody.slice(p);
      const rows = tableBody
        .split(/\\\\(?:\[[-0-9.\s]+(?:pt|em|in|cm|mm|ex)\])?/)
        .map((r) => r.trim())
        .filter(Boolean);

      const tableCells: string[] = [];
      const extraLines: string[] = [];

      for (const row of rows) {
        const cells = splitUnescapedAmpersands(row);
        if (cells.length >= 2) {
          const [leftCell, ...restCells] = cells;
          let leftRendered = convertInlineLatexToTypst(leftCell ?? '', colorMap);
          if (col1Color && leftRendered && !leftRendered.includes('fill:')) {
            leftRendered = `#text(fill: rgb("${col1Color}"))[${leftRendered}]`;
          }
          if (col1Bold && leftRendered) {
            leftRendered = wrapStrongIfNeeded(leftRendered);
          }
          const rightRendered = convertInlineLatexToTypst(restCells.join(' & '), colorMap);
          tableCells.push(`[${leftRendered}], [${rightRendered}]`);
        } else {
          const rendered = convertInlineLatexToTypst(row, colorMap);
          if (rendered) extraLines.push(rendered);
        }
      }

      if (tableCells.length > 0) {
        const colExpr = envName === 'tabularx' ? '(auto, 1fr)' : '(1fr, auto)';
        typLines.push(
          `#table(\n  columns: ${colExpr},\n  stroke: none,\n  inset: (top: 1.0pt, bottom: 1.0pt, left: 0pt, right: 0pt),\n  column-gutter: 8pt,\n  ${tableCells.join(',\n  ')}\n)`,
        );
      }
      for (const l of extraLines) {
        typLines.push(l);
      }
      typLines.push('');
      i = endIdx !== -1 ? endIdx + endTag.length : cursorBody.length;
      continue;
    }

    if (
      cursorBody.startsWith('\\setlength', i) ||
      cursorBody.startsWith('\\addtolength', i)
    ) {
      flushParagraph();
      const cmdLen = cursorBody.startsWith('\\addtolength', i)
        ? '\\addtolength'.length
        : '\\setlength'.length;
      const a1 = readBalancedArg(cursorBody, i + cmdLen);
      const a2 = a1 ? readBalancedArg(cursorBody, a1.nextIndex) : null;
      i = a2 ? a2.nextIndex : a1 ? a1.nextIndex : i + cmdLen;
      continue;
    }

    const matchedListCmd = [
      '\\resumeSubHeadingListStart',
      '\\resumeSubHeadingListEnd',
      '\\resumeItemListStart',
      '\\resumeItemListEnd',
    ].find((cmd) => cursorBody.startsWith(cmd, i));
    if (matchedListCmd) {
      flushParagraph();
      if (matchedListCmd === '\\resumeItemListEnd') typLines.push(`#v(1.5pt)`);
      i += matchedListCmd.length;
      continue;
    }

    if (cursorBody.startsWith('\\resumeSubheading', i)) {
      flushParagraph();
      const a1 = readBalancedArg(cursorBody, i + '\\resumeSubheading'.length);
      const a2 = a1 ? readBalancedArg(cursorBody, a1.nextIndex) : null;
      const a3 = a2 ? readBalancedArg(cursorBody, a2.nextIndex) : null;
      const a4 = a3 ? readBalancedArg(cursorBody, a3.nextIndex) : null;
      if (a1 && a2 && a3 && a4) {
        const titleRaw = convertInlineLatexToTypst(a1.value, colorMap);
        const coloredTitle =
          titleRaw && !titleRaw.includes('fill:') && texSource.includes('\\color{accentblue}')
            ? `#text(fill: rgb("${accentHex}"))[${titleRaw}]`
            : titleRaw;
        const left1 = wrapStrongIfNeeded(coloredTitle);
        const right1 = convertInlineLatexToTypst(a2.value, colorMap);
        const left2 = convertInlineLatexToTypst(a3.value, colorMap);
        const right2 = convertInlineLatexToTypst(a4.value, colorMap);

        typLines.push(
          `#grid(columns: (1fr, auto), [${left1}], [#text(size: 8.8pt, weight: "bold")[${right1}]])`,
        );
        if (left2 || right2) {
          typLines.push(`#v(-1.5pt)`);
          typLines.push(
            `#grid(columns: (1fr, auto), [#emph[#text(size: 8.8pt)[${left2}]]], [#emph[#text(size: 8.8pt)[${right2}]]])`,
          );
        }
        typLines.push(`#v(-1.5pt)`);
        i = a4.nextIndex;
        continue;
      }
    }

    if (cursorBody.startsWith('\\resumeSubSubheading', i)) {
      flushParagraph();
      const a1 = readBalancedArg(cursorBody, i + '\\resumeSubSubheading'.length);
      const a2 = a1 ? readBalancedArg(cursorBody, a1.nextIndex) : null;
      if (a1 && a2) {
        const left = convertInlineLatexToTypst(a1.value, colorMap);
        const right = convertInlineLatexToTypst(a2.value, colorMap);
        typLines.push(
          `#grid(columns: (1fr, auto), [#emph[#text(size: 8.8pt)[${left}]]], [#emph[#text(size: 8.8pt)[${right}]]])`,
        );
        typLines.push(`#v(-1pt)`);
        i = a2.nextIndex;
        continue;
      }
    }

    if (cursorBody.startsWith('\\resumeProjectHeading', i)) {
      flushParagraph();
      const a1 = readBalancedArg(cursorBody, i + '\\resumeProjectHeading'.length);
      const a2 = a1 ? readBalancedArg(cursorBody, a1.nextIndex) : null;
      if (a1 && a2) {
        const rawLeft = convertInlineLatexToTypst(a1.value, colorMap);
        const left = rawLeft.includes('#strong[') ? rawLeft : wrapStrongIfNeeded(rawLeft);
        const right = convertInlineLatexToTypst(a2.value, colorMap);
        typLines.push(
          `#grid(columns: (1fr, auto), [${left}], [#text(size: 8.8pt)[${right}]])`,
        );
        typLines.push(`#v(-1.5pt)`);
        i = a2.nextIndex;
        continue;
      }
    }

    if (cursorBody.startsWith('\\resumeSubItem', i)) {
      flushParagraph();
      const arg1 = readBalancedArg(cursorBody, i + '\\resumeSubItem'.length);
      if (arg1) {
        const arg2 = readBalancedArg(cursorBody, arg1.nextIndex);
        if (arg2) {
          const title = wrapStrongIfNeeded(convertInlineLatexToTypst(arg1.value, colorMap));
          const desc = convertInlineLatexToTypst(arg2.value, colorMap);
          const line = [title, desc].filter(Boolean).join(': ');
          if (line) typLines.push(`- ${line}`);
          i = arg2.nextIndex;
          continue;
        }
        const rendered = convertInlineLatexToTypst(arg1.value, colorMap);
        if (rendered) typLines.push(`- ${rendered}`);
        i = arg1.nextIndex;
        continue;
      }
    }

    if (
      cursorBody.startsWith('\\resumeItem', i) &&
      (i + '\\resumeItem'.length >= cursorBody.length ||
        /[\s{]/.test(cursorBody[i + '\\resumeItem'.length]!))
    ) {
      flushParagraph();
      const arg = readBalancedArg(cursorBody, i + '\\resumeItem'.length);
      if (arg) {
        const rendered = convertInlineLatexToTypst(arg.value, colorMap);
        if (rendered) typLines.push(`- ${rendered}`);
        i = arg.nextIndex;
        continue;
      }
    }

    if (cursorBody.startsWith('\\begin{itemize}', i)) {
      flushParagraph();
      let p = i + '\\begin{itemize}'.length;
      const opt = readOptionalBracketArg(cursorBody, p);
      if (opt) {
        if (/leftmargin\s*=/.test(opt.value)) {
          typLines.push(`#set list(indent: 6pt)`);
        }
        p = opt.nextIndex;
      }
      i = p;
      continue;
    }

    if (cursorBody.startsWith('\\end{itemize}', i)) {
      flushParagraph();
      typLines.push(`#v(1.5pt)`);
      typLines.push(`#set list(indent: ${defaultListIndent})`);
      i += '\\end{itemize}'.length;
      continue;
    }

    if (
      cursorBody.startsWith('\\item', i) &&
      (i + 5 >= cursorBody.length || /[\s{[]/.test(cursorBody[i + 5]!))
    ) {
      flushParagraph();
      let startLine = i + 5;
      const optLabel = readOptionalBracketArg(cursorBody, startLine);
      const labelPrefix = optLabel ? convertInlineLatexToTypst(optLabel.value, colorMap) : '';
      if (optLabel) startLine = optLabel.nextIndex;

      const tail = cursorBody.slice(startLine);
      const stopMatch = tail.match(
        /\n\s*\n|\\item(?=[\s{[]|$)|\\end\{itemize\}|\\section\*?\{|\\resume(?:Subheading|SubSubheading|ProjectHeading|Item|SubItem|ItemListEnd|SubHeadingListEnd)\b/,
      );
      const endOffset = stopMatch?.index ?? tail.length;
      const rawItem = tail.slice(0, endOffset).replace(/\s+/g, ' ').trim();
      const rendered = convertInlineLatexToTypst(rawItem, colorMap);
      const combined = labelPrefix
        ? `${wrapStrongIfNeeded(labelPrefix)}${rendered ? `: ${rendered}` : ''}`
        : rendered;
      if (combined) typLines.push(`- ${combined}`);
      i = startLine + endOffset;
      continue;
    }

    if (cursorBody[i] === '\n') {
      const nextLineEnd = cursorBody.indexOf('\n', i + 1);
      const currentLine = cursorBody.slice(i + 1, nextLineEnd === -1 ? undefined : nextLineEnd);
      if (currentLine.includes('\\hfill')) {
        flushParagraph();
        const [leftPart, ...rightRest] = currentLine.split('\\hfill');
        const cleanRight = rightRest
          .join(' ')
          .replace(/\\\\(?:\[[-0-9.\s]+(?:pt|em|in|cm|mm|ex)\])?\s*$/, '');
        typLines.push(
          `#grid(columns: (1fr, auto), [${convertInlineLatexToTypst(leftPart ?? '', colorMap)}], [#text(size: 9pt, fill: rgb("#4F5880"))[${convertInlineLatexToTypst(cleanRight, colorMap)}]])`,
        );
        i = nextLineEnd === -1 ? cursorBody.length : nextLineEnd;
        continue;
      }
      if (!currentLine.trim()) {
        flushParagraph();
      } else {
        bufferParagraph += ' ';
      }
      i += 1;
      continue;
    }

    bufferParagraph += cursorBody[i]!;
    i += 1;
  }

  flushParagraph();
  return typLines.join('\n');
}

export function resolveLatexBinary(): {
  engine: 'tectonic' | 'xelatex' | 'pdflatex';
  bin: string;
} | null {
  if (process.env.LATEX_BIN && process.env.LATEX_BIN.trim()) {
    const bin = process.env.LATEX_BIN.trim();
    const engine = bin.includes('tectonic')
      ? 'tectonic'
      : bin.includes('xelatex')
        ? 'xelatex'
        : 'pdflatex';
    return { engine, bin };
  }

  for (const engine of ['tectonic', 'xelatex', 'pdflatex'] as const) {
    try {
      const found = execFileSync('which', [engine], { stdio: 'pipe' })
        .toString('utf8')
        .trim();
      if (found) return { engine, bin: found };
    } catch {
      // keep checking
    }
  }
  return null;
}

export interface CompileLatexResult {
  ok: boolean;
  pdfBuffer?: Buffer;
  engine: string;
  compileMs: number;
  error?: string;
  line?: number;
}

export async function compileLatexToPdf(
  texSource: string,
  opts?: { typstBin?: string; preferNativeLatex?: boolean },
): Promise<CompileLatexResult> {
  const startedAt = Date.now();
  const syntax = validateLatexSyntax(texSource);
  if (!syntax.valid) {
    return {
      ok: false,
      engine: 'latex-validator',
      compileMs: Date.now() - startedAt,
      error: syntax.error ?? 'Invalid LaTeX syntax.',
      line: syntax.line,
    };
  }

  const native = opts?.preferNativeLatex === false ? null : resolveLatexBinary();
  const workDir = await mkdtemp(join(tmpdir(), 'placementos-tex-'));
  const texPath = join(workDir, 'resume.tex');
  const pdfPath = join(workDir, 'resume.pdf');

  try {
    if (native) {
      try {
        await writeFile(texPath, texSource, 'utf8');
        const args =
          native.engine === 'tectonic'
            ? ['-X', 'compile', texPath, '--outdir', workDir, '--untrusted']
            : ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', `-output-directory=${workDir}`, texPath];
        await execFileAsync(native.bin, args, {
          timeout: 15000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const pdfBuffer = await readFile(pdfPath);
        if (pdfBuffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
          return {
            ok: true,
            pdfBuffer,
            engine: native.engine,
            compileMs: Date.now() - startedAt,
          };
        }
      } catch {
        // Fall through to deterministic offline Typst TeX bridge
      }
    }

    const typstSource = transpileLatexResumeToTypst(texSource);
    const typPath = join(workDir, 'resume.typ');
    await writeFile(typPath, typstSource, 'utf8');
    await execFileAsync(resolveTypstBinary(opts?.typstBin), ['compile', typPath, pdfPath], {
      timeout: 9000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const pdfBuffer = await readFile(pdfPath);
    if (!pdfBuffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
      return {
        ok: false,
        engine: 'typst-tex-bridge',
        compileMs: Date.now() - startedAt,
        error: 'Compiled output did not produce a valid PDF header.',
      };
    }
    return {
      ok: true,
      pdfBuffer,
      engine: 'typst-tex-bridge',
      compileMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      engine: 'typst-tex-bridge',
      compileMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Unable to compile LaTeX PDF.',
    };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
