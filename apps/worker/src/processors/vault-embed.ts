import { and, eq, inArray } from 'drizzle-orm';
import { createDb, recomputeUserReadiness, vaultBullets } from '@placementos/db';
import { generateEmbeddingsBatch } from '@placementos/ai';
import {
  extractNumericMetrics,
  extractSkillsFromText,
  normalizeSkillList,
  VaultEmbedJobSchema,
  type VaultEmbedJob,
} from '@placementos/shared';

export async function processVaultEmbed(payload: VaultEmbedJob) {
  const input = VaultEmbedJobSchema.parse(payload);
  const db = createDb();

  const rows = await db
    .select()
    .from(vaultBullets)
    .where(
      and(
        eq(vaultBullets.userId, input.userId),
        inArray(vaultBullets.id, input.bulletIds),
      ),
    );

  if (rows.length === 0) {
    return { embeddedCount: 0 };
  }

  const { embeddings, model } = await generateEmbeddingsBatch(
    rows.map((r) => `${r.rawText} Skills: ${r.skills.join(', ')}`),
  );

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const embedding = embeddings[i];
    const skills = normalizeSkillList([
      ...row.skills,
      ...extractSkillsFromText(row.rawText),
    ]);
    const extractedMetrics = extractNumericMetrics(row.rawText);

    await db
      .update(vaultBullets)
      .set({
        embedding,
        embeddingModel: model,
        skills,
        extractedMetrics,
        updatedAt: new Date(),
      })
      .where(and(eq(vaultBullets.id, row.id), eq(vaultBullets.userId, input.userId)));
  }

  await recomputeUserReadiness(db, input.userId);
  return { embeddedCount: rows.length, model };
}
