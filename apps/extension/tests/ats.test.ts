import { describe, expect, it, vi } from 'vitest';
import { detectAtsPlatform } from '@placementos/shared/ats';
import type { AutofillProfile } from '@placementos/shared/schemas';
import { fillTier1AtsForm } from '../lib/tier1-autofill';
import type { QueryableDocument, TextControlLike } from '../lib/adapters/types';

function createControl(tagName: 'INPUT' | 'TEXTAREA' = 'INPUT'): TextControlLike & {
  events: string[];
} {
  const events: string[] = [];
  return {
    tagName,
    value: '',
    style: { outline: '' },
    events,
    dispatchEvent(ev: Event) {
      events.push(ev.type);
      return true;
    },
  };
}

function createFixtureDoc(controls: Record<string, TextControlLike>) {
  const submitSpy = vi.fn();
  const doc: QueryableDocument & { submitButton: { click: () => void } } = {
    querySelector(selector: string) {
      return controls[selector] ?? null;
    },
    submitButton: {
      click: submitSpy,
    },
  };
  return { doc, submitSpy };
}

const SAMPLE_PROFILE: AutofillProfile = {
  firstName: 'Riya',
  lastName: 'Kulkarni',
  fullName: 'Riya Kulkarni',
  email: 'riya@placementos.app',
  phone: '+91-9876543210',
  location: 'Bengaluru, IN',
  githubUrl: 'https://github.com/riya-kulkarni',
  linkedinUrl: 'https://linkedin.com/in/riya-kulkarni',
  portfolioUrl: 'https://riya.dev',
  verifiedSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Redis'],
  graduationYear: 2026,
  education: [],
  latestExperience: null,
};

describe('@placementos/extension platform detection & modular DOM autofill', () => {
  it('classifies supported ATS URLs cleanly', () => {
    expect(detectAtsPlatform('https://boards.greenhouse.io/stripe/jobs/123')).toBe('greenhouse');
    expect(detectAtsPlatform('https://jobs.lever.co/razorpay/role')).toBe('lever');
    expect(detectAtsPlatform('https://jobs.ashbyhq.com/linear/swe')).toBe('ashby');
    expect(detectAtsPlatform('https://company.wd5.myworkdayjobs.com/en-US/Careers')).toBe('workday');
    expect(detectAtsPlatform('https://www.linkedin.com/jobs/view/12345')).toBe('linkedin');
  });

  it('populates Greenhouse form fields and never clicks Submit', () => {
    const first = createControl();
    const last = createControl();
    const email = createControl();
    const github = createControl();

    const { doc, submitSpy } = createFixtureDoc({
      '#first_name': first,
      '#last_name': last,
      '#email': email,
      'input[aria-label*="GitHub" i]': github,
    });

    const result = fillTier1AtsForm(
      doc,
      'https://boards.greenhouse.io/stripe/jobs/49102',
      SAMPLE_PROFILE,
    );

    expect(result.platform).toBe('greenhouse');
    expect(result.tier).toBe('tier1_direct_autofill');
    expect(result.filledFields).toEqual(
      expect.arrayContaining(['firstName', 'lastName', 'email', 'githubUrl']),
    );
    expect(first.value).toBe('Riya');
    expect(email.value).toBe('riya@placementos.app');
    expect(first.events).toEqual(['input', 'change']);
    expect(first.style.outline).toBe('2px solid #0007CD');
    expect(submitSpy).not.toHaveBeenCalled();
  });

  it('populates Lever & Ashby forms while skipping Tier-2 portals like Workday', () => {
    const leverName = createControl();
    const leverEmail = createControl();
    const leverDoc = createFixtureDoc({
      'input[name="name"]': leverName,
      'input[name="email"]': leverEmail,
    });

    const leverRes = fillTier1AtsForm(
      leverDoc.doc,
      'https://jobs.lever.co/razorpay/platform-2026',
      SAMPLE_PROFILE,
    );
    expect(leverRes.filledFields).toEqual(['fullName', 'email']);
    expect(leverName.value).toBe('Riya Kulkarni');
    expect(leverDoc.submitSpy).not.toHaveBeenCalled();

    const ashbyName = createControl();
    const ashbyEmail = createControl();
    const ashbyDoc = createFixtureDoc({
      'input[name="_systemfield_name"]': ashbyName,
      'input[name="_systemfield_email"]': ashbyEmail,
    });

    const ashbyRes = fillTier1AtsForm(
      ashbyDoc.doc,
      'https://jobs.ashbyhq.com/linear/fullstack-ng',
      SAMPLE_PROFILE,
    );
    expect(ashbyRes.filledFields).toEqual(['fullName', 'email']);
    expect(ashbyEmail.value).toBe('riya@placementos.app');
    expect(ashbyDoc.submitSpy).not.toHaveBeenCalled();

    const workdayRes = fillTier1AtsForm(
      ashbyDoc.doc,
      'https://stripe.wd5.myworkdayjobs.com/en-US/Jobs',
      SAMPLE_PROFILE,
    );
    expect(workdayRes.tier).toBe('tier2_side_panel_copilot');
    expect(workdayRes.filledFields).toEqual([]);
  });
});
