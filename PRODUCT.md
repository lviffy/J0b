# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated-by-spec: Next.js 16 (App Router, React 19, Turbopack), TypeScript 5.x (strict), Tailwind CSS + shadcn/ui primitives, PostgreSQL 18 + pgvector + Drizzle ORM, Redis + BullMQ, Better Auth, Vercel AI SDK, Typst PDF compiler, WXT + React + TypeScript Chrome MV3 Extension, managed via pnpm + Turborepo (specified in docs/engineering/architecture-and-monorepo.md and AGENTS.md).

## Users

1. **Primary (Months 1–6):** Final and pre-final year university CS/engineering/data students navigating high-volume campus placement drives and internship seasons (30–100+ applications in 90 days) with strict Online Assessment (OA) deadlines.
2. **Secondary:** Early-career engineers/analysts/PMs (1–3 YoE) switching roles after work hours who need surgical skill-gap bridging, warm referral tracking, and ghost-job filtering.
3. **Institutional (Phase 3 B2B2C):** University Training & Placement (T&P) coordinators and bootcamp leads tracking cohort readiness and proof-of-work verification.

## Product Purpose

PlacementOS (`theWAR`) is a closed-loop Career Operating System that unifies **JD-driven skill acquisition**, **hallucination-free resume tailoring**, **human-in-the-loop application execution**, and **pipeline tracking** so job seekers stop juggling disconnected prep platforms, risky auto-apply bots, and spreadsheets. Success means higher 24h activation, zero unverified resume fabrications reaching recruiters, and measurable lift from Applied to OA/Interview.

## Positioning

- **Zero-Hallucination Vault Lineage:** Every tailored resume bullet maps to an immutable `vault_bullets.id` owned by the authenticated user and passes a deterministic metric/entity verifier before Typst PDF export.
- **JD -> Gap -> Proof-of-Work -> Vault Loop:** Clipped JDs expose missing skills, generate domain-twisted weekend micro-projects with measurable benchmarks, inspect submitted public GitHub repositories, and commit `repo_verified` bullets back into the Master Vault.
- **Anti-Ban Human-in-the-Loop Extension:** Active-tab clipping on user click, Tier-1 direct DOM autofill (Greenhouse, Lever, Ashby), and Tier-2 Side-Panel Copilot (Workday & custom portals)—never background scraping or automated form submission.
- **Canonical JD Cache & Hiring Velocity Index:** Zero-PII JD deduplication (`canonical_jds`) accelerates match scoring and surfaces community hiring-velocity / ghost-job badges.
- **Zero-CASA Inbound Tracking Alias:** Private forwarding addresses (`track+<token>@inbound.placementos.app`) update Kanban status and deadlines without storing raw email bodies.

## Operating Context

- **Web Command Center (`apps/web`):** Desktop-first operational workspace (responsive across tablet/mobile) spanning `/`, `/login`, `/onboarding`, `/dashboard`, `/vault`, `/pipeline`, `/applications/[id]/tailor`, `/learn`, `/settings`, and `/cohort`.
- **Async Worker Plane (`apps/worker`):** Background BullMQ processors for resume parsing, `vector(1536)` bullet embedding, grounded resume tailoring + Typst PDF compilation, GitHub repo verification, sprint roadmap generation, and inbound email classification.
- **Chrome Extension (`apps/extension`):** MV3 Popup (JD clipping, match score, ghost risk) and Side Panel (Tier-1 autofill trigger, copy blocks, Vault-grounded Q&A drafting).
- **Monetization & Post-Placement Retention:** Dual-region PPP pricing (Starter Free, Pro Monthly `$15`/`₹399`, 90-Day Placement Pass `$29`/`₹799`, Campus Cohort `$8`/`₹299` per seat), plus Post-Placement "Brag Doc" mode unlocked upon reaching `Offer`.

## Capabilities and Constraints

- **Invariants (AGENTS.md & SECURITY.md):** Strict multi-tenant isolation (`userId` scoping), `vector(1536)` embedding dimension lock, deterministic post-LLM verification (`verified` | `warning_unverified_metric` | `warning_unverified_skill`), Typst text escaping, zero permanent raw inbound email body storage, and one-click cascading account deletion (DB + storage).
- **Assumed/Inferred for Autonomous Execution:** Because the user explicitly instructed full autonomous implementation of the specs without pausing for interactive prompts, visual design system choices, copy polish on marketing surfaces, and local-dev service fallbacks (local disk/S3-compatible storage when R2 credentials are absent, deterministic heuristic fallback alongside Vercel AI SDK when live API keys are absent, and sandbox-safe Stripe/Razorpay provider adapters) are selected to keep every feature runnable end-to-end locally as well as in production.

## Brand Commitments

- **Product Name:** PlacementOS (`theWAR`)
- **Existing Icon Asset:** `assets/icon.svg` (64x64 rounded square `#dc2626` with centered white `T`; inferred primary brand mark unless evolved cohesively alongside `theWAR` / `PlacementOS` wordmark).
- **Tone:** Direct, empirical, calm, engineering-grade—no hype, no fake urgency, no unverified claims.

## Evidence on Hand

- Comprehensive specifications in `docs/PRD.md`, `docs/product/idea-improvisations.md`, `docs/product/ux-flows-and-screens.md`, `docs/business/01-04`, `docs/engineering/architecture-and-monorepo.md`, `docs/engineering/database-and-api-spec.md`, `docs/engineering/build-plan.md`, `AGENTS.md`, `SECURITY.md`, and `CONTRIBUTING.md`.
- Brand icon asset at `assets/icon.svg`.
- **Absences (must never be fabricated as live commercial proof):** No live customer testimonials, press logos, production user counts, or paid enterprise case studies exist yet; illustrative examples on marketing/demo views must be clearly framed as product demonstrations or seeded workspace samples.

## Product Principles

1. **Lineage Before Polish:** Grounded proof and verifiable source bullets always outrank persuasive prose.
2. **Closed Loop Over Point Tools:** Every clipped JD informs learning; every verified project strengthens tailoring; every outcome sharpens the next decision.
3. **Human in Command:** Automation prepares drafts, fills fields visibly, and flags risks—the candidate inspects and submits.
4. **Thin Web, Idempotent Workers:** Interactive surfaces stay fast while heavy AI, repo inspection, and PDF rendering execute reliably off-thread.
5. **Privacy by Architecture:** Strip PII before shared caches, drop raw emails immediately after classification, and make full deletion atomic.

## Accessibility & Inclusion

- Keyboard-accessible Kanban stage transitions, drawer navigation, and split-screen tailoring review controls.
- High-contrast text (`>= 4.5:1` body, `>= 3:1` large text), explicit focus rings, and non-color-only verification status labels (`Verified` vs `Unverified Metric/Skill` pills with icons/text).
