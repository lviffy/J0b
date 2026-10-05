# Contributing to PlacementOS (`theWAR`)

> **Current Phase:** Planning & Architecture Blueprint (pre-code).

## 1. Repository Philosophy

- **Docs-first execution:** Product logic, schema changes, and business assumptions live in `docs/` before code is written.
- **Scope discipline:** Respect the phase boundaries in [docs/engineering/build-plan.md](docs/engineering/build-plan.md). Never introduce Phase 2/3 complexity into Phase 1 MVP unless explicitly approved.
- **Keep business & technical docs separated:**
  - Market, pricing, GTM, and legal risks -> `docs/business/`
  - Product evolution, ideas, and UX flows -> `docs/product/`
  - Architecture, DB/API contracts, and build plan -> `docs/engineering/`

## 2. Planned Development Workflow (Phase 0+)

Once implementation begins:
1. Branch from `main` using clear prefixes: `feat/`, `fix/`, `docs/`, `chore/`.
2. Read [AGENTS.md](AGENTS.md) before modifying schema, prompts, or extension adapters.
3. Keep PRs small and single-purpose (e.g., one vertical slice: schema + server action + UI + test).
4. Use Conventional Commits (`feat(vault): ...`, `fix(tailor): ...`, `docs(plan): ...`).

## 3. Definition of Done for Any Feature PR

- [ ] TypeScript strict check passes (`pnpm typecheck`)
- [ ] Linter passes (`pnpm lint`)
- [ ] Zod validation added at all external boundaries (forms, API routes, LLM outputs)
- [ ] Multi-tenant ownership verified on DB queries
- [ ] Relevant tests added/updated and passing
- [ ] Documentation updated if contracts or env vars changed
