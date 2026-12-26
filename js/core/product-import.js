/**
 * Импорт продуктов из текста и JSON-LD.
 *
 * Пользователь вставляет список так, как удобно с телефона: строки,
 * нумерацию, маркеры, КБЖУ через запятую. Таблицы не обязательны.
 * Все данные проходят через import-guard.js.
 */

import { CATEGORY_BY_ID, getIngredientCatalog } from '../data/ingredients.js';
import { matchImportedIngredient } from './recipe-import.js';
import { normalize } from './search.js';
import {
  LIMITS,
  assertLength,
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
  extractImage,
  firstText,
  parseJsonLdBlocks,
} from './jsonld.js';

export const PRODUCT_EXAMPLES = [
  {
    id: 1,
    title: 'Простой список',
    text: `Куриная грудка 200 г
Молоко 3,2% 1 л
Сметана 2 ст. л.
Сыр 100 г`,
  },
  {
    id: 2,
    title: 'С КБЖУ на 100 г',
    text: `Куриная грудка: 165 ккал, 31 г белка, 3,6 г жира, 0 г углеводов
Молоко 3,2%: 60 ккал, 3 г белка, 3,2 г жира, 4,7 г углеводов
Сыр: 364 ккал, 25 г белка, 29 г жира, 2 г углеводов`,
  },
  {
    id: 3,
    title: 'Нумерованный список',
    text: `1. Куриная грудка 200 г
2. Молоко 3,2% 1 л
3. Сметана 2 ст. л.
4. Сыр 100 г`,
  },
];

function stripListMarker(line) {
  return line
    .replace(/^[-–—•*·]\s*/, '')
    .replace(/^(?:шаг\s*)?\d+\s*[.):]\s*/i, '')
    .trim();
}

function looksLikeTable(line) {
  const parts = line.split(';').map((part) => part.trim()).filter(Boolean);
  return parts.length >= 5 && parts.slice(1).every((part) => /^\d/.test(part));
}

export function guessProductCategory(name) {
  const value = normalize(name);

  if (/морожен|пельмен|вареник|хинкали|манты|наггетс|заморож|полуфабрикат|картофель фри|рыбные палочки/.test(value)) {
    return 'frozen';
  }
  if (/(молок|кефир|сыр|творог|сметан|йогурт|сливк|яйц|масло сливоч|сгущ|ряженк|айран)/.test(value)) {
    return 'dairy';
  }
  if (/(куриц|кури|мяс|фарш|говяд|свинин|рыб|лосос|тунец|кревет|индейк|сосиск|колбас|бекон|ветчин|сельд|кальмар|минтай|треск)/.test(value)) {
    return 'protein';
  }
  if (/(яблок|банан|апельсин|груш|ягод|клубник|малин|смородин|лимон|фрукт|авокадо|манго|персик|слив|абрикос|киви|виноград|арбуз|дын|гранат)/.test(value)) {
    return 'fruit';
  }
  if (/(рис|греч|макарон|паст|мук|овсян|круп|чечевиц|фасол|нут|кускус|булгур|перлов|манк|киноа|лапш)/.test(value)) {
    return 'grains';
  }
  if (/(хлеб|батон|лаваш|булк|пит[аы]|тортил|багет|баранк|сушк|круассан|печень|пряник|вафл|крекер)/.test(value)) {
    return 'bakery';
  }
  if (/(консерв|тушён|тушен|солен|солён|маринован|оливк|маслин|горошек|варень|джем|повидл)/.test(value)) {
    return 'canned';
  }
  if (/(соус|кетчуп|майонез|горчиц|уксус|бульонн|приправ|специ|соль|перец|масло растит|масло оливк|масло подсолнеч|аджик|хрен|васаби)/.test(value)) {
    return 'sauces';
  }
  if (/(мёд|мед|шоколад|какао|сахар|орех|семеч|семена|изюм|курага|чернослив|финик|сухофрукт|конфет|зефир|пастил|мармелад|халва|кокосов)/.test(value)) {
    return 'sweets';
  }
  if (/(сок|чай|кофе|вода|лимонад|морс|компот|квас|газиров|энергетик|нектар)/.test(value)) {
    return 'drinks';
  }
  return 'veg';
}
function removeNutritionText(line) {
  return line
    .replace(/(?:кбжу|калорийность|пищевая ценность|на\s+100\s*г|на\s+порцию)\s*:?/gi, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*(?:ккал|kcal|калори[йя]|calories?)/gi, ' ')
    .replace(/(\d+(?:[.,]\d+)?)\s*г?\s*(?:белк(?:ов|а|и)?)/gi, ' ')
    .replace(/(?:белк(?:ов|а|и)?)\s*[:—-]?\s*\d+(?:[.,]\d+)?\s*г?/gi, ' ')
    .replace(/(\d+(?:[.,]\d+)?)\s*г?\s*(?:жир(?:ов|а|ы)?)/gi, ' ')
    .replace(/(?:жир(?:ов|а|ы)?)\s*[:—-]?\s*\d+(?:[.,]\d+)?\s*г?/gi, ' ')
    .replace(/(\d+(?:[.,]\d+)?)\s*г?\s*(?:углевод(?:ов|ы|а)?)/gi, ' ')
    .replace(/(?:углевод(?:ов|ы|а)?)\s*[:—-]?\s*\d+(?:[.,]\d+)?\s*г?/gi, ' ');
}

