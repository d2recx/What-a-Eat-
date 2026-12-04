import { APPLIANCES } from '../data/appliances.js';
import {
  CATEGORIES,
  INGREDIENT_BY_ID,
  SELECTABLE_INGREDIENTS,
} from '../data/ingredients.js';
import {
  applianceAvailability,
  getUnavailableSelected,
} from '../core/constraints.js';
import { matchesQuery } from '../core/search.js';
import {
  $,
  applianceCount,
  escapeHtml,
} from './dom.js';
import { icon } from './icons.js';

/* ---------- Шаг 1. Коммуникации ---------- */

export function renderUtilityStep(state) {
  const { utilities } = state;

  document.querySelectorAll('[data-utility]').forEach((button) => {
    const key = button.dataset.utility;
    const isOn = Boolean(utilities[key]);
    button.classList.toggle('is-on', isOn);
    button.setAttribute('aria-pressed', String(isOn));
  });

  const waterStockCard = $('#waterStockCard');
  waterStockCard.hidden = utilities.water;
  $('#waterStock').checked = Boolean(utilities.waterStock);

  const ignitionCard = $('#ignitionCard');
  ignitionCard.hidden = !utilities.gas;
  $('#ignition').checked = Boolean(utilities.ignition);

  const notes = [];

  if (!utilities.water && !utilities.waterStock) {
    notes.push({
      type: 'danger',
      text: 'Воды нет — скроем супы, пасту, каши и всё, что варится.',
    });
  }
  if (!utilities.water && utilities.waterStock) {
    notes.push({
      type: 'warn',
      text: 'Вода только из запаса — блюда с варкой остаются доступными.',
    });
  }
  if (!utilities.gas) {
    notes.push({
      type: 'warn',
      text: 'Газ отключён: газовая плита и духовка не работают.',
    });
  }
  if (utilities.gas && !utilities.ignition) {
    notes.push({
      type: 'warn',
      text: 'Газ есть, но зажечь нечем — газовые приборы недоступны.',
    });
  }
  if (!utilities.electricity) {
    notes.push({
      type: 'warn',
      text: 'Света нет: электроприборы не работают, газовая плита остаётся.',
    });
  }
  if (!notes.length) {
    notes.push({
      type: 'ok',
      text: 'Все коммуникации на месте — можно готовить почти всё.',
    });
  }

  const iconFor = { ok: 'check', warn: 'warning', danger: 'warning' };

  $('#utilitySummary').innerHTML = notes
    .map(
      (note) => `
        <div class="summary-line summary-line--${note.type}">
          ${icon(iconFor[note.type])}
          <span>${escapeHtml(note.text)}</span>
        </div>`,
    )
    .join('');
}

/* ---------- Шаг 2. Приборы ---------- */

