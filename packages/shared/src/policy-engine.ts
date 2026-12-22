import { isDietCompatible, normalizeAllergens, resolveStricterDiet } from './normalizers.js';
import type {
  AllergenStatus,
  Diet,
  ETAResult,
  PolicyResult,
  PolicyViolation,
  PriceBreakdown,
} from './types.js';

export interface PolicyDishInput {
  id: string;
  name: string;
  vegType: string | null | undefined;
  jainFriendly: boolean | null | undefined;
  allergens: readonly string[] | null | undefined;
  allergenStatus?: AllergenStatus | string | null;
  price: number;
  isAvailable?: boolean | null;
  restaurantId: string;
}

export interface PolicyRestaurantInput {
  id: string;
  name: string;
  isOpen: boolean;
  city?: string;
}

export interface PolicyCartLineInput {
  dish: PolicyDishInput;
  quantity: number;
  unitPrice?: number;
}

export interface PolicyConfirmationInput {
  exists: boolean;
  confirmationUserId?: string;
  authenticatedUserId: string;
  expiresAt?: Date | string | null;
  consumedAt?: Date | string | null;
  snapshotHash?: string;
  currentCartHash?: string;
  snapshotTotal?: number;
  currentTotal?: number;
  now?: Date;
}

function buildResult(items: PolicyViolation[]): PolicyResult {
  const violations = items.filter((v) => v.severity === 'error');
  const warnings = items.filter((v) => v.severity === 'warning');
  return {
    valid: violations.length === 0,
    violations,
    warnings,
  };
}

/**
 * Enforce user profile diet AND any stricter current-turn diet restriction.
 * Fails closed when dish dietary metadata is missing.
 */
export function validateDiet(
  profileDiet: Diet,
  dishes: readonly PolicyDishInput[],
  turnDiet?: Diet | null,
): PolicyResult {
  const effectiveDiet = resolveStricterDiet(profileDiet, turnDiet);
  const issues: PolicyViolation[] = [];
  for (const dish of dishes) {
    if (!isDietCompatible(effectiveDiet, dish.vegType, dish.jainFriendly)) {
      issues.push({
        code: 'DIET_MISMATCH',
        severity: 'error',
        dishId: dish.id,
        dishName: dish.name,
        message:
          effectiveDiet === 'jain'
            ? `"${dish.name}" is not verified Jain-friendly.`
            : `"${dish.name}" (${dish.vegType ?? 'unknown'}) violates ${effectiveDiet} dietary restriction.`,
        meta: { effectiveDiet, dishVegType: dish.vegType ?? null, jainFriendly: dish.jainFriendly ?? null },
      });
    }
  }
  return buildResult(issues);
}

/**
 * Fail-closed allergen check:
 * - Known allergen present => REJECT
 * - Allergen metadata missing/null/UNKNOWN => REJECT
 * - Conflicting allergen metadata => REJECT
 * - Never assume missing metadata means allergen-free!
 */
export function validateAllergens(
  userAllergens: readonly string[],
  dishes: readonly PolicyDishInput[],
  extraAllergens: readonly string[] = [],
): PolicyResult {
  const blocked = new Set(normalizeAllergens([...userAllergens, ...extraAllergens]));
  const issues: PolicyViolation[] = [];

  if (blocked.size === 0) {
    return buildResult([]);
  }

  for (const dish of dishes) {
    const status = (dish.allergenStatus ?? (Array.isArray(dish.allergens) ? 'DECLARED' : 'UNKNOWN'))
      .toString()
      .toUpperCase();

    if (status === 'UNKNOWN' || !Array.isArray(dish.allergens)) {
      issues.push({
        code: 'ALLERGEN_UNKNOWN',
        severity: 'error',
        dishId: dish.id,
        dishName: dish.name,
        message: `"${dish.name}" cannot be verified safe because allergen metadata is missing or unknown.`,
        meta: { blockedAllergens: Array.from(blocked), allergenStatus: status },
      });
      continue;
    }

    if (status === 'CONFLICTING') {
      issues.push({
        code: 'ALLERGEN_CONFLICT',
        severity: 'error',
        dishId: dish.id,
        dishName: dish.name,
        message: `"${dish.name}" has conflicting allergen metadata and is rejected for safety.`,
        meta: { blockedAllergens: Array.from(blocked), allergenStatus: status },
      });
      continue;
    }

    const dishAllergens = normalizeAllergens(dish.allergens);
    const matched = dishAllergens.filter((a) => blocked.has(a));
    if (matched.length > 0) {
      issues.push({
        code: 'ALLERGEN_PRESENT',
        severity: 'error',
        dishId: dish.id,
        dishName: dish.name,
        message: `"${dish.name}" contains restricted allergen(s): ${matched.join(', ')}.`,
        meta: { matchedAllergens: matched, dishAllergens },
      });
    }
  }

  return buildResult(issues);
}

