import {
  CATEGORIES,
  getSelectableIngredients,
} from '../data/ingredients.js';
import { matchScore, matchesQuery } from '../core/search.js';
import { nutritionPer100 } from '../core/nutrition.js';
import { $, escapeHtml } from './dom.js';
import { icon } from './icons.js';

/** Визуальный тон карточки по категории продукта. */
export const CATEGORY_TONE = {
  veg: 'veg',
  fruit: 'fruit',
  protein: 'protein',
  dairy: 'dairy',
  grains: 'grains',
  bakery: 'bakery',
  canned: 'canned',
  grocery: 'grocery',
  drinks: 'drinks',
};

export function categoryTone(categoryId) {
  return CATEGORY_TONE[categoryId] ?? 'grocery';
}

function categoryBadgeLabel(categoryId) {
  return CATEGORIES.find((category) => category.id === categoryId)?.name ?? 'Продукт';
}

/**
 * Шаг 3: сначала обзор категорий, затем продукты выбранной категории.
 * Поиск показывает результаты сразу по всему каталогу.
 */
export function renderCatalogStep(state, ui) {
  const catalog = getSelectableIngredients(state.customProducts ?? []);
  const selected = new Set(state.products);
  const query = ui.productQuery.trim();
  const categoryId = ui.productCategory ?? 'all';
  const isSearching = Boolean(query);
  const isOverview = !isSearching && categoryId === 'all';

  const categoryTabs = $('#categoryTabs');
  const crumb = $('#catalogCrumb');
  const grid = $('#productGrid');
  const empty = $('#productEmpty');

  if (isOverview) {
    categoryTabs.hidden = false;
    crumb.hidden = true;
    grid.hidden = true;
    empty.hidden = true;
    categoryTabs.innerHTML = categoryOverview(state, catalog);
    return;
  }

  categoryTabs.hidden = true;
  crumb.hidden = false;
  grid.hidden = false;

  const title = isSearching
    ? `Поиск: «${query}»`
    : CATEGORIES.find((category) => category.id === categoryId)?.name ??
      (categoryId === 'stock' ? 'Запас' : 'Продукты');

  crumb.innerHTML = `
    <button type="button" class="crumb-back" data-category-back>
      ${icon('arrow-left')}
      <span>Все категории</span>
    </button>
    <span class="crumb-title">${escapeHtml(title)}</span>`;

  let items = catalog.filter((ingredient) => {
    const inCategory = isSearching
      ? true
      : categoryId === 'stock'
        ? Boolean(ingredient.stock)
        : ingredient.category === categoryId;
    return inCategory && matchesQuery(ingredient, query);
  });

  if (isSearching) {
    items = items.sort(
      (a, b) =>
        matchScore(b, query) - matchScore(a, query) ||
        a.name.localeCompare(b.name, 'ru'),
    );
  } else {
    items = items.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  empty.hidden = items.length > 0;
  grid.innerHTML = items
    .map((ingredient) => productCard(ingredient, {
      isSelected: selected.has(ingredient.id),
      variant: ui.productVariants?.[ingredient.id] ?? '',
    }))
    .join('');

  if (!items.length) {
    const message = isSearching
      ? `По запросу «${query}» ничего не нашлось.`
      : categoryId === 'stock'
        ? 'В запасе пока ничего нет. Отметьте консервы, воду или свой продукт как запас.'
        : 'В этой категории пока нет продуктов.';
    empty.querySelector('p').textContent = message;

    let action = empty.querySelector('[data-add-product]');
    if (!action && !isSearching) {
      action = document.createElement('button');
      action.type = 'button';
      action.className = 'btn btn-ghost btn-sm';
      action.dataset.addProduct = '';
      action.textContent = 'Добавить свой продукт';
      empty.append(action);
    }
    if (action) action.hidden = isSearching;
  }
}

function categoryOverview(state, catalog) {
  const selectedByCategory = new Map();
  const totalByCategory = new Map();
  let stockTotal = 0;
  let stockSelected = 0;

  for (const ingredient of catalog) {
    totalByCategory.set(
      ingredient.category,
      (totalByCategory.get(ingredient.category) ?? 0) + 1,
    );
    if (ingredient.stock) stockTotal += 1;
  }

  for (const id of state.products) {
    const ingredient = catalog.find((item) => item.id === id);
    if (!ingredient) continue;
    selectedByCategory.set(
      ingredient.category,
      (selectedByCategory.get(ingredient.category) ?? 0) + 1,
    );
    if (ingredient.stock) stockSelected += 1;
  }

  const stockCard = `
    <button type="button" class="catalog-category catalog-category--stock" data-category="stock">
      <span class="catalog-category-media">${icon('box')}</span>
      <span class="catalog-category-copy">
        <strong>Запас</strong>
        <small>${stockTotal} ${plural(stockTotal, 'продукт', 'продукта', 'продуктов')}${
          stockSelected ? ` · выбрано ${stockSelected}` : ''
        }</small>
      </span>
      <span class="catalog-category-arrow">${icon('arrow-right')}</span>
    </button>`;

  const cards = CATEGORIES.map((category) => {
    const total = totalByCategory.get(category.id) ?? 0;
    const chosen = selectedByCategory.get(category.id) ?? 0;
    return `
      <button type="button" class="catalog-category category-${categoryTone(category.id)}" data-category="${category.id}">
        <span class="catalog-category-media" aria-hidden="true">${escapeHtml(category.emoji)}</span>
        <span class="catalog-category-copy">
          <strong>${escapeHtml(category.name)}</strong>
          <small>${total} ${plural(total, 'продукт', 'продукта', 'продуктов')}${
            chosen ? ` · выбрано ${chosen}` : ''
          }</small>
        </span>
        <span class="catalog-category-arrow">${icon('arrow-right')}</span>
      </button>`;
  });

  return [stockCard, ...cards].join('');
}

function productCard(ingredient, { isSelected, variant }) {
  const nutrition = nutritionPer100(ingredient);
  const flags = [
    ingredient.stock
      ? `<span class="product-badge product-badge--stock" title="Запас" aria-label="Запас">${icon('box')}</span>`
      : '',
    ingredient.waterSource
      ? `<span class="product-badge product-badge--water" title="Может заменить воду" aria-label="Может заменить воду">${icon('droplet')}</span>`
      : '',
    ingredient.custom
      ? `<span class="product-badge product-badge--custom" title="Ваш продукт" aria-label="Ваш продукт">${icon('edit')}</span>`
      : '',
    variant
      ? `<span class="product-variant">${escapeHtml(variant)}</span>`
      : ingredient.variants?.length
        ? `<span class="product-variant product-variant--hint">${ingredient.variants.length} вар.</span>`
        : '',
  ]
    .filter(Boolean)
    .join('');

  const sub = nutrition?.kcal
    ? `${nutrition.kcal} ккал / 100 г`
    : categoryBadgeLabel(ingredient.category);

  return `
    <article class="product-card ${isSelected ? 'is-selected' : ''} ${ingredient.custom ? 'is-custom' : ''}">
      <button type="button" class="product-card-main" data-product="${ingredient.id}" aria-pressed="${isSelected}" aria-label="${isSelected ? 'Убрать' : 'Добавить'}: ${escapeHtml(ingredient.name)}">
        <span class="product-card-media category-${categoryTone(ingredient.category)}" aria-hidden="true">
          ${escapeHtml(ingredient.emoji)}
        </span>
        <span class="product-card-body">
          <span class="product-name">${escapeHtml(ingredient.name)}</span>
          <span class="product-sub">${escapeHtml(sub)}</span>
          ${flags ? `<span class="product-flags">${flags}</span>` : ''}
        </span>
        <span class="product-check">${icon('check')}</span>
      </button>
      <button type="button" class="product-info" data-info-product="${ingredient.id}" aria-label="Подробнее о продукте ${escapeHtml(ingredient.name)}">
        ${icon('info')}
      </button>
    </article>`;
}

function plural(number, one, few, many) {
  const mod10 = number % 10;
  const mod100 = number % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
