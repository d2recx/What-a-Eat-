/**
 * Импорт рецептов из JSON-LD и простого текста.
 *
 * Модуль не ходит в интернет сам по себе: ссылку загружает браузер через
 * прокси, который пользователь указал в настройках. Публичные CORS-прокси
 * не используются. Весь ввод проходит через защитный слой import-guard.js.
 */

import {
  CATEGORY_BY_ID,
  INGREDIENT_BY_ID,
  buildIngredientMap,
  getIngredientCatalog,
  hiddenBaseFamilies,
  isHiddenBaseProduct,
} from '../data/ingredients.js';
import { normalize } from './search.js';
import { estimateRecipeNutrition, nutritionPer100 } from './nutrition.js';
import {
  LIMITS,
  assertLength,
  buildProxyUrl,
  cleanText,
  fetchPageThroughProxy,
  normalizeInputText,
  parseServingWeight,
  safeHttpUrl,
  sanitizeNutrition,
  stripHtml,
} from './import-guard.js';
import {
  collectByType,
  extractAuthor,
  extractImage,
  extractKeywords,
  firstText,
  parseJsonLdBlocks,
} from './jsonld.js';

export { buildProxyUrl } from './import-guard.js';

const CATEGORY_EMOJI = {
  breakfast: '🥣',
  lunch: '🍲',
  dinner: '🍽️',
  snack: '🥪',
};

const UNIT_RE =
  /^(ст\.?\s*л\.?|ч\.?\s*л\.?|шт\.?|штук[а-яё]*|стакан[а-яё]*|зубчик[а-яё]*|банк[а-яё]*|упаковк[а-яё]*|пачк[а-яё]*|пучок|пучка|щепотк[а-яё]*|ломтик[а-яё]*|кусоч[а-яё]*|кусок|куска|горсть|горсти|кг|гр|г|мл|л)\s*(.*)$/i;

const IGNORED_MATCH_TOKENS = new Set([
  'свежий',
  'свежая',
  'свежие',
  'свежих',
  'молотый',
  'молотая',
  'сушеный',
  'сушеная',
  'по',
  'вкусу',
  'крупный',
  'мелкий',
  'очищенный',
  'нарезанный',
  'измельченный',
]);

/** Грубая основа слова: «муки» и «мука» должны совпадать. */
function tokenStem(token) {
  return token
    .replace(/(ами|ями|ого|ему|ыми|ими|ой|ый|ий|ая|ое|ые|ов|ев|ах|ях|ам|ям|ом|ем|у|ю|а|я|ы|и|е|о|ь)$/i, '')
    .slice(0, 8);
}

function cleanLine(value) {
  return cleanText(stripHtml(value), 1000);
}

function stripListMarker(line) {
  return line
    .replace(/^[-–—•*·]\s*/, '')
    .replace(/^(?:шаг\s*)?\d+\s*[.):]\s*/i, '')
    .trim();
}

/** Разбирает строку ингредиента на количество, единицу и название. */
export function parseIngredientLine(line) {
  const raw = cleanLine(line);
  const cleaned = stripListMarker(raw);
  if (!cleaned) return null;

  const quantityMatch = cleaned.match(/^([\d.,/½¼¾-]+)\s*(.*)$/);
  if (!quantityMatch) {
    return {
      amount: 'по вкусу',
      name: cleaned.replace(/\s+по вкусу$/i, '').trim() || cleaned,
      raw: cleaned,
    };
  }

  const quantity = quantityMatch[1];
  const rest = quantityMatch[2].trim();
  const unitMatch = rest.match(UNIT_RE);

  if (!unitMatch) {
    return {
      amount: quantity,
      name: rest || cleaned,
      raw: cleaned,
    };
  }

  const unit = unitMatch[1].replace(/\s+/g, ' ').trim();
  const name = unitMatch[2].trim();

  return {
    amount: `${quantity} ${unit}`.trim(),
    name: name || cleaned,
    raw: cleaned,
  };
}

