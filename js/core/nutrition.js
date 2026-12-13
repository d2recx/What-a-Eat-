/**
 * Расчёт пищевой ценности блюда.
 *
 * В рецептах хранится КБЖУ на 100 г готового блюда и вес одной порции.
 * Значения справочные: реальная калорийность зависит от продуктов и способа готовки.
 */

const NUTRIENTS = ['kcal', 'protein', 'fat', 'carbs'];

function round(value, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** КБЖУ одной порции. Возвращает null, если данных о рецепте нет. */
export function nutritionPerPortion(recipe) {
  const per100 = recipe?.nutritionPer100g;
  const portionWeight = Number(recipe?.portionWeight);

  if (!per100 || !Number.isFinite(portionWeight) || portionWeight <= 0) {
    return null;
  }

  const factor = portionWeight / 100;
  const portion = {};

  for (const nutrient of NUTRIENTS) {
    const value = Number(per100[nutrient]);
    if (!Number.isFinite(value)) return null;
    portion[nutrient] = nutrient === 'kcal' ? round(value * factor) : round(value * factor, 1);
  }

  portion.weight = Math.round(portionWeight);
  return portion;
}

/**
 * КБЖУ на 100 г в безопасном виде.
 * У рецептов поле называется nutritionPer100g, у продуктов — nutrition.
 */
export function nutritionPer100(recipe) {
  const per100 = recipe?.nutritionPer100g ?? recipe?.nutrition;
  if (!per100) return null;

  const result = {};
  for (const nutrient of NUTRIENTS) {
    const value = Number(per100[nutrient]);
    if (!Number.isFinite(value)) return null;
    result[nutrient] = nutrient === 'kcal' ? round(value) : round(value, 1);
  }
  return result;
}

/** Короткая строка для карточки: «540 ккал · 21 г белка». */
export function nutritionSummary(recipe) {
  const portion = nutritionPerPortion(recipe);
  if (!portion) return '';

  const protein = Math.round(portion.protein);
  return `${portion.kcal} ккал · ${protein} г белка`;
}

/** Строка для таблицы: «Б 21 г · Ж 12 г · У 48 г». */
export function macrosSummary(nutrition) {
  if (!nutrition) return '';
  return `Б ${nutrition.protein} г · Ж ${nutrition.fat} г · У ${nutrition.carbs} г`;
}
