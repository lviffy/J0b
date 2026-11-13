import { useEffect, useState } from 'react';
import type { ClipJdResponse } from '@placementos/shared/schemas';

export function PopupApp() {
  const [paired, setPaired] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState('http://localhost:3000');
  const [manualToken, setManualToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clipResult, setClipResult] = useState<ClipJdResponse | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [manualCompany, setManualCompany] = useState('');
  const [manualRole, setManualRole] = useState('');
  const [manualJd, setManualJd] = useState('');

  useEffect(() => {
    void chrome.runtime.sendMessage({ type: 'GET_CONFIG' }, (res) => {
      if (res?.ok && res.config) {
        setPaired(Boolean(res.config.token));
        setApiBaseUrl(res.config.apiBaseUrl);
      }
    });
  }, []);

  async function handleConnect() {
    await chrome.tabs.create({ url: `${apiBaseUrl}/auth/extension-connect` });
  }

  async function handleSaveManualToken() {
    if (!manualToken.trim()) return;
    await chrome.runtime.sendMessage({
      type: 'SAVE_PAIRING_TOKEN',
      token: manualToken.trim(),
      apiBaseUrl,
    });
    setPaired(true);
    setManualToken('');
    setError(null);
  }

  async function handleClipActiveTab() {
    setLoading(true);
    setError(null);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url) {
        throw new Error('No active job tab detected.');
      }
      const extracted = await chrome.tabs
        .sendMessage(tab.id, { type: 'EXTRACT_ACTIVE_JD' })
        .catch(() => null);

      if (!extracted?.ok || !extracted.payload?.jdText) {
        setManualMode(true);
        throw new Error(
          'Page DOM did not match a standard job board. Paste or highlight the JD below.',
        );
      }

      const apiRes = await chrome.runtime.sendMessage({
        type: 'API_REQUEST',
        method: 'POST',
        path: '/api/v1/extension/clip-jd',
        body: {
          url: extracted.payload.url,
          company: extracted.payload.company,
          role: extracted.payload.role,
          jdText: extracted.payload.jdText,
        },
      });

      if (!apiRes?.ok) {
        if (apiRes?.status === 401) setPaired(false);
        throw new Error(apiRes?.error || 'Clip failed');
      }
      setClipResult(apiRes.data as ClipJdResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clip JD');
    } finally {
      setLoading(false);
    }
  }

  async function handleManualClip() {
    setLoading(true);
    setError(null);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const apiRes = await chrome.runtime.sendMessage({
        type: 'API_REQUEST',
        method: 'POST',
        path: '/api/v1/extension/clip-jd',
        body: {
          url: tab?.url || '',
          company: manualCompany.trim() || 'Target Company',
          role: manualRole.trim() || 'Target Role',
          jdText: manualJd.trim(),
        },
      });
      if (!apiRes?.ok) throw new Error(apiRes?.error || 'Manual clip failed');
      setClipResult(apiRes.data as ClipJdResponse);
      setManualMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Manual clip failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ width: 356, padding: 14, boxSizing: 'border-box', color: '#0B102B' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #DCE0EF',
          paddingBottom: 10,
          marginBottom: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: '#0007CD',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            T
          </div>
          <strong style={{ fontSize: 14, color: '#0B102B' }}>PlacementOS</strong>
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: '2px 8px',
            borderRadius: 5,
            border: paired ? '1px solid #A7F3D0' : '1px solid #FDE68A',
            background: paired ? '#ECFDF5' : '#FEF3C7',
            color: paired ? '#0D7A56' : '#B45309',
          }}
        >
          {paired ? 'Paired' : 'Not paired'}
        </span>
      </header>

      {!paired ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 12, color: '#3B4266', lineHeight: 1.45 }}>
            Pair your extension with PlacementOS to clip JDs on click, compute Vault match
            scores, and trigger human-in-the-loop autofill.
          </p>
          <button
            onClick={handleConnect}
            style={{
              background: '#0007CD',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              padding: '9px 12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Connect Extension Account
          </button>
          <div style={{ borderTop: '1px solid #DCE0EF', paddingTop: 8, marginTop: 4 }}>
            <input
              type="password"
              placeholder="Or paste pairing token..."
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '7px 9px',
                border: '1px solid #BFC6E0',
                borderRadius: 6,
                fontSize: 12,
                marginBottom: 6,
                background: '#FFFFFF',
                color: '#0B102B',
              }}
            />
            <button
              onClick={handleSaveManualToken}
              style={{
                width: '100%',
                background: '#FFFFFF',
                color: '#0B102B',
                border: '1px solid #BFC6E0',
                borderRadius: 6,
                padding: '6px 10px',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Save Token
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={handleClipActiveTab}
              disabled={loading}
              style={{
                flex: 1,
                background: '#0007CD',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                padding: '9px 12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {loading ? 'Analyzing JD...' : 'Clip Active JD'}
            </button>
            <button
              onClick={() => chrome.runtime.sendMessage({ type: 'OPEN_SIDEPANEL' })}
              style={{
                background: '#FFFFFF',
                color: '#0B102B',
                border: '1px solid #BFC6E0',
                borderRadius: 6,
                padding: '9px 10px',
                fontWeight: 500,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Side Panel
            </button>
          </div>

          <button
            onClick={() => setManualMode((v) => !v)}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#0007CD',
              fontSize: 11.5,
              fontWeight: 500,
              textAlign: 'left',
              padding: 0,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {manualMode ? 'Hide manual JD paste' : 'Paste JD manually instead'}
          </button>

          {manualMode && (
            <div
              style={{
                display: 'grid',
                gap: 6,
                background: '#FFFFFF',
                padding: 8,
                borderRadius: 6,
                border: '1px solid #DCE0EF',
              }}
            >
              <input
                placeholder="Company"
                value={manualCompany}
                onChange={(e) => setManualCompany(e.target.value)}
                style={{
                  padding: 6,
                  border: '1px solid #BFC6E0',
                  borderRadius: 4,
                  fontSize: 12,
                  color: '#0B102B',
                }}
              />
              <input
                placeholder="Role title"
                value={manualRole}
                onChange={(e) => setManualRole(e.target.value)}
                style={{
                  padding: 6,
                  border: '1px solid #BFC6E0',
                  borderRadius: 4,
                  fontSize: 12,
                  color: '#0B102B',
                }}
              />
              <textarea
                rows={4}
                placeholder="Paste job description (min 30 chars)"
                value={manualJd}
                onChange={(e) => setManualJd(e.target.value)}
                style={{
                  padding: 6,
                  border: '1px solid #BFC6E0',
                  borderRadius: 4,
                  fontSize: 12,
                  color: '#0B102B',
                }}
              />
              <button
                onClick={handleManualClip}
                disabled={loading || manualJd.trim().length < 30}
                style={{
                  background: '#0007CD',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 4,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Clip Pasted JD
              </button>
            </div>
          )}

          {error && (
            <div
              style={{
                background: '#FFF1F4',
                border: '1px solid #FECDD6',
                color: '#C81E3A',
                padding: 8,
                borderRadius: 6,
                fontSize: 12,
              }}
            >
              {error}
            </div>
          )}

          {clipResult && (
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid #DCE0EF',
                borderRadius: 6,
                padding: 10,
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#646C92' }}>
                    Vault Match
                  </div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: '#0007CD',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {clipResult.matchScore}%
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: 4,
                      background:
                        clipResult.hiringVelocity.status === 'stale' ? '#FEF3C7' : '#ECFDF5',
                      color:
                        clipResult.hiringVelocity.status === 'stale' ? '#B45309' : '#0D7A56',
                    }}
                  >
                    {clipResult.hiringVelocity.status === 'stale'
                      ? `Stale ${clipResult.hiringVelocity.daysSeen}d`
                      : clipResult.cacheHit
                        ? 'Active · Cache Hit'
                        : 'Active · Indexed'}
                  </span>
                  {clipResult.hiringVelocity.reportedCallbackRate !== null && (
                    <div style={{ fontSize: 11, color: '#646C92', marginTop: 2 }}>
                      {clipResult.hiringVelocity.reportedCallbackRate}% OA/Interview rate
                    </div>
                  )}
                </div>
              </div>

              {clipResult.matchedSkills.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#0D7A56', marginBottom: 4 }}>
                    Matched ({clipResult.matchedSkills.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {clipResult.matchedSkills.map((s) => (
                      <span
                        key={s}
                        style={{
                          fontSize: 11,
                          padding: '2px 6px',
                          background: '#ECFDF5',
                          color: '#0D7A56',
                          borderRadius: 4,
                        }}
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {clipResult.missingSkills.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#B45309', marginBottom: 4 }}>
                    Missing Gaps ({clipResult.missingSkills.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {clipResult.missingSkills.map((s) => (
                      <span
                        key={s}
                        style={{
                          fontSize: 11,
                          padding: '2px 6px',
                          background: '#FEF3C7',
                          color: '#B45309',
                          borderRadius: 4,
                        }}
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  onClick={() =>
                    chrome.tabs.create({
                      url: `${apiBaseUrl}/applications/${clipResult.applicationId}/tailor`,
                    })
                  }
                  style={{
                    flex: 1,
                    background: '#0007CD',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    padding: '7px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Tailor Resume →
                </button>
                <button
                  onClick={() => chrome.tabs.create({ url: `${apiBaseUrl}/learn` })}
                  style={{
                    background: '#EEF0FF',
                    color: '#0007CD',
                    border: '1px solid #C5CAFF',
                    borderRadius: 6,
                    padding: '7px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Learn Gaps
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
