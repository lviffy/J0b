import { generateObject } from 'ai';
import { z } from 'zod';
import {
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeSkillList,
  type MockInterviewFeedback,
  type ResumeDocument,
} from '@placementos/shared';
import { getFastModel, getReasoningModel } from './embeddings.js';
import { verifyTailoredResume, type CandidateVaultBullet } from './verifier.js';

export const ExtractedJdSchema = z.object({
  requiredSkills: z.array(z.string()).max(25),
  niceToHaveSkills: z.array(z.string()).max(15),
  experienceLevel: z.enum(['intern', 'new_grad', 'junior', 'mid', 'senior', 'unknown']),
});

export async function extractJdSignals(
  jdText: string,
  company: string,
  role: string,
): Promise<z.infer<typeof ExtractedJdSchema>> {
  const deterministicSkills = extractSkillsFromText(jdText);
  const lower = `${role} ${jdText}`.toLowerCase();

  let fallbackLevel: z.infer<typeof ExtractedJdSchema>['experienceLevel'] = 'unknown';
  if (/\bintern\b|\binternship\b/.test(lower)) fallbackLevel = 'intern';
  else if (/new grad|entry level|campus|0-1 years|fresher/.test(lower)) fallbackLevel = 'new_grad';
  else if (/1-3 years|junior/.test(lower)) fallbackLevel = 'junior';
  else if (/3\+ years|senior|staff/.test(lower)) fallbackLevel = 'senior';

  const model = getFastModel();
  if (model) {
    try {
      const { object } = await generateObject({
        model,
        schema: ExtractedJdSchema,
        prompt: `Extract technical requiredSkills, niceToHaveSkills, and experienceLevel from this ${company} - ${role} job description. Keep skill names concise and canonical (e.g., TypeScript, PostgreSQL, Redis, Docker).\n\nJD:\n${jdText.slice(0, 8000)}`,
      });
      return {
        requiredSkills: normalizeSkillList([
          ...object.requiredSkills,
          ...deterministicSkills,
        ]).slice(0, 20),
        niceToHaveSkills: normalizeSkillList(object.niceToHaveSkills).slice(0, 12),
        experienceLevel: object.experienceLevel,
      };
    } catch (err) {
      console.warn('[ai/jd] generateObject failed, using deterministic extraction:', err);
    }
  }

  return {
    requiredSkills: deterministicSkills,
    niceToHaveSkills: [],
    experienceLevel: fallbackLevel,
  };
}

export const ParsedResumeSchema = z.object({
  fullName: z.string().optional(),
  headline: z.string().optional(),
  location: z.string().optional(),
  phone: z.string().optional(),
  githubUrl: z.string().optional(),
  linkedinUrl: z.string().optional(),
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
      bullets: z.array(z.string()).min(1),
    }),
  ),
});

export async function parseResumeText(rawText: string): Promise<z.infer<typeof ParsedResumeSchema>> {
  const model = getFastModel();
  if (model) {
    try {
      const { object } = await generateObject({
        model,
        schema: ParsedResumeSchema,
        prompt: `Parse this candidate resume text into structured Vault items (experience, project, education, certification). Preserve EVERY metric, percentage, latency, and skill verbatim inside bullets. Do not invent facts.\n\nResume Text:\n${rawText.slice(0, 14000)}`,
      });
      if (object.items.length > 0) return object;
    } catch (err) {
      console.warn('[ai/resume-parse] LLM parse failed, using deterministic parser:', err);
    }
  }

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fullName = lines[0] && lines[0].length < 60 && !lines[0].includes('@') ? lines[0] : undefined;
  return {
    fullName,
    items: [
      {
        itemType: 'experience',
        title: 'Imported Experience',
        bullets: lines.filter((l) => l.length >= 15).slice(0, 6),
      },
    ],
  };
}

export interface TailorContext {
  header: ResumeDocument['header'];
  education: ResumeDocument['education'];
  candidateBullets: Array<
    CandidateVaultBullet & {
      itemType: 'experience' | 'project' | 'education' | 'certification';
      itemTitle: string;
      organization: string;
      location: string;
      dateRange: string;
      proofUrl: string;
      verificationTier: 'self_reported' | 'repo_verified' | 'benchmark_verified';
    }
  >;
  allUserVerifiedSkills: string[];
  companyName: string;
  roleTitle: string;
  jdRawText: string;
  requiredSkills: string[];
  templateId: 'classic-ats-v1' | 'compact-ats-v1';
}

