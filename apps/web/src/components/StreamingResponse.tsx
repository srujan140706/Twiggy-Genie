'use client';

export function StreamingResponse({ text }: { text: string }) {
  return (
    <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-100">
      {text}
      <span className="ml-1 inline-block h-4 w-1.5 rounded-sm bg-brand-400 align-middle animate-pulse-soft" />
    </div>
  );
}
