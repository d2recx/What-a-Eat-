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
  getIngredientCatalog,
  getSelectableIngredients,
  hiddenBaseFamilies,
  isHiddenBaseProduct,
  resolveHiddenProduct,
  resolveSelectedProductId,
} from '../js/data/ingredients.js';
import { HIDDEN_BASE_PRODUCTS } from '../js/data/product-aliases.js';
import { productEmoji, recipeEmoji } from '../js/data/emoji.js';
import {
  inferRecipeSourceType,
  recipeSourceInfo,
} from '../js/core/recipe-source.js';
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
import {
  PRODUCT_EXAMPLES,
  guessProductCategory,
  parseProductFromHtml,
  parseProductLine,
  parseProductListText,
} from '../js/core/product-import.js';
import { formatSelectedProducts } from '../js/core/product-list.js';
import {
  LIMITS,
  parseServingWeight,
  safeHttpUrl,
  sanitizeNutrition,
} from '../js/core/import-guard.js';
import {
  buildRecipeShare,
  createRecipeLink,
  decodeRecipeLink,
  importRecipeShare,
  parseRecipeShare,
} from '../js/core/share.js';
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
import { escapeHtml, imageMarkup } from '../js/ui/dom.js';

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
const pendingChecks = [];
function check(label, fn) {
  const result = fn();
  checks += 1;
  if (result && typeof result.then === 'function') {
    pendingChecks.push(
      result.then(() => console.log(`  ✓ ${label}`)),
    );
  } else {
    console.log(`  ✓ ${label}`);
  }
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

check('каталог: 11 категорий и не меньше 120 продуктов', () => {
  assert.deepEqual(
    CATEGORIES.map((category) => category.id),
    [
      'veg',
      'fruit',
      'protein',
      'dairy',
      'grains',
      'bakery',
      'canned',
      'sauces',
      'sweets',
      'drinks',
      'frozen',
    ],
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

check('каталог: расширенный каталог, куриные части и покрытие provides', () => {
  assert.ok(INGREDIENTS.length >= 800, `продуктов: ${INGREDIENTS.length}`);
  assert.ok(
    INGREDIENTS.length + RECIPES.length >= 1000,
    `всего позиций: ${INGREDIENTS.length + RECIPES.length}`,
  );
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

check('каталог v3.4: 11 категорий, скрытые базовые дубли и семейства', () => {
  const hiddenIds = Object.keys(HIDDEN_BASE_PRODUCTS).sort();
  const actualHidden = INGREDIENTS.filter((ingredient) =>
    isHiddenBaseProduct(ingredient.id),
  )
    .map((ingredient) => ingredient.id)
    .sort();

  assert.deepEqual(actualHidden, hiddenIds, 'скрытые id должны совпадать со списком');
  assert.equal(hiddenIds.length, 69);
  assert.equal(INGREDIENTS.length, 896);
  assert.equal(SELECTABLE_INGREDIENTS.length, 822);
  assert.equal(getIngredientCatalog().length, 827);

  for (const id of hiddenIds) {
    const hidden = INGREDIENT_BY_ID[id];
    assert.ok(hidden, `${id}: скрытый базовый продукт потерян`);
    assert.ok(isHiddenBaseProduct(id), `${id}: должен считаться скрытым`);

    const families = hiddenBaseFamilies(id);
    assert.ok(families.length >= 1, `${id}: не заданы семейства замены`);
    for (const family of families) {
      assert.ok(
        SELECTABLE_INGREDIENTS.some(
          (product) => product.variationGroup === family,
        ),
        `${id}: семейство ${family} не найдено среди выбираемых продуктов`,
      );
    }

    const resolved = resolveHiddenProduct(id);
    assert.ok(resolved, `${id}: не найден видимый вариант`);
    assert.equal(isHiddenBaseProduct(resolved.id), false);
    assert.ok(
      families.includes(resolved.variationGroup),
      `${id}: замена не из разрешённого семейства`,
    );
    assert.equal(resolveSelectedProductId(id), resolved.id);
  }

  assert.ok(
    SELECTABLE_INGREDIENTS.every((product) => !isHiddenBaseProduct(product.id)),
    'скрытые дубли не должны попадать в выбор',
  );
  assert.ok(
    getIngredientCatalog().every((product) => !isHiddenBaseProduct(product.id)),
    'скрытые дубли не должны попадать в каталог',
  );
  assert.equal(
    resolveSelectedProductId('tomato').startsWith('x_'),
    true,
  );
  assert.equal(resolveSelectedProductId('eggs'), 'eggs');
  assert.equal(resolveSelectedProductId('unknown_product'), 'unknown_product');
});

check('подбор закрывает скрытые базовые продукты семействами, но не чужими', () => {
  const tomato = resolveHiddenProduct('tomato');
  assert.equal(tomato.variationGroup, 'veg_tomatoes');
  assert.equal(
    findCoveringProduct('tomato', new Set([tomato.id]), INGREDIENT_BY_ID)?.id,
    tomato.id,
  );
  assert.equal(
    findCoveringProduct('tomato', new Set(['eggs']), INGREDIENT_BY_ID),
    null,
  );

  const chicken = resolveHiddenProduct('chicken_fillet');
  assert.equal(chicken.variationGroup, 'protein_chicken_breast');
  assert.equal(
    findCoveringProduct('chicken_fillet', new Set([chicken.id]), INGREDIENT_BY_ID)?.id,
    chicken.id,
  );

  const whiteFish = resolveHiddenProduct('fish_fillet');
  assert.equal(whiteFish.variationGroup, 'protein_fish_white');
  assert.equal(
    findCoveringProduct('fish_fillet', new Set([whiteFish.id]), INGREDIENT_BY_ID)?.id,
    whiteFish.id,
  );
  assert.equal(
    findCoveringProduct('salmon', new Set([whiteFish.id]), INGREDIENT_BY_ID),
    null,
    'белая рыба не должна закрывать лосось',
  );
});

check('шаблонные продукты сгруппированы по семействам вариантов', () => {
  const groups = new Map();
  const labels = new Set();
  let generated = 0;

  for (const product of INGREDIENTS) {
    if (!product.id.startsWith('x_')) {
      assert.equal(
        product.variationGroup,
        undefined,
        `${product.id}: базовый продукт не должен группироваться`,
      );
      continue;
    }

    generated += 1;
    assert.match(
      product.variationGroup ?? '',
      /^[a-z0-9_]+$/,
      `${product.id}: некорректная группа вариантов`,
    );
    assert.ok(
      product.variationGroupTitle?.length > 1,
      `${product.id}: нет названия семейства`,
    );
    assert.ok(
      product.variationLabel?.length > 1,
      `${product.id}: нет короткой подписи варианта`,
    );
    assert.ok(
      product.variationLabel.length <= 60,
      `${product.id}: слишком длинная подпись варианта`,
    );

    const labelKey = `${product.variationGroup}:${product.variationLabel.toLowerCase()}`;
    assert.ok(!labels.has(labelKey), `${product.id}: повтор варианта ${labelKey}`);
    labels.add(labelKey);

    if (!groups.has(product.variationGroup)) {
      groups.set(product.variationGroup, {
        title: product.variationGroupTitle,
        products: [],
      });
    }
    const group = groups.get(product.variationGroup);
    assert.equal(
      group.title,
      product.variationGroupTitle,
      `${product.id}: у одного семейства разные названия`,
    );
    group.products.push(product);
  }

  const multi = [...groups.values()].filter((group) => group.products.length > 1);
  const single = [...groups.values()].filter(
    (group) => group.products.length === 1,
  );
  assert.ok(generated >= 750, `шаблонных продуктов: ${generated}`);
  assert.ok(groups.size >= 130, `семейств продуктов: ${groups.size}`);
  assert.ok(multi.length >= 90, `семейств с вариантами: ${multi.length}`);
  assert.ok(single.length >= 1, 'должны быть самостоятельные семейства из 1 продукта');
  for (const group of groups.values()) {
    for (const product of group.products) {
      assert.equal(product.variationGroupTitle, group.title);
    }
  }
});

check('эмодзи продуктов и блюд подобраны осмысленно, без пустых заглушек', () => {
  for (const ingredient of INGREDIENTS) {
    assert.ok(ingredient.emoji, `${ingredient.id}: нет эмодзи`);
    assert.notEqual(ingredient.emoji, '🍽️', `${ingredient.id}: заглушка вместо эмодзи`);
  }
  for (const recipe of RECIPES) {
    assert.ok(recipe.emoji, `${recipe.id}: нет эмодзи`);
    assert.notEqual(recipe.emoji, '🍽️', `${recipe.id}: заглушка вместо эмодзи`);
  }

  const uniqueEmoji = new Set(INGREDIENTS.map((ingredient) => ingredient.emoji));
  assert.ok(uniqueEmoji.size >= 60, `уникальных эмодзи: ${uniqueEmoji.size}`);
  assert.equal(productEmoji({ name: 'Молоко 3,2%', category: 'dairy' }), '🥛');
  assert.equal(productEmoji({ name: 'Зззз', category: 'sweets' }), '🍬');
  assert.equal(recipeEmoji({ title: 'Зззз', category: 'dessert' }), '🍨');
  assert.equal(recipeEmoji({ title: 'Овсяная каша', category: 'breakfast' }), '🥣');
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

check('рецепты: 350+ блюд, продукты, приборы и шаги корректны', () => {
  assert.ok(RECIPES.length >= 350, `рецептов: ${RECIPES.length}`);
  assert.equal(new Set(RECIPES.map((recipe) => recipe.id)).size, RECIPES.length);
  assert.equal(
    new Set(RECIPES.map((recipe) => recipe.title.toLowerCase())).size,
    RECIPES.length,
    'названия рецептов должны быть уникальными',
  );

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

check('рецепты сгруппированы по вариациям блюда, названия уникальны', () => {
  const groups = new Map();
  const labels = new Set();
  let grouped = 0;

  for (const recipe of RECIPES) {
    if (recipe.id.startsWith('x_')) {
      assert.ok(
        recipe.variationGroup,
        `${recipe.id}: шаблонный рецепт должен быть в группе`,
      );
    }
    assert.ok(
      !/обычн/i.test(recipe.title),
      `${recipe.id}: в названии осталось «обычный»`,
    );
    assert.ok(
      !/обычн/i.test(recipe.variationLabel ?? ''),
      `${recipe.id}: в подписи осталось «обычный»`,
    );

    if (!recipe.variationGroup) continue;
    grouped += 1;

    assert.match(
      recipe.variationGroup,
      /^[a-z0-9_]+$/,
      `${recipe.id}: некорректная группа вариаций`,
    );
    assert.ok(
      recipe.variationGroupTitle?.length > 2,
      `${recipe.id}: нет названия группы вариаций`,
    );
    assert.ok(
      recipe.variationLabel?.length > 2,
      `${recipe.id}: нет короткого названия вариации`,
    );

    const labelKey = `${recipe.variationGroup}:${recipe.variationLabel.toLowerCase()}`;
    assert.ok(!labels.has(labelKey), `${recipe.id}: повтор вариации ${labelKey}`);
    labels.add(labelKey);

    if (!groups.has(recipe.variationGroup)) {
      groups.set(recipe.variationGroup, {
        title: recipe.variationGroupTitle,
        recipes: [],
      });
    }
    const group = groups.get(recipe.variationGroup);
    assert.equal(
      group.title,
      recipe.variationGroupTitle,
      `${recipe.id}: у одной группы разные названия`,
    );
    group.recipes.push(recipe);
  }

  assert.ok(grouped >= 300, `рецептов в группах: ${grouped}`);
  assert.ok(groups.size >= 30, `групп вариаций: ${groups.size}`);
  for (const [groupId, group] of groups) {
    assert.ok(
      group.recipes.length >= 2,
      `${groupId}: в группе должно быть минимум 2 вариации`,
    );
  }
  const groupTitles = [...groups.values()].map((group) => group.title);
  assert.equal(
    new Set(groupTitles).size,
    groupTitles.length,
    'названия групп должны быть уникальными',
  );
});

check('источники рецептов честные: приложение, шаблон, импорт, свой', () => {
  const appRecipes = RECIPES.filter((recipe) => recipe.sourceType === 'app');
  const templateRecipes = RECIPES.filter(
    (recipe) => recipe.sourceType === 'template',
  );
  assert.equal(appRecipes.length, 35);
  assert.equal(templateRecipes.length, 324);
  assert.equal(RECIPES.length, 359);

  for (const recipe of appRecipes) {
    const info = recipeSourceInfo(recipe);
    assert.equal(info.type, 'app', `${recipe.id}: тип источника`);
    assert.equal(info.badge, 'Авторский', `${recipe.id}: бейдж`);
    assert.equal(info.site, '', `${recipe.id}: авторский рецепт без сайта`);
    assert.equal(info.url, '', `${recipe.id}: авторский рецепт без ссылки`);
    assert.match(info.label, /приложения/);
  }
  for (const recipe of templateRecipes) {
    assert.ok(recipe.id.startsWith('x_'), `${recipe.id}: шаблон должен быть x_`);
    const info = recipeSourceInfo(recipe);
    assert.equal(info.type, 'template', `${recipe.id}: тип источника`);
    assert.equal(info.badge, 'Шаблон', `${recipe.id}: бейдж`);
    assert.equal(info.site, '', `${recipe.id}: шаблон без сайта`);
    assert.equal(info.url, '', `${recipe.id}: шаблон без ссылки`);
    assert.match(info.label, /Шаблон приложения/);
  }

  const imported = recipeSourceInfo({
    sourceType: 'imported',
    sourceUrl: 'https://example.com/recipes/soup',
    sourceName: 'example.com',
    author: 'Маша',
  });
  assert.equal(imported.type, 'imported');
  assert.equal(imported.badge, 'example.com');
  assert.equal(imported.site, 'example.com');
  assert.equal(imported.author, 'Маша');
  assert.equal(imported.url, 'https://example.com/recipes/soup');
  assert.equal(imported.label, 'Рецепт с сайта example.com');

  const unsafeImported = recipeSourceInfo({
    sourceType: 'imported',
    sourceUrl: 'javascript:alert(1)',
  });
  assert.equal(unsafeImported.url, '');
  assert.equal(unsafeImported.label, 'Импортированный рецепт');
  assert.equal(unsafeImported.badge, 'Импорт');

  assert.equal(
    inferRecipeSourceType({ id: 'custom_recipe_x', custom: true }),
    'custom',
  );
  assert.equal(
    inferRecipeSourceType({
      id: 'custom_recipe_x',
      custom: true,
      sourceUrl: 'https://example.com/r',
    }),
    'imported',
  );
  assert.equal(inferRecipeSourceType({ id: 'x_test' }), 'template');
  assert.equal(inferRecipeSourceType({ id: 'base_test' }), 'app');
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

check('все продукты и приборы, все коммуникации → все блюда готовы', () => {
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
  assert.equal(result.waterSource, 'none');
  assert.equal(
    result.ready.length + result.almost.length,
    RECIPES.length - WATER_RECIPES.length,
  );
  assert.ok(
    result.ready.every(
      (item) => !item.recipe.needsWater && !item.recipe.requires?.water,
    ),
  );
  for (const item of result.almost) {
    assert.ok(
      item.missing.every((ingredient) =>
        Boolean(INGREDIENT_BY_ID[ingredient.id]?.waterSource),
      ),
      `${item.recipe.id}: без воды может не хватать только воды-продукта`,
    );
  }
});

check('нет воды, но есть запас → все блюда доступны', () => {
  const result = matchRecipes(
    makeState({
      utilities: { water: false, waterStock: true },
      products: ALL_PRODUCTS,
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

check('нет яиц и всех вариантов молока → часть блюд требует два продукта', () => {
  const result = matchRecipes(
    makeState({
      products: ALL_PRODUCTS.filter(
        (id) =>
          id !== 'eggs' &&
          INGREDIENT_BY_ID[id]?.variationGroup !== 'dairy_milk',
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
  category: 'sweets',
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

  const catalog = getIngredientCatalog([customProduct]);
  assert.ok(catalog.some((item) => item.id === customProduct.id));
  assert.ok(
    catalog.every((item) => !isHiddenBaseProduct(item.id)),
    'скрытые базовые дубли не должны попадать в каталог с своими продуктами',
  );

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

  const chicken = matchImportedIngredient('куриная грудка');
  assert.ok(chicken);
  assert.equal(isHiddenBaseProduct(chicken.id), false);
  assert.equal(chicken.variationGroup, 'protein_chicken_breast');

  const tomato = matchImportedIngredient('помидоры');
  assert.ok(tomato);
  assert.equal(isHiddenBaseProduct(tomato.id), false);
  assert.equal(tomato.variationGroup, 'veg_tomatoes');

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
  assert.equal(draft.sourceType, 'imported');
  const flour = draft.ingredients.find((item) => /мук/.test(item.rawName));
  assert.ok(flour?.id, 'мука должна найтись среди видимых продуктов');
  assert.equal(isHiddenBaseProduct(flour.id), false);
  assert.equal(INGREDIENT_BY_ID[flour.id].variationGroup, 'grains_flour');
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
  assert.equal(draft.sourceName, 'example.com');
  assert.equal(draft.sourceType, 'imported');
  assert.equal(draft.ingredients.length, 3);
  const source = recipeSourceInfo(draft);
  assert.equal(source.site, 'example.com');
  assert.equal(source.url, 'https://example.com/recipe');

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
  assert.equal(state.customProducts[0].category, 'sweets');
  assert.equal(state.customRecipes.length, 1);
  assert.equal(state.customRecipes[0].title, customRecipe.title);
  assert.equal(state.customRecipes[0].sourceType, 'custom');
  assert.equal(state.utilities.waterStock, true);
  assert.equal(state.utilities.gas, true, 'небулево значение должно замениться дефолтом');
  assert.equal(state.utilities.water, false);
});

check('скрытые старые выборы мигрируют в видимые варианты', () => {
  const tomato = resolveHiddenProduct('tomato');
  const milk = resolveHiddenProduct('milk');
  const state = sanitizeState({
    utilities: { water: true, gas: true, ignition: true, electricity: true },
    appliances: ['microwave'],
    products: ['tomato', 'milk', 'tomato', tomato.id, 'eggs', 'unknown_product'],
    customProducts: [],
    customRecipes: [],
  });

  assert.deepEqual(state.products, [tomato.id, milk.id, 'eggs']);
  assert.ok(state.products.every((id) => !isHiddenBaseProduct(id)));

  const selectable = getSelectableIngredients([customProduct]);
  assert.ok(selectable.some((item) => item.id === customProduct.id));
  assert.equal(getSelectableIngredients().length, SELECTABLE_INGREDIENTS.length);
  assert.ok(
    selectable.every(
      (item) => !item.pantry && !isHiddenBaseProduct(item.id),
    ),
    'выбор не должен содержать кладовку и скрытые дубли',
  );
});

check('источник сохраняется у импортированных и не выдумывается у своих', () => {
  const legacyImported = {
    ...customRecipe,
    id: 'custom_recipe_legacy_import',
    sourceUrl: 'https://example.com/recipe',
    sourceName: 'example.com',
    author: 'Маша',
  };
  const legacyCustom = {
    ...customRecipe,
    id: 'custom_recipe_legacy_custom',
    sourceUrl: 'https://example.com/recipe',
    sourceName: 'example.com',
    author: 'Маша',
    sourceType: 'custom',
  };
  const state = sanitizeState({
    customProducts: [customProduct],
    customRecipes: [legacyImported, legacyCustom],
  });

  const imported = state.customRecipes.find(
    (recipe) => recipe.id === 'custom_recipe_legacy_import',
  );
  assert.equal(imported.sourceType, 'imported');
  assert.equal(imported.sourceUrl, 'https://example.com/recipe');
  assert.equal(imported.sourceName, 'example.com');
  assert.equal(imported.author, 'Маша');

  const custom = state.customRecipes.find(
    (recipe) => recipe.id === 'custom_recipe_legacy_custom',
  );
  assert.equal(custom.sourceType, 'custom');
  assert.equal(custom.sourceUrl, undefined);
  assert.equal(custom.sourceName, undefined);
  assert.equal(custom.author, undefined);

  const sharedCustom = buildRecipeShare(legacyCustom);
  assert.equal(sharedCustom.recipe.sourceType, 'custom');
  assert.equal(sharedCustom.recipe.sourceUrl, 'https://example.com/recipe');
  const importedShared = importRecipeShare(sharedCustom, {
    customProducts: [],
    customRecipes: [],
  });
  assert.equal(importedShared.recipe.sourceType, 'custom');
  assert.equal(importedShared.recipe.sourceUrl, undefined);
  assert.equal(importedShared.recipe.sourceName, undefined);
  assert.equal(importedShared.recipe.author, undefined);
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
    assert.deepEqual(migratedV2.products, [resolveHiddenProduct('tomato').id]);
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

  const legacy = parseBackup(
    JSON.stringify({
      ...state,
      products: ['tomato', customProduct.id],
    }),
  );
  assert.deepEqual(legacy.products, [
    resolveHiddenProduct('tomato').id,
    customProduct.id,
  ]);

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
  assert.match(sw, /const CACHE_NAME = 'what-to-eat-v9'/);
  assert.match(sw, /const IMAGE_CACHE = 'what-to-eat-images-v1'/);
  assert.match(sw, /Promise\.allSettled/);
  assert.match(sw, /request\.destination === 'image'/);

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '3.4.0');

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
    'copyProductsBtn',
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

check('импорт защищён лимитами, URL и очисткой текста', () => {
  assert.ok(LIMITS.text > 0);
  assert.equal(safeHttpUrl('https://example.com/a.jpg', { image: true }), 'https://example.com/a.jpg');
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('http://example.com/a.jpg', { image: true }), '');
  assert.equal(safeHttpUrl('file:///etc/passwd'), '');
  assert.equal(safeHttpUrl('https://user:pass@example.com/'), '');
  assert.equal(parseServingWeight('150 г'), 150);
  assert.deepEqual(sanitizeNutrition({ kcal: 'abc', protein: -5, fat: 10 }), {
    kcal: null,
    protein: null,
    fat: 10,
    carbs: null,
  });
  assert.deepEqual(sanitizeNutrition({ kcal: 100, protein: 5 }), {
    kcal: 100,
    protein: 5,
    fat: null,
    carbs: null,
  });
});

check('выбранные продукты выгружаются списком текстом', () => {
  const tomato = resolveHiddenProduct('tomato');
  const text = formatSelectedProducts(
    ['tomato', customProduct.id, 'unknown_product', 'tomato', 'eggs'],
    [customProduct],
  );
  assert.equal(text, `${tomato.name}\nКокосовая стружка\nЯйца`);
  assert.equal(
    formatSelectedProducts(['tomato', tomato.id, 'tomato'], []),
    tomato.name,
    'скрытый id и его замена не должны дублироваться',
  );
  assert.equal(formatSelectedProducts([], [customProduct]), '');
  assert.equal(formatSelectedProducts(['unknown_product'], []), '');
});

check('парсер продуктов понимает три примера и КБЖУ', () => {
  assert.equal(PRODUCT_EXAMPLES.length, 3);
  for (const example of PRODUCT_EXAMPLES) {
    const result = parseProductListText(example.text);
    assert.ok(result.items.length >= 3, `мало продуктов в «${example.title}»`);
  }

  const withKbju = parseProductListText(PRODUCT_EXAMPLES[1].text);
  const cheese = withKbju.items.find((item) => item.rawName === 'Сыр');
  assert.ok(cheese.matchedId);
  assert.equal(isHiddenBaseProduct(cheese.matchedId), false);
  assert.equal(
    INGREDIENT_BY_ID[cheese.matchedId].variationGroup,
    'dairy_cheese_hard',
  );
  assert.equal(cheese.nutrition.kcal, 364);

  for (const example of PRODUCT_EXAMPLES) {
    const result = parseProductListText(example.text);
    for (const item of result.items) {
      assert.ok(item.matchedId, `${example.title}: не найден ${item.name}`);
      assert.equal(
        isHiddenBaseProduct(item.matchedId),
        false,
        `${example.title}: выбран скрытый дубль ${item.matchedId}`,
      );
    }
  }

  const cheeseLine = parseProductLine('Сыр 100 г');
  assert.ok(cheeseLine.matchedId);
  assert.equal(isHiddenBaseProduct(cheeseLine.matchedId), false);
  assert.equal(
    INGREDIENT_BY_ID[cheeseLine.matchedId].variationGroup,
    'dairy_cheese_hard',
  );

  assert.equal(guessProductCategory('Соус песто'), 'sauces');
  assert.equal(guessProductCategory('Конфеты'), 'sweets');
  assert.equal(guessProductCategory('Мороженое'), 'frozen');
  assert.equal(guessProductCategory('Молоко 2,5%'), 'dairy');

  const product = parseProductFromHtml(
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Творог 5%","nutrition":{"@type":"NutritionInformation","calories":"120 kcal","proteinContent":"17 g","fatContent":"5 g","carbohydrateContent":"2 g","servingSize":"100 g"}}</script>',
    'https://example.com/product',
  );
  assert.equal(product.name, 'Творог 5%');
  assert.equal(product.nutrition.kcal, 120);
  assert.equal(product.sourceUrl, 'https://example.com/product');
});

check('рецепт из JSON-LD получает КБЖУ, автора и фото', () => {
  const draft = parseRecipeFromHtml(
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Сырники","recipeIngredient":["200 г творога","1 яйцо"],"recipeInstructions":["Смешайте.","Обжарьте."],"recipeYield":"2 порции","image":"https://example.com/a.jpg","author":{"@type":"Person","name":"Маша"},"nutrition":{"@type":"NutritionInformation","calories":"320 kcal","proteinContent":"20 g","fatContent":"12 g","carbohydrateContent":"35 g","servingSize":"150 g"}}</script>',
  );
  assert.equal(draft.title, 'Сырники');
  assert.equal(draft.nutritionSource, 'site');
  assert.equal(draft.nutritionPerServing.kcal, 320);
  assert.equal(draft.portionWeight, 150);
  assert.equal(draft.author, 'Маша');
  assert.equal(draft.image, 'https://example.com/a.jpg');
});

check('рецепт без КБЖУ на сайте оценивается по ингредиентам', () => {
  const draft = parseRecipeFromHtml(
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Овсянка","recipeIngredient":["60 г овсяных хлопьев","200 мл молока","1 банан"],"recipeInstructions":["Варите."],"recipeYield":"1 порция"}</script>',
  );
  assert.equal(draft.nutritionSource, 'estimated');
  assert.ok(draft.nutritionPerServing.kcal > 100);
  assert.ok(draft.nutritionPer100g.kcal > 0);
});

check('обмен рецептом работает через ссылку и файл', async () => {
  const recipe = {
    id: 'share_test',
    title: 'Тестовое блюдо',
    emoji: '🍽️',
    category: 'dinner',
    time: 10,
    servings: 1,
    difficulty: 'easy',
    description: 'Простое блюдо.',
    equipment: [],
    ingredients: [
      { id: 'eggs', amount: '2 шт.' },
      { id: 'tomato', amount: '1 шт.' },
      { id: 'chicken_fillet', amount: '100 г' },
    ],
    steps: ['Смешайте.'],
    tips: '',
    tags: [],
    custom: true,
  };
  const payload = buildRecipeShare(recipe);
  assert.equal(payload.format, 'what-to-eat-recipe');
  assert.equal(payload.recipe.sourceType, 'custom');
  assert.equal(
    payload.recipe.ingredients.find((item) => item.id === 'tomato').name,
    'Помидор',
    'скрытый продукт должен получить честное имя из справочника',
  );
  assert.equal(
    payload.recipe.ingredients.find((item) => item.id === 'tomato').category,
    'veg',
  );
  const parsed = parseRecipeShare(JSON.stringify(payload));
  assert.equal(parsed.recipe.title, 'Тестовое блюдо');

  const link = await createRecipeLink(recipe, undefined, 'https://example.com/app/');
  assert.match(link, /#recipe=/);
  const decoded = await decodeRecipeLink(link);
  assert.equal(decoded.recipe.title, 'Тестовое блюдо');
  assert.equal(decoded.recipe.sourceType, 'custom');

  const state = { customProducts: [], customRecipes: [] };
  const imported = importRecipeShare(decoded, state);
  assert.equal(imported.recipe.title, 'Тестовое блюдо');
  assert.equal(imported.recipe.sourceType, 'custom');
  assert.ok(imported.recipe.ingredients.some((item) => item.id === 'eggs'));

  for (const [id, family] of [
    ['tomato', 'veg_tomatoes'],
    ['chicken_fillet', 'protein_chicken_breast'],
  ]) {
    const item = imported.recipe.ingredients.find(
      (ingredient) =>
        INGREDIENT_BY_ID[ingredient.id]?.variationGroup === family,
    );
    assert.ok(item, `${id}: при импорте должен выбраться видимый вариант`);
    assert.equal(isHiddenBaseProduct(item.id), false);
  }

  const importedRecipe = {
    ...recipe,
    id: 'share_imported_test',
    sourceType: 'imported',
    sourceUrl: 'https://example.com/recipes/test',
    sourceName: 'example.com',
    author: 'Маша',
  };
  const importedPayload = buildRecipeShare(importedRecipe);
  assert.equal(importedPayload.recipe.sourceType, 'imported');
  assert.equal(
    importedPayload.recipe.sourceUrl,
    'https://example.com/recipes/test',
  );
  const received = importRecipeShare(importedPayload, state);
  assert.equal(received.recipe.sourceType, 'imported');
  assert.equal(received.recipe.sourceUrl, 'https://example.com/recipes/test');
  assert.equal(received.recipe.sourceName, 'example.com');
  assert.equal(received.recipe.author, 'Маша');
  assert.equal(recipeSourceInfo(received.recipe).badge, 'example.com');

  const templatePayload = buildRecipeShare({
    ...recipe,
    id: 'x_share_template',
    sourceType: 'template',
    sourceUrl: 'https://example.com/ignored',
  });
  assert.equal(templatePayload.recipe.sourceType, 'template');
  assert.equal(templatePayload.recipe.sourceUrl, undefined);
  assert.equal(
    importRecipeShare(templatePayload, state).recipe.sourceType,
    'template',
  );

  assert.throws(
    () => parseRecipeShare('{"format":"other"}'),
    /нет рецепта/,
  );
});

check('CSP и загрузка фото запрещают опасные схемы', () => {
  const html = read('index.html');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /base-uri 'self'/);
  assert.match(html, /form-action 'self'/);

  assert.equal(imageMarkup('javascript:alert(1)', { fallback: '🍜' }), '');
  assert.equal(imageMarkup('http://example.com/a.jpg', { fallback: '🍜' }), '');
  const ok = imageMarkup('https://example.com/a.jpg', { fallback: '🍜' });
  assert.match(ok, /data-fallback="🍜"/);
  assert.match(ok, /no-referrer/);
  assert.match(ok, /loading="lazy"/);
});

await Promise.all(pendingChecks);

assert.ok(CATEGORY_BY_ID.veg);
assert.ok(APPLIANCES.length >= 8);

console.log(`\nГотово: ${checks} проверок пройдено.\n`);
