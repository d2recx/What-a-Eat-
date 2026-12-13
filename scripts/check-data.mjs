import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

import { APPLIANCES, APPLIANCE_BY_ID } from '../js/data/appliances.js';
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  INGREDIENT_BY_ID,
  INGREDIENTS,
  SELECTABLE_INGREDIENTS,
} from '../js/data/ingredients.js';
import {
  RECIPES,
  CATEGORY_META,
  RECIPE_BY_ID,
} from '../js/data/recipes.js';
import {
  DEFAULT_UTILITIES,
  applianceAvailability,
  getAvailableAppliances,
  getWaterSource,
} from '../js/core/constraints.js';
import {
  analyzeRecipe,
  findCoveringProduct,
  matchRecipes,
} from '../js/core/matcher.js';
import { nutritionPer100, nutritionPerPortion } from '../js/core/nutrition.js';
import {
  buildProxyUrl,
  matchImportedIngredient,
  parseIngredientLine,
  parseRecipeFromHtml,
  parseRecipeText,
} from '../js/core/recipe-import.js';
import { normalize, matchesQuery, matchScore } from '../js/core/search.js';
import {
  DEFAULT_STATE,
  LEGACY_STORAGE_KEY,
  PREVIOUS_STORAGE_KEY,
  STORAGE_KEY,
  loadState,
  sanitizeState,
  saveState,
} from '../js/core/storage.js';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  createBackup,
  parseBackup,
} from '../js/core/backup.js';
import { escapeHtml } from '../js/ui/dom.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALL_APPLIANCES = APPLIANCES.map((appliance) => appliance.id);
const ALL_PRODUCTS = SELECTABLE_INGREDIENTS.map((ingredient) => ingredient.id);
const NO_WATER_PRODUCTS = ALL_PRODUCTS.filter(
  (id) => !INGREDIENT_BY_ID[id]?.waterSource,
);
const WATER_RECIPES = RECIPES.filter(
  (recipe) => recipe.needsWater || recipe.requires?.water,
);
const NO_EQUIPMENT_RECIPES = RECIPES.filter(
  (recipe) => (recipe.equipment ?? []).length === 0,
);

function makeState({
  utilities = {},
  appliances = ALL_APPLIANCES,
  products = ALL_PRODUCTS,
  customProducts = [],
  customRecipes = [],
} = {}) {
  return {
    utilities: { ...DEFAULT_UTILITIES, ...utilities },
    appliances,
    products,
    customProducts,
    customRecipes,
    settings: { proxyUrl: '' },
  };
}

let checks = 0;
function check(label, fn) {
  fn();
  checks += 1;
  console.log(`  ✓ ${label}`);
}

function read(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

function idsFrom(html) {
  return new Set(
    [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]),
  );
}

console.log('\nПроверка данных и логики «Что поесть?»');

check('каталог: 9 категорий и не меньше 120 продуктов', () => {
  assert.deepEqual(
    CATEGORIES.map((category) => category.id),
    ['veg', 'fruit', 'protein', 'dairy', 'grains', 'bakery', 'canned', 'grocery', 'drinks'],
  );
  assert.ok(INGREDIENTS.length >= 120, `продуктов: ${INGREDIENTS.length}`);
  assert.equal(
    new Set(INGREDIENTS.map((ingredient) => ingredient.id)).size,
    INGREDIENTS.length,
  );
  assert.equal(
    new Set(INGREDIENTS.map((ingredient) => normalize(ingredient.name))).size,
    INGREDIENTS.length,
  );

  for (const category of CATEGORIES) {
    const count = INGREDIENTS.filter(
      (ingredient) => ingredient.category === category.id,
    ).length;
    assert.ok(count >= 5, `в категории ${category.id} только ${count} продуктов`);
    assert.ok(category.name && category.emoji, `категория ${category.id}`);
  }

  for (const ingredient of INGREDIENTS) {
    assert.ok(ingredient.name && ingredient.emoji, `продукт ${ingredient.id}`);
    assert.ok(
      CATEGORY_BY_ID[ingredient.category],
      `продукт ${ingredient.id}: неизвестная категория`,
    );
    assert.ok(Array.isArray(ingredient.aliases ?? []), `продукт ${ingredient.id}: aliases`);
    assert.ok(Array.isArray(ingredient.tags ?? []), `продукт ${ingredient.id}: tags`);
  }
});

