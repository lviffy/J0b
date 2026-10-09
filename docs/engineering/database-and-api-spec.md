# Database Schema & API Specification (v1.1) — PlacementOS

> **Status:** Pre-implementation contract. Supersedes the draft SQL in PRD v1.0 by fixing bullet-level lineage, canonical JD deduplication, Outreach CRM tables, inbound email alias events, and usage metering.

---

## 1. Key Schema Upgrades Over Draft v1.0

1. **Normalized `vault_bullets` Table:** Separates bullets out of `vault_items.raw_bullets` JSONB so each bullet gets its own `UUID` and `vector(1536)` embedding. `tailored_resumes` can now trace exact bullet-level lineage!
2. **`canonical_jds` Deduplication Table:** Stores normalized JDs (`canonical_url`, `content_hash`, parsed skills, `vector(1536)`, anonymized `hiring_velocity_stats`) with **zero PII**.
3. **Outreach CRM (`contacts` + `outreach_logs`):** Supports FR-4.3 referral tracking and 5-day follow-up reminders.
4. **Inbound Email Sync (`email_aliases` + `email_events`):** Supports zero-audit forwarding alias sync without storing raw email bodies.
5. **`usage_events` / Metering:** Tracks AI quota consumption per billing cycle.

---

## 2. Core PostgreSQL Schema (Drizzle Blueprint)

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Plan State (Auth core tables managed alongside Better Auth)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  headline TEXT,
  location TEXT,
  phone TEXT,
  github_url TEXT,
  linkedin_url TEXT,
  portfolio_url TEXT,
  graduation_year INT,
  target_roles TEXT[] NOT NULL DEFAULT '{}',
  readiness_score INT NOT NULL DEFAULT 0,
  plan_tier TEXT NOT NULL DEFAULT 'free'
    CHECK (plan_tier IN ('free', 'pro_monthly', 'season_pass', 'cohort')),
  plan_expires_at TIMESTAMPTZ,
  share_anonymized_signals BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Master Career Vault Items (Parent Entities)
CREATE TABLE vault_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL
    CHECK (item_type IN ('experience', 'project', 'education', 'certification')),
  title TEXT NOT NULL,
  organization TEXT,
  location TEXT,
  start_date DATE,
  end_date DATE,
  is_current BOOLEAN NOT NULL DEFAULT false,
  proof_url TEXT,
  verification_tier TEXT NOT NULL DEFAULT 'self_reported'
    CHECK (verification_tier IN ('self_reported', 'repo_verified', 'benchmark_verified')),
  verification_metadata JSONB NOT NULL DEFAULT '{}', -- e.g. repo languages, last commit, readme check
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Atomic Vault Bullets (Bullet-Level Source of Truth & Embeddings)
CREATE TABLE vault_bullets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vault_item_id UUID NOT NULL REFERENCES vault_items(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raw_text TEXT NOT NULL,
  extracted_metrics JSONB NOT NULL DEFAULT '[]', -- ["42%", "120ms", "$50k"]
  skills TEXT[] NOT NULL DEFAULT '{}',          -- Normalized canonical skill tags
  sort_order INT NOT NULL DEFAULT 0,
  embedding vector(1536),
  embedding_model TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Canonical JDs (Shared Deduplication Cache & Ghost-Job Ledger - ZERO PII)
CREATE TABLE canonical_jds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_url TEXT UNIQUE,
  content_hash TEXT NOT NULL,
  company_normalized TEXT NOT NULL,
  role_normalized TEXT NOT NULL,
  required_skills TEXT[] NOT NULL DEFAULT '{}',
  nice_to_have_skills TEXT[] NOT NULL DEFAULT '{}',
  experience_level TEXT,
  jd_embedding vector(1536),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  clip_count INT NOT NULL DEFAULT 1,
  -- Anonymized crowd telemetry
  reported_applied_count INT NOT NULL DEFAULT 0,
  reported_oa_count INT NOT NULL DEFAULT 0,
  reported_interview_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. User Job Applications (Kanban Pipeline)
CREATE TABLE applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  canonical_jd_id UUID REFERENCES canonical_jds(id) ON DELETE SET NULL,
  company_name TEXT NOT NULL,
  role_title TEXT NOT NULL,
  source_url TEXT,
  jd_raw_text TEXT NOT NULL,
  jd_parsed_skills TEXT[] NOT NULL DEFAULT '{}',
  match_score INT,
  matched_skills TEXT[] NOT NULL DEFAULT '{}',
  missing_skills TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'saved'
    CHECK (status IN ('saved', 'applied', 'oa', 'interview', 'offer', 'rejected')),
  is_ghost_flagged BOOLEAN NOT NULL DEFAULT false,
  next_deadline TIMESTAMPTZ,
  applied_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Tailored Resumes (Strict Bullet-Level Lineage & Deterministic Audit)
CREATE TABLE tailored_resumes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  job_status TEXT NOT NULL DEFAULT 'queued'
    CHECK (job_status IN ('queued', 'processing', 'completed', 'failed')),
  source_bullet_ids UUID[] NOT NULL DEFAULT '{}', -- Verified ownership at write time
  generated_content JSONB NOT NULL DEFAULT '{}',   -- ResumeDocument AST
  audit_report JSONB NOT NULL DEFAULT '{}',        -- { unverifiedCount, flags: [...] }
  pdf_storage_key TEXT,
  template_id TEXT NOT NULL DEFAULT 'classic-ats-v1',
  ats_keyword_score INT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Skill Roadmaps & Proof-of-Work Tasks
CREATE TABLE roadmap_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_name TEXT NOT NULL,
  task_type TEXT NOT NULL CHECK (task_type IN ('concept', 'drill', 'micro_project')),
  title TEXT NOT NULL,
  description TEXT,
  benchmark_criteria TEXT,                         -- Measurable verification goal
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'completed')),
  proof_url TEXT,
  converted_vault_item_id UUID REFERENCES vault_items(id) ON DELETE SET NULL,
  sprint_week INT NOT NULL DEFAULT 1,
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Referral & Outreach CRM (FR-4.3)
CREATE TABLE contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id UUID REFERENCES applications(id) ON DELETE SET NULL,
  company_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_title TEXT,
  linkedin_url TEXT,
  email TEXT,
  relationship_type TEXT NOT NULL DEFAULT 'cold'
    CHECK (relationship_type IN ('alumni', 'recruiter', 'engineer', 'referral', 'cold')),
  last_contacted_at TIMESTAMPTZ,
  next_follow_up_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE outreach_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('linkedin', 'email', 'other')),
  message_summary TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Inbound Email Aliases & Extracted Pipeline Events (Zero Raw Body Retention)