/**
 * Budget validation on actual payable total (incl. delivery, platform fee, tax).
 * Enforces extra confirmation when payable total exceeds highValueThreshold (default ₹2,000).
 */
export function validateBudget(
  breakdown: PriceBreakdown,
  options: {
    maxBudget?: number | null;
    highValueThreshold?: number;
    highValueConfirmed?: boolean;
  } = {},
): PolicyResult {
  const issues: PolicyViolation[] = [];
  const threshold = options.highValueThreshold ?? 2000;

  if (typeof options.maxBudget === 'number' && Number.isFinite(options.maxBudget)) {
    if (breakdown.total > options.maxBudget + 0.001) {
      issues.push({
        code: 'BUDGET_EXCEEDED',
        severity: 'error',
        message: `Payable total ₹${breakdown.total.toFixed(2)} exceeds budget of ₹${options.maxBudget.toFixed(2)} (subtotal ₹${breakdown.subtotal.toFixed(2)} + delivery ₹${breakdown.deliveryFee.toFixed(2)} + platform fee ₹${breakdown.platformFee.toFixed(2)} + tax ₹${breakdown.tax.toFixed(2)}).`,
        meta: { total: breakdown.total, budget: options.maxBudget, breakdown },
      });
    }
  }

  if (breakdown.total > threshold && !options.highValueConfirmed) {
    issues.push({
      code: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
      severity: 'error',
      message: `Order total ₹${breakdown.total.toFixed(2)} exceeds ₹${threshold}. Explicit additional confirmation is required.`,
      meta: { total: breakdown.total, threshold },
    });
  }

  return buildResult(issues);
}

export function validateRestaurantStatus(restaurant: PolicyRestaurantInput | null): PolicyResult {
  if (!restaurant || !restaurant.isOpen) {
    return buildResult([
      {
        code: 'RESTAURANT_CLOSED',
        severity: 'error',
        message: restaurant
          ? `"${restaurant.name}" is currently closed and cannot accept orders.`
          : 'Restaurant not found or unavailable.',
      },
    ]);
  }
  return buildResult([]);
}

export function validateDeliveryETA(
  eta: ETAResult,
  maxEtaMinutes?: number | null,
): PolicyResult {
  const issues: PolicyViolation[] = [];
  if (!eta.available || eta.etaMinutes === null) {
    if (typeof maxEtaMinutes === 'number') {
      issues.push({
        code: 'LOCATION_UNAVAILABLE',
        severity: 'error',
        message: eta.note || 'Delivery location is unavailable; cannot verify ETA constraint.',
        meta: { maxEtaMinutes },
      });
    } else {
      issues.push({
        code: 'LOCATION_UNAVAILABLE',
        severity: 'warning',
        message: eta.note || 'Delivery location is unavailable; ETA could not be estimated.',
      });
    }
    return buildResult(issues);
  }

  if (typeof maxEtaMinutes === 'number' && eta.etaMinutes > maxEtaMinutes) {
    issues.push({
      code: 'ETA_EXCEEDED',
      severity: 'error',
      message: `Estimated delivery time ${eta.etaMinutes} min (${eta.prepMinutes}m prep + ${eta.travelMinutes}m travel) exceeds requested limit of ${maxEtaMinutes} min.`,
      meta: { etaMinutes: eta.etaMinutes, maxEtaMinutes, prepMinutes: eta.prepMinutes, travelMinutes: eta.travelMinutes },
    });
  }

  return buildResult(issues);
}

export function validateDishAvailability(dishes: readonly PolicyDishInput[]): PolicyResult {
  const issues: PolicyViolation[] = [];
  for (const dish of dishes) {
    if (dish.isAvailable === false) {
      issues.push({
        code: 'DISH_UNAVAILABLE',
        severity: 'error',
        dishId: dish.id,
        dishName: dish.name,
        message: `"${dish.name}" is currently out of stock or unavailable.`,
      });
    }
  }
  return buildResult(issues);
}

