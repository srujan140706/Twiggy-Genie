import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load repo-root .env if present (never overrides already-set process.env)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://twiggy:twiggy_dev_password@localhost:5432/twiggy_genie?schema=public'),
  USE_EMBEDDED_PG: z
    .string()
    .default('false')
    .transform((v) => v === 'true' || v === '1'),
  EMBEDDED_PG_PORT: z.coerce.number().int().positive().default(5433),

  API_PORT: z.coerce.number().int().positive().default(4000),
  MCP_PORT: z.coerce.number().int().positive().default(4001),
  WEB_PORT: z.coerce.number().int().positive().default(3000),

  API_BASE_URL: z.string().url().default('http://localhost:4000'),
  MCP_BASE_URL: z.string().url().default('http://localhost:4001'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://127.0.0.1:3000')
    .transform((s) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),

  TOKEN_PEPPER: z.string().min(8).default('twiggy-dev-pepper-change-in-production'),
  JWT_SECRET: z.string().min(8).default('twiggy-dev-jwt-secret-change-in-production'),
  TOKEN_TTL_HOURS: z.coerce.number().positive().default(72),
  EVAL_TOKEN_TTL_HOURS: z.coerce.number().positive().default(24),
  ORDER_CONFIRMATION_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),

  DELIVERY_FEE_INR: z.coerce.number().nonnegative().default(30),
  PLATFORM_FEE_INR: z.coerce.number().nonnegative().default(5),
  TAX_RATE: z.coerce.number().min(0).max(0.5).default(0.05),
  HIGH_VALUE_THRESHOLD_INR: z.coerce.number().positive().default(2000),

  LLM_PROVIDER: z.enum(['gemini', 'openai', 'auto', 'deterministic']).default('auto'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),

  SENTRY_DSN: z.string().optional().default(''),
});

export type AppConfig = z.infer<typeof EnvSchema>;

let cachedConfig: AppConfig | null = null;

export function loadConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): AppConfig {
  if (Object.keys(overrides).length === 0 && cachedConfig) {
    return cachedConfig;
  }
  const parsed = EnvSchema.parse({
    ...process.env,
    ...overrides,
  });

  if (parsed.NODE_ENV === 'production') {
    if (parsed.TOKEN_PEPPER.includes('dev-pepper') || parsed.JWT_SECRET.includes('dev-jwt')) {
      throw new Error('Insecure default TOKEN_PEPPER or JWT_SECRET is forbidden in production');
    }
  }

  if (Object.keys(overrides).length === 0) {
    cachedConfig = parsed;
  }
  return parsed;
}

export function resetConfigCache(): void {
  cachedConfig = null;
}

/**
 * Default city center coordinates used when a user has not yet saved exact lat/lng.
 * Explicitly surfaced to callers as an estimated center-based travel calculation.
 */
export const CITY_CENTERS: Record<string, { lat: number; lng: number; label: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, label: 'MG Road, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, label: 'Bandra, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, label: 'Connaught Place, Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, label: 'Banjara Hills, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, label: 'T. Nagar, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, label: 'Shivajinagar, Pune' },
};

export const SUPPORTED_CITIES = Object.keys(CITY_CENTERS);
export const ORDER_STATUS_SEQUENCE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const ALLOWED_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export const CANONICAL_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;
