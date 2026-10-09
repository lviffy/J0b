# Step-by-Step Build Plan — PlacementOS (`theWAR`)

> **Execution Rule:** Build strictly in vertical slices. Complete every phase's **Definition of Done (DoD)** before moving forward. Never start Phase 2 features while Phase 1 has unverified flows.

---

## Phase 0: Foundation & Monorepo Scaffolding (Days 1–3)

### Objectives
Stand up a working, type-safe local environment with DB, Redis, Auth, and CI green before writing product features.

### Tasks
1. **Monorepo Init (`pnpm` + Turborepo):**
   - Create root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, strict `tsconfig.base.json`.
   - Scaffold `apps/web` (Next.js 16 + App Router + Tailwind + shadcn/ui), `apps/worker` (Node + TS + BullMQ), `apps/extension` (WXT + React + TS), and `packages/{db,ai,pdf,shared}`.
2. **Local Infrastructure (`docker-compose.yml`):**
   - PostgreSQL 18 (with `pgvector` extension enabled on init) + Redis 7.
   - Verify Typst CLI installed locally and in `apps/worker/Dockerfile`.
3. **Database & Auth Baseline:**
   - Configure Drizzle ORM in `packages/db` with initial Phase 1 tables (`users`, auth tables, `vault_items`, `vault_bullets`, `canonical_jds`, `applications`, `tailored_resumes`, `extension_tokens`, `usage_ledger`).
   - Configure **Better Auth** (Email/Password + Google OAuth) in `apps/web`.
4. **CI & Quality Gates:**
   - Add GitHub Actions workflow running `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build`.

### Phase 0 DoD
- [x] `pnpm dev` launches `web` + `worker` + `extension` dev build cleanly.
- [x] Postgres + `pgvector` HNSW index migration runs cleanly from scratch.
- [x] User can sign up, sign in, and refresh session in `apps/web`.

---

## Phase 1: Core MVP Loop — Vault, Tailoring & JD Clipper (Weeks 1–4)

> **Goal:** A user can build a Master Vault, clip a live JD in Chrome, generate a **verified zero-hallucination tailored PDF resume**, and track the application on a Kanban board.

### Week 1: Master Career Vault & Onboarding Importer
- Build `/vault` CRUD (create/edit/delete `vault_items` and individual `vault_bullets` with tags and proof URLs).
- Build `packages/ai` embedding pipeline (`vault.embed` BullMQ job) indexing every bullet as `vector(1536)`.
- Build `/onboarding` PDF/DOCX upload -> R2 presigned upload -> `resume.parse` BullMQ worker -> structured review & confirm flow.
- Add **5-Question Guided Brag Sheet** fallback for students without an existing resume.

### Week 2: Kanban Pipeline & Canonical JD Engine
- Build `/pipeline` Kanban board (`saved`, `applied`, `oa`, `interview`, `offer`, `rejected`) with optimistic updates (`updateApplicationStage`) and Application Detail Drawer.
- Implement `canonical_jds` hash/URL normalization + skill extraction (`packages/ai`) + pgvector match score computation (`0–100%`) against user's `vault_bullets`.
- Implement manual "Paste JD" fallback inside `/pipeline` so web app works even before extension install.

### Week 3: Grounded Resume Tailoring & Deterministic Verifier + Typst PDF
- Implement `resume.tailor` BullMQ pipeline:
  1. `pgvector` cosine top-K retrieval (`12–15` bullets).
  2. Vercel AI SDK `generateObject` producing `ResumeDocument` AST with `sourceBulletId` on every line.
  3. **Deterministic Verifier (`packages/ai/verifier.ts`)** checking numeric metrics & skills.
  4. **Typst compiler (`packages/pdf`)** compiling sanitized `.typ` -> PDF -> upload to R2.
- Build `/applications/[id]/tailor` split-screen studio:
  - Source lineage pills + hover diff vs original Vault bullet.
  - Inline amber warning state (`Revert` / `Confirm to Vault`) for flagged claims.
  - PDF viewer + Download button.
- Add Redis sliding-window rate limits (`usage_ledger`) for tailoring and JD parsing.

### Week 4: Chrome Extension MVP (WXT) & Alpha Deployment
- Build Better Auth extension device-pairing flow (`/auth/extension-connect` -> `extension_tokens`).
- Build WXT Extension Popup:
  - Active-tab DOM clippers for **LinkedIn, Greenhouse, Lever, Ashby, Workday** (plus text-selection fallback).
  - Calls `POST /api/v1/extension/clip-jd` (`< 2.5s` miss / `< 500ms` cache hit).
  - Displays Match Score, matched/missing skills, and quick link to Tailor Studio.
- Deploy `apps/web` (Vercel), `apps/worker` (Railway/Fly), Managed Postgres+pgvector, Upstash Redis, Cloudflare R2.
- Run **One-Click Delete Account** end-to-end test (Postgres cascade + R2 purge).

### Phase 1 DoD (Alpha Ship Gate)
- [x] New user completes onboarding (PDF or Brag Sheet) and clips 1st JD in `< 5 minutes`.
- [x] Tailored PDF compiles via Typst in `< 5 seconds` end-to-end with verified `sourceBulletId` lineage.
- [x] Unit tests prove Deterministic Verifier catches invented `%`, `$`, multipliers, and unverified frameworks.
- [x] Multi-tenant integration tests prove User A cannot read/tailor User B's data.

