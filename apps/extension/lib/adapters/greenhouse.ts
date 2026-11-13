import { ATS_PLATFORMS } from '@placementos/shared/ats';
import type { AutofillProfile } from '@placementos/shared/schemas';
import { fillFieldsWithSelectors, type QueryableDocument } from './types';

export function fillGreenhouseForm(doc: QueryableDocument, profile: AutofillProfile): string[] {
  return fillFieldsWithSelectors(doc, ATS_PLATFORMS.greenhouse.fields, profile);
}