check('каталог: базовая кладовка, запас и заменители воды', () => {
  assert.ok(
    INGREDIENTS.some((ingredient) => ingredient.pantry),
    'нет базовой кладовки',
  );
  assert.ok(
    SELECTABLE_INGREDIENTS.every((ingredient) => !ingredient.pantry),
    'базовая кладовка не должна попадать в выбор',
  );

  const stock = INGREDIENTS.filter((ingredient) => ingredient.stock);
  assert.ok(stock.length >= 15, `продуктов с запасом: ${stock.length}`);

  const waterSources = INGREDIENTS.filter(
    (ingredient) => ingredient.waterSource,
  );
  assert.ok(
    waterSources.some((ingredient) => ingredient.id === 'bottled_water'),
    'бутилированная вода должна заменять воду',
  );
  assert.ok(
    waterSources.every((ingredient) => ingredient.stock),
    'заменитель воды должен быть запасом',
  );
});

check('каталог: 137 продуктов, куриные части и покрытие provides', () => {
  assert.equal(INGREDIENTS.length, 137);
  for (const id of ['chicken_wings', 'chicken_drumstick', 'chicken_leg']) {
    assert.equal(INGREDIENT_BY_ID[id]?.category, 'protein', `${id}: категория`);
  }

  assert.deepEqual(INGREDIENT_BY_ID.chicken_leg.provides, [
    'chicken_thigh',
    'chicken_drumstick',
  ]);
  for (const id of [
    'chicken_fillet',
    'chicken_thigh',
    'chicken_wings',
    'chicken_drumstick',
  ]) {
    assert.ok(
      INGREDIENT_BY_ID.chicken_whole.provides.includes(id),
      `целая курица должна закрывать ${id}`,
    );
  }
});

check('каталог: КБЖУ, описание и хранение у всех продуктов', () => {
  for (const ingredient of INGREDIENTS) {
    const nutrition = ingredient.nutrition;
    assert.ok(nutrition, `${ingredient.id}: нет КБЖУ`);
    for (const key of ['kcal', 'protein', 'fat', 'carbs']) {
      assert.ok(
        Number.isFinite(nutrition[key]) && nutrition[key] >= 0,
        `${ingredient.id}: некорректное ${key}`,
      );
    }
    assert.ok(ingredient.description?.length > 10, `${ingredient.id}: описание`);
    assert.ok(ingredient.storage?.length > 5, `${ingredient.id}: хранение`);

    const per100 = nutritionPer100(ingredient);
    assert.ok(
      per100 && Number.isFinite(per100.kcal),
      `${ingredient.id}: КБЖУ не читается карточкой продукта`,
    );
  }
});

check('поиск: нормализация, ё, синонимы, теги и категории', () => {
  assert.equal(normalize('  Помидоры, ТОМАТЫ!  '), 'помидоры томаты');
  assert.equal(normalize('свёкла'), 'свекла');
  assert.equal(normalize('йогурт'), 'иогурт');

  assert.ok(matchesQuery(INGREDIENT_BY_ID.tomato, 'помидоры'));
  assert.ok(matchesQuery(INGREDIENT_BY_ID.tomato, 'томаты'));
  assert.ok(matchesQuery(INGREDIENT_BY_ID.chicken_fillet, 'курица'));
  assert.ok(matchesQuery(INGREDIENT_BY_ID.bottled_water, 'запас воды'));
  assert.ok(matchesQuery(INGREDIENT_BY_ID.tomato, 'овощи'));
  assert.ok(matchesQuery(INGREDIENT_BY_ID.tomato, ''));
  assert.equal(matchesQuery(INGREDIENT_BY_ID.tomato, 'шоколад'), false);

  assert.ok(
    matchScore(INGREDIENT_BY_ID.tomato, 'помидор') >
      matchScore(INGREDIENT_BY_ID.canned_tomato, 'помидор'),
  );
  assert.ok(
    matchScore(INGREDIENT_BY_ID.chicken_fillet, 'курица') >
      matchScore(INGREDIENT_BY_ID.mayonnaise, 'курица'),
  );
});

