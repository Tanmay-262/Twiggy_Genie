import type { DietType, VegType } from "@/src/db/schema";

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  monkeynut: "peanut",
  monkeynuts: "peanut",

  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  hazelnut: "tree_nut",
  hazelnuts: "tree_nut",
  pecan: "tree_nut",
  pecans: "tree_nut",

  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cheese: "dairy",
  paneer: "dairy",
  cream: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  yoghurt: "dairy",

  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  barley: "gluten",
  rye: "gluten",

  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  tofu: "soy",
  edamame: "soy",

  egg: "egg",
  eggs: "egg",

  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  shrimps: "shellfish",
  crab: "shellfish",
  crabs: "shellfish",
  lobster: "shellfish",
  lobsters: "shellfish",
  mussel: "shellfish",
  mussels: "shellfish",
  oyster: "shellfish",
  oysters: "shellfish",
  squid: "shellfish",
};

export function expandAllergen(raw: string): string[] {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!cleaned) return [];
  if (cleaned === "nut" || cleaned === "nuts") {
    return ["peanut", "tree_nut"];
  }
  return [normalizeAllergen(raw)];
}

export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!cleaned) return "";
  if (ALLERGEN_SYNONYMS[cleaned]) {
    return ALLERGEN_SYNONYMS[cleaned];
  }
  const singular = cleaned.endsWith("s") && cleaned.length > 3 ? cleaned.slice(0, -1) : cleaned;
  return ALLERGEN_SYNONYMS[singular] ?? cleaned;
}

export function normalizeAllergens(list: readonly string[]): string[] {
  const set = new Set<string>();
  for (const item of list) {
    for (const norm of expandAllergen(item)) {
      if (norm) set.add(norm);
    }
  }
  return Array.from(set).sort();
}

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function tightenDiet(
  profileDiet: DietType,
  sessionDiet?: DietType | null
): DietType {
  if (!sessionDiet) return profileDiet;
  return DIET_STRICTNESS[sessionDiet] > DIET_STRICTNESS[profileDiet]
    ? sessionDiet
    : profileDiet;
}

export function tightenAllergens(
  profileAllergens: readonly string[],
  sessionAllergens: readonly string[] = []
): string[] {
  return normalizeAllergens([...profileAllergens, ...sessionAllergens]);
}

export interface DishSafetyInput {
  name?: string;
  vegType?: VegType | string | null;
  jainFriendly?: boolean | null;
  allergens?: string[] | null;
}

export interface SafetyCheckResult {
  safe: boolean;
  reason?: string;
}

export function checkDishSafety(
  dish: DishSafetyInput,
  userDiet: DietType,
  userAllergens: readonly string[]
): SafetyCheckResult {
  const normUserAllergens = normalizeAllergens(userAllergens);
  const isRestricted = userDiet !== "nonveg" || normUserAllergens.length > 0;

  if (isRestricted) {
    if (
      !dish.vegType ||
      !["veg", "egg", "nonveg"].includes(dish.vegType as string)
    ) {
      return {
        safe: false,
        reason: "Dish is missing veg_type safety metadata for a restricted user.",
      };
    }
    if (!Array.isArray(dish.allergens)) {
      return {
        safe: false,
        reason: "Dish is missing allergen safety metadata for a restricted user.",
      };
    }
    if (userDiet === "jain" && typeof dish.jainFriendly !== "boolean") {
      return {
        safe: false,
        reason: "Dish is missing jain_friendly metadata for a Jain user.",
      };
    }
  }

  // Diet enforcement
  if (userDiet === "jain") {
    if (dish.vegType !== "veg" || dish.jainFriendly !== true) {
      return {
        safe: false,
        reason: `Dish "${dish.name ?? "item"}" is not Jain-friendly.`,
      };
    }
  } else if (userDiet === "veg") {
    if (dish.vegType !== "veg") {
      return {
        safe: false,
        reason: `Dish "${dish.name ?? "item"}" is ${dish.vegType}, not vegetarian.`,
      };
    }
  } else if (userDiet === "eggetarian") {
    if (dish.vegType !== "veg" && dish.vegType !== "egg") {
      return {
        safe: false,
        reason: `Dish "${dish.name ?? "item"}" is non-veg, not eggetarian.`,
      };
    }
  }

  // Allergen enforcement
  const dishAllergens = Array.isArray(dish.allergens)
    ? normalizeAllergens(dish.allergens)
    : [];

  for (const allergen of normUserAllergens) {
    if (dishAllergens.includes(allergen)) {
      return {
        safe: false,
        reason: `Dish "${dish.name ?? "item"}" contains allergen: ${allergen}.`,
      };
    }
    if (allergen === "egg" && dish.vegType === "egg") {
      return {
        safe: false,
        reason: `Dish "${dish.name ?? "item"}" contains egg (veg_type: egg).`,
      };
    }
  }

  return { safe: true };
}
