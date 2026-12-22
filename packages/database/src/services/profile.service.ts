import {
  normalizeAllergens,
  normalizeCity,
  NotFoundError,
  ProfileUpdateSchema,
  ValidationError,
} from '@twiggy/shared';
import type { PrismaClient } from '@prisma/client';

export class ProfileService {
  constructor(private readonly prisma: PrismaClient) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        preferences: { orderBy: { updatedAt: 'desc' } },
        locations: { orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] },
      },
    });
    if (!user) throw new NotFoundError('User not found');

    const defaultLocation = user.locations.find((l) => l.isDefault) ?? user.locations[0] ?? null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      isEvalUser: user.isEvalUser,
      diet: user.profile?.diet ?? 'veg',
      allergens: user.profile?.allergens ?? [],
      city: user.profile?.city ?? 'Bengaluru',
      budget: user.profile?.budget ?? null,
      spicePreference: user.profile?.spicePreference ?? null,
      preferredCuisines: user.profile?.preferredCuisines ?? [],
      defaultLocation,
      locations: user.locations,
      preferences: user.preferences.map((p) => ({
        key: p.key,
        value: p.value,
        source: p.source,
      })),
    };
  }

  async updateProfile(userId: string, input: unknown) {
    const parsed = ProfileUpdateSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid profile update payload', parsed.error.flatten());
    }
    const data = parsed.data;

    await this.prisma.$transaction(async (tx) => {
      if (data.name !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { name: data.name.trim() },
        });
      }

      const profileData: {
        diet?: string;
        allergens?: string[];
        city?: string;
        budget?: number | null;
        spicePreference?: number | null;
        preferredCuisines?: string[];
      } = {};
      if (data.diet !== undefined) profileData.diet = data.diet;
      if (data.allergens !== undefined) profileData.allergens = normalizeAllergens(data.allergens);
      if (data.city !== undefined) profileData.city = normalizeCity(data.city);
      if (data.budget !== undefined) profileData.budget = data.budget;
      if (data.spicePreference !== undefined) profileData.spicePreference = data.spicePreference;
      if (data.preferredCuisines !== undefined) {
        profileData.preferredCuisines = data.preferredCuisines.map((c) => c.trim()).filter(Boolean);
      }

      if (Object.keys(profileData).length > 0) {
        await tx.userProfile.upsert({
          where: { userId },
          update: profileData,
          create: {
            userId,
            diet: profileData.diet ?? 'veg',
            allergens: profileData.allergens ?? [],
            city: profileData.city ?? 'Bengaluru',
            budget: profileData.budget ?? null,
            spicePreference: profileData.spicePreference ?? null,
            preferredCuisines: profileData.preferredCuisines ?? [],
          },
        });
      }

      if (
        data.addressLine !== undefined ||
        data.lat !== undefined ||
        data.lng !== undefined
      ) {
        const existing = await tx.deliveryLocation.findFirst({
          where: { userId, isDefault: true },
        });
        const city =
          profileData.city ??
          existing?.city ??
          (await tx.userProfile.findUnique({ where: { userId } }))?.city ??
          'Bengaluru';

        if (existing) {
          await tx.deliveryLocation.update({
            where: { id: existing.id },
            data: {
              ...(data.addressLine !== undefined ? { addressLine: data.addressLine ?? '' } : {}),
              ...(data.lat !== undefined ? { lat: data.lat } : {}),
              ...(data.lng !== undefined ? { lng: data.lng } : {}),
              city,
            },
          });
        } else if (data.addressLine) {
          await tx.deliveryLocation.create({
            data: {
              userId,
              label: 'Home',
              addressLine: data.addressLine,
              city,
              lat: data.lat ?? null,
              lng: data.lng ?? null,
              isDefault: true,
            },
          });
        }
      }
    });

    return this.getProfile(userId);
  }

  async setPreference(userId: string, key: string, value: string, source = 'agent_memory') {
    return this.prisma.userPreference.upsert({
      where: { userId_key: { userId, key } },
      update: { value, source },
      create: { userId, key, value, source },
    });
  }

  async getDefaultLocation(userId: string) {
    const loc = await this.prisma.deliveryLocation.findFirst({
      where: { userId, isDefault: true },
    });
    if (loc) return loc;
    return this.prisma.deliveryLocation.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
