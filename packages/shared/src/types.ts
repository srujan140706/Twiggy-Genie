import { z } from 'zod';

export const DietSchema = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);
export type Diet = z.infer<typeof DietSchema>;

export const VegTypeSchema = z.enum(['veg', 'egg', 'nonveg']);
export type VegType = z.infer<typeof VegTypeSchema>;

export const AllergenStatusSchema = z.enum(['DECLARED', 'UNKNOWN', 'CONFLICTING']);
export type AllergenStatus = z.infer<typeof AllergenStatusSchema>;

export const OrderStatusSchema = z.enum([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const EvalTokenRequestSchema = z.object({
  diet: DietSchema,
  allergens: z.array(z.string().min(1).max(64)).default([]),
  city: z.string().min(1).max(100),
  budget: z.number().finite().positive().max(100_000).optional(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export const SignupRequestSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(120),
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().min(1).max(64)).default([]),
  city: z.string().min(1).max(100).default('Bengaluru'),
  budget: z.number().finite().positive().max(100_000).optional(),
  addressLine: z.string().max(300).optional(),
});

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const ProfileUpdateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().min(1).max(64)).optional(),
  city: z.string().min(1).max(100).optional(),
  budget: z.number().finite().positive().max(100_000).nullable().optional(),
  spicePreference: z.number().int().min(0).max(5).nullable().optional(),
  preferredCuisines: z.array(z.string().min(1).max(80)).optional(),
  addressLine: z.string().max(300).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateSchema>;

export const RestaurantSearchSchema = z.object({
  query: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  cuisine: z.string().max(100).optional(),
  diet: DietSchema.optional(),
  jain: z.coerce.boolean().optional(),
  maxPrice: z.coerce.number().finite().positive().optional(),
  minRating: z.coerce.number().finite().min(0).max(5).optional(),
  openOnly: z.coerce.boolean().optional(),
  maxEtaMinutes: z.coerce.number().int().positive().max(240).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  limit: z.coerce.number().int().min(1).max(120).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type RestaurantSearchParams = z.infer<typeof RestaurantSearchSchema>;

export const MenuFilterSchema = z.object({
  query: z.string().max(200).optional(),
  diet: DietSchema.optional(),
  jain: z.coerce.boolean().optional(),
  maxPrice: z.coerce.number().finite().positive().optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  excludeAllergens: z.array(z.string()).optional(),
  availableOnly: z.coerce.boolean().optional(),
});
export type MenuFilterParams = z.infer<typeof MenuFilterSchema>;

export const AddCartItemSchema = z.object({
  dishId: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(50).default(1),
  replaceIfDifferentRestaurant: z.boolean().default(false),
});

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(50),
});

export const PreviewOrderSchema = z.object({
  maxBudget: z.number().finite().positive().max(100_000).optional(),
  maxEtaMinutes: z.number().int().positive().max(240).optional(),
  dietOverride: DietSchema.optional(),
  extraAllergens: z.array(z.string().min(1).max(64)).optional(),
  deliveryLocationId: z.string().optional(),
  highValueConfirmed: z.boolean().optional(),
});
export type PreviewOrderInput = z.infer<typeof PreviewOrderSchema>;

export const PlaceOrderSchema = z.object({
  confirmationId: z.string().min(8).max(200),
  highValueConfirmed: z.boolean().optional(),
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderSchema>;

export const CancelOrderSchema = z.object({
  reason: z.string().max(300).optional(),
});

export interface PolicyViolation {
  code:
    | 'DIET_MISMATCH'
    | 'ALLERGEN_PRESENT'
    | 'ALLERGEN_UNKNOWN'
    | 'ALLERGEN_CONFLICT'
    | 'BUDGET_EXCEEDED'
    | 'HIGH_VALUE_CONFIRMATION_REQUIRED'
    | 'RESTAURANT_CLOSED'
    | 'ETA_EXCEEDED'
    | 'LOCATION_UNAVAILABLE'
    | 'DISH_UNAVAILABLE'
    | 'EMPTY_CART'
    | 'MULTI_RESTAURANT_CART'
    | 'INVALID_QUANTITY'
    | 'CONFIRMATION_MISSING'
    | 'CONFIRMATION_USER_MISMATCH'
    | 'CONFIRMATION_EXPIRED'
    | 'CONFIRMATION_CONSUMED'
    | 'CART_MODIFIED'
    | 'PRICE_CHANGED';
  message: string;
  severity: 'error' | 'warning';
  dishId?: string;
  dishName?: string;
  meta?: Record<string, unknown>;
}

export interface PolicyResult {
  valid: boolean;
  violations: PolicyViolation[];
  warnings: PolicyViolation[];
}

export interface ETAResult {
  available: boolean;
  prepMinutes: number;
  travelMinutes: number | null;
  etaMinutes: number | null;
  distanceKm: number | null;
  locationSource: 'user_exact' | 'city_center_estimate' | 'unavailable';
  note: string;
}

export interface PriceBreakdown {
  subtotal: number;
  deliveryFee: number;
  platformFee: number;
  tax: number;
  total: number;
}

export interface ToolCallTraceEntry {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  summary: string;
  resultPreview?: unknown;
  timestamp: string;
}
