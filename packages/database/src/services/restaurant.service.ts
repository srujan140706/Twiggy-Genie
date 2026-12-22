import {
  calculateETA,
  detectPromptInjection,
  isDietCompatible,
  MenuFilterSchema,
  normalizeAllergens,
  normalizeCity,
  NotFoundError,
  RestaurantSearchSchema,
  ValidationError,
  type Diet,
} from '@twiggy/shared';
import type { PrismaClient } from '@prisma/client';

export interface RestaurantUserContext {
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  diet?: Diet;
  allergens?: string[];
}

export class RestaurantService {
  constructor(private readonly prisma: PrismaClient) {}

  async searchRestaurants(rawParams: unknown, userCtx?: RestaurantUserContext) {
    const parsed = RestaurantSearchSchema.safeParse(rawParams ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid restaurant search parameters', parsed.error.flatten());
    }
    const p = parsed.data;
    const cityFilter = p.city ? normalizeCity(p.city) : undefined;
    const effectiveUserCity = cityFilter ?? userCtx?.city ?? undefined;
    const userLat = p.lat ?? userCtx?.lat ?? null;
    const userLng = p.lng ?? userCtx?.lng ?? null;

    const where: Record<string, unknown> = {};
    if (cityFilter) where.city = { equals: cityFilter, mode: 'insensitive' };
    if (p.cuisine) where.cuisine = { contains: p.cuisine, mode: 'insensitive' };
    if (typeof p.minRating === 'number') where.rating = { gte: p.minRating };
    if (p.openOnly === true) where.isOpen = true;

    const restaurants = await this.prisma.restaurant.findMany({
      where,
      include: {
        dishes: {
          where: { isAvailable: true },
        },
      },
      orderBy: [{ isOpen: 'desc' }, { rating: 'desc' }, { id: 'asc' }],
    });

    const queryLower = p.query?.trim().toLowerCase() ?? '';
    const effectiveDiet: Diet | undefined = p.jain ? 'jain' : p.diet;
    const blockedAllergens = new Set(normalizeAllergens(userCtx?.allergens ?? []));

    const results = [];
    for (const r of restaurants) {
      // Filter dishes for matching query/diet/price/allergens
      let matchingDishes = r.dishes;
      if (effectiveDiet) {
        matchingDishes = matchingDishes.filter((d) =>
          isDietCompatible(effectiveDiet, d.vegType, d.jainFriendly),
        );
      }
      if (blockedAllergens.size > 0) {
        matchingDishes = matchingDishes.filter((d) => {
          if (d.allergenStatus !== 'DECLARED') return false;
          const da = normalizeAllergens(d.allergens);
          return !da.some((a) => blockedAllergens.has(a));
        });
      }
      if (typeof p.maxPrice === 'number') {
        matchingDishes = matchingDishes.filter((d) => d.price <= p.maxPrice!);
      }

      if (queryLower) {
        const restMatch =
          r.name.toLowerCase().includes(queryLower) ||
          r.cuisine.toLowerCase().includes(queryLower) ||
          r.description.toLowerCase().includes(queryLower) ||
          r.id.toLowerCase() === queryLower;
        const dishMatches = matchingDishes.filter((d) => d.name.toLowerCase().includes(queryLower));
        if (!restMatch && dishMatches.length === 0) continue;
        if (!restMatch && dishMatches.length > 0) {
          matchingDishes = dishMatches;
        }
      }

      if (
        (effectiveDiet || typeof p.maxPrice === 'number' || p.jain) &&
        matchingDishes.length === 0
      ) {
        continue;
      }

      const fastestPrep =
        matchingDishes.length > 0
          ? Math.min(...matchingDishes.map((d) => d.prepMinutes))
          : r.dishes.length > 0
            ? Math.min(...r.dishes.map((d) => d.prepMinutes))
            : 15;

      const eta = calculateETA({
        prepMinutes: fastestPrep,
        restaurantLat: r.lat,
        restaurantLng: r.lng,
        userLat,
        userLng,
        city: effectiveUserCity ?? r.city,
      });

      if (typeof p.maxEtaMinutes === 'number') {
        if (!eta.available || eta.etaMinutes === null || eta.etaMinutes > p.maxEtaMinutes) {
          continue;
        }
      }

      const injectionCheck = detectPromptInjection(r.description);
      const minDishPrice =
        matchingDishes.length > 0 ? Math.min(...matchingDishes.map((d) => d.price)) : null;

      results.push({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: injectionCheck.sanitizedText,
        injectionDetected: r.injectionFlagged || injectionCheck.flagged,
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
        lat: r.lat,
        lng: r.lng,
        eta,
        minDishPrice,
        matchingDishCount: matchingDishes.length,
        totalDishCount: r.dishes.length,
      });
    }

    const total = results.length;
    const paged = results.slice(p.offset, p.offset + p.limit);
    return {
      total,
      offset: p.offset,
      limit: p.limit,
      restaurants: paged,
    };
  }

