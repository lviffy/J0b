import { describe, expect, it } from 'vitest';
import { verifyTailoredResume, type CandidateVaultBullet } from '../src/verifier.js';
import { auditLatexAgainstVault, editLatexWithPrismAi } from '../src/latex-copilot.js';
import { parseResumeText } from '../src/resume-parser.js';
import type { ResumeDocument } from '@placementos/shared';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const BULLET_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';

const sourcePool: CandidateVaultBullet[] = [
  {
    id: BULLET_ID,
    userId: USER_ID,
    vaultItemId: ITEM_ID,
    rawText: 'Reduced Redis API cache p99 latency by 42% using Node.js and PostgreSQL.',
    skills: ['Redis', 'Node.js', 'PostgreSQL'],
    extractedMetrics: ['42%'],
  },
];

function makeDoc(text: string, sourceBulletId = BULLET_ID): ResumeDocument {
  return {
    templateId: 'classic-ats-v1',
    density: 'standard',
    header: {
      fullName: 'Aarav Sharma',
      headline: 'Backend Engineer',
      email: 'aarav@example.com',
      phone: '',
      location: 'Bengaluru',
      githubUrl: '',
      linkedinUrl: '',
      portfolioUrl: '',
    },
    summary: 'Backend engineer',
    experience: [
      {
        vaultItemId: ITEM_ID,
        title: 'Software Engineer Intern',
        organization: 'Acme Corp',
        location: 'Remote',
        dateRange: 'May 2025 - Aug 2025',
        bullets: [
          {
            sourceBulletId,
            text,
            verificationStatus: 'verified',
            flaggedTokens: [],
          },
        ],
      },
    ],
    projects: [],
    education: [],
    skills: ['Node.js', 'Redis', 'PostgreSQL'],
  };
}

describe('verifyTailoredResume (anti-hallucination gate)', () => {
  it('passes cleanly when metrics and skills match the source Vault bullet', () => {
    const { document, auditReport } = verifyTailoredResume(
      makeDoc('Cut API p99 latency by 42% by tuning Redis caching and PostgreSQL queries in Node.js.'),
      sourcePool,
      ['Redis', 'Node.js', 'PostgreSQL'],
      ['Redis', 'Node.js', 'Docker'],
    );
    expect(auditReport.unverifiedCount).toBe(0);
    expect(auditReport.verifiedCount).toBe(1);
    expect(document.experience[0]?.bullets[0]?.verificationStatus).toBe('verified');
    expect(auditReport.atsKeywordCoverage).toBe(67);
  });

  it('catches invented numeric metrics (%, $, multipliers)', () => {
    const { document, auditReport } = verifyTailoredResume(
      makeDoc('Reduced API p99 latency by 85% and saved $25k with 3x throughput using Node.js.'),
      sourcePool,
      ['Redis', 'Node.js', 'PostgreSQL'],
      ['Node.js'],
    );
    expect(auditReport.unverifiedCount).toBe(1);
    expect(auditReport.flags[0]?.flagType).toBe('unverified_metric');
    expect(auditReport.flags[0]?.tokens).toEqual(expect.arrayContaining(['85%', '$25k', '3x']));
    expect(document.experience[0]?.bullets[0]?.verificationStatus).toBe('warning_unverified_metric');
  });

  it('catches unverified technical frameworks absent from Master Vault', () => {
    const { document, auditReport } = verifyTailoredResume(
      makeDoc('Reduced Redis cache latency by 42% across Kubernetes and Kafka pipelines.'),
      sourcePool,
      ['Redis', 'Node.js', 'PostgreSQL'],
      ['Kubernetes'],
    );
    expect(auditReport.unverifiedCount).toBe(1);
    expect(auditReport.flags[0]?.flagType).toBe('unverified_skill');
    expect(auditReport.flags[0]?.tokens).toEqual(expect.arrayContaining(['Kubernetes', 'Kafka']));
    expect(document.experience[0]?.bullets[0]?.verificationStatus).toBe('warning_unverified_skill');
  });

  it('rejects foreign or missing sourceBulletId', () => {
    const foreignId = '99999999-9999-4999-8999-999999999999';
    const { auditReport } = verifyTailoredResume(
      makeDoc('Built distributed cache.', foreignId),
      sourcePool,
      ['Redis'],
      ['Redis'],
    );
    expect(auditReport.unverifiedCount).toBe(1);
    expect(auditReport.flags[0]?.flagType).toBe('missing_source');
  });
});

