import type { Diet, VegType } from './types.js';

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongfali: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  tree_nuts: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  kaju: 'tree_nut',
  badam: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  ghee: 'dairy',
  paneer: 'dairy',
  doodh: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  maida: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  mussel: 'shellfish',
  oyster: 'shellfish',
  seafood: 'shellfish',
  jhinga: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[\-_]+/g, ' ').replace(/\s+/g, ' ');
  if (ALLERGEN_SYNONYMS[cleaned]) {
    return ALLERGEN_SYNONYMS[cleaned];
  }
  const underscored = cleaned.replace(/ /g, '_');
  if (ALLERGEN_SYNONYMS[underscored]) {
    return ALLERGEN_SYNONYMS[underscored];
  }
  // Safe fallback: strip trailing plural 's' only when it maps to a known synonym
  if (cleaned.endsWith('s')) {
    const singular = cleaned.slice(0, -1);
    if (ALLERGEN_SYNONYMS[singular]) {
      return ALLERGEN_SYNONYMS[singular];
    }
  }
  return underscored;
}

export function normalizeAllergens(list: readonly string[] | null | undefined): string[] {
  if (!list || !Array.isArray(list)) return [];
  const unique = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim().length > 0) {
      unique.add(normalizeAllergen(item));
    }
  }
  return Array.from(unique).sort();
}

export function normalizeDiet(raw: string | null | undefined): Diet {
  if (!raw) return 'nonveg';
  const cleaned = raw.trim().toLowerCase().replace(/[\s\-_]+/g, '');
  switch (cleaned) {
    case 'jain':
    case 'purejain':
      return 'jain';
    case 'veg':
    case 'vegetarian':
    case 'shudhveg':
    case 'pureveg':
      return 'veg';
    case 'egg':
    case 'eggetarian':
    case 'ovo':
    case 'ovovegetarian':
      return 'eggetarian';
    case 'nonveg':
    case 'nonvegetarian':
    case 'meat':
    case 'omnivore':
      return 'nonveg';
    default:
      throw new Error(`Unsupported diet value: ${raw}`);
  }
}

export function normalizeVegType(raw: string | null | undefined): VegType | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/[\s\-_]+/g, '');
  if (cleaned === 'veg' || cleaned === 'vegetarian') return 'veg';
  if (cleaned === 'egg' || cleaned === 'eggetarian') return 'egg';
  if (cleaned === 'nonveg' || cleaned === 'nonvegetarian') return 'nonveg';
  return null;
}

/**
 * Diet strictness ranking: higher number = stricter restriction.
 * jain (4) > veg (3) > eggetarian (2) > nonveg (1)
 */
const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 1,
  eggetarian: 2,
  veg: 3,
  jain: 4,
};

/**
 * Returns the stricter of two diets. A current-turn restriction can narrow
 * a user's profile diet, never silently relax it.
 */
export function resolveStricterDiet(profileDiet: Diet, turnDiet?: Diet | null): Diet {
  if (!turnDiet) return profileDiet;
  return DIET_STRICTNESS[turnDiet] > DIET_STRICTNESS[profileDiet] ? turnDiet : profileDiet;
}

export function isDietCompatible(
  effectiveDiet: Diet,
  dishVegType: VegType | string | null | undefined,
  dishJainFriendly: boolean | null | undefined,
): boolean {
  const vt = normalizeVegType(dishVegType);
  if (!vt) return false; // Fail closed on missing dietary metadata
  if (effectiveDiet === 'jain') {
    return vt === 'veg' && dishJainFriendly === true;
  }
  if (effectiveDiet === 'veg') {
    return vt === 'veg';
  }
  if (effectiveDiet === 'eggetarian') {
    return vt === 'veg' || vt === 'egg';
  }
  return true; // nonveg allows veg, egg, nonveg
}

const CITY_CANONICAL: Record<string, string> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  bom: 'Mumbai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  ncr: 'Delhi',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  chennai: 'Chennai',
  madras: 'Chennai',
  maa: 'Chennai',
  pune: 'Pune',
  pnq: 'Pune',
};

export function normalizeCity(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return CITY_CANONICAL[cleaned] ?? raw.trim();
}
