import { APPLIANCES } from '../data/appliances.js';
import { buildIngredientMap } from '../data/ingredients.js';
import {
  applianceAvailability,
  getUnavailableSelected,
  getWaterSource,
} from '../core/constraints.js';
import { $, applianceCount, escapeHtml } from './dom.js';
import { icon } from './icons.js';
import { renderCatalogStep } from './catalog.js';

/* ---------- Шаг 1. Коммуникации ---------- */

export function renderUtilityStep(state) {
  const { utilities } = state;
  const ingredientById = buildIngredientMap(state.customProducts ?? []);
  const waterSource = getWaterSource(state, ingredientById);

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

  if (waterSource === 'none') {
    notes.push({
      type: 'danger',
      text: 'Воды нет — скроем супы, пасту, каши и всё, что варится.',
    });
  } else if (waterSource === 'stock') {
    notes.push({
      type: 'warn',
      text: 'Вода только из запаса — блюда с варкой остаются доступными.',
    });
  } else if (waterSource === 'product') {
    notes.push({
      type: 'warn',
      text: 'Водопровод отключён, но среди продуктов есть вода из запаса — готовка с водой доступна.',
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
    const availability = applianceAvailability(
      appliance.id,
      state.utilities,
      state.appliances,
    );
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
            ${
              appliance.energy === 'gas'
                ? 'газ'
                : appliance.energy === 'none'
                  ? 'на плите'
                  : 'электричество'
            }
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
  renderCatalogStep(state, ui);

  const ingredientById = buildIngredientMap(state.customProducts ?? []);
  const stockCount = state.products.filter((id) => ingredientById[id]?.stock).length;

  $('#selectedCount').innerHTML = `
    ${icon('basket')}
    <span>Выбрано: ${state.products.length}${stockCount ? ` · запас: ${stockCount}` : ''}</span>`;

  const button = $('#showResultsBtn');
  const count = match.total;
  button.innerHTML = `
    ${icon('sparkles')}
    <span>Показать блюда${count ? ` · ${count}` : ''}</span>`;

  const copyButton = $('#copyProductsBtn');
  if (copyButton) {
    const hasSelected = state.products.length > 0;
    copyButton.disabled = !hasSelected;
    copyButton.title = hasSelected
      ? 'Открыть список выбранных продуктов текстом'
      : 'Сначала выберите продукты';
  }

  $('#clearSearch').hidden = !ui.productQuery;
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
