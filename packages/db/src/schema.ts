import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import type {
  AuditReport,
  MockInterviewFeedback,
  ResumeDocument,
} from '@placementos/shared';

export interface ParsedResumeDraft {
  fullName?: string;
  email?: string;
  headline?: string;
  location?: string;
  phone?: string;
  graduationYear?: number;
  githubUrl?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  suggestedTargetRoles?: string[];
  skills?: string[];
  items: Array<{
    itemType: 'experience' | 'project' | 'education' | 'certification';
    title: string;
    organization?: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
    proofUrl?: string;
    skills?: string[];
    bullets: string[];
  }>;
}

export interface VerificationMetadata {
  owner?: string;
  repo?: string;
  stars?: number;
  languages?: string[];
  hasTests?: boolean;
  hasReadme?: boolean;
  lastCommitAt?: string;
  verifiedSkills?: string[];
}

export interface MockInterviewQuestion {
  question: string;
  focusSkill: string;
  sourceBulletId?: string;
}

// 1. Users & Better Auth Core Tables
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  fullName: text('full_name').notNull(),
  image: text('image'),
  headline: text('headline'),
  location: text('location'),
  phone: text('phone'),
  githubUrl: text('github_url'),
  linkedinUrl: text('linkedin_url'),
  portfolioUrl: text('portfolio_url'),
  graduationYear: integer('graduation_year'),
  targetRoles: text('target_roles')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  readinessScore: integer('readiness_score').notNull().default(0),
  planTier: text('plan_tier')
    .$type<'free' | 'pro_monthly' | 'season_pass' | 'cohort'>()
    .notNull()
    .default('free'),
  planExpiresAt: timestamp('plan_expires_at', { withTimezone: true }),
  shareAnonymizedSignals: boolean('share_anonymized_signals').notNull().default(true),
  dailyAppTarget: integer('daily_app_target').notNull().default(2),
  role: text('role').$type<'candidate' | 'coordinator'>().notNull().default('candidate'),
  cohortName: text('cohort_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (table) => [index('idx_sessions_user').on(table.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_accounts_user').on(table.userId)],
);

