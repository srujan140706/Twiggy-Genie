'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import { apiFetch, setToken } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('demo@twiggygenie.local');
  const [password, setPassword] = useState('DemoPass123!');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(res.token);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickEvalSession = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string }>('/api/eval/token', {
        method: 'POST',
        body: JSON.stringify({
          diet: 'veg',
          allergens: ['peanuts'],
          city: 'Bengaluru',
          budget: 500,
        }),
      });
      setToken(res.token);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create quick session');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-950 p-4">
      <div className="w-full max-w-md rounded-3xl border border-surface-700/80 bg-surface-900 p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-600/25">
            <UtensilsCrossed className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Twiggy Genie</h1>
            <p className="flex items-center gap-1 text-xs text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" /> Safety-first AI food commerce
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-medium text-zinc-400">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-700 bg-surface-950 px-3.5 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-zinc-400">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-surface-700 bg-surface-950 px-3.5 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/20 hover:bg-brand-600 disabled:opacity-50"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <button
          type="button"
          disabled={busy}
          onClick={handleQuickEvalSession}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-surface-700 bg-surface-850 py-2.5 text-xs font-semibold text-zinc-200 hover:border-brand-500/50 hover:text-white"
        >
          <Sparkles className="h-3.5 w-3.5 text-brand-400" />
          Launch Fresh Veg / No-Peanut Session
        </button>

        <p className="mt-5 text-center text-xs text-zinc-400">
          New here?{' '}
          <Link href="/signup" className="font-semibold text-brand-400 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