/**
 * Ищет продукт каталога по названию из импортированного рецепта.
 * Сначала точное совпадение, затем совпадение по словам.
 */
function hiddenBaseReplacement(query, catalog) {
  for (const product of Object.values(INGREDIENT_BY_ID)) {
    if (!isHiddenBaseProduct(product.id)) continue;
    const names = [product.name, ...(product.aliases ?? [])].map((name) =>
      normalize(name),
    );
    if (!names.includes(query)) continue;

    const families = hiddenBaseFamilies(product.id);
    return (
      catalog.find(
        (entry) =>
          entry.variationGroup && families.includes(entry.variationGroup),
      ) ??
      catalog.find((entry) => families.includes(entry.id)) ??
      null
    );
  }
  return null;
}

export function matchImportedIngredient(rawName, catalog = getIngredientCatalog()) {
  const query = normalize(cleanText(rawName, LIMITS.name));
  if (!query) return null;

  const exact = catalog.find(
    (product) =>
      normalize(product.name) === query ||
      (product.aliases ?? []).some((alias) => normalize(alias) === query),
  );
  if (exact) return exact;

  // Старые базовые продукты вроде «Помидор» или «Куриная грудка» ищем
  // среди видимых вариантов семейства, чтобы не выбирать скрытый дубль.
  const hiddenReplacement = hiddenBaseReplacement(query, catalog);
  if (hiddenReplacement) return hiddenReplacement;

  const queryTokens = query
    .split(' ')
    .filter((token) => token.length > 1 && !IGNORED_MATCH_TOKENS.has(token));
  if (!queryTokens.length) return null;

  let best = null;

  for (const product of catalog) {
    const haystack = normalize(
      [product.name, ...(product.aliases ?? []), ...(product.tags ?? [])].join(' '),
    );
    const words = haystack
      .split(' ')
      .map(tokenStem)
      .filter((word) => word.length >= 2);
    let matched = 0;
    for (const token of queryTokens) {
      const stem = tokenStem(token);
      if (
        stem.length >= 2 &&
        words.some((word) => word === stem || word.startsWith(stem) || stem.startsWith(word))
      ) {
        matched += 1;
      }
    }

    const score = matched / queryTokens.length;
    if (!best || score > best.score) best = { product, score };
  }

  const minScore =
    queryTokens.length <= 1 ? 0.5 : queryTokens.length === 2 ? 1 : 0.66;
  return best && best.score >= minScore ? best.product : null;
}

function parseDuration(value) {
  if (!value) return null;
  const text = String(value);

  const iso = text.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (iso && (iso[1] || iso[2] || iso[3])) {
    return (Number(iso[1] ?? 0) * 24 * 60) + (Number(iso[2] ?? 0) * 60) + Number(iso[3] ?? 0);
  }

  const hours = text.match(/(\d+)\s*(?:ч|час)/i);
  const minutes = text.match(/(\d+)\s*(?:м|мин)/i);
  if (hours || minutes) {
    return Number(hours?.[1] ?? 0) * 60 + Number(minutes?.[1] ?? 0);
  }

  return null;
}

function parseServings(value) {
  const source = Array.isArray(value) ? value[0] : value;
  const match = String(source ?? '').match(/\d+/);
  const number = match ? Number(match[0]) : 2;
  return Math.min(20, Math.max(1, number));
}

function flattenSteps(value, out = []) {
  if (!value || out.length >= LIMITS.steps) return out;

  if (typeof value === 'string') {
    const cleaned = cleanLine(value);
    if (cleaned) {
      const lines = value
        .split(/\n+/)
        .map(cleanLine)
        .map(stripListMarker)
        .filter(Boolean);
      out.push(...(lines.length ? lines : [cleaned]));
    }
    return out;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      if (out.length >= LIMITS.steps) break;
      flattenSteps(item, out);
    }
    return out;
  }

  if (typeof value === 'object') {
    if (value.text) flattenSteps(value.text, out);
    else if (value.name) flattenSteps(value.name, out);
    else if (value.itemListElement) flattenSteps(value.itemListElement, out);
  }

  return out;
}

