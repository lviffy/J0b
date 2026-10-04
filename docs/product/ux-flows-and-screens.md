# UX Flows, States & Screen Inventory — PlacementOS

This document maps the core user journeys across the **Web App** (`apps/web`) and **Chrome Extension** (`apps/extension`), including critical edge states (empty vault, unverified resume claims, rate limits, unsupported ATS).

---

## 1. End-to-End Closed-Loop Journey

```mermaid
flowchart LR
    A["1. Onboarding<br/>Resume PDF / GitHub / Brag Wizard"] --> B["2. Master Career Vault<br/>Verified Bullets + Embeddings"]
    B --> C["3. Chrome Extension<br/>Clip JD + Live Match + Ghost Badge"]
    C --> D["4. Skill Gap Engine<br/>Readiness Score + Sprint Plan"]
    D --> E["5. Weekend Proof-of-Work<br/>GitHub Verify -> Commit to Vault"]
    E --> B
    C --> F["6. Grounded Tailoring<br/>pgvector Select -> Audit -> Typst PDF"]
    F --> G["7. Human-in-the-Loop Apply<br/>Tier 1 Autofill / Side-Panel Copilot"]
    G --> H["8. Command Center<br/>Kanban + Email Alias Sync + Outreach CRM"]
```

---

## 2. Core User Flows & Edge States

### Flow A: Day-0 Onboarding (< 5 Minutes to First Value)
1. Sign up via Google OAuth or Email/Password (Better Auth).
2. Choose target track (e.g., *Backend SWE Intern*, *Full-Stack New Grad*, *Data Analyst*) + 1–3 target roles.
3. **Choose Vault Import Path (multi-select):**
   - Upload existing Resume (PDF/DOCX, max 5 MB) -> async parser progress state (`Parsing sections -> Extracting metrics -> Indexing bullets`).
   - Paste 1–3 public GitHub repo URLs -> drafts verified project items.
   - Skip / "I have no resume yet" -> 5-prompt Guided Brag Sheet.
4. **Vault Review Screen:** User approves/edits parsed bullets, adds optional metrics or proof URLs.
5. **Activation Prompt:** Install Chrome Extension OR paste first target JD to compute instant **Readiness Score**.

### Flow B: Clipping a JD & Checking Match (Chrome Extension)
1. User browses LinkedIn / Greenhouse / Lever / Ashby / Workday.
2. User clicks the PlacementOS Extension icon (or floating action chip).
3. Extension extracts visible title, company, URL, and JD text locally from active DOM.
4. Calls `POST /api/v1/extension/clip-jd`:
   - **Cache hit (`canonical_jds`):** Returns match score + missing skills + Hiring Velocity badge in `< 500ms`.
   - **Cache miss:** Extracts JD skills via fast LLM, computes cosine match vs user's `vault_bullets`, saves `saved` application card (`< 2.5s`).
5. **Extension Popover displays:**
   - Match Score (`78%`), Matched Skills (green), Missing Gaps (amber).
   - Hiring Velocity / Ghost Risk badge (`Active` / `Stale > 45d` / `Insufficient Data`).
   - Quick Actions: **Tailor Resume**, **Add Missing Skills to Roadmap**, **Open Side-Panel Copilot**.
6. **Edge States:**
   - *Token expired:* Smooth 1-click re-auth tab flow without losing the clipped JD draft.
   - *Unsupported site DOM:* Falls back to "Paste or Highlight Selection to Clip".

### Flow C: Grounded Resume Tailoring & Anti-Hallucination Audit
1. From an Application Card (`Saved`), user clicks **Generate Tailored Resume**.
2. Background job retrieves top-ranked `vault_bullets` for the JD, synthesizes 1-page AST, and runs the **Deterministic Verifier**.
3. **Split-Screen Tailor Studio:**
   - **Left Pane:** Bullet-by-bullet editor with **Source Lineage Pill** (`From: Capstone Project · Bullet #2`) and hover diff against original Vault text.
   - **Warning State:** Any bullet flagged `warning_unverified_metric` or `warning_unverified_skill` highlights in amber with buttons: **[Revert to Vault Text]** or **[Confirm & Update Master Vault]**.
   - **Right Pane:** Live rendered ATS-safe PDF preview (Typst output) + ATS keyword coverage checklist.
4. User clicks **Download PDF** (stored in R2/S3 and linked to the Application Card).

### Flow D: Skill Gap -> Weekend Proof-of-Work -> Vault Loop
1. In **Learn (Skill Engine)**, aggregated skills across the user's top 5–10 saved JDs form the **Skill Gap Matrix**.
2. Missing high-frequency skills generate a prioritized **Weekly Sprint Roadmap**:
   - Concept micro-tasks (15–30 min)
   - Targeted problem drills
   - Personalized Weekend Proof-of-Work project (e.g., adding skill X + benchmark to an existing user domain)
3. User clicks **Complete & Verify** -> submits public GitHub URL -> worker inspects repo dependencies/README -> presents 2–3 drafted Vault bullets (`repo_verified`) -> user clicks **Commit to Master Vault**.
4. User's Readiness Score recalculates upward immediately.

### Flow E: Placement Command Center & Email Alias Sync
1. **Kanban Board** (`Saved`, `Applied`, `OA`, `Interview`, `Offer`, `Rejected`) with keyboard shortcuts, drag-and-drop, and deadline urgency pills (`OA due in 36h`).
2. **Application Drawer (per card):**
   - Parsed JD summary & missing skills
   - Tailored PDF attached to this exact application (audit trail!)
   - **Outreach & Referral Tab:** Linked contacts at this company + 5-day follow-up alert + Vault-grounded cold DM generator.
   - **Timeline Log:** Auto-updated status transitions from Inbound Tracking Alias (`track+<id>@inbound.placementos.app`).

---

## 3. Web & Extension Screen Inventory

| Surface | Route / View | Primary Purpose | Phase |
| --- | --- | --- | --- |
| **Web** | `/` & `/login` | Landing, value demo, Auth (Email/Google) | Phase 1 |
| **Web** | `/onboarding` | Resume upload, GitHub import, Brag Wizard, target roles | Phase 1 |
| **Web** | `/dashboard` | Daily Execution Hub (app targets, deadlines, readiness trend) | Phase 1 (basic) -> Phase 2 |
| **Web** | `/vault` | Master Career Vault editor, bullet manager, verification badges | Phase 1 |
| **Web** | `/pipeline` | Kanban Board + Application Detail Drawer + Outreach CRM tab | Phase 1 (Kanban) -> Phase 2 (CRM) |
| **Web** | `/applications/[id]/tailor` | Split-screen Grounded Resume Tailor Studio + PDF export | Phase 1 |
| **Web** | `/learn` | Skill Gap Matrix, Readiness breakdown, Sprint Roadmap & Proof modal | Phase 2 |
| **Web** | `/settings` | Inbound Tracking Alias setup, Extension pairing, Usage/Billing, Delete Account | Phase 1 -> Phase 3 |
| **Web** | `/cohort` | B2B Placement Coordinator / Bootcamp aggregate dashboard | Phase 3 |
| **Extension** | `Popup` | 1-click Clip JD, Match Score, Ghost Badge, quick actions | Phase 1 |
| **Extension** | `Side Panel` | Tier-1 Autofill trigger, Tier-2 Copy Blocks, Vault Q&A drafter | Phase 2 |
