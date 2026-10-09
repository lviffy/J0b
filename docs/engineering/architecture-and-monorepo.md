# System Architecture & Monorepo Specification — PlacementOS

> **Status:** Blueprint (Pre-code). No `apps/` or `packages/` code has been scaffolded yet.

---

## 1. High-Level System Architecture

PlacementOS separates **low-latency interactive UX** (`apps/web`, `apps/extension`) from **compute/LLM/PDF pipelines** (`apps/worker`) backed by a unified relational + vector database (**PostgreSQL 18/19 + `pgvector`**) and **Redis + BullMQ**.

```mermaid
flowchart TB
    subgraph Client["Client Surfaces"]
        Web["apps/web<br/>Next.js 16 App Router + React 19"]
        Ext["apps/extension<br/>Chrome MV3 (WXT + React + Side Panel)"]
    end

    subgraph Data["Core Data & Queue Layer"]
        PG[("PostgreSQL 18/19 + pgvector<br/>Drizzle ORM")]
        Redis[("Redis<br/>BullMQ + Rate Limiter + Cache")]
        R2[("Cloudflare R2 / S3<br/>PDFs & Resumes")]
    end

    subgraph Compute["Async Worker Plane"]
        Worker["apps/worker<br/>Node.js TS + BullMQ + Typst CLI"]
    end

    subgraph External["External Services"]
        LLM["Vercel AI SDK<br/>(Gemini / OpenAI)"]
        GH["GitHub REST API"]
        Email["Inbound Email Webhook<br/>(Resend / Cloudflare / Gmail PubSub)"]
        Pay["Stripe + Razorpay"]
    end

    Web -->|"Server Components & Actions"| PG
    Web -->|"Enqueue Jobs & Rate Limits"| Redis
    Web -->|"Presigned URLs"| R2
    Ext -->|"JWT Bearer (/api/v1/extension/*)"| Web
    Redis -->|"Consume Jobs"| Worker
    Worker -->|"Read/Write + Embeddings"| PG
    Worker -->|"Upload Tailored PDF"| R2
    Worker -->|"Structured Output"| LLM
    Worker -->|"Repo Signals"| GH
    Email -->|"POST Webhook"| Web
    Pay -->|"Billing Webhooks"| Web
```

---

## 2. Monorepo Workspace Layout (`pnpm` + Turborepo)

```text
thewar/
├── package.json                      # Root scripts (dev, build, lint, typecheck, db:*)
├── pnpm-workspace.yaml
├── turbo.json                        # Task caching & dependency pipeline
├── docker-compose.yml                # Local PostgreSQL (pgvector) + Redis
├── .env.example                      # Environment contract template
│
├── apps/
│   ├── web/                          # Next.js 16 (App Router, Turbopack, Cache Components)
│   │   ├── app/
│   │   │   ├── (marketing)/          # Landing, pricing, public proof pages
│   │   │   ├── (auth)/               # Login, signup, extension device link
│   │   │   ├── (app)/                # Authenticated workspace:
│   │   │   │   ├── onboarding/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── vault/
│   │   │   │   ├── pipeline/
│   │   │   │   ├── applications/[id]/tailor/
│   │   │   │   ├── learn/
│   │   │   │   ├── settings/
│   │   │   │   └── cohort/           # Phase 3 B2B view
│   │   │   └── api/
│   │   │       ├── auth/[...all]/    # Better Auth handler
│   │   │       └── v1/
│   │   │           ├── extension/    # clip-jd, autofill-profile, draft-answer
│   │   │           ├── webhooks/     # inbound-email, gmail, stripe, razorpay
│   │   │           └── jobs/[id]/    # Job status polling / SSE stream
│   │   └── ...
│   │
│   ├── worker/                       # Long-running Node.js/TS BullMQ service
│   │   ├── Dockerfile                # Node 22 + Typst binary (~30MB static binary)
│   │   └── src/
│   │       ├── queues/               # Queue definitions & retry backoff policies
│   │       ├── processors/
│   │       │   ├── resume-parse.ts
│   │       │   ├── vault-embed.ts
│   │       │   ├── resume-tailor.ts  # pgvector top-K + LLM + Verifier + Typst
│   │       │   ├── github-verify.ts
│   │       │   ├── roadmap-gen.ts
│   │       │   └── email-ingest.ts
│   │       └── lib/storage.ts        # R2/S3 upload helper
│   │
│   └── extension/                    # Chrome Extension (WXT + React + Tailwind)
│       ├── wxt.config.ts
│       └── entrypoints/
│           ├── background.ts         # Token refresh, API client, sidePanel routing
│           ├── popup/                # Quick Clip JD, Match Score, Ghost Badge
│           ├── sidepanel/            # Tier-2 Copy Blocks + Vault Q&A Drafter
│           └── content/
│               ├── clipper.ts        # User-triggered active-tab JD extractor
│               └── adapters/         # Tier 1 ATS: greenhouse.ts, lever.ts, ashby.ts
│
└── packages/
    ├── db/                           # Drizzle ORM schema, pgvector SQL, migrations, client
    ├── ai/                           # Vercel AI SDK providers, prompts, Zod schemas, verifier
    ├── pdf/                          # ResumeDocument AST -> Typst template & escaping engine
    └── shared/                       # Shared Zod schemas, skill normalizer, ATS maps, billing types
```

---

## 3. Critical Technical Decisions & Rationale