check('рецепты: 35 блюд, продукты, приборы и шаги корректны', () => {
  assert.equal(RECIPES.length, 35);
  assert.equal(new Set(RECIPES.map((recipe) => recipe.id)).size, RECIPES.length);

  for (const recipe of RECIPES) {
    assert.ok(recipe.title && recipe.description, `${recipe.id}: заголовок/описание`);
    assert.ok(recipe.time > 0, `${recipe.id}: время`);
    assert.ok(recipe.servings > 0, `${recipe.id}: порции`);
    assert.ok(CATEGORY_META[recipe.category], `${recipe.id}: категория`);
    assert.ok(Array.isArray(recipe.steps) && recipe.steps.length >= 2, `${recipe.id}: шаги`);
    assert.ok(
      Array.isArray(recipe.ingredients) && recipe.ingredients.length >= 2,
      `${recipe.id}: продукты`,
    );
    assert.equal(
      new Set(recipe.ingredients.map((ingredient) => ingredient.id)).size,
      recipe.ingredients.length,
      `${recipe.id}: повторяющиеся продукты`,
    );

    for (const ingredient of recipe.ingredients) {
      assert.ok(
        INGREDIENT_BY_ID[ingredient.id],
        `${recipe.id}: неизвестный продукт ${ingredient.id}`,
      );
      assert.ok(ingredient.amount, `${recipe.id}: количество для ${ingredient.id}`);
    }

    for (const group of recipe.equipment ?? []) {
      assert.ok(group.anyOf.length > 0, `${recipe.id}: пустая группа оборудования`);
      for (const id of group.anyOf) {
        assert.ok(APPLIANCE_BY_ID[id], `${recipe.id}: неизвестный прибор ${id}`);
      }
    }

    assert.ok(recipe.nutritionPer100g, `${recipe.id}: нет КБЖУ`);
    for (const key of ['kcal', 'protein', 'fat', 'carbs']) {
      assert.ok(
        Number.isFinite(recipe.nutritionPer100g[key]),
        `${recipe.id}: некорректное ${key}`,
      );
    }
    assert.ok(recipe.portionWeight > 0, `${recipe.id}: вес порции`);
    assert.ok(recipe.storage?.length > 5, `${recipe.id}: хранение`);
  }

  const used = new Set(
    RECIPES.flatMap((recipe) =>
      (recipe.equipment ?? []).flatMap((group) => group.anyOf),
    ),
  );
  for (const appliance of APPLIANCES) {
    assert.ok(used.has(appliance.id), `прибор ${appliance.id} не используется`);
  }

  assert.ok(WATER_RECIPES.length > 10, 'должны быть блюда с водой');
  assert.ok(NO_EQUIPMENT_RECIPES.length >= 6, 'должны быть блюда без приборов');
});

check('обычный чайник работает только при выбранной и работающей плите', () => {
  const utilities = { ...DEFAULT_UTILITIES };

  assert.equal(
    applianceAvailability('stovetop_kettle', utilities, [
      'stove_gas',
      'stovetop_kettle',
    ]).available,
    true,
  );
  assert.equal(
    applianceAvailability('stovetop_kettle', utilities, [
      'stove_electric',
      'stovetop_kettle',
    ]).available,
    true,
  );

  const withoutStove = applianceAvailability('stovetop_kettle', utilities, [
    'microwave',
  ]);
  assert.equal(withoutStove.available, false);
  assert.match(withoutStove.reason, /плита/i);

  const noGas = applianceAvailability(
    'stovetop_kettle',
    { ...utilities, gas: false },
    ['stove_gas'],
  );
  assert.equal(noGas.available, false);

  for (const recipeId of [
    'oatmeal_banana',
    'couscous_apple',
    'instant_noodle_soup',
  ]) {
    assert.ok(
      RECIPE_BY_ID[recipeId].equipment.some((group) =>
        group.anyOf.includes('stovetop_kettle'),
      ),
      `${recipeId}: обычный чайник не добавлен`,
    );
  }
});

console.log('\nСценарии подбора');

check('все продукты и приборы, все коммуникации → все 35 блюд готовы', () => {
  const result = matchRecipes(makeState());
  assert.equal(result.ready.length, RECIPES.length);
  assert.equal(result.almost.length, 0);
  assert.equal(result.hiddenTotal, 0);
  assert.equal(result.waterSource, 'tap');
});

check('нет воды и нет бутылок → скрыты блюда с варкой', () => {
  const result = matchRecipes(
    makeState({
      utilities: { water: false, waterStock: false },
      products: NO_WATER_PRODUCTS,
    }),
  );

  assert.equal(result.hidden.water, WATER_RECIPES.length);
  assert.equal(result.ready.length, RECIPES.length - WATER_RECIPES.length);
  assert.equal(result.waterSource, 'none');
  assert.ok(
    result.ready.every(
      (item) => !item.recipe.needsWater && !item.recipe.requires?.water,
    ),
  );
});

