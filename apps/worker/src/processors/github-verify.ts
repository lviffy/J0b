import { and, eq } from 'drizzle-orm';
import {
  createDb,
  recomputeUserReadiness,
  roadmapTasks,
  vaultBullets,
  vaultItems,
} from '@placementos/db';
import { draftBulletsFromGithubMetadata, generateEmbeddingsBatch } from '@placementos/ai';
import {
  extractNumericMetrics,
  extractSkillsFromText,
  GithubVerifyJobSchema,
  normalizeSkillList,
  type GithubVerifyJob,
} from '@placementos/shared';

function parseGithubRepoUrl(rawUrl: string): { owner: string; repo: string } | null {
  try {
    const url = new URL(rawUrl.trim());
    if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') {
      return null;
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0]!;
    const repo = parts[1]!.replace(/\.git$/, '');
    if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
      return null;
    }
    return { owner, repo };
  } catch {
    return null;
  }
}

export async function processGithubVerify(payload: GithubVerifyJob) {
  const input = GithubVerifyJobSchema.parse(payload);
  const parsed = parseGithubRepoUrl(input.repoUrl);
  if (!parsed) {
    throw new Error('Only public https://github.com/<owner>/<repo> URLs are supported.');
  }

  const db = createDb();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PlacementOS-RepoVerifier/1.0',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  let repoDescription: string | null = null;
  let stars = 0;
  let readmeExcerpt = '';
  let languages: string[] = [];
  let hasTests = false;
  let hasReadme = false;
  let fallbackSelfReported = false;
  let lastCommitAt: string | undefined;

  try {
    const repoRes = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
      { headers, signal: AbortSignal.timeout(8000) },
    );

    if (!repoRes.ok) {
      throw new Error(`GitHub API responded ${repoRes.status}`);
    }

    const repoJson = (await repoRes.json()) as {
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
      pushed_at?: string;
    };

    repoDescription = repoJson.description ?? null;
    stars = repoJson.stargazers_count ?? 0;
    lastCommitAt = repoJson.pushed_at;

    const [langRes, readmeRes, contentsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/languages`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }).catch(() => null),
      fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/readme`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }).catch(() => null),
      fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/contents`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }).catch(() => null),
    ]);

    if (langRes && langRes.ok) {
      const langMap = (await langRes.json()) as Record<string, number>;
      languages = Object.keys(langMap);
    } else if (repoJson.language) {
      languages = [repoJson.language];
    }

    if (readmeRes && readmeRes.ok) {
      const readmeData = (await readmeRes.json()) as { content?: string };
      if (readmeData.content) {
        readmeExcerpt = Buffer.from(readmeData.content, 'base64')
          .toString('utf8')
          .slice(0, 6000);
        hasReadme = true;
      }
    }

    if (contentsRes && contentsRes.ok) {
      const entries = (await contentsRes.json()) as Array<{ name: string }>;
      const names = entries.map((e) => e.name.toLowerCase());
      hasTests = names.some(
        (n) =>
          n.includes('test') ||
          n.includes('spec') ||
          n === 'vitest.config.ts' ||
          n === 'pytest.ini',
      );
      if (names.includes('dockerfile')) languages.push('Docker');
      if (names.includes('package.json')) languages.push('Node.js');
      if (names.includes('go.mod')) languages.push('Go');
      if (names.includes('pyproject.toml') || names.includes('requirements.txt')) {
        languages.push('Python');
      }
    }
  } catch (err) {
    console.warn('[worker/github-verify] Falling back to self_reported:', err);
    fallbackSelfReported = true;
  }

  const detectedSkills = normalizeSkillList([
    ...languages,
    ...extractSkillsFromText(`${repoDescription ?? ''} ${readmeExcerpt}`),
  ]);

  const drafted = draftBulletsFromGithubMetadata({
    repoName: parsed.repo,
    description: repoDescription,
    readmeExcerpt,
    detectedSkills,
    hasTests,
    stars,
  });

  const verificationTier = fallbackSelfReported
    ? 'self_reported'
    : drafted.verificationTier;

  const [item] = await db
    .insert(vaultItems)
    .values({
      userId: input.userId,
      itemType: 'project',
      title: parsed.repo,
      organization: 'GitHub Proof-of-Work',
      proofUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
      verificationTier,
      verificationMetadata: {
        owner: parsed.owner,
        repo: parsed.repo,
        stars,
        languages: normalizeSkillList(languages),
        hasTests,
        hasReadme,
        lastCommitAt,
        verifiedSkills: detectedSkills,
      },
    })
    .returning();

  const { embeddings, model } = await generateEmbeddingsBatch(drafted.bullets);

  await db.insert(vaultBullets).values(
    drafted.bullets.map((rawText, idx) => ({
      userId: input.userId,
      vaultItemId: item!.id,
      rawText,
      extractedMetrics: extractNumericMetrics(rawText),
      skills: normalizeSkillList([...detectedSkills, ...extractSkillsFromText(rawText)]),
      sortOrder: idx,
      embedding: embeddings[idx],
      embeddingModel: model,
    })),
  );

  if (input.roadmapTaskId) {
    await db
      .update(roadmapTasks)
      .set({
        status: 'completed',
        proofUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
        convertedVaultItemId: item!.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(roadmapTasks.id, input.roadmapTaskId),
          eq(roadmapTasks.userId, input.userId),
        ),
      );
  }

  await recomputeUserReadiness(db, input.userId);
  return {
    vaultItemId: item!.id,
    verificationTier,
    bulletCount: drafted.bullets.length,
  };
}
