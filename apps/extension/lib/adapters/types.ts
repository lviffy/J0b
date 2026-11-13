import type { AtsFieldSelectors } from '@placementos/shared/ats';
import type { AutofillProfile } from '@placementos/shared/schemas';

export interface TextControlLike {
  tagName: string;
  value: string;
  style: { outline: string };
  dispatchEvent: (event: Event) => boolean;
}

export interface QueryableDocument {
  querySelector: (selector: string) => unknown;
}

function isTextControl(el: unknown): el is TextControlLike {
  if (!el || typeof el !== 'object') return false;
  const candidate = el as Partial<TextControlLike>;
  const tag = typeof candidate.tagName === 'string' ? candidate.tagName.toUpperCase() : '';
  return (
    (tag === 'INPUT' || tag === 'TEXTAREA') &&
    typeof candidate.dispatchEvent === 'function' &&
    Boolean(candidate.style)
  );
}

export function setControlValue(el: TextControlLike, value: string): boolean {
  if (!value) return false;
  const tag = el.tagName.toUpperCase();
  if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) {
    const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    if (desc?.set) desc.set.call(el, value);
    else el.value = value;
  } else if (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (desc?.set) desc.set.call(el, value);
    else el.value = value;
  } else if (tag === 'INPUT' || tag === 'TEXTAREA') {
    el.value = value;
  } else {
    return false;
  }

  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.style.outline = '2px solid #0007CD';
  return true;
}

/**
 * Shared field filler helper parameterized per platform selector map.
 * Never touches submit buttons or dispatches clicks.
 */
export function fillFieldsWithSelectors(
  doc: QueryableDocument,
  fields: AtsFieldSelectors['fields'],
  profile: AutofillProfile,
): string[] {
  const values: Record<keyof AtsFieldSelectors['fields'], string | null | undefined> = {
    firstName: profile.firstName,
    lastName: profile.lastName,
    fullName: profile.fullName,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    portfolioUrl: profile.portfolioUrl,
  };

  const filledFields: string[] = [];

  for (const [fieldKey, selectors] of Object.entries(fields)) {
    const val = values[fieldKey as keyof AtsFieldSelectors['fields']];
    if (!val || !selectors) continue;

    for (const sel of selectors) {
      const target = doc.querySelector(sel);
      if (isTextControl(target) && setControlValue(target, val)) {
        filledFields.push(fieldKey);
        break;
      }
    }
  }

  return filledFields;
}
