import {
  CATEGORIES,
  getSelectableIngredients,
} from '../data/ingredients.js';
import { matchScore, matchesQuery } from '../core/search.js';
import { nutritionPer100 } from '../core/nutrition.js';
import { $, escapeHtml, imageMarkup } from './dom.js';
import { icon } from './icons.js';

const VARIATION_INTERVAL_MS = 60_000;

let catalogModels = new Map();
let catalogTimer = null;
let catalogPaused = false;
let currentUi = null;
let currentSelected = new Set();

/** Визуальный тон карточки по категории продукта. */
export const CATEGORY_TONE = {
  veg: 'veg',
  fruit: 'fruit',
  protein: 'protein',
  dairy: 'dairy',
  grains: 'grains',
  bakery: 'bakery',
  canned: 'canned',
  sauces: 'sauces',
  sweets: 'sweets',
  drinks: 'drinks',
  frozen: 'frozen',
};

export function categoryTone(categoryId) {
  return CATEGORY_TONE[categoryId] ?? 'sweets';
}

function categoryBadgeLabel(categoryId) {
  return CATEGORIES.find((category) => category.id === categoryId)?.name ?? 'Продукт';
}

/**
 * Шаг 3: сначала обзор категорий, затем продукты выбранной категории.
 * Поиск показывает результаты сразу по всему каталогу.
 * Одинаковые продукты (семейства вариантов) собираются в одну карточку.
 */
