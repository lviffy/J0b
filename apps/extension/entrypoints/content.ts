import { extractJobFromDocument } from '../lib/clipper';
import { fillTier1AtsForm } from '../lib/tier1-autofill';
import type { AutofillProfile } from '@placementos/shared/schemas';

type ExtensionMessage =
  | { type: 'EXTRACT_ACTIVE_JD' }
  | { type: 'RUN_TIER1_AUTOFILL'; profile: AutofillProfile }
  | { type: 'PLACEMENTOS_PAIR_TOKEN'; token: string; apiBaseUrl: string };

export default defineContentScript({
  matches: [
    'http://localhost:3000/*',
    'https://*.linkedin.com/*',
    'https://boards.greenhouse.io/*',
    'https://job-boards.greenhouse.io/*',
    'https://jobs.lever.co/*',
    'https://jobs.ashbyhq.com/*',
    'https://*.myworkdayjobs.com/*',
  ],
  main() {
    // Listen for explicit pairing message posted by /auth/extension-connect web page
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const data = event.data as ExtensionMessage | undefined;
      if (data?.type === 'PLACEMENTOS_PAIR_TOKEN' && data.token) {
        void chrome.runtime.sendMessage({
          type: 'SAVE_PAIRING_TOKEN',
          token: data.token,
          apiBaseUrl: data.apiBaseUrl,
        });
      }
    });

    // Only executes DOM extraction or autofill on explicit user click via runtime message
    chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      if (message.type === 'EXTRACT_ACTIVE_JD') {
        const extracted = extractJobFromDocument(document, window.location.href);
        sendResponse({ ok: true, payload: extracted });
        return true;
      }

      if (message.type === 'RUN_TIER1_AUTOFILL') {
        const result = fillTier1AtsForm(document, window.location.href, message.profile);
        sendResponse({ ok: true, result });
        return true;
      }

      return false;
    });
  },
});
