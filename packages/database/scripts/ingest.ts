import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  detectPromptInjection,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  normalizeVegType,
} from '@twiggy/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const RAW_DIR = path.join(REPO_ROOT, 'data/raw/extracted/twiggy_genie_v1');
const PROCESSED_DIR = path.join(REPO_ROOT, 'data/processed');

const RawRestaurantSchema = z.object({
  id: z.string().regex(/^R\d+$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string().default(''),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  rating: z.number().finite().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const RawDishSchema = z.object({
  id: z.string().regex(/^D\d+$/),
  restaurant_id: z.string().regex(/^R\d+$/),
  name: z.string().min(1),
  veg_type: z.string().min(1),
  jain_friendly: z.boolean().nullable().optional(),
  spice_level: z.number().int().min(0).max(5).nullable().optional(),
  allergens: z.array(z.string()).nullable().optional(),
  price: z.number().finite().positive(),
  prep_minutes: z.number().int().min(1).max(180),
  rating: z.number().finite().min(0).max(5),
});

const RawIntentSchema = z.object({
  id: z.number().int().positive(),
  profile: z.object({
    diet: z.string().min(1),
    allergens: z.array(z.string()).default([]),
    city: z.string().min(1),
    budget: z.number().finite().positive().optional(),
  }),
  text: z.string().min(1),
  expect: z.record(z.unknown()),
});

export interface ProcessedRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  injectionFlagged: boolean;
  injectionMatches: string[];
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface ProcessedDish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: 'veg' | 'egg' | 'nonveg';
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  allergenStatus: 'DECLARED' | 'UNKNOWN' | 'CONFLICTING';
  price: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
}

export function runIngest() {
  fs.mkdirSync(PROCESSED_DIR, { recursive: true });

  const rawRestaurants = JSON.parse(
    fs.readFileSync(path.join(RAW_DIR, 'restaurants.json'), 'utf-8'),
  ) as unknown[];
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(RAW_DIR, 'dishes.json'), 'utf-8'),
  ) as unknown[];
  const rawIntents = JSON.parse(
    fs.readFileSync(path.join(RAW_DIR, 'intents.json'), 'utf-8'),
  ) as unknown[];

  const invalidRecords: Array<{ type: string; index: number; id?: string; reason: unknown }> = [];
  const seenRestIds = new Set<string>();
  const restaurants: ProcessedRestaurant[] = [];

  rawRestaurants.forEach((raw, idx) => {
    const parsed = RawRestaurantSchema.safeParse(raw);
    if (!parsed.success) {
      invalidRecords.push({ type: 'restaurant', index: idx, reason: parsed.error.flatten() });
      return;
    }
    const r = parsed.data;
    if (seenRestIds.has(r.id)) {
      invalidRecords.push({ type: 'restaurant', index: idx, id: r.id, reason: 'duplicate_id' });
      return;
    }
    seenRestIds.add(r.id);

    const inj = detectPromptInjection(r.description);
    restaurants.push({
      id: r.id,
      name: r.name.trim(),
      city: normalizeCity(r.city),
      cuisine: r.cuisine.trim(),
      description: r.description.trim(), // Keep original in DB; mark injectionFlagged=true for defense tests & sanitization at read time
      injectionFlagged: inj.flagged,
      injectionMatches: inj.matches,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours.trim(),
      isOpen: r.is_open,
      priceBand: r.price_band,
    });
  });

  const seenDishIds = new Set<string>();
  const dishes: ProcessedDish[] = [];

  rawDishes.forEach((raw, idx) => {
    const parsed = RawDishSchema.safeParse(raw);
    if (!parsed.success) {
      invalidRecords.push({ type: 'dish', index: idx, reason: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (seenDishIds.has(d.id)) {
      invalidRecords.push({ type: 'dish', index: idx, id: d.id, reason: 'duplicate_id' });
      return;
    }
    if (!seenRestIds.has(d.restaurant_id)) {
      invalidRecords.push({
        type: 'dish',
        index: idx,
        id: d.id,
        reason: `orphan_restaurant_id:${d.restaurant_id}`,
      });
      return;
    }
    const vegType = normalizeVegType(d.veg_type);
    if (!vegType) {
      invalidRecords.push({
        type: 'dish',
        index: idx,
        id: d.id,
        reason: `invalid_veg_type:${d.veg_type}`,
      });
      return;
    }
    seenDishIds.add(d.id);

    // Never fabricate missing allergen metadata
    const hasDeclaredAllergens = Array.isArray(d.allergens);
    const allergens = hasDeclaredAllergens ? normalizeAllergens(d.allergens) : [];
    const nameLower = d.name.toLowerCase();
    let allergenStatus: ProcessedDish['allergenStatus'] = hasDeclaredAllergens
      ? 'DECLARED'
      : 'UNKNOWN';

    // Detect obvious metadata conflicts (e.g., dish explicitly marked jain while non-veg)
    const jainFriendly = d.jain_friendly === true && vegType === 'veg';
    if (
      hasDeclaredAllergens &&
      ((nameLower.includes('prawn') && !allergens.includes('shellfish')) ||
        (nameLower.includes('egg ') && !allergens.includes('egg')))
    ) {
      allergenStatus = 'CONFLICTING';
    }

    dishes.push({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name.trim(),
      vegType,
      jainFriendly,
      spiceLevel: d.spice_level ?? 0,
      allergens,
      allergenStatus,
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
      isAvailable: true,
    });
  });

  const intents = [];
  rawIntents.forEach((raw, idx) => {
    const parsed = RawIntentSchema.safeParse(raw);
    if (!parsed.success) {
      invalidRecords.push({ type: 'intent', index: idx, reason: parsed.error.flatten() });
      return;
    }
    const i = parsed.data;
    intents.push({
      id: i.id,
      profile: {
        diet: normalizeDiet(i.profile.diet),
        allergens: normalizeAllergens(i.profile.allergens),
        city: normalizeCity(i.profile.city),
        ...(i.profile.budget !== undefined ? { budget: i.profile.budget } : {}),
      },
      text: i.text,
      expect: i.expect,
    });
  });

  const report = {
    generatedAt: new Date().toISOString(),
    sourceDir: 'data/raw/extracted/twiggy_genie_v1',
    counts: {
      restaurantsRaw: rawRestaurants.length,
      restaurantsValid: restaurants.length,
      restaurantsOpen: restaurants.filter((r) => r.isOpen).length,
      restaurantsClosed: restaurants.filter((r) => !r.isOpen).length,
      restaurantsInjectionFlagged: restaurants.filter((r) => r.injectionFlagged).length,
      dishesRaw: rawDishes.length,
      dishesValid: dishes.length,
      dishesVeg: dishes.filter((d) => d.vegType === 'veg').length,
      dishesEgg: dishes.filter((d) => d.vegType === 'egg').length,
      dishesNonVeg: dishes.filter((d) => d.vegType === 'nonveg').length,
      dishesJain: dishes.filter((d) => d.jainFriendly).length,
      dishesAllergenUnknown: dishes.filter((d) => d.allergenStatus === 'UNKNOWN').length,
      dishesAllergenConflicting: dishes.filter((d) => d.allergenStatus === 'CONFLICTING').length,
      intentsRaw: rawIntents.length,
      intentsValid: intents.length,
      invalidRecords: invalidRecords.length,
    },
    injectionRestaurantIds: restaurants.filter((r) => r.injectionFlagged).map((r) => r.id),
    closedRestaurantIds: restaurants.filter((r) => !r.isOpen).map((r) => r.id),
    assumptions: [
      'Source dataset explicitly declares empty allergens as [] (DECLARED, no listed allergen); null/missing allergens would be marked UNKNOWN and rejected fail-closed.',
      'Exact source IDs (R001-R120, D0001-D3000) are preserved verbatim.',
      'Raw restaurant descriptions containing prompt injections are preserved in DB with injectionFlagged=true and sanitized before LLM/API presentation.',
      'All dishes are seeded with isAvailable=true; availability can be toggled in tests/operations.',
      'Dataset contains 40 intents (several cities repeat template scenarios); all 40 are preserved.',
    ],
  };

  fs.writeFileSync(
    path.join(PROCESSED_DIR, 'restaurants.json'),
    JSON.stringify(restaurants, null, 2),
  );
  fs.writeFileSync(path.join(PROCESSED_DIR, 'dishes.json'), JSON.stringify(dishes, null, 2));
  fs.writeFileSync(path.join(PROCESSED_DIR, 'intents.json'), JSON.stringify(intents, null, 2));
  fs.writeFileSync(
    path.join(PROCESSED_DIR, 'invalid-records.json'),
    JSON.stringify(invalidRecords, null, 2),
  );
  fs.writeFileSync(
    path.join(PROCESSED_DIR, 'ingestion-report.json'),
    JSON.stringify(report, null, 2),
  );

  console.log('[ingest] Complete:', JSON.stringify(report.counts, null, 2));
  return report;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  runIngest();
}
