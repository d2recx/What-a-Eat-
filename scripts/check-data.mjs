import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { APPLIANCES, APPLIANCE_BY_ID } from '../js/data/appliances.js';
import {
  INGREDIENT_BY_ID,
  SELECTABLE_INGREDIENTS,
} from '../js/data/ingredients.js';
import { RECIPES, CATEGORY_META } from '../js/data/recipes.js';
import { DEFAULT_UTILITIES } from '../js/core/constraints.js';
import { matchRecipes } from '../js/core/matcher.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALL_APPLIANCES = APPLIANCES.map((appliance) => appliance.id);
const ALL_PRODUCTS = SELECTABLE_INGREDIENTS.map((ingredient) => ingredient.id);

function makeState({ utilities = {}, appliances = ALL_APPLIANCES, products = ALL_PRODUCTS } = {}) {
  return {
    utilities: { ...DEFAULT_UTILITIES, ...utilities },
    appliances,
    products,
  };
}

let checks = 0;
function check(label, fn) {
  fn();
  checks += 1;
  console.log(`  ✓ ${label}`);
}

console.log('\nПроверка данных');
check('25 рецептов, уникальные id', () => {
  assert.equal(RECIPES.length, 25);
  assert.equal(new Set(RECIPES.map((recipe) => recipe.id)).size, RECIPES.length);
});

check('у каждого рецепта корректные продукты, приборы и шаги', () => {
  for (const recipe of RECIPES) {
    assert.ok(recipe.title && recipe.description, `${recipe.id}: заголовок/описание`);
    assert.ok(recipe.time > 0, `${recipe.id}: время`);
    assert.ok(recipe.servings > 0, `${recipe.id}: порции`);
    assert.ok(CATEGORY_META[recipe.category], `${recipe.id}: категория`);
    assert.ok(Array.isArray(recipe.steps) && recipe.steps.length >= 2, `${recipe.id}: шаги`);
    assert.ok(Array.isArray(recipe.ingredients) && recipe.ingredients.length >= 2, `${recipe.id}: продукты`);

    for (const ingredient of recipe.ingredients) {
      assert.ok(
        INGREDIENT_BY_ID[ingredient.id],
        `${recipe.id}: неизвестный продукт ${ingredient.id}`,
      );
      assert.ok(ingredient.amount, `${recipe.id}: количество для ${ingredient.id}`);
    }

    for (const group of recipe.equipment) {
      assert.ok(group.anyOf.length > 0, `${recipe.id}: пустая группа оборудования`);
      for (const id of group.anyOf) {
        assert.ok(APPLIANCE_BY_ID[id], `${recipe.id}: неизвестный прибор ${id}`);
      }
    }
  }
});

check('используются все типы приборов', () => {
  const used = new Set(RECIPES.flatMap((recipe) => recipe.equipment.flatMap((g) => g.anyOf)));
  for (const appliance of APPLIANCES) {
    assert.ok(used.has(appliance.id), `прибор ${appliance.id} не используется`);
  }
});

check('PWA-файлы и иконки на месте', () => {
  for (const file of [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'css/styles.css',
    'icons/icon.svg',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/maskable-512.png',
    'icons/apple-touch-icon.png',
  ]) {
    assert.ok(existsSync(join(root, file)), `нет файла ${file}`);
  }
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.length >= 3);
});

console.log('\nСценарии подбора');

check('все продукты и приборы, все коммуникации → 25 готовых', () => {
  const result = matchRecipes(makeState());
  assert.equal(result.ready.length, 25);
  assert.equal(result.almost.length, 0);
  assert.equal(result.hiddenTotal, 0);
});

check('нет электричества → скрыты блендер, микроволновка и мультиварка', () => {
  const result = matchRecipes(makeState({ utilities: { electricity: false } }));
  assert.equal(result.ready.length, 22);
  assert.equal(result.hidden.equipment, 3);
  assert.deepEqual(
    result.ready.map((item) => item.recipe.id).filter((id) => id === 'multicooker_chicken_buckwheat'),
    [],
  );
});

check('нет газа → электроприборы и электрические духовки работают, 25 готовых', () => {
  const result = matchRecipes(makeState({ utilities: { gas: false } }));
  assert.equal(result.ready.length, 25);
  assert.equal(result.hiddenTotal, 0);
});

check('газ без огня → газовые приборы недоступны, но электрические работают', () => {
  const result = matchRecipes(makeState({ utilities: { ignition: false } }));
  assert.equal(result.ready.length, 25);
});

check('нет воды → 10 рецептов с варкой скрыты', () => {
  const result = matchRecipes(
    makeState({ utilities: { water: false, waterStock: false } }),
  );
  assert.equal(result.hidden.water, 10);
  assert.equal(result.ready.length, 15);
});

check('нет воды, но есть запас → все 25 рецептов доступны', () => {
  const result = matchRecipes(
    makeState({ utilities: { water: false, waterStock: true } }),
  );
  assert.equal(result.ready.length, 25);
  assert.equal(result.hidden.water, 0);
});

check('без приборов → только 4 блюда без готовки', () => {
  const result = matchRecipes(makeState({ appliances: [] }));
  assert.equal(result.ready.length, 4);
  assert.equal(result.hidden.equipment, 21);
  assert.deepEqual(
    result.ready.map((item) => item.recipe.id).sort(),
    ['fruit_salad', 'greek_salad', 'peanut_sandwich', 'yogurt_bowl'],
  );
});

check('нет яиц → 8 блюд попадают в «не хватает 1–2»', () => {
  const result = matchRecipes(
    makeState({ products: ALL_PRODUCTS.filter((id) => id !== 'eggs') }),
  );
  assert.equal(result.ready.length, 17);
  assert.equal(result.almost.length, 8);
  assert.ok(result.almost.every((item) => item.missing.length === 1));
});

check('нет яиц и молока → 8 «почти», у двух блюд не хватает по два продукта', () => {
  const result = matchRecipes(
    makeState({
      products: ALL_PRODUCTS.filter((id) => id !== 'eggs' && id !== 'milk'),
    }),
  );
  assert.equal(result.ready.length, 17);
  assert.equal(result.almost.length, 8);
  assert.equal(
    result.almost.filter((item) => item.missing.length === 2).length,
    2,
  );
});

check('нет яиц, молока и сыра → два омлета уходят из выдачи', () => {
  const result = matchRecipes(
    makeState({
      products: ALL_PRODUCTS.filter(
        (id) => !['eggs', 'milk', 'cheese'].includes(id),
      ),
    }),
  );
  assert.equal(result.ready.length, 15);
  assert.equal(result.almost.length, 8);
  assert.equal(result.hidden.ingredients, 2);
});

check('пустой холодильник → 4 блюда, которым не хватает 1–2 продуктов', () => {
  const result = matchRecipes(makeState({ products: [] }));
  assert.equal(result.ready.length, 0);
  assert.equal(result.almost.length, 4);
  assert.equal(result.hidden.ingredients, 21);
});

check('сортировка: готовые по времени, «почти» по числу недостающих', () => {
  const all = matchRecipes(makeState());
  const times = all.ready.map((item) => item.recipe.time);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));

  const almost = matchRecipes(
    makeState({ products: ALL_PRODUCTS.filter((id) => !['eggs', 'milk'].includes(id)) }),
  );
  const counts = almost.almost.map((item) => item.missing.length);
  assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
});

console.log(`\nГотово: ${checks} проверок пройдено.\n`);