const LlmTailorOutputSchema = z.object({
  summary: z.string().max(400),
  experienceBullets: z.array(
    z.object({
      vaultItemId: z.string().uuid(),
      sourceBulletId: z.string().uuid(),
      rewrittenText: z.string().min(10).max(400),
    }),
  ),
  projectBullets: z.array(
    z.object({
      vaultItemId: z.string().uuid(),
      sourceBulletId: z.string().uuid(),
      rewrittenText: z.string().min(10).max(400),
    }),
  ),
});

export async function generateGroundedTailoredResume(ctx: TailorContext) {
  const validIds = new Set(ctx.candidateBullets.map((b) => b.id));
  const byId = new Map(ctx.candidateBullets.map((b) => [b.id, b]));
  const expCandidates = ctx.candidateBullets.filter((b) => b.itemType === 'experience');
  const projCandidates = ctx.candidateBullets.filter((b) => b.itemType === 'project');

  let summary = `Engineer targeting ${ctx.roleTitle} at ${ctx.companyName} with verified experience in ${ctx.allUserVerifiedSkills.slice(0, 6).join(', ') || 'full-stack systems'}.`;
  let selectedExp = expCandidates.slice(0, 6).map((b) => ({
    vaultItemId: b.vaultItemId,
    sourceBulletId: b.id,
    rewrittenText: b.rawText,
  }));
  let selectedProj = projCandidates.slice(0, 6).map((b) => ({
    vaultItemId: b.vaultItemId,
    sourceBulletId: b.id,
    rewrittenText: b.rawText,
  }));

  const model = getReasoningModel();
  if (model && ctx.candidateBullets.length > 0) {
    try {
      const { object } = await generateObject({
        model,
        schema: LlmTailorOutputSchema,
        prompt: `You are a strict zero-hallucination resume editor for ${ctx.companyName} (${ctx.roleTitle}).
RULES:
1. You may ONLY use the candidate bullets listed below.
2. Every output bullet MUST include the exact sourceBulletId and vaultItemId from the input.
3. NEVER invent new metrics, percentages, latencies, dollar figures, dates, or technical skills not present in that bullet or the candidate's verified skills (${ctx.allUserVerifiedSkills.join(', ')}).
4. Tailor phrasing to align with JD skills: ${ctx.requiredSkills.join(', ')}.

CANDIDATE BULLETS:
${ctx.candidateBullets
  .map(
    (b) =>
      `- sourceBulletId=${b.id} | vaultItemId=${b.vaultItemId} | type=${b.itemType} | title=${b.itemTitle} | text="${b.rawText}" | skills=[${b.skills.join(', ')}]`,
  )
  .join('\n')}`,
      });

      const cleanExp = object.experienceBullets.filter((b) => validIds.has(b.sourceBulletId));
      const cleanProj = object.projectBullets.filter((b) => validIds.has(b.sourceBulletId));
      if (cleanExp.length + cleanProj.length > 0) {
        summary = object.summary;
        if (cleanExp.length > 0) selectedExp = cleanExp;
        if (cleanProj.length > 0) selectedProj = cleanProj;
      }
    } catch (err) {
      console.warn('[ai/tailor] LLM tailoring failed, using grounded Vault selection:', err);
    }
  }

  // Group selected bullets by vaultItemId while preserving exact sourceBulletId lineage
  const groupEntries = (
    items: Array<{ vaultItemId: string; sourceBulletId: string; rewrittenText: string }>,
  ) => {
    const map = new Map<
      string,
      {
        meta: TailorContext['candidateBullets'][number];
        bullets: Array<{ sourceBulletId: string; text: string }>;
      }
    >();
    for (const row of items) {
      const meta = byId.get(row.sourceBulletId);
      if (!meta) continue;
      const existing = map.get(meta.vaultItemId);
      if (existing) {
        existing.bullets.push({ sourceBulletId: row.sourceBulletId, text: row.rewrittenText });
      } else {
        map.set(meta.vaultItemId, {
          meta,
          bullets: [{ sourceBulletId: row.sourceBulletId, text: row.rewrittenText }],
        });
      }
    }
    return Array.from(map.values());
  };

  const experience = groupEntries(selectedExp).map(({ meta, bullets }) => ({
    vaultItemId: meta.vaultItemId,
    title: meta.itemTitle,
    organization: meta.organization,
    location: meta.location,
    dateRange: meta.dateRange,
    bullets: bullets.map((b) => ({
      sourceBulletId: b.sourceBulletId,
      text: b.text,
      verificationStatus: 'verified' as const,
      flaggedTokens: [],
    })),
  }));

  const projects = groupEntries(selectedProj).map(({ meta, bullets }) => ({
    vaultItemId: meta.vaultItemId,
    title: meta.itemTitle,
    techStack: meta.skills.slice(0, 6),
    proofUrl: meta.proofUrl,
    verificationTier: meta.verificationTier,
    bullets: bullets.map((b) => ({
      sourceBulletId: b.sourceBulletId,
      text: b.text,
      verificationStatus: 'verified' as const,
      flaggedTokens: [],
    })),
  }));

  const prioritizedSkills = normalizeSkillList([
    ...ctx.requiredSkills.filter((s) =>
      ctx.allUserVerifiedSkills.some((u) => u.toLowerCase() === s.toLowerCase()),
    ),
    ...ctx.allUserVerifiedSkills,
  ]).slice(0, 18);

  const draftDoc: ResumeDocument = {
    templateId: ctx.templateId,
    density: ctx.templateId === 'compact-ats-v1' ? 'compact' : 'standard',
    header: ctx.header,
    summary,
    experience,
    projects,
    education: ctx.education,
    skills: prioritizedSkills,
  };

  return verifyTailoredResume(
    draftDoc,
    ctx.candidateBullets,
    ctx.allUserVerifiedSkills,
    ctx.requiredSkills,
  );
}

