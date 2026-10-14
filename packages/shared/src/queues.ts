import { z } from 'zod';

export const QUEUE_NAMES = {
  RESUME_PARSE: 'resume.parse',
  VAULT_EMBED: 'vault.embed',
  RESUME_TAILOR: 'resume.tailor',
  GITHUB_VERIFY: 'github.verify',
  ROADMAP_GENERATE: 'roadmap.generate',
  EMAIL_INGEST: 'email.ingest',
  VELOCITY_AGGREGATE: 'velocity.aggregate',
} as const;

export const ResumeParseJobSchema = z.object({
  userId: z.string().uuid(),
  uploadId: z.string().uuid(),
  storageKey: z.string().min(1),
  mimeType: z.string().min(1),
});
export type ResumeParseJob = z.infer<typeof ResumeParseJobSchema>;

export const VaultEmbedJobSchema = z.object({
  userId: z.string().uuid(),
  bulletIds: z.array(z.string().uuid()).min(1),
});
export type VaultEmbedJob = z.infer<typeof VaultEmbedJobSchema>;

export const ResumeTailorJobSchema = z.object({
  userId: z.string().uuid(),
  applicationId: z.string().uuid(),
  tailoredResumeId: z.string().uuid(),
  templateId: z.enum(['classic-ats-v1', 'compact-ats-v1']).default('classic-ats-v1'),
});
export type ResumeTailorJob = z.infer<typeof ResumeTailorJobSchema>;

export const GithubVerifyJobSchema = z.object({
  userId: z.string().uuid(),
  repoUrl: z.string().url(),
  roadmapTaskId: z.string().uuid().optional(),
  existingVaultItemId: z.string().uuid().optional(),
});
export type GithubVerifyJob = z.infer<typeof GithubVerifyJobSchema>;

export const RoadmapGenerateJobSchema = z.object({
  userId: z.string().uuid(),
  targetRole: z.string().min(2),
  canonicalJdIds: z.array(z.string().uuid()).default([]),
});
export type RoadmapGenerateJob = z.infer<typeof RoadmapGenerateJobSchema>;

export const EmailIngestJobSchema = z.object({
  userId: z.string().uuid(),
  senderDomain: z.string().min(1),
  subject: z.string().default(''),
  textBody: z.string().default(''),
  receivedAt: z.string(),
});
export type EmailIngestJob = z.infer<typeof EmailIngestJobSchema>;

export const VelocityAggregateJobSchema = z.object({
  canonicalJdIds: z.array(z.string().uuid()).optional(),
  reconcileExact: z.boolean().default(false),
});
export type VelocityAggregateJob = z.infer<typeof VelocityAggregateJobSchema>;