/** Разбирает одну строку продукта. */
export function parseProductLine(rawLine, catalog = getIngredientCatalog()) {
  let line = cleanText(stripHtml(rawLine), 300);
  line = stripListMarker(line);
  if (!line) return null;

  let nutrition = null;
  let working = line;

  // Необязательный табличный формат: «Название; ккал; белки; жиры; углеводы».
  if (looksLikeTable(line)) {
    const parts = line.split(';').map((part) => cleanText(part, 80));
    working = parts[0];
    nutrition = sanitizeNutrition({
      kcal: parts[1],
      protein: parts[2],
      fat: parts[3],
      carbs: parts[4],
    });
  } else {
    const kcal = working.match(
      /(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal|калори[йя]|calories?)/i,
    );
    const protein =
      working.match(/(\d+(?:[.,]\d+)?)\s*г?\s*(?:белк(?:ов|а|и)?)/i) ??
      working.match(/(?:белк(?:ов|а|и)?)\s*[:—-]?\s*(\d+(?:[.,]\d+)?)/i);
    const fat =
      working.match(/(\d+(?:[.,]\d+)?)\s*г?\s*(?:жир(?:ов|а|ы)?)/i) ??
      working.match(/(?:жир(?:ов|а|ы)?)\s*[:—-]?\s*(\d+(?:[.,]\d+)?)/i);
    const carbs =
      working.match(/(\d+(?:[.,]\d+)?)\s*г?\s*(?:углевод(?:ов|ы|а)?)/i) ??
      working.match(/(?:углевод(?:ов|ы|а)?)\s*[:—-]?\s*(\d+(?:[.,]\d+)?)/i);

    nutrition = sanitizeNutrition({
      kcal: kcal?.[1],
      protein: protein?.[1],
      fat: fat?.[1],
      carbs: carbs?.[1],
    });

    working = removeNutritionText(working);
  }

  // Количество и единица: ищем последнее совпадение, чтобы не спутать
  // «Молоко 3,2% 1 л» с процентом жирности.
  const amountRe =
    /(\d+(?:[.,]\d+)?|\d+\/\d+|[½¼¾])\s*(кг|гр|г|мл|л|шт\.?|штук[а-яё]*|ст\.?\s*л\.?|ч\.?\s*л\.?|стакан[а-яё]*|зубчик[а-яё]*|ломтик[а-яё]*|кусоч[а-яё]*|кусок|куска|пучок|пучка|горсть|горсти|щепотк[а-яё]*|упаковк[а-яё]*|пачк[а-яё]*|банк[а-яё]*)/gi;
  const amountMatches = [...working.matchAll(amountRe)];
  let amount = 'по вкусу';

  if (amountMatches.length) {
    const match = amountMatches[amountMatches.length - 1];
    amount = cleanText(match[0], LIMITS.amount);
    working =
      working.slice(0, match.index) +
      ' ' +
      working.slice(match.index + match[0].length);
  } else {
    const leading = working.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/);
    if (leading) {
      amount = leading[1];
      working = leading[2];
    }
  }

  let name = working
    .replace(/^[\s:;,.\-–—]+|[\s:;,.\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!name) return null;
  name = cleanText(name, LIMITS.name);

  const matched = matchImportedIngredient(name, catalog);
  const category = matched?.category ?? guessProductCategory(name);
  const emoji = matched?.emoji ?? CATEGORY_BY_ID[category]?.emoji ?? '🛒';

  return {
    rawName: name,
    name: matched?.name ?? name,
    amount,
    nutrition,
    matchedId: matched?.id ?? null,
    matchedName: matched?.name ?? '',
    category,
    emoji,
    duplicate: false,
  };
}

