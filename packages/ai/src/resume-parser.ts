import { generateObject } from 'ai';
import { z } from 'zod';
import {
  extractSkillsFromText,
  normalizeResumeDateToIso,
  normalizeSkillList,
} from '@placementos/shared';
import { getFastModel } from './embeddings.js';

export const ParsedResumeSchema = z.object({
  fullName: z.string().optional(),
  email: z.string().optional(),
  headline: z.string().optional(),
  location: z.string().optional(),
  phone: z.string().optional(),
  graduationYear: z.number().int().min(1990).max(2040).optional(),
  githubUrl: z.string().optional(),
  linkedinUrl: z.string().optional(),
  portfolioUrl: z.string().optional(),
  suggestedTargetRoles: z.array(z.string()).max(3).optional(),
  skills: z.array(z.string()).max(60).optional(),
  items: z.array(
    z.object({
      itemType: z.enum(['experience', 'project', 'education', 'certification']),
      title: z.string(),
      organization: z.string().optional(),
      location: z.string().optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      isCurrent: z.boolean().optional(),
      proofUrl: z.string().optional(),
      skills: z.array(z.string()).optional(),
      bullets: z.array(z.string()).min(1),
    }),
  ),
});

export type ParsedResumeResult = z.infer<typeof ParsedResumeSchema>;

interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
}

interface PdfPageData {
  getAnnotations?: () => Promise<Array<{ url?: string }>>;
  getTextContent: () => Promise<{ items: PdfTextItem[] }>;
}

/**
 * Reconstructs line breaks, horizontal splits (` | `), and embedded PDF URI
 * annotations when invoked as `pdfParse(buffer, { pagerender })`.
 */
export function buildPdfCoordinatePageRenderer() {
  return async (pageData: unknown): Promise<string> => {
    const page = pageData as PdfPageData;
    const urls: string[] = [];
    if (typeof page.getAnnotations === 'function') {
      const annots = await page.getAnnotations().catch(() => []);
      for (const a of annots) {
        if (typeof a.url === 'string' && a.url.trim()) {
          urls.push(a.url.trim());
        }
      }
    }

    const tc = await page.getTextContent();
    let lastY: number | null = null;
    let lastEndX: number | null = null;
    const parts: string[] = [];

    for (const item of tc.items) {
      const str = item.str ?? '';
      if (!str) continue;
      const x = item.transform?.[4] ?? 0;
      const y = item.transform?.[5] ?? 0;
      const w = item.width ?? 0;

      if (lastY !== null && Math.abs(y - lastY) > 3) {
        parts.push('\n');
        lastEndX = null;
      } else if (lastEndX !== null && x - lastEndX > 4) {
        parts.push(x - lastEndX > 22 ? ' | ' : ' ');
      }
      parts.push(str);
      lastY = y;
      lastEndX = x + w;
    }

    if (urls.length > 0) {
      parts.push('\n[[PDF_LINKS]]\n' + Array.from(new Set(urls)).join('\n'));
    }
    return parts.join('');
  };
}

function readBracedArg(src: string, idx: number): { value: string; nextIndex: number } | null {
  let p = idx;
  while (p < src.length && /\s/.test(src[p]!)) p += 1;
  if (src[p] !== '{') return null;
  let depth = 0;
  const start = p + 1;
  for (let i = p; i < src.length; i++) {
    const ch = src[i]!;
    if (ch === '\\' && i + 1 < src.length) {
      i += 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return { value: src.slice(start, i), nextIndex: i + 1 };
    }
  }
  return null;
}

function stripInlineTex(raw: string, harvestedLinks: string[]): string {
  let s = raw.replace(/\\href\{([^}]*)\}\{([^}]*)\}/g, (_m, u: string, label: string) => {
    const cleanUrl = u.trim();
    if (/^(?:https?:|mailto:)/i.test(cleanUrl)) harvestedLinks.push(cleanUrl);
    return `${label} `;
  });
  s = s
    .replace(/\\textgreater(?:\{\})?/g, '>')
    .replace(/\\textless(?:\{\})?/g, '<')
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\\$/g, '$')
    .replace(/\\_/g, '_')
    .replace(/\$\|\$/g, ' | ')
    .replace(/\\fa[A-Z][a-zA-Z]*/g, ' ')
    .replace(/\\raisebox\{[^}]*\}(?:\[[^\]]*\])*/g, ' ')
    .replace(/\\color\{[^}]*\}/g, ' ')
    .replace(/\\vspace\{[^}]*\}|\\hspace\{[^}]*\}/g, ' ')
    .replace(/\\(?:textbf|textit|emph|small|large|Large|LARGE|huge|Huge|scshape|textsc|underline)\b/g, ' ')
    .replace(/--/g, ' – ')
    .replace(/[{}~]/g, ' ')
    .replace(/\\\\/g, '\n')
    .replace(/[ \t]{2,}/g, ' ');
  return s.trim();
}

