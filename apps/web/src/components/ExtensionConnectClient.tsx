'use client';

import { useState } from 'react';
import { Check, Copy, KeyRound, Plug } from 'lucide-react';
import { createExtensionPairingToken } from '@/actions/settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function ExtensionConnectClient() {
  const [deviceLabel, setDeviceLabel] = useState('Chrome Desktop');
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pairedSent, setPairedSent] = useState(false);

  async function handleMintToken() {
    setLoading(true);
    try {
      const res = await createExtensionPairingToken(deviceLabel);
      setToken(res.rawToken);
      window.postMessage(
        {
          type: 'PLACEMENTOS_PAIR_TOKEN',
          token: res.rawToken,
          apiBaseUrl: window.location.origin,
        },
        window.location.origin,
      );
      setPairedSent(true);
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="max-w-[680px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">
          Pair Chrome Extension
        </h1>
        <p className="text-[14.5px] text-[var(--ink-secondary)] mt-1">
          Generate a revocable 30-day scoped token for the PlacementOS MV3 Extension. No credentials are bundled in extension code, and tokens can be revoked anytime in Settings.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4">
          <div>
            <label className="block text-[13px] font-semibold text-[var(--ink-secondary)] mb-1">
              Device Label
            </label>
            <Input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
            />
          </div>

          <Button type="button" onClick={handleMintToken} disabled={loading}>
            <Plug className="w-4 h-4" />
            <span>{loading ? 'Minting Token...' : 'Mint & Pair Extension Token'}</span>
          </Button>

          {token && (
            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
              {pairedSent && (
                <div className="p-3 rounded-md bg-[var(--verified-soft)] border border-[var(--verified-border)] text-[13px] text-[var(--verified)]">
                  Pairing token broadcast to the installed PlacementOS extension on this origin. If you are loading an unpacked build, paste the token below.
                </div>
              )}
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-hairline)] font-mono-code text-[12.5px] overflow-x-auto">
                  <KeyRound className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
                  <span>{token}</span>
                </div>
                <Button type="button" variant="outline" onClick={handleCopy}>
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[var(--verified)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