export function renderApplianceStep(state) {
  const grid = $('#applianceGrid');
  const selected = new Set(state.appliances);

  const cards = APPLIANCES.map((appliance) => {
    const availability = applianceAvailability(appliance.id, state.utilities);
    const isSelected = selected.has(appliance.id);
    const classes = [
      'appliance-card',
      isSelected ? 'is-selected' : '',
      availability.available ? '' : 'is-unavailable',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <button type="button" class="${classes}" data-appliance="${appliance.id}" aria-pressed="${isSelected}">
        <span class="appliance-check">${icon('check')}</span>
        <span class="appliance-icon">${icon(appliance.icon)}</span>
        <span class="appliance-name">${escapeHtml(appliance.name)}</span>
        <span class="appliance-hint">${escapeHtml(appliance.hint)}</span>
        <span class="appliance-badges">
          <span class="energy-badge energy-badge--${appliance.energy}">
            ${appliance.energy === 'gas' ? 'газ' : 'электричество'}
          </span>
          ${
            availability.available
              ? ''
              : `<span class="availability-badge">${escapeHtml(availability.reason)}</span>`
          }
        </span>
      </button>`;
  });

  const noneSelected = state.appliances.length === 0;
  cards.push(`
    <button type="button" class="appliance-card appliance-card--none ${noneSelected ? 'is-selected' : ''}" data-appliance="none" aria-pressed="${noneSelected}">
      <span class="appliance-check">${icon('check')}</span>
      <span class="appliance-icon">${icon('chef')}</span>
      <span class="appliance-name">Без приборов</span>
      <span class="appliance-hint">Только блюда без готовки</span>
      <span class="appliance-badges">
        <span class="energy-badge energy-badge--none">0 приборов</span>
      </span>
    </button>`);

  grid.innerHTML = cards.join('');

  const unavailable = getUnavailableSelected(state);
  const availableCount = state.appliances.filter(
    (id) => applianceAvailability(id, state.utilities).available,
  ).length;
  const summary = $('#applianceSummary');

  if (noneSelected) {
    summary.innerHTML = `
      <div class="summary-line summary-line--ok">
        ${icon('info')}
        <span>Режим «без приборов»: покажем только блюда, которые не нужно готовить.</span>
      </div>`;
  } else if (unavailable.length) {
    const names = unavailable
      .map(({ appliance, reason }) => `${appliance.name} (${reason.toLowerCase()})`)
      .join(', ');
    summary.innerHTML = `
      <div class="summary-line summary-line--warn">
        ${icon('warning')}
        <span>${applianceCount(unavailable.length)} сейчас ${unavailable.length === 1 ? 'недоступен' : 'недоступны'}: ${escapeHtml(names)}. В подборе они не участвуют.</span>
      </div>`;
  } else {
    summary.innerHTML = `
      <div class="summary-line summary-line--ok">
        ${icon('check')}
        <span>${applianceCount(availableCount)} ${availableCount === 1 ? 'готов' : 'готовы'} к работе. Учтём их при подборе.</span>
      </div>`;
  }
}

/* ---------- Шаг 3. Продукты ---------- */

export function renderProductStep(state, match, ui) {
  renderCategories(state, ui);
  renderProducts(state, ui);

  $('#selectedCount').innerHTML = `
    ${icon('basket')}
    <span>Выбрано: ${state.products.length}</span>`;

  const button = $('#showResultsBtn');
  const count = match.total;
  button.innerHTML = `
    ${icon('sparkles')}
    <span>Показать блюда${count ? ` · ${count}` : ''}</span>`;

  $('#clearSearch').hidden = !ui.productQuery;
}

function renderCategories(state, ui) {
  const selectedByCategory = new Map();
  for (const id of state.products) {
    const category = INGREDIENT_BY_ID[id]?.category;
    if (category) {
      selectedByCategory.set(category, (selectedByCategory.get(category) ?? 0) + 1);
    }
  }

  const chips = [
    `<button type="button" class="category-chip ${ui.productCategory === 'all' ? 'is-active' : ''}" data-category="all" role="tab" aria-selected="${ui.productCategory === 'all'}">
      Все
      ${state.products.length ? `<span class="category-count">${state.products.length}</span>` : ''}
    </button>`,
  ];

  for (const category of CATEGORIES) {
    if (category.id === 'pantry') continue;
    const count = selectedByCategory.get(category.id) ?? 0;
    const isActive = ui.productCategory === category.id;
    chips.push(`
      <button type="button" class="category-chip ${isActive ? 'is-active' : ''}" data-category="${category.id}" role="tab" aria-selected="${isActive}">
        <span aria-hidden="true">${category.emoji}</span>
        ${escapeHtml(category.name)}
        ${count ? `<span class="category-count">${count}</span>` : ''}
      </button>`);
  }

  $('#categoryTabs').innerHTML = chips.join('');
}

function renderProducts(state, ui) {
  const selected = new Set(state.products);
  const items = SELECTABLE_INGREDIENTS.filter((ingredient) => {
    const inCategory = ui.productCategory === 'all' || ingredient.category === ui.productCategory;
    return inCategory && matchesQuery(ingredient, ui.productQuery);
  });

  const grid = $('#productGrid');
  const empty = $('#productEmpty');

  empty.hidden = items.length > 0;

  grid.innerHTML = items
    .map((ingredient) => {
      const isSelected = selected.has(ingredient.id);
      return `
        <button type="button" class="product-chip ${isSelected ? 'is-selected' : ''}" data-product="${ingredient.id}" aria-pressed="${isSelected}">
          <span class="product-emoji" aria-hidden="true">${ingredient.emoji}</span>
          <span class="product-name">${escapeHtml(ingredient.name)}</span>
          <span class="product-check">${icon('check')}</span>
        </button>`;
    })
    .join('');

  if (!items.length) {
    const message = ui.productQuery
      ? `По запросу «${escapeHtml(ui.productQuery)}» ничего не нашлось.`
      : 'В этой категории пока нет продуктов.';
    empty.querySelector('p').textContent = message;
  }
}

/* ---------- Навигация ---------- */

export function renderStepper(step) {
  const order = { 1: 1, 2: 2, 3: 3, results: 4 };
  const current = order[step] ?? 1;

  document.querySelectorAll('.step-tab').forEach((tab) => {
    const target = tab.dataset.go;
    const isActive = String(target) === String(step);
    tab.classList.toggle('is-active', isActive);
    tab.classList.toggle('is-done', (order[target] ?? 0) < current);

    if (isActive) {
      tab.setAttribute('aria-current', 'step');
    } else {
      tab.removeAttribute('aria-current');
    }
  });
}
