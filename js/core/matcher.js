import { RECIPES } from '../data/recipes.js';
import { buildIngredientMap, hiddenBaseFamilies } from '../data/ingredients.js';
import {
  getAvailableAppliances,
  getWaterSource,
  isGasAvailable,
} from './constraints.js';

function hasRequirement(recipe, key) {
  if (key === 'water') return Boolean(recipe.needsWater || recipe.requires?.water);
  if (key === 'gas') return Boolean(recipe.requiresGas || recipe.requires?.gas);
  if (key === 'electricity') {
    return Boolean(recipe.requiresElectricity || recipe.requires?.electricity);
  }
  return false;
}

/**
 * Проверка групп оборудования.
 * Внутри группы достаточно одного прибора (anyOf), между группами нужны все.
 */
export function equipmentStatus(recipe, availableAppliances) {
  const groups = (recipe.equipment ?? []).map((group) => ({
    ...group,
    ok: (group.anyOf ?? []).some((id) => availableAppliances.has(id)),
  }));

  return {
    ok: groups.every((group) => group.ok),
    groups,
  };
}

function toIngredientEntry(ingredient, ingredientById) {
  return {
    ...ingredient,
    meta: ingredientById[ingredient.id] ?? {
      id: ingredient.id,
      name: ingredient.id,
      emoji: '•',
      category: 'other',
    },
  };
}

/**
 * Ищет выбранный продукт, который закрывает нужный ингредиент.
 * Например, целая курица закрывает грудку, бёдра, крылья и голени.
 */
export function findCoveringProduct(ingredientId, selectedProducts, ingredientById) {
  // Скрытый базовый продукт (например, «Помидор») можно закрыть любым
  // выбранным вариантом из разрешённых семейств: «Томаты черри»,
  // «Томаты розовые» и т. п. Конкретные продукты так не подменяются.
  const families = hiddenBaseFamilies(ingredientId);

  for (const productId of selectedProducts) {
    const product = ingredientById[productId];
    if (!product) continue;

    if (Array.isArray(product.provides) && product.provides.includes(ingredientId)) {
      return product;
    }

    if (
      families.length &&
      product.variationGroup &&
      families.includes(product.variationGroup)
    ) {
      return product;
    }
  }
  return null;
}

/**
 * Разбор одного рецепта: что есть, чего не хватает, хватает ли приборов,
 * воды, газа и электричества.
 */
export function analyzeRecipe(
  recipe,
  state,
  availableAppliances = getAvailableAppliances(state),
  ingredientById = buildIngredientMap(state.customProducts ?? []),
) {
  const selectedProducts = new Set(state.products ?? []);
  const waterSource = getWaterSource(state, ingredientById);
  const have = [];
  const missing = [];
  const optional = [];

  for (const ingredient of recipe.ingredients ?? []) {
    const entry = toIngredientEntry(ingredient, ingredientById);
    const isPantry = Boolean(ingredient.pantry || entry.meta.pantry);

    if (ingredient.optional) {
      optional.push(entry);
    } else if (isPantry || selectedProducts.has(ingredient.id)) {
      have.push(entry);
    } else {
      const cover = findCoveringProduct(
        ingredient.id,
        selectedProducts,
        ingredientById,
      );
      if (cover) {
        have.push({ ...entry, coveredBy: cover });
      } else {
        missing.push(entry);
      }
    }
  }

  const needsWater = hasRequirement(recipe, 'water');
  const waterOk = !needsWater || waterSource !== 'none';
  const gasOk = isGasAvailable(state.utilities);
  const electricityOk = Boolean(state.utilities.electricity);

  return {
    recipe,
    have,
    missing,
    optional,
    equipment: equipmentStatus(recipe, availableAppliances),
    waterOk,
    waterSource,
    conditions: {
      water: {
        required: needsWater,
        ok: waterOk,
        source: waterSource,
      },
      gas: {
        required: hasRequirement(recipe, 'gas'),
        ok: gasOk,
      },
      electricity: {
        required: hasRequirement(recipe, 'electricity'),
        ok: electricityOk,
      },
    },
    requiredCount: have.length + missing.length,
  };
}

/**
 * Главный алгоритм подбора.
 * ready — всё есть; almost — не хватает 1–2 обязательных продуктов.
 * Остальные рецепты не показываем, но считаем причины.
 */
export function matchRecipes(state, options = {}) {
  const ingredientById =
    options.ingredientById ?? buildIngredientMap(state.customProducts ?? []);
  const recipes =
    options.recipes ?? [...RECIPES, ...(state.customRecipes ?? [])];
  const availableAppliances = getAvailableAppliances(state);
  const waterSource = getWaterSource(state, ingredientById);
  const waterAvailable = waterSource !== 'none';
  const gasAvailable = isGasAvailable(state.utilities);
  const electricityAvailable = Boolean(state.utilities.electricity);

  const ready = [];
  const almost = [];
  const hidden = {
    water: 0,
    gas: 0,
    electricity: 0,
    equipment: 0,
    ingredients: 0,
  };

  for (const recipe of recipes) {
    if (hasRequirement(recipe, 'water') && !waterAvailable) {
      hidden.water += 1;
      continue;
    }

    if (hasRequirement(recipe, 'gas') && !gasAvailable) {
      hidden.gas += 1;
      continue;
    }

    if (hasRequirement(recipe, 'electricity') && !electricityAvailable) {
      hidden.electricity += 1;
      continue;
    }

    const equipment = equipmentStatus(recipe, availableAppliances);
    if (!equipment.ok) {
      hidden.equipment += 1;
      continue;
    }

    const analysis = analyzeRecipe(
      recipe,
      state,
      availableAppliances,
      ingredientById,
    );

    if (analysis.missing.length === 0) {
      ready.push(analysis);
    } else if (analysis.missing.length <= 2) {
      almost.push(analysis);
    } else {
      hidden.ingredients += 1;
    }
  }

  ready.sort(
    (a, b) =>
      a.recipe.time - b.recipe.time ||
      a.recipe.title.localeCompare(b.recipe.title, 'ru'),
  );
  almost.sort(
    (a, b) =>
      a.missing.length - b.missing.length ||
      a.recipe.time - b.recipe.time ||
      a.recipe.title.localeCompare(b.recipe.title, 'ru'),
  );

  return {
    ready,
    almost,
    hidden,
    hiddenTotal:
      hidden.water +
      hidden.gas +
      hidden.electricity +
      hidden.equipment +
      hidden.ingredients,
    availableAppliances,
    waterSource,
    total: ready.length + almost.length,
  };
}
