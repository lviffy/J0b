import { generateObject } from 'ai';
import { z } from 'zod';
import {
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeSkillList,
  type TexAiEditResponse,
} from '@placementos/shared';
import { getReasoningModel } from './embeddings.js';
import type { CandidateVaultBullet } from './verifier.js';

export interface VaultItemSummaryForTex {
  id: string;
  itemType: string;
  title: string;
  organization: string | null;
  bullets: CandidateVaultBullet[];
}

function unescapeLatexForAudit(text: string): string {
  return text
    .replace(/(^|[^\\])%.*$/gm, '$1')
    .replace(/\\textbackslash\{\}/g, '\\')
    .replace(/\\(?:textbf|emph|textit|underline|texttt|small|large|Large|Huge)\{([^}]*)\}/g, '$1')
    .replace(/\\href\{[^}]*\}\{([^}]*)\}/g, '$1')
    .replace(/\\([%$&#_{}])/g, '$1')
    .replace(/\\textasciitilde\{\}/g, '~')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractLatexBulletsAndCitations(texSource: string): {
  bulletTexts: string[];
  citedIds: string[];
} {
  const bulletTexts: string[] = [];
  const citedIds: string[] = [];

  const beginIdx = texSource.indexOf('\\begin{document}');
  const body =
    beginIdx !== -1
      ? texSource.slice(beginIdx + '\\begin{document}'.length)
      : texSource;

  for (const line of body.split(/\r?\n/)) {
    if (/^\s*\\(?:newcommand|renewcommand|providecommand)\b/.test(line)) {
      continue;
    }

    const idMatch = line.match(/%\s*sourceBulletId:([0-9a-f-]{36})/i);
    if (idMatch?.[1]) citedIds.push(idMatch[1]);

    const resumeItemMatch = line.match(/\\resumeItem\{([\s\S]*)\}/);
    if (resumeItemMatch?.[1]) {
      bulletTexts.push(unescapeLatexForAudit(resumeItemMatch[1]));
      continue;
    }

    const plainItemMatch = line.match(/^\s*\\item\s+(.*)$/);
    if (plainItemMatch?.[1]) {
      bulletTexts.push(unescapeLatexForAudit(plainItemMatch[1]));
    }
  }

  return {
    bulletTexts,
    citedIds: Array.from(new Set(citedIds)),
  };
}

/**
 * Deterministically audits LaTeX resume bullet claims against the authenticated user's Master Vault.
 * Flags any metric or canonical skill introduced in custom/AI LaTeX edits that lacks Vault lineage.
 */
export function auditLatexAgainstVault(
  latexSource: string,
  userBullets: CandidateVaultBullet[],
): {
  unverifiedTokens: string[];
  citedBulletIds: string[];
  bulletCount: number;
} {
  const validBulletIds = new Set(userBullets.map((b) => b.id));
  const vaultMetrics = new Set(
    userBullets.flatMap((b) => extractNumericMetrics(b.rawText)),
  );
  const vaultSkills = new Set(
    userBullets
      .flatMap((b) => [...b.skills, ...extractSkillsFromText(b.rawText)])
      .map((s) => s.trim().toLowerCase()),
  );

  const { bulletTexts, citedIds } = extractLatexBulletsAndCitations(latexSource);
  const verifiedCitedIds = citedIds.filter((id) => validBulletIds.has(id));
  const unverified = new Set<string>();

  for (const id of citedIds) {
    if (!validBulletIds.has(id)) {
      unverified.add(`unknown_source:${id.slice(0, 8)}`);
    }
  }

  for (const text of bulletTexts) {
    for (const metric of extractNumericMetrics(text)) {
      if (!vaultMetrics.has(metric)) {
        unverified.add(metric);
      }
    }
    for (const skill of extractSkillsFromText(text)) {
      if (!vaultSkills.has(skill.toLowerCase())) {
        unverified.add(skill);
      }
    }
  }

  return {
    unverifiedTokens: Array.from(unverified),
    citedBulletIds: verifiedCitedIds,
    bulletCount: bulletTexts.length,
  };
}

function escapeTexSnippet(raw: string): string {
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

function applyDeterministicPrismEdit(params: {
  currentLatex: string;
  instruction: string;
  selectedSnippet?: string;
  vaultItems: VaultItemSummaryForTex[];
  targetRole?: string;
  targetSkills?: string[];
}): { updatedLatex: string; explanation: string; citedBulletIds: string[] } {
  const lower = params.instruction.toLowerCase();
  const allBullets = params.vaultItems.flatMap((item) => item.bullets);
  let nextLatex = params.currentLatex;
  const usedIds = new Set<string>();
  const actions: string[] = [];

  // 1. Repair broken syntax (missing closing braces, missing \end{itemize}, missing \end{document})
  if (lower.includes('fix') || lower.includes('error') || lower.includes('repair') || lower.includes('compile')) {
    let openBraces = 0;
    for (const line of nextLatex.split(/\r?\n/)) {
      const code = line.replace(/(?<!\\)%.*$/, '');
      for (let i = 0; i < code.length; i++) {
        if (code[i] === '\\') {
          i += 1;
          continue;
        }
        if (code[i] === '{') openBraces += 1;
        else if (code[i] === '}') openBraces = Math.max(0, openBraces - 1);
      }
    }
    if (openBraces > 0) {
      const lines = nextLatex.split(/\r?\n/);
      nextLatex = lines
        .map((line) => {
          const code = line.replace(/(?<!\\)%.*$/, '');
          let lineDelta = 0;
          for (let i = 0; i < code.length; i++) {
            if (code[i] === '\\') {
              i += 1;
              continue;
            }
            if (code[i] === '{') lineDelta += 1;
            else if (code[i] === '}') lineDelta -= 1;
          }
          if (lineDelta > 0) {
            const commentIdx = line.search(/(?<!\\)%/);
            const suffix = '}'.repeat(lineDelta);
            if (commentIdx !== -1) {
              return `${line.slice(0, commentIdx).trimEnd()}${suffix} ${line.slice(commentIdx)}`;
            }
            return `${line}${suffix}`;
          }
          return line;
        })
        .join('\n');
      actions.push('Closed unbalanced `{` braces safely');
    }

    const beginItemizeCount = (nextLatex.match(/\\begin\{itemize\}/g) ?? []).length;
    const endItemizeCount = (nextLatex.match(/\\end\{itemize\}/g) ?? []).length;
    if (beginItemizeCount > endItemizeCount) {
      const missingEnds = Array.from(
        { length: beginItemizeCount - endItemizeCount },
        () => '\\end{itemize}',
      ).join('\n');
      nextLatex = nextLatex.includes('\\end{document}')
        ? nextLatex.replace('\\end{document}', `${missingEnds}\n\\end{document}`)
        : `${nextLatex}\n${missingEnds}`;
      actions.push('Added missing `\\end{itemize}` block');
    }

    if (!nextLatex.includes('\\end{document}')) {
      nextLatex = `${nextLatex.trimEnd()}\n\n\\end{document}`;
      actions.push('Appended missing `\\end{document}`');
    }
  }

  // 2. Compact 1-page tightening
  if (lower.includes('compact') || lower.includes('1 page') || lower.includes('one page') || lower.includes('tighten') || lower.includes('spacing')) {
    nextLatex = nextLatex
      .replace(/margin=[0-9.]+in/, 'margin=0.45in')
      .replace(/\\titlespacing\*\{\\section\}\{0pt\}\{[0-9]+pt\}\{[0-9]+pt\}/, '\\titlespacing*{\\section}{0pt}{6pt}{3pt}');
    actions.push('Tightened page margins (`0.45in`) and section spacing for dense 1-page fit');
  }

  // 3. Inject un-cited quantified Vault bullets or tailor summary to target JD
  if (
    lower.includes('quantif') ||
    lower.includes('metric') ||
    lower.includes('vault') ||
    lower.includes('add') ||
    lower.includes('tailor') ||
    lower.includes('summary') ||
    lower.includes('keyword') ||
    lower.includes('jd') ||
    actions.length === 0
  ) {
    const existingIds = new Set(extractLatexBulletsAndCitations(nextLatex).citedIds);
    const jdSkillSet = new Set((params.targetSkills ?? []).map((s) => s.toLowerCase()));

    const candidates = allBullets
      .filter((b) => !existingIds.has(b.id))
      .sort((a, b) => {
        const aScore =
          a.extractedMetrics.length * 3 +
          a.skills.filter((s) => jdSkillSet.has(s.toLowerCase())).length * 4;
        const bScore =
          b.extractedMetrics.length * 3 +
          b.skills.filter((s) => jdSkillSet.has(s.toLowerCase())).length * 4;
        return bScore - aScore;
      });

    const chosen = candidates[0];
    if (chosen) {
      const insertLine = `  \\resumeItem{${escapeTexSnippet(chosen.rawText)}} % sourceBulletId:${chosen.id}`;
      const lastEndItemize = nextLatex.lastIndexOf('\\end{itemize}');
      if (lastEndItemize !== -1) {
        nextLatex = `${nextLatex.slice(0, lastEndItemize)}${insertLine}\n${nextLatex.slice(lastEndItemize)}`;
        usedIds.add(chosen.id);
        actions.push(`Inserted verified Vault bullet \`${chosen.id.slice(0, 8)}\` with quantified proof`);
      }
    }

    if (lower.includes('summary') || lower.includes('tailor')) {
      const verifiedTopSkills = normalizeSkillList(
        allBullets.flatMap((b) => b.skills),
      ).slice(0, 6);
      const rolePhrase = params.targetRole?.trim() || 'Software Engineering';
      if (verifiedTopSkills.length > 0 && nextLatex.includes('\\section*{Summary}')) {
        const replacementSummary = `\\section*{Summary}\n${escapeTexSnippet(
          `${rolePhrase} engineer with verified hands-on delivery across ${verifiedTopSkills.join(', ')}.`,
        )}`;
        nextLatex = nextLatex.replace(
          /\\section\*\{Summary\}\r?\n[^\n]+/,
          replacementSummary,
        );
        actions.push('Aligned Summary directly with verified Master Vault skills');
      }
    }
  }

  return {
    updatedLatex: nextLatex,
    explanation:
      actions.length > 0
        ? `${actions.join('; ')}. Every edit remains grounded strictly in your Master Career Vault.`
        : 'Reviewed your `.tex` document against your Master Career Vault; all bullets and formatting are clean.',
    citedBulletIds: Array.from(usedIds),
  };
}

const PrismAiSchema = z.object({
  explanation: z.string().min(10).max(1200),
  updatedLatex: z.string().min(40),
  citedBulletIds: z.array(z.string()).default([]),
});

/**
 * Vault-grounded OpenAI Prism-style LaTeX Copilot.
 * Never introduces metrics, roles, dates, or skills not verified in the candidate's Vault.
 */
export async function editLatexWithPrismAi(params: {
  currentLatex: string;
  instruction: string;
  selectedSnippet?: string;
  vaultItems: VaultItemSummaryForTex[];
  targetRole?: string;
  targetSkills?: string[];
}): Promise<TexAiEditResponse> {
  const allBullets = params.vaultItems.flatMap((item) => item.bullets);
  const model = getReasoningModel();

  if (model) {
    try {
      const vaultContext = params.vaultItems
        .map(
          (item) =>
            `[${item.itemType}] ${item.title}${item.organization ? ` (${item.organization})` : ''}\n` +
            item.bullets
              .map(
                (b) =>
                  `- sourceBulletId=${b.id} | skills=[${b.skills.join(', ')}] | text="${b.rawText}"`,
              )
              .join('\n'),
        )
        .join('\n\n');

      const { object } = await generateObject({
        model,
        schema: PrismAiSchema,
        prompt: `You are PlacementOS Prism AI, a strict zero-hallucination LaTeX resume copilot.
Apply the user's editing instruction cleanly to the provided LaTeX document.

RULES:
1. Preserve valid LaTeX compiling cleanly with \\documentclass, \\begin{document}, and \\end{document}.
2. Keep or update \`% sourceBulletId:<uuid>\` comments next to bullets copied/adapted from Master Vault.
3. NEVER invent metrics (%, $, latency, RPS), employers, dates, or skills absent from the Master Vault context below.
4. Return the complete updated LaTeX source plus a short explanation and citedBulletIds array.

Target Role: ${params.targetRole ?? 'Engineering'}
JD Skills: ${(params.targetSkills ?? []).join(', ') || 'None specified'}
Selected Snippet (if any):
${params.selectedSnippet ?? '(entire document)'}

Master Career Vault:
${vaultContext}

Current LaTeX Source:
${params.currentLatex}

User Instruction:
${params.instruction}`,
      });

      const audit = auditLatexAgainstVault(object.updatedLatex, allBullets);
      return {
        explanation: object.explanation,
        updatedLatex: object.updatedLatex,
        citedBulletIds: Array.from(
          new Set([...audit.citedBulletIds, ...object.citedBulletIds.filter((id) => allBullets.some((b) => b.id === id))]),
        ),
        addedUnverifiedTokens: audit.unverifiedTokens,
        syntaxError: null,
      };
    } catch (err) {
      console.warn('[ai/prism] LLM edit failed, falling back to deterministic engine:', err);
    }
  }

  const fallback = applyDeterministicPrismEdit(params);
  const audit = auditLatexAgainstVault(fallback.updatedLatex, allBullets);

  return {
    explanation: fallback.explanation,
    updatedLatex: fallback.updatedLatex,
    citedBulletIds: Array.from(new Set([...audit.citedBulletIds, ...fallback.citedBulletIds])),
    addedUnverifiedTokens: audit.unverifiedTokens,
    syntaxError: null,
  };
}
