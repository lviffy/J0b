# Security, Privacy & Compliance Policy — PlacementOS

> **Status:** Pre-implementation security specification (applies from Phase 0 onward).

PlacementOS handles sensitive candidate career data, resumes containing PII, authentication tokens, and job-application workflows. Security and platform compliance are product foundations, not afterthoughts.

---

## 1. Data Classification & Protection

| Data Class | Examples | Storage & Encryption | Retention Policy |
| --- | --- | --- | --- |
| **PII & Credentials** | Email, phone, OAuth refresh tokens, extension JWTs | Postgres + AES-256-GCM application-level encryption for OAuth secrets; TLS 1.3 in transit | Deleted immediately on account erasure (`ON DELETE CASCADE`) |
| **Career Source Truth** | Uploaded resumes, `vault_items`, `vault_bullets`, generated PDFs | S3/R2 private buckets with server-side encryption (AES-256) + short-lived presigned URLs (`<= 5 min`) | Purged from DB and object storage on user deletion |
| **Job Descriptions & Signals** | `canonical_jds`, anonymized ghost-job timestamps/outcomes | Postgres (stripped of all user PII before canonicalization) | Retained as anonymized platform telemetry |
| **Inbound Tracking Emails** | Forwarded application emails / Gmail sync events | Transient worker memory only | **Raw email body is never stored permanently**; only extracted status metadata (`company`, `stage`, `deadline`) is persisted |

---

## 2. Anti-Hallucination & Resume Integrity Controls

- **Lineage Enforcement:** Every tailored resume bullet stores a foreign key/reference to `vault_bullets.id`.
- **Ownership Check:** Tailoring workers verify all referenced `vault_bullet_id` records belong to the requesting `user_id`.
- **Deterministic Post-Processing:** Even when an LLM outputs structured JSON, a deterministic validator checks:
  - Numeric claims (`%`, dollar figures, latency ms, user counts, multipliers) against source bullet text.
  - Proper nouns / frameworks against the user's verified skill inventory.
  - Any discrepancy triggers a mandatory UI warning (`Unverified Metric — Review Before Export`).

---

## 3. Chrome Extension & Third-Party ToS Compliance

To protect both users (from LinkedIn/ATS account bans) and PlacementOS (from legal/DMCA/CFAA risks):

1. **User-Initiated Only:** The extension reads only the active DOM when the user clicks "Clip JD" or "Analyze Match", or opens the Side-Panel Copilot.
2. **Zero Automated Scraping:** No background tabs, no headless Playwright/Puppeteer crawling of LinkedIn/Indeed/Workday, no scheduled polling of job-board endpoints.
3. **Human-in-the-Loop Submission:** Autofill populates form fields visibly on screen. The extension **never** dispatches synthetic `click()` events on final "Submit Application" buttons.
4. **Minimal Manifest Permissions:** Use `activeTab`, `storage`, and `sidePanel` rather than broad `<all_urls>` read/write permissions whenever possible; restrict host permissions to explicitly supported ATS/job domains.

---

## 4. Email Sync Privacy & Google OAuth Strategy

- **MVP / Phase 2 Default (Dedicated Inbound Forwarding Alias):**
  - Users receive a unique, high-entropy forwarding address (`track+<random_id>@inbound.placementos.app`).
  - Users configure a single narrow filter in Gmail/Outlook/University email to forward *only* job-related emails.
  - Zero access to personal emails; avoids Google's Restricted Scope (`gmail.readonly`) CASA Tier 2/3 audit overhead during early stage.
- **Optional Phase 2.5+ Gmail OAuth:**
  - Strict incremental opt-in using `gmail.readonly` only.
  - Server-side query allowlist filtering strictly by job keywords/ATS domains.
  - Requires completing Google OAuth Verification & CASA Tier 2 assessment before scaling past 100 test users.

---

## 5. API Security, Rate Limiting & Abuse Prevention

- **Authentication:** Short-lived signed tokens for the Chrome Extension (`<= 15m` access token with rotation or revocable device session).
- **Multi-Tenant Isolation:** Every database query in Server Actions, Route Handlers, and Workers must include explicit `eq(table.userId, session.user.id)` filters.
- **Rate Limits (Redis Sliding Window):**
  - Free-tier AI caps (e.g., max 5 tailored resumes/day, max 10 JD clips/day) to prevent wallet-draining abuse.
  - Strict file-upload limits on onboarding resumes (`<= 5 MB`, MIME + magic-byte validation for PDF/DOCX only).
- **PDF Template Injection Defense:** Escape all special characters in user text before compiling Typst templates; run PDF compilation inside an isolated worker sandbox with strict memory/CPU timeouts (`< 10s`).

---

## 6. One-Click Right to Erasure

Account deletion endpoint must execute transactionally:
1. Enqueue/delete all objects in R2/S3 under `users/{user_id}/`.
2. Revoke active OAuth tokens (Google/GitHub) and extension device sessions.
3. Delete `users` row (`ON DELETE CASCADE` clears `vault_items`, `vault_bullets`, `applications`, `tailored_resumes`, `roadmap_tasks`, `contacts`, `outreach_logs`, `email_events`).
4. De-identify or unlink any anonymized `canonical_jds` contribution counters.
