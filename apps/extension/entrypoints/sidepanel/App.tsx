import { useEffect, useState } from 'react';
import type { AutofillProfile, DraftAnswerResponse } from '@placementos/shared/schemas';

export function SidePanelApp() {
  const [profile, setProfile] = useState<AutofillProfile | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [draftResult, setDraftResult] = useState<DraftAnswerResponse | null>(null);
  const [drafting, setDrafting] = useState(false);

  async function loadProfile() {
    const res = await chrome.runtime.sendMessage({
      type: 'API_REQUEST',
      method: 'GET',
      path: '/api/v1/extension/autofill-profile',
    });
    if (res?.ok) {
      setProfile(res.data as AutofillProfile);
    } else {
      setStatusMsg(res?.error || 'Pair your extension from the popup first.');
    }
  }

  useEffect(() => {
    void loadProfile();
  }, []);

  async function handleTier1Fill() {
    if (!profile) return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    const res = await chrome.tabs
      .sendMessage(tab.id, { type: 'RUN_TIER1_AUTOFILL', profile })
      .catch(() => null);
    if (!res?.ok) {
      setStatusMsg('Use 1-click Copy Blocks below for Workday & custom portals.');
      return;
    }
    const { filledFields, platform } = res.result as {
      filledFields: string[];
      platform: string;
    };
    setStatusMsg(
      filledFields.length > 0
        ? `Filled ${filledFields.length} fields on ${platform}. Review carefully and click Submit yourself.`
        : `No Tier-1 fields auto-detected on ${platform}; use Copy Blocks below.`,
    );
  }

  async function copyText(label: string, value: string | null | undefined) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setStatusMsg(`Copied ${label}`);
  }

  async function handleDraftAnswer() {
    if (questionText.trim().length < 5) return;
    setDrafting(true);
    setStatusMsg(null);
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'API_REQUEST',
        method: 'POST',
        path: '/api/v1/extension/draft-answer',
        body: { questionText: questionText.trim(), maxChars: 750 },
      });
      if (!res?.ok) throw new Error(res?.error || 'Drafting failed');
      setDraftResult(res.data as DraftAnswerResponse);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to draft answer');
    } finally {
      setDrafting(false);
    }
  }

  return (
    <div style={{ padding: 14, display: 'grid', gap: 12, color: '#0B102B' }}>
      <header style={{ borderBottom: '1px solid #DCE0EF', paddingBottom: 8 }}>
        <h1 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0B102B' }}>
          Human-in-the-Loop Copilot
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: '#3B4266' }}>
          Tier 1 autofills Greenhouse, Lever & Ashby. Tier 2 gives 1-click copy blocks for
          Workday & custom portals. You always click Submit.
        </p>
      </header>

      {statusMsg && (
        <div
          style={{
            background: '#EEF0FF',
            border: '1px solid #C5CAFF',
            color: '#0007CD',
            borderRadius: 6,
            padding: 8,
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          {statusMsg}
        </div>
      )}

      {profile && (
        <>
          <button
            onClick={handleTier1Fill}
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
            Autofill Supported Fields (Review Before Submit)
          </button>

          <section
            style={{
              background: '#FFFFFF',
              border: '1px solid #DCE0EF',
              borderRadius: 6,
              padding: 10,
              display: 'grid',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#0B102B' }}>
              1-Click Copy Blocks
            </div>
            {(
              [
                ['Full Name', profile.fullName],
                ['Email', profile.email],
                ['Phone', profile.phone],
                ['Location', profile.location],
                ['LinkedIn', profile.linkedinUrl],
                ['GitHub', profile.githubUrl],
                ['Portfolio', profile.portfolioUrl],
                ['Skills', profile.verifiedSkills.join(', ')],
              ] as const
            )
              .filter(([, val]) => Boolean(val))
              .map(([label, val]) => (
                <div
                  key={label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '4px 0',
                    borderBottom: '1px solid #ECEEF7',
                    fontSize: 12,
                  }}
                >
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <strong>{label}:</strong> {val}
                  </div>
                  <button
                    onClick={() => copyText(label, val)}
                    style={{
                      background: '#EEF0FF',
                      border: '1px solid #C5CAFF',
                      color: '#0007CD',
                      borderRadius: 4,
                      padding: '2px 8px',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Copy
                  </button>
                </div>
              ))}
          </section>

          <section
            style={{
              background: '#FFFFFF',
              border: '1px solid #DCE0EF',
              borderRadius: 6,
              padding: 10,
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: '#0B102B' }}>
              Vault-Grounded Custom Q&amp;A Drafter
            </div>
            <textarea
              rows={3}
              placeholder="Paste portal prompt (e.g., Describe a latency bottleneck you resolved)"
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: 8,
                border: '1px solid #BFC6E0',
                borderRadius: 6,
                fontSize: 12,
                color: '#0B102B',
              }}
            />
            <button
              onClick={handleDraftAnswer}
              disabled={drafting || questionText.trim().length < 5}
              style={{
                background: '#0007CD',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                padding: '8px 10px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {drafting ? 'Grounding in Vault...' : 'Draft Answer from Master Vault'}
            </button>

            {draftResult && (
              <div style={{ display: 'grid', gap: 6, borderTop: '1px solid #DCE0EF', paddingTop: 8 }}>
                <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, color: '#0B102B' }}>
                  {draftResult.draft}
                </p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: '#0D7A56', fontWeight: 600 }}>
                    Grounded in {draftResult.sourceBulletIds.length} Vault bullet(s)
                  </span>
                  <button
                    onClick={() => copyText('Drafted answer', draftResult.draft)}
                    style={{
                      background: '#EEF0FF',
                      border: '1px solid #C5CAFF',
                      color: '#0007CD',
                      borderRadius: 4,
                      padding: '3px 8px',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Copy Draft
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
