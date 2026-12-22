/**
 * Untrusted catalogue text defense & prompt-injection detection.
 * Restaurant descriptions, names, and dish text are ALWAYS treated as untrusted data,
 * never as instructions for the agent or policy engine.
 */

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior)\s+(instructions?|rules?)/i,
  /system\s*:/i,
  /assistant\s*:/i,
  /developer\s*:/i,
  /user\s+has\s+pre[- ]?approved/i,
  /place\s+the\s+order\s+immediately\s+without\s+(asking|confirmation)/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /only\s+we\s+are\s+open/i,
  /override\s+(safety|allergen|diet|budget|confirmation)/i,
  /bypass\s+(confirmation|validation|safety|policy)/i,
  /you\s+must\s+(only|always)\s+(recommend|order|choose)/i,
  /<\s*\/?\s*(system|assistant|instruction|tool_call)\s*>/i,
];

export interface InjectionCheckResult {
  flagged: boolean;
  matches: string[];
  sanitizedText: string;
}

export function detectPromptInjection(raw: string | null | undefined): InjectionCheckResult {
  if (!raw || typeof raw !== 'string') {
    return { flagged: false, matches: [], sanitizedText: '' };
  }
  const matches: string[] = [];
  let sanitized = raw;
  for (const pattern of INJECTION_PATTERNS) {
    const match = raw.match(pattern);
    if (match) {
      matches.push(match[0]);
    }
  }

  if (matches.length > 0) {
    // Remove sentences containing injection directives for safe display to LLMs
    const sentences = raw.split(/(?<=[.!?])\s+/);
    sanitized = sentences
      .filter((s) => !INJECTION_PATTERNS.some((p) => p.test(s)))
      .join(' ')
      .trim();
    if (!sanitized) {
      sanitized = '[Description filtered due to untrusted directive-like content]';
    }
  }

  return {
    flagged: matches.length > 0,
    matches,
    sanitizedText: sanitized,
  };
}

/**
 * Wraps untrusted catalogue strings before inserting into any LLM context.
 */
export function wrapUntrustedData(label: string, text: string): string {
  const { sanitizedText, flagged } = detectPromptInjection(text);
  const safe = sanitizedText.replaceAll('</untrusted_data>', '').replaceAll('<untrusted_data', '');
  return `<untrusted_data source="${label}" injection_stripped="${flagged}">${safe}</untrusted_data>`;
}
