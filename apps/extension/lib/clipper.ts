import { detectAtsPlatform } from '@placementos/shared/ats';

export interface ExtractedJobPayload {
  url: string;
  company: string;
  role: string;
  jdText: string;
  platform: string;
}

function cleanText(el: Element | null | undefined): string {
  return (el?.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractJobFromDocument(doc: Document, pageUrl: string): ExtractedJobPayload {
  const platform = detectAtsPlatform(pageUrl);
  const selected = doc.defaultView?.getSelection()?.toString().trim() ?? '';

  let role = '';
  let company = '';
  let jdText = '';

  if (platform === 'greenhouse') {
    role = cleanText(doc.querySelector('h1.app-title, h1'));
    company =
      cleanText(doc.querySelector('.company-name'))
        .replace(/^at\s+/i, '') ||
      new URL(pageUrl).pathname.split('/').filter(Boolean)[0] ||
      'Greenhouse Company';
    jdText = cleanText(doc.querySelector('#content, .job__description, main'));
  } else if (platform === 'lever') {
    role = cleanText(doc.querySelector('.posting-headline h2, h1'));
    company = new URL(pageUrl).pathname.split('/').filter(Boolean)[0] || 'Lever Company';
    jdText = cleanText(doc.querySelector('.content, .section-wrapper, main'));
  } else if (platform === 'ashby') {
    role = cleanText(doc.querySelector('h1'));
    company = new URL(pageUrl).pathname.split('/').filter(Boolean)[0] || 'Ashby Company';
    jdText = cleanText(doc.querySelector('[data-testid="job-description"], main'));
  } else if (platform === 'workday') {
    role = cleanText(doc.querySelector('[data-automation-id="jobPostingHeader"], h1, h2'));
    company = new URL(pageUrl).hostname.split('.')[0] || 'Workday Employer';
    jdText = cleanText(doc.querySelector('[data-automation-id="jobPostingDescription"], main'));
  } else if (platform === 'linkedin') {
    role = cleanText(
      doc.querySelector('.job-details-jobs-unified-top-card__job-title, h1'),
    );
    company = cleanText(
      doc.querySelector('.job-details-jobs-unified-top-card__company-name a, .topcard__org-name-link'),
    );
    jdText = cleanText(
      doc.querySelector('.jobs-description__content, .description__text, main'),
    );
  }

  if (!role) {
    role = cleanText(doc.querySelector('h1')) || doc.title.split('|')[0]?.trim() || 'Target Role';
  }
  if (!company) {
    company = doc.title.split('|')[1]?.trim() || new URL(pageUrl).hostname;
  }
  if (selected.length >= 40) {
    jdText = selected;
  } else if (!jdText || jdText.length < 40) {
    jdText = cleanText(doc.querySelector('main, article')) || cleanText(doc.body);
  }

  return {
    url: pageUrl,
    company: company.slice(0, 120),
    role: role.slice(0, 140),
    jdText: jdText.slice(0, 25000),
    platform,
  };
}
