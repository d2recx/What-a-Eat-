import { CATEGORY_BY_ID } from '../data/ingredients.js';

/**
 * Нормализация поиска: регистр, «ё», диакритика, пунктуация, лишние пробелы.
 * NFD-разложение превращает «й» в «и» + бревис, поэтому запросы
 * «йогурт» и «иогурт» тоже совпадают.
 */
export function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Все слова, по которым ищем продукт. */
function ingredientHaystack(ingredient) {
  const category = CATEGORY_BY_ID[ingredient.category];
  return normalize(
    [
      ingredient.name,
      ...(ingredient.aliases ?? []),
      ...(ingredient.tags ?? []),
      category?.name ?? '',
    ].join(' '),
  );
}

/** Совпадение продукта с поисковым запросом по названию, алиасам и тегам. */
export function matchesQuery(ingredient, query) {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (!tokens.length) return true;

  const haystack = ingredientHaystack(ingredient);
  return tokens.every((token) => haystack.includes(token));
}

/**
 * Чем выше — тем ближе результат к началу названия.
 * Нужен, чтобы «курица» сначала показывала курицу, а не майонез с тегом.
 */
export function matchScore(ingredient, query) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return 0;

  const name = normalize(ingredient.name);
  if (name === normalizedQuery) return 4;
  if (name.startsWith(normalizedQuery)) return 3;

  const aliases = (ingredient.aliases ?? []).map(normalize);
  if (aliases.some((alias) => alias === normalizedQuery)) return 2;
  if (aliases.some((alias) => alias.startsWith(normalizedQuery))) return 1;

  return 0;
}