export const RoadmapGenerationSchema = z.object({
  tasks: z.array(
    z.object({
      skillName: z.string(),
      taskType: z.enum(['concept', 'drill', 'micro_project']),
      title: z.string(),
      description: z.string(),
      benchmarkCriteria: z.string(),
      sprintWeek: z.number().int().min(1).max(4),
    }),
  ),
});

export async function generateDomainTwistedRoadmap(params: {
  targetRole: string;
  missingSkills: string[];
  existingDomains: string[];
}): Promise<z.infer<typeof RoadmapGenerationSchema>['tasks']> {
  const topMissing = params.missingSkills.slice(0, 4);
  const domainHint = params.existingDomains[0] || 'high-throughput API backend';

  const model = getReasoningModel();
  if (model && topMissing.length > 0) {
    try {
      const { object } = await generateObject({
        model,
        schema: RoadmapGenerationSchema,
        prompt: `Create a targeted 2-week sprint roadmap for a candidate aiming for "${params.targetRole}".
Missing skills to bridge: ${topMissing.join(', ')}.
Existing user domain context: ${domainHint}.
Avoid generic cookie-cutter todo apps! Combine each missing skill with the user's domain and include a measurable benchmarkCriteria (e.g., k6 load test > 2,000 RPS, p99 < 25ms, or 85%+ unit test coverage).
Include concept, drill, and micro_project tasks.`,
      });
      if (object.tasks.length > 0) return object.tasks;
    } catch (err) {
      console.warn('[ai/roadmap] LLM failed, using deterministic sprint generator:', err);
    }
  }

  const tasks: z.infer<typeof RoadmapGenerationSchema>['tasks'] = [];
  topMissing.forEach((skill, idx) => {
    const week = idx < 2 ? 1 : 2;
    tasks.push({
      skillName: skill,
      taskType: 'concept',
      title: `${skill} architecture primitives & failure modes`,
      description: `Review core patterns, concurrency limits, and production trade-offs for ${skill} in ${params.targetRole} systems.`,
      benchmarkCriteria: `Write a concise 1-page architecture note summarizing 3 trade-offs in README.md.`,
      sprintWeek: week,
    });
    tasks.push({
      skillName: skill,
      taskType: 'drill',
      title: `${skill} targeted debugging & latency drill`,
      description: `Solve 3 production-style troubleshooting scenarios applying ${skill} inside ${domainHint}.`,
      benchmarkCriteria: `All 3 automated verification assertions pass with < 50ms p95 overhead.`,
      sprintWeek: week,
    });
    tasks.push({
      skillName: skill,
      taskType: 'micro_project',
      title: `Integrate ${skill} into ${domainHint} with load benchmark`,
      description: `Extend an existing domain module using ${skill}, expose health/metrics endpoints, and ship reproducible automated tests + benchmark scripts in a public GitHub repo.`,
      benchmarkCriteria: `Public GitHub repo with passing CI/tests, README architecture diagram, and reproducible benchmark (> 1,500 req/s or >= 85% coverage).`,
      sprintWeek: week,
    });
  });

  return tasks;
}