function splitInputLines(text) {
  const normalized = normalizeInputText(text).trim();
  if (!normalized) throw new Error('Вставьте список продуктов.');

  let lines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 1 && !looksLikeTable(lines[0])) {
    const line = lines[0];

    if (line.includes(';')) {
      lines = line.split(';').map((part) => part.trim()).filter(Boolean);
    } else if (/[•·]/.test(line)) {
      lines = line.split(/[•·]/).map((part) => part.trim()).filter(Boolean);
    } else if (/\s+\d+[.)]\s+/.test(line)) {
      lines = line.split(/\s+(?=\d+[.)]\s+)/).map((part) => part.trim()).filter(Boolean);
    } else {
      throw new Error(
        'Не удалось разделить продукты. Добавьте каждый продукт с новой строки — так безопаснее.',
      );
    }
  } else {
    lines = lines.flatMap((line) => {
      if (looksLikeTable(line)) return [line];
      const parts = line.split(';').map((part) => part.trim()).filter(Boolean);
      return parts.length > 1 ? parts : [line];
    });
  }

  if (lines.length > LIMITS.products) {
    throw new Error(
      `Слишком много продуктов за один раз. Максимум — ${LIMITS.products}.`,
    );
  }

  return lines;
}

/**
 * Разбирает список продуктов.
 * Возвращает { items, warnings }; items можно показать в предпросмотре.
 */
export function parseProductListText(text, catalog = getIngredientCatalog()) {
  assertLength(text, LIMITS.text, 'Список продуктов');

  const lines = splitInputLines(text);
  const items = [];
  const warnings = [];
  const seen = new Set();

  for (const line of lines) {
    const item = parseProductLine(line, catalog);
    if (!item) {
      warnings.push(`Не удалось разобрать строку: «${cleanText(line, 60)}»`);
      continue;
    }

    const key = normalize(item.name);
    if (seen.has(key)) {
      item.duplicate = true;
      warnings.push(`Повтор: «${item.name}»`);
    } else {
      seen.add(key);
    }

    items.push(item);
  }

  if (!items.length) {
    throw new Error(
      'Не удалось найти продукты. Вставьте строки вида «Куриная грудка 200 г».',
    );
  }

  return { items, warnings };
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

/** Разбирает страницу продукта и достаёт schema.org/Product. */
export function parseProductFromHtml(html, sourceUrl = '') {
  assertLength(html, LIMITS.html, 'Страница');

  const objects = parseJsonLdBlocks(String(html ?? ''));
  const products = collectByType(objects, 'Product');
  if (!products.length) {
    throw new Error(
      'В странице не найден JSON-LD с продуктом. Вставьте название, КБЖУ и количество текстом.',
    );
  }

  const product = products[0];
  const name = firstText(product.name, LIMITS.name);
  if (!name) throw new Error('У продукта на странице нет названия.');

  const nutritionRaw = Array.isArray(product.nutrition)
    ? product.nutrition[0]
    : product.nutrition;

  const perServing = sanitizeNutrition(
    {
      kcal: nutritionRaw?.calories ?? nutritionRaw?.energy,
      protein: nutritionRaw?.proteinContent,
      fat: nutritionRaw?.fatContent,
      carbs: nutritionRaw?.carbohydrateContent,
    },
    { perServing: true },
  );
  const servingWeight = parseServingWeight(nutritionRaw?.servingSize);

  let nutrition = null;
  let nutritionNote = '';

  if (perServing && servingWeight) {
    nutrition = per100FromServing(perServing, servingWeight);
    nutritionNote = 'КБЖУ пересчитано на 100 г из данных сайта.';
  } else if (perServing) {
    // Без веса порции нельзя честно пересчитать на 100 г.
    nutritionNote =
      'На сайте КБЖУ указано на порцию без веса. Проверьте значения вручную.';
  }

  const brand = firstText(product.brand?.name ?? product.brand, 80);
  const category = guessProductCategory(name);
  const description = firstText(product.description, LIMITS.description);

  return {
    id: '',
    name,
    emoji: CATEGORY_BY_ID[category]?.emoji ?? '🛒',
    category,
    aliases: brand ? [brand] : [],
    tags: ['импорт'],
    stock: false,
    waterSource: false,
    nutrition,
    nutritionNote,
    brand,
    description:
      description ||
      (brand ? `Продукт бренда ${brand}.` : 'Продукт, импортированный с сайта.'),
    storage: '',
    image: safeHttpUrl(extractImage(product.image), {
      image: true,
      maxLength: LIMITS.imageUrl,
    }),
    sourceUrl: safeHttpUrl(sourceUrl, { maxLength: LIMITS.url }),
  };
}

/** Загружает страницу продукта через пользовательский прокси. */
export async function fetchProductFromUrl(targetUrl, proxyUrl) {
  const html = await fetchPageThroughProxy(targetUrl, proxyUrl);
  return parseProductFromHtml(html, targetUrl);
}
