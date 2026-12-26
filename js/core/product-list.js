import {
  buildIngredientMap,
  resolveSelectedProductId,
} from '../data/ingredients.js';

/**
 * Текст выбранных продуктов: по одному названию в строке.
 * Порядок выбора сохраняется, повторы и неизвестные id пропускаются.
 * Старые скрытые id показываются как выбранный видимый вариант.
 */
export function formatSelectedProducts(products, customProducts = []) {
  const catalog = buildIngredientMap(customProducts);
  const seen = new Set();
  const lines = [];

  for (const rawId of products ?? []) {
    const resolved = resolveSelectedProductId(rawId, customProducts);
    const id = resolved ?? rawId;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = String(catalog[id]?.name ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (name) lines.push(name);
  }

  return lines.join('\n');
}