### 3.1 Embedding Strategy (Dimension Lock)
- **Decision:** Standardize every vector column (`vault_bullets.embedding`, `canonical_jds.embedding`) to **`vector(1536)`**.
- **Provider Options:**
  - OpenAI `text-embedding-3-small` (native 1536 dimensions), **or**
  - Google Gemini `gemini-embedding-001` configured explicitly with `outputDimensionality: 1536` (Matryoshka).
- **Rule:** Lock one embedding provider + model version in `packages/ai/embeddings.ts` and record `embedding_model` metadata so migrations are safe if ever swapped.

### 3.2 PDF Rendering Pipeline (`packages/pdf` + `apps/worker`)
- **Decision:** Compile resumes from a typed `ResumeDocument` JSON AST into PDF using **Typst CLI** inside `apps/worker` (with `@react-pdf/renderer` reserved only if a pure-JS emergency fallback is needed).
- **Why Typst:**
  1. Single ~30MB binary; compiles 1-page resumes in `< 50ms` (vs multi-second LaTeX cold starts).
  2. Crisp, deterministic ATS-readable text layer (no rasterized canvas text).
  3. All user strings are escaped by a dedicated `escapeTypst(text)` sanitizer before rendering.

### 3.3 Authentication & Extension Session Bridge
- **Decision:** **Better Auth** with Drizzle adapter.
- **Web App:** HTTP-only secure session cookies.
- **Chrome Extension:** Better Auth bearer/device-link flow:
  1. User clicks **Connect Extension** -> opens `/auth/extension-connect` in web app.
  2. Web app mints a scoped extension session token (hashed in DB, `ext_sessions` table, revocable in `/settings`) and delivers it to the extension via callback page / Chrome runtime message.
  3. All `/api/v1/extension/*` routes authenticate via `Authorization: Bearer <token>`.

### 3.4 Canonical JD Cache & Deduplication Flow
When `POST /api/v1/extension/clip-jd` receives `{ url, company, role, jdText }`:
1. Strip tracking query params (`utm_*`, `trk`, `refId`, `gh_src`) -> `canonicalUrl`.
2. Normalize whitespace/boilerplate -> compute SHA-256 / SimHash -> `contentHash`.
3. Lookup `canonical_jds` by `(canonicalUrl)` or `(contentHash)`:
   - **Cache Hit (< 30 days old):** Skip LLM extraction & JD embedding! Update `last_seen_at`, read `parsed_skills` & `embedding`, run pgvector cosine match against user's `vault_bullets`, and return response in `< 300ms`.
   - **Cache Miss:** Run fast LLM `extractJdSkills`, generate `1536`-dim JD embedding, upsert `canonical_jds`, compute match, and return in `< 2.5s`.

---

## 4. Async Job Queue Catalog (BullMQ)

| Queue Name | Trigger | Payload | Concurrency / Timeout | Failure Handling |
| --- | --- | --- | --- | --- |
| `resume.parse` | Onboarding PDF/DOCX upload | `{ userId, storageKey, mimeType }` | `30s` timeout, 2 retries | Mark onboarding upload `failed` with manual fallback prompt |
| `vault.embed` | Any `vault_bullet` create/update | `{ userId, bulletIds[] }` | `15s` timeout, 3 retries w/ exp backoff | Queue dead-letter alert; item remains editable |
| `resume.tailor` | User clicks "Tailor Resume" | `{ userId, applicationId, templateId }` | `45s` timeout, 2 retries | Write explicit error reason on `tailored_resumes.status` |
| `github.verify` | Proof-of-Work URL or onboarding repo | `{ userId, repoUrl, roadmapTaskId? }` | `25s` timeout, 2 retries | Fallback to `self_reported` if GitHub API rate-limited |
| `roadmap.generate` | Skill Gap refresh | `{ userId, targetRole, canonicalJdIds[] }` | `45s` timeout, 2 retries | Keep previous active roadmap intact on error |
| `email.ingest` | Inbound Alias / Gmail webhook | `{ userId, rawPayloadRef, receivedAt }` | `15s` timeout, 3 retries | Discard body in `finally {}` block always |

---

## 5. Planned Environment Variables Contract

> Blueprint only — create `.env.example` during Phase 0.

- **Database & Redis:** `DATABASE_URL`, `REDIS_URL`
- **Auth & Secrets:** `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TOKEN_ENCRYPTION_KEY` (32-byte AES-256 key)
- **AI Providers:** `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`
- **Storage (R2/S3):** `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
- **Inbound Email & Integrations:** `INBOUND_EMAIL_DOMAIN`, `INBOUND_WEBHOOK_SECRET`, `GITHUB_TOKEN` (optional higher API quota)
- **Billing (Phase 3):** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Extension:** `EXTENSION_ALLOWED_ORIGINS` (`chrome-extension://<id>`)

---

## 6. Deployment Topology (MVP -> Scale)

| Component | Recommended Host (MVP) | Scaling Path |
| --- | --- | --- |
| `apps/web` | **Vercel** (Next.js native) or **Railway** | Auto-scales serverless/edge handlers |
| `apps/worker` | **Railway / Fly.io** (Docker container w/ Node + Typst) | Scale horizontal worker replicas by BullMQ queue depth |
| PostgreSQL + `pgvector` | **Neon / Supabase / Railway PG18** (verified `pgvector` HNSW support) | Connection pooling (PgBouncer / Hyperdrive) |
| Redis | **Upstash Redis** (or Railway Redis) | Dedicated cluster for high BullMQ throughput |
| Storage | **Cloudflare R2** (zero egress fees for PDF downloads!) | Multi-region R2 |
| `apps/extension` | **Chrome Web Store** (Unlisted in Alpha -> Public in Beta) | Automated WXT zip artifact release |