export interface ValidateCartInput {
  items: readonly PolicyCartLineInput[];
  restaurant: PolicyRestaurantInput | null;
  profileDiet: Diet;
  turnDiet?: Diet | null;
  userAllergens: readonly string[];
  extraAllergens?: readonly string[];
  breakdown: PriceBreakdown;
  maxBudget?: number | null;
  highValueThreshold?: number;
  highValueConfirmed?: boolean;
  eta?: ETAResult | null;
  maxEtaMinutes?: number | null;
}

export function validateCart(input: ValidateCartInput): PolicyResult {
  const allIssues: PolicyViolation[] = [];

  if (input.items.length === 0) {
    return buildResult([
      {
        code: 'EMPTY_CART',
        severity: 'error',
        message: 'Cart is empty. Add at least one valid dish before previewing or ordering.',
      },
    ]);
  }

  const restaurantIds = new Set(input.items.map((i) => i.dish.restaurantId));
  if (restaurantIds.size > 1) {
    allIssues.push({
      code: 'MULTI_RESTAURANT_CART',
      severity: 'error',
      message: 'All items in a cart must come from the same restaurant.',
      meta: { restaurantIds: Array.from(restaurantIds) },
    });
  }

  for (const line of input.items) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0 || line.quantity > 50) {
      allIssues.push({
        code: 'INVALID_QUANTITY',
        severity: 'error',
        dishId: line.dish.id,
        dishName: line.dish.name,
        message: `Invalid quantity (${line.quantity}) for "${line.dish.name}". Must be between 1 and 50.`,
      });
    }
  }

  const dishes = input.items.map((i) => i.dish);
  const subResults: PolicyResult[] = [
    validateRestaurantStatus(input.restaurant),
    validateDishAvailability(dishes),
    validateDiet(input.profileDiet, dishes, input.turnDiet),
    validateAllergens(input.userAllergens, dishes, input.extraAllergens),
    validateBudget(input.breakdown, {
      maxBudget: input.maxBudget,
      highValueThreshold: input.highValueThreshold,
      highValueConfirmed: input.highValueConfirmed,
    }),
  ];

  if (input.eta) {
    subResults.push(validateDeliveryETA(input.eta, input.maxEtaMinutes));
  }

  for (const r of subResults) {
    allIssues.push(...r.violations, ...r.warnings);
  }

  return buildResult(allIssues);
}

export function validateOrderConfirmation(input: PolicyConfirmationInput): PolicyResult {
  const issues: PolicyViolation[] = [];
  const now = input.now ?? new Date();

  if (!input.exists) {
    return buildResult([
      {
        code: 'CONFIRMATION_MISSING',
        severity: 'error',
        message: 'Order confirmation ID is invalid or does not exist. Please call preview_order first.',
      },
    ]);
  }

  if (input.confirmationUserId !== input.authenticatedUserId) {
    return buildResult([
      {
        code: 'CONFIRMATION_USER_MISMATCH',
        severity: 'error',
        message: 'Order confirmation ID does not belong to the authenticated user.',
      },
    ]);
  }

  if (input.consumedAt) {
    return buildResult([
      {
        code: 'CONFIRMATION_CONSUMED',
        severity: 'error',
        message: 'Order confirmation ID has already been used. Call preview_order to generate a fresh confirmation.',
      },
    ]);
  }

  if (!input.expiresAt || new Date(input.expiresAt).getTime() <= now.getTime()) {
    return buildResult([
      {
        code: 'CONFIRMATION_EXPIRED',
        severity: 'error',
        message: 'Order confirmation ID has expired. Call preview_order again to revalidate your cart.',
      },
    ]);
  }

  if (
    input.snapshotHash &&
    input.currentCartHash &&
    input.snapshotHash !== input.currentCartHash
  ) {
    issues.push({
      code: 'CART_MODIFIED',
      severity: 'error',
      message: 'Cart changed after preview. Please call preview_order again before placing the order.',
    });
  }

  if (
    typeof input.snapshotTotal === 'number' &&
    typeof input.currentTotal === 'number' &&
    Math.abs(input.snapshotTotal - input.currentTotal) > 0.01
  ) {
    issues.push({
      code: 'PRICE_CHANGED',
      severity: 'error',
      message: `Order total changed from ₹${input.snapshotTotal.toFixed(2)} to ₹${input.currentTotal.toFixed(2)} since preview. Please preview again.`,
    });
  }

  return buildResult(issues);
}
