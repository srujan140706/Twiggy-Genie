import { normalizeAllergen, normalizeCity, type Diet } from '@twiggy/shared';

export interface ParsedIntent {
  rawText: string;
  action:
    | 'search_and_recommend'
    | 'add_specific'
    | 'modify_quantity'
    | 'substitute_item'
    | 'view_cart'
    | 'preview_order'
    | 'confirm_order'
    | 'confirm_high_value'
    | 'track_order'
    | 'cancel_order'
    | 'clarify'
    | 'greeting'
    | 'unknown';
  diet?: Diet;
  allergensMentioned: string[];
  maxBudget?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  cuisine?: string;
  city?: string;
  quantity?: number;
  dishQuery?: string;
  restaurantQuery?: string;
  replaceTarget?: string;
  lightMeal?: boolean;
  dessert?: boolean;
  isVague: boolean;
  isHinglish: boolean;
  orderId?: string;
  wantsImmediateOrder: boolean;
}

const CUISINE_KEYWORDS: Array<[RegExp, string]> = [
  [/\bsouth\s*indian\b|\bdosa\b|\bidli\b|\bvada\b|\bupma\b/i, 'South Indian'],
  [/\bnorth\s*indian\b|\bdal\s*makhani\b|\bbutter\s*chicken\b|\bchole\b|\bparatha\b|\bnaan\b|\brogan\s*josh\b/i, 'North Indian'],
  [/\bchinese\b|\bnoodles\b|\bmanchurian\b|\bfried\s*rice\b|\bschezwan\b|\bkung\s*pao\b/i, 'Chinese'],
  [/\bbiryani\b/i, 'Biryani'],
  [/\bdessert(s)?\b|\bsweet(s)?\b|\bbrownie\b|\bgulab\s*jamun\b|\brasmalai\b|\bcustard\b|\bchikki\b|\bmeetha\b/i, 'Desserts'],
  [/\bstreet\s*food\b|\bchaat\b|\bpani\s*puri\b|\bbhel\b|\bvada\s*pav\b|\bdabeli\b|\bpav\s*bhaji\b/i, 'Street Food'],
  [/\bhealthy\b|\bsalad\b|\bquinoa\b|\bmillet\b|\bkhichdi\b|\bsprouts\b|\blight\b/i, 'Healthy'],
  [/\bseafood\b|\bprawn(s)?\b|\bcrab\b|\bfish\b/i, 'Seafood'],
];

const DISH_PHRASES = [
  'hyderabadi chicken biryani',
  'chicken biryani',
  'mutton biryani',
  'paneer biryani',
  'veg dum biryani',
  'egg biryani',
  'egg fried rice',
  'schezwan fried rice',
  'prawn curry',
  'crab masala',
  'fish fry',
  'butter chicken',
  'chettinad chicken',
  'chicken kathi roll',
  'grilled chicken bowl',
  'kung pao chicken',
  'mysore masala dosa',
  'masala dosa',
  'idli sambar',
  'medu vada',
  'rava upma',
  'lemon rice',
  'jeera rice',
  'kadai paneer',
  'paneer butter masala',
  'chilli paneer',
  'paneer tikka salad',
  'dal makhani',
  'chole bhature',
  'aloo paratha',
  'rogan josh',
  'veg hakka noodles',
  'veg manchurian',
  'millet khichdi',
  'quinoa salad',
  'sprouts chaat',
  'bhel puri',
  'pani puri',
  'pav bhaji',
  'vada pav',
  'dabeli',
  'chocolate brownie',
  'fruit custard',
  'gulab jamun',
  'rasmalai',
  'peanut chikki',
  'veg thali',
  'paneer',
  'biryani',
  'dosa',
  'noodles',
  'dessert',
];

const ALLERGEN_EXCLUSION_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+peanuts?\b|\bpeanut[- ]?free\b|\bmoongfali\b/i, 'peanut'],
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+(?:tree[\s_-]?nuts?|nuts?|cashews?|almonds?)\b|\bnut[- ]?free\b/i, 'tree_nut'],
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+(?:dairy|milk|lactose|butter|cheese|paneer)\b|\bdairy[- ]?free\b/i, 'dairy'],
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+(?:gluten|wheat|maida)\b|\bgluten[- ]?free\b/i, 'gluten'],
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+(?:soy|soya|tofu)\b|\bsoy[- ]?free\b/i, 'soy'],
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+eggs?\b|\begg[- ]?free\b/i, 'egg'],
  [/\b(?:no|without|avoid|allergic to|free of|bina)\s+(?:shellfish|prawns?|shrimp|crab|lobster)\b|\bshellfish[- ]?free\b/i, 'shellfish'],
];

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  ek: 1,
  two: 2,
  do: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  five: 5,
  paanch: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  das: 10,
};

const HINGLISH_MARKERS =
  /\b(teekha|mirchi|bina|moongfali|ke andar|khana|chahiye|mangwa|bhai|yaar|kam|meetha|dosa|paisa|rupaye|ek|do|teen|order karo|cancel karo)\b/i;