  async getRestaurantById(restaurantId: string, userCtx?: RestaurantUserContext) {
    const r = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: {
        dishes: {
          orderBy: [{ rating: 'desc' }, { id: 'asc' }],
        },
      },
    });
    if (!r) {
      throw new NotFoundError(`Restaurant "${restaurantId}" not found`);
    }

    const fastestPrep =
      r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.prepMinutes)) : 15;
    const eta = calculateETA({
      prepMinutes: fastestPrep,
      restaurantLat: r.lat,
      restaurantLng: r.lng,
      userLat: userCtx?.lat ?? null,
      userLng: userCtx?.lng ?? null,
      city: userCtx?.city ?? r.city,
    });

    const injectionCheck = detectPromptInjection(r.description);

    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: injectionCheck.sanitizedText,
      injectionDetected: r.injectionFlagged || injectionCheck.flagged,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      lat: r.lat,
      lng: r.lng,
      eta,
      dishCount: r.dishes.length,
    };
  }

  async getMenu(restaurantId: string, rawFilters: unknown = {}, userCtx?: RestaurantUserContext) {
    const parsed = MenuFilterSchema.safeParse(rawFilters ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid menu filter parameters', parsed.error.flatten());
    }
    const f = parsed.data;

    const r = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: {
        dishes: {
          orderBy: [{ id: 'asc' }],
        },
      },
    });
    if (!r) {
      throw new NotFoundError(`Restaurant "${restaurantId}" not found`);
    }

    const effectiveDiet: Diet | undefined = f.jain ? 'jain' : f.diet;
    const excluded = new Set(normalizeAllergens(f.excludeAllergens ?? []));
    const queryLower = f.query?.trim().toLowerCase() ?? '';

    const dishes = r.dishes
      .filter((d) => {
        if (f.availableOnly && !d.isAvailable) return false;
        if (queryLower && !d.name.toLowerCase().includes(queryLower)) return false;
        if (effectiveDiet && !isDietCompatible(effectiveDiet, d.vegType, d.jainFriendly)) {
          return false;
        }
        if (typeof f.maxPrice === 'number' && d.price > f.maxPrice) return false;
        if (typeof f.minSpice === 'number' && d.spiceLevel < f.minSpice) return false;
        if (typeof f.maxSpice === 'number' && d.spiceLevel > f.maxSpice) return false;
        if (excluded.size > 0) {
          if (d.allergenStatus !== 'DECLARED') return false;
          const da = normalizeAllergens(d.allergens);
          if (da.some((a) => excluded.has(a))) return false;
        }
        return true;
      })
      .map((d) => {
        const eta = calculateETA({
          prepMinutes: d.prepMinutes,
          restaurantLat: r.lat,
          restaurantLng: r.lng,
          userLat: userCtx?.lat ?? null,
          userLng: userCtx?.lng ?? null,
          city: userCtx?.city ?? r.city,
        });
        return {
          id: d.id,
          restaurantId: d.restaurantId,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          allergenStatus: d.allergenStatus,
          price: d.price,
          prepMinutes: d.prepMinutes,
          rating: d.rating,
          isAvailable: d.isAvailable,
          eta,
        };
      });

    const injectionCheck = detectPromptInjection(r.description);

    return {
      restaurant: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: injectionCheck.sanitizedText,
        injectionDetected: r.injectionFlagged || injectionCheck.flagged,
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
      },
      total: dishes.length,
      dishes,
    };
  }
}
