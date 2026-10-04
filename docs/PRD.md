# Product Requirements Document (PRD): PlacementOS

**Document Version:** 1.1 (Baseline v1.0 + Architectural & Product Clarifications)
**Target Stack:** Next.js 16 (App Router, React 19), TypeScript 5.x, PostgreSQL 18/19 + `pgvector`, Drizzle ORM, Redis + BullMQ, WXT Chrome Extension
**Status:** Pre-Implementation Execution Blueprint

> **Note:** For strategic upgrades and improvisations proposed over the original v1.0 draft, see [docs/product/idea-improvisations.md](product/idea-improvisations.md). For business model, pricing, GTM, and legal risk analysis, see `docs/business/`.

---

## 1. Executive Summary

### 1.1 Product Vision
PlacementOS is an end-to-end career acceleration SaaS that unifies **skill acquisition**, **application execution**, and **pipeline tracking** into a single closed-loop system. Instead of forcing job seekers to juggle disconnected tools (Notion/Sheets for tracking, LeetCode/YouTube for unfocused learning, and risky auto-apply bots), PlacementOS uses live Job Descriptions (JDs) to dictate what users learn, converts verified proof-of-work into resume bullet points, and provides a human-in-the-loop copilot to apply safely.

### 1.2 Problem Statement
1. **Unfocused Learning:** Candidates spend months learning generic topics that do not match actual target role requirements.
2. **Resume Hallucinations & ToS Bans:** Existing AI tools invent fake skills on resumes or rely on fragile scrapers/auto-submitters that violate platform Terms of Service.
3. **Fragmented Tracking:** Applications, Online Assessments (OAs), recruiter emails, and referral follow-ups fall through the cracks across spreadsheets and inboxes.

### 1.3 North Star & MVP KPIs

| Metric | Target (First 90 Days) | Measurement Method |
| --- | --- | --- |
| **Activation Rate** | `> 60%` | Users who populate their Master Vault and clip/add at least 1 JD within 24 hours. |
| **Hallucination Rate** | `< 1%` | Percentage of generated resume bullets flagged by deterministic verifier or users as unverified/inaccurate. |
| **Weekly Active Learners** | `> 40%` | Users completing at least 2 roadmap tasks or logging 3 applications per week. |
| **Interview Conversion Lift** | `2x baseline` | Ratio of tailored applications moving from *Applied* to *OA/Interview* vs. baseline. |

---

## 2. Target Personas

1. **Campus Placement / Internship Seeker (Primary Launch Wedge):** Final or pre-final year university students preparing for software, data, or product roles. Needs fast resume tailoring across high-volume drives, gap-focused project building, and OA deadline tracking.
2. **Early-Career Switcher (Secondary):** Professionals (1–3 YoE) targeting higher-tier roles. Needs targeted gap closing, referral CRM, and clean ATS resumes.
3. **Placement Coordinator / Bootcamp Lead (Phase 3 B2B):** Needs aggregate visibility into cohort readiness, proof-of-work completion, and placement funnel health.

---

## 3. Functional Modules

### Module 1: Onboarding & Master Career Vault
- **FR-1.1 Multi-Source Import:** Upload PDF/DOCX resume *plus* v1.1 GitHub Repo-to-Vault analyzer and Guided Brag-Sheet Wizard (solves empty-resume cold start for students).
- **FR-1.2 Atomic Vault Items & Bullets:** Structured entities (`experience`, `project`, `education`, `certification`) decomposed into normalized `vault_bullets` with tags, extracted metrics, and `proof_url` + verification tier (`self_reported`, `repo_verified`, `benchmark_verified`).
- **FR-1.3 Bullet-Level Vector Indexing:** Embed each `vault_bullet` (and `vault_item` summary) into a standardized `vector(1536)` column in PostgreSQL (`pgvector`) for precise semantic retrieval.

### Module 2: JD-Driven Skill Engine (Learn)
- **FR-2.1 Target Role & JD Ingestion:** Users define 1–3 target roles or clip/paste 3–5 JDs. System extracts recurring hard skills, frameworks, and domain patterns (deduplicated via `canonical_jds` cache).
- **FR-2.2 Skill Gap Matrix:** Compares JD requirements against Master Vault and outputs a **Readiness Score (0–100%)** broken down by *Core Tech Stack*, *Projects/Proof-of-Work*, and *Interview Prep*.
- **FR-2.3 Dynamic Learning Roadmap:** Week-by-week sprint plan with concept micro-tasks, targeted drills, and **personalized Proof-of-Work projects** (tailored with domain twists + measurable benchmark requirements to avoid cookie-cutter projects).
- **FR-2.4 Proof-of-Work Verification Loop:** User submits GitHub/live URL -> system inspects public repo signals (`package.json`, README, tests, commit evidence) -> drafts 2–3 verified resume bullets for one-click commit into Master Vault.

