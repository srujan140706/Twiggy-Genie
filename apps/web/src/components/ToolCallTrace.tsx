'use client';

import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Terminal, XCircle } from 'lucide-react';
import type { ToolTrace } from '@/lib/api';

export function ToolCallTrace({ traces }: { traces: ToolTrace[] }) {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;

  return (
    <div className="mt-2 rounded-xl border border-surface-700/80 bg-surface-900/90 text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-zinc-400 transition-colors hover:text-zinc-200"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <Terminal className="h-3.5 w-3.5 text-brand-400" />
          {traces.length} tool call{traces.length > 1 ? 's' : ''} executed
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <div className="divide-y divide-surface-800 border-t border-surface-800">
          {traces.map((t) => (
            <div key={t.id} className="flex items-start justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {t.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                  )}
                  <code className="rounded bg-surface-800 px-1.5 py-0.5 text-[11px] font-semibold text-brand-400">
                    {t.toolName}
                  </code>
                  <span className="text-[10px] text-zinc-500">{t.durationMs}ms</span>
                </div>
                <div className="mt-1 text-[11px] text-zinc-300">{t.summary}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