function extractNutrition(recipe) {
  const raw = Array.isArray(recipe.nutrition)
    ? recipe.nutrition[0]
    : recipe.nutrition;

  if (!raw || typeof raw !== 'object') return null;

  const perServing = sanitizeNutrition(
    {
      kcal: raw.calories ?? raw.energy,
      protein: raw.proteinContent,
      fat: raw.fatContent,
      carbs: raw.carbohydrateContent,
    },
    { perServing: true },
  );

  if (!perServing) return null;

  return {
    perServing,
    servingWeight: parseServingWeight(raw.servingSize),
  };
}

function guessCategory(text) {
  const value = normalize(text);

  if (/(завтрак|овсян|сырник|омлет|йогурт|тост|блин|каша|мюсли)/.test(value)) {
    return 'breakfast';
  }
  if (/(салат|бутерброд|перекус|закуск|смузи)/.test(value)) return 'snack';
  if (/(суп|паста|ужин|курица|мясо|рыба|запекан|плов|карри|рагу|котлет)/.test(value)) {
    return 'dinner';
  }
  if (/(обед|гарнир|рис|гречк)/.test(value)) return 'lunch';
  return 'dinner';
}

function guessEquipment(text, needsWater) {
  const value = normalize(text);
  const groups = [];

  if (/(духовк|запек|запеч|выпек|духов)/.test(value)) {
    groups.push({
      anyOf: ['oven_gas', 'oven_electric'],
      label: 'Духовка',
    });
  }
  if (/(варить|варите|кипят|обжар|жарь|жарить|туш|сковород|плит)/.test(value)) {
    groups.push({
      anyOf: ['stove_gas', 'stove_electric'],
      label: 'Плита',
    });
  }
  if (/микроволнов/.test(value)) {
    groups.push({ anyOf: ['microwave'], label: 'Микроволновка' });
  }
  if (/мультивар/.test(value)) {
    groups.push({ anyOf: ['multicooker'], label: 'Мультиварка' });
  }
  if (/блендер/.test(value)) {
    groups.push({ anyOf: ['blender'], label: 'Блендер' });
  }
  if (!groups.length && /(кипят|завар|залейте кипятком)/.test(value)) {
    groups.push({
      anyOf: ['kettle', 'stovetop_kettle'],
      label: 'Чайник',
    });
  }
  if (needsWater && !groups.length) {
    groups.push({
      anyOf: ['stove_gas', 'stove_electric'],
      label: 'Плита',
    });
  }

  return groups;
}

function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function per100FromServing(perServing, weight) {
  if (!perServing || !weight || weight <= 0) return null;

  const result = {};
  for (const nutrient of ['kcal', 'protein', 'fat', 'carbs']) {
    const value = Number(perServing[nutrient]);
    if (!Number.isFinite(value)) {
      result[nutrient] = null;
      continue;
    }
    result[nutrient] =
      nutrient === 'kcal'
        ? Math.round((value / weight) * 100)
        : Math.round(((value / weight) * 100) * 10) / 10;
  }

  return sanitizeNutrition(result);
}