export const verifications = pgTable('verifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 2. Master Career Vault Items (Parent Entities)
export const vaultItems = pgTable(
  'vault_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemType: text('item_type')
      .$type<'experience' | 'project' | 'education' | 'certification'>()
      .notNull(),
    title: text('title').notNull(),
    organization: text('organization'),
    location: text('location'),
    startDate: date('start_date'),
    endDate: date('end_date'),
    isCurrent: boolean('is_current').notNull().default(false),
    proofUrl: text('proof_url'),
    verificationTier: text('verification_tier')
      .$type<'self_reported' | 'repo_verified' | 'benchmark_verified'>()
      .notNull()
      .default('self_reported'),
    verificationMetadata: jsonb('verification_metadata')
      .$type<VerificationMetadata>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_vault_items_user').on(table.userId)],
);

// 3. Atomic Vault Bullets (Bullet-Level Source of Truth & Embeddings)
export const vaultBullets = pgTable(
  'vault_bullets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    vaultItemId: uuid('vault_item_id')
      .notNull()
      .references(() => vaultItems.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    rawText: text('raw_text').notNull(),
    extractedMetrics: jsonb('extracted_metrics').$type<string[]>().notNull().default([]),
    skills: text('skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sortOrder: integer('sort_order').notNull().default(0),
    embedding: vector('embedding', { dimensions: 1536 }),
    embeddingModel: text('embedding_model'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_vault_bullets_embedding').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
    index('idx_vault_bullets_user').on(table.userId, table.vaultItemId),
  ],
);

// 4. Canonical JDs (Shared Deduplication Cache & Ghost-Job Ledger - ZERO PII)
export const canonicalJds = pgTable(
  'canonical_jds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    canonicalUrl: text('canonical_url').unique(),
    contentHash: text('content_hash').notNull(),
    companyNormalized: text('company_normalized').notNull(),
    roleNormalized: text('role_normalized').notNull(),
    requiredSkills: text('required_skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    niceToHaveSkills: text('nice_to_have_skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    experienceLevel: text('experience_level'),
    jdEmbedding: vector('jd_embedding', { dimensions: 1536 }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    clipCount: integer('clip_count').notNull().default(1),
    reportedAppliedCount: integer('reported_applied_count').notNull().default(0),
    reportedOaCount: integer('reported_oa_count').notNull().default(0),
    reportedInterviewCount: integer('reported_interview_count').notNull().default(0),
    medianDaysToOa: real('median_days_to_oa'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_canonical_jds_hash').on(table.contentHash),
    index('idx_canonical_jds_embedding').using(
      'hnsw',
      table.jdEmbedding.op('vector_cosine_ops'),
    ),
  ],
);

// 5. User Job Applications (Kanban Pipeline)
export const applications = pgTable(
  'applications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    canonicalJdId: uuid('canonical_jd_id').references(() => canonicalJds.id, {
      onDelete: 'set null',
    }),
    companyName: text('company_name').notNull(),
    roleTitle: text('role_title').notNull(),
    sourceUrl: text('source_url'),
    jdRawText: text('jd_raw_text').notNull(),
    jdParsedSkills: text('jd_parsed_skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    matchScore: integer('match_score'),
    matchedSkills: text('matched_skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    missingSkills: text('missing_skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: text('status')
      .$type<'saved' | 'applied' | 'oa' | 'interview' | 'offer' | 'rejected'>()
      .notNull()
      .default('saved'),
    isGhostFlagged: boolean('is_ghost_flagged').notNull().default(false),
    nextDeadline: timestamp('next_deadline', { withTimezone: true }),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    oaAt: timestamp('oa_at', { withTimezone: true }),
    interviewAt: timestamp('interview_at', { withTimezone: true }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_apps_user_status').on(table.userId, table.status)],
);

// 6. Tailored Resumes (Strict Bullet-Level Lineage & Deterministic Audit)
export const tailoredResumes = pgTable(
  'tailored_resumes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    jobStatus: text('job_status')
      .$type<'queued' | 'processing' | 'completed' | 'failed'>()
      .notNull()
      .default('queued'),
    sourceBulletIds: uuid('source_bullet_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    generatedContent: jsonb('generated_content')
      .$type<ResumeDocument | Record<string, never>>()
      .notNull()
      .default({}),
    auditReport: jsonb('audit_report')
      .$type<AuditReport | Record<string, never>>()
      .notNull()
      .default({}),
    pdfStorageKey: text('pdf_storage_key'),
    templateId: text('template_id').notNull().default('classic-ats-v1'),
    atsKeywordScore: integer('ats_keyword_score'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_tailored_user_app').on(table.userId, table.applicationId)],
);

// 7. Skill Roadmaps & Proof-of-Work Tasks
export const roadmapTasks = pgTable(
  'roadmap_tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    skillName: text('skill_name').notNull(),
    taskType: text('task_type')
      .$type<'concept' | 'drill' | 'micro_project'>()
      .notNull(),
    title: text('title').notNull(),
    description: text('description'),
    benchmarkCriteria: text('benchmark_criteria'),
    status: text('status')
      .$type<'todo' | 'in_progress' | 'completed'>()
      .notNull()
      .default('todo'),
    proofUrl: text('proof_url'),
    convertedVaultItemId: uuid('converted_vault_item_id').references(
      () => vaultItems.id,
      { onDelete: 'set null' },
    ),
    sprintWeek: integer('sprint_week').notNull().default(1),
    dueDate: date('due_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_roadmap_user_status').on(table.userId, table.status)],
);

// 8. Referral & Outreach CRM
export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').references(() => applications.id, {
      onDelete: 'set null',
    }),
    companyName: text('company_name').notNull(),
    fullName: text('full_name').notNull(),
    roleTitle: text('role_title'),
    linkedinUrl: text('linkedin_url'),
    email: text('email'),
    relationshipType: text('relationship_type')
      .$type<'alumni' | 'recruiter' | 'engineer' | 'referral' | 'cold'>()
      .notNull()
      .default('cold'),
    lastContactedAt: timestamp('last_contacted_at', { withTimezone: true }),
    nextFollowUpAt: timestamp('next_follow_up_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_contacts_followup').on(table.userId, table.nextFollowUpAt)],
);

export const outreachLogs = pgTable(
  'outreach_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    channel: text('channel').$type<'linkedin' | 'email' | 'other'>().notNull(),
    messageSummary: text('message_summary').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_outreach_logs_contact').on(table.userId, table.contactId)],
);

// 9. Inbound Email Aliases & Extracted Pipeline Events (Zero Raw Body Retention)
export const emailAliases = pgTable('email_aliases', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  aliasToken: text('alias_token').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  lastReceivedAt: timestamp('last_received_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const emailEvents = pgTable(
  'email_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').references(() => applications.id, {
      onDelete: 'set null',
    }),
    senderDomain: text('sender_domain').notNull(),
    detectedCompany: text('detected_company'),
    detectedStage: text('detected_stage').$type<
      'applied' | 'oa' | 'interview' | 'offer' | 'rejected' | 'other'
    >(),
    detectedDeadline: timestamp('detected_deadline', { withTimezone: true }),
    confidenceScore: real('confidence_score'),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_email_events_user').on(table.userId)],
);

// 10. Extension Device Sessions & AI Usage Metering
export const extensionTokens = pgTable(
  'extension_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    deviceLabel: text('device_label'),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_extension_tokens_user').on(table.userId)],
);

export const usageLedger = pgTable(
  'usage_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actionType: text('action_type')
      .$type<'jd_clip' | 'resume_tailor' | 'qa_draft' | 'roadmap_gen' | 'repo_verify'>()
      .notNull(),
    periodKey: text('period_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_usage_user_action_period').on(
      table.userId,
      table.actionType,
      table.periodKey,
    ),
  ],
);