check('нет воды, но есть запас → все блюда доступны', () => {
  const result = matchRecipes(
    makeState({
      utilities: { water: false, waterStock: true },
      products: NO_WATER_PRODUCTS,
    }),
  );

  assert.equal(result.waterSource, 'stock');
  assert.equal(result.ready.length, RECIPES.length);
  assert.equal(result.hidden.water, 0);
});

check('нет воды, но выбрана бутилированная вода → вода из продуктов', () => {
  const products = [...NO_WATER_PRODUCTS, 'bottled_water'];
  const result = matchRecipes(
    makeState({
      utilities: { water: false, waterStock: false },
      products,
    }),
  );

  assert.equal(result.waterSource, 'product');
  assert.equal(result.ready.length, RECIPES.length);
  assert.equal(result.hidden.water, 0);
});

check('нет электричества → электроприборы недоступны, газовые работают', () => {
  const result = matchRecipes(
    makeState({ utilities: { electricity: false } }),
  );

  const electricOnly = RECIPES.filter((recipe) =>
    (recipe.equipment ?? []).some(
      (group) =>
        group.anyOf.every(
          (id) => APPLIANCE_BY_ID[id]?.energy === 'electric',
        ),
    ),
  );

  assert.ok(electricOnly.length >= 3);
  assert.equal(result.hidden.equipment, electricOnly.length);
  assert.equal(result.ready.length, RECIPES.length - electricOnly.length);
  assert.ok(
    result.ready.every(
      (item) =>
        !(item.recipe.equipment ?? []).some((group) =>
          group.anyOf.every((id) => APPLIANCE_BY_ID[id]?.energy === 'electric'),
        ),
    ),
  );
});

check('нет газа или нет огня → электрические альтернативы сохраняют все блюда', () => {
  const noGas = matchRecipes(makeState({ utilities: { gas: false } }));
  const noIgnition = matchRecipes(
    makeState({ utilities: { gas: true, ignition: false } }),
  );

  assert.equal(noGas.ready.length, RECIPES.length);
  assert.equal(noIgnition.ready.length, RECIPES.length);
  assert.ok(noGas.availableAppliances.has('stove_electric'));
  assert.ok(!noGas.availableAppliances.has('stove_gas'));
});

check('без приборов → только блюда без готовки', () => {
  const result = matchRecipes(makeState({ appliances: [] }));

  assert.equal(result.ready.length, NO_EQUIPMENT_RECIPES.length);
  assert.equal(result.hidden.equipment, RECIPES.length - NO_EQUIPMENT_RECIPES.length);
  assert.deepEqual(
    new Set(result.ready.map((item) => item.recipe.id)),
    new Set(NO_EQUIPMENT_RECIPES.map((recipe) => recipe.id)),
  );
});

check('нет яиц → блюда с яйцами попадают в «не хватает 1–2»', () => {
  const eggRecipes = RECIPES.filter((recipe) =>
    recipe.ingredients.some(
      (ingredient) => ingredient.id === 'eggs' && !ingredient.optional,
    ),
  );
  const result = matchRecipes(
    makeState({ products: ALL_PRODUCTS.filter((id) => id !== 'eggs') }),
  );

  assert.ok(eggRecipes.length >= 5);
  assert.equal(result.ready.length, RECIPES.length - eggRecipes.length);
  assert.equal(result.almost.length, eggRecipes.length);
  assert.ok(result.almost.every((item) => item.missing.length === 1));
});

check('нет яиц и молока → часть блюд требует сразу два продукта', () => {
  const result = matchRecipes(
    makeState({
      products: ALL_PRODUCTS.filter(
        (id) => id !== 'eggs' && id !== 'milk',
      ),
    }),
  );

  assert.ok(result.almost.length > 0);
  assert.ok(result.almost.every((item) => item.missing.length <= 2));
  assert.ok(result.almost.some((item) => item.missing.length === 2));
});

check('пустой холодильник → есть только «почти готовые» или скрытые', () => {
  const result = matchRecipes(makeState({ products: [] }));

  assert.equal(result.ready.length, 0);
  assert.ok(result.almost.length > 0);
  assert.equal(result.total, result.almost.length);
  assert.equal(result.total + result.hiddenTotal, RECIPES.length);
});

