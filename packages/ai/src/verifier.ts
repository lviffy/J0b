import {
  extractNumericMetrics,
  extractSkillsFromText,
  type AuditReport,
  type ResumeDocument,
  type TailoredBullet,
  type VerifierFlag,
} from '@placementos/shared';

export interface CandidateVaultBullet {
  id: string;
  userId: string;
  vaultItemId: string;
  rawText: string;
  skills: string[];
  extractedMetrics: string[];
}

/**
 * Deterministic Post-Synthesis Anti-Hallucination Verifier (database-and-api-spec.md §4).
 *
 * Guarantees:
 * 1. Every tailored bullet references a valid `sourceBulletId` from the user's retrieved candidate pool.
 * 2. Every numeric metric (percentages, currency, multipliers, counts, latencies) in the tailored
 *    bullet already exists in the source Vault bullet.
 * 3. Every canonical technical skill mentioned in the tailored bullet exists in the source bullet's
 *    skills or the user's verified Master Vault skill inventory.
 */
export function verifyTailoredResume(
  document: ResumeDocument,
  candidateBullets: CandidateVaultBullet[],
  allUserVerifiedSkills: readonly string[],
  jdRequiredSkills: readonly string[],
): { document: ResumeDocument; auditReport: AuditReport } {
  const candidateMap = new Map(candidateBullets.map((b) => [b.id, b]));
  const verifiedSkillSet = new Set(
    allUserVerifiedSkills.map((s) => s.trim().toLowerCase()),
  );

  const flags: VerifierFlag[] = [];
  let totalBullets = 0;
  let verifiedCount = 0;
  let globalBulletIndex = 0;

  const verifyBullet = (
    bullet: TailoredBullet,
    section: 'experience' | 'projects',
    entryIndex: number,
  ): TailoredBullet => {
    const idx = globalBulletIndex++;
    totalBullets += 1;

    const source = candidateMap.get(bullet.sourceBulletId);
    if (!source) {
      flags.push({
        bulletIndex: idx,
        section,
        entryIndex,
        sourceBulletId: bullet.sourceBulletId,
        flagType: 'missing_source',
        tokens: [bullet.sourceBulletId],
        message: 'Tailored bullet references an unknown or unauthorized sourceBulletId.',
      });
      return {
        ...bullet,
        verificationStatus: 'warning_unverified_metric',
        flaggedTokens: ['missing_source'],
      };
    }

    // If user already resolved this bullet via Confirm or Revert, preserve verified state cleanly
    if (bullet.userAction === 'reverted') {
      verifiedCount += 1;
      return {
        ...bullet,
        text: source.rawText,
        originalText: source.rawText,
        verificationStatus: 'verified',
        flaggedTokens: [],
      };
    }

    const sourceMetrics = new Set(extractNumericMetrics(source.rawText));
    const outputMetrics = extractNumericMetrics(bullet.text);
    const unverifiedMetrics = outputMetrics.filter((m) => !sourceMetrics.has(m));

    const sourceSkillSet = new Set([
      ...source.skills.map((s) => s.trim().toLowerCase()),
      ...extractSkillsFromText(source.rawText).map((s) => s.toLowerCase()),
      ...verifiedSkillSet,
    ]);
    const outputSkills = extractSkillsFromText(bullet.text);
    const unverifiedSkills = outputSkills.filter(
      (s) => !sourceSkillSet.has(s.toLowerCase()),
    );

    if (unverifiedMetrics.length > 0 && bullet.userAction !== 'confirmed_to_vault') {
      flags.push({
        bulletIndex: idx,
        section,
        entryIndex,
        sourceBulletId: source.id,
        flagType: 'unverified_metric',
        tokens: unverifiedMetrics,
        message: `Unverified metric(s) not found in source Vault bullet: ${unverifiedMetrics.join(', ')}`,
      });
      return {
        ...bullet,
        originalText: source.rawText,
        verificationStatus: 'warning_unverified_metric',
        flaggedTokens: unverifiedMetrics,
      };
    }

    if (unverifiedSkills.length > 0 && bullet.userAction !== 'confirmed_to_vault') {
      flags.push({
        bulletIndex: idx,
        section,
        entryIndex,
        sourceBulletId: source.id,
        flagType: 'unverified_skill',
        tokens: unverifiedSkills,
        message: `Unverified technical skill(s) absent from your Master Vault: ${unverifiedSkills.join(', ')}`,
      });
      return {
        ...bullet,
        originalText: source.rawText,
        verificationStatus: 'warning_unverified_skill',
        flaggedTokens: unverifiedSkills,
      };
    }

    verifiedCount += 1;
    return {
      ...bullet,
      originalText: source.rawText,
      verificationStatus: 'verified',
      flaggedTokens: [],
    };
  };

  const verifiedExperience = document.experience.map((entry, entryIdx) => ({
    ...entry,
    bullets: entry.bullets.map((b) => verifyBullet(b, 'experience', entryIdx)),
  }));

  const verifiedProjects = document.projects.map((entry, entryIdx) => ({
    ...entry,
    bullets: entry.bullets.map((b) => verifyBullet(b, 'projects', entryIdx)),
  }));

  const verifiedDocument: ResumeDocument = {
    ...document,
    experience: verifiedExperience,
    projects: verifiedProjects,
  };

  // Compute ATS keyword coverage across full tailored resume text
  const fullResumeText = [
    verifiedDocument.summary,
    ...verifiedDocument.skills,
    ...verifiedDocument.experience.flatMap((e) => [
      e.title,
      e.organization,
      ...e.bullets.map((b) => b.text),
    ]),
    ...verifiedDocument.projects.flatMap((p) => [
      p.title,
      ...p.techStack,
      ...p.bullets.map((b) => b.text),
    ]),
  ].join(' ');

  const resumeSkillsLower = new Set(
    [
      ...verifiedDocument.skills,
      ...extractSkillsFromText(fullResumeText),
    ].map((s) => s.toLowerCase()),
  );

  const uniqueRequired = Array.from(
    new Map(jdRequiredSkills.map((s) => [s.toLowerCase(), s])).values(),
  );
  const matchedKeywords = uniqueRequired.filter((s) =>
    resumeSkillsLower.has(s.toLowerCase()),
  );
  const missingKeywords = uniqueRequired.filter(
    (s) => !resumeSkillsLower.has(s.toLowerCase()),
  );
  const atsKeywordCoverage =
    uniqueRequired.length === 0
      ? 100
      : Math.round((matchedKeywords.length / uniqueRequired.length) * 100);

  return {
    document: verifiedDocument,
    auditReport: {
      totalBullets,
      verifiedCount,
      unverifiedCount: flags.length,
      atsKeywordCoverage,
      matchedKeywords,
      missingKeywords,
      flags,
    },
  };
}
