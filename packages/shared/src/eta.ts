import { CITY_CENTERS } from '@twiggy/config';
import type { ETAResult, PriceBreakdown } from './types.js';
import { normalizeCity } from './normalizers.js';

const EARTH_RADIUS_KM = 6371;
/** Assumed urban average delivery speed in km/h (conservative for Indian metros). */
export const AVG_DELIVERY_SPEED_KMH = 20;
/** Fixed pickup/dispatch buffer added to road travel estimate (minutes). */
export const DISPATCH_BUFFER_MINUTES = 4;
/** Road tortuosity factor to convert great-circle distance to approximate road distance. */
export const ROAD_DISTANCE_FACTOR = 1.3;

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function estimateTravelMinutes(distanceKm: number): number {
  const roadKm = distanceKm * ROAD_DISTANCE_FACTOR;
  const rawMinutes = (roadKm / AVG_DELIVERY_SPEED_KMH) * 60 + DISPATCH_BUFFER_MINUTES;
  return Math.max(5, Math.ceil(rawMinutes));
}

export interface CalculateETAInput {
  prepMinutes: number;
  restaurantLat: number | null | undefined;
  restaurantLng: number | null | undefined;
  userLat?: number | null;
  userLng?: number | null;
  city?: string | null;
}

/**
 * Computes delivery ETA = preparation time + distance-based estimated travel time.
 * Explicitly reports when coordinates are missing and falls back to city center estimate
 * or unavailable status (never silently fabricates 0-minute travel).
 */
export function calculateETA(input: CalculateETAInput): ETAResult {
  const prep = Math.max(0, Math.round(input.prepMinutes));
  if (
    typeof input.restaurantLat !== 'number' ||
    !Number.isFinite(input.restaurantLat) ||
    typeof input.restaurantLng !== 'number' ||
    !Number.isFinite(input.restaurantLng)
  ) {
    return {
      available: false,
      prepMinutes: prep,
      travelMinutes: null,
      etaMinutes: null,
      distanceKm: null,
      locationSource: 'unavailable',
      note: 'Restaurant coordinates are unavailable; travel time cannot be calculated.',
    };
  }

  let targetLat: number | null = null;
  let targetLng: number | null = null;
  let source: ETAResult['locationSource'] = 'unavailable';

  if (
    typeof input.userLat === 'number' &&
    Number.isFinite(input.userLat) &&
    typeof input.userLng === 'number' &&
    Number.isFinite(input.userLng)
  ) {
    targetLat = input.userLat;
    targetLng = input.userLng;
    source = 'user_exact';
  } else if (input.city) {
    const canonical = normalizeCity(input.city);
    const center = CITY_CENTERS[canonical];
    if (center) {
      targetLat = center.lat;
      targetLng = center.lng;
      source = 'city_center_estimate';
    }
  }

  if (targetLat === null || targetLng === null) {
    return {
      available: false,
      prepMinutes: prep,
      travelMinutes: null,
      etaMinutes: null,
      distanceKm: null,
      locationSource: 'unavailable',
      note: 'User delivery coordinates are unavailable; ETA requires a saved location or supported city.',
    };
  }

  const dist = haversineDistanceKm(input.restaurantLat, input.restaurantLng, targetLat, targetLng);
  const travel = estimateTravelMinutes(dist);
  return {
    available: true,
    prepMinutes: prep,
    travelMinutes: travel,
    etaMinutes: prep + travel,
    distanceKm: Math.round(dist * 100) / 100,
    locationSource: source,
    note:
      source === 'user_exact'
        ? 'Calculated from exact user delivery coordinates.'
        : `Estimated using ${normalizeCity(input.city!)} city center coordinates (save exact address for precision).`,
  };
}

export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function calculatePriceBreakdown(
  subtotal: number,
  options: { deliveryFee: number; platformFee: number; taxRate: number },
): PriceBreakdown {
  const safeSubtotal = roundMoney(Math.max(0, subtotal));
  if (safeSubtotal === 0) {
    return { subtotal: 0, deliveryFee: 0, platformFee: 0, tax: 0, total: 0 };
  }
  const deliveryFee = roundMoney(options.deliveryFee);
  const platformFee = roundMoney(options.platformFee);
  const tax = roundMoney(safeSubtotal * options.taxRate);
  const total = roundMoney(safeSubtotal + deliveryFee + platformFee + tax);
  return {
    subtotal: safeSubtotal,
    deliveryFee,
    platformFee,
    tax,
    total,
  };
}
