import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { loadConfig, type AppConfig } from '@twiggy/config';
import {
  ConflictError,
  EvalTokenRequestSchema,
  LoginRequestSchema,
  normalizeAllergens,
  normalizeCity,
  SignupRequestSchema,
  UnauthorizedError,
  ValidationError,
} from '@twiggy/shared';
import type { PrismaClient } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  isEvalUser: boolean;
  tokenId: string;
  profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget: number | null;
    spicePreference: number | null;
    preferredCuisines: string[];
  };
}

export class AuthService {
  private readonly config: AppConfig;

  constructor(
    private readonly prisma: PrismaClient,
    config?: AppConfig,
  ) {
    this.config = config ?? loadConfig();
  }

  private hashToken(rawToken: string): string {
    return crypto
      .createHmac('sha256', this.config.TOKEN_PEPPER)
      .update(rawToken)
      .digest('hex');
  }

  private generateRawToken(prefix = 'tg'): string {
    return `${prefix}_${crypto.randomBytes(32).toString('base64url')}`;
  }

  private async issueToken(
    userId: string,
    label: string,
    ttlHours: number,
  ): Promise<{ token: string; expiresAt: Date }> {
    const rawToken = this.generateRawToken(label === 'eval' ? 'tge' : 'tgs');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + ttlHours * 3600_000);

    await this.prisma.authToken.create({
      data: {
        userId,
        tokenHash,
        label,
        expiresAt,
      },
    });

    return { token: rawToken, expiresAt };
  }

  async signup(input: unknown) {
    const parsed = SignupRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid signup payload', parsed.error.flatten());
    }
    const { email, password, name, diet, allergens, city, budget, addressLine } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, this.config.BCRYPT_ROUNDS);
    const canonicalCity = normalizeCity(city);
    const canonicalAllergens = normalizeAllergens(allergens);

    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        name: name.trim(),
        isEvalUser: false,
        profile: {
          create: {
            diet,
            allergens: canonicalAllergens,
            city: canonicalCity,
            budget: budget ?? null,
          },
        },
        cart: {
          create: {},
        },
        ...(addressLine
          ? {
              locations: {
                create: {
                  label: 'Home',
                  addressLine: addressLine.trim(),
                  city: canonicalCity,
                  isDefault: true,
                },
              },
            }
          : {}),
      },
      include: { profile: true },
    });

    const { token, expiresAt } = await this.issueToken(
      user.id,
      'signup',
      this.config.TOKEN_TTL_HOURS,
    );

    return {
      token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        profile: user.profile,
      },
    };
  }

  async login(input: unknown) {
    const parsed = LoginRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid login payload', parsed.error.flatten());
    }
    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { profile: true },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const match = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!match) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const { token, expiresAt } = await this.issueToken(
      user.id,
      'login',
      this.config.TOKEN_TTL_HOURS,
    );

    return {
      token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        profile: user.profile,
      },
    };
  }

  /**
   * Implements exact POST /api/eval/token contract:
   * - Creates a FRESH user every request (never hardcoded/shared)
   * - Creates a UserProfile storing supplied diet, normalized allergens, city, budget
   * - Generates a cryptographically secure unique bearer token usable on API & /mcp
   * - Returns { token }
   */
  async createEvalToken(input: unknown): Promise<{ token: string }> {
    const parsed = EvalTokenRequestSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid eval token request', parsed.error.flatten());
    }

    const { diet, allergens, city, budget } = parsed.data;
    const uniqueSuffix = crypto.randomBytes(12).toString('hex');
    const canonicalCity = normalizeCity(city);
    const canonicalAllergens = normalizeAllergens(allergens);

    const user = await this.prisma.user.create({
      data: {
        email: `eval-${uniqueSuffix}@twiggy.local`,
        passwordHash: null,
        name: `Eval User ${uniqueSuffix.slice(0, 6)}`,
        isEvalUser: true,
        profile: {
          create: {
            diet,
            allergens: canonicalAllergens,
            city: canonicalCity,
            budget: budget ?? null,
          },
        },
        cart: {
          create: {},
        },
      },
    });

    const { token } = await this.issueToken(user.id, 'eval', this.config.EVAL_TOKEN_TTL_HOURS);
    return { token };
  }

  async verifyBearerToken(authHeaderOrToken: string | undefined | null): Promise<AuthenticatedUser> {
    if (!authHeaderOrToken) {
      throw new UnauthorizedError('Missing Authorization bearer token');
    }
    const raw = authHeaderOrToken.startsWith('Bearer ')
      ? authHeaderOrToken.slice(7).trim()
      : authHeaderOrToken.startsWith('bearer ')
        ? authHeaderOrToken.slice(7).trim()
        : authHeaderOrToken.trim();

    if (!raw || raw.length < 16) {
      throw new UnauthorizedError('Invalid bearer token format');
    }

    const tokenHash = this.hashToken(raw);
    const record = await this.prisma.authToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { profile: true },
        },
      },
    });

    if (!record) {
      throw new UnauthorizedError('Invalid bearer token');
    }
    if (record.revokedAt) {
      throw new UnauthorizedError('Token has been revoked');
    }
    if (record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedError('Token has expired');
    }

    // Best-effort touch lastUsedAt
    this.prisma.authToken
      .update({
        where: { id: record.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {});

    const profile = record.user.profile ?? {
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: null,
      spicePreference: null,
      preferredCuisines: [],
    };

    return {
      id: record.user.id,
      email: record.user.email,
      name: record.user.name,
      isEvalUser: record.user.isEvalUser,
      tokenId: record.id,
      profile: {
        diet: profile.diet,
        allergens: profile.allergens,
        city: profile.city,
        budget: profile.budget,
        spicePreference: profile.spicePreference,
        preferredCuisines: profile.preferredCuisines,
      },
    };
  }

  async revokeToken(tokenId: string): Promise<void> {
    await this.prisma.authToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });
  }
}