// 11. Onboarding Resume Parse Jobs
export const onboardingUploads = pgTable(
  'onboarding_uploads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    storageKey: text('storage_key').notNull(),
    status: text('status')
      .$type<'queued' | 'processing' | 'completed' | 'failed'>()
      .notNull()
      .default('queued'),
    parsedDraft: jsonb('parsed_draft').$type<ParsedResumeDraft | null>(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_onboarding_uploads_user').on(table.userId)],
);

// 12. Phase 3: Mock Interviews, Brag Doc Mode & Idempotent Billing Ledger
export const mockInterviews = pgTable(
  'mock_interviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    questions: jsonb('questions').$type<MockInterviewQuestion[]>().notNull().default([]),
    feedback: jsonb('feedback').$type<MockInterviewFeedback | null>(),
    overallScore: integer('overall_score'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_mock_interviews_user').on(table.userId)],
);

export const bragEntries = pgTable(
  'brag_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').references(() => applications.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    impactSummary: text('impact_summary').notNull(),
    metrics: text('metrics')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    weekLabel: text('week_label').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_brag_entries_user').on(table.userId)],
);

export const billingEvents = pgTable(
  'billing_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').$type<'stripe' | 'razorpay'>().notNull(),
    externalEventId: text('external_event_id').notNull(),
    planTier: text('plan_tier')
      .$type<'free' | 'pro_monthly' | 'season_pass' | 'cohort'>()
      .notNull(),
    currency: text('currency').$type<'USD' | 'INR'>().notNull(),
    amountMinor: integer('amount_minor').notNull(),
    status: text('status').$type<'pending' | 'succeeded' | 'failed'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_billing_external_event').on(table.provider, table.externalEventId),
    index('idx_billing_user').on(table.userId),
  ],
);

// 13. OpenAI Prism-style TeX Resume Workspace Documents
export const texDocuments = pgTable(
  'tex_documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    applicationId: uuid('application_id').references(() => applications.id, {
      onDelete: 'set null',
    }),
    tailoredResumeId: uuid('tailored_resume_id').references(() => tailoredResumes.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    latexSource: text('latex_source').notNull(),
    pdfStorageKey: text('pdf_storage_key'),
    lastCompileMs: integer('last_compile_ms'),
    lastCompileError: text('last_compile_error'),
    unverifiedClaims: jsonb('unverified_claims')
      .$type<string[]>()
      .notNull()
      .default([]),
    citedBulletIds: text('cited_bullet_ids')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_tex_documents_user').on(table.userId, table.updatedAt)],
);