check('сортировка: готовые по времени, «почти» по числу недостающих', () => {
  const ready = matchRecipes(makeState()).ready;
  const times = ready.map((item) => item.recipe.time);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));

  const almost = matchRecipes(
    makeState({
      products: ALL_PRODUCTS.filter(
        (id) => !['eggs', 'milk', 'cheese'].includes(id),
      ),
    }),
  ).almost;
  const counts = almost.map((item) => item.missing.length);
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
});

check('целая курица закрывает филе, бёдра, крылья и голени', () => {
  const selected = new Set(['chicken_whole']);
  assert.equal(
    findCoveringProduct('chicken_fillet', selected, INGREDIENT_BY_ID)?.id,
    'chicken_whole',
  );
  assert.equal(
    findCoveringProduct('chicken_drumstick', selected, INGREDIENT_BY_ID)?.id,
    'chicken_whole',
  );
  assert.equal(
    findCoveringProduct('turkey_fillet', selected, INGREDIENT_BY_ID),
    null,
  );

  const state = makeState({
    appliances: ['stove_gas', 'microwave'],
    products: ['chicken_whole', 'potato', 'carrot', 'onion'],
  });
  const analysis = analyzeRecipe(
    RECIPE_BY_ID.chicken_soup,
    state,
    getAvailableAppliances(state),
  );
  const fillet = analysis.have.find((item) => item.id === 'chicken_fillet');
  assert.equal(fillet?.coveredBy?.id, 'chicken_whole');
  assert.ok(!analysis.missing.some((item) => item.id === 'chicken_fillet'));
});

check('КБЖУ считается на одну порцию', () => {
  const portion = nutritionPerPortion(RECIPE_BY_ID.yogurt_bowl);
  assert.equal(portion.weight, 360);
  assert.ok(portion.kcal > 0);
  assert.ok(portion.protein >= 0 && portion.fat >= 0 && portion.carbs >= 0);

  assert.equal(
    nutritionPerPortion({ ...RECIPE_BY_ID.yogurt_bowl, nutritionPer100g: null }),
    null,
  );
  assert.equal(
    nutritionPerPortion({ ...RECIPE_BY_ID.yogurt_bowl, portionWeight: null }),
    null,
  );
});

console.log('\nСвои продукты и блюда');

const customProduct = {
  id: 'custom_product_coconut',
  name: 'Кокосовая стружка',
  emoji: '🥥',
  category: 'grocery',
  aliases: ['кокос'],
  tags: ['десерт'],
  stock: false,
  waterSource: false,
  pantry: false,
  custom: true,
};

const customRecipe = {
  id: 'custom_recipe_coconut',
  title: 'Кокосовый перекус',
  emoji: '🥥',
  category: 'snack',
  time: 3,
  servings: 1,
  difficulty: 'easy',
  description: 'Быстрый перекус из своего продукта.',
  equipment: [],
  needsWater: false,
  requiresGas: false,
  requiresElectricity: false,
  ingredients: [{ id: customProduct.id, amount: '2 ст. л.' }],
  steps: ['Смешайте продукты.'],
  tips: '',
  tags: ['своё'],
  custom: true,
};

check('свой продукт находится поиском и участвует в подборе', () => {
  assert.ok(matchesQuery(customProduct, 'кокос'));
  assert.ok(matchesQuery(customProduct, 'стружка'));
  assert.equal(matchScore(customProduct, 'кокосовая'), 3);

  const result = matchRecipes(
    makeState({
      appliances: [],
      products: [customProduct.id],
      customProducts: [customProduct],
      customRecipes: [customRecipe],
    }),
  );

  assert.ok(
    result.ready.some((item) => item.recipe.id === customRecipe.id),
    'своё блюдо должно быть готово',
  );
});

check('своё блюдо учитывает газ, воду и электричество', () => {
  const gasRecipe = { ...customRecipe, requiresGas: true };
  const noGas = matchRecipes(
    makeState({
      utilities: { gas: false },
      appliances: [],
      products: [customProduct.id],
      customProducts: [customProduct],
      customRecipes: [gasRecipe],
    }),
  );
  assert.equal(noGas.hidden.gas, 1);

  const waterRecipe = { ...customRecipe, needsWater: true };
  const noWater = matchRecipes(
    makeState({
      utilities: { water: false, waterStock: false },
      appliances: [],
      products: [],
      customProducts: [customProduct],
      customRecipes: [waterRecipe],
    }),
  );
  assert.equal(noWater.hidden.water, WATER_RECIPES.length + 1);

  const electricRecipe = { ...customRecipe, requiresElectricity: true };
  const noElectricity = matchRecipes(
    makeState({
      utilities: { electricity: false },
      appliances: [],
      products: [customProduct.id],
      customProducts: [customProduct],
      customRecipes: [electricRecipe],
    }),
  );
  assert.equal(noElectricity.hidden.electricity, 1);
});

