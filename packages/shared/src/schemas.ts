import { z } from 'zod';

export const PlanTierSchema = z.enum([
  'free',
  'pro_monthly',
  'season_pass',
  'cohort',
]);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const VerificationTierSchema = z.enum([
  'self_reported',
  'repo_verified',
  'benchmark_verified',
]);
export type VerificationTier = z.infer<typeof VerificationTierSchema>;

export const VaultItemTypeSchema = z.enum([
  'experience',
  'project',
  'education',
  'certification',
]);
export type VaultItemType = z.infer<typeof VaultItemTypeSchema>;

export const ApplicationStageSchema = z.enum([
  'saved',
  'applied',
  'oa',
  'interview',
  'offer',
  'rejected',
]);
export type ApplicationStage = z.infer<typeof ApplicationStageSchema>;

export const TailorJobStatusSchema = z.enum([
  'queued',
  'processing',
  'completed',
  'failed',
]);
export type TailorJobStatus = z.infer<typeof TailorJobStatusSchema>;

export const VerificationStatusSchema = z.enum([
  'verified',
  'warning_unverified_metric',
  'warning_unverified_skill',
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const RoadmapTaskTypeSchema = z.enum([
  'concept',
  'drill',
  'micro_project',
]);
export type RoadmapTaskType = z.infer<typeof RoadmapTaskTypeSchema>;

export const RoadmapTaskStatusSchema = z.enum([
  'todo',
  'in_progress',
  'completed',
]);
export type RoadmapTaskStatus = z.infer<typeof RoadmapTaskStatusSchema>;

export const ContactRelationshipSchema = z.enum([
  'alumni',
  'recruiter',
  'engineer',
  'referral',
  'cold',
]);
export type ContactRelationship = z.infer<typeof ContactRelationshipSchema>;

export const OutreachChannelSchema = z.enum(['linkedin', 'email', 'other']);
export type OutreachChannel = z.infer<typeof OutreachChannelSchema>;

export const UsageActionTypeSchema = z.enum([
  'jd_clip',
  'resume_tailor',
  'qa_draft',
  'roadmap_gen',
  'repo_verify',
]);
export type UsageActionType = z.infer<typeof UsageActionTypeSchema>;

export const VaultBulletInputSchema = z.object({
  id: z.string().uuid().optional(),
  rawText: z.string().trim().min(8).max(600),
  skills: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
  sortOrder: z.number().int().min(0).default(0),
});
export type VaultBulletInput = z.infer<typeof VaultBulletInputSchema>;

export const VaultItemInputSchema = z.object({
  id: z.string().uuid().optional(),
  itemType: VaultItemTypeSchema,
  title: z.string().trim().min(2).max(160),
  organization: z.string().trim().max(160).optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
  startDate: z.string().trim().optional().nullable(),
  endDate: z.string().trim().optional().nullable(),
  isCurrent: z.boolean().default(false),
  proofUrl: z
    .string()
    .trim()
    .url()
    .optional()
    .nullable()
    .or(z.literal('')),
  verificationTier: VerificationTierSchema.default('self_reported'),
  bullets: z.array(VaultBulletInputSchema).min(1).max(15),
});
export type VaultItemInput = z.infer<typeof VaultItemInputSchema>;

export const ClipJdRequestSchema = z.object({
  url: z.string().trim().url().optional().or(z.literal('')),
  company: z.string().trim().min(1).max(140),
  role: z.string().trim().min(1).max(160),
  jdText: z.string().trim().min(30).max(40000),
});
export type ClipJdRequest = z.infer<typeof ClipJdRequestSchema>;

export const HiringVelocitySchema = z.object({
  status: z.enum(['active', 'slow', 'stale', 'insufficient_data']),
  daysSeen: z.number().int().nonnegative(),
  clipCount: z.number().int().nonnegative(),
  reportedAppliedCount: z.number().int().nonnegative(),
  reportedOaCount: z.number().int().nonnegative(),
  reportedInterviewCount: z.number().int().nonnegative(),
  reportedCallbackRate: z.number().min(0).max(100).nullable(),
  medianDaysToOa: z.number().nonnegative().nullable(),
});
export type HiringVelocity = z.infer<typeof HiringVelocitySchema>;

export const ClipJdResponseSchema = z.object({
  applicationId: z.string().uuid(),
  canonicalJdId: z.string().uuid(),
  matchScore: z.number().int().min(0).max(100),
  matchedSkills: z.array(z.string()),
  missingSkills: z.array(z.string()),
  hiringVelocity: HiringVelocitySchema,
  cacheHit: z.boolean(),
});
export type ClipJdResponse = z.infer<typeof ClipJdResponseSchema>;

export const VerifierFlagSchema = z.object({
  bulletIndex: z.number().int().nonnegative(),
  section: z.enum(['experience', 'projects']),
  entryIndex: z.number().int().nonnegative(),
  sourceBulletId: z.string(),
  flagType: z.enum([
    'missing_source',
    'unverified_metric',
    'unverified_skill',
  ]),
  tokens: z.array(z.string()),
  message: z.string(),
  resolvedAction: z.enum(['reverted', 'confirmed_to_vault']).optional(),
});
export type VerifierFlag = z.infer<typeof VerifierFlagSchema>;

export const TailoredBulletSchema = z.object({
  sourceBulletId: z.string().uuid(),
  text: z.string().trim().min(5).max(500),
  originalText: z.string().optional(),
  verificationStatus: VerificationStatusSchema.default('verified'),
  flaggedTokens: z.array(z.string()).default([]),
  userAction: z.enum(['reverted', 'confirmed_to_vault']).optional(),
});
export type TailoredBullet = z.infer<typeof TailoredBulletSchema>;

export const TailoredExperienceEntrySchema = z.object({
  vaultItemId: z.string().uuid().optional(),
  title: z.string().trim().min(1),
  organization: z.string().trim().default(''),
  location: z.string().trim().optional().default(''),
  dateRange: z.string().trim().default(''),
  bullets: z.array(TailoredBulletSchema),
});
export type TailoredExperienceEntry = z.infer<typeof TailoredExperienceEntrySchema>;

export const TailoredProjectEntrySchema = z.object({
  vaultItemId: z.string().uuid().optional(),
  title: z.string().trim().min(1),
  techStack: z.array(z.string()).default([]),
  proofUrl: z.string().optional().default(''),
  verificationTier: VerificationTierSchema.default('self_reported'),
  bullets: z.array(TailoredBulletSchema),
});
export type TailoredProjectEntry = z.infer<typeof TailoredProjectEntrySchema>;

export const TailoredEducationEntrySchema = z.object({
  institution: z.string().trim().min(1),
  degree: z.string().trim().min(1),
  dateRange: z.string().trim().default(''),
  location: z.string().trim().optional().default(''),
  highlights: z.array(z.string()).default([]),
});
export type TailoredEducationEntry = z.infer<typeof TailoredEducationEntrySchema>;

export const ResumeDocumentSchema = z.object({
  templateId: z.enum(['classic-ats-v1', 'compact-ats-v1']).default('classic-ats-v1'),
  density: z.enum(['compact', 'standard']).default('standard'),
  header: z.object({
    fullName: z.string().trim().min(1),
    headline: z.string().trim().optional().default(''),
    email: z.string().trim().optional().default(''),
    phone: z.string().trim().optional().default(''),
    location: z.string().trim().optional().default(''),
    githubUrl: z.string().trim().optional().default(''),
    linkedinUrl: z.string().trim().optional().default(''),
    portfolioUrl: z.string().trim().optional().default(''),
  }),
  summary: z.string().trim().max(600).optional().default(''),
  experience: z.array(TailoredExperienceEntrySchema).default([]),
  projects: z.array(TailoredProjectEntrySchema).default([]),
  education: z.array(TailoredEducationEntrySchema).default([]),
  skills: z.array(z.string()).default([]),
});
export type ResumeDocument = z.infer<typeof ResumeDocumentSchema>;

export const AuditReportSchema = z.object({
  totalBullets: z.number().int().nonnegative(),
  verifiedCount: z.number().int().nonnegative(),
  unverifiedCount: z.number().int().nonnegative(),
  atsKeywordCoverage: z.number().int().min(0).max(100),
  matchedKeywords: z.array(z.string()),
  missingKeywords: z.array(z.string()),
  flags: z.array(VerifierFlagSchema),
});
export type AuditReport = z.infer<typeof AuditReportSchema>;

export const AutofillProfileSchema = z.object({
  fullName: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  githubUrl: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  portfolioUrl: z.string().nullable(),
  graduationYear: z.number().int().nullable(),
  education: z.array(
    z.object({
      institution: z.string(),
      degree: z.string(),
      startDate: z.string().nullable(),
      endDate: z.string().nullable(),
    }),
  ),
  latestExperience: z
    .object({
      title: z.string(),
      organization: z.string().nullable(),
      startDate: z.string().nullable(),
      endDate: z.string().nullable(),
      isCurrent: z.boolean(),
      summary: z.string(),
    })
    .nullable(),
  verifiedSkills: z.array(z.string()),
});
export type AutofillProfile = z.infer<typeof AutofillProfileSchema>;

export const DraftAnswerRequestSchema = z.object({
  applicationId: z.string().uuid().optional(),
  questionText: z.string().trim().min(5).max(2000),
  maxChars: z.number().int().min(100).max(2500).default(750),
});
export type DraftAnswerRequest = z.infer<typeof DraftAnswerRequestSchema>;

export const DraftAnswerResponseSchema = z.object({
  draft: z.string(),
  sourceBulletIds: z.array(z.string().uuid()),
  citedProofs: z.array(
    z.object({
      bulletId: z.string().uuid(),
      title: z.string(),
      rawText: z.string(),
    }),
  ),
});
export type DraftAnswerResponse = z.infer<typeof DraftAnswerResponseSchema>;

export const InboundEmailPayloadSchema = z.object({
  to: z.string().trim().min(3),
  from: z.string().trim().min(3),
  subject: z.string().trim().max(500).default(''),
  textBody: z.string().max(100000).default(''),
  receivedAt: z.string().optional(),
});
export type InboundEmailPayload = z.infer<typeof InboundEmailPayloadSchema>;

export const MockInterviewRequestSchema = z.object({
  applicationId: z.string().uuid(),
  answers: z
    .array(
      z.object({
        question: z.string().min(5),
        answer: z.string().min(10).max(5000),
      }),
    )
    .min(1)
    .max(6),
});
export type MockInterviewRequest = z.infer<typeof MockInterviewRequestSchema>;

export const MockInterviewFeedbackSchema = z.object({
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
});
export type MockInterviewFeedback = z.infer<typeof MockInterviewFeedbackSchema>;

export interface PlanEntitlements {
  tier: PlanTier;
  label: string;
  priceUsd: string;
  priceInr: string;
  maxVaultBullets: number;
  monthlyJdClips: number;
  monthlyTailoredResumes: number;
  maxActiveCards: number;
  monthlyQaDrafts: number;
  monthlyRepoVerifications: number;
  emailSyncEnabled: boolean;
  crmEnabled: boolean;
  mockInterviewsIncluded: number;
}

export const PLAN_ENTITLEMENTS: Record<PlanTier, PlanEntitlements> = {
  free: {
    tier: 'free',
    label: 'Starter (Free)',
    priceUsd: '$0',
    priceInr: '₹0',
    maxVaultBullets: 15,
    monthlyJdClips: 10,
    monthlyTailoredResumes: 3,
    maxActiveCards: 25,
    monthlyQaDrafts: 5,
    monthlyRepoVerifications: 2,
    emailSyncEnabled: false,
    crmEnabled: false,
    mockInterviewsIncluded: 1,
  },
  pro_monthly: {
    tier: 'pro_monthly',
    label: 'Pro Monthly',
    priceUsd: '$15 / mo',
    priceInr: '₹399 / mo',
    maxVaultBullets: 500,
    monthlyJdClips: 60,
    monthlyTailoredResumes: 30,
    maxActiveCards: 500,
    monthlyQaDrafts: 100,
    monthlyRepoVerifications: 25,
    emailSyncEnabled: true,
    crmEnabled: true,
    mockInterviewsIncluded: 10,
  },
  season_pass: {
    tier: 'season_pass',
    label: '90-Day Placement Pass',
    priceUsd: '$29 (90 days)',
    priceInr: '₹799 (90 days)',
    maxVaultBullets: 1000,
    monthlyJdClips: 150,
    monthlyTailoredResumes: 75,
    maxActiveCards: 1000,
    monthlyQaDrafts: 250,
    monthlyRepoVerifications: 50,
    emailSyncEnabled: true,
    crmEnabled: true,
    mockInterviewsIncluded: 25,
  },
  cohort: {
    tier: 'cohort',
    label: 'Campus / Bootcamp Cohort',
    priceUsd: '$8 / seat / sem',
    priceInr: '₹299 / seat / sem',
    maxVaultBullets: 1000,
    monthlyJdClips: 150,
    monthlyTailoredResumes: 75,
    maxActiveCards: 1000,
    monthlyQaDrafts: 250,
    monthlyRepoVerifications: 50,
    emailSyncEnabled: true,
    crmEnabled: true,
    mockInterviewsIncluded: 25,
  },
};

export interface BillingCheckoutInput {
  userId: string;
  userEmail: string;
  planTier: Exclude<PlanTier, 'free'>;
  currency: 'USD' | 'INR';
  successUrl: string;
  cancelUrl: string;
}

export interface BillingCheckoutResult {
  provider: 'stripe' | 'razorpay';
  checkoutId: string;
  checkoutUrl: string;
  mode: 'live' | 'sandbox';
  amountDisplay: string;
}

export interface BillingProvider {
  readonly name: 'stripe' | 'razorpay';
  createCheckout(input: BillingCheckoutInput): Promise<BillingCheckoutResult>;
}

// ---------------------------------------------------------------------------
// 11. TeX Resume Studio (OpenAI Prism-Style LaTeX Editor + AI Copilot)
// ---------------------------------------------------------------------------

export const TexCompileResultSchema = z.object({
  ok: z.boolean(),
  engine: z.string(),
  compileMs: z.number().int().nonnegative(),
  error: z.string().nullable(),
  line: z.number().int().positive().nullable(),
  unverifiedClaims: z.array(z.string()),
  citedBulletIds: z.array(z.string()),
  pdfUrl: z.string().nullable(),
});
export type TexCompileResult = z.infer<typeof TexCompileResultSchema>;

export const TexAiEditRequestSchema = z.object({
  documentId: z.string().uuid(),
  currentLatex: z.string().min(10).max(120000),
  instruction: z.string().trim().min(3).max(2000),
  selectedSnippet: z.string().max(12000).optional(),
});
export type TexAiEditRequest = z.infer<typeof TexAiEditRequestSchema>;

export const TexAiEditResponseSchema = z.object({
  explanation: z.string(),
  updatedLatex: z.string(),
  citedBulletIds: z.array(z.string()),
  addedUnverifiedTokens: z.array(z.string()),
  syntaxError: z.string().nullable(),
});
export type TexAiEditResponse = z.infer<typeof TexAiEditResponseSchema>;
