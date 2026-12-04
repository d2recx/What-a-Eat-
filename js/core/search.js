/** Нормализация поиска: регистр, «ё», лишние пробелы. */
export function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Совпадение продукта с поисковым запросом по названию и алиасам. */
export function matchesQuery(ingredient, query) {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (!tokens.length) return true;

  const haystack = normalize(
    [ingredient.name, ...(ingredient.aliases ?? [])].join(' '),
  );

  return tokens.every((token) => haystack.includes(token));
}
