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

  it('resolves Typst even when PATH omits ~/.local/bin and compiles complex Overleaf/Jake constructs', async () => {
    const prevPath = process.env.PATH;
    const prevTypstBin = process.env.TYPST_BIN;
    try {
      process.env.PATH = '/usr/local/bin:/usr/bin:/bin';
      process.env.TYPST_BIN = 'typst';

      const complexDoc: ResumeDocument = {
        ...sampleDoc,
        header: {
          ...sampleDoc.header,
          githubUrl: 'https://github.com/u%20n#top',
        },
      };
      const generatedTex = renderResumeToLatex(complexDoc);
      expect(validateLatexSyntax(generatedTex).valid).toBe(true);

      const urlCompile = await compileLatexToPdf(generatedTex);
      expect(urlCompile.ok).toBe(true);
      expect(urlCompile.pdfBuffer?.subarray(0, 5).toString('ascii')).toBe('%PDF-');

      const userOverleafTex = `\\documentclass[letterpaper,10pt]{article}
\\usepackage[margin=0.55in]{geometry}
\\begin{document}
\\begin{center}
  \\textbf{\\Huge Riya} (Final Year) \\\\
  \\href{https://linkedin.com/in/riya%20k#projects}{LinkedIn} $|$ Built C# \\& C++ services
\\end{center}
\\section{Education}
\\begin{tabular*}{0.97\\textwidth}{l@{\\extracolsep{\\fill}}r}
  \\textbf{National Institute} & Bengaluru, IN \\\\
  \\textit{B.Tech CS} & May 2026
\\end{tabular*}
\\section*{Projects}
\\resumeProjectHeading{\\textbf{PulseLimiter} (Go, Redis)}{\\href{https://github.com/test}{Repo}}
\\begin{itemize}
  \\item Saved $50k and raised throughput by $25k via \\textbf{C}++ and \\emph{p99}ms worker tuning
  across multi-region nodes.
\\end{itemize}
\\end{document}`;

      expect(validateLatexSyntax(userOverleafTex).valid).toBe(true);
      const customCompile = await compileLatexToPdf(userOverleafTex);
      expect(customCompile.ok).toBe(true);
      expect(customCompile.pdfBuffer?.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    } finally {
      process.env.PATH = prevPath;
      process.env.TYPST_BIN = prevTypstBin;
    }
  });

  it('compiles full Overleaf resume with primaryblue/accentblue colors, raisebox icons, tabularx skills, and mailto href cleanly', async () => {
    const baseGeneratedTex = renderResumeToLatex(sampleDoc);
    expect(baseGeneratedTex).toContain('\\definecolor{primaryblue}{RGB}{70, 110, 155}');
    expect(baseGeneratedTex).toContain('\\definecolor{accentblue}{RGB}{50, 90, 135}');
    expect(baseGeneratedTex).toContain('\\begin{tabularx}{\\textwidth}');
    expect(baseGeneratedTex).toContain('\\resumeSubheading');
    expect(baseGeneratedTex).toContain('\\resumeProjectHeading');

    const fullOverleafTex = `%-------------------------
\\documentclass[letterpaper,11pt]{article}
\\usepackage{enumitem}
\\usepackage[hidelinks]{hyperref}
\\usepackage{titlesec}
\\usepackage{tabularx}
\\usepackage{fontawesome5}
\\usepackage{xcolor}
\\definecolor{primaryblue}{RGB}{70, 110, 155}
\\definecolor{accentblue}{RGB}{50, 90, 135}
\\titleformat{\\section}{\\vspace{-4pt}\\scshape\\raggedright\\large\\bfseries\\color{black}}{}{0em}{}[\\color{black}\\titlerule \\vspace{-5pt}]
\\newcommand{\\resumeItem}[1]{\\item\\small{{#1 \\vspace{-2pt}}}}
\\newcommand{\\resumeSubheading}[4]{\\vspace{-2pt}\\item\\begin{tabular*}{1.0\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}\\textbf{\\color{accentblue}#1} & \\textbf{\\small #2} \\\\\\textit{\\small#3} & \\textit{\\small #4} \\\\\\end{tabular*}\\vspace{-7pt}}
\\newcommand{\\resumeProjectHeading}[2]{\\item\\begin{tabular*}{1.001\\textwidth}{l@{\\extracolsep{\\fill}}r}\\small#1 & \\small#2\\\\\\end{tabular*}\\vspace{-7pt}}
\\newcommand{\\resumeSubHeadingListStart}{\\begin{itemize}[leftmargin=0.0in, label={}]}
\\newcommand{\\resumeSubHeadingListEnd}{\\end{itemize}}
\\newcommand{\\resumeItemListStart}{\\begin{itemize}}
\\newcommand{\\resumeItemListEnd}{\\end{itemize}\\vspace{-5pt}}
\\begin{document}
\\begin{center}
  {\\Huge \\scshape \\color{primaryblue} Rohan Kumar Mohanta} \\\\ \\vspace{1pt}
  \\small \\textit{Software Engineer, Undergrad} \\\\ \\vspace{5pt}
  \\small \\raisebox{-0.1\\height}\\faPhone\\ +91 7077013159 ~ \\href{mailto:contact.rohan.here@gmail.com}{\\raisebox{-0.2\\height}\\faEnvelope\\ \\color{accentblue} contact.rohan.here@gmail.com}
\\end{center}
\\section{Work Experience}
{\\setlength{\\tabcolsep}{0pt}
\\resumeSubHeadingListStart
  \\resumeSubheading{\\small \\href{https://mvpfast.in}{MVPFAST} $|$ Software Engineer Intern}{Mar 2026 -- Present}{}{}
  \\resumeItemListStart
    \\resumeItem{Built \\textbf{full-stack} APIs reducing manual effort by \\textbf{\\textgreater80\\%}.}
  \\resumeItemListEnd
\\resumeSubHeadingListEnd}
\\section{Projects}
\\resumeSubHeadingListStart
  \\resumeProjectHeading{\\textbf{\\color{accentblue}Igriz - AI-Powered dApp Builder}}{\\emph{\\href{https://github.com/lviffy/igriz}{\\color{accentblue}\\faGithub\\ Project Link}}}
  \\resumeItemListStart
    \\resumeItem{Automated \\textbf{125x leverage} & \\textbf{\\$1.5T UPI} workflows; live at \\textbf{blockops.in}; shipped globally.}
  \\resumeItemListEnd
\\resumeSubHeadingListEnd
\\section{Technical Skills}
{\\small
\\begin{tabularx}{\\textwidth}{@{}>{\\bfseries\\color{accentblue}}l X@{}}
Languages & Java, TypeScript, SQL, C++, Rust \\\\
Backend \\& Databases & FastAPI, REST APIs, PostgreSQL \\\\
Cloud \\& DevOps & AWS (EC2, Lambda, S3), Kubernetes, Docker \\\\
\\end{tabularx}}
\\end{document}`;

    expect(validateLatexSyntax(fullOverleafTex).valid).toBe(true);
    const typst = transpileLatexResumeToTypst(fullOverleafTex);
    expect(typst).not.toContain('primaryblue');
    expect(typst).not.toContain('accentblue');
    expect(typst).not.toContain('-0.1');
    expect(typst).not.toContain('-0.2');
    expect(typst).not.toMatch(/(?:^|\n)0pt\b/m);
    expect(typst).not.toContain('tabularx');
    expect(typst).not.toContain('0.0in');
    expect(typst).toContain('Backend & Databases');
    expect(typst).toContain('#466e9b');
    expect(typst).toContain('#325a87');
    expect(typst).toContain('\\>80%');
    expect(typst).toContain('#strong[blockops.in]\\;');
    expect(typst).toContain('mailto:contact.rohan.here@gmail.com');
    expect(typst).toContain('weight: "regular"');
    expect(typst).toContain('[#it.body]');
    expect(typst).toContain('viewBox=\\"0 0 496 512\\"');

    const compiled = await compileLatexToPdf(fullOverleafTex);
    expect(compiled.ok).toBe(true);
    expect(compiled.pdfBuffer?.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
