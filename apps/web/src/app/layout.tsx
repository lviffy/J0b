import type { Metadata } from 'next';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/public-sans/400.css';
import '@fontsource/public-sans/500.css';
import '@fontsource/public-sans/600.css';
import '@fontsource/public-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'PlacementOS — Closed-Loop Career Operating System',
  description:
    'Turn live job descriptions into verified GitHub proof-of-work, hallucination-free tailored Typst PDFs, and an automated application command center.',
};

const DIRECTION_CONTRACT_COMMENT = `<!--
THESIS: PlacementOS rejects disconnected SaaS resume wrappers and neon dark-mode fluff; it models a verifiable engineering dossier where every clipped JD connects deterministically to Master Vault lineage, GitHub proof, and Typst PDF output.
OWN-WORLD: Cool slate-tinted ivory canvas (#F5F6FB), crisp white specimen sheets (#FFFFFF) divided by 1px cobalt-slate hairlines (#DCE0EF), deep navy-ink typography (#0B102B), Royal Cobalt Blue accent (#0007CD matching assets/icon.svg) with its tonal family (#2E3BFF electric cobalt, #EEF0FF ice cobalt wash), semantic emerald (#0D7A56) for verified lineage, and amber (#B45309) for unverified claim gates. Built on shadcn/ui Radix primitives and OpenUI generative brief components with Bricolage Grotesque, Public Sans, and JetBrains Mono.
STORY: Candidates see live JD-to-Vault lineage immediately, inspect deterministic metric checks before export, and manage onboarding, skill sprints, Kanban, outreach, and email sync inside one steady ledger.
FIRST VIEWPORT: Top bar with brand mark and direct actions; asymmetric split pairing the closed-loop claim on the left with an interactive JD-to-Verified-Bullet mechanism inspector on the right.
FORM: Candidate #3 Persuade Placement Dossier (seed key 5273cf7f) and Candidate #4 Operate Precision Command Ledger (seed key ae238a98).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
-->`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] antialiased">
        <div
          hidden
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: DIRECTION_CONTRACT_COMMENT }}
        />
        {children}
      </body>
    </html>
  );
}
