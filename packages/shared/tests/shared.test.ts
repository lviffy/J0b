import { describe, expect, it } from 'vitest';
import {
  canonicalizeJdUrl,
  computeJdContentHash,
  computeReadinessScore,
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeResumeDateToIso,
  normalizeSkill,
} from '../src/index.js';

describe('@placementos/shared', () => {
  it('normalizes canonical technical skill aliases', () => {
    expect(normalizeSkill('k8s')).toBe('Kubernetes');
    expect(normalizeSkill('postgres')).toBe('PostgreSQL');
    expect(normalizeSkill('nextjs')).toBe('Next.js');
    expect(normalizeSkill('ts')).toBe('TypeScript');
  });

  it('extracts skills with strict word boundaries', () => {
    const skills = extractSkillsFromText(
      'We build backend APIs in Go, TypeScript, Node.js, and PostgreSQL on Google Cloud.',
    );
    expect(skills).toContain('Go');
    expect(skills).toContain('TypeScript');
    expect(skills).toContain('Node.js');
    expect(skills).toContain('PostgreSQL');
    expect(skills).toContain('GCP');
    expect(skills).not.toContain('Kubernetes');
  });

  it('extracts and normalizes numeric metrics cleanly', () => {
    const metrics = extractNumericMetrics(
      'Reduced p99 latency by 42 % from 1,200 ms to 680 ms, saving $50k/yr across 2.5x traffic.',
    );
    expect(metrics).toContain('42%');
    expect(metrics).toContain('1200ms');
    expect(metrics).toContain('680ms');
    expect(metrics).toContain('$50k');
    expect(metrics).toContain('2.5x');
  });

  it('canonicalizes JD URLs and strips tracking params', () => {
    const url = canonicalizeJdUrl(
      'https://boards.greenhouse.io/stripe/jobs/12345/?utm_source=linkedin&gh_src=abc&team=core#apply',
    );
    expect(url).toBe('https://boards.greenhouse.io/stripe/jobs/12345?team=core');

    const hashA = computeJdContentHash('Senior Backend Engineer - TypeScript & Redis!');
    const hashB = computeJdContentHash('senior  backend engineer   typescript & redis');
    expect(hashA).toBe(hashB);
  });

  it('computes weighted readiness score accurately', () => {
    const breakdown = computeReadinessScore({
      requiredSkills: ['TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
      userSkills: ['TypeScript', 'PostgreSQL'],
      vaultItems: [
        { itemType: 'project', verificationTier: 'repo_verified' },
        { itemType: 'experience', verificationTier: 'self_reported' },
      ],
      completedRoadmapTasks: 2,
      totalRoadmapTasks: 4,
      tailoredApplicationCount: 2,
    });

    expect(breakdown.coreTechStackScore).toBe(50);
    expect(breakdown.proofOfWorkScore).toBe(50);
    expect(breakdown.interviewPrepScore).toBe(55);
    expect(breakdown.overallScore).toBe(51);
    expect(breakdown.matchedSkills).toEqual(['TypeScript', 'PostgreSQL']);
    expect(breakdown.missingSkills).toEqual(['Redis', 'Docker']);
  });

  it('normalizes partial human resume dates into ISO dates cleanly', () => {
    expect(normalizeResumeDateToIso('Mar 2026')).toBe('2026-03-01');
    expect(normalizeResumeDateToIso('July 2028')).toBe('2028-07-01');
    expect(normalizeResumeDateToIso('Present')).toBeNull();
    expect(normalizeResumeDateToIso('invalid-date')).toBeNull();
  });
});
