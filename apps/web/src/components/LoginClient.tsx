'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function LoginClient({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const initialMode = params.get('mode') === 'signup' ? 'signup' : 'signin';

  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const endpoint =
        mode === 'signup' ? '/api/auth/sign-up/email' : '/api/auth/sign-in/email';
      const body =
        mode === 'signup'
          ? { name: fullName.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };

      if (!res.ok) {
        throw new Error(json.message || json.error || 'Authentication failed');
      }

      router.push(mode === 'signup' ? '/onboarding' : '/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoWorkspace() {
    setDemoLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/demo-login', { method: 'POST' });
      if (!res.ok) {
        throw new Error('Could not initialize seeded demo session.');
      }
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    const res = await fetch('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'google', callbackURL: '/dashboard' }),
    });
    const json = (await res.json().catch(() => ({}))) as { url?: string };
    if (json.url) {
      window.location.href = json.url;
    } else {
      setError('Google OAuth could not be started.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-[440px] space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 no-underline">
            <BrandMark size={30} />
            <span className="font-display font-bold text-[18px] text-[var(--ink-primary)]">
              PlacementOS
            </span>
          </Link>
          <Link
            href="/"
            className="text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--accent)]"
          >
            Back to overview
          </Link>
        </div>

        <Card>
          <CardContent className="p-6 space-y-5">
            <Tabs value={mode} onValueChange={(v) => setMode(v as 'signin' | 'signup')}>
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="signin">Sign in</TabsTrigger>
                <TabsTrigger value="signup">Create account</TabsTrigger>
              </TabsList>
            </Tabs>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-[13px] font-semibold text-[var(--ink-secondary)] mb-1">
                    Full name
                  </label>
                  <Input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Riya Kulkarni"
                  />
                </div>
              )}

              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-secondary)] mb-1">
                  Email address
                </label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                />
              </div>

              <div>
                <label className="block text-[13px] font-semibold text-[var(--ink-secondary)] mb-1">
                  Password (min 8 chars)
                </label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <div className="p-3 rounded-md bg-[var(--destructive-soft)] border border-[var(--destructive-border)] text-[13px] text-[var(--destructive)]">
                  {error}
                </div>
              )}

              <Button type="submit" disabled={loading} className="w-full" size="lg">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'signup' ? 'Create Workspace' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>

            {googleEnabled && (
              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleSignIn}
                className="w-full"
              >
                Continue with Google
              </Button>
            )}

            <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
              <Button
                type="button"
                variant="ink"
                onClick={handleDemoWorkspace}
                disabled={demoLoading}
                className="w-full"
              >
                {demoLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>Enter Seeded Demo Workspace (Riya Kulkarni)</span>
              </Button>
              <p className="text-[12px] text-[var(--ink-muted)] text-center m-0">
                Loads sample Master Vault, Stripe/Razorpay/Linear pipeline, Typst resume, sprint tasks, and referral contacts.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
