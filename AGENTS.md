# AGENTS.md — PlacementOS (`theWAR`) Engineering & Agent Operating Manual

> **Current Repo Status:** Full monorepo implemented (Phases 0–3) across `apps/{web,worker,extension}` and `packages/{shared,db,ai,pdf}`. Enforce all invariants below on every change.

This document governs all AI coding agents and human contributors working on **PlacementOS**. Read the referenced specifications before creating files, schema migrations, prompts, or extension adapters.

---

## 1. Core Product Invariants (Never Violate)

Every line of code must enforce these five non-negotiable rules:

1. **Zero-Hallucination Vault Lineage:**
   - The **Master Career Vault** (`vault_items` + `vault_bullets`) is the single source of truth for user experience, education, projects, and metrics.
   - No AI tailoring or Q&A generation endpoint may fabricate jobs, degrees, dates, skills, or quantitative metrics not grounded in the user's Vault.
   - Every generated resume bullet **must** reference a valid `source_bullet_id` owned by the authenticated user and pass the deterministic metric/entity verification gate before export.
2. **Anti-Ban Human-in-the-Loop Extension:**
   - The Chrome Extension operates **only** on explicit user action in the active, user-opened browser tab.
   - Never build headless background job-board scrapers, automated form-submission clickers, CAPTCHA solvers, or bulk auto-apply loops.
   - Users always review autofilled fields and click **Submit** manually.
3. **Privacy-First Email & PII Handling:**
   - Never persist raw inbound email bodies long-term; extract structured status metadata (`stage`, `company`, `role`, `deadline`, `confidence`) and discard or purge raw payloads immediately after processing.
   - Never expose user PII (name, email, phone, GPA, links, exact resume text) in cross-user canonical JD caches or ghost-job aggregate signals.
4. **Thin Web Tier, Async Heavy Work:**
   - Next.js Server Components/Actions and API Route Handlers must remain fast (`< 200ms` for standard mutations/reads).
   - Offload resume parsing, embedding generation, resume tailoring + deterministic audit, PDF rendering, GitHub repo verification, and inbound email classification to background workers (BullMQ + Redis).
5. **Single Source of Schema & Validation:**
   - All shared DTOs, API payloads, LLM structured output contracts (`generateObject`), and database entities must share strict **Zod** schemas and **TypeScript (strict mode)** types across the monorepo.

---

## 2. Planned Monorepo Map

Target structure (see [docs/engineering/architecture-and-monorepo.md](docs/engineering/architecture-and-monorepo.md) for full details):

```text
thewar/
├── AGENTS.md                         # You are here
├── README.md                         # Project overview & doc index
├── SECURITY.md                       # Security, privacy, anti-ban & CASA policy
├── CONTRIBUTING.md                   # Branching, PR, commit & doc conventions
├── docs/
│   ├── PRD.md                        # Baseline PRD + v1.1 architectural clarifications
│   ├── business/
│   │   ├── 01-market-and-personas.md
│   │   ├── 02-monetization-and-unit-economics.md
│   │   ├── 03-gtm-and-growth-loops.md
│   │   └── 04-legal-risks-and-moats.md
│   ├── product/
│   │   ├── idea-improvisations.md    # Strategic upgrades over v1.0 PRD
│   │   └── ux-flows-and-screens.md   # User journeys, states & UI inventory
│   └── engineering/
│       ├── architecture-and-monorepo.md
│       ├── database-and-api-spec.md
│       └── build-plan.md             # Phase 0 -> Phase 3 execution roadmap
├── apps/                             # [Planned - Phase 0+]
│   ├── web/                          # Next.js 16 App Router + Tailwind + shadcn/ui
│   ├── worker/                       # Node.js/TS BullMQ workers + Typst PDF compiler
│   └── extension/                    # Chrome MV3 Extension (WXT + React + TypeScript)
└── packages/                         # [Planned - Phase 0+]
    ├── db/                           # Drizzle ORM schema, pgvector helpers, migrations
    ├── ai/                           # Vercel AI SDK prompts, Zod schemas, verifier
    ├── pdf/                          # Resume AST -> Typst template compiler
    └── shared/                       # Shared Zod contracts, constants, ATS field maps
```

---

## 3. Target Technical Stack & Guardrails