export function renderCatalogStep(state, ui) {
  currentUi = ui;
  const catalog = getSelectableIngredients(state.customProducts ?? []);
  const selected = new Set(state.products);
  currentSelected = selected;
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
    catalogModels = new Map();
    syncProductVariationTimer();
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

  const matched = catalog.filter((ingredient) => {
    const inCategory = isSearching
      ? true
      : categoryId === 'stock'
        ? Boolean(ingredient.stock)
        : ingredient.category === categoryId;
    return inCategory && matchesQuery(ingredient, query);
  });

  const scores = new Map();
  if (isSearching) {
    for (const ingredient of matched) {
      scores.set(ingredient.id, matchScore(ingredient, query));
    }
  }

  const families = buildProductFamilies(catalog);
  const visibleIds = new Set(matched.map((ingredient) => ingredient.id));

  // При поиске показываем всё семейство целиком, чтобы можно было выбрать
  // другой вариант того же продукта, даже если он не совпал с запросом.
  if (isSearching) {
    for (const ingredient of matched) {
      const groupId = ingredient.variationGroup;
      if (!groupId) continue;
      for (const sibling of families.get(groupId) ?? []) {
        visibleIds.add(sibling.id);
      }
    }
  }

  const visibleItems = catalog.filter((ingredient) =>
    visibleIds.has(ingredient.id),
  );
  const entries = sortEntries(buildEntries(visibleItems, scores), {
    isSearching,
    scores,
  });
  const prepared = prepareEntries(entries, ui, scores);

  empty.hidden = prepared.length > 0;
  grid.innerHTML = [
    catalogModels.size ? productVariationToolbar() : '',
    ...prepared.map((entry) => {
      if (entry.type === 'group') return productGroupCard(entry.model, selected, ui);
      return productCard(entry.ingredient, {
        isSelected: selected.has(entry.ingredient.id),
        variant: ui.productVariants?.[entry.ingredient.id] ?? '',
      });
    }),
  ].join('');

  if (!prepared.length) {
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

  syncProductVariationTimer();
}

/** Переключает активный вариант продукта в карточке-семействе. */
export function selectProductVariation(key, index) {
  const model = catalogModels.get(key);
  if (!model) return false;

  const card = findProductVariationCard(key);
  if (!card) return false;

  setCardVariation(model, card, Number(index), true);
  return true;
}

export function toggleProductVariationRotation() {
  catalogPaused = !catalogPaused;
  syncProductVariationTimer();
  updateProductVariationToolbar();
  return catalogPaused;
}

/** Запускает или останавливает общий таймер вариантов в зависимости от экрана. */
export function syncProductVariationTimer() {
  if (catalogTimer) {
    window.clearInterval(catalogTimer);
    catalogTimer = null;
  }

  const hasRotating = [...catalogModels.values()].some(
    (model) => model.items.length > 1,
  );
  if (!hasRotating || catalogPaused || !isCatalogVisible()) return;

  catalogTimer = window.setInterval(
    advanceProductVariations,
    VARIATION_INTERVAL_MS,
  );
}

function buildProductFamilies(catalog) {
  const families = new Map();
  for (const ingredient of catalog) {
    const groupId = ingredient.variationGroup;
    if (!groupId) continue;
    if (!families.has(groupId)) families.set(groupId, []);
    families.get(groupId).push(ingredient);
  }
  return families;
}

function buildEntries(items, scores) {
  const entries = [];
  const groups = new Map();

  for (const ingredient of items) {
    const groupId = ingredient.variationGroup;
    if (!groupId) {
      entries.push({
        type: 'single',
        ingredient,
        score: scores.get(ingredient.id) ?? 0,
      });
      continue;
    }

    let entry = groups.get(groupId);
    if (!entry) {
      entry = {
        type: 'group',
        groupId,
        title: ingredient.variationGroupTitle || 'Варианты продукта',
        items: [],
        score: 0,
      };
      groups.set(groupId, entry);
      entries.push(entry);
    }
    entry.items.push(ingredient);
    const score = scores.get(ingredient.id);
    if (typeof score === 'number' && score > entry.score) {
      entry.score = score;
    }
  }

  return entries;
}

function sortEntries(entries, { isSearching, scores }) {
  return entries.sort((a, b) => {
    if (isSearching) {
      const scoreA =
        a.type === 'group' ? a.score : scores.get(a.ingredient.id) ?? 0;
      const scoreB =
        b.type === 'group' ? b.score : scores.get(b.ingredient.id) ?? 0;
      if (scoreA !== scoreB) return scoreB - scoreA;
    }

    const titleA = a.type === 'group' ? a.title : a.ingredient.name;
    const titleB = b.type === 'group' ? b.title : b.ingredient.name;
    return titleA.localeCompare(titleB, 'ru');
  });
}

function prepareEntries(entries, ui, scores) {
  catalogModels = new Map();
  ui.productFamilies ??= {};

  return entries.map((entry) => {
    if (entry.type === 'single') return entry;
    if (entry.items.length === 1) {
      return { type: 'single', ingredient: entry.items[0] };
    }

    const storedId = ui.productFamilies[entry.groupId];
    let activeIndex = -1;
    let bestIndex = -1;
    let bestScore = -1;

    // При поиске важнее показать вариант, который совпал с запросом,
    // а не тот, что был открыт в семействе раньше. scores содержит
    // только реально найденные продукты, даже если matchScore равен 0.
    entry.items.forEach((item, index) => {
      if (!scores.has(item.id)) return;
      const score = scores.get(item.id);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });

    if (bestIndex >= 0) {
      activeIndex = bestIndex;
      const storedIndex = entry.items.findIndex((item) => item.id === storedId);
      if (
        storedIndex >= 0 &&
        scores.get(entry.items[storedIndex].id) === bestScore
      ) {
        activeIndex = storedIndex;
      }
    }

    if (activeIndex < 0) {
      activeIndex = entry.items.findIndex((item) => item.id === storedId);
    }
    if (activeIndex < 0) activeIndex = 0;

    const model = {
      key: entry.groupId,
      groupId: entry.groupId,
      title: entry.title,
      items: entry.items,
      activeIndex,
    };
    catalogModels.set(model.key, model);
    ui.productFamilies[entry.groupId] = entry.items[activeIndex].id;
    return { ...entry, key: model.key, model };
  });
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

function productVariationToolbar() {
  return `
    <div class="variation-toolbar product-variation-toolbar" role="note">
      <span class="variation-toolbar-note">
        ${icon('clock')}
        <span data-product-variation-note>${
          catalogPaused
            ? 'Смена вариантов на паузе'
            : 'Варианты продуктов меняются каждые 60 секунд'
        }</span>
      </span>
      <button type="button" class="btn btn-ghost btn-sm" data-product-variation-toggle aria-pressed="${
        catalogPaused ? 'true' : 'false'
      }">${catalogPaused ? 'Включить смену' : 'Пауза'}</button>
    </div>`;
}

function productMainButton(ingredient, { isSelected, variant, animate = false }) {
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

  const media =
    imageMarkup(ingredient.image, {
      alt: '',
      fallback: ingredient.emoji,
    }) || escapeHtml(ingredient.emoji);

  return `
    <button type="button" class="product-card-main${animate ? ' is-new' : ''}" data-product="${escapeHtml(ingredient.id)}" aria-pressed="${isSelected}" aria-label="${isSelected ? 'Убрать' : 'Добавить'}: ${escapeHtml(ingredient.name)}">
      <span class="product-card-media category-${categoryTone(ingredient.category)}" aria-hidden="true">
        ${media}
      </span>
      <span class="product-card-body">
        <span class="product-name">${escapeHtml(ingredient.name)}</span>
        <span class="product-sub">${escapeHtml(sub)}</span>
        ${flags ? `<span class="product-flags">${flags}</span>` : ''}
      </span>
      <span class="product-check">${icon('check')}</span>
    </button>`;
}

function productInfoButton(ingredient) {
  return `
    <button type="button" class="product-info" data-info-product="${escapeHtml(ingredient.id)}" aria-label="Подробнее о продукте ${escapeHtml(ingredient.name)}">
      ${icon('info')}
    </button>`;
}

function productCard(ingredient, { isSelected, variant }) {
  return `
    <article class="product-card ${isSelected ? 'is-selected' : ''} ${ingredient.custom ? 'is-custom' : ''}">
      ${productMainButton(ingredient, { isSelected, variant })}
      ${productInfoButton(ingredient)}
    </article>`;
}

function productGroupCard(model, selected, ui) {
  const active = model.items[model.activeIndex];
  const isSelected = selected.has(active.id);
  const selectedCount = model.items.filter((item) => selected.has(item.id)).length;
  const variant = ui.productVariants?.[active.id] ?? '';

  return `
    <article class="product-card product-card--group ${isSelected ? 'is-selected' : ''} ${selectedCount ? 'has-selected' : ''}" data-product-variation-key="${escapeHtml(model.key)}">
      ${productMainButton(active, { isSelected, variant })}
      ${productInfoButton(active)}
      <div class="variation-strip product-variation-strip">
        <div class="variation-head">
          <span class="variation-family">${escapeHtml(model.title)}</span>
          <span class="variation-count">Вариант <span data-product-variation-current>${model.activeIndex + 1}</span> из ${model.items.length}${
            selectedCount ? ` · выбрано ${selectedCount}` : ''
          }</span>
        </div>
        <div class="variation-chips" role="group" aria-label="Варианты продукта: ${escapeHtml(model.title)}">
          ${model.items
            .map(
              (item, index) => `
                <button type="button" class="variation-chip product-variation-chip${index === model.activeIndex ? ' is-active' : ''}${selected.has(item.id) ? ' is-selected' : ''}" data-product-variation-index="${index}" aria-pressed="${index === model.activeIndex ? 'true' : 'false'}" aria-label="${escapeHtml(item.name)}" title="${escapeHtml(item.name)}">
                  ${escapeHtml(item.variationLabel || item.name)}${
                    selected.has(item.id)
                      ? `<span class="variation-chip-check" aria-hidden="true">${icon('check')}</span>`
                      : ''
                  }
                </button>`,
            )
            .join('')}
        </div>
      </div>
    </article>`;
}

function findProductVariationCard(key) {
  return (
    [...document.querySelectorAll('.product-card--group')].find(
      (card) => card.dataset.productVariationKey === key,
    ) ?? null
  );
}

function setCardVariation(model, card, index, animate) {
  if (!model.items.length) return;

  const nextIndex =
    ((Number(index) % model.items.length) + model.items.length) %
    model.items.length;
  model.activeIndex = nextIndex;

  const active = model.items[nextIndex];
  if (currentUi) {
    currentUi.productFamilies ??= {};
    currentUi.productFamilies[model.groupId] = active.id;
  }

  const mainButton = card.querySelector('.product-card-main');
  if (mainButton) {
    const template = document.createElement('template');
    template.innerHTML = productMainButton(active, {
      isSelected: currentSelected.has(active.id),
      variant: currentUi?.productVariants?.[active.id] ?? '',
      animate,
    }).trim();
    const nextButton = template.content.firstElementChild;
    if (nextButton) mainButton.replaceWith(nextButton);
  }

  const infoButton = card.querySelector('.product-info');
  if (infoButton) {
    const template = document.createElement('template');
    template.innerHTML = productInfoButton(active).trim();
    const nextInfo = template.content.firstElementChild;
    if (nextInfo) infoButton.replaceWith(nextInfo);
  }

  const isSelected = currentSelected.has(active.id);
  const hasSelected = model.items.some((item) => currentSelected.has(item.id));
  card.classList.toggle('is-selected', isSelected);
  card.classList.toggle('has-selected', hasSelected);

  const current = card.querySelector('[data-product-variation-current]');
  if (current) current.textContent = String(nextIndex + 1);

  for (const chip of card.querySelectorAll('[data-product-variation-index]')) {
    const isActive = Number(chip.dataset.productVariationIndex) === nextIndex;
    chip.classList.toggle('is-active', isActive);
    chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  centerActiveChip(card);
}

function centerActiveChip(card) {
  const strip = card.querySelector('.variation-chips');
  const active = card.querySelector('.variation-chip.is-active');
  if (!strip || !active || typeof strip.scrollTo !== 'function') return;

  const left = active.offsetLeft - (strip.clientWidth - active.clientWidth) / 2;
  const reduced = Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );

  strip.scrollTo({
    left: Math.max(0, left),
    behavior: reduced ? 'auto' : 'smooth',
  });
}

function updateProductVariationToolbar() {
  const button = document.querySelector('[data-product-variation-toggle]');
  if (button) {
    button.setAttribute('aria-pressed', catalogPaused ? 'true' : 'false');
    button.textContent = catalogPaused ? 'Включить смену' : 'Пауза';
  }

  const note = document.querySelector('[data-product-variation-note]');
  if (note) {
    note.textContent = catalogPaused
      ? 'Смена вариантов на паузе'
      : 'Варианты продуктов меняются каждые 60 секунд';
  }
}

function isCatalogVisible() {
  const panel = document.querySelector('[data-panel="3"]');
  return Boolean(panel && !panel.hidden);
}

function isCardEngaged(card) {
  if (card.contains(document.activeElement)) return true;
  try {
    return card.matches(':hover');
  } catch {
    return false;
  }
}

function advanceProductVariations() {
  if (catalogPaused || document.hidden || !isCatalogVisible()) return;

  if (document.querySelector('dialog[open]')) return;

  for (const card of document.querySelectorAll('.product-card--group')) {
    const model = catalogModels.get(card.dataset.productVariationKey);
    if (!model || model.items.length < 2) continue;
    if (isCardEngaged(card)) continue;

    setCardVariation(
      model,
      card,
      (model.activeIndex + 1) % model.items.length,
      true,
    );
  }
}

function plural(number, one, few, many) {
  const mod10 = number % 10;
  const mod100 = number % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
