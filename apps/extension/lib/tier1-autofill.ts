import { ATS_PLATFORMS, detectAtsPlatform } from '@placementos/shared/ats';
import type { AutofillProfile } from '@placementos/shared/schemas';
import { fillAshbyForm } from './adapters/ashby';
import { fillGreenhouseForm } from './adapters/greenhouse';
import { fillLeverForm } from './adapters/lever';
import type { QueryableDocument } from './adapters/types';

type Tier1Adapter = (doc: QueryableDocument, profile: AutofillProfile) => string[];

const TIER1_ADAPTERS: Partial<Record<ReturnType<typeof detectAtsPlatform>, Tier1Adapter>> = {
  greenhouse: fillGreenhouseForm,
  lever: fillLeverForm,
  ashby: fillAshbyForm,
};

/**
 * Tier-1 Human-in-the-Loop DOM Autofill (Greenhouse, Lever, Ashby).
 * NEVER dispatches click events on any submit button.
 */
export function fillTier1AtsForm(
  doc: QueryableDocument,
  pageUrl: string,
  profile: AutofillProfile,
): { platform: string; tier: string; filledFields: string[] } {
  const platform = detectAtsPlatform(pageUrl);
  const spec = ATS_PLATFORMS[platform];
  const adapter = TIER1_ADAPTERS[platform];

  if (spec.tier !== 'tier1_direct_autofill' || !adapter) {
    return { platform, tier: spec.tier, filledFields: [] };
  }

  return {
    platform,
    tier: spec.tier,
    filledFields: adapter(doc, profile),
  };
}
