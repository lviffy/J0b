export interface StoredConfig {
  apiBaseUrl: string;
  token: string | null;
}

const DEFAULT_API_BASE = 'http://localhost:3000';

async function getConfig(): Promise<StoredConfig> {
  const data = await chrome.storage.local.get(['apiBaseUrl', 'token']);
  return {
    apiBaseUrl:
      typeof data.apiBaseUrl === 'string' && data.apiBaseUrl
        ? data.apiBaseUrl
        : DEFAULT_API_BASE,
    token: typeof data.token === 'string' && data.token ? data.token : null,
  };
}

export default defineBackground(() => {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    void (async () => {
      try {
        if (message.type === 'GET_CONFIG') {
          sendResponse({ ok: true, config: await getConfig() });
          return;
        }

        if (message.type === 'SAVE_PAIRING_TOKEN') {
          await chrome.storage.local.set({
            token: message.token,
            apiBaseUrl: message.apiBaseUrl || DEFAULT_API_BASE,
          });
          sendResponse({ ok: true });
          return;
        }

        if (message.type === 'CLEAR_TOKEN') {
          await chrome.storage.local.remove('token');
          sendResponse({ ok: true });
          return;
        }

        if (message.type === 'API_REQUEST') {
          const cfg = await getConfig();
          if (!cfg.token) {
            sendResponse({ ok: false, error: 'NOT_PAIRED', status: 401 });
            return;
          }

          const res = await fetch(`${cfg.apiBaseUrl}${message.path}`, {
            method: message.method || 'GET',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cfg.token}`,
            },
            body: message.body ? JSON.stringify(message.body) : undefined,
          });

          const json = await res.json().catch(() => ({}));
          if (!res.ok) {
            sendResponse({
              ok: false,
              status: res.status,
              error: json.error || `HTTP ${res.status}`,
            });
            return;
          }
          sendResponse({ ok: true, data: json });
          return;
        }

        if (message.type === 'OPEN_SIDEPANEL') {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.id && chrome.sidePanel?.open) {
            await chrome.sidePanel.open({ tabId: tab.id });
          }
          sendResponse({ ok: true });
          return;
        }

        sendResponse({ ok: false, error: 'UNKNOWN_MESSAGE' });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Background error',
        });
      }
    })();

    return true;
  });
});