/**
 * Normalizes a `.tex` resume into structured plain lines with `• ` bullets and `[[PDF_LINKS]]`.
 */
export function normalizeLatexResumeToText(source: string): string {
  if (!/\\documentclass|\\begin\{document\}|\\resumeSubheading/.test(source)) {
    return source;
  }

  const harvestedLinks: string[] = [];
  const docStart = source.indexOf('\\begin{document}');
  const docEnd = source.lastIndexOf('\\end{document}');
  let body =
    docStart !== -1
      ? source.slice(
          docStart + '\\begin{document}'.length,
          docEnd > docStart ? docEnd : undefined,
        )
      : source;

  body = body
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|[^\\])%.*$/, '$1'))
    .join('\n');

  const lines: string[] = [];
  let cursor = 0;

  while (cursor < body.length) {
    while (cursor < body.length && (body[cursor] === ' ' || body[cursor] === '\t' || body[cursor] === '\n')) {
      cursor += 1;
    }
    if (cursor >= body.length) break;

    if (body.startsWith('\\section', cursor)) {
      let p = cursor + '\\section'.length;
      if (body[p] === '*') p += 1;
      const arg = readBracedArg(body, p);
      if (arg) {
        lines.push('', stripInlineTex(arg.value, harvestedLinks));
        cursor = arg.nextIndex;
        continue;
      }
    }

    if (body.startsWith('\\resumeSubheading', cursor)) {
      const a1 = readBracedArg(body, cursor + '\\resumeSubheading'.length);
      const a2 = a1 ? readBracedArg(body, a1.nextIndex) : null;
      const a3 = a2 ? readBracedArg(body, a2.nextIndex) : null;
      const a4 = a3 ? readBracedArg(body, a3.nextIndex) : null;
      if (a1 && a2 && a3 && a4) {
        const line1 = [stripInlineTex(a1.value, harvestedLinks), stripInlineTex(a2.value, harvestedLinks)]
          .filter(Boolean)
          .join(' | ');
        const line2 = [stripInlineTex(a3.value, harvestedLinks), stripInlineTex(a4.value, harvestedLinks)]
          .filter(Boolean)
          .join(' | ');
        if (line1) lines.push(line1);
        if (line2) lines.push(line2);
        cursor = a4.nextIndex;
        continue;
      }
    }

    if (body.startsWith('\\resumeProjectHeading', cursor)) {
      const a1 = readBracedArg(body, cursor + '\\resumeProjectHeading'.length);
      const a2 = a1 ? readBracedArg(body, a1.nextIndex) : null;
      if (a1 && a2) {
        const pLine = [stripInlineTex(a1.value, harvestedLinks), stripInlineTex(a2.value, harvestedLinks)]
          .filter(Boolean)
          .join(' | ');
        if (pLine) lines.push(pLine);
        cursor = a2.nextIndex;
        continue;
      }
    }

    if (
      body.startsWith('\\resumeItem', cursor) &&
      !body.startsWith('\\resumeItemList', cursor)
    ) {
      const a1 = readBracedArg(body, cursor + '\\resumeItem'.length);
      if (a1) {
        const bullet = stripInlineTex(a1.value, harvestedLinks);
        if (bullet) lines.push(`• ${bullet}`);
        cursor = a1.nextIndex;
        continue;
      }
    }

    const nl = body.indexOf('\n', cursor);
    const nextIdx = nl === -1 ? body.length : nl + 1;
    const rawLine = body.slice(cursor, nl === -1 ? body.length : nl).trim();
    cursor = nextIdx;

    if (
      !rawLine ||
      /^\\(?:begin|end)\{(?:center|document|itemize|tabularx?)\}|^\\resume(?:SubHeading|Item)List|^\\setlength/.test(
        rawLine,
      )
    ) {
      continue;
    }

    if (rawLine.startsWith('\\item') || /^\\small\\item\b/.test(rawLine)) {
      const cleaned = stripInlineTex(rawLine.replace(/^\\(?:small\\)?item\b/, ''), harvestedLinks);
      if (cleaned) lines.push(`• ${cleaned}`);
      continue;
    }

    const tabularRow = rawLine.replace(/\\\\\s*$/, '');
    if (/(^|[^\\])&/.test(tabularRow)) {
      const cols = tabularRow
        .split(/(?<!\\)&/)
        .map((c) => stripInlineTex(c, harvestedLinks))
        .filter(Boolean);
      if (cols.length > 0) lines.push(cols.join(' | '));
      continue;
    }

    const stripped = stripInlineTex(rawLine, harvestedLinks);
    if (stripped) lines.push(stripped);
  }

  if (harvestedLinks.length > 0) {
    lines.push('[[PDF_LINKS]]', ...Array.from(new Set(harvestedLinks)));
  }
  return lines.join('\n');
}

