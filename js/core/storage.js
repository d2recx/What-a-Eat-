import { APPLIANCES, APPLIANCE_BY_ID } from '../data/appliances.js';
import {
  CATEGORIES,
  INGREDIENT_BY_ID,
  buildIngredientMap,
  getSelectableIngredients,
  resolveSelectedProductId,
} from '../data/ingredients.js';
import { CATEGORY_META, RECIPE_BY_ID } from '../data/recipes.js';
import { normalize } from './search.js';
import { makeId } from './ids.js';
import { DEFAULT_UTILITIES } from './constraints.js';
import { safeHttpUrl } from './import-guard.js';
import { normalizeRecipeSourceType } from './recipe-source.js';

export const STORAGE_KEY = 'what-to-eat:v3';
export const PREVIOUS_STORAGE_KEY = 'what-to-eat:v2';
export const LEGACY_STORAGE_KEY = 'what-to-eat:v1';
export const LEGACY_STORAGE_KEYS = [PREVIOUS_STORAGE_KEY, LEGACY_STORAGE_KEY];

export const DEFAULT_STATE = {
  utilities: { ...DEFAULT_UTILITIES },
  appliances: ['stove_gas', 'microwave'],
  products: [],
  customProducts: [],
  customRecipes: [],
  settings: { proxyUrl: '' },
};

const APPLIANCE_IDS = new Set(APPLIANCES.map((appliance) => appliance.id));
const CATEGORY_IDS = new Set(CATEGORIES.map((category) => category.id));
const RECIPE_CATEGORY_IDS = new Set(Object.keys(CATEGORY_META));
const DIFFICULTIES = new Set(['easy', 'medium']);
const BUILTIN_NAMES = new Set(
  Object.values(INGREDIENT_BY_ID).map((ingredient) => normalize(ingredient.name)),
);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function clampInt(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function cleanString(value, maxLength = 300) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanEmoji(value, fallback = '🍽️') {
  const emoji = cleanString(value, 12);
  return emoji || fallback;
}

function cleanList(value, maxItems = 20, maxLength = 80) {
  const source = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];

  return [
    ...new Set(
      source
        .map((item) => cleanString(item, maxLength))
        .filter(Boolean)
        .slice(0, maxItems),
    ),
  ];
}

function cleanNumber(value, max = 100000) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.min(max, Math.round(number * 10) / 10);
}

function sanitizeNutrition(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const nutrition = {
    kcal: cleanNumber(raw.kcal, 2000),
    protein: cleanNumber(raw.protein, 200),
    fat: cleanNumber(raw.fat, 200),
    carbs: cleanNumber(raw.carbs, 500),
  };

  if (Object.values(nutrition).every((value) => value === null)) return null;
  return nutrition;
}

function sanitizeServingNutrition(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const nutrition = {
    kcal: cleanNumber(raw.kcal, 5000),
    protein: cleanNumber(raw.protein, 500),
    fat: cleanNumber(raw.fat, 500),
    carbs: cleanNumber(raw.carbs, 1000),
  };

  if (Object.values(nutrition).every((value) => value === null)) return null;
  return nutrition;
}

function cleanId(value) {
  const id = String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 80);
  return id || null;
}

function uniqueKnownIds(value, knownIds) {
  if (!Array.isArray(value)) return null;
  return [
    ...new Set(
      value.filter((id) => typeof id === 'string' && knownIds.has(id)),
    ),
  ];
}

