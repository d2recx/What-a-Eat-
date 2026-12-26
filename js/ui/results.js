import { CATEGORY_META } from '../data/recipes.js';
import { nutritionSummary } from '../core/nutrition.js';
import { recipeSourceInfo } from '../core/recipe-source.js';
import {
  $,
  applianceCount,
  escapeHtml,
  formatTime,
  imageMarkup,
  recipeCount,
  servingsLabel,
  variationCount,
} from './dom.js';
import { icon } from './icons.js';

const VARIATION_INTERVAL_MS = 60_000;

let variationCards = new Map();
let variationTimer = null;
let variationPaused = false;

export function renderResults(state, match) {
  const summary = $('#resultsSummary');
  const chips = $('#conditionChips');
  const content = $('#resultsContent');

  const readyGroups = groupAnalyses(match.ready);
  const almostGroups = groupAnalyses(match.almost);
  const registry = new Map();
  const readyCards = prepareCards(readyGroups, 'ready', registry);
  const almostCards = prepareCards(almostGroups, 'almost', registry);
  const hasRotating = [...registry.values()].some(
    (model) => model.analyses.length > 1,
  );

  if (match.total === 0) {
    summary.textContent =
      'Пока ничего не нашлось. Попробуйте добавить продукты или изменить условия.';
  } else {
    const parts = [];
    if (match.ready.length) {
      parts.push(
        readyCards.length < match.ready.length
          ? `Готово ${recipeCount(readyCards.length)} (${variationCount(match.ready.length)})`
          : `${recipeCount(match.ready.length)} можно приготовить прямо сейчас`,
      );
    }
    if (match.almost.length) {
      parts.push(
        almostCards.length < match.almost.length
          ? `Ещё ${recipeCount(almostCards.length)} (${variationCount(match.almost.length)}) — не хватает 1–2 продуктов`
          : `Ещё ${recipeCount(match.almost.length)} — не хватает 1–2 продуктов`,
      );
    }
    summary.textContent = `${parts.join('. ')}.`;
  }

  chips.innerHTML = conditionChips(state, match);
  variationCards = registry;

  content.innerHTML = [
    hasRotating ? variationToolbar() : '',
    readySection(readyCards),
    almostSection(almostCards),
    hiddenNote(match),
  ].join('');

  syncVariationTimer();
}

export function selectVariation(key, index) {
  const model = variationCards.get(key);
  if (!model) return false;

  const card = findVariationCard(key);
  if (!card) return false;

  setCardVariation(model, card, Number(index), true);
  return true;
}

export function toggleVariationRotation() {
  variationPaused = !variationPaused;
  syncVariationTimer();
  updateVariationToolbar();
  return variationPaused;
}

function groupAnalyses(items) {
  const result = [];
  const groups = new Map();

  for (const analysis of items) {
    const groupId = analysis.recipe.variationGroup;
    if (!groupId) {
      result.push({ type: 'single', analysis });
      continue;
    }

    let group = groups.get(groupId);
    if (!group) {
      group = {
        type: 'group',
        groupId,
        title: analysis.recipe.variationGroupTitle || 'Варианты блюда',
        analyses: [],
      };
      groups.set(groupId, group);
      result.push(group);
    }
    group.analyses.push(analysis);
  }

  return result;
}

function prepareCards(entries, variant, registry) {
  return entries.map((entry) => {
    if (entry.type !== 'group') return entry;
    if (entry.analyses.length === 1) {
      return { type: 'single', analysis: entry.analyses[0] };
    }

    const key = `${variant}:${entry.groupId}`;
    registry.set(key, {
      key,
      variant,
      groupId: entry.groupId,
      title: entry.title,
      analyses: entry.analyses,
      activeIndex: 0,
    });
    return { ...entry, key };
  });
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

function variationToolbar() {
  return `
    <div class="variation-toolbar" role="note">
      <span class="variation-toolbar-note">
        ${icon('clock')}
        <span data-variation-note>${
          variationPaused
            ? 'Смена вариантов на паузе'
            : 'Варианты блюд меняются каждые 60 секунд'
        }</span>
      </span>
      <button type="button" class="btn btn-ghost btn-sm" data-variation-toggle aria-pressed="${
        variationPaused ? 'true' : 'false'
      }">${variationPaused ? 'Включить смену' : 'Пауза'}</button>
    </div>`;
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
          ? `<div class="recipe-grid">${items.map((item) => cardMarkup(item, 'ready')).join('')}</div>`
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
          ? `<div class="recipe-grid">${items.map((item) => cardMarkup(item, 'almost')).join('')}</div>`
          : `
            <div class="result-empty result-empty--small">
              <span class="result-empty-emoji" aria-hidden="true">🧺</span>
              <h4>Почти готовых нет</h4>
              <p>Либо всё есть, либо не хватает больше двух продуктов.</p>
            </div>`
      }
    </section>`;
}

function cardMarkup(entry, variant) {
  if (entry.type === 'group') return recipeGroupCard(entry, variant);
  return recipeCard(entry.analysis, variant);
}

function recipeCard(analysis, variant) {
  const { recipe } = analysis;
  const isCustom = Boolean(recipe.custom);

  return `
    <button type="button" class="recipe-card ${isCustom ? 'is-custom' : ''}" data-recipe="${escapeHtml(recipe.id)}" aria-label="Открыть рецепт: ${escapeHtml(recipe.title)}">
      ${recipeCardContent(analysis, variant)}
    </button>`;
}

function recipeCardOpen(analysis, variant, animate = false) {
  const { recipe } = analysis;

  return `
    <button type="button" class="recipe-card-open${animate ? ' is-new' : ''}" data-recipe="${escapeHtml(recipe.id)}" aria-label="Открыть рецепт: ${escapeHtml(recipe.title)}">
      ${recipeCardContent(analysis, variant)}
    </button>`;
}

function recipeCardContent(analysis, variant) {
  const { recipe, missing } = analysis;
  const meta = CATEGORY_META[recipe.category] ?? { label: 'Блюдо', color: 'green' };
  const equipmentText = recipe.equipment.length
    ? recipe.equipment.map((group) => group.label).join(' · ')
    : 'Без приборов';
  const isCustom = Boolean(recipe.custom);
  const nutrition = nutritionSummary(recipe);
  const source = recipeSourceInfo(recipe);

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
    <span class="recipe-card-head">
      <span class="recipe-emoji cat-${meta.color}" aria-hidden="true">
        ${
          recipe.image
            ? imageMarkup(recipe.image, {
                className: 'recipe-image',
                alt: '',
                fallback: recipe.emoji,
              }) || escapeHtml(recipe.emoji)
            : escapeHtml(recipe.emoji)
        }
      </span>
      <span class="recipe-time">${icon('clock')} ${formatTime(recipe.time)}</span>
    </span>
    <span class="recipe-category-row">
      <span class="recipe-category">${meta.label}${isCustom ? ' · своё блюдо' : ''}</span>
      <span class="recipe-source-badge">${escapeHtml(source.badge)}</span>
    </span>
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
    ${status}`;
}

