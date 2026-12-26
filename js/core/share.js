/**
 * Обмен рецептами без сервера.
 *
 * Два способа:
 * - JSON-файл, который можно передать в мессенджере или почтой;
 * - ссылка с данными в #recipe=… — она открывает приложение с предпросмотром.
 *
 * В ссылке нет ничего секретного: рецепт целиком лежит в адресе и сжимается,
 * если браузер поддерживает CompressionStream. Сервер не участвует.
 */

import {
  CATEGORY_BY_ID,
  INGREDIENT_BY_ID,
  buildIngredientMap,
  getIngredientCatalog,
  hiddenBaseFamilies,
  isHiddenBaseProduct,
} from '../data/ingredients.js';
import { CATEGORY_META } from '../data/recipes.js';
import { makeId } from './ids.js';
import { normalize } from './search.js';
import {
  LIMITS,
  assertLength,
  cleanText,
  isRecord,
  safeHttpUrl,
  safeJsonParse,
  sanitizeNutrition,
} from './import-guard.js';
import { matchImportedIngredient } from './recipe-import.js';
import { sanitizeState } from './storage.js';
import {
  inferRecipeSourceType,
  normalizeRecipeSourceType,
} from './recipe-source.js';

export const SHARE_FORMAT = 'what-to-eat-recipe';
export const SHARE_VERSION = 1;
const HASH_PREFIX = '#recipe=';
const MAX_SHARE_TEXT = 120_000;