function buildDraft(source, catalog) {
  const title = cleanText(source.title, LIMITS.title) || 'Импортированное блюдо';
  const description =
    cleanText(source.description, LIMITS.description) ||
    'Рецепт, импортированный из интернета. Проверьте продукты и шаги.';
  const textForGuessing = [
    title,
    description,
    ...(source.ingredients ?? []).map((item) => item?.name ?? item?.rawName ?? item?.raw ?? ''),
    ...(source.steps ?? []),
  ]
    .join(' ')
    .slice(0, 10_000);

  const category = CATEGORY_BY_ID[source.category]
    ? source.category
    : guessCategory(textForGuessing);
  const needsWater =
    source.needsWater ??
    /(варить|варите|кипят|завар|суп|паст|макарон|рис|греч|круп|тесто)/.test(
      normalize(textForGuessing),
    );

  const parsedIngredients = [];
  const seenMatched = new Set();
  const seenRaw = new Set();
  const ingredientSource = Array.isArray(source.ingredients)
    ? source.ingredients.slice(0, LIMITS.ingredients)
    : [];

  for (const item of ingredientSource) {
    const parsed =
      typeof item === 'string' ? parseIngredientLine(item) : item;
    if (!parsed) continue;

    const rawName = cleanText(parsed.name ?? parsed.rawName ?? parsed.raw, LIMITS.name);
    if (!rawName) continue;

    const product =
      (parsed.id && catalog.find((entry) => entry.id === parsed.id)) ||
      matchImportedIngredient(rawName, catalog);

    if (product) {
      if (seenMatched.has(product.id)) continue;
      seenMatched.add(product.id);
      parsedIngredients.push({
        id: product.id,
        amount: cleanText(parsed.amount, LIMITS.amount) || 'по вкусу',
        rawName,
        matchedName: product.name,
      });
    } else {
      const key = normalize(rawName);
      if (!key || seenRaw.has(key)) continue;
      seenRaw.add(key);
      parsedIngredients.push({
        id: null,
        amount: cleanText(parsed.amount, LIMITS.amount) || 'по вкусу',
        rawName,
        matchedName: '',
      });
    }
  }

  const steps = (source.steps ?? [])
    .map(cleanLine)
    .filter(Boolean)
    .slice(0, LIMITS.steps);

  const servings = parseServings(source.servings);
  const providedServing =
    sanitizeNutrition(
      source.nutritionPerServing ?? source.nutrition?.perServing,
      { perServing: true },
    ) ?? null;
  const providedWeight = (() => {
    const value = Number(source.portionWeight ?? source.nutrition?.servingWeight);
    if (Number.isFinite(value) && value > 0) return value;
    return parseServingWeight(source.portionWeight ?? source.nutrition?.servingWeight);
  })();

  let nutritionPerServing = providedServing;
  let nutritionPer100g = sanitizeNutrition(
    source.nutritionPer100g ?? source.nutrition?.per100g,
  );
  let portionWeight = providedWeight;
  let nutritionSource = providedServing
    ? source.nutritionSource ?? 'manual'
    : source.nutritionSource ?? '';
  let nutritionNote = '';

  if (nutritionPerServing && portionWeight) {
    nutritionPer100g = nutritionPer100g ?? per100FromServing(nutritionPerServing, portionWeight);
    nutritionNote = 'КБЖУ пересчитано из данных сайта.';
  } else if (nutritionPerServing) {
    nutritionNote = 'КБЖУ указано на порцию; вес порции неизвестен.';
  }

  if (!nutritionPerServing && !nutritionPer100g) {
    const estimate = estimateRecipeNutrition(parsedIngredients, catalog, servings);
    if (estimate) {
      nutritionPerServing = estimate.perServing;
      nutritionPer100g = estimate.per100g;
      portionWeight = estimate.portionWeight;
      nutritionSource = 'estimated';
      nutritionNote = estimate.incomplete
        ? 'Примерная оценка: не для всех продуктов известен вес.'
        : 'Примерная оценка по ингредиентам.';
    }
  }

  const image = safeHttpUrl(source.image, { image: true, maxLength: LIMITS.imageUrl });
  const sourceUrl = safeHttpUrl(source.sourceUrl, { maxLength: LIMITS.url });
  const keywords = extractKeywords(source.keywords, 8);
  const author = cleanText(source.author, LIMITS.author);
  const cuisine = cleanText(source.cuisine, LIMITS.cuisine);

  return {
    title,
    sourceType: 'imported',
    emoji: CATEGORY_EMOJI[category] ?? '🍽️',
    category,
    time: Math.min(720, Math.max(1, Number(source.time) || 30)),
    servings,
    difficulty: 'easy',
    description,
    equipment: source.equipment ?? guessEquipment(textForGuessing, needsWater),
    needsWater,
    requiresGas: false,
    requiresElectricity: false,
    ingredients: parsedIngredients,
    steps,
    tips:
      cleanText(source.tips, 500) ||
      'Проверьте количество продуктов и время готовки.',
    tags: [...new Set(['импорт', ...keywords])].slice(0, 8),
    image,
    sourceUrl,
    sourceName: sourceHost(sourceUrl),
    author,
    cuisine,
    storage:
      'В холодильнике до 2 суток. Проверьте сроки для своих продуктов.',
    nutritionPer100g: nutritionPer100g ?? null,
    nutritionPerServing: nutritionPerServing ?? null,
    portionWeight: portionWeight ?? null,
    nutritionSource: nutritionPerServing || nutritionPer100g ? nutritionSource || 'manual' : '',
    nutritionNote,
    unmatched: parsedIngredients
      .filter((item) => !item.id)
      .map((item) => ({ rawName: item.rawName, amount: item.amount })),
  };
}