### Module 3: Grounded Application Copilot (Get Placed)
- **FR-3.1 Vault-Grounded Resume Tailoring:**
  - Cosine-similarity retrieval (`pgvector`) selects top matching `vault_bullets` for a saved JD.
  - LLM rewrites/reorders *only* selected bullets into a structured `ResumeDocument` AST (`source_bullet_id` mandatory per line).
  - **Deterministic Citation & Metric Guardrail:** Programmatic validator checks every number/entity against source Vault data and attaches warning flags before export.
  - Compiles to ATS-friendly single-column PDF via **Typst** (or React-PDF fallback).
- **FR-3.2 Chrome Extension Copilot (Anti-Ban Architecture):**
  - **JD Clipper:** Reads active-tab DOM on explicit click (LinkedIn, Greenhouse, Lever, Ashby, Workday) -> sends to `/api/v1/extension/clip-jd`.
  - **Live Match & Hiring-Velocity / Ghost Badge:** Displays match breakdown plus crowd-sourced posting longevity and response-rate signals.
  - **Tiered Autofill Copilot:**
    - *Tier 1 (Direct DOM Autofill):* Greenhouse, Lever, Ashby.
    - *Tier 2 (Side-Panel Copilot):* Workday & custom portals (1-click copy blocks + Vault-grounded custom Q&A drafting).
    - User always reviews and submits manually.

### Module 4: Placement Command Center (Track)
- **FR-4.1 Kanban Pipeline:** Drag-and-drop stages: `saved`, `applied`, `oa`, `interview`, `offer`, `rejected`, with OA/interview countdown deadlines.
- **FR-4.2 Email Auto-Sync (v1.1 Two-Stage Architecture):**
  - *Primary (MVP/Phase 2):* Dedicated per-user **Inbound Tracking Alias** (`track+<token>@inbound.placementos.app`) paired with a 1-minute Gmail/Outlook forwarding filter — zero Google Restricted Scope CASA audit required.
  - *Optional (Phase 2.5+):* Direct Gmail OAuth (`gmail.readonly`) once CASA Tier 2 certification is complete.
  - Never stores raw email bodies permanently; extracts status updates and deadline dates.
- **FR-4.3 Referral & Outreach CRM:** Per-company contact tracker (`contacts`, `outreach_logs`) with automated 5-day follow-up reminders and Vault-referenced cold-message drafts.
- **FR-4.4 Daily Execution Dashboard:** Combines application targets (e.g., "2 tailored applications today") and learning momentum ("1 roadmap task completed") in one execution hub.

---

## 4. Non-Functional Requirements Summary

- **Performance:** Dashboard LCP `< 1.5s`; Extension JD clip + match score `< 2.5s` (accelerated by `canonical_jds` cache).
- **Security & Erasure:** TLS 1.3, AES-256 object storage, encrypted OAuth tokens, one-click cascading account deletion.
- **Unit Economics Protection:** Redis sliding-window rate limits per tier + canonical JD deduplication cache.

---

## 5. Phased Delivery Overview

Detailed tasks, dependencies, and Definitions of Done live in [docs/engineering/build-plan.md](engineering/build-plan.md):
- **Phase 0 (Days 1–3):** Monorepo, PostgreSQL+pgvector, Redis, Auth, CI scaffolding.
- **Phase 1 (Weeks 1–4):** Master Vault (PDF + manual + embeddings) -> Kanban -> Grounded Tailoring + Typst PDF -> Extension JD Clipper + Match Score.
- **Phase 2 (Weeks 5–8):** Skill Gap Engine + Roadmap -> GitHub Proof-of-Work Loop -> Extension Tier 1 Autofill & Side Panel -> Inbound Email Alias Sync + Outreach CRM.
- **Phase 3 (Weeks 9–12):** Billing (Season Pass + Pro + INR/USD PPP) -> Crowd Ghost-Job & Hiring Velocity Network -> Mock Interview Module -> B2B Cohort View.
