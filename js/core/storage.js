import { APPLIANCES, APPLIANCE_BY_ID } from '../data/appliances.js';
import {
  CATEGORIES,
  INGREDIENT_BY_ID,
  buildIngredientMap,
  getSelectableIngredients,
} from '../data/ingredients.js';
import { CATEGORY_META, RECIPE_BY_ID } from '../data/recipes.js';
import { normalize } from './search.js';
import { makeId } from './ids.js';
import { DEFAULT_UTILITIES } from './constraints.js';

export const STORAGE_KEY = 'what-to-eat:v2';
export const LEGACY_STORAGE_KEY = 'what-to-eat:v1';

export const DEFAULT_STATE = {
  utilities: { ...DEFAULT_UTILITIES },
  appliances: ['stove_gas', 'microwave'],
  products: [],
  customProducts: [],
  customRecipes: [],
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
      category: CATEGORY_IDS.has(item.category) ? item.category : 'grocery',
      aliases: cleanList(item.aliases),
      tags: cleanList(item.tags),
      stock: Boolean(item.stock),
      waterSource: Boolean(item.waterSource),
      pantry: false,
      custom: true,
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
  const products = uniqueKnownIds(source.products, selectableIds);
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
  };
}

/** Читает состояние из localStorage и чинит некорректные данные. */
export function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);

    // Мягкая миграция со старой версии: выбор приборов и продуктов сохраняется.
    if (!raw) raw = localStorage.getItem(LEGACY_STORAGE_KEY);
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
      }),
    );
  } catch {
    // Приватный режим или переполненное хранилище — приложение продолжает работать.
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // ignore
  }
}