function sanitizeSettings(raw) {
  const settings = { ...DEFAULT_STATE.settings };
  if (!raw || typeof raw !== 'object') return settings;

  const proxyUrl = cleanString(raw.proxyUrl, 500);
  if (/^https?:\/\//i.test(proxyUrl)) settings.proxyUrl = proxyUrl;

  return settings;
}

function sanitizeUtilities(raw) {
  const utilities = { ...DEFAULT_UTILITIES };
  if (!raw || typeof raw !== 'object') return utilities;

  for (const key of Object.keys(DEFAULT_UTILITIES)) {
    if (typeof raw[key] === 'boolean') {
      utilities[key] = raw[key];
    }
  }

  // Запас воды имеет смысл только при отключённой воде.
  if (utilities.water) utilities.waterStock = false;

  return utilities;
}

function sanitizeEquipment(raw) {
  if (!Array.isArray(raw)) return [];

  // Допускаем упрощённый формат: ['stove_gas', 'microwave'].
  if (raw.every((item) => typeof item === 'string')) {
    const anyOf = raw
      .map(cleanId)
      .filter((id) => id && APPLIANCE_BY_ID[id]);
    return anyOf.length ? [{ anyOf: [...new Set(anyOf)], label: 'Приборы' }] : [];
  }

  return raw
    .slice(0, 6)
    .map((group) => {
      if (!group || typeof group !== 'object' || !Array.isArray(group.anyOf)) {
        return null;
      }

      const anyOf = [
        ...new Set(
          group.anyOf
            .map(cleanId)
            .filter((id) => id && APPLIANCE_BY_ID[id]),
        ),
      ];
      if (!anyOf.length) return null;

      const fallbackLabel = anyOf
        .map((id) => APPLIANCE_BY_ID[id]?.shortName ?? id)
        .join(' или ');

      return {
        anyOf,
        label: cleanString(group.label, 120) || fallbackLabel,
      };
    })
    .filter(Boolean);
}

function sanitizeCustomProducts(raw) {
  if (!Array.isArray(raw)) return [];

  const seenIds = new Set(Object.keys(INGREDIENT_BY_ID));
  const seenNames = new Set(BUILTIN_NAMES);
  const products = [];

  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;

    const name = cleanString(item.name, 80);
    if (!name) continue;

    const nameKey = normalize(name);
    if (seenNames.has(nameKey)) continue;

    let id = cleanId(item.id);
    while (!id || seenIds.has(id)) id = makeId('custom_product');
    seenIds.add(id);
    seenNames.add(nameKey);

    products.push({
      id,
      name,
      emoji: cleanEmoji(item.emoji, '🛒'),
      category: CATEGORY_IDS.has(item.category) ? item.category : 'sweets',
      aliases: cleanList(item.aliases),
      tags: cleanList(item.tags),
      stock: Boolean(item.stock),
      waterSource: Boolean(item.waterSource),
      pantry: false,
      custom: true,
      ...(cleanString(item.description, 300)
        ? { description: cleanString(item.description, 300) }
        : {}),
      ...(cleanString(item.storage, 300)
        ? { storage: cleanString(item.storage, 300) }
        : {}),
      ...(sanitizeNutrition(item.nutrition)
        ? { nutrition: sanitizeNutrition(item.nutrition) }
        : {}),
      ...(cleanString(item.nutritionNote, 300)
        ? { nutritionNote: cleanString(item.nutritionNote, 300) }
        : {}),
      ...(cleanList(item.variants, 12, 60).length
        ? { variants: cleanList(item.variants, 12, 60) }
        : {}),
      ...(safeHttpUrl(item.image, { image: true, maxLength: 800 })
        ? { image: safeHttpUrl(item.image, { image: true, maxLength: 800 }) }
        : {}),
      ...(safeHttpUrl(item.sourceUrl, { maxLength: 1000 })
        ? { sourceUrl: safeHttpUrl(item.sourceUrl, { maxLength: 1000 }) }
        : {}),
      ...(cleanString(item.brand, 80)
        ? { brand: cleanString(item.brand, 80) }
        : {}),
    });
  }

  return products;
}

function sanitizeRecipeIngredients(raw, ingredientById) {
  if (!Array.isArray(raw)) return [];

  const used = new Set();
  const ingredients = [];

  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;

    const id = cleanId(item.id);
    const meta = id ? ingredientById[id] : null;
    if (!meta || used.has(id)) continue;

    used.add(id);
    ingredients.push({
      id,
      amount: cleanString(item.amount, 40) || 'по вкусу',
      optional: Boolean(item.optional) && !meta.pantry,
      ...(meta.pantry ? { pantry: true } : {}),
    });
  }

  return ingredients;
}