CREATE TABLE email_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias_token TEXT UNIQUE NOT NULL, -- maps to track+<alias_token>@inbound.placementos.app
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE email_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id UUID REFERENCES applications(id) ON DELETE SET NULL,
  sender_domain TEXT NOT NULL,
  detected_company TEXT,
  detected_stage TEXT CHECK (detected_stage IN ('applied', 'oa', 'interview', 'offer', 'rejected', 'other')),
  detected_deadline TIMESTAMPTZ,
  confidence_score REAL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Extension Device Sessions & AI Usage Metering
CREATE TABLE extension_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  device_label TEXT,
  last_used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE usage_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL
    CHECK (action_type IN ('jd_clip', 'resume_tailor', 'qa_draft', 'roadmap_gen', 'repo_verify')),
  period_key TEXT NOT NULL, -- e.g. '2026-12' or '2026-12-02'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### Key Indexes
```sql
CREATE INDEX idx_vault_bullets_embedding ON vault_bullets USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_vault_bullets_user ON vault_bullets (user_id, vault_item_id);
CREATE INDEX idx_canonical_jds_hash ON canonical_jds (content_hash);
CREATE INDEX idx_canonical_jds_embedding ON canonical_jds USING hnsw (jd_embedding vector_cosine_ops);
CREATE INDEX idx_apps_user_status ON applications (user_id, status);
CREATE INDEX idx_roadmap_user_status ON roadmap_tasks (user_id, status);
CREATE INDEX idx_contacts_followup ON contacts (user_id, next_follow_up_at);
CREATE INDEX idx_usage_user_action_period ON usage_ledger (user_id, action_type, period_key);
```

---

## 3. API & Server Action Contracts

### Web App Server Actions (`apps/web/src/actions/`)
- `upsertVaultItemWithBullets(input: VaultItemInput)` — Validates via Zod, writes `vault_items` + `vault_bullets`, enqueues `vault.embed`.
- `importGithubRepoToVault(repoUrl: string)` — Enqueues `github.verify` in onboarding/vault mode.
- `updateApplicationStage(appId: string, newStatus: ApplicationStage)` — Optimistic Kanban update + anonymized `canonical_jds` counter increment if opted in.
- `triggerResumeTailor(applicationId: string, templateId?: string)` — Checks `usage_ledger` rate limit, inserts `tailored_resumes(queued)`, enqueues `resume.tailor`, returns `{ tailoredResumeId, jobId }`.
- `resolveTailoredBulletFlag(tailoredResumeId, bulletIndex, action: 'revert' | 'confirm_to_vault')` — Updates audit state or promotes confirmed metric back to Master Vault.
- `refreshSkillGapAndRoadmap()` — Aggregates saved JDs vs `vault_bullets` -> computes Readiness Score + enqueues `roadmap.generate`.
- `completeRoadmapTask(taskId: string, proofUrl?: string)` — Marks task done; if `micro_project` + `proofUrl`, enqueues `github.verify` to draft new Vault item.

