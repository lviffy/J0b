---
name: PlacementOS
description: Closed-loop Career Operating System built on a cool slate engineering ledger with Royal Cobalt (#0007CD) accents, shadcn/ui Radix primitives, and OpenUI structured briefs.
colors:
  royal-cobalt: "#0007CD"
  cobalt-deep: "#00059E"
  cobalt-ink: "#000478"
  cobalt-electric: "#2E3BFF"
  cobalt-ice: "#EEF0FF"
  cobalt-hairline: "#C5CAFF"
  slate-ivory-ground: "#F5F6FB"
  specimen-white: "#FFFFFF"
  cobalt-rail: "#ECEEF7"
  hairline-slate: "#DCE0EF"
  border-strong: "#BFC6E0"
  ink-primary: "#0B102B"
  ink-secondary: "#3B4266"
  ink-muted: "#4F5880"
  verified-emerald: "#0D7A56"
  warning-amber: "#B45309"
  destructive-crimson: "#C81E3A"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 4vw, 3rem)"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.royal-cobalt}"
    textColor: "{colors.specimen-white}"
    rounded: "{rounded.md}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-deep}"
  button-secondary:
    backgroundColor: "{colors.specimen-white}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  card-specimen:
    backgroundColor: "{colors.specimen-white}"
    rounded: "{rounded.lg}"
    padding: "20px"
  input-field:
    backgroundColor: "{colors.specimen-white}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: PlacementOS

## Overview

**Creative North Star: "The Royal Cobalt Engineering Ledger"**

PlacementOS pairs a cool slate-tinted architectural canvas (`#F5F6FB`) with crisp white inspection sheets (`#FFFFFF`) framed by 1px cobalt-slate hairlines (`#DCE0EF`) and anchored by **Royal Cobalt (`#0007CD`)** and its tonal family (`#00059E`, `#2E3BFF`, `#EEF0FF`, `#C5CAFF`). Components combine accessible **shadcn/ui** primitives (powered by Radix UI `Slot`, `Dialog`, `Tabs`, `Progress`, `Tooltip`) with structured **OpenUI** (`@openuidev/react-lang`) brief renderers (`PlacementBriefRenderer`) for live Readiness, Skill Engine sprints, and Tailoring Audit summaries.

**Key Characteristics:**
- Cool slate-ivory ground (`#F5F6FB`), pure specimen white cards (`#FFFFFF`), and frosted indigo-slate rail (`#ECEEF7`)
- Royal Cobalt (`#0007CD`) reserved for primary CTAs, active navigation indicators, progress bars, selection, and `assets/icon.svg` brand marks
- Strict semantic separation: Emerald (`#0D7A56`) for `Verified` lineage, Amber (`#B45309`) for `Unverified Metric/Skill` locks & stale jobs, Crimson (`#C81E3A`) strictly for destructive right-to-erasure actions
- Tabular numerals (`tabular-nums`) across all readiness scores, match percentages, deadlines, and currency tiers
- Monospace (`JetBrains Mono`) reserved for `sourceBulletId` lineage citations, skill tokens, and `track+<token>` email aliases

## Colors

### Primary Cobalt Family
- **Royal Cobalt** (`#0007CD`): Primary CTA buttons (`Button`), active navigation rail accent, `Progress` fills, caret/focus rings, and brand mark (`assets/icon.svg` / `BrandMark`).
- **Cobalt Deep** (`#00059E`): Hover fill for primary buttons and active link emphasis.
- **Cobalt Ink** (`#000478`): Pressed state for primary controls.
- **Electric Cobalt** (`#2E3BFF`): Interactive hairline highlights (`BrandMark` inner frame, hover stroke accents).
- **Ice Cobalt** (`#EEF0FF`) & **Cobalt Hairline** (`#C5CAFF`): Soft status wash and border for cobalt `Badge` pills, OpenUI `InsightCallout`, and active sidebar navigation items.

### Neutral Cool Slate Family
- **Slate Ivory Ground** (`#F5F6FB`): Root page canvas across landing, workspace routes, and Chrome Extension popup/side-panel.
- **Specimen White** (`#FFFFFF`): Elevated cards, Kanban cards, Radix `Sheet` drawers, and Typst paper resume previews.
- **Cobalt Rail** (`#ECEEF7`): Persistent `240px` left navigation rail, Kanban column tracks, and `TableHeader` strips.
- **Hairline Slate** (`#DCE0EF`) & **Border Strong** (`#BFC6E0`): Default `1px` structural borders and crisp control boundaries.
- **Deep Navy Ink** (`#0B102B`): Primary headings, body labels, and high-contrast monochrome Typst sheet ink (`WCAG AAA`).
- **Ink Secondary** (`#3B4266`) & **Ink Muted** (`#4F5880`): Descriptions, metadata, timestamps, and citation keys.

### Semantic Status
- **Verified Emerald** (`#0D7A56`): Deterministic audit pass badges, `repo_verified`/`benchmark_verified` pills, and matched JD skills.
- **Warning Amber** (`#B45309`): Unverified metric/skill lock banners, stale/ghost job flags, and overdue referral follow-ups.
- **Destructive Crimson** (`#C81E3A`): Reserved solely for account erasure and token revocation controls.

## Component Architecture (`shadcn/ui` + `OpenUI`)

### `shadcn/ui` Primitives (`apps/web/src/components/ui/`)
- `Button` (`cva` variants + Radix `Slot` `asChild`), `Badge` (`default`, `cobalt`, `verified`, `warning`, `secondary`, `outline`, `destructive`), `Card*`, `Input`, `Textarea`, `Table*`, `Tabs*`, `Sheet*` (Radix `Dialog` drawer), `Progress`, `Separator`, and `Tooltip*` (`sourceBulletId` UUID hover inspection in Tailor Studio).

### OpenUI Generative Components (`apps/web/src/components/openui/PlacementBriefRenderer.tsx`)
- Powered by `@openuidev/react-lang` (`createLibrary`, `defineComponent`, `Renderer`) backed by Cobalt `Card`, `Progress`, and `Badge` primitives.
- Exposes typed declarative components (`BriefCard`, `MetricBar`, `InsightCallout`) rendering grounded placement briefs inside Dashboard Command Center, JD-Driven Skill Engine, and Tailor Studio.

## Typography

**Display Font:** `Bricolage Grotesque` (with `ui-sans-serif, system-ui, sans-serif`)
**Body Font:** `Public Sans` (with `ui-sans-serif, system-ui, sans-serif`)
**Mono Font:** `JetBrains Mono` (with `ui-monospace, SFMono-Regular, monospace`)

## Do's and Don'ts

### Do:
- **Do** keep `1px solid #DCE0EF` hairlines as the structural boundary between panels and table rows.
- **Do** pair Emerald/Amber/Crimson badges with explicit status copy or Lucide icons (`check-circle-2`, `alert-triangle`, `shield-check`).
- **Do** render scores, percentages, and quota counts with `tabular-nums`.

### Don't:
- **Don't** place uppercase micro-eyebrow/kicker labels above section headings.
- **Don't** introduce drop-shadow clouds, gradient text, glassmorphic blur cards, or colored left-border bars.
- **Don't** substitute emoji glyphs for `lucide-react` icons.
