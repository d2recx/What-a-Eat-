import {
  CATEGORY_BY_ID,
  buildIngredientMap,
} from '../data/ingredients.js';
import { macrosSummary, nutritionPer100 } from '../core/nutrition.js';
import { $, escapeHtml, imageMarkup } from './dom.js';
import { icon } from './icons.js';
import { categoryTone } from './catalog.js';

let active = null;

/** Открывает карточку продукта: описание, КБЖУ, хранение и варианты. */
export function openProductDialog(productId, state, ui) {
  const dialog = $('#productDialog');
  if (!dialog) return;

  const product = buildIngredientMap(state.customProducts ?? [])[productId];
  if (!product) return;

  active = { productId, state, ui };
  $('#productDialogContent').innerHTML = productDialogMarkup(product, state, ui);

  if (!dialog.open) dialog.showModal();
  document.body.classList.add('dialog-open');

  window.requestAnimationFrame(() => {
    dialog.querySelector('[data-close-product-dialog]')?.focus();
  });
}

export function initProductDialog() {
  const dialog = $('#productDialog');
  if (!dialog) return;

  dialog.addEventListener('click', (event) => {
    if (
      event.target === dialog ||
      event.target.closest('[data-close-product-dialog]')
    ) {
      dialog.close();
      return;
    }

    const variantButton = event.target.closest('[data-product-variant]');
    if (variantButton && active) {
      active.ui.productVariants ??= {};
      active.ui.productVariants[active.productId] = variantButton.dataset.productVariant;
      openProductDialog(active.productId, active.state, active.ui);
      return;
    }

    const toggle = event.target.closest('[data-product-toggle]');
    if (toggle && active) {
      document.dispatchEvent(
        new CustomEvent('product-toggle', { detail: { id: active.productId } }),
      );
      dialog.close();
    }
  });

  dialog.addEventListener('close', () => {
    active = null;
    if (!$('#recipeDialog')?.open && !$('#appDialog')?.open) {
      document.body.classList.remove('dialog-open');
    }
  });
}

function productDialogMarkup(product, state, ui) {
  const category = CATEGORY_BY_ID[product.category];
  const nutrition = nutritionPer100(product);
  const isSelected = state.products.includes(product.id);
  const variant = ui.productVariants?.[product.id] ?? '';

  const flags = [
    product.stock
      ? `<span class="product-flag">${icon('box')} запас</span>`
      : '',
    product.waterSource
      ? `<span class="product-flag">${icon('droplet')} заменяет воду</span>`
      : '',
    product.custom
      ? `<span class="product-flag">${icon('edit')} ваш продукт</span>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const image = imageMarkup(product.image, {
    className: 'product-dialog-image',
    alt: '',
    fallback: product.emoji,
  });

  const variants = product.variants?.length
    ? `<section class="product-dialog-block">
         <h3>Варианты</h3>
         <div class="variant-chips">
           ${product.variants
             .map(
               (item) => `
                 <button type="button" class="variant-chip ${variant === item ? 'is-active' : ''}" data-product-variant="${escapeHtml(item)}">
                   ${escapeHtml(item)}
                 </button>`,
             )
             .join('')}
         </div>
       </section>`
    : '';

  const nutritionBlock = nutrition
    ? `<section class="product-dialog-block">
         <div class="nutrition-head">
           <h3>Пищевая ценность</h3>
           <small>на 100 г</small>
         </div>
         <div class="nutrition-table">
           ${nutritionRow('Калории', nutrition.kcal, 'ккал')}
           ${nutritionRow('Белки', nutrition.protein, 'г')}
           ${nutritionRow('Жиры', nutrition.fat, 'г')}
           ${nutritionRow('Углеводы', nutrition.carbs, 'г')}
         </div>
         <p class="nutrition-note">${escapeHtml(macrosSummary(nutrition))}. Значения справочные.</p>
         ${
           product.nutritionNote
             ? `<p class="nutrition-note">${escapeHtml(product.nutritionNote)}</p>`
             : ''
         }
       </section>`
    : '';

  return `
    <div class="product-dialog-hero category-${categoryTone(product.category)}">
      <button type="button" class="dialog-close" data-close-product-dialog aria-label="Закрыть карточку продукта">
        ${icon('close')}
      </button>
      <span class="product-dialog-emoji" aria-hidden="true">${
        image || escapeHtml(product.emoji)
      }</span>
      <span class="eyebrow">${category ? `${category.emoji} ${escapeHtml(category.name)}` : 'Продукт'}</span>
      <h2 id="productDialogTitle">${escapeHtml(product.name)}</h2>
      ${flags ? `<div class="product-flags product-flags--dialog">${flags}</div>` : ''}
    </div>

    <div class="product-dialog-body">
      <p class="product-dialog-description">${escapeHtml(
        product.description || 'Описание продукта пока не добавлено.',
      )}</p>

      ${nutritionBlock}

      <section class="product-dialog-block">
        <h3>Как хранить</h3>
        <p class="product-dialog-text">${escapeHtml(
          product.storage || 'Храните согласно сроку на упаковке.',
        )}</p>
      </section>

      ${variants}
    </div>

    <footer class="dialog-footer">
      <span class="dialog-footer-note">${icon('info')} КБЖУ указаны приблизительно.</span>
      <div class="dialog-footer-actions">
        <button type="button" class="btn btn-ghost" data-close-product-dialog>Закрыть</button>
        <button type="button" class="btn ${isSelected ? 'btn-ghost' : 'btn-primary'}" data-product-toggle>
          ${icon(isSelected ? 'close' : 'plus')}
          ${isSelected ? 'Убрать из выбранных' : 'Добавить в продукты'}
        </button>
      </div>
    </footer>`;
}

function nutritionRow(label, value, unit) {
  const text =
    value === null || value === undefined ? '—' : `${value} ${unit}`;
  return `
    <div class="nutrition-row">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(text)}</strong>
    </div>`;
}