### REST Route Handlers (`apps/web/app/api/v1/`)
- `POST /api/v1/extension/clip-jd`
  - **Auth:** Extension Bearer JWT
  - **Body:** `{ url, company, role, jdText }`
  - **Returns:** `{ applicationId, matchScore, matchedSkills, missingSkills, hiringVelocity: { status, daysSeen, reportedCallbackRate }, cacheHit }`
- `GET /api/v1/extension/autofill-profile`
  - **Auth:** Extension Bearer JWT
  - **Returns:** Structured user identity, links, education, latest work experience, and verified skills.
- `POST /api/v1/extension/draft-answer` (Phase 2)
  - **Auth:** Extension Bearer JWT
  - **Body:** `{ applicationId?, questionText, maxChars? }`
  - **Returns:** Vault-grounded draft citing specific `sourceBulletIds`.
- `GET /api/v1/jobs/[jobId]` (or SSE stream)
  - **Auth:** Web session
  - **Returns:** `{ status, progressStage, resultId?, error? }` for polling/streaming worker progress.
- `GET /api/v1/resumes/[id]/pdf?inline=1`
  - **Auth:** Web session (`userId` ownership check + zero unverified bullet claim gate)
  - **Behavior:** Returns `409 Conflict` when any unverified claim remains; otherwise returns Typst-compiled `application/pdf` (`inline` when `inline=1` for embedded Tailor Studio preview, `attachment` otherwise).
- `GET /api/v1/tex/[id]/pdf?inline=1` & `GET /api/v1/tex/[id]/source`
  - **Auth:** Web session (`userId` ownership check on `tex_documents`)
  - **Behavior:** Inline viewer serves compiled `.tex` PDF preview (`?inline=1`); attachment download enforces `unverified_claims.length === 0` (`409` if ungrounded tokens exist); `/source` exports raw `resume.tex`.
- `POST /api/v1/webhooks/inbound-email`
  - **Auth:** Signed webhook secret (`INBOUND_WEBHOOK_SECRET`)
  - **Body:** Provider payload (`to`, `from`, `subject`, `textBody`)
  - **Behavior:** Maps `to` (`track+<token>@...`) to `userId`, runs fast pre-filter, enqueues `email.ingest`, returns `202 Accepted` immediately.
- **Worker Scheduled Queue (`velocity.aggregate`):** Repeatable 15-minute BullMQ job aggregating opted-in (`share_anonymized_signals = true`) `applications` stage timestamps per `canonical_jds` to refresh `median_days_to_oa` and propagate `is_ghost_flagged` with zero PII.

---

## 4. Deterministic Anti-Hallucination Verifier Algorithm (`packages/ai/verifier.ts`)

Runs synchronously at the end of `resume.tailor` before saving `audit_report`:
1. **Ownership & Citation Check:** Every output bullet must provide `sourceBulletId` present in the user's retrieved candidate pool; missing or foreign IDs fail validation immediately.
2. **Numeric / Metric Extraction Diff:**
   - Extract numeric tokens (`\d+(?:\.\d+)?(?:\s*(?:%|x|k|M|B|ms|s|hrs?|days?|users?|req\/s|RPS|\+))?` and currency `\$\d+...`).
   - Normalize (`1,000` -> `1000`, `42 %` -> `42%`).
   - Any numeric token in rewritten bullet NOT present in `sourceBullet.raw_text` triggers `flag: 'unverified_metric'`.
3. **Technical Entity / Proper Noun Guard:**
   - Match against canonical tech dictionary (from `packages/shared/skills.ts`).
   - Any tech skill appearing in rewritten bullet NOT present in `(sourceBullet.skills ∪ allUserVerifiedVaultSkills)` triggers `flag: 'unverified_skill'`.
4. **Output State:**
   - `unverifiedCount === 0` -> clean `verified` badge.
   - `unverifiedCount > 0` -> UI locks instant 1-click download behind inline highlight review (User can **Revert to Vault** or **Confirm & Commit Metric to Vault**).
