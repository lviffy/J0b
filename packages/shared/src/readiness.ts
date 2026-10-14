import type { VerificationTier } from './schemas.js';

export interface ReadinessInput {
  requiredSkills: string[];
  userSkills: string[];
  vaultItems: Array<{
    itemType: string;
    verificationTier: VerificationTier;
  }>;
  completedRoadmapTasks: number;
  totalRoadmapTasks: number;
  tailoredApplicationCount: number;
}

export interface ReadinessBreakdown {
  overallScore: number;
  coreTechStackScore: number;
  proofOfWorkScore: number;
  interviewPrepScore: number;
  matchedSkills: string[];
  missingSkills: string[];
}

/**
 * Deterministic weighted Readiness Score (0–100) across:
 * - Core Tech Stack coverage (45%)
 * - Projects & Verified Proof-of-Work (35%)
 * - Interview Prep & Tailored Execution (20%)
 */
export function computeReadinessScore(input: ReadinessInput): ReadinessBreakdown {
  const userSkillMap = new Map(
    input.userSkills.map((s) => [s.toLowerCase(), s]),
  );

  const uniqueRequired = Array.from(
    new Map(input.requiredSkills.map((s) => [s.toLowerCase(), s])).values(),
  );

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of uniqueRequired) {
    if (userSkillMap.has(skill.toLowerCase())) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const coreTechStackScore =
    uniqueRequired.length === 0
      ? Math.min(100, userSkillMap.size * 10)
      : Math.round((matchedSkills.length / uniqueRequired.length) * 100);

  let proofPoints = 0;
  for (const item of input.vaultItems) {
    if (item.itemType === 'project' || item.itemType === 'experience') {
      if (item.verificationTier === 'benchmark_verified') {
        proofPoints += 40;
      } else if (item.verificationTier === 'repo_verified') {
        proofPoints += 32;
      } else {
        proofPoints += 18;
      }
    }
  }
  const proofOfWorkScore = Math.min(100, proofPoints);

  const taskScore =
    input.totalRoadmapTasks > 0
      ? (input.completedRoadmapTasks / input.totalRoadmapTasks) * 70
      : 0;
  const executionScore = Math.min(30, input.tailoredApplicationCount * 10);
  const interviewPrepScore = Math.min(100, Math.round(taskScore + executionScore));

  const overallScore = Math.min(
    100,
    Math.round(
      coreTechStackScore * 0.45 +
        proofOfWorkScore * 0.35 +
        interviewPrepScore * 0.2,
    ),
  );

  return {
    overallScore,
    coreTechStackScore,
    proofOfWorkScore,
    interviewPrepScore,
    matchedSkills,
    missingSkills,
  };
}