const RECIPE_CATEGORIES = new Set(Object.keys(CATEGORY_META));
const PRODUCT_CATEGORIES = new Set(Object.keys(CATEGORY_BY_ID));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function base64UrlFromBytes(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function bytesFromBase64Url(value) {
  const normalized = String(value ?? '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/[^A-Za-z0-9+/=]/g, '');
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    '=',
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function compressText(text) {
  if (typeof CompressionStream !== 'function' || typeof Response !== 'function') {
    return '';
  }

  try {
    const stream = new Blob([text])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    return base64UrlFromBytes(new Uint8Array(buffer));
  } catch {
    return '';
  }
}

async function decompressText(value) {
  if (typeof DecompressionStream !== 'function' || typeof Response !== 'function') {
    throw new Error(
      'Эта ссылка сжата, а браузер не умеет её распаковывать. Попросите прислать JSON-файл.',
    );
  }

  const stream = new Blob([bytesFromBase64Url(value)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

function encodePlain(text) {
  return base64UrlFromBytes(new TextEncoder().encode(text));
}

function decodePlain(value) {
  return new TextDecoder().decode(bytesFromBase64Url(value));
}

/** Собирает компактный, но полный рецепт для передачи. */
export function buildRecipeShare(recipe, catalog = getIngredientCatalog()) {
  const byId = new Map(catalog.map((product) => [product.id, product]));

  const ingredients = (recipe?.ingredients ?? [])
    .slice(0, LIMITS.ingredients)
    .map((ingredient) => {
      // Скрытые базовые продукты не показываются в каталоге, но нужны
      // для честного имени и категории в поделённом рецепте.
      const product = byId.get(ingredient.id) ?? INGREDIENT_BY_ID[ingredient.id];
      const name = cleanText(product?.name ?? ingredient.id, LIMITS.name);
      if (!name) return null;

      return {
        id: cleanText(ingredient.id, 80),
        name,
        emoji: cleanText(product?.emoji, 12),
        category: PRODUCT_CATEGORIES.has(product?.category)
          ? product.category
          : 'sweets',
        amount: cleanText(ingredient.amount, LIMITS.amount) || 'по вкусу',
        optional: Boolean(ingredient.optional),
        ...(ingredient.pantry || product?.pantry ? { pantry: true } : {}),
        // Для своих продуктов передаём КБЖУ и хранение: у получателя их нет.
        ...(product?.custom && product.nutrition
          ? { nutrition: clone(product.nutrition) }
          : {}),
        ...(product?.custom && product.storage
          ? { storage: cleanText(product.storage, 300) }
          : {}),
        ...(product?.custom && product.image
          ? { image: safeHttpUrl(product.image, { image: true }) }
          : {}),
      };
    })
    .filter(Boolean);

  const equipment = (recipe?.equipment ?? [])
    .slice(0, 6)
    .map((group) => ({
      anyOf: Array.isArray(group.anyOf) ? group.anyOf.slice(0, 8) : [],
      label: cleanText(group.label, 120),
    }))
    .filter((group) => group.anyOf.length);

  return {
    format: SHARE_FORMAT,
    version: SHARE_VERSION,
    recipe: {
      title: cleanText(recipe?.title, LIMITS.title) || 'Рецепт',
      emoji: cleanText(recipe?.emoji, 12) || '🍽️',
      category: RECIPE_CATEGORIES.has(recipe?.category)
        ? recipe.category
        : 'dinner',
      time: Math.min(720, Math.max(1, Number(recipe?.time) || 30)),
      servings: Math.min(20, Math.max(1, Number(recipe?.servings) || 2)),
      difficulty: recipe?.difficulty === 'medium' ? 'medium' : 'easy',
      description: cleanText(recipe?.description, LIMITS.description),
      equipment,
      needsWater: Boolean(recipe?.needsWater),
      requiresGas: Boolean(recipe?.requiresGas),
      requiresElectricity: Boolean(recipe?.requiresElectricity),
      ingredients,
      steps: (recipe?.steps ?? [])
        .map((step) => cleanText(step, LIMITS.step))
        .filter(Boolean)
        .slice(0, LIMITS.steps),
      tips: cleanText(recipe?.tips, 500),
      storage: cleanText(recipe?.storage, 300),
      nutritionPer100g: sanitizeNutrition(recipe?.nutritionPer100g),
      nutritionPerServing: sanitizeNutrition(recipe?.nutritionPerServing, {
        perServing: true,
      }),
      portionWeight:
        Number(recipe?.portionWeight) > 0 ? Number(recipe.portionWeight) : null,
      nutritionSource: ['site', 'estimated', 'manual'].includes(
        recipe?.nutritionSource,
      )
        ? recipe.nutritionSource
        : '',
      nutritionNote: cleanText(recipe?.nutritionNote, LIMITS.note),
      image: safeHttpUrl(recipe?.image, { image: true }),
      sourceType:
        normalizeRecipeSourceType(recipe?.sourceType) ||
        inferRecipeSourceType(recipe ?? {}),
      ...(['imported', 'custom'].includes(inferRecipeSourceType(recipe ?? {}))
        ? {
            sourceUrl: safeHttpUrl(recipe?.sourceUrl),
            sourceName: cleanText(recipe?.sourceName, 120),
            author: cleanText(recipe?.author, LIMITS.author),
          }
        : {}),
      cuisine: cleanText(recipe?.cuisine, LIMITS.cuisine),
      tags: [...new Set((recipe?.tags ?? []).map((tag) => cleanText(tag, 40)))]
        .filter(Boolean)
        .slice(0, 8),
    },
  };
}

/** Готовит JSON-файл для скачивания. */
export function createRecipeFile(recipe, catalog = getIngredientCatalog()) {
  return {
    ...buildRecipeShare(recipe, catalog),
    app: 'Что поесть?',
    exportedAt: new Date().toISOString(),
  };
}

/** Проверяет и нормализует JSON из файла или ссылки. */
export function parseRecipeShare(text) {
  const source = String(text ?? '');
  assertLength(source, MAX_SHARE_TEXT, 'Файл рецепта');

  const parsed = safeJsonParse(source);
  if (!parsed) {
    throw new Error('Не удалось прочитать JSON рецепта.');
  }

  const payload =
    parsed.format === SHARE_FORMAT
      ? parsed
      : isRecord(parsed.recipe)
        ? { format: SHARE_FORMAT, version: SHARE_VERSION, recipe: parsed.recipe }
        : isRecord(parsed) && Array.isArray(parsed.ingredients)
          ? { format: SHARE_FORMAT, version: SHARE_VERSION, recipe: parsed }
          : null;

  if (!payload) {
    throw new Error('В файле нет рецепта. Нужен JSON, созданный кнопкой «Поделиться».');
  }

  if (Number(payload.version) > SHARE_VERSION) {
    throw new Error('Рецепт создан более новой версией приложения. Обновите страницу.');
  }

  if (!isRecord(payload.recipe)) {
    throw new Error('В файле нет данных рецепта.');
  }

  return payload;
}

/** Кодирует рецепт в ссылку. Сжатие необязательно: есть запасной вариант. */
export async function createRecipeLink(
  recipe,
  catalog = getIngredientCatalog(),
  baseUrl = '',
) {
  const payload = buildRecipeShare(recipe, catalog);
  const json = JSON.stringify(payload);
  const compressed = await compressText(json);
  const encoded = compressed ? `d.${compressed}` : `j.${encodePlain(json)}`;

  const base =
    baseUrl ||
    (typeof location !== 'undefined'
      ? `${location.origin}${location.pathname}${location.search}`
      : '');
  return `${base}${HASH_PREFIX}${encoded}`;
}

/** Разбирает ссылку или её hash. Возвращает payload либо null. */
export async function decodeRecipeLink(value) {
  const text = String(value ?? '');
  const hashIndex = text.indexOf(HASH_PREFIX);
  if (hashIndex === -1) return null;

  const encoded = text.slice(hashIndex + HASH_PREFIX.length).split('&')[0];
  if (!encoded) return null;

  let json;
  if (encoded.startsWith('d.')) {
    json = await decompressText(encoded.slice(2));
  } else if (encoded.startsWith('j.')) {
    json = decodePlain(encoded.slice(2));
  } else {
    // Ссылки из ранних версий без префикса.
    json = decodePlain(encoded);
  }

  return parseRecipeShare(json);
}

/** Ссылка из адресной строки, если пользователь открыл #recipe=… */
export async function readRecipeShareFromLocation(hash = '') {
  const value = String(hash ?? '');
  if (!value.includes(HASH_PREFIX)) return null;
  return decodeRecipeLink(value);
}

/**
 * Добавляет чужой рецепт в состояние.
 * Продукты ищутся в каталоге по id и названию; неизвестные создаются как свои.
 */
export function importRecipeShare(payload, state) {
  const recipe = payload?.recipe;
  if (!isRecord(recipe)) throw new Error('В ссылке нет рецепта.');

  const title = cleanText(recipe.title, LIMITS.title);
  if (!title) throw new Error('У рецепта нет названия.');

  const steps = (Array.isArray(recipe.steps) ? recipe.steps : [])
    .map((step) => cleanText(step, LIMITS.step))
    .filter(Boolean)
    .slice(0, LIMITS.steps);
  if (!steps.length) throw new Error('У рецепта нет шагов приготовления.');

  const existingProducts = Array.isArray(state?.customProducts)
    ? state.customProducts
    : [];
  const catalog = buildIngredientMap(existingProducts);
  const list = getIngredientCatalog(existingProducts);
  const newProducts = [];
  const used = new Set();
  const ingredients = [];

  for (const item of (Array.isArray(recipe.ingredients) ? recipe.ingredients : []).slice(
    0,
    LIMITS.ingredients,
  )) {
    if (!isRecord(item)) continue;

    const rawName = cleanText(item.name ?? item.rawName ?? '', LIMITS.name);
    if (!rawName) continue;

    const rawById = catalog[cleanText(item.id, 80)];
    let byId = rawById ?? null;
    if (byId && isHiddenBaseProduct(byId.id)) {
      const families = hiddenBaseFamilies(byId.id);
      byId =
        list.find(
          (entry) =>
            entry.variationGroup && families.includes(entry.variationGroup),
        ) ??
        list.find((entry) => families.includes(entry.id)) ??
        null;
    }
    const matched =
      matchImportedIngredient(rawName, list) ??
      (byId &&
      (normalize(byId.name) === normalize(rawName) ||
        normalize(rawById?.name) === normalize(rawName) ||
        isHiddenBaseProduct(rawById?.id))
        ? byId
        : null);
    let product = matched ?? null;

    if (!product) {
      const duplicate = list.find(
        (entry) => entry.name.toLowerCase() === rawName.toLowerCase(),
      );

      if (duplicate) {
        product = duplicate;
      } else {
        const category = PRODUCT_CATEGORIES.has(item.category)
          ? item.category
          : 'sweets';
        product = {
          id: makeId('custom_product'),
          name: rawName,
          emoji: cleanText(item.emoji, 12) || CATEGORY_BY_ID[category]?.emoji || '🛒',
          category,
          aliases: [],
          tags: ['импорт', 'поделились'],
          stock: false,
          waterSource: false,
          pantry: false,
          custom: true,
          ...(sanitizeNutrition(item.nutrition)
            ? { nutrition: sanitizeNutrition(item.nutrition) }
            : {}),
          ...(cleanText(item.storage, 300)
            ? { storage: cleanText(item.storage, 300) }
            : {}),
          ...(safeHttpUrl(item.image, { image: true })
            ? { image: safeHttpUrl(item.image, { image: true }) }
            : {}),
        };
        newProducts.push(product);
        list.push(product);
        catalog[product.id] = product;
      }
    }

    if (!product || used.has(product.id)) continue;
    used.add(product.id);
    ingredients.push({
      id: product.id,
      amount: cleanText(item.amount, LIMITS.amount) || 'по вкусу',
      optional: Boolean(item.optional) && !product.pantry,
      ...(product.pantry ? { pantry: true } : {}),
    });
  }

  if (!ingredients.some((ingredient) => !ingredient.pantry)) {
    throw new Error('В рецепте нет ни одного продукта, кроме соли и специй.');
  }

  const sharedSourceType = normalizeRecipeSourceType(recipe.sourceType);
  const sourceType =
    sharedSourceType === 'app' ||
    sharedSourceType === 'template' ||
    sharedSourceType === 'imported' ||
    sharedSourceType === 'custom'
      ? sharedSourceType
      : 'imported';
  const importedSourceUrl =
    sourceType === 'imported' ? safeHttpUrl(recipe.sourceUrl) : '';

  const draft = {
    id: makeId('custom_recipe'),
    sourceType,
    title,
    emoji: cleanText(recipe.emoji, 12) || '🍽️',
    category: RECIPE_CATEGORIES.has(recipe.category)
      ? recipe.category
      : 'dinner',
    time: Math.min(720, Math.max(1, Number(recipe.time) || 30)),
    servings: Math.min(20, Math.max(1, Number(recipe.servings) || 2)),
    difficulty: recipe.difficulty === 'medium' ? 'medium' : 'easy',
    description:
      cleanText(recipe.description, LIMITS.description) ||
      'Рецепт, которым поделились.',
    equipment: Array.isArray(recipe.equipment) ? recipe.equipment : [],
    needsWater: Boolean(recipe.needsWater),
    requiresGas: Boolean(recipe.requiresGas),
    requiresElectricity: Boolean(recipe.requiresElectricity),
    ingredients,
    steps,
    tips: cleanText(recipe.tips, 500),
    storage: cleanText(recipe.storage, 300),
    tags: ['поделились'],
    custom: true,
    ...(sanitizeNutrition(recipe.nutritionPer100g)
      ? { nutritionPer100g: sanitizeNutrition(recipe.nutritionPer100g) }
      : {}),
    ...(sanitizeNutrition(recipe.nutritionPerServing, { perServing: true })
      ? {
          nutritionPerServing: sanitizeNutrition(recipe.nutritionPerServing, {
            perServing: true,
          }),
        }
      : {}),
    ...(Number(recipe.portionWeight) > 0
      ? { portionWeight: Math.min(5000, Number(recipe.portionWeight)) }
      : {}),
    ...(['site', 'estimated', 'manual'].includes(recipe.nutritionSource)
      ? { nutritionSource: recipe.nutritionSource }
      : {}),
    ...(cleanText(recipe.nutritionNote, LIMITS.note)
      ? { nutritionNote: cleanText(recipe.nutritionNote, LIMITS.note) }
      : {}),
    ...(safeHttpUrl(recipe.image, { image: true })
      ? { image: safeHttpUrl(recipe.image, { image: true }) }
      : {}),
    ...(importedSourceUrl ? { sourceUrl: importedSourceUrl } : {}),
    ...(sourceType === 'imported' && cleanText(recipe.sourceName, 120)
      ? { sourceName: cleanText(recipe.sourceName, 120) }
      : {}),
    ...(sourceType === 'imported' && cleanText(recipe.author, LIMITS.author)
      ? { author: cleanText(recipe.author, LIMITS.author) }
      : {}),
    ...(cleanText(recipe.cuisine, LIMITS.cuisine)
      ? { cuisine: cleanText(recipe.cuisine, LIMITS.cuisine) }
      : {}),
  };

  const sanitized = sanitizeState({
    customProducts: [...existingProducts, ...newProducts],
    customRecipes: [draft],
    products: [],
    appliances: [],
  });

  const imported = sanitized.customRecipes.find(
    (item) => item.id === draft.id,
  );
  if (!imported) {
    throw new Error('Не удалось проверить рецепт. Проверьте продукты и шаги.');
  }

  return {
    recipe: imported,
    customProducts: sanitized.customProducts.filter((product) =>
      newProducts.some((item) => item.id === product.id),
    ),
  };
}

/** Скачивает JSON одного рецепта. */
export function downloadRecipeFile(recipe, catalog = getIngredientCatalog()) {
  const payload = createRecipeFile(recipe, catalog);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (recipe?.title ?? 'recipe')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  link.href = url;
  link.download = `what-to-eat-${safeName || 'recipe'}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
