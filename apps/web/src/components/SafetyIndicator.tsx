'use client';

import { ShieldAlert, ShieldCheck } from 'lucide-react';

export function SafetyIndicator({
  diet,
  allergens,
  valid = true,
  issues = [],
}: {
  diet: string;
  allergens: string[];
  valid?: boolean;
  issues?: string[];
}) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs ${
        valid
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
      }`}
    >
      {valid ? (
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
      ) : (
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
      )}
      <div className="min-w-0">
        <div className="font-semibold">
          {valid ? 'Safety Checks Passed' : 'Safety Policy Blocked'}
        </div>
        <div className="mt-0.5 text-[11px] opacity-90">
          Diet: <span className="font-semibold uppercase">{diet}</span>
          {allergens.length > 0 ? (
            <>
              {' · '}Blocked: <span className="font-semibold">{allergens.join(', ')}</span>
            </>
          ) : (
            ' · No allergens excluded'
          )}
        </div>
        {issues.length > 0 && (
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
            {issues.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
