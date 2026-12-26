import { CATEGORY_META } from '../data/recipes.js';
import {
  macrosSummary,
  nutritionPerPortion,
  nutritionSourceLabel,
} from '../core/nutrition.js';
import { recipeSourceInfo } from '../core/recipe-source.js';
import { $, escapeHtml, formatTime, imageMarkup, servingsLabel } from './dom.js';
import { icon } from './icons.js';

const DIFFICULTY_LABELS = {
  easy: 'просто',
  medium: 'средне',
};

export function openRecipeDialog(analysis) {
  const dialog = $('#recipeDialog');
  const { recipe } = analysis;

  if (dialog.open) dialog.close();
  $('#recipeDialogContent').innerHTML = dialogMarkup(analysis);
  dialog.showModal();
  document.body.classList.add('dialog-open');

  window.requestAnimationFrame(() => {
    dialog.querySelector('[data-close-dialog]')?.focus();
  });

  // Кнопка «Редактировать» есть только у своих блюд.
  if (recipe.custom) {
    $('#recipeDialog')?.setAttribute('data-custom-recipe', recipe.id);
  }
}

export function initRecipeDialog() {
  const dialog = $('#recipeDialog');

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close-dialog]')) {
      dialog.close();
    }
  });

  dialog.addEventListener('close', () => {
    document.body.classList.remove('dialog-open');
    dialog.removeAttribute('data-custom-recipe');
  });
}

function dialogMarkup(analysis) {
  const { recipe, missing, have, optional, equipment, requiredCount } = analysis;
  const meta = CATEGORY_META[recipe.category] ?? { label: 'Блюдо', color: 'green' };
  const statusById = new Map();

  for (const item of have) {
    statusById.set(item.id, { item, status: item.pantry ? 'pantry' : 'have' });
  }
  for (const item of missing) {
    statusById.set(item.id, { item, status: 'missing' });
  }
  for (const item of optional) {
    statusById.set(item.id, { item, status: 'optional' });
  }

  const ingredientRows = (recipe.ingredients ?? [])
    .map((ingredient) => {
      const entry = statusById.get(ingredient.id) ?? {
        item: { ...ingredient, meta: { name: ingredient.id, emoji: '•' } },
        status: 'missing',
      };
      return ingredientRow(entry.item, entry.status);
    })
    .join('');

  const equipmentRows = equipment.groups.length
    ? equipment.groups
        .map(
          (group) => `
            <li class="equipment-item ${group.ok ? 'is-ok' : 'is-missing'}">
              ${icon(group.ok ? 'check' : 'warning')}
              <span>${escapeHtml(group.label)}</span>
              <small>${group.ok ? 'доступно' : 'недоступно'}</small>
            </li>`,
        )
        .join('')
    : `<li class="equipment-item is-ok">${icon('check')}<span>Можно без приборов</span><small>доступно</small></li>`;

  const conditionRows = conditionsMarkup(analysis);
  const portion = nutritionPerPortion(recipe);
  const nutritionBlock = `
    <section class="dialog-block">
      <h3>На одну порцию</h3>
      ${
        portion
          ? `<div class="nutrition-table">
               <div class="nutrition-row"><span>Калории</span><strong>${nutritionValue(portion.kcal, 'ккал')}</strong></div>
               <div class="nutrition-row"><span>Белки</span><strong>${nutritionValue(portion.protein, 'г')}</strong></div>
               <div class="nutrition-row"><span>Жиры</span><strong>${nutritionValue(portion.fat, 'г')}</strong></div>
               <div class="nutrition-row"><span>Углеводы</span><strong>${nutritionValue(portion.carbs, 'г')}</strong></div>
             </div>
             <p class="nutrition-note">${escapeHtml(macrosSummary(portion))}${
               portion.weight ? ` · примерно ${portion.weight} г` : ''
             }. Значения справочные.${
               recipe.nutritionNote ? ` ${escapeHtml(recipe.nutritionNote)}` : ''
             }</p>
             ${
               nutritionSourceLabel(portion.source)
                 ? `<p class="nutrition-note">${escapeHtml(nutritionSourceLabel(portion.source))}.</p>`
                 : ''
             }`
          : '<p class="product-dialog-text">КБЖУ для этого блюда пока не указаны.</p>'
      }
      <p class="dialog-storage">${icon('box')} <span>${escapeHtml(recipe.storage || 'Храните готовое блюдо в холодильнике не дольше 2 суток.')}</span></p>
    </section>`;

  const source = recipeSourceInfo(recipe);
  const sourceLink = source.url
    ? ` · <a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">
         ${escapeHtml(source.site || 'страница рецепта')}
       </a>`
    : '';
  const sourceAuthor = source.author
    ? ` · автор: ${escapeHtml(source.author)}`
    : '';
  const sourceBlock = `<section class="dialog-block dialog-source-block">
      <h3>Источник</h3>
      <p class="dialog-source">
        ${icon('info')}
        <span>
          <strong>${escapeHtml(source.badge)}</strong> — ${escapeHtml(source.label)}${sourceAuthor}${sourceLink}
        </span>
      </p>
    </section>`;

  const missingBanner = missing.length
    ? `<div class="dialog-missing">
         <span class="dialog-missing-label">${icon('warning')} Не хватает:</span>
         <span class="missing-chips">
           ${missing
             .map(
               (item) =>
                 `<span class="missing-chip">${escapeHtml(item.meta.emoji)} ${escapeHtml(item.meta.name)}</span>`,
             )
             .join('')}
         </span>
       </div>`
    : `<div class="dialog-ready">${icon('check')} Все обязательные продукты есть</div>`;

  return `
    <div class="dialog-hero cat-${meta.color}">
      <button type="button" class="dialog-close" data-close-dialog aria-label="Закрыть рецепт">
        ${icon('close')}
      </button>
      <span class="dialog-emoji" aria-hidden="true">
        ${
          imageMarkup(recipe.image, {
            className: 'recipe-image',
            alt: '',
            fallback: recipe.emoji,
          }) || escapeHtml(recipe.emoji)
        }
      </span>
      <span class="eyebrow">${meta.label}${recipe.custom ? ' · своё блюдо' : ''}</span>
      <h2 id="recipeDialogTitle">${escapeHtml(recipe.title)}</h2>
      <p>${escapeHtml(recipe.description)}</p>
      <div class="dialog-meta">
        <span>${icon('clock')} ${formatTime(recipe.time)}</span>
        <span>${icon('chef')} ${servingsLabel(recipe.servings)}</span>
        <span>${icon('sparkles')} ${DIFFICULTY_LABELS[recipe.difficulty] ?? 'просто'}</span>
      </div>
    </div>

    <div class="dialog-body">
      <div class="dialog-column">
        <section class="dialog-block">
          <div class="dialog-block-head">
            <h3>Ингредиенты</h3>
            <span class="dialog-badge">${have.length} из ${requiredCount}</span>
          </div>
          ${missingBanner}
          <ul class="ingredient-list">${ingredientRows}</ul>
        </section>

        ${nutritionBlock}

        <section class="dialog-block">
          <h3>Что понадобится</h3>
          <ul class="equipment-list">
            ${equipmentRows}
            ${conditionRows}
          </ul>
        </section>
      </div>

      <div class="dialog-column">
        <section class="dialog-block">
          <h3>Как готовить</h3>
          <ol class="cook-steps">
            ${(recipe.steps ?? [])
              .map(
                (step, index) => `
                  <li>
                    <span class="cook-step-num">${index + 1}</span>
                    <p>${escapeHtml(step)}</p>
                  </li>`,
              )
              .join('')}
          </ol>
        </section>

        ${
          recipe.tips
            ? `<div class="dialog-tip">${icon('info')}<p>${escapeHtml(recipe.tips)}</p></div>`
            : ''
        }

        ${sourceBlock}
      </div>
    </div>

    <footer class="dialog-footer">
      <span class="dialog-footer-note">${icon('info')} Количество продуктов можно менять по вкусу.</span>
      <div class="dialog-footer-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-share-recipe="${escapeHtml(recipe.id)}">${icon('upload')} Поделиться</button>
        ${
          recipe.custom
            ? `<button type="button" class="btn btn-ghost btn-sm" data-edit-recipe="${recipe.id}">${icon('edit')} Редактировать</button>`
            : ''
        }
        <button type="button" class="btn btn-primary" data-close-dialog>Готово</button>
      </div>
    </footer>`;
}

