import { RECIPES } from '../data/recipes.js';
import { INGREDIENT_BY_ID } from '../data/ingredients.js';
import {
  getAvailableAppliances,
  isWaterAvailable,
} from './constraints.js';

/**
 * Проверка групп оборудования.
 * Внутри группы достаточно одного прибора (anyOf), между группами нужны все.
 */
export function equipmentStatus(recipe, availableAppliances) {
  const groups = (recipe.equipment ?? []).map((group) => ({
    ...group,
    ok: group.anyOf.some((id) => availableAppliances.has(id)),
  }));

  return {
    ok: groups.every((group) => group.ok),
    groups,
  };
}

function toIngredientEntry(ingredient) {
  return {
    ...ingredient,
    meta: INGREDIENT_BY_ID[ingredient.id] ?? {
      id: ingredient.id,
      name: ingredient.id,
      emoji: '•',
      category: 'other',
    },
  };
}

/**
 * Разбор одного рецепта: что есть, чего не хватает, хватает ли приборов и воды.
 */
export function analyzeRecipe(recipe, state, availableAppliances = getAvailableAppliances(state)) {
  const selectedProducts = new Set(state.products);
  const have = [];
  const missing = [];
  const optional = [];

  for (const ingredient of recipe.ingredients) {
    const entry = toIngredientEntry(ingredient);

    if (ingredient.optional) {
      optional.push(entry);
    } else if (ingredient.pantry || selectedProducts.has(ingredient.id)) {
      have.push(entry);
    } else {
      missing.push(entry);
    }
  }

  return {
    recipe,
    have,
    missing,
    optional,
    equipment: equipmentStatus(recipe, availableAppliances),
    waterOk: !recipe.needsWater || isWaterAvailable(state.utilities),
    requiredCount: have.length + missing.length,
  };
}

/**
 * Главный алгоритм подбора.
 * ready — всё есть; almost — не хватает 1–2 обязательных продуктов.
 * Остальные рецепты не показываем, но считаем причины.
 */
export function matchRecipes(state, recipes = RECIPES) {
  const availableAppliances = getAvailableAppliances(state);
  const ready = [];
  const almost = [];
  const hidden = { water: 0, equipment: 0, ingredients: 0 };

  for (const recipe of recipes) {
    if (recipe.needsWater && !isWaterAvailable(state.utilities)) {
      hidden.water += 1;
      continue;
    }

    const equipment = equipmentStatus(recipe, availableAppliances);
    if (!equipment.ok) {
      hidden.equipment += 1;
      continue;
    }

    const analysis = analyzeRecipe(recipe, state, availableAppliances);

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
    hiddenTotal: hidden.water + hidden.equipment + hidden.ingredients,
    availableAppliances,
    total: ready.length + almost.length,
  };
}