check('свой продукт-запас заменяет воду для своего блюда', () => {
  const waterProduct = {
    ...customProduct,
    id: 'custom_product_water_canister',
    name: 'Вода в канистре',
    emoji: '💧',
    stock: true,
    waterSource: true,
  };
  const waterRecipe = {
    ...customRecipe,
    id: 'custom_recipe_water',
    ingredients: [{ id: waterProduct.id, amount: '500 мл' }],
    needsWater: true,
  };
  const state = makeState({
    utilities: { water: false, waterStock: false },
    appliances: [],
    products: [waterProduct.id],
    customProducts: [waterProduct],
    customRecipes: [waterRecipe],
  });

  assert.equal(getWaterSource(state), 'product');
  const result = matchRecipes(state);
  assert.equal(result.waterSource, 'product');
  assert.ok(result.ready.some((item) => item.recipe.id === waterRecipe.id));
});

console.log('\nИмпорт рецептов');

check('импорт: строка ингредиента и поиск продукта', () => {
  const parsed = parseIngredientLine('200 г муки');
  assert.equal(parsed.amount, '200 г');
  assert.equal(parsed.name, 'муки');

  const spoons = parseIngredientLine('2 ст. л. сахара');
  assert.equal(spoons.amount, '2 ст. л.');
  assert.equal(spoons.name, 'сахара');

  assert.equal(parseIngredientLine('соль по вкусу').amount, 'по вкусу');
  assert.equal(matchImportedIngredient('куриная грудка')?.id, 'chicken_fillet');
  assert.equal(matchImportedIngredient('помидоры')?.id, 'tomato');
  assert.equal(matchImportedIngredient('несуществующий продукт'), null);
});

check('импорт: простой текст с ингредиентами и шагами', () => {
  const draft = parseRecipeText(`Сырный суп
Быстрый суп на ужин.
На 2 порции, 30 минут.

Ингредиенты:
- 200 г муки
- 2 яйца
- 100 г несуществующего продукта

Приготовление:
1. Смешайте продукты.
2. Варите 15 минут.`);

  assert.equal(draft.title, 'Сырный суп');
  assert.equal(draft.servings, 2);
  assert.equal(draft.time, 30);
  assert.equal(draft.steps.length, 2);
  assert.ok(draft.ingredients.some((item) => item.id === 'flour'));
  assert.ok(draft.ingredients.some((item) => item.id === 'eggs'));
  assert.equal(draft.unmatched.length, 1);
  assert.match(draft.unmatched[0].rawName, /несуществующ/);
  assert.ok(draft.needsWater);
});

check('импорт: JSON-LD из HTML', () => {
  const html = `<html><head><script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Recipe",
      "name": "Овсянка с бананом",
      "description": "Простой завтрак",
      "totalTime": "PT15M",
      "recipeYield": "2 порции",
      "recipeIngredient": ["60 г овсяных хлопьев", "1 банан", "200 мл молока"],
      "recipeInstructions": [
        {"@type": "HowToStep", "text": "Смешайте хлопья и молоко."},
        {"@type": "HowToStep", "text": "Варите 5 минут, добавьте банан."}
      ]
    }
  </script></head></html>`;

  const draft = parseRecipeFromHtml(html, 'https://example.com/recipe');
  assert.equal(draft.title, 'Овсянка с бананом');
  assert.equal(draft.time, 15);
  assert.equal(draft.servings, 2);
  assert.equal(draft.steps.length, 2);
  assert.equal(draft.sourceUrl, 'https://example.com/recipe');
  assert.equal(draft.ingredients.length, 3);

  assert.throws(
    () => parseRecipeFromHtml('<html><body>без разметки</body></html>'),
    /JSON-LD/,
  );
});

check('импорт: прокси обязателен и собирается из шаблона', () => {
  assert.throws(() => buildProxyUrl('https://example.com/r', ''), /прокси/);
  assert.throws(() => buildProxyUrl('ftp://example.com/r', 'https://p.example'), /http/);

  assert.equal(
    buildProxyUrl(
      'https://example.com/r?a=1',
      'https://proxy.example/?url={url}',
    ),
    'https://proxy.example/?url=https%3A%2F%2Fexample.com%2Fr%3Fa%3D1',
  );

  const generated = buildProxyUrl(
    'https://example.com/r',
    'https://proxy.example/fetch',
  );
  assert.equal(
    generated,
    'https://proxy.example/fetch?url=https%3A%2F%2Fexample.com%2Fr',
  );
});