function conditionsMarkup(analysis) {
  const { recipe, conditions } = analysis;
  const rows = [];

  if (conditions.water.required) {
    const sourceLabels = {
      tap: 'есть',
      stock: 'из запаса',
      product: 'из продуктов',
      none: 'нет',
    };
    rows.push(`
      <li class="equipment-item ${analysis.waterOk ? 'is-ok' : 'is-missing'}">
        ${icon(analysis.waterOk ? 'check' : 'warning')}
        <span>Вода для готовки</span>
        <small>${sourceLabels[conditions.water.source] ?? (analysis.waterOk ? 'есть' : 'нет')}</small>
      </li>`);
  } else {
    rows.push(`
      <li class="equipment-item is-muted">
        ${icon('droplet')}
        <span>Вода не понадобится</span>
        <small>можно без воды</small>
      </li>`);
  }

  if (conditions.gas.required) {
    rows.push(`
      <li class="equipment-item ${conditions.gas.ok ? 'is-ok' : 'is-missing'}">
        ${icon(conditions.gas.ok ? 'check' : 'warning')}
        <span>Газ</span>
        <small>${conditions.gas.ok ? 'есть' : 'нет'}</small>
      </li>`);
  }

  if (conditions.electricity.required) {
    rows.push(`
      <li class="equipment-item ${conditions.electricity.ok ? 'is-ok' : 'is-missing'}">
        ${icon(conditions.electricity.ok ? 'check' : 'warning')}
        <span>Электричество</span>
        <small>${conditions.electricity.ok ? 'есть' : 'нет'}</small>
      </li>`);
  }

  return rows.join('');
}

function nutritionValue(value, unit) {
  return value === null || value === undefined ? '—' : `${value} ${unit}`;
}

function ingredientRow(item, status) {
  const meta = item.meta ?? { name: item.id, emoji: '•' };

  const statusMap = {
    have: { className: 'is-have', label: 'есть', iconName: 'check' },
    pantry: { className: 'is-pantry', label: 'база', iconName: null },
    missing: { className: 'is-missing', label: 'нет', iconName: null },
    optional: { className: 'is-optional', label: 'по желанию', iconName: null },
  };
  const state = statusMap[status] ?? statusMap.missing;
  const coveredBy = item.coveredBy;
  const label =
    status === 'have' && coveredBy
      ? `есть (из: ${coveredBy.name.toLowerCase()})`
      : state.label;

  return `
    <li class="ingredient-item ${state.className}">
      <span class="ingredient-emoji" aria-hidden="true">${escapeHtml(meta.emoji ?? '•')}</span>
      <span class="ingredient-name">${escapeHtml(meta.name)}</span>
      <span class="ingredient-amount">${escapeHtml(item.amount ?? '')}</span>
      <span class="ingredient-status">
        ${state.iconName ? icon(state.iconName) : ''}
        ${escapeHtml(label)}
      </span>
    </li>`;
}
