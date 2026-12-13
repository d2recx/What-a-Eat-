import { CATEGORY_META } from '../data/recipes.js';
import { nutritionSummary } from '../core/nutrition.js';
import {
  $,
  applianceCount,
  escapeHtml,
  formatTime,
  recipeCount,
  servingsLabel,
} from './dom.js';
import { icon } from './icons.js';

export function renderResults(state, match) {
  const summary = $('#resultsSummary');
  const chips = $('#conditionChips');
  const content = $('#resultsContent');

  if (match.total === 0) {
    summary.textContent =
      'Пока ничего не нашлось. Попробуйте добавить продукты или изменить условия.';
  } else {
    const parts = [];
    if (match.ready.length) {
      parts.push(`${recipeCount(match.ready.length)} можно приготовить прямо сейчас`);
    }
    if (match.almost.length) {
      parts.push(`Ещё ${recipeCount(match.almost.length)} — не хватает 1–2 продуктов`);
    }
    summary.textContent = `${parts.join('. ')}.`;
  }

  chips.innerHTML = conditionChips(state, match);

  content.innerHTML = [
    readySection(match.ready),
    almostSection(match.almost),
    hiddenNote(match),
  ].join('');
}

function conditionChips(state, match) {
  const { utilities } = state;
  const items = [];

  if (match.waterSource === 'tap') {
    items.push({ tone: 'ok', icon: 'droplet', text: 'Вода есть' });
  } else if (match.waterSource === 'stock') {
    items.push({ tone: 'warn', icon: 'droplet', text: 'Вода из запаса' });
  } else if (match.waterSource === 'product') {
    items.push({ tone: 'warn', icon: 'droplet', text: 'Вода из продуктов' });
  } else {
    items.push({ tone: 'danger', icon: 'droplet', text: 'Без воды' });
  }

  if (utilities.gas && utilities.ignition) {
    items.push({ tone: 'ok', icon: 'flame', text: 'Газ есть' });
  } else if (utilities.gas && !utilities.ignition) {
    items.push({ tone: 'warn', icon: 'flame', text: 'Газ без огня' });
  } else {
    items.push({ tone: 'danger', icon: 'flame', text: 'Без газа' });
  }

  items.push({
    tone: utilities.electricity ? 'ok' : 'danger',
    icon: 'bolt',
    text: utilities.electricity ? 'Свет есть' : 'Без света',
  });

  items.push({
    tone: 'neutral',
    icon: 'stove',
    text: match.availableAppliances.size
      ? applianceCount(match.availableAppliances.size)
      : 'Без приборов',
  });

  return items
    .map(
      (item) => `
        <span class="condition-chip condition-chip--${item.tone}">
          ${icon(item.icon)}
          ${escapeHtml(item.text)}
        </span>`,
    )
    .join('');
}

function readySection(items) {
  return `
    <section class="result-section" aria-labelledby="readyTitle">
      <div class="result-section-head">
        <div class="result-section-title">
          <span class="result-dot result-dot--ready" aria-hidden="true"></span>
          <h3 id="readyTitle">Можно приготовить прямо сейчас</h3>
        </div>
        <span class="result-count result-count--ready">${items.length}</span>
      </div>
      <p class="result-sub">Все обязательные продукты есть, приборы и коммуникации подходят.</p>
      ${
        items.length
          ? `<div class="recipe-grid">${items.map((item) => recipeCard(item, 'ready')).join('')}</div>`
          : `
            <div class="result-empty">
              <span class="result-empty-emoji" aria-hidden="true">🍳</span>
              <h4>Пока нечего приготовить</h4>
              <p>Добавьте продукты, которые есть дома, или проверьте приборы.</p>
              <div class="result-empty-actions">
                <button type="button" class="btn btn-primary btn-sm" data-go="3">Добавить продукты</button>
                <button type="button" class="btn btn-ghost btn-sm" data-go="1">Изменить условия</button>
                <button type="button" class="btn btn-ghost btn-sm" data-open-recipe-editor>Создать своё блюдо</button>
              </div>
            </div>`
      }
    </section>`;
}