function sanitizeCustomRecipes(raw, ingredientById) {
  if (!Array.isArray(raw)) return [];

  const seenIds = new Set(Object.keys(RECIPE_BY_ID));
  const recipes = [];

  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;

    const title = cleanString(item.title, 120);
    if (!title) continue;

    const ingredients = sanitizeRecipeIngredients(
      item.ingredients,
      ingredientById,
    );
    if (!ingredients.length || !ingredients.some((ingredient) => !ingredient.pantry)) {
      continue;
    }

    const steps = Array.isArray(item.steps)
      ? item.steps
          .map((step) => cleanString(step, 700))
          .filter(Boolean)
          .slice(0, 30)
      : [];
    if (!steps.length) continue;

    let id = cleanId(item.id);
    while (!id || seenIds.has(id)) id = makeId('custom_recipe');
    seenIds.add(id);

    const sourceUrl = safeHttpUrl(item.sourceUrl, { maxLength: 1000 });
    const sourceName = cleanString(item.sourceName, 120);
    const explicitSourceType = normalizeRecipeSourceType(item.sourceType);
    const sourceType =
      explicitSourceType || (sourceUrl || sourceName ? 'imported' : 'custom');

    recipes.push({
      id,
      title,
      emoji: cleanEmoji(item.emoji),
      category: RECIPE_CATEGORY_IDS.has(item.category)
        ? item.category
        : 'dinner',
      time: clampInt(item.time, 1, 720, 30),
      servings: clampInt(item.servings, 1, 20, 2),
      difficulty: DIFFICULTIES.has(item.difficulty) ? item.difficulty : 'easy',
      description:
        cleanString(item.description, 300) ||
        'Ваше блюдо из сохранённых продуктов.',
      equipment: sanitizeEquipment(item.equipment),
      needsWater: Boolean(item.needsWater || item.requires?.water),
      requiresGas: Boolean(item.requiresGas || item.requires?.gas),
      requiresElectricity: Boolean(
        item.requiresElectricity || item.requires?.electricity,
      ),
      ingredients,
      steps,
      tips: cleanString(item.tips, 500),
      tags: [...new Set([...cleanList(item.tags), 'своё'])],
      custom: true,
      sourceType,
      ...(sanitizeNutrition(item.nutritionPer100g)
        ? { nutritionPer100g: sanitizeNutrition(item.nutritionPer100g) }
        : {}),
      ...(sanitizeServingNutrition(item.nutritionPerServing)
        ? {
            nutritionPerServing: sanitizeServingNutrition(
              item.nutritionPerServing,
            ),
          }
        : {}),
      ...(cleanNumber(item.portionWeight, 5000)
        ? { portionWeight: cleanNumber(item.portionWeight, 5000) }
        : {}),
      ...(['site', 'estimated', 'manual'].includes(item.nutritionSource)
        ? { nutritionSource: item.nutritionSource }
        : {}),
      ...(cleanString(item.nutritionNote, 300)
        ? { nutritionNote: cleanString(item.nutritionNote, 300) }
        : {}),
      ...(cleanString(item.storage, 300)
        ? { storage: cleanString(item.storage, 300) }
        : {}),
      ...(safeHttpUrl(item.image, { image: true, maxLength: 800 })
        ? { image: safeHttpUrl(item.image, { image: true, maxLength: 800 }) }
        : {}),
      ...(sourceType === 'imported' && sourceUrl ? { sourceUrl } : {}),
      ...(sourceType === 'imported' && sourceName ? { sourceName } : {}),
      ...(sourceType === 'imported' && cleanString(item.author, 120)
        ? { author: cleanString(item.author, 120) }
        : {}),
      ...(cleanString(item.cuisine, 40)
        ? { cuisine: cleanString(item.cuisine, 40) }
        : {}),
    });
  }

  return recipes;
}

/**
 * Приводит любой объект состояния (из localStorage или JSON-файла)
 * к безопасной и предсказуемой структуре.
 */
export function sanitizeState(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const customProducts = sanitizeCustomProducts(source.customProducts);
  const ingredientById = buildIngredientMap(customProducts);
  const selectableIds = new Set(
    getSelectableIngredients(customProducts).map((ingredient) => ingredient.id),
  );

  const appliances = uniqueKnownIds(source.appliances, APPLIANCE_IDS);
  const rawProducts = Array.isArray(source.products) ? source.products : null;
  const products = rawProducts
    ? [
        ...new Set(
          rawProducts
            .map((id) => {
              if (typeof id !== 'string') return null;
              if (selectableIds.has(id)) return id;
              const resolved = resolveSelectedProductId(id, customProducts);
              return resolved && selectableIds.has(resolved) ? resolved : null;
            })
            .filter(Boolean),
        ),
      ]
    : null;
  const customRecipes = sanitizeCustomRecipes(
    source.customRecipes,
    ingredientById,
  );

  return {
    utilities: sanitizeUtilities(source.utilities),
    appliances: appliances ?? [...DEFAULT_STATE.appliances],
    products: products ?? [],
    customProducts,
    customRecipes,
    settings: sanitizeSettings(source.settings),
  };
}

/** Читает состояние из localStorage и чинит некорректные данные. */
export function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);

    // Мягкая миграция: сначала v2, затем самая старая v1.
    // Выбор приборов, продуктов и свои рецепты сохраняются.
    if (!raw) {
      for (const key of LEGACY_STORAGE_KEYS) {
        raw = localStorage.getItem(key);
        if (raw) break;
      }
    }
    if (!raw) return clone(DEFAULT_STATE);

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return clone(DEFAULT_STATE);

    return sanitizeState(parsed);
  } catch {
    return clone(DEFAULT_STATE);
  }
}

/** Сохраняет только пользовательские данные, без производных значений. */
export function saveState(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        utilities: state.utilities,
        appliances: state.appliances,
        products: state.products,
        customProducts: state.customProducts,
        customRecipes: state.customRecipes,
        settings: state.settings,
      }),
    );
  } catch {
    // Приватный режим или переполненное хранилище — приложение продолжает работать.
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    for (const key of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}