export async function draftVaultGroundedAnswer(params: {
  questionText: string;
  companyName?: string;
  roleTitle?: string;
  candidateBullets: Array<{ id: string; itemTitle: string; rawText: string }>;
  maxChars: number;
}): Promise<{
  draft: string;
  sourceBulletIds: string[];
  citedProofs: Array<{ bulletId: string; title: string; rawText: string }>;
}> {
  const top = params.candidateBullets.slice(0, 3);
  if (top.length === 0) {
    return {
      draft:
        'Please add relevant projects or experiences to your Master Career Vault so PlacementOS can draft a grounded response without inventing claims.',
      sourceBulletIds: [],
      citedProofs: [],
    };
  }

  const model = getFastModel();
  if (model) {
    try {
      const { object } = await generateObject({
        model,
        schema: z.object({
          draft: z.string().max(params.maxChars),
          usedBulletIds: z.array(z.string()),
        }),
        prompt: `Answer this job application question under ${params.maxChars} characters for ${params.companyName ?? 'the company'} (${params.roleTitle ?? 'SWE'}). Use ONLY facts and metrics present in the candidate Vault bullets below:\n\nQuestion: ${params.questionText}\n\nBullets:\n${top.map((b) => `- [${b.id}] (${b.itemTitle}): ${b.rawText}`).join('\n')}`,
      });
      const validIds = object.usedBulletIds.filter((id) => top.some((b) => b.id === id));
      const finalIds = validIds.length > 0 ? validIds : top.map((b) => b.id);
      return {
        draft: object.draft.slice(0, params.maxChars),
        sourceBulletIds: finalIds,
        citedProofs: top
          .filter((b) => finalIds.includes(b.id))
          .map((b) => ({ bulletId: b.id, title: b.itemTitle, rawText: b.rawText })),
      };
    } catch (err) {
      console.warn('[ai/qa-draft] fallback used:', err);
    }
  }

  const joined = top
    .map((b) => `In ${b.itemTitle}, I ${b.rawText.charAt(0).toLowerCase()}${b.rawText.slice(1)}`)
    .join(' ');
  const intro = params.companyName
    ? `At ${params.companyName}, my hands-on engineering background aligns closely with this work. `
    : '';
  const draft = `${intro}${joined}`.slice(0, params.maxChars);

  return {
    draft,
    sourceBulletIds: top.map((b) => b.id),
    citedProofs: top.map((b) => ({ bulletId: b.id, title: b.itemTitle, rawText: b.rawText })),
  };
}

export const InboundEmailClassificationSchema = z.object({
  isJobRelated: z.boolean(),
  company: z.string().nullable(),
  stage: z.enum(['applied', 'oa', 'interview', 'offer', 'rejected', 'other']),
  deadlineIso: z.string().nullable(),
  confidence: z.number().min(0).max(1),
});

