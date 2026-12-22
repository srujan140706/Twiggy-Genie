export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

const REDACT_KEYS = new Set(['password', 'passwordHash', 'token', 'tokenHash', 'authorization', 'apiKey', 'geminiApiKey', 'openaiApiKey']);

function redact(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redact);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACT_KEYS.has(k) || k.toLowerCase().includes('secret') || k.toLowerCase().includes('password')) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redact(v);
    }
  }
  return out;
}

export function createLogger(service: string, minLevel: LogLevel = 'info'): Logger {
  const threshold = LEVELS[minLevel];

  const emit = (level: LogLevel, msg: string, meta?: Record<string, unknown>) => {
    if (LEVELS[level] < threshold) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      service,
      msg,
      ...(meta ? { meta: redact(meta) } : {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  };

  return {
    debug: (msg, meta) => emit('debug', msg, meta),
    info: (msg, meta) => emit('info', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    error: (msg, meta) => emit('error', msg, meta),
  };
}

/** Optional error monitoring hook (e.g. Sentry). No-op when SENTRY_DSN is unset. */
export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  if (process.env.SENTRY_DSN) {
    // Hook point for Sentry.captureException when DSN is provided
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        service: 'monitoring-hook',
        msg: error instanceof Error ? error.message : String(error),
        context,
      }),
    );
  }
}