describe('Prism AI LaTeX audit & grounded editing', () => {
  it('detects hallucinated numbers/skills edited directly inside LaTeX bullets', () => {
    const cleanTex = `\\newcommand{\\resumeSubItem}[1]{\\resumeItem{#1}\\vspace{-4pt}}
\\begin{document}
\\section*{Experience}
\\begin{itemize}
  \\resumeItem{Reduced Redis API cache p99 latency by 42\\% using Node.js and PostgreSQL.} % sourceBulletId:${BULLET_ID}
\\end{itemize}
\\end{document}`;
    expect(auditLatexAgainstVault(cleanTex, sourcePool).unverifiedTokens).toHaveLength(0);

    const hallucinatedTex = cleanTex.replace('42\\%', '97\\% with Kubernetes');
    const audit = auditLatexAgainstVault(hallucinatedTex, sourcePool);
    expect(audit.unverifiedTokens).toEqual(expect.arrayContaining(['97%', 'Kubernetes']));
  });

  it('repairs LaTeX syntax and cites Vault bullets without hallucinating', async () => {
    const brokenTex = `\\begin{document}
\\usepackage[margin=0.55in]{geometry}
\\section*{Summary}
Backend builder.
\\section*{Experience}
\\begin{itemize}
  \\resumeItem{Initial bullet`;

    const res = await editLatexWithPrismAi({
      currentLatex: brokenTex,
      instruction: 'Fix LaTeX errors and make compact',
      vaultItems: [
        {
          id: ITEM_ID,
          itemType: 'experience',
          title: 'Software Engineer Intern',
          organization: 'Acme Corp',
          bullets: sourcePool,
        },
      ],
      targetRole: 'Backend Engineer',
      targetSkills: ['Redis', 'Node.js'],
    });

    expect(res.updatedLatex).toContain('margin=0.45in');
    expect(res.updatedLatex).toContain('\\end{itemize}');
    expect(res.updatedLatex).toContain('\\end{document}');
    expect(res.addedUnverifiedTokens).toHaveLength(0);
  });
});

describe('Resume parser auto-fill extraction', () => {
  it('extracts full profile metadata, graduation year, PDF links, skills, and merged items', async () => {
    const sampleResume = `Aarav Mehta
Software Engineer, Undergrad
+91 9876543210 aarav.dev aarav@example.com
Work Experience
Stripe | Backend SWE Intern | May 2025 – Present
• Built idempotent webhooks processing 18,000 events/day using Node.js,
TypeScript, and PostgreSQL
Projects
PulseGateway - API Rate Limiter | Project Link
• Engineered sliding-window rate limits in FastAPI and Redis sustained at
2,400 RPS
Technical Skills
Languages: TypeScript, Python, SQL, Rust
Cloud & DevOps: Docker, Kubernetes, ArgoCD, AWS
Education
IIT Bombay, Maharashtra | July 2027
B.Tech in Computer Science and Engineering | CGPA: 9.1/10

[[PDF_LINKS]]
https://aarav.dev
mailto:aarav@example.com
https://linkedin.com/in/aarav-mehta
https://github.com/aarav-dev
https://github.com/aarav-dev/pulsegateway`;

    const parsed = await parseResumeText(sampleResume);
    expect(parsed.fullName).toBe('Aarav Mehta');
    expect(parsed.email).toBe('aarav@example.com');
    expect(parsed.headline).toBe('Software Engineer, Undergrad');
    expect(parsed.phone).toContain('9876543210');
    expect(parsed.location).toBe('Maharashtra');
    expect(parsed.graduationYear).toBe(2027);
    expect(parsed.githubUrl).toBe('https://github.com/aarav-dev');
    expect(parsed.linkedinUrl).toBe('https://linkedin.com/in/aarav-mehta');
    expect(parsed.portfolioUrl).toBe('https://aarav.dev');
    expect(parsed.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'Python', 'FastAPI', 'PostgreSQL', 'Redis', 'Docker', 'ArgoCD']),
    );
    expect(parsed.items.map((i) => i.title)).toEqual([
      'Backend SWE Intern',
      'PulseGateway - API Rate Limiter',
      'IIT Bombay, Maharashtra',
    ]);
    expect(parsed.items[1]?.proofUrl).toBe('https://github.com/aarav-dev/pulsegateway');
    expect(parsed.items[1]?.bullets).toHaveLength(1);
  });
});