function recipeGroupCard(group, variant) {
  const active = group.analyses[0];
  const total = group.analyses.length;

  return `
    <article class="recipe-card recipe-card--group" data-variation-key="${escapeHtml(group.key)}" data-card-variant="${escapeHtml(variant)}">
      ${recipeCardOpen(active, variant)}
      <div class="variation-strip">
        <div class="variation-head">
          <span class="variation-family">${escapeHtml(group.title)}</span>
          <span class="variation-count">Вариант <span data-variation-current>1</span> из ${total}</span>
        </div>
        <div class="variation-chips" role="group" aria-label="Варианты блюда: ${escapeHtml(group.title)}">
          ${group.analyses
            .map(
              (analysis, index) => `
                <button type="button" class="variation-chip${index === 0 ? ' is-active' : ''}" data-variation-index="${index}" aria-pressed="${index === 0 ? 'true' : 'false'}" title="${escapeHtml(analysis.recipe.title)}">
                  ${escapeHtml(analysis.recipe.variationLabel || analysis.recipe.title)}
                </button>`,
            )
            .join('')}
        </div>
      </div>
    </article>`;
}

function findVariationCard(key) {
  return (
    [...document.querySelectorAll('.recipe-card--group')].find(
      (card) => card.dataset.variationKey === key,
    ) ?? null
  );
}

function setCardVariation(model, card, index, animate) {
  if (!model.analyses.length) return;

  const nextIndex =
    ((Number(index) % model.analyses.length) + model.analyses.length) %
    model.analyses.length;
  model.activeIndex = nextIndex;

  const analysis = model.analyses[nextIndex];
  const openButton = card.querySelector('.recipe-card-open');

  if (openButton) {
    const template = document.createElement('template');
    template.innerHTML = recipeCardOpen(analysis, model.variant, animate).trim();
    const nextButton = template.content.firstElementChild;
    if (nextButton) openButton.replaceWith(nextButton);
  }

  const current = card.querySelector('[data-variation-current]');
  if (current) current.textContent = String(nextIndex + 1);

  for (const chip of card.querySelectorAll('[data-variation-index]')) {
    const isActive = Number(chip.dataset.variationIndex) === nextIndex;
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

function syncVariationTimer() {
  if (variationTimer) {
    window.clearInterval(variationTimer);
    variationTimer = null;
  }

  const hasRotating = [...variationCards.values()].some(
    (model) => model.analyses.length > 1,
  );
  if (!hasRotating || variationPaused) return;

  variationTimer = window.setInterval(advanceVariations, VARIATION_INTERVAL_MS);
}

function updateVariationToolbar() {
  const button = document.querySelector('[data-variation-toggle]');
  if (button) {
    button.setAttribute('aria-pressed', variationPaused ? 'true' : 'false');
    button.textContent = variationPaused ? 'Включить смену' : 'Пауза';
  }

  const note = document.querySelector('[data-variation-note]');
  if (note) {
    note.textContent = variationPaused
      ? 'Смена вариантов на паузе'
      : 'Варианты блюд меняются каждые 60 секунд';
  }
}

function isCardEngaged(card) {
  if (card.contains(document.activeElement)) return true;
  try {
    return card.matches(':hover');
  } catch {
    return false;
  }
}

function advanceVariations() {
  if (variationPaused || document.hidden) return;

  const panel = document.querySelector('[data-panel="results"]');
  if (!panel || panel.hidden) return;

  if (document.querySelector('dialog[open]')) return;

  for (const card of document.querySelectorAll('.recipe-card--group')) {
    const model = variationCards.get(card.dataset.variationKey);
    if (!model || model.analyses.length < 2) continue;
    if (isCardEngaged(card)) continue;

    setCardVariation(
      model,
      card,
      (model.activeIndex + 1) % model.analyses.length,
      true,
    );
  }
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
