'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, KeyRound, Plug, ShieldCheck } from 'lucide-react';
import {
  apiFetch,
  getToken,
  MCP_URL,
  type ProfileData,
} from '@/lib/api';
import { AppShell } from '@/components/AppShell';

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [evalToken, setEvalToken] = useState<string | null>(null);
  const [health, setHealth] = useState<{ agentEngine?: string; database?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    apiFetch<ProfileData>('/api/profile')
      .then(setProfile)
      .catch(() => router.replace('/login'));
    apiFetch<{ agentEngine?: string; database?: string }>('/api/health')
      .then(setHealth)
      .catch(() => {});
  }, [router]);

  const generateEvalToken = async () => {
    const res = await apiFetch<{ token: string }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify({
        diet: profile?.diet ?? 'veg',
        allergens: profile?.allergens ?? ['peanuts'],
        city: profile?.city ?? 'Hyderabad',
        budget: profile?.budget ?? 500,
      }),
    });
    setEvalToken(res.token);
  };

  const activeToken = evalToken ?? getToken() ?? '<TOKEN>';
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: MCP_URL,
          headers: {
            Authorization: `Bearer ${activeToken}`,
          },
        },
      },
    },
    null,
    2,
  );

  const copySnippet = () => {
    navigator.clipboard?.writeText(mcpSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AppShell profile={profile}>
      <div className="flex-1 overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl space-y-6">
          <div>
            <h1 className="text-xl font-bold text-white">Settings & Remote MCP</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Connect Claude Desktop, Cursor, or MCP Inspector to the authenticated Twiggy Genie remote MCP server.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-surface-700/80 bg-surface-900 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <ShieldCheck className="h-4 w-4" /> System Health
              </div>
              <div className="mt-2 text-xs text-zinc-300">
                Database: <strong className="text-white">{health?.database ?? 'checking…'}</strong>
              </div>
              <div className="mt-1 text-xs text-zinc-300">
                Agent Engine: <strong className="uppercase text-brand-400">{health?.agentEngine ?? 'checking…'}</strong>
              </div>
            </div>
            <div className="rounded-2xl border border-surface-700/80 bg-surface-900 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-brand-400">
                <Plug className="h-4 w-4" /> Remote MCP Endpoint
              </div>
              <div className="mt-2 truncate font-mono text-xs text-white">{MCP_URL}</div>
              <div className="mt-1 text-[11px] text-zinc-400">
                Transport: Streamable HTTP · 8 verified tools
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-surface-700/80 bg-surface-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">MCP Client Configuration</h2>
                <p className="text-xs text-zinc-400">
                  Uses Bearer authentication bound strictly to one user profile.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={generateEvalToken}
                  className="flex items-center gap-1.5 rounded-xl bg-brand-500/15 px-3 py-2 text-xs font-semibold text-brand-400 hover:bg-brand-500/25"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Generate Fresh Eval Token
                </button>
                <button
                  type="button"
                  onClick={copySnippet}
                  className="flex items-center gap-1.5 rounded-xl border border-surface-700 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-surface-800"
                >
                  <Copy className="h-3.5 w-3.5" /> {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>
            <pre className="mt-4 overflow-x-auto rounded-xl border border-surface-800 bg-surface-950 p-4 font-mono text-xs text-zinc-200">
              {mcpSnippet}
            </pre>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