function draftFromLd(recipe, sourceUrl, catalog) {
  const ingredients = (recipe.recipeIngredient ?? recipe.ingredients ?? [])
    .slice(0, LIMITS.ingredients)
    .map((item) => cleanLine(item));

  const steps = flattenSteps(recipe.recipeInstructions);
  const nutrition = extractNutrition(recipe);

  return buildDraft(
    {
      title: recipe.name ?? recipe.headline,
      description: recipe.description,
      time: parseDuration(
        recipe.totalTime ?? recipe.cookTime ?? recipe.prepTime,
      ),
      servings: parseServings(recipe.recipeYield),
      ingredients,
      steps,
      image: extractImage(recipe.image),
      sourceUrl,
      author: extractAuthor(recipe.author),
      keywords: extractKeywords(recipe.keywords),
      cuisine: recipe.recipeCuisine,
      tips: Array.isArray(recipe.notes) ? recipe.notes.join(' ') : recipe.notes,
      nutrition,
      nutritionSource: nutrition ? 'site' : '',
    },
    catalog,
  );
}

/** Разбирает HTML страницы и достаёт первый рецепт из JSON-LD. */
export function parseRecipeFromHtml(html, sourceUrl = '') {
  assertLength(html, LIMITS.html, 'Страница');
  const objects = parseJsonLdBlocks(String(html ?? ''));
  const recipes = collectByType(objects, 'Recipe');

  if (!recipes.length) {
    throw new Error(
      'В странице не найден JSON-LD с рецептом. Скопируйте текст рецепта и вставьте его в поле «Текст».',
    );
  }

  return draftFromLd(recipes[0], sourceUrl, getIngredientCatalog());
}

