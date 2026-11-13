import { ATS_PLATFORMS } from '@placementos/shared/ats';
import type { AutofillProfile } from '@placementos/shared/schemas';
import { fillFieldsWithSelectors, type QueryableDocument } from './types';

export function fillLeverForm(doc: QueryableDocument, profile: AutofillProfile): string[] {
  return fillFieldsWithSelectors(doc, ATS_PLATFORMS.lever.fields, profile);
}