console.log('\nХранение и резервные копии');

check('sanitizeState отбрасывает мусор и сохраняет корректные данные', () => {
  const state = sanitizeState({
    utilities: { water: false, waterStock: true, gas: 'yes', electricity: true },
    appliances: ['microwave', 'unknown_appliance', 'microwave'],
    products: [customProduct.id, 'unknown_product', 'eggs'],
    customProducts: [
      customProduct,
      { ...customProduct, id: 'custom_product_duplicate' },
      { name: '', category: 'veg' },
      null,
    ],
    customRecipes: [
      customRecipe,
      {
        ...customRecipe,
        id: 'custom_recipe_only_pantry',
        ingredients: [{ id: 'salt', amount: 'по вкусу' }],
      },
      { title: 'Без шагов', ingredients: [{ id: 'eggs' }] },
    ],
  });

  assert.deepEqual(state.appliances, ['microwave']);
  assert.deepEqual(state.products, [customProduct.id, 'eggs']);
  assert.equal(state.customProducts.length, 1);
  assert.equal(state.customProducts[0].name, customProduct.name);
  assert.equal(state.customRecipes.length, 1);
  assert.equal(state.customRecipes[0].title, customRecipe.title);
  assert.equal(state.utilities.waterStock, true);
  assert.equal(state.utilities.gas, true, 'небулево значение должно замениться дефолтом');
  assert.equal(state.utilities.water, false);
});

check('localStorage v3, миграция из v2 и v1, настройки прокси', () => {
  const store = new Map();
  const localStorageMock = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  globalThis.localStorage = localStorageMock;

  try {
    assert.deepEqual(loadState(), DEFAULT_STATE);

    saveState(
      makeState({
        utilities: { water: false, waterStock: true },
        products: [customProduct.id],
        customProducts: [customProduct],
        customRecipes: [customRecipe],
      }),
    );
    assert.ok(store.has(STORAGE_KEY));
    const loaded = loadState();
    assert.equal(loaded.customProducts.length, 1);
    assert.equal(loaded.customRecipes.length, 1);
    assert.equal(loaded.products[0], customProduct.id);

    store.delete(STORAGE_KEY);
    store.set(
      LEGACY_STORAGE_KEY,
      JSON.stringify({
        utilities: { water: true, gas: true, ignition: true, electricity: true },
        appliances: ['microwave'],
        products: ['eggs'],
      }),
    );
    const migrated = loadState();
    assert.deepEqual(migrated.appliances, ['microwave']);
    assert.deepEqual(migrated.products, ['eggs']);
    assert.deepEqual(migrated.customProducts, []);

    store.delete(LEGACY_STORAGE_KEY);
    store.set(
      PREVIOUS_STORAGE_KEY,
      JSON.stringify({
        utilities: { water: true, gas: false, ignition: true, electricity: true },
        appliances: ['stove_electric'],
        products: ['tomato'],
        settings: { proxyUrl: 'https://proxy.example/?url={url}' },
      }),
    );
    const migratedV2 = loadState();
    assert.deepEqual(migratedV2.appliances, ['stove_electric']);
    assert.deepEqual(migratedV2.products, ['tomato']);
    assert.equal(
      migratedV2.settings.proxyUrl,
      'https://proxy.example/?url={url}',
    );

    const unsafe = sanitizeState({ settings: { proxyUrl: 'javascript:alert(1)' } });
    assert.equal(unsafe.settings.proxyUrl, '');

    store.set(STORAGE_KEY, '{битый json');
    assert.deepEqual(loadState(), DEFAULT_STATE);
  } finally {
    delete globalThis.localStorage;
  }
});

check('экспорт и импорт JSON сохраняют свои продукты и блюда', () => {
  const state = makeState({
    products: [customProduct.id],
    customProducts: [customProduct],
    customRecipes: [customRecipe],
  });
  const backup = createBackup(state);

  assert.equal(backup.format, BACKUP_FORMAT);
  assert.equal(backup.version, BACKUP_VERSION);

  const restored = parseBackup(JSON.stringify(backup));
  assert.equal(restored.customProducts.length, 1);
  assert.equal(restored.customRecipes.length, 1);
  assert.deepEqual(restored.products, [customProduct.id]);

  const raw = parseBackup(JSON.stringify(state));
  assert.equal(raw.customProducts.length, 1);

  assert.throws(() => parseBackup('не json'), /JSON/);
  assert.throws(
    () => parseBackup(JSON.stringify({ format: 'unknown', data: state })),
    /формат/,
  );
  assert.throws(
    () =>
      parseBackup(
        JSON.stringify({ format: BACKUP_FORMAT, version: 999, data: state }),
      ),
    /более новой/,
  );
  assert.throws(() => parseBackup(JSON.stringify({ hello: 'world' })), /нет/);
});

