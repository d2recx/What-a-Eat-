/**
 * Расчёт пищевой ценности блюда.
 *
 * Поддерживаются два источника:
 * - nutritionPer100g + portionWeight — КБЖУ на 100 г готового блюда;
 * - nutritionPerServing — КБЖУ на одну порцию (так часто отдают сайты).
 *
 * Если данных нет, рецепт может получить примерную оценку по ингредиентам.
 * Любая оценка помечается как «примерно» и не выдаётся за точное значение.
 */

const NUTRIENTS = ['kcal', 'protein', 'fat', 'carbs'];

function round(value, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function readNutrients(raw, factor = 1) {
  if (!raw || typeof raw !== 'object') return null;

  let hasValue = false;
  const result = {};

  for (const nutrient of NUTRIENTS) {
    const value = numberOrNull(raw[nutrient]);
    if (value === null) {
      result[nutrient] = null;
      continue;
    }

    hasValue = true;
    result[nutrient] =
      nutrient === 'kcal' ? round(value * factor) : round(value * factor, 1);
  }

  return hasValue ? result : null;
}

/** КБЖУ одной порции. Возвращает null, если данных о рецепте нет. */
export function nutritionPerPortion(recipe) {
  const direct = recipe?.nutritionPerServing;
  if (direct && typeof direct === 'object') {
    const portion = readNutrients(direct);
    if (portion) {
      const weight = numberOrNull(recipe?.portionWeight);
      if (weight) portion.weight = Math.round(weight);
      portion.source = recipe?.nutritionSource ?? 'manual';
      return portion;
    }
  }

  const per100 = recipe?.nutritionPer100g;
  const portionWeight = numberOrNull(recipe?.portionWeight);

  if (!per100 || !portionWeight || portionWeight <= 0) return null;

  const factor = portionWeight / 100;
  const portion = readNutrients(per100, factor);
  if (!portion) return null;

  portion.weight = Math.round(portionWeight);
  portion.source = recipe?.nutritionSource ?? 'manual';
  return portion;
}

/**
 * КБЖУ на 100 г в безопасном виде.
 * У рецептов поле называется nutritionPer100g, у продуктов — nutrition.
 */
export function nutritionPer100(item) {
  const per100 = item?.nutritionPer100g ?? item?.nutrition;
  if (per100) return readNutrients(per100);

  // Продукт или рецепт, где сайт дал КБЖУ на порцию с известным весом.
  const perServing = item?.nutritionPerServing;
  const weight = numberOrNull(item?.portionWeight ?? item?.servingWeight);
  if (perServing && weight) {
    return readNutrients(perServing, 100 / weight);
  }

  return null;
}

/** Короткая строка для карточки: «540 ккал · 21 г белка». */
export function nutritionSummary(recipe) {
  const portion = nutritionPerPortion(recipe);
  if (!portion || portion.kcal === null) return '';

  const protein =
    portion.protein === null ? null : Math.round(portion.protein);
  return `${portion.kcal} ккал${protein === null ? '' : ` · ${protein} г белка`}`;
}

/** Строка для таблицы: «Б 21 г · Ж 12 г · У 48 г». */
export function macrosSummary(nutrition) {
  if (!nutrition) return '';

  const value = (nutrient) =>
    nutrition[nutrient] === null || nutrition[nutrient] === undefined
      ? '—'
      : `${nutrition[nutrient]} г`;

  return `Б ${value('protein')} · Ж ${value('fat')} · У ${value('carbs')}`;
}

/** Подпись источника КБЖУ для интерфейса. */
export function nutritionSourceLabel(source) {
  if (source === 'site') return 'КБЖУ с сайта';
  if (source === 'estimated') return 'Примерный расчёт по ингредиентам';
  if (source === 'manual') return 'КБЖУ указано вручную';
  return '';
}

/** Переводит количество из рецепта в граммы. Возвращает null, если вес неизвестен. */
export function parseAmountGrams(amount, product = {}) {
  const text = String(amount ?? '')
    .toLowerCase()
    .replace(/\u00a0/g, ' ')
    .replace(/,/g, '.')
    .trim();

  if (!text) return null;
  if (/(по\s+вкусу|немного|сколько\s+нужно|для\s+подачи)/.test(text)) {
    return null;
  }

  const fractionMatch = text.match(/^(\d+)\s*\/\s*(\d+)/);
  let value = null;
  let rest = text;

  if (fractionMatch) {
    const denominator = Number(fractionMatch[2]);
    value = denominator ? Number(fractionMatch[1]) / denominator : null;
    rest = text.slice(fractionMatch[0].length).trim();
  } else {
    const numberMatch = text.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
    if (numberMatch) {
      value = Number(numberMatch[1]);
      rest = numberMatch[2].trim();
    } else {
      const symbols = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
      const symbol = text[0];
      if (symbols[symbol]) {
        value = symbols[symbol];
        rest = text.slice(1).trim();
      }
    }
  }

  const gramsPerMl = numberOrNull(product.gramsPerMl) ?? 1;
  const pieceWeight = numberOrNull(product.pieceWeight);
  const tablespoonGrams =
    numberOrNull(product.tablespoonGrams) ?? (gramsPerMl !== 1 ? 15 * gramsPerMl : 15);
  const teaspoonGrams =
    numberOrNull(product.teaspoonGrams) ?? (gramsPerMl !== 1 ? 5 * gramsPerMl : 5);
  const cupGrams =
    numberOrNull(product.cupGrams) ?? (gramsPerMl !== 1 ? 200 * gramsPerMl : 200);
  const packageWeight = numberOrNull(product.packageWeight);

  const unitGrams = (unit) => {
    const key = unit.replace(/\./g, '').replace(/\s+/g, ' ').trim();
    if (/^(кг|kg)$/.test(key)) return 1000;
    if (/^(гр|г|g)$/.test(key)) return 1;
    if (/^(мл|ml)$/.test(key)) return gramsPerMl;
    if (/^(л|l)$/.test(key)) return 1000 * gramsPerMl;
    if (/^(шт|штук|штука|штуки|штучек)$/.test(key)) return pieceWeight;
    if (/^(ст л|столовая|столовые|столовых|ложка|ложки|ложек)$/.test(key)) {
      return tablespoonGrams;
    }
    if (/^(ч л|чайная|чайные|чайных)$/.test(key)) return teaspoonGrams;
    if (/^(стакан|стакана|стаканов)$/.test(key)) return cupGrams;
    if (/^(зубчик|зубчика|зубчиков)$/.test(key)) return pieceWeight ?? 4;
    if (/^(ломтик|ломтика|ломтиков|кусок|куска|кусочков|кусочек)$/.test(key)) {
      return pieceWeight ?? 30;
    }
    if (/^(пучок|пучка|пучков)$/.test(key)) return pieceWeight ?? 30;
    if (/^(горсть|горсти|горстей)$/.test(key)) return pieceWeight ?? 30;
    if (/^(щепотка|щепотки|щепоток)$/.test(key)) return 1;
    if (/^(упаковка|упаковки|пачка|пачки|банка|банки)$/.test(key)) {
      return packageWeight;
    }
    return null;
  };

  if (value === null) {
    if (/^(пучок|пучка|пучков)$/.test(rest)) return 30;
    if (/^(горсть|горсти|горстей)$/.test(rest)) return 30;
    if (/^(зубчик|зубчика|зубчиков)$/.test(rest)) return pieceWeight ?? 4;
    if (/^(ломтик|ломтика|ломтиков|кусок|куска)$/.test(rest)) {
      return pieceWeight ?? 30;
    }
    if (/^(щепотка|щепотки)$/.test(rest)) return 1;
    return null;
  }

  if (!rest) {
    // «2 яйца» без единицы: если известен вес штуки — считаем штуками,
    // иначе большое число считаем граммами.
    if (pieceWeight && value < 10) return round(value * pieceWeight, 1);
    if (value >= 10) return round(value, 1);
    return null;
  }

  const unitMatch = rest.match(
    /^(ст\.?\s*л\.?|ч\.?\s*л\.?|кг|kg|гр|г|g|мл|ml|л|l|шт\.?|штук[а-яё]*|стакан[а-яё]*|зубчик[а-яё]*|ломтик[а-яё]*|кусоч[а-яё]*|кусок|куска|пучок|пучка|пучков|горсть|горсти|горстей|щепотк[а-яё]*|упаковк[а-яё]*|пачк[а-яё]*|банк[а-яё]*)/,
  );

  if (!unitMatch) {
    if (pieceWeight && value < 10) return round(value * pieceWeight, 1);
    if (value >= 10) return round(value, 1);
    return null;
  }

  const unit = unitMatch[1].replace(/\s+/g, ' ').trim();
  const factor = unitGrams(unit);
  if (!factor) return null;

  return round(value * factor, 1);
}

/**
 * Примерная оценка КБЖУ по ингредиентам.
 *
 * Возвращает null, если известно меньше половины веса или нет ни одного
 * продукта с КБЖУ. Иначе возвращает объект с пометкой coverage.
 */
export function estimateRecipeNutrition(ingredients, catalog, servings = 2) {
  const byId = new Map((catalog ?? []).map((product) => [product.id, product]));
  const servingsCount = Number(servings) > 0 ? Number(servings) : 1;

  const totals = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  const knownNutrients = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  let totalWeight = 0;
  let knownProducts = 0;
  let unknownProducts = 0;

  for (const ingredient of ingredients ?? []) {
    const product = byId.get(ingredient.id);
    if (!product) {
      unknownProducts += 1;
      continue;
    }

    const nutrition = product.nutrition;
    const grams = parseAmountGrams(ingredient.amount, product);

    if (!nutrition || grams === null) {
      // Соль, масло и специи часто указывают «по вкусу» — не портим оценку.
      if (!product.pantry) unknownProducts += 1;
      continue;
    }

    totalWeight += grams;
    knownProducts += 1;

    for (const nutrient of NUTRIENTS) {
      const value = numberOrNull(nutrition[nutrient]);
      if (value === null) continue;
      totals[nutrient] += (value * grams) / 100;
      knownNutrients[nutrient] += 1;
    }
  }

  if (!knownProducts || totalWeight < 30) return null;

  const coverage = knownProducts / (knownProducts + unknownProducts);
  if (coverage < 0.5) return null;

  const perServing = {};
  const per100g = {};

  for (const nutrient of NUTRIENTS) {
    const hasValue = knownNutrients[nutrient] > 0;
    perServing[nutrient] = hasValue
      ? nutrient === 'kcal'
        ? round(totals[nutrient] / servingsCount)
        : round(totals[nutrient] / servingsCount, 1)
      : null;
    per100g[nutrient] = hasValue
      ? nutrient === 'kcal'
        ? round((totals[nutrient] / totalWeight) * 100)
        : round((totals[nutrient] / totalWeight) * 100, 1)
      : null;
  }

  return {
    perServing,
    per100g,
    portionWeight: round(totalWeight / servingsCount, 1),
    coverage,
    missingProducts: unknownProducts,
    incomplete: coverage < 0.8 || unknownProducts > 0,
  };
}