| Concern | Choice | Agent Rules |
| --- | --- | --- |
| **Package Manager** | `pnpm` + Turborepo | Never mix `npm` or `yarn` lockfiles. |
| **Web Framework** | Next.js 16 (App Router, React 19, Turbopack) | Prefer Server Components for reads; use Server Actions for web mutations; use `/api/v1/*` Route Handlers only for extension/webhook/SSE endpoints. |
| **Language** | TypeScript 5.x (`strict: true`, `noUncheckedIndexedAccess: true`) | Never use `any`, `@ts-ignore`, or unchecked JSON casts (`JSON.parse(...) as Foo`). Always parse with Zod. |
| **Database** | PostgreSQL 18/19 + `pgvector` + Drizzle ORM | Always scope queries by `userId` from verified session/JWT. Never interpolate raw SQL strings with user inputs. Use HNSW cosine index on embedding columns. |
| **Embeddings** | Locked single model/dimension (`1536` dims) | Never mix vector dimensions or embedding providers in the same column without a re-index migration. |
| **Queues & Cache** | Redis + BullMQ | Every worker job must be idempotent, retry-safe, and write explicit status transitions (`queued` -> `processing` -> `completed` \| `failed`). |
| **Auth** | Better Auth | Web uses HTTP-only session cookies. Chrome Extension uses short-lived scoped bearer tokens issued via OAuth/device handoff. |
| **AI Orchestration** | Vercel AI SDK + Zod (`generateObject`) | Pin task-appropriate model tiers (fast/cheap for extraction & email classification; reasoning-capable for tailoring & roadmaps). Set token budgets and rate limits. |
| **PDF Generation** | Typst (primary) / React-PDF (fallback) | Escape all user text before template rendering to eliminate template-injection risks. |
| **UI** | Tailwind CSS + shadcn/ui | Ensure accessible keyboard navigation, loading skeletons, optimistic Kanban transitions with rollback, and explicit warning UI for unverified metrics. |

---

## 4. Coding, Security & Verification Standards

### Database & Migration Rules
- All tables use `uuid` primary keys (`defaultRandom()`) and `timestamptz` audit columns (`createdAt`, `updatedAt`).
- Every user-owned table must cascade on user deletion (`onDelete: 'cascade'`) so one-click account erasure removes all relational records.
- Never edit an already-applied Drizzle migration; create a new migration instead.

### AI Prompt & Anti-Hallucination Rules
- Every AI prompt lives in `packages/ai/prompts/` with a paired Zod output schema in `packages/ai/schemas/`.
- Resume tailoring runs in two mandatory stages:
  1. **LLM Synthesis (`generateObject`):** Selects/rewrites bullets using ONLY provided `vault_bullets` context and outputs `sourceBulletId` per line.
  2. **Deterministic Verifier (`verifyTailoredResume`):** Validates ownership of `sourceBulletId`, compares extracted numeric metrics (`%`, `$`, multipliers, counts) and tech tokens against source data, and attaches `verificationStatus` (`verified` | `warning_unverified_metric` | `warning_unverified_skill`).

### Extension Security Rules
- Validate all `/api/v1/extension/*` payloads with Zod, enforce strict CORS/origin allowlists, and apply Upstash/Redis sliding-window rate limits per user.
- Never bundle API secrets, LLM keys, or database credentials inside `apps/extension`.
- Keep ATS DOM selectors modular per platform (`adapters/greenhouse.ts`, `adapters/lever.ts`, `adapters/ashby.ts`) with graceful fallback to the Side-Panel Copy Copilot.

### Testing & Verification Gates (Before Marking Any Task Done)
When implementation begins, no task is complete without passing:
1. `pnpm typecheck` across all workspace packages.
2. `pnpm lint` with zero errors.
3. Unit tests for pure business logic (especially the deterministic anti-hallucination verifier, readiness score math, and Zod schema parsers).
4. Integration tests for DB queries (multi-tenant isolation: User A cannot read/mutate User B's Vault, applications, or tailored resumes) and worker job idempotency.

---

## 5. How Agents Should Execute Tasks

1. **Before coding a feature:** Read [docs/engineering/build-plan.md](docs/engineering/build-plan.md) for the active phase and [docs/engineering/database-and-api-spec.md](docs/engineering/database-and-api-spec.md) for exact contracts.
2. **Check scope:** Do not pull Phase 2/3 features (e.g., Gmail OAuth, Mock Interviews, B2B Dashboards) into Phase 1 MVP PRs unless explicitly instructed.
3. **Update docs alongside schema/API changes:** If an implementation decision changes a table, endpoint, or invariant, update the relevant `docs/` file in the same change.
4. **Protect the user from silent failures:** Surface rate limits, unverified resume bullets, parsing failures, and unsupported ATS portals clearly in UI state.
