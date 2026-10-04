# Business 03: Go-To-Market (GTM) & Built-In Growth Loops

## 1. Launch Strategy: Hyper-Focused Campus Wedge

Do **not** launch broadly to "everyone looking for a job." Broad launches burn CAC and fail to build dense data loops.

**Beachhead Segment:** 500–2,000 CS/Engineering students across 10–20 active campuses (plus online developer communities) entering internship/placement season.

Why this beachhead works:
- **Dense JD Overlap:** 100 students apply to the exact same 25 companies -> `canonical_jds` cache and **Hiring Velocity / Ghost-Job Index** become accurate immediately.
- **Urgency Trigger:** Upcoming OA season creates an immediate need for fast resume tailoring + deadline tracking.
- **Zero-CAC Channels:** Campus Discord servers, college WhatsApp/Telegram placement groups, GitHub student communities, and coding club workshops.

---

## 2. Four Product-Led Growth (PLG) Loops

### Loop 1: Shareable "Proof-of-Work & Readiness" Artifact
- **Trigger:** User closes a critical skill gap via a Weekend Proof-of-Work project and earns a `repo_verified` badge.
- **Action:** 1-click export of a clean visual card for LinkedIn/X (*"Bridged 4/5 backend requirements for Fintech SWE roles — built & load-tested Redis rate limiting (2,400 RPS)"*) with subtle *"Verified in PlacementOS"* attribution.
- **Effect:** Peers click through to check their own Readiness Score against target roles.

### Loop 2: Crowd-Verified "Drive & Ghost-Job" Intelligence
- **Trigger:** User clips a JD via the Chrome Extension.
- **Action:** Extension shows community hiring velocity (*"Last OA invite reported 3 days ago · 48% callback rate"* vs *"Open 75 days · 0 reported interviews"*).
- **Effect:** Accuracy grows with every user clipping JDs and moving cards to `OA`/`Interview`, driving extension installs across friend groups.

### Loop 3: Referral & Warm-Intro Sharing
- **Trigger:** User finds a contact via the Referral CRM and exports a tailored portfolio/resume summary link (optional public Proof-of-Work snapshot).
- **Effect:** Referrers and seniors see structured, verified Proof-of-Work instead of messy 2-page PDFs -> higher referral conversion + organic curiosity among junior cohorts.

### Loop 4: Campus Ambassador / Placement Rep Playbook
- Recruit 1–2 technical leads per college coding club -> give them free **90-Day Placement Passes** + a shared **"Top 50 Target Roles Readiness Pack"** for their campus batch.
- Runs live 30-minute "Fix Your Resume & Close Your Top 3 Skill Gaps" workshops using PlacementOS onboarding.

---

## 3. 90-Day GTM Execution Milestones

| Window | Objective | Concrete Actions | Target Metric |
| --- | --- | --- | --- |
| **Days 1–30 (Private Alpha)** | Validate core closed loop | Onboard 30–50 hand-picked final-year students; sit beside 10 during live applications; fix parsing & extension edge cases | `> 60%` Activation; `< 1%` Hallucination flags |
| **Days 31–60 (Campus Beta)** | Build extension & cache density | Launch Chrome Web Store listing; run 3 campus workshops; ship Inbound Email Alias + Skill Gap Roadmap | `500` active users; `> 40%` Weekly Active Learners |
| **Days 61–90 (Paid Launch)** | Prove willingness to pay | Launch 90-Day Placement Pass + Pro Monthly (Stripe + Razorpay); publish public Ghost-Job & OA Timing report from anonymized data | `5%+` Free-to-Paid conversion; `2x` callback lift self-reported |

---

## 4. Key Funnel Metrics to Instrument From Day 1

- **Time to First Vault Item:** Target `< 3 minutes` from signup.
- **24h Activation Rate:** `%` of signups who populate `>= 3` Vault bullets AND clip/paste `>= 1` JD within 24h.
- **Tailor Verification Clean Rate:** `%` of tailored resumes passing deterministic verification with zero ungrounded metrics.
- **Extension Weekly Retention:** `%` of extension installers clipping `>= 2` JDs per week.
- **Free -> Pass Conversion Rate:** Target `4–8%` among activated users during peak placement months.