const DATE_RANGE_REGEX =
  /\b((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}|\d{4}-\d{2}|\d{4})\s*(?:[–—-]+|\bto\b)\s*(Present|Current|Ongoing|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}|\d{4}-\d{2}|\d{4})\b/i;

const SINGLE_MONTH_YEAR_REGEX =
  /\b((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})\b/i;

const SECTION_HEADERS: Array<{
  pattern: RegExp;
  kind: 'experience' | 'project' | 'education' | 'certification' | 'skills' | 'leadership' | 'summary';
}> = [
  { pattern: /^(?:work\s+)?experiences?$|^internships?$|^employment$/i, kind: 'experience' },
  { pattern: /^(?:technical\s+)?projects?$|^selected\s+projects?$/i, kind: 'project' },
  { pattern: /^(?:technical\s+)?skills(?:\s*&\s*tools)?$|^core\s+competencies$/i, kind: 'skills' },
  { pattern: /^education$|^academics?$/i, kind: 'education' },
  { pattern: /^certifications?$|^awards?$|^honors?$/i, kind: 'certification' },
  { pattern: /^leadership\b|^extracurricular\b|^activities\b/i, kind: 'leadership' },
  { pattern: /^summary$|^profile$|^about$/i, kind: 'summary' },
];

const SKILL_PREFIXES = [
  'Programming Languages',
  'Backend & Databases',
  'Cloud & DevOps',
  'Tools & Platforms',
  'AI & Systems',
  'Frontend',
  'Backend',
  'Databases',
  'Languages',
  'Frameworks',
  'Libraries',
  'Tools',
  'DevOps',
];

function extractExplicitSkillTokens(lines: string[]): string[] {
  const tokens: string[] = [];
  for (const line of lines) {
    let body = line;
    for (const prefix of SKILL_PREFIXES) {
      if (body.toLowerCase().startsWith(prefix.toLowerCase())) {
        body = body.slice(prefix.length).replace(/^[:|\-\s]+/, '');
        break;
      }
    }
    const colonIdx = body.indexOf(':');
    if (colonIdx !== -1 && colonIdx < 30) {
      body = body.slice(colonIdx + 1);
    }
    const sanitizedBody = body.replace(/\([^)]*\)/g, '');
    for (const part of sanitizedBody.split(/[,|•·]/)) {
      const clean = part.replace(/[()]/g, '').trim();
      if (clean.length >= 2 && clean.length <= 32 && !/\d{4}/.test(clean)) {
        tokens.push(clean);
      }
    }
  }
  return tokens;
}

