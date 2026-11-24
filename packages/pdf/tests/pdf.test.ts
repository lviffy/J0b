import { describe, expect, it } from 'vitest';
import {
  compileLatexToPdf,
  compileResumePdf,
  escapeTypst,
  renderResumeToLatex,
  renderResumeToTypst,
  transpileLatexResumeToTypst,
  validateLatexSyntax,
} from '../src/index.js';
import type { ResumeDocument } from '@placementos/shared';

const sampleDoc: ResumeDocument = {
  templateId: 'classic-ats-v1',
  density: 'standard',
  header: {
    fullName: 'Riya Kulkarni',
    headline: 'Backend & Distributed Systems Engineer',
    email: 'riya@example.com',
    phone: '+91-9876543210',
    location: 'Bengaluru, IN',
    githubUrl: 'https://github.com/riya-dev',
    linkedinUrl: 'https://linkedin.com/in/riya-dev',
    portfolioUrl: '',
  },
  summary: 'Final-year CS engineer focused on PostgreSQL, Redis, and low-latency APIs.',
  experience: [
    {
      title: 'Backend Engineering Intern',
      organization: 'FinPay Systems',
      location: 'Bengaluru',
      dateRange: 'May 2025 - Aug 2025',
      bullets: [
        {
          sourceBulletId: '11111111-1111-4111-8111-111111111111',
          text: 'Cut checkout webhook p99 latency by 42% (190ms to 110ms) with Redis pipelining & $50k infra savings.',
          verificationStatus: 'verified',
          flaggedTokens: [],
        },
      ],
    },
  ],
  projects: [
    {
      title: 'PulseLimiter Gateway',
      techStack: ['Go', 'Redis', 'Docker'],
      proofUrl: 'https://github.com/riya-dev/pulselimiter',
      verificationTier: 'benchmark_verified',
      bullets: [
        {
          sourceBulletId: '22222222-2222-4222-8222-222222222222',
          text: 'Sustained 2,400 RPS under k6 load testing with zero dropped rate-limit windows.',
          verificationStatus: 'verified',
          flaggedTokens: [],
        },
      ],
    },
  ],
  education: [
    {
      institution: 'National Institute of Technology',
      degree: 'B.Tech in Computer Science (CGPA 8.9/10)',
      dateRange: '2022 - 2026',
      location: 'India',
      highlights: [],
    },
  ],
  skills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'k6'],
};

describe('@placementos/pdf', () => {
  it('escapes Typst injection syntax safely and compiles without directive execution', async () => {
    const evil = '#import "@preview/evil": *; #sys.env $math$ [brackets] "quotes"';
    const escaped = escapeTypst(evil);
    expect(escaped).not.toMatch(/(?<!\\)#import/);
    expect(escaped).toContain('\\#import');
    expect(escaped).toContain('\\$math\\$');

    const injectedDoc = {
      ...sampleDoc,
      summary: evil,
    };
    const res = await compileResumePdf(injectedDoc);
    expect(res.pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('compiles a valid ATS PDF via Typst CLI under 5 seconds', async () => {
    const typ = renderResumeToTypst(sampleDoc);
    expect(typ).toContain('Riya Kulkarni');
    const result = await compileResumePdf(sampleDoc);
    expect(result.pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(result.pdfBuffer.byteLength).toBeGreaterThan(2000);
    expect(result.compileMs).toBeLessThan(5000);
  });

  it('validates LaTeX syntax, blocks unsafe primitives, and compiles .tex resumes to PDF', async () => {
    const tex = renderResumeToLatex(sampleDoc);
    expect(tex).toContain('\\begin{document}');
    expect(tex).toContain('sourceBulletId:11111111-1111-4111-8111-111111111111');
    expect(validateLatexSyntax(tex).valid).toBe(true);

    const brokenBrace = tex.replace('\\resumeItem{', '\\resumeItem{{unclosed');
    const badResult = validateLatexSyntax(brokenBrace);
    expect(badResult.valid).toBe(false);
    expect(badResult.line).toBeGreaterThan(1);

    const unsafeTex = tex.replace(
      '\\end{document}',
      '\\immediate\\write18{id}\n\\end{document}',
    );
    const unsafeCheck = validateLatexSyntax(unsafeTex);
    expect(unsafeCheck.valid).toBe(false);
    expect(unsafeCheck.error).toContain('blocked');

    const compiled = await compileLatexToPdf(tex);
    expect(compiled.ok).toBe(true);
    expect(compiled.pdfBuffer?.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(compiled.pdfBuffer?.byteLength).toBeGreaterThan(2000);
  });
});
