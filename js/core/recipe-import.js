/**
 * Импорт рецептов из JSON-LD и простого текста.
 *
 * Модуль не ходит в интернет сам по себе: ссылку загружает браузер через
 * прокси, который пользователь указал в настройках. Публичные CORS-прокси
 * не используются.
 */

import {
  CATEGORY_BY_ID,
  buildIngredientMap,
  getIngredientCatalog,
} from '../data/ingredients.js';
import { normalize } from './search.js';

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
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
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
export function matchImportedIngredient(rawName, catalog = getIngredientCatalog()) {
  const query = normalize(rawName);
  if (!query) return null;

  const exact = catalog.find(
    (product) =>
      normalize(product.name) === query ||
      (product.aliases ?? []).some((alias) => normalize(alias) === query),
  );
  if (exact) return exact;

  const queryTokens = query
    .split(' ')
    .filter((token) => token.length > 1 && !IGNORED_MATCH_TOKENS.has(token));
  if (!queryTokens.length) return null;

  let best = null;

  for (const product of catalog) {
    const haystack = normalize(
      [product.name, ...(product.aliases ?? []), ...(product.tags ?? [])].join(' '),
    );
    const words = haystack.split(' ').map(tokenStem).filter(Boolean);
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

  return best && best.score >= 0.5 ? best.product : null;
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

function collectRecipes(node, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectRecipes(item, out);
    return out;
  }
  if (typeof node !== 'object') return out;

  const type = node['@type'];
  const isRecipe = Array.isArray(type) ? type.includes('Recipe') : type === 'Recipe';
  if (isRecipe) out.push(node);
  else {
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') collectRecipes(value, out);
    }
  }
  return out;
}

function parseJsonLdBlocks(html) {
  const blocks = [];
  const scriptRe =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = scriptRe.exec(html))) blocks.push(match[1]);

  const trimmed = html.trim();
  if (!blocks.length && /^[[{]/.test(trimmed)) blocks.push(trimmed);

  const objects = [];
  for (const block of blocks) {
    try {
      objects.push(JSON.parse(block.trim()));
    } catch {
      // Некорректный JSON-LD пропускаем: в странице может быть несколько блоков.
    }
  }
  return objects;
}

function flattenSteps(value, out = []) {
  if (!value) return out;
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
    for (const item of value) flattenSteps(item, out);
    return out;
  }
  if (typeof value === 'object') {
    if (value.text) flattenSteps(value.text, out);
    else if (value.name) flattenSteps(value.name, out);
    else if (value.itemListElement) flattenSteps(value.itemListElement, out);
  }
  return out;
}

function extractImage(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return extractImage(value[0]);
  if (typeof value === 'object') return extractImage(value.url ?? value.contentUrl);
  return '';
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

function buildDraft(source, catalog) {
  const title = cleanLine(source.title) || 'Импортированное блюдо';
  const description =
    cleanLine(source.description) ||
    'Рецепт, импортированный из интернета. Проверьте продукты и шаги.';
  const textForGuessing = [
    title,
    description,
    ...(source.ingredients ?? []).map((item) => item.name ?? item.raw ?? ''),
    ...(source.steps ?? []),
  ].join(' ');

  const category = source.category ?? guessCategory(textForGuessing);
  const needsWater =
    source.needsWater ??
    /(варить|варите|кипят|завар|суп|паст|макарон|рис|греч|круп|тесто)/.test(
      normalize(textForGuessing),
    );

  const parsedIngredients = [];
  const seenMatched = new Set();
  const seenRaw = new Set();

  for (const item of source.ingredients ?? []) {
    const parsed =
      typeof item === 'string' ? parseIngredientLine(item) : item;
    if (!parsed) continue;

    const product = matchImportedIngredient(parsed.name, catalog);
    const rawName = cleanLine(parsed.name);

    if (product) {
      if (seenMatched.has(product.id)) continue;
      seenMatched.add(product.id);
      parsedIngredients.push({
        id: product.id,
        amount: parsed.amount || 'по вкусу',
        rawName,
        matchedName: product.name,
      });
    } else {
      const key = normalize(rawName);
      if (!key || seenRaw.has(key)) continue;
      seenRaw.add(key);
      parsedIngredients.push({
        id: null,
        amount: parsed.amount || 'по вкусу',
        rawName,
        matchedName: '',
      });
    }
  }

  const steps = (source.steps ?? []).map(cleanLine).filter(Boolean);

  return {
    title,
    emoji: CATEGORY_EMOJI[category] ?? '🍽️',
    category,
    time: Math.min(720, Math.max(1, source.time ?? 30)),
    servings: source.servings ?? 2,
    difficulty: 'easy',
    description,
    equipment: source.equipment ?? guessEquipment(textForGuessing, needsWater),
    needsWater,
    requiresGas: false,
    requiresElectricity: false,
    ingredients: parsedIngredients,
    steps,
    tips: cleanLine(source.tips) || 'Проверьте количество продуктов и время готовки.',
    tags: ['импорт'],
    image: source.image ?? '',
    sourceUrl: source.sourceUrl ?? '',
    storage:
      'В холодильнике до 2 суток. Проверьте сроки для своих продуктов.',
    nutritionPer100g: null,
    portionWeight: null,
    unmatched: parsedIngredients
      .filter((item) => !item.id)
      .map((item) => ({ rawName: item.rawName, amount: item.amount })),
  };
}

function draftFromLd(recipe, sourceUrl, catalog) {
  const ingredients = (recipe.recipeIngredient ?? recipe.ingredients ?? []).map(
    (item) => cleanLine(item),
  );
  const steps = flattenSteps(recipe.recipeInstructions);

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
      tips: Array.isArray(recipe.notes) ? recipe.notes.join(' ') : recipe.notes,
    },
    catalog,
  );
}