function cleanDecorations(line: string): string {
  return line
    .replace(/[\u0080-\u009f\uf000-\uf8ff]/g, ' ')
    .replace(/[ƒ€#ï§]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchBestProofUrl(label: string, urls: string[]): string | undefined {
  const lowerWords = label
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !['project', 'link', 'live', 'builder', 'platform', 'powered'].includes(w));
  for (const word of lowerWords) {
    const hit = urls.find((u) => {
      try {
        const parsed = new URL(u);
        if (parsed.protocol === 'mailto:') return false;
        const target = `${parsed.hostname}${parsed.pathname}`.toLowerCase();
        return target.includes(word);
      } catch {
        return false;
      }
    });
    if (hit) return hit.replace(/\/$/, '');
  }
  return undefined;
}

function inferTargetRoles(headline: string | undefined, items: ParsedResumeResult['items']): string[] {
  const combined = `${headline ?? ''} ${items.map((i) => `${i.title} ${i.bullets.slice(0, 2).join(' ')}`).join(' ')}`.toLowerCase();
  const inferred: string[] = [];
  if (/full[- ]stack/.test(combined)) inferred.push('Full-Stack New Grad');
  if (/backend|rest\s+api|distributed|postgresql|fastapi/.test(combined)) inferred.push('Backend SWE Intern');
  if (/platform|devops|cloud|infra|sre|kubernetes|blockchain/.test(combined)) {
    inferred.push('Platform / Infra Engineer');
  }
  if (/ai-driven|llm|ml|data\s+scientist|rag|multi-agent/.test(combined)) inferred.push('Data / ML Engineer');
  if (/frontend|next\.js|react\s+native|ui\b/.test(combined)) inferred.push('Frontend Product Engineer');
  if (inferred.length === 0 && /software\s+engineer|developer|swe/.test(combined)) {
    inferred.push('Backend SWE Intern');
  }
  return Array.from(new Set(inferred)).slice(0, 3);
}

function parseProfileSignals(text: string, headerLines: string[], linkUrls: string[]) {
  const mailto = linkUrls.find((u) => u.startsWith('mailto:'))?.slice('mailto:'.length);
  const inlineEmail = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0];
  const email = (mailto || inlineEmail)?.trim();

  const linkedinUrl =
    linkUrls.find((u) => /linkedin\.com\/in\//i.test(u)) ??
    text.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[^\s|),]+/i)?.[0];

  const githubUrls = [
    ...linkUrls.filter((u) => /github\.com\//i.test(u)),
    ...(text.match(/https?:\/\/(?:www\.)?github\.com\/[^\s|),]+/gi) ?? []),
  ];
  // Top-level profile has path `/username` (only 1 non-empty segment)
  let githubUrl = githubUrls.find((u) => {
    try {
      const segs = new URL(u).pathname.split('/').filter(Boolean);
      return segs.length === 1;
    } catch {
      return false;
    }
  });
  if (!githubUrl) {
    const handleMatch = headerLines.join(' ').match(/@([a-zA-Z0-9-]{2,39})\b/);
    if (handleMatch && !headerLines.join(' ').includes(`@${handleMatch[1]}.`)) {
      githubUrl = `https://github.com/${handleMatch[1]}`;
    }
  }

  let portfolioUrl = linkUrls.find((u) => {
    if (!/^https?:\/\//i.test(u)) return false;
    return !/linkedin\.com|github\.com|mailto:/i.test(u) && headerLines.some((l) => {
      try {
        const host = new URL(u).hostname.replace(/^www\./, '');
        return l.toLowerCase().includes(host.toLowerCase());
      } catch {
        return false;
      }
    });
  });
  if (!portfolioUrl) {
    for (const l of headerLines) {
      const domainMatch = l.match(/\b([a-z0-9-]+\.(?:in|dev|io|me|co|com|org|app))\b/i);
      if (
        domainMatch &&
        !/gmail\.com|yahoo\.com|outlook\.com|linkedin\.com|github\.com/i.test(domainMatch[1]!)
      ) {
        portfolioUrl = `https://${domainMatch[1]!.toLowerCase()}`;
        break;
      }
    }
  }

  const phoneMatch = headerLines
    .join(' ')
    .match(/(?:\+\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)\d{3,5}[\s-]?\d{3,5}/);
  const phone = phoneMatch?.[0]?.replace(/\s+/g, ' ').trim();

  let fullName: string | undefined;
  let headline: string | undefined;
  let location: string | undefined;

  for (const rawHeader of headerLines) {
    const cleaned = cleanDecorations(rawHeader);
    if (!cleaned) continue;
    if (!fullName && cleaned.length >= 3 && cleaned.length <= 55 && !cleaned.includes('@') && !/\d{4,}/.test(cleaned) && !/https?:/i.test(cleaned)) {
      fullName = cleaned;
      continue;
    }
    if (
      fullName &&
      !headline &&
      cleaned.length >= 4 &&
      cleaned.length <= 75 &&
      !cleaned.includes('@') &&
      !/\+\d{2}/.test(cleaned) &&
      !/https?:/i.test(cleaned)
    ) {
      headline = cleaned;
      continue;
    }
    const locMatch = cleaned.match(/\b([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*,\s*(?:[A-Z]{2}|[A-Z][a-zA-Z\s]+))\b/);
    if (locMatch && !locMatch[1]!.includes('@')) {
      location = locMatch[1]!.trim();
    }
  }

  return {
    email,
    fullName,
    headline,
    location,
    phone,
    githubUrl: githubUrl?.replace(/\/$/, ''),
    linkedinUrl: linkedinUrl?.replace(/\/$/, ''),
    portfolioUrl: portfolioUrl?.replace(/\/$/, ''),
  };
}

function deterministicParseResumeText(rawNormalized: string): ParsedResumeResult {
  const pdfLinksSplit = rawNormalized.split(/\n\[\[PDF_LINKS\]\]\n/);
  const mainBody = pdfLinksSplit[0] ?? rawNormalized;
  const pdfLinksBlock = pdfLinksSplit[1] ?? '';

  const linkUrls = Array.from(
    new Set([
      ...pdfLinksBlock.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      ...(mainBody.match(/https?:\/\/[^\s),]+/gi) ?? []),
    ]),
  );

  const rawLines = mainBody.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Locate first section header
  let firstSectionIdx = rawLines.length;
  for (let i = 0; i < rawLines.length; i++) {
    const cleanH = cleanDecorations(rawLines[i]!);
    if (SECTION_HEADERS.some((s) => s.pattern.test(cleanH))) {
      firstSectionIdx = i;
      break;
    }
  }

  const headerLines = rawLines.slice(0, Math.max(1, Math.min(firstSectionIdx, 8)));
  const profile = parseProfileSignals(mainBody, headerLines, linkUrls);

  const items: ParsedResumeResult['items'] = [];
  const skillLines: string[] = [];

  type SectionKind = 'experience' | 'project' | 'education' | 'certification' | 'skills' | 'leadership' | 'summary';
  let currentSection: SectionKind = 'experience';
  let activeItem: ParsedResumeResult['items'][number] | null = null;
  let graduationYear: number | undefined;
  let eduLocation: string | undefined;

  const flushActiveItem = () => {
    if (!activeItem) return;
    const validBullets = activeItem.bullets.map((b) => b.trim()).filter((b) => b.length >= 6);
    if (validBullets.length === 0) {
      validBullets.push(
        activeItem.organization
          ? `${activeItem.title} at ${activeItem.organization}`
          : activeItem.title,
      );
    }
    const itemSkills = normalizeSkillList([
      ...extractSkillsFromText(activeItem.title),
      ...validBullets.flatMap((b) => extractSkillsFromText(b)),
    ]);
    items.push({
      ...activeItem,
      bullets: validBullets,
      skills: itemSkills,
    });
    activeItem = null;
  };

  for (let idx = firstSectionIdx; idx < rawLines.length; idx++) {
    const line = rawLines[idx]!;
    const cleanLine = cleanDecorations(line);
    if (!cleanLine) continue;

    const sectionHit = SECTION_HEADERS.find((s) => s.pattern.test(cleanLine));
    if (sectionHit) {
      flushActiveItem();
      currentSection = sectionHit.kind;
      continue;
    }

    if (currentSection === 'skills') {
      skillLines.push(cleanLine);
      continue;
    }

    if (currentSection === 'summary') {
      skillLines.push(cleanLine);
      continue;
    }

    const isBulletStart = /^[•\-*▪]\s*/.test(line);
    if (isBulletStart) {
      const bulletText = cleanDecorations(line.replace(/^[•\-*▪]\s*/, ''));
      if (!bulletText) continue;
      if (!activeItem) {
        if (currentSection === 'leadership') {
          activeItem = {
            itemType: 'certification',
            title: 'Leadership & Extracurricular Activities',
            bullets: [bulletText],
          };
        } else {
          activeItem = {
            itemType: currentSection === 'education' ? 'education' : currentSection,
            title: 'Imported Experience',
            bullets: [bulletText],
          };
        }
      } else {
        activeItem.bullets.push(bulletText);
      }
      continue;
    }

    // Education lines (Institution + Degree + Graduation Year)
    if (currentSection === 'education') {
      const singleMonth = cleanLine.match(SINGLE_MONTH_YEAR_REGEX);
      const dateRange = cleanLine.match(DATE_RANGE_REGEX);
      const gradMatch = dateRange?.[2]?.match(/\d{4}/) ?? singleMonth?.[1]?.match(/\d{4}/);
      if (gradMatch) {
        const parsedYr = Number(gradMatch[0]);
        if (parsedYr >= 1995 && parsedYr <= 2040) graduationYear = parsedYr;
      }

      if (!activeItem) {
        let headerPart = cleanLine
          .replace(DATE_RANGE_REGEX, '')
          .replace(SINGLE_MONTH_YEAR_REGEX, '')
          .replace(/\|+\s*$/, '')
          .trim();
        headerPart = headerPart.replace(/\s*\|\s*$/, '').trim();
        const commaLoc = headerPart.match(/^(.+?),\s*([A-Za-z\s]+)$/);
        if (commaLoc && !eduLocation && !/university|institute|college/i.test(commaLoc[2]!)) {
          eduLocation = commaLoc[2]!.trim();
        }
        activeItem = {
          itemType: 'education',
          title: headerPart || cleanLine,
          organization: headerPart || cleanLine,
          location: eduLocation,
          startDate: normalizeResumeDateToIso(dateRange?.[1]) ?? undefined,
          endDate:
            normalizeResumeDateToIso(dateRange?.[2] ?? singleMonth?.[1]) ?? undefined,
          bullets: [],
        };
      } else {
        const subLine = cleanLine.replace(/\s*\|\s*/g, ' — ').trim();
        if (subLine) activeItem.bullets.push(subLine);
      }
      continue;
    }

    // Experience / Project header detection vs wrapped bullet continuation
    const hasDateRange = DATE_RANGE_REGEX.test(cleanLine);
    const hasProjectChrome =
      /\b(Project Link|Live Project|View Repo)\b/i.test(cleanLine) || /\|/.test(cleanLine);
    const startsUpperCase = /^[A-Z0-9]/.test(cleanLine);
    const looksLikeProjectTitle =
      currentSection === 'project' &&
      startsUpperCase &&
      (hasProjectChrome ||
        hasDateRange ||
        activeItem === null ||
        (/\s[-–—]\s/.test(cleanLine) && cleanLine.length < 85 && !/[.;,]$/.test(cleanLine)));

    const isFreshHeader =
      (currentSection === 'experience' && (hasDateRange || (startsUpperCase && /\|/.test(cleanLine)))) ||
      looksLikeProjectTitle ||
      (activeItem === null && startsUpperCase && cleanLine.length < 95);

    if (isFreshHeader) {
      flushActiveItem();
      let working = cleanLine;
      let startDate: string | undefined;
      let endDate: string | undefined;
      let isCurrent = false;

      const dateMatch = working.match(DATE_RANGE_REGEX);
      if (dateMatch) {
        startDate = normalizeResumeDateToIso(dateMatch[1]) ?? undefined;
        if (/present|current|ongoing/i.test(dateMatch[2]!)) {
          isCurrent = true;
        } else {
          endDate = normalizeResumeDateToIso(dateMatch[2]) ?? undefined;
        }
        working = working.replace(dateMatch[0], '').trim();
      }

      working = working
        .replace(/\b(Project Link|Live Project|View Repo)\b/gi, '')
        .replace(/\|\s*$/g, '')
        .trim();

      const segments = working.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
      const organization =
        currentSection === 'experience' && segments.length >= 2 ? segments[0] : undefined;
      const title =
        segments.length >= 2 && organization
          ? segments.slice(1).join(' | ')
          : working || 'Imported Entry';
      const proofUrl = matchBestProofUrl(`${organization ?? ''} ${title}`, linkUrls);

      activeItem = {
        itemType:
          currentSection === 'leadership'
            ? 'certification'
            : currentSection === 'certification'
              ? 'certification'
              : currentSection === 'project'
                ? 'project'
                : 'experience',
        title,
        organization,
        startDate,
        endDate,
        isCurrent,
        proofUrl,
        bullets: [],
      };
      continue;
    }

    // Otherwise continuation of previous bullet
    if (activeItem && activeItem.bullets.length > 0) {
      const lastIdx = activeItem.bullets.length - 1;
      activeItem.bullets[lastIdx] = `${activeItem.bullets[lastIdx]!} ${cleanLine}`
        .replace(/\s+/g, ' ')
        .trim();
    } else if (activeItem) {
      activeItem.bullets.push(cleanLine);
    }
  }
  flushActiveItem();

  if (items.length === 0) {
    const fallbackBullets = rawLines.filter((l) => l.length >= 15).slice(0, 6);
    items.push({
      itemType: 'experience',
      title: 'Candidate Career Summary',
      bullets:
        fallbackBullets.length > 0
          ? fallbackBullets
          : ['Built and shipped software engineering projects with automated tests.'],
    });
  }

  const combinedSkills = normalizeSkillList([
    ...extractSkillsFromText(mainBody),
    ...extractExplicitSkillTokens(skillLines),
    ...items.flatMap((it) => it.skills ?? []),
  ]).slice(0, 50);

  return {
    fullName: profile.fullName,
    email: profile.email,
    headline: profile.headline,
    location: profile.location ?? eduLocation,
    phone: profile.phone,
    graduationYear,
    githubUrl: profile.githubUrl,
    linkedinUrl: profile.linkedinUrl,
    portfolioUrl: profile.portfolioUrl,
    suggestedTargetRoles: inferTargetRoles(profile.headline, items),
    skills: combinedSkills,
    items,
  };
}