export async function classifyInboundEmail(input: {
  subject: string;
  senderDomain: string;
  textBody: string;
}): Promise<z.infer<typeof InboundEmailClassificationSchema>> {
  const combined = `${input.subject}\n${input.textBody}`.toLowerCase();

  // Regex pre-filter skips obvious non-job newsletters ($0 LLM cost)
  const jobSignals =
    /(application|thank you for applying|online assessment|hackerrank|codesignal|codility|interview|schedule|offer|regret to inform|unfortunately|move forward|recruiting|talent|greenhouse|lever|ashby|workday)/i;
  if (!jobSignals.test(combined)) {
    return {
      isJobRelated: false,
      company: null,
      stage: 'other',
      deadlineIso: null,
      confidence: 0.1,
    };
  }

  const model = getFastModel();
  if (model) {
    try {
      const { object } = await generateObject({
        model,
        schema: InboundEmailClassificationSchema,
        prompt: `Classify this job-application email into structured metadata. Never echo personal user details.\nSender Domain: ${input.senderDomain}\nSubject: ${input.subject}\nBody snippet: ${input.textBody.slice(0, 2500)}`,
      });
      return object;
    } catch (err) {
      console.warn('[ai/email] fallback classifier used:', err);
    }
  }

  let stage: z.infer<typeof InboundEmailClassificationSchema>['stage'] = 'other';
  if (/offer letter|pleased to offer|extend an offer/.test(combined)) stage = 'offer';
  else if (/unfortunately|not moving forward|other candidates|regret/.test(combined)) stage = 'rejected';
  else if (/interview|phone screen|panel|calendly|meet with/.test(combined)) stage = 'interview';
  else if (/online assessment|hackerrank|codesignal|codility|oa\b|coding challenge/.test(combined))
    stage = 'oa';
  else if (/thank you for applying|application received|applied to/.test(combined)) stage = 'applied';

  const companyMatch = input.subject.match(/(?:at|from|with|to)\s+([A-Z][A-Za-z0-9&.\- ]{1,30})/);
  const company = companyMatch?.[1]?.trim() ?? null;

  // Detect simple relative/ISO deadlines
  const isoMatch = input.textBody.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  const hoursMatch = combined.match(/within\s+(\d{1,3})\s+hours?/);
  const daysMatch = combined.match(/within\s+(\d{1,2})\s+days?/);

  let deadlineIso: string | null = null;
  if (isoMatch) {
    deadlineIso = new Date(`${isoMatch}T18:00:00Z`).toISOString();
  } else if (hoursMatch?.[1]) {
    deadlineIso = new Date(Date.now() + Number(hoursMatch[1]) * 3600 * 1000).toISOString();
  } else if (daysMatch?.[1]) {
    deadlineIso = new Date(Date.now() + Number(daysMatch[1]) * 86400 * 1000).toISOString();
  }

  return {
    isJobRelated: true,
    company,
    stage,
    deadlineIso,
    confidence: stage === 'other' ? 0.6 : 0.88,
  };
}

export function buildMockInterviewQuestions(params: {
  companyName: string;
  roleTitle: string;
  jdSkills: string[];
  vaultBullets: Array<{ id: string; itemTitle: string; rawText: string; skills: string[] }>;
}) {
  const questions: Array<{ question: string; focusSkill: string; sourceBulletId?: string }> = [];
  const topBullets = params.vaultBullets.slice(0, 2);

  for (const bullet of topBullets) {
    questions.push({
      question: `In "${bullet.itemTitle}", you wrote: "${bullet.rawText}". Walk through the exact architectural bottlenecks, measurement methodology, and one trade-off you had to make.`,
      focusSkill: bullet.skills[0] ?? params.jdSkills[0] ?? 'System Design',
      sourceBulletId: bullet.id,
    });
  }

  const gapSkill = params.jdSkills.find(
    (skill) => !params.vaultBullets.some((b) => b.skills.includes(skill)),
  );
  if (gapSkill) {
    questions.push({
      question: `${params.companyName} requires ${gapSkill} for ${params.roleTitle}. How would you design a fault-tolerant service using ${gapSkill} and benchmark its p99 latency under spike load?`,
      focusSkill: gapSkill,
    });
  }

  if (questions.length < 3) {
    questions.push({
      question: `If traffic to your primary project tripled overnight during a ${params.companyName} launch, which database or caching bottleneck breaks first and how would you mitigate it?`,
      focusSkill: params.jdSkills[0] ?? 'Scalability',
    });
  }

  return questions.slice(0, 3);
}