/** Разбирает HTML страницы и достаёт первый рецепт из JSON-LD. */
export function parseRecipeFromHtml(html, sourceUrl = '') {
  const objects = parseJsonLdBlocks(String(html ?? ''));
  const recipes = objects.flatMap((object) => collectRecipes(object));

  if (!recipes.length) {
    throw new Error(
      'В странице не найден JSON-LD с рецептом. Скопируйте текст рецепта и вставьте его в поле «Текст».',
    );
  }

  return draftFromLd(recipes[0], sourceUrl, getIngredientCatalog());
}

/** Разбирает простой текст: название, ингредиенты, шаги. */
export function parseRecipeText(text) {
  const raw = String(text ?? '').trim();
  if (!raw) throw new Error('Вставьте текст рецепта.');

  if (/^[[{]/.test(raw)) {
    try {
      const parsed = JSON.parse(raw);
      const recipes = collectRecipes(parsed);
      if (recipes.length) {
        return draftFromLd(recipes[0], '', getIngredientCatalog());
      }

      // Черновик, сохранённый скриптом scrape-recipe.mjs.
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.title &&
        Array.isArray(parsed.ingredients) &&
        Array.isArray(parsed.steps)
      ) {
        return {
          ...parsed,
          unmatched:
            parsed.unmatched ??
            parsed.ingredients
              .filter((item) => !item.id)
              .map((item) => ({
                rawName: item.rawName || item.name || '',
                amount: item.amount || 'по вкусу',
              })),
        };
      }
    } catch {
      // Это не JSON — продолжаем разбирать как текст.
    }
  }

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let mode = 'head';
  const head = [];
  const ingredientLines = [];
  const stepLines = [];

  for (const line of lines) {
    const lower = normalize(line);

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
    },
    getIngredientCatalog(),
  );

  if (!draft.steps.length) {
    throw new Error('Шаги приготовления пустые.');
  }

  return draft;
}

/** Собирает адрес запроса через прокси пользователя. */
export function buildProxyUrl(targetUrl, proxyUrl) {
  if (!/^https?:\/\//i.test(targetUrl)) {
    throw new Error('Ссылка должна начинаться с http:// или https://');
  }
  if (!proxyUrl.trim()) {
    throw new Error(
      'Для импорта по ссылке укажите свой CORS-прокси в настройках. Публичные прокси мы не используем.',
    );
  }

  if (proxyUrl.includes('{url}')) {
    return proxyUrl.replaceAll('{url}', encodeURIComponent(targetUrl));
  }

  const url = new URL(proxyUrl);
  url.searchParams.set('url', targetUrl);
  return url.toString();
}

/** Загружает страницу через пользовательский прокси и разбирает JSON-LD. */
export async function fetchRecipeFromUrl(targetUrl, proxyUrl) {
  const requestUrl = buildProxyUrl(targetUrl, proxyUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(requestUrl, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });

    if (!response.ok) {
      throw new Error(`Прокси ответил ошибкой ${response.status}.`);
    }

    const html = await response.text();
    return parseRecipeFromHtml(html, targetUrl);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Сайт не ответил за 20 секунд. Попробуйте ещё раз.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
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
