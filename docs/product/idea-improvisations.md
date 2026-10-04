# Product Improvisations & Strategic Upgrades (v1.0 -> v1.1+)

This document pressure-tests the original v1.0 PlacementOS PRD to uncover hidden execution bottlenecks, SaaS churn traps, legal/compliance landmines, and opportunities for stronger defensibility. Each improvisation includes **what breaks in v1.0**, **the concrete upgrade**, and **when to build it**.

---

## Summary Priority Matrix

| # | Improvisation | Problem Solved | Phase | Impact |
| --- | --- | --- | --- | --- |
| **1** | **Inbound Tracking Email Alias (Before Gmail OAuth)** | Eliminates $500–$4,500+ Google CASA security audit & unlocks Outlook/Edu mail | **Phase 2** (Primary) | Massive unblock |
| **2** | **Canonical JD Deduplication Cache** | Cuts LLM parsing costs 60–80% & powers extension `< 2.5s` match | **Phase 1** | Unit economics + Speed |
| **3** | **Bullet-Level Embeddings + Deterministic Verifier** | Closes schema hallucination gap (`vault_items` vs `vault_bullets`) | **Phase 1** | Core trust moat |
| **4** | **Typst + Structured Resume AST** | Replaces slow/bloated LaTeX & rigid React-PDF layouts | **Phase 1** | Dev speed + Aesthetics |
| **5** | **Tiered ATS Strategy + Side-Panel Copilot** | Avoids Workday Shadow-DOM maintenance sinkhole | **Phase 1/2** | Engineering focus |
| **6** | **GitHub Repo-to-Vault & Brag-Sheet Onboarding** | Solves "empty/bad student resume" cold-start churn | **Phase 1.5 / 2** | Activation (`> 60%`) |
| **7** | **Anti-Cookie-Cutter Proof-of-Work & Verification Tiers** | Prevents identical AI portfolio projects; verifies real GitHub work | **Phase 2** | Recruiter credibility |
| **8** | **90-Day Placement Pass + Post-Placement "Brag Doc" Mode** | Solves career-tech's fatal flaw: churn the day a user gets hired | **Phase 3** | LTV & Cashflow |
| **9** | **WXT Extension Framework (over Plasmo)** | Faster MV3 HMR, modern Chrome `sidePanel` API, active maintenance | **Phase 1** | DX & Velocity |

---

## Deep Dive on Each Improvisation

### 1. Replace Day-1 Gmail OAuth with a Dedicated Inbound Tracking Alias
- **The v1.0 Trap:** `gmail.readonly` is classified by Google as a **Restricted Scope**. Moving past 100 test users in production triggers mandatory third-party **CASA Tier 2/3 security assessment** ($500–$4,500+/year + multi-week delays). Plus, university `.edu` accounts (often Outlook/Microsoft 365) wouldn't work anyway.
- **The Upgrade:**
  - Issue every user a unique private forwarding address on signup: `track+<token>@inbound.placementos.app` (via Cloudflare Email Routing / Postmark / Resend Inbound).
  - Onboarding gives a 60-second guided setup: create **one** Gmail/Outlook filter matching `subject:(application OR assessment OR hackerrank OR interview OR offer)` -> forward to their PlacementOS alias.
  - Worker classifies the inbound webhook payload, updates the Kanban card + OA deadline, and drops the raw email body immediately.
- **Why It Wins:** $0 audit cost at launch, works with Gmail + Outlook + university `.edu` + Apple Mail, and gives users strict control over which emails leave their inbox. Keep direct Gmail OAuth for Phase 2.5/3 once MRR funds CASA certification.