export async function evaluateMockInterview(params: {
  roleTitle: string;
  companyName: string;
  jdSkills: string[];
  answers: Array<{ question: string; answer: string }>;
}): Promise<MockInterviewFeedback> {
  const model = getReasoningModel();
  if (model) {
    try {
      const { object } = await generateObject({
        model,
        schema: z.object({
          overallScore: z.number().int().min(0).max(100),
          rubric: z.object({
            technicalDepth: z.number().int().min(0).max(100),
            starClarity: z.number().int().min(0).max(100),
            vaultAlignment: z.number().int().min(0).max(100),
          }),
          strengths: z.array(z.string()),
          gapAreas: z.array(z.string()),
          suggestedDrills: z.array(
            z.object({
              skillName: z.string(),
              title: z.string(),
              description: z.string(),
            }),
          ),
        }),
        prompt: `Evaluate these mock interview responses for ${params.companyName} (${params.roleTitle}). Check technical depth, STAR clarity, and alignment with JD skills (${params.jdSkills.join(', ')}).\n\n${params.answers.map((a, i) => `Q${i + 1}: ${a.question}\nA${i + 1}: ${a.answer}`).join('\n\n')}`,
      });
      return object;
    } catch (err) {
      console.warn('[ai/mock-interview] fallback rubric used:', err);
    }
  }

  const combinedAnswers = params.answers.map((a) => a.answer).join(' ');
  const metricsMentioned = extractNumericMetrics(combinedAnswers);
  const skillsMentioned = extractSkillsFromText(combinedAnswers);
  const wordCount = combinedAnswers.trim().split(/\s+/).length;

  const technicalDepth = Math.min(95, 50 + skillsMentioned.length * 8 + Math.min(20, Math.floor(wordCount / 15)));
  const starClarity = Math.min(94, 48 + metricsMentioned.length * 10 + (wordCount > 120 ? 22 : 10));
  const vaultAlignment = Math.min(95, 55 + metricsMentioned.length * 8 + skillsMentioned.length * 6);
  const overallScore = Math.round((technicalDepth + starClarity + vaultAlignment) / 3);

  const missing = params.jdSkills.filter((s) => !skillsMentioned.includes(s)).slice(0, 2);

  return {
    overallScore,
    rubric: {
      technicalDepth,
      starClarity,
      vaultAlignment,
    },
    strengths: [
      metricsMentioned.length > 0
        ? `Anchored responses with measurable proof (${metricsMentioned.slice(0, 3).join(', ')}).`
        : 'Addressed architectural reasoning directly.',
      skillsMentioned.length > 0
        ? `Demonstrated concrete vocabulary across ${skillsMentioned.slice(0, 4).join(', ')}.`
        : 'Structured problem-solving flow.',
    ],
    gapAreas: [
      ...(metricsMentioned.length === 0
        ? ['Include baseline vs. post-optimization numbers (p99 latency, RPS, or error rate drop).']
        : []),
      ...missing.map((s) => `Deepen concrete implementation trade-offs for ${s}.`),
    ],
    suggestedDrills: missing.map((skill) => ({
      skillName: skill,
      title: `Explain ${skill} failure recovery & benchmark trade-offs`,
      description: `Prepare a 90-second STAR drill detailing a failure scenario involving ${skill} and how you measured recovery.`,
    })),
  };
}

export function draftBulletsFromGithubMetadata(meta: {
  repoName: string;
  description: string | null;
  readmeExcerpt: string;
  detectedSkills: string[];
  hasTests: boolean;
  stars: number;
}): {
  verificationTier: 'repo_verified' | 'benchmark_verified';
  bullets: string[];
} {
  const skills = normalizeSkillList(meta.detectedSkills);
  const stackStr = skills.slice(0, 5).join(', ') || 'TypeScript and automated tooling';
  const hasBenchmark = /k6|benchmark|rps|latency|p99|lighthouse|vitest|pytest/i.test(
    meta.readmeExcerpt,
  );
  const verificationTier: 'repo_verified' | 'benchmark_verified' =
    meta.hasTests && hasBenchmark ? 'benchmark_verified' : 'repo_verified';

  const bullets = [
    `Engineered ${meta.repoName} using ${stackStr}${meta.description ? ` to ${meta.description.charAt(0).toLowerCase()}${meta.description.slice(1).replace(/\.$/, '')}` : ''}.`,
  ];

  if (meta.hasTests) {
    bullets.push(
      `Implemented automated test coverage and reproducible build verification across ${skills.slice(0, 3).join(', ') || 'core modules'} in ${meta.repoName}.`,
    );
  }
  if (meta.stars >= 5) {
    bullets.push(
      `Published open-source repository ${meta.repoName} earning ${meta.stars} GitHub stars with documented setup and API examples.`,
    );
  }

  return { verificationTier, bullets };
}