function parseNutritionLine(line) {
  const text = String(line ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е');
  if (!/(кбжу|калорийность|пищевая ценность|на порцию)/.test(text)) return null;
  if (!/(ккал|kcal|белк|жир|углевод)/.test(text)) return null;

  const kcal = text.match(/(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal|калори[йя])/i);
  const protein = text.match(/(?:белк[аи]?|белка)\s*[:—-]?\s*(\d+(?:[.,]\d+)?)/i);
  const fat = text.match(/(?:жир[аы]?|жира)\s*[:—-]?\s*(\d+(?:[.,]\d+)?)/i);
  const carbs = text.match(/(?:углевод[аы]?|углеводов)\s*[:—-]?\s*(\d+(?:[.,]\d+)?)/i);

  return sanitizeNutrition(
    {
      kcal: kcal?.[1],
      protein: protein?.[1],
      fat: fat?.[1],
      carbs: carbs?.[1],
    },
    { perServing: true },
  );
}

/** Разбирает простой текст: название, ингредиенты, шаги. */
export function parseRecipeText(text) {
  assertLength(text, LIMITS.text, 'Текст рецепта');
  const raw = normalizeInputText(text).trim();
  if (!raw) throw new Error('Вставьте текст рецепта.');

  if (/^[[{]/.test(raw)) {
    try {
      const parsed = JSON.parse(raw);
      const recipes = collectByType(parsed, 'Recipe');
      if (recipes.length) {
        return draftFromLd(recipes[0], '', getIngredientCatalog());
      }

      // Черновик, сохранённый скриптом scrape-recipe.mjs или экспортом.
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.title &&
        Array.isArray(parsed.ingredients) &&
        Array.isArray(parsed.steps)
      ) {
        return buildDraft(
          {
            ...parsed,
            nutrition: parsed.nutritionPerServing
              ? {
                  perServing: parsed.nutritionPerServing,
                  servingWeight: parsed.portionWeight,
                }
              : null,
          },
          getIngredientCatalog(),
        );
      }
    } catch {
      // Это не JSON — продолжаем разбирать как текст.
    }
  }

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2000);

  let mode = 'head';
  let textNutrition = null;
  const head = [];
  const ingredientLines = [];
  const stepLines = [];

  for (const line of lines) {
    const lower = normalize(line);
    const parsedNutrition = parseNutritionLine(line);
    if (parsedNutrition) {
      textNutrition = parsedNutrition;
      continue;
    }

    if (/^(ингредиент|состав|продукты)/.test(lower)) {
      mode = 'ingredients';
      continue;
    }
    if (/^(приготовлен|способ|шаги|инструкц|процесс)/.test(lower)) {
      mode = 'steps';
      continue;
    }

    if (mode === 'ingredients') ingredientLines.push(line);
    else if (mode === 'steps') stepLines.push(line);
    else head.push(line);
  }

  if (!ingredientLines.length) {
    throw new Error(
      'Не удалось найти ингредиенты. Добавьте раздел «Ингредиенты» и список продуктов.',
    );
  }

  if (!stepLines.length) {
    throw new Error(
      'Не удалось найти шаги. Добавьте раздел «Приготовление» и описание процесса.',
    );
  }

  const title = stripListMarker(head.shift() ?? '') || 'Импортированное блюдо';
  const description = head.join(' ');

  const servingsMatch = raw.match(/(?:на\s+)?(\d+)\s*порц/i);
  const timeMatch = raw.match(/(\d+)\s*(мин|час)/i);
  const time = timeMatch
    ? Number(timeMatch[1]) * (timeMatch[2].toLowerCase().startsWith('час') ? 60 : 1)
    : null;

  const draft = buildDraft(
    {
      title,
      description,
      time: time ?? 30,
      servings: servingsMatch ? Number(servingsMatch[1]) : 2,
      ingredients: ingredientLines.map(stripListMarker),
      steps: stepLines.map(stripListMarker),
      nutrition: textNutrition ? { perServing: textNutrition, servingWeight: null } : null,
      nutritionSource: textNutrition ? 'manual' : '',
    },
    getIngredientCatalog(),
  );

  if (!draft.steps.length) {
    throw new Error('Шаги приготовления пустые.');
  }

  return draft;
}

/** Загружает страницу через пользовательский прокси и разбирает JSON-LD. */
export async function fetchRecipeFromUrl(targetUrl, proxyUrl) {
  const html = await fetchPageThroughProxy(targetUrl, proxyUrl);
  return parseRecipeFromHtml(html, targetUrl);
}

/** Проверяет, что в рецепте есть хотя бы один продукт и один шаг. */
export function validateImportedDraft(draft) {
  if (!draft?.title) return 'У рецепта нет названия.';
  if (!draft.ingredients?.length) return 'У рецепта нет ингредиентов.';
  if (!draft.steps?.length) return 'У рецепта нет шагов приготовления.';
  return '';
}

/** Публичный helper для интерфейса: категория и её эмодзи. */
export function categoryLabel(categoryId) {
  return CATEGORY_BY_ID[categoryId]?.name ?? 'Блюдо';
}

/** Карта продуктов нужна тестам и форме предпросмотра. */
export function importedIngredientMap(customProducts = []) {
  return buildIngredientMap(customProducts);
}
