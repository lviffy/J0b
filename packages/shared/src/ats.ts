export type AtsPlatform =
  | 'linkedin'
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'workday'
  | 'generic';

export type AtsSupportTier = 'tier1_direct_autofill' | 'tier2_side_panel_copilot' | 'clip_only';

export interface AtsFieldSelectors {
  platform: AtsPlatform;
  tier: AtsSupportTier;
  label: string;
  fields: {
    firstName?: string[];
    lastName?: string[];
    fullName?: string[];
    email?: string[];
    phone?: string[];
    location?: string[];
    linkedinUrl?: string[];
    githubUrl?: string[];
    portfolioUrl?: string[];
  };
}

export const ATS_PLATFORMS: Record<AtsPlatform, AtsFieldSelectors> = {
  greenhouse: {
    platform: 'greenhouse',
    tier: 'tier1_direct_autofill',
    label: 'Greenhouse',
    fields: {
      firstName: ['#first_name', 'input[name="job_application[first_name]"]'],
      lastName: ['#last_name', 'input[name="job_application[last_name]"]'],
      email: ['#email', 'input[name="job_application[email]"]'],
      phone: ['#phone', 'input[name="job_application[phone]"]'],
      location: ['input[name*="location"]', '#job_application_location'],
      linkedinUrl: ['input[aria-label*="LinkedIn" i]', 'input[name*="linkedin" i]'],
      githubUrl: ['input[aria-label*="GitHub" i]', 'input[name*="github" i]'],
      portfolioUrl: ['input[aria-label*="Website" i]', 'input[aria-label*="Portfolio" i]'],
    },
  },
  lever: {
    platform: 'lever',
    tier: 'tier1_direct_autofill',
    label: 'Lever',
    fields: {
      fullName: ['input[name="name"]'],
      email: ['input[name="email"]'],
      phone: ['input[name="phone"]'],
      location: ['input[name="location"]'],
      linkedinUrl: ['input[name="urls[LinkedIn]"]'],
      githubUrl: ['input[name="urls[GitHub]"]'],
      portfolioUrl: ['input[name="urls[Portfolio]"]', 'input[name="urls[Other]"]'],
    },
  },
  ashby: {
    platform: 'ashby',
    tier: 'tier1_direct_autofill',
    label: 'Ashby',
    fields: {
      fullName: ['input[name="_systemfield_name"]', 'input[autocomplete="name"]'],
      email: ['input[name="_systemfield_email"]', 'input[type="email"]'],
      phone: ['input[name="_systemfield_phone"]', 'input[type="tel"]'],
      linkedinUrl: ['input[placeholder*="linkedin" i]', 'input[name*="linkedin" i]'],
      githubUrl: ['input[placeholder*="github" i]', 'input[name*="github" i]'],
      portfolioUrl: ['input[placeholder*="portfolio" i]', 'input[placeholder*="website" i]'],
    },
  },
  workday: {
    platform: 'workday',
    tier: 'tier2_side_panel_copilot',
    label: 'Workday',
    fields: {},
  },
  linkedin: {
    platform: 'linkedin',
    tier: 'clip_only',
    label: 'LinkedIn Jobs',
    fields: {},
  },
  generic: {
    platform: 'generic',
    tier: 'tier2_side_panel_copilot',
    label: 'Custom ATS Portal',
    fields: {},
  },
};

export function detectAtsPlatform(urlString: string): AtsPlatform {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    if (host.includes('linkedin.com')) return 'linkedin';
    if (host.includes('greenhouse.io')) return 'greenhouse';
    if (host.includes('lever.co')) return 'lever';
    if (host.includes('ashbyhq.com')) return 'ashby';
    if (host.includes('myworkdayjobs.com') || host.includes('workday.com')) {
      return 'workday';
    }
    return 'generic';
  } catch {
    return 'generic';
  }
}