check('escapeHtml защищает пользовательские подписи', () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)">'),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
  );
  assert.equal(escapeHtml("' & < >"), '&#39; &amp; &lt; &gt;');
});

console.log('\nPWA, интерфейс и запуск');

check('все PWA-файлы и иконки на месте', () => {
  for (const file of [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'css/styles.css',
    'js/app.js',
    'icons/icon.svg',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/maskable-512.png',
    'icons/apple-touch-icon.png',
    'scripts/serve.mjs',
    'scripts/serve.py',
    'start-windows.cmd',
    'start-unix.sh',
  ]) {
    assert.ok(existsSync(join(root, file)), `нет файла ${file}`);
  }

  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.id, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.ok(manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, icon.src.replace('./', ''))), `нет иконки ${icon.src}`);
  }
});

check('service worker кэширует все ES-модули приложения', () => {
  const sw = read('sw.js');
  assert.match(sw, /const CACHE_NAME = 'what-to-eat-v5'/);
  assert.match(sw, /const IMAGE_CACHE = 'what-to-eat-images-v1'/);
  assert.match(sw, /Promise\.allSettled/);
  assert.match(sw, /request\.destination === 'image'/);

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '3.0.0');

  const modules = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) modules.push(full);
    }
  };
  walk(join(root, 'js'));

  for (const file of modules) {
    const path = `./${relative(root, file).replaceAll('\\', '/')}`;
    assert.ok(sw.includes(`'${path}'`), `service worker не кэширует ${path}`);
  }
});

check('index.html содержит все id, которые ищут модули', () => {
  const html = read('index.html');
  const ids = idsFrom(html);
  const required = [
    'brandBtn',
    'installBtn',
    'myRecipesBtn',
    'dataBtn',
    'resetBtn',
    'lanBanner',
    'lanBannerText',
    'lanBannerHelpBtn',
    'lanBannerClose',
    'waterStockCard',
    'waterStock',
    'ignitionCard',
    'ignition',
    'utilitySummary',
    'applianceGrid',
    'applianceSummary',
    'productSearch',
    'clearSearch',
    'selectedCount',
    'addProductBtn',
    'manageProductsBtn',
    'categoryTabs',
    'catalogCrumb',
    'productGrid',
    'productEmpty',
    'showResultsBtn',
    'productDialog',
    'productDialogContent',
    'resultsSummary',
    'conditionChips',
    'resultsContent',
    'phoneHelpBtn',
    'recipeDialog',
    'recipeDialogContent',
    'appDialog',
    'appDialogContent',
    'installDialog',
    'installDialogContent',
    'toast',
  ];

  for (const id of required) {
    assert.ok(ids.has(id), `в index.html нет #${id}`);
  }

  assert.match(html, /src="\.\/js\/app\.js"/);
  assert.match(html, /href="\.\/manifest\.webmanifest"/);
});

check('package.json запускает локальный сервер на Node.js', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.scripts.start, /node scripts\/serve\.mjs/);
  assert.ok(pkg.scripts.check);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

check('серверы используют порт 8080 и слушают локальную сеть', () => {
  const nodeServer = read('scripts/serve.mjs');
  const pythonServer = read('scripts/serve.py');

  assert.match(nodeServer, /const DEFAULT_PORT = 8080/);
  assert.match(nodeServer, /const HOST = '0\.0\.0\.0'/);
  assert.match(nodeServer, /http:\/\/localhost:\$\{port\}/);
  assert.match(nodeServer, /--no-open/);
  assert.match(pythonServer, /DEFAULT_PORT = 8080/);
  assert.match(pythonServer, /HOST = "0\.0\.0\.0"/);
  assert.match(pythonServer, /--no-open/);
});

assert.ok(CATEGORY_BY_ID.veg);
assert.ok(APPLIANCES.length >= 8);

console.log(`\nГотово: ${checks} проверок пройдено.\n`);