### 2. Canonical JD Deduplication Cache + Hiring Velocity Index
- **The v1.0 Trap:** In campus drives and peak hiring cycles, 500 students clip the exact same *Amazon SDE Intern* or *Stripe New Grad* JD. Re-running LLM skill extraction and embeddings 500 times burns margin and adds latency. Also, individual users cannot reliably detect "Ghost Jobs" when LinkedIn hides original post dates via reposts.
- **The Upgrade:**
  - Normalize clipped URLs (strip tracking params like `utm_*`, `refId`, `trk`) + compute a SimHash/content hash of the JD body.
  - Store parsed JD entities (`required_skills`, `nice_to_have`, `jd_embedding`, `first_seen_at`, `last_seen_at`) in a shared `canonical_jds` table (zero user PII).
  - **Result 1:** Cache hit = `< 300ms` match score via pgvector and **$0 LLM extraction cost**.
  - **Result 2:** Aggregate anonymized funnel outcomes (`applied_count`, `oa_count`, `interview_count`, `median_days_to_oa`) to display real **Hiring Velocity Badges** ("Seen open 92 days · 3% OA response rate" vs "Active drive · 64% heard back within 7 days"). That turns a simple clipper into a **defensible network-effect moat**.

### 3. Fix Anti-Hallucination at the Schema & Code Level (Not Prompt Promises)
- **The v1.0 Trap:** In v1.0 SQL, `vault_items` holds an entire project/job with multiple `raw_bullets` inside a single JSONB array and only **one** `embedding vector(1536)` per `vault_item`. And `tailored_resumes` only stores `source_vault_ids UUID[]` — not per-bullet IDs! A bullet-level hallucination check cannot reliably trace which source bullet generated which tailored line.
- **The Upgrade:**
  - Normalize **`vault_bullets`** into its own relational table (`id`, `vault_item_id`, `user_id`, `raw_text`, `metrics_json`, `skills_array`, `embedding vector(1536)`).
  - Embed at **bullet granularity** (plus item metadata context) so pgvector retrieves exact matching accomplishments.
  - Pair the LLM `generateObject` call with a **Deterministic Post-Synthesis Verifier** in TypeScript (`packages/ai/verifier.ts`):
    1. Assert every output bullet cites a valid `sourceBulletId` owned by `userId`.
    2. Regex-extract all numbers, percentages, multipliers, latencies, and currency values (`42%`, `3x`, `120ms`, `$50k`) from both source and output; flag any **new ungrounded number**.
    3. Diff capitalized/technical tokens against `sourceBullet.skills ∪ userVerifiedSkills`; flag any **ungrounded tech keyword** (e.g., if the LLM snuck `Kubernetes` into a Docker bullet).
    4. Lock export or display a loud `Unverified Claim — Confirm or Revert` inline badge before PDF generation.

### 4. Typst + Structured Resume AST (Instead of LaTeX or Raw React-PDF)
- **The v1.0 Trap:** LaTeX containers in Node workers are massive (1–4 GB images), slow to cold-start, and dangerous if raw user strings trigger LaTeX command injection. Meanwhile, `@react-pdf/renderer` struggles with tight 1-page auto-fitting and multi-line bullet wrapping.
- **The Upgrade:**
  - Store tailored output as a typed **Resume AST (`ResumeDocument` Zod schema)** in `tailored_resumes.generated_content`.
  - Render PDFs using **Typst** (a single ~30MB static binary running in `apps/worker` that compiles clean ATS-selectable PDFs in `< 50ms`, with strict escaping).
  - Bonus: Users can toggle spacing density ("Compact 1-Page" vs "Standard") or template style instantly without calling an LLM again.

### 5. Tiered ATS Extension Strategy (Don't Fight Workday in Month 1)
- **The v1.0 Trap:** Promising seamless autofill across LinkedIn, Greenhouse, Lever, Workday, and Ashby in early phases is the #1 engineering tarpit in job-tech. Workday uses multi-step dynamic shadow-like DOM states and tenant-specific field IDs that break weekly.
- **The Upgrade:**
  - **Tier 1 (Direct 1-Click DOM Autofill):** Greenhouse, Lever, Ashby (standardized HTML forms, huge tech-hiring coverage, low maintenance).
  - **Tier 2 (Universal Chrome Side-Panel Copilot):** On Workday, Taleo, iCIMS, and custom portals, open a clean browser Side Panel showing mapped profile fields with 1-click Copy + a **"Draft Custom Answer from Vault"** widget for open-ended boxes (*"Why do you want to work here?"*, *"Describe a technical trade-off"*).
  - Users still save 70% of application time on Workday without fragile DOM hacks breaking every Monday.

