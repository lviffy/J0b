# Business 04: Legal Risks, Platform Compliance & Strategic Moats

## 1. Platform ToS & Anti-Ban Risk Analysis

Automated job-application bots routinely get user accounts suspended on LinkedIn and flagged by ATS spam filters. PlacementOS treats **user account safety** as a hard product constraint.

| Risk Area | Hazard | Mitigation Built into PlacementOS |
| --- | --- | --- |
| **LinkedIn / Job Board Scraping** | Server-side scraping or automated headless browsers violate ToS and trigger IP/account bans | **Active-Tab Client Clipping Only:** Extension reads only the visible page the user manually opened, exclusively on click. Zero background crawling. |
| **ATS Auto-Submit Spam** | Bots mass-submitting unchecked forms flood recruiters and provoke ATS CAPTCHA/ban blocks | **Human-in-the-Loop Autofill:** Tier 1 (Greenhouse/Lever/Ashby) fills visible form inputs; Tier 2 (Workday) uses Side-Panel Copy + Vault Q&A; user always clicks **Submit** manually. |
| **AI Resume Fabrication** | Users knowingly/unknowingly sending fabricated claims creates reputational & legal liability | **Strict Vault Lineage + Deterministic Verifier:** Every bullet maps to a `source_bullet_id`; unverified numbers/keywords require explicit user confirmation and warning clearance. |
| **Google OAuth (`gmail.readonly`) Audit** | Restricted scope requires $500–$4,500+ CASA Tier 2/3 audit before scaling beyond 100 users | **Inbound Email Alias First:** Dedicated `track+<token>@inbound...` forwarding address launches with zero CASA dependency and full user filter control. |
| **PII & Data Protection (GDPR / India DPDP)** | Resumes contain personal contact details, academic history, and employment records | AES-256 storage encryption, zero raw email body retention, PII stripped before `canonical_jds` aggregation, one-click cascading account deletion. |

---

## 2. Defensibility & Long-Term Moats

LLMs and simple PDF wrappers are commodities. PlacementOS builds **four compounding moats** over 12 months:

### Moat 1: The Verified Career Graph (Master Vault + Proof Tiers)
Generic AI tools operate statelessly on flat text resumes. PlacementOS accumulates a structured, bullet-level graph of **what a candidate built, which skills it proved, and which external GitHub/benchmark artifacts verify it**. Rebuilding that verified lineage elsewhere creates high switching friction.

### Moat 2: Canonical JD & Hiring Velocity Network Effect
Every clipped JD and anonymized pipeline transition (`Applied -> OA -> Interview` timestamps) enriches a proprietary real-time dataset:
- Which JDs are stale/ghost postings vs actively interviewing.
- Real median time from application to OA per company/role.
- Exact skill stacks rising or falling across real active postings (not outdated yearly surveys).

### Moat 3: Workflow Gravity Across the Entire Placement Funnel
Because **Learn** (roadmaps), **Apply** (extension + tailored PDFs), and **Track** (Kanban + email sync + outreach CRM) share one database, the system gets smarter with every user action without manual re-entry.

### Moat 4: Institutional B2B2C Distribution (Phase 3)
Once campus placement cells and bootcamps standardize cohort readiness tracking on PlacementOS, each incoming class inherits the workflow organically at near-zero CAC.

---

## 3. Open Business Decisions to Lock Before Phase 3

1. **Payment Processor Split:** Use **Stripe** for USD/Global cards and **Razorpay** (UPI + cards) for India INR PPP billing, abstracted behind a clean `BillingProvider` interface in `packages/shared`.
2. **Consent Mechanics for Crowd Signals:** Make anonymized Hiring Velocity telemetry an explicit, transparent opt-in toggle during onboarding (default ON with clear explanation that **zero PII, names, or resumes** are ever shared).
3. **Recruiter/Campus Verification Portal (Future Option):** Decide post-PMF whether verified candidate profiles become an opt-in inbound talent directory (only after candidate supply exceeds 25k+ verified profiles).
