<img src="assets/icon.svg" width="64" height="64" alt="">

# PlacementOS (`theWAR`)

> **Status:** Implemented across Phases 0–3 (`apps/web`, `apps/worker`, `apps/extension`, and `packages/{db,ai,pdf,shared}`).

**PlacementOS** is a closed-loop career acceleration SaaS uniting **JD-driven skill building**, **hallucination-free resume tailoring**, **human-in-the-loop application execution**, and **pipeline tracking** in one system.

### Quick Start (Local Development)

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

---

## Documentation Index

### Governance & Agent Operating Rules
- [**AGENTS.md**](AGENTS.md) — Engineering invariants, monorepo map, tech stack guardrails, and execution rules for AI coding agents.
- [**SECURITY.md**](SECURITY.md) — PII protection, anti-hallucination audit controls, Chrome Extension ToS/anti-ban policy, and email privacy strategy.
- [**CONTRIBUTING.md**](CONTRIBUTING.md) — Branching, PR conventions, and Definition of Done standards.

### Product & Idea Evolution
- [**Product Requirements Document (PRD v1.1)**](docs/PRD.md) — Core modules, personas, KPIs, and functional requirements.
- [**Product Improvisations & Strategic Upgrades**](docs/product/idea-improvisations.md) — 9 architectural and product upgrades solving cold-start onboarding, Google CASA blockers, Workday autofill traps, and career-tech churn.
- [**UX Flows, States & Screen Inventory**](docs/product/ux-flows-and-screens.md) — Closed-loop journeys across the Web App and Chrome Extension.

### Business Strategy (Divided by Function)
- [**01 — Market, Personas & Positioning**](docs/business/01-market-and-personas.md) — Sequenced ICPs, competitive matrix, and closed-loop thesis.
- [**02 — Monetization, Pricing & Unit Economics**](docs/business/02-monetization-and-unit-economics.md) — 90-Day Placement Pass, India/Global PPP pricing, and per-user LLM/infra COGS modeling (`80–93%` gross margin).
- [**03 — Go-To-Market & Growth Loops**](docs/business/03-gtm-and-growth-loops.md) — Campus wedge strategy, PLG loops, and 90-day launch KPIs.
- [**04 — Legal Risks, Compliance & Moats**](docs/business/04-legal-risks-and-moats.md) — Anti-ban guarantees, privacy safeguards, and compounding data moats.

### Engineering & Execution Plan
- [**System Architecture & Monorepo Spec**](docs/engineering/architecture-and-monorepo.md) — Turborepo layout, Next.js 16 + BullMQ + Typst pipeline, Canonical JD cache, and deployment topology.
- [**Database Schema & API Spec (v1.1)**](docs/engineering/database-and-api-spec.md) — PostgreSQL + `pgvector` schema (bullet-level embeddings, CRM, email aliases, usage ledger), API contracts, and deterministic verifier algorithm.
- [**Step-by-Step Build Plan (Phase 0 -> Phase 3)**](docs/engineering/build-plan.md) — Week-by-week implementation roadmap, Definitions of Done, and MVP cut-line rules.