### Phase 1 Cut-Line Rule (If Behind Schedule at Week 3)
If timeline slips:
- Keep **only PDF** upload (defer DOCX parser to Phase 2).
- Ship **1 polished Typst template** (`classic-ats-v1`) instead of multiple templates.
- Support **LinkedIn + Greenhouse + Lever** DOM clippers + universal text-selection fallback (add Workday/Ashby DOM adapters right after).

---

## Phase 2: Learning Loop, Automation & Outreach CRM (Weeks 5–8)

> **Goal:** Turn clipped JDs into targeted Proof-of-Work projects that feed back into the Vault, streamline ATS filling safely, and automate status tracking.

### Week 5: JD-Driven Skill Gap Matrix & Roadmap Engine
- Build `/learn` Skill Gap Matrix aggregating recurring required skills across user's saved/target JDs vs `vault_bullets`.
- Compute weighted **Readiness Score (0–100%)** across *Core Tech Stack*, *Projects/Proof-of-Work*, and *Interview Prep*.
- Build `roadmap.generate` BullMQ worker creating sprint tasks (`concept`, `drill`, `micro_project`) with **personalized domain twists** and benchmark criteria.

### Week 6: GitHub Repo-to-Vault & Proof-of-Work Verification
- Build `github.verify` worker: inspects public GitHub repo (`README.md`, `package.json`/`pyproject.toml`/`go.mod`, recent commits, test directories).
- Hook into both:
  1. **Onboarding ("Import from GitHub Repo")**
  2. **Roadmap Completion Loop:** submitting a `proof_url` verifies repo stack -> drafts 2–3 `repo_verified` bullets -> user commits to Master Vault -> Readiness Score updates live.

### Week 7: Chrome Extension Tier-1 Autofill & Side-Panel Copilot
- Implement `GET /api/v1/extension/autofill-profile` + `POST /api/v1/extension/draft-answer`.
- Build **Tier 1 DOM Autofill adapters** for **Greenhouse, Lever, and Ashby** (user always reviews and clicks Submit manually).
- Build **Chrome Side-Panel Copilot** for **Workday & custom portals**: 1-click Copy profile fields + Vault-grounded custom Q&A drafter.

### Week 8: Inbound Tracking Alias Sync & Outreach CRM
- Provision per-user `email_aliases` (`track+<token>@inbound.placementos.app`) + Resend/Cloudflare Inbound webhook -> `email.ingest` worker.
- Auto-update matching `applications` cards (`OA`, `Interview`, `Offer`, `Rejected`) + deadline dates; drop raw email body immediately.
- Build **Outreach & Referral CRM** (`contacts`, `outreach_logs`) inside Application Drawer + 5-day follow-up alert banner on `/dashboard`.
- Upgrade `/dashboard` into the unified **Daily Execution Hub** (daily app target + roadmap streak).

### Phase 2 DoD (Public Beta Gate)
- [x] Completing a `micro_project` with a GitHub repo creates a `repo_verified` Vault bullet and raises Readiness Score.
- [x] Tier-1 autofill cleanly populates Greenhouse/Lever/Ashby test forms with zero auto-submit code.
- [x] Forwarding a test HackerRank/Greenhouse email to `track+<token>@...` updates the Kanban card status & deadline with zero raw body saved in DB.

---

## Phase 3: Monetization, Network Intelligence & Scale (Weeks 9–12)

> **Goal:** Launch sustainable revenue, unlock network-effect Hiring Velocity badges, and introduce B2B institutional readiness.

### Week 9: Billing, Metering & PPP Pricing
- Integrate **Stripe** (USD) and **Razorpay** (INR UPI/Cards) webhooks updating `users.plan_tier` and `plan_expires_at`.
- Implement Free vs Pro vs **90-Day Placement Pass** entitlements and upgrade modals tied cleanly to `usage_ledger`.
- Build **Post-Placement "Brag Doc" Mode** triggered when a user reaches `Offer`.

### Week 10: Crowd Hiring-Velocity & Ghost-Job Index
- Build scheduled aggregation job (respecting `share_anonymized_signals` opt-in) over `canonical_jds` + anonymized stage timestamps.
- Surface **Hiring Velocity / Ghost Risk Badges** in both `/pipeline` and Chrome Extension Popup (`Active`, `Slow/Stale > 45d`, `Median days to OA`).
- Add Shareable Proof-of-Work / Readiness Social Card export (PLG loop).

### Week 11: AI Mock Interview Module
- Build role-specific mock interview session anchored to the exact JD + user's Vault projects (verifies the candidate can actually defend their own tailored resume!).
- Output structured rubric feedback (`Technical Depth`, `STAR Clarity`, `Gap Areas`) -> optionally auto-generates targeted Roadmap drills.

### Week 12: Phase 3 B2B Cohort View & Optional Gmail OAuth
- Build `/cohort` read-only analytics view for Bootcamp/T&P Coordinators (aggregate readiness distribution, proof-of-work completion, anonymized funnel conversion).
- Begin Google OAuth (`gmail.readonly`) CASA Tier 2 submission checklist *only if* user demand exceeds forwarding-alias adoption.

### Phase 3 DoD (Commercial Release Gate)
- [x] End-to-end Stripe & Razorpay checkout, webhook verification, and entitlement gating verified in local/staging contracts.
- [x] Ghost-job badges compute strictly from de-identified aggregates with zero PII exposure.
- [x] Load/latency audit confirms Dashboard LCP `< 1.5s` (`~196ms` local SSR) and inline/Typst rendering `< 50ms`–`231ms`.