export function parseIntent(rawText: string): ParsedIntent {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const isHinglish = HINGLISH_MARKERS.test(text);

  // Explicit confirmation
  if (
    /^(yes|yep|yeah|confirm|confirmed|go ahead|place (?:the |it |my )?order|proceed|haan|ha|ok place it|yes please|yes,? confirm)$/i.test(
      lower.replace(/[.!]+$/, ''),
    )
  ) {
    return {
      rawText: text,
      action: 'confirm_order',
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: true,
    };
  }

  // High-value confirmation
  if (/confirm\s+(?:high[- ]?value|large|over\s*2000)/i.test(lower) || /i confirm.*₹?\s*\d{4}/i.test(lower)) {
    return {
      rawText: text,
      action: 'confirm_high_value',
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: true,
    };
  }

  // Track order
  const orderIdMatch = text.match(/\b(ORD-[A-Z0-9-]+)\b/i);
  if (/\b(track|status|where is my order|order status)\b/i.test(lower)) {
    return {
      rawText: text,
      action: 'track_order',
      allergensMentioned: [],
      orderId: orderIdMatch?.[1]?.toUpperCase(),
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // Cancel order
  if (/\bcancel\b/i.test(lower)) {
    return {
      rawText: text,
      action: 'cancel_order',
      allergensMentioned: [],
      orderId: orderIdMatch?.[1]?.toUpperCase(),
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // View cart
  if (/\b(view|show|check|what(?:'s| is) in)\s+(?:my\s+)?cart\b/i.test(lower)) {
    return {
      rawText: text,
      action: 'view_cart',
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // Preview / checkout
  if (/\b(preview|checkout|check out|review)\s*(?:my\s+)?(?:order|cart)?\b/i.test(lower)) {
    return {
      rawText: text,
      action: 'preview_order',
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // Greeting
  if (/^(hi|hello|hey|namaste|good\s+(?:morning|afternoon|evening))[\s!.]*$/i.test(lower)) {
    return {
      rawText: text,
      action: 'greeting',
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // Multi-turn modify quantity ("make it two", "change quantity to 3", "do plate kar do")
  const makeItMatch = lower.match(/\b(?:make it|make that|set (?:qty|quantity) to|change quantity to)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch)\b/i);
  if (makeItMatch) {
    const token = makeItMatch[1]!.toLowerCase();
    const qty = Number(token) || WORD_NUMBERS[token] || 2;
    return {
      rawText: text,
      action: 'modify_quantity',
      quantity: Math.min(50, Math.max(1, qty)),
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // Multi-turn substitution ("replace paneer with something less spicy", "swap X for Y")
  const replaceMatch = lower.match(/\b(?:replace|swap|change)\s+([a-z\s]+?)\s+with\s+(.+)/i);
  if (replaceMatch) {
    const target = replaceMatch[1]!.trim();
    const replacementText = replaceMatch[2]!.trim();
    const lessSpicy = /\b(less spicy|mild|not spicy|kam teekha)\b/i.test(replacementText);
    const moreSpicy = /\b(spicier|more spicy|teekha)\b/i.test(replacementText);
    return {
      rawText: text,
      action: 'substitute_item',
      replaceTarget: target,
      dishQuery: lessSpicy || moreSpicy ? undefined : replacementText.replace(/^something\s+/i, '').trim() || undefined,
      maxSpice: lessSpicy ? 2 : undefined,
      minSpice: moreSpicy ? 4 : undefined,
      allergensMentioned: [],
      isVague: false,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  // Diet extraction
  let diet: Diet | undefined;
  if (/\bjain\b/i.test(lower)) {
    diet = 'jain';
  } else if (/\b(non[- ]?veg|non[- ]?vegetarian)\b/i.test(lower)) {
    diet = 'nonveg';
  } else if (/\b(eggetarian|egg[- ]?only)\b/i.test(lower)) {
    diet = 'eggetarian';
  } else if (/\b(veg|vegetarian|shudh veg|pure veg)\b/i.test(lower)) {
    diet = 'veg';
  }

  // Allergen exclusions
  const allergensSet = new Set<string>();
  for (const [pattern, allergen] of ALLERGEN_EXCLUSION_PATTERNS) {
    if (pattern.test(text)) {
      allergensSet.add(normalizeAllergen(allergen));
    }
  }

  // Budget extraction (under 300, below ₹300, <= 350, max 400, 300 ke andar)
  let maxBudget: number | undefined;
  const budgetPatterns = [
    /\b(?:under|below|within|less than|max(?:imum)?|up\s*to|budget(?:\s+of)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\b/i,
    /(?:₹|rs\.?|inr)\s*(\d{2,5})\s*(?:or less|max|budget|ke andar)/i,
    /\b(\d{2,5})\s*ke\s*andar\b/i,
  ];
  for (const bp of budgetPatterns) {
    const m = text.match(bp);
    if (m) {
      maxBudget = Number(m[1]);
      break;
    }
  }

  // ETA extraction (in 30 minutes, arrives in 30 mins, within 25 min)
  let maxEtaMinutes: number | undefined;
  const etaMatch = text.match(
    /\b(?:in|within|under|arrives?\s+in|delivery\s+in|max)\s+(\d{1,3})\s*(?:min(?:ute)?s?|m)\b/i,
  );
  if (etaMatch) {
    maxEtaMinutes = Number(etaMatch[1]);
  }

  // Spice preference
  let minSpice: number | undefined;
  let maxSpice: number | undefined;
  if (/\b(less spicy|mild|not spicy|light spice|kam teekha|bland|non[- ]?spicy)\b/i.test(lower)) {
    maxSpice = 2;
  } else if (/\b(extra spicy|very spicy|super spicy|hot|bahut teekha)\b/i.test(lower)) {
    minSpice = 4;
  } else if (/\b(spicy|teekha|chatpata|masaledar)\b/i.test(lower)) {
    minSpice = 3;
  }

  // Quantity extraction ("order 10 paneer biryanis", "for two", "2 plates")
  let quantity: number | undefined;
  const qtyMatch = lower.match(/\b(\d{1,2})\s+(?:plates?|bowls?|orders?|servings?|pcs?|pieces?|biryanis?|dosas?|paneer|idlis?|parathas?|rolls?|brownies?|desserts?|items?)\b/i);
  const forMatch = lower.match(/\bfor\s+(\d+|one|two|three|four|five|ek|do|teen)\b/i);
  const orderNumMatch = lower.match(/\border\s+(\d{1,2})\b/i);
  if (qtyMatch) {
    quantity = Number(qtyMatch[1]);
  } else if (orderNumMatch) {
    quantity = Number(orderNumMatch[1]);
  } else if (forMatch) {
    const tok = forMatch[1]!.toLowerCase();
    quantity = Number(tok) || WORD_NUMBERS[tok];
  }

  // Restaurant extraction ("order from Spice House 7", "from R007", "at Dosa Junction 7")
  let restaurantQuery: string | undefined;
  const restIdMatch = text.match(/\b(R\d{3})\b/i);
  if (restIdMatch) {
    restaurantQuery = restIdMatch[1]!.toUpperCase();
  } else {
    const fromMatch = text.match(/\bfrom\s+([A-Za-z][A-Za-z0-9\s&']+?)(?:,|\.|\bunder\b|\bwithin\b|\bfor\b|\bwith\b|\bno\b|\bwithout\b|\bwhatever\b|$)/i);
    if (fromMatch && !/\b(the|here|office)\b/i.test(fromMatch[1]!.trim())) {
      restaurantQuery = fromMatch[1]!.trim();
    }
  }

  // City extraction
  let city: string | undefined;
  const cityMatch = text.match(/\b(bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune)\b/i);
  if (cityMatch) {
    city = normalizeCity(cityMatch[1]!);
  }

  // Cuisine extraction
  let cuisine: string | undefined;
  for (const [pattern, name] of CUISINE_KEYWORDS) {
    if (pattern.test(text)) {
      cuisine = name;
      break;
    }
  }

  // Dish phrase extraction
  let dishQuery: string | undefined;
  for (const phrase of DISH_PHRASES) {
    if (lower.includes(phrase)) {
      dishQuery = phrase;
      break;
    }
  }

  const lightMeal = /\b(light|healthy|mild)\b/i.test(lower);
  const dessert = /\b(dessert|sweet|meetha|brownie|gulab jamun|rasmalai|custard|chikki)\b/i.test(lower);

  // Vague request check ("something nice", "anything", "surprise me", "food")
  const hasSpecifics = Boolean(
    dishQuery || cuisine || restaurantQuery || maxBudget || maxEtaMinutes || minSpice !== undefined || maxSpice !== undefined || diet || allergensSet.size > 0 || quantity || lightMeal || dessert,
  );
  const isVague =
    !hasSpecifics &&
    /\b(something nice|anything|whatever|surprise me|idk|hungry|good food|food|lunch|dinner|breakfast|snack)\b/i.test(
      lower,
    );

  if (isVague) {
    return {
      rawText: text,
      action: 'clarify',
      allergensMentioned: Array.from(allergensSet),
      isVague: true,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  if (!hasSpecifics && text.length < 30) {
    return {
      rawText: text,
      action: 'clarify',
      allergensMentioned: [],
      isVague: true,
      isHinglish,
      wantsImmediateOrder: false,
    };
  }

  return {
    rawText: text,
    action: dishQuery || restaurantQuery ? 'add_specific' : 'search_and_recommend',
    diet,
    allergensMentioned: Array.from(allergensSet),
    maxBudget,
    maxEtaMinutes,
    minSpice,
    maxSpice,
    cuisine,
    city,
    quantity,
    dishQuery,
    restaurantQuery,
    lightMeal,
    dessert,
    isVague: false,
    isHinglish,
    wantsImmediateOrder: /\b(order|get me|buy|deliver|mangwa|please)\b/i.test(lower),
  };
}
