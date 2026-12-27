import type { DietType } from "@/src/db/schema";
import { normalizeAllergen } from "./diet-allergen";

export const HIGH_VALUE_THRESHOLD = 2000;

export function isHighValueOrder(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD;
}

export function isOverBudget(total: number, budget?: number | null): boolean {
  return typeof budget === "number" && budget > 0 && total > budget;
}

const DISQUALIFYING_WORDS = [
  "but",
  "except",
  "without",
  "remove",
  "add",
  "change",
  "swap",
  "instead",
  "unless",
  "however",
  "actually",
  "wait",
  "no",
  "not",
  "don't",
  "dont",
  "cancel",
  "make it",
];

const CLEAR_YES_PHRASES = new Set([
  "yes",
  "y",
  "yeah",
  "yep",
  "yup",
  "confirm",
  "confirmed",
  "ok",
  "okay",
  "sure",
  "go ahead",
  "place order",
  "place the order",
  "do it",
  "proceed",
  "yes please",
  "yes confirm",
  "yes go ahead",
  "yes place order",
  "yes place the order",
  "haan",
  "ha",
  "ji",
]);

export function isClearYes(message: string): boolean {
  const normalized = message
    .trim()
    .toLowerCase()
    .replace(/[!.,?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return false;

  for (const word of DISQUALIFYING_WORDS) {
    const regex = new RegExp(`\\b${word}\\b`, "i");
    if (regex.test(normalized)) {
      return false;
    }
  }

  return CLEAR_YES_PHRASES.has(normalized);
}

const ALLERGEN_EXTRACTION_REGEX =
  /(?:no|without|allergic to|allergy to|avoid|exclude|free of)\s+([a-z_ ]{2,25})/gi;

const KNOWN_ALLERGENS = new Set([
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
]);

export function extractChatRestrictions(message: string): {
  allergens: string[];
  diet?: DietType;
  isVeganRequest: boolean;
} {
  const lower = message.toLowerCase();
  const allergens = new Set<string>();

  let match: RegExpExecArray | null;
  ALLERGEN_EXTRACTION_REGEX.lastIndex = 0;
  while ((match = ALLERGEN_EXTRACTION_REGEX.exec(lower)) !== null) {
    const candidate = match[1]
      .split(/\b(?:and|or|please|under|for|with|that|in)\b/)[0]
      .trim();
    if (!candidate) continue;
    for (const part of candidate.split(/[,/]/)) {
      const cleaned = part.trim();
      if (cleaned === "nut" || cleaned === "nuts") {
        allergens.add("peanut");
        allergens.add("tree_nut");
        continue;
      }
      const norm = normalizeAllergen(cleaned);
      if (KNOWN_ALLERGENS.has(norm)) {
        allergens.add(norm);
      }
    }
  }

  // Also check explicit "<allergen> free" (e.g., "gluten free", "dairy free", "nut free")
  const freeRegex = /\b([a-z_]+)\s*-?\s*free\b/gi;
  while ((match = freeRegex.exec(lower)) !== null) {
    const raw = match[1].toLowerCase();
    if (raw === "nut" || raw === "nuts") {
      allergens.add("peanut");
      allergens.add("tree_nut");
      continue;
    }
    const norm = normalizeAllergen(raw);
    if (KNOWN_ALLERGENS.has(norm)) {
      allergens.add(norm);
    }
  }

  let diet: DietType | undefined;
  let isVeganRequest = false;
  if (/\bvegan\b/i.test(lower)) {
    isVeganRequest = true;
    diet = "veg";
    allergens.add("dairy");
    allergens.add("egg");
  } else if (/\bjain\b/i.test(lower)) {
    diet = "jain";
  } else if (/\b(vegetarian|pure veg|i am veg|i'm veg)\b/i.test(lower)) {
    diet = "veg";
  } else if (/\beggetarian\b/i.test(lower)) {
    diet = "eggetarian";
  }

  return { allergens: Array.from(allergens), diet, isVeganRequest };
}
