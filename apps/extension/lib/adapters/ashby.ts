import { ATS_PLATFORMS } from '@placementos/shared/ats';
import type { AutofillProfile } from '@placementos/shared/schemas';
import { fillFieldsWithSelectors, type QueryableDocument } from './types';

export function fillAshbyForm(doc: QueryableDocument, profile: AutofillProfile): string[] {
  return fillFieldsWithSelectors(doc, ATS_PLATFORMS.ashby.fields, profile);
}