function almostSection(items) {
  return `
    <section class="result-section" aria-labelledby="almostTitle">
      <div class="result-section-head">
        <div class="result-section-title">
          <span class="result-dot result-dot--almost" aria-hidden="true"></span>
          <h3 id="almostTitle">Не хватает 1–2 продуктов</h3>
        </div>
        <span class="result-count result-count--almost">${items.length}</span>
      </div>
      <p class="result-sub">Приборы и коммуникации подходят — нужно докупить или найти пару продуктов.</p>
      ${
        items.length
          ? `<div class="recipe-grid">${items.map((item) => recipeCard(item, 'almost')).join('')}</div>`
          : `
            <div class="result-empty result-empty--small">
              <span class="result-empty-emoji" aria-hidden="true">🧺</span>
              <h4>Почти готовых нет</h4>
              <p>Либо всё есть, либо не хватает больше двух продуктов.</p>
            </div>`
      }
    </section>`;
}

function recipeCard(analysis, variant) {
  const { recipe, missing } = analysis;
  const meta = CATEGORY_META[recipe.category] ?? { label: 'Блюдо', color: 'green' };
  const equipmentText = recipe.equipment.length
    ? recipe.equipment.map((group) => group.label).join(' · ')
    : 'Без приборов';
  const isCustom = Boolean(recipe.custom);
  const nutrition = nutritionSummary(recipe);

  const status =
    variant === 'ready'
      ? `<span class="recipe-status recipe-status--ready">${icon('check')} Все продукты есть</span>`
      : `
        <span class="recipe-status recipe-status--almost">
          <span class="missing-label">${icon('warning')} Не хватает:</span>
          <span class="missing-chips">
            ${missing
              .map(
                (item) =>
                  `<span class="missing-chip">${escapeHtml(item.meta.emoji)} ${escapeHtml(item.meta.name)}</span>`,
              )
              .join('')}
          </span>
        </span>`;

  return `
    <button type="button" class="recipe-card ${isCustom ? 'is-custom' : ''}" data-recipe="${recipe.id}" aria-label="Открыть рецепт: ${escapeHtml(recipe.title)}">
      <span class="recipe-card-head">
        <span class="recipe-emoji cat-${meta.color}" aria-hidden="true">
          ${
            recipe.image
              ? `<img class="recipe-image" data-media-image src="${escapeHtml(recipe.image)}" alt="">`
              : escapeHtml(recipe.emoji)
          }
        </span>
        <span class="recipe-time">${icon('clock')} ${formatTime(recipe.time)}</span>
      </span>
      <span class="recipe-category">${meta.label}${isCustom ? ' · своё блюдо' : ''}</span>
      <span class="recipe-title">${escapeHtml(recipe.title)}</span>
      <span class="recipe-description">${escapeHtml(recipe.description)}</span>
      <span class="recipe-meta">
        ${icon('chef')}
        <span>${escapeHtml(equipmentText)}</span>
        <span class="meta-dot" aria-hidden="true">·</span>
        <span>${servingsLabel(recipe.servings)}</span>
        ${
          nutrition
            ? `<span class="meta-dot" aria-hidden="true">·</span><span>${escapeHtml(nutrition)}</span>`
            : ''
        }
      </span>
      ${status}
    </button>`;
}

function hiddenNote(match) {
  if (!match.hiddenTotal) return '';

  const reasons = [];
  if (match.hidden.equipment) {
    reasons.push(`${match.hidden.equipment} — нужны другие приборы`);
  }
  if (match.hidden.water) {
    reasons.push(`${match.hidden.water} — нужна вода`);
  }
  if (match.hidden.gas) {
    reasons.push(`${match.hidden.gas} — нужен газ`);
  }
  if (match.hidden.electricity) {
    reasons.push(`${match.hidden.electricity} — нужно электричество`);
  }
  if (match.hidden.ingredients) {
    reasons.push(`${match.hidden.ingredients} — не хватает 3+ продуктов`);
  }

  return `
    <div class="hidden-note">
      ${icon('info')}
      <span>
        Ещё ${recipeCount(match.hiddenTotal)} вне подборки: ${reasons.join(', ')}.
        Мы показываем только то, что реально приготовить в текущих условиях.
      </span>
    </div>`;
}
