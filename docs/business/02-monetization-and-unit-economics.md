# Business 02: Monetization, Pricing & Unit Economics

## 1. Solving the Career-Tech Churn Paradox

Job-search SaaS faces a structural flaw: **when the product succeeds, the customer gets hired and cancels.**

PlacementOS solves this via three levers:
1. **90-Day Placement Season Pass (Upfront Cashflow):** Aligns billing with real hiring cycles instead of forcing monthly subscriptions students resent and immediately cancel.
2. **B2B2C Cohort Licensing (Phase 3):** University placement cells and bootcamps renew every semester as new student batches enter, turning seasonal user churn into institutional recurring revenue.
3. **Post-Placement "Brag Doc" Retention Mode:** Once an application hits `Offer`, the user flips into *First-90-Days Onboarding & Promo Brag Mode*—continuing to store quantified work wins inside their Master Vault for appraisals and future switches.

---

## 2. Pricing Tiers (Dual-Region PPP Strategy)

> **Principle:** Keep the Free tier genuinely useful enough to drive viral adoption and activation, while gating *high-margin automation, unlimited tailoring, GitHub proof verification, and CRM depth* behind paid tiers.

| Tier | Target User | Global (USD) | India PPP (INR) | Core Limits & Entitlements |
| --- | --- | --- | --- | --- |
| **Starter (Free)** | Discovery & Activation | `$0` | `₹0` | 1 Master Vault (up to 15 bullets), 10 JD clips/mo, 3 tailored PDFs/mo, basic Kanban (up to 25 active cards), 1 basic Skill Gap scan |
| **Pro Monthly** | Active Switchers | `$15 / mo` | `₹399 / mo` | Unlimited Vault bullets, 60 JD clips/mo, 30 tailored PDFs/mo, Tier-1 Autofill + Side-Panel Q&A, Inbound Email Alias sync, Outreach CRM, Skill Roadmaps + Repo Verification |
| **90-Day Placement Pass** *(Hero Offer)* | Campus & Sprint Hunters | `$29` (one-time 90d) | `₹799` (one-time 90d) | Full Pro features for 90 days + Priority Tailoring Queue + Mock Interview Rubric Credits (Phase 3) + 12-month read/export archive |
| **Campus / Bootcamp Cohort** *(Phase 3 B2B)* | T&P Cells, Clubs, Bootcamps | `$8 / seat / sem` *(min 50 seats)* | `₹299 / seat / sem` *(min 50 seats)* | Cohort Readiness Dashboard, bulk onboarding, verified proof-of-work audit logs, coordinator CSV/analytics |

---

## 3. LLM & Infrastructure Unit Economics

Assumptions below reflect disciplined multi-tier model routing (fast/cheap flash-tier LLM for extraction & email classification; higher-reasoning model for tailoring & roadmaps) **plus** the `canonical_jds` deduplication cache.

### Estimated Variable AI Cost per Operation

| Operation | Model Tier & Strategy | Est. Tokens (In / Out) | Est. Cost / Call | Optimization Lever |
| --- | --- | --- | --- | --- |
| **Onboarding Resume Parse** | Fast structured JSON (`generateObject`) | ~3,000 / 1,200 | `~$0.0015` | One-time per user |
| **Bullet Embedding (`1536d`)** | Embedding API (`text-embedding-3-small`) | ~150 / — | `~$0.000003` | Computed only on create/edit |
| **JD Clip & Skill Extract** | Fast structured JSON | ~2,500 / 500 | `~$0.0010` | **Canonical JD Cache gives 60–80% cache hit rate -> `$0.0002–$0.0004` avg** |
| **Grounded Resume Tailor + Typst** | Reasoning model (`generateObject`) + local TS verifier + Typst binary | ~3,500 / 1,200 | `~$0.005–$0.012` | Retrieve only Top-12 bullets via `pgvector` instead of dumping full Vault |
| **Roadmap & Gap Plan** | Reasoning model | ~4,000 / 2,000 | `~$0.010` | Regenerated only on explicit user refresh or >=3 new JDs |
| **Inbound Email Classification** | Fast structured JSON | ~800 / 150 | `~$0.0003` | Deterministic regex/sender pre-filter skips non-job emails (`$0`) |

### Active Pro User Monthly COGS Envelope
Suppose a heavy active Pro user in a month performs:
- 40 JD clips (at 65% cache hit -> 14 LLM parses) = `~$0.014`
- 25 tailored resumes = `~$0.25`
- 4 roadmap/repo verifications = `~$0.05`
- 30 inbound email parses + 20 Q&A drafts = `~$0.04`
- Object storage (R2) + DB/Redis share per active user = `~$0.10–$0.20`

**Total Variable COGS (Heavy Active User):** **`~$0.45 – $0.60 / month`**
- On **India Pro (`₹399 ≈ $4.70`)** after ~3% payment gateway fees -> **~84%+ Gross Margin**.
- On **India 90-Day Pass (`₹799 ≈ $9.40`)** over 3 months (~$1.60 total COGS) -> **~80%+ Gross Margin**.
- On **US Pro (`$15/mo`)** -> **~93%+ Gross Margin**.

---

## 4. Cost-Control Guardrails (Built into Architecture)

1. **Redis Sliding-Window Rate Limits:** Hard daily/monthly caps per tier (`tailored_resumes`, `jd_clips`, `custom_qa_drafts`) enforced before queuing LLM jobs.
2. **Canonical JD Cache First:** Always hash `(canonical_url, jd_simhash)` before calling an LLM extractor.
3. **Regex Pre-Filter on Inbound Email:** Drop newsletters/marketing/non-ATS senders cleanly before invoking LLM classification.
4. **Top-K Retrieval Caps:** Pass max 12–15 `pgvector`-retrieved bullets to the tailoring prompt to bound input context tokens regardless of Vault size.