/**
 * Parses uploaded resume text (or raw LaTeX source / PDF extracted text with `[[PDF_LINKS]]`)
 * into auto-fillable user profile metadata, canonical skills, and Master Vault items.
 */
export async function parseResumeText(rawText: string): Promise<ParsedResumeResult> {
  const normalized = normalizeLatexResumeToText(rawText);
  const deterministic = deterministicParseResumeText(normalized);

  const model = getFastModel();
  if (model) {
    try {
      const { object } = await generateObject({
        model,
        schema: ParsedResumeSchema,
        prompt: `Extract structured candidate profile details (fullName, email, headline, location, phone, graduationYear, githubUrl, linkedinUrl, portfolioUrl, suggestedTargetRoles), canonical technical skills, and Vault items (experience, project, education, certification) from this resume. Preserve EVERY metric, percentage, latency, and technology verbatim inside bullets. Normalize dates to YYYY-MM-DD when possible.\n\nResume Text:\n${normalized.slice(0, 14000)}`,
      });
      if (object.items.length > 0) {
        return {
          fullName: object.fullName || deterministic.fullName,
          email: object.email || deterministic.email,
          headline: object.headline || deterministic.headline,
          location: object.location || deterministic.location,
          phone: object.phone || deterministic.phone,
          graduationYear: object.graduationYear ?? deterministic.graduationYear,
          githubUrl: object.githubUrl || deterministic.githubUrl,
          linkedinUrl: object.linkedinUrl || deterministic.linkedinUrl,
          portfolioUrl: object.portfolioUrl || deterministic.portfolioUrl,
          suggestedTargetRoles:
            object.suggestedTargetRoles && object.suggestedTargetRoles.length > 0
              ? object.suggestedTargetRoles
              : deterministic.suggestedTargetRoles,
          skills: normalizeSkillList([
            ...(object.skills ?? []),
            ...(deterministic.skills ?? []),
          ]).slice(0, 50),
          items: object.items.map((it) => ({
            ...it,
            startDate: normalizeResumeDateToIso(it.startDate) ?? undefined,
            endDate: normalizeResumeDateToIso(it.endDate) ?? undefined,
            skills: normalizeSkillList([
              ...(it.skills ?? []),
              ...it.bullets.flatMap((b) => extractSkillsFromText(b)),
            ]),
          })),
        };
      }
    } catch (err) {
      console.warn('[ai/resume-parse] LLM parse failed, using deterministic parser:', err);
    }
  }

  return deterministic;
}