### 6. Solve the "Empty Vault" Cold Start with GitHub Repo-to-Vault
- **The v1.0 Trap:** Many students only have a weak 1-page resume or no updated resume at all. If onboarding relies solely on PDF upload, poor inputs yield weak tailoring and bad Readiness Scores -> Day-1 churn.
- **The Upgrade:**
  - Add **"Import from GitHub Repo"** (paste 1–3 public repo URLs; no risky scopes required). Fetch `README.md`, dependency manifests (`package.json`, `pyproject.toml`, `go.mod`, `Dockerfile`), and language breakdown to auto-draft STAR-formatted Vault project items with `proof_url` pre-linked.
  - Add a **5-Question Guided Brag Sheet** ("What did you build? What broke? What got faster?") that converts plain answers into quantified Vault bullets.

### 7. Anti-Cookie-Cutter Proof-of-Work & Verification Tiers
- **The v1.0 Trap:** If every user with a Redis gap gets told *"Build a Redis rate limiter"*, hiring managers quickly spot identical template repos. Also, pasting any random GitHub link shouldn't grant the same trust as verified work.
- **The Upgrade:**
  - **Contextual Project Mutation:** Generate weekend projects by combining `[Missing Skill] + [User's Existing Domain/Repo] + [Required Quantitative Benchmark]`. Example: *"Add a Redis sliding-window rate limiter + `k6` load test (target > 2,000 RPS, p99 < 25ms) to your existing Food-Delivery API repo."*
  - **3 Verification Tiers on Vault Items:**
    - `self_reported` (imported from resume or typed manually)
    - `repo_verified` (public GitHub repo scanned: confirms dependencies, recent commits, and live README)
    - `benchmark_verified` (repo includes reproducible test/benchmark output or deployed live healthcheck URL)
  - Future upside: Recruiters or campus coordinators can filter by `repo_verified` candidates!

### 8. Beat Career-Tech Churn: "90-Day Placement Pass" + Post-Placement "Brag Doc" Mode
- **The v1.0 Trap:** Traditional job-search SaaS has brutal churn because **success = cancellation**. And students resist `$29/mo` recurring subscriptions when unemployed.
- **The Upgrade:**
  - **Pricing matched to buyer psychology:** Offer a **90-Day Placement Pass** (one-time payment, e.g., $29 USD / ₹799 INR) alongside Monthly Pro. Higher upfront cashflow, higher conversion, zero "forgot to cancel" resentment.
  - **Campus Cohort B2B2C:** Sell seasonal licenses to university placement cells, coding clubs, and bootcamps (recurring annual revenue independent of individual student graduation).
  - **Post-Placement Pivot ("CareerOS / Brag Mode"):** When a user moves a card to `Offer`, unlock a celebratory transition into **First-90-Days Onboarding & Promo Brag Vault** — logging weekly wins at their new job so their Master Vault stays warm for performance reviews, raises, and their *next* job switch 18 months later.

### 9. Use WXT Instead of Plasmo for the Chrome Extension
- **Technical Upgrade:** **WXT** (`wxt.dev`) gives Vite-native HMR, first-class TypeScript, automatic Manifest V3 generation, clean Chrome `sidePanel` API support, and seamless integration into a `pnpm` Turborepo without Plasmo's recent maintenance lag and build-cache quirks.

---

## Ideas Intentionally Parked (Avoid Feature Bloat)

To protect shipping velocity, **do NOT build** these in Phases 1–2:
- **Fully autonomous "apply while you sleep" bots** (ToS violation, spam degradation, destroys brand reputation).
- **Generic LeetCode clone inside PlacementOS** (link directly to curated problem slugs instead of maintaining a code-execution judge).
- **Native mobile apps** (web responsive Command Center + desktop Chrome Extension cover 95% of real workflows).
- **Custom ATS / Recruiter marketplace before supply liquidity** (win candidate workflow density first).
