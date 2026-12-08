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
import { RECIPES, CATEGORY_META } from '../js/data/recipes.js';
import {
  DEFAULT_UTILITIES,
  getWaterSource,
} from '../js/core/constraints.js';
import { matchRecipes } from '../js/core/matcher.js';
import { normalize, matchesQuery, matchScore } from '../js/core/search.js';
import {
  DEFAULT_STATE,
  LEGACY_STORAGE_KEY,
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

check('localStorage v2 и миграция из v1', () => {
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
  assert.match(sw, /const CACHE_NAME = 'what-to-eat-v\d+'/);
  assert.match(sw, /Promise\.allSettled/);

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
    'productGrid',
    'productEmpty',
    'showResultsBtn',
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
