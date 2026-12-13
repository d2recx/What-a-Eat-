import { APPLIANCES } from '../data/appliances.js';
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  buildIngredientMap,
  getIngredientCatalog,
} from '../data/ingredients.js';
import { CATEGORY_META } from '../data/recipes.js';
import {
  getState,
  replaceState,
  resetAllData,
  setState,
} from '../state.js';
import { downloadBackup, parseBackup } from '../core/backup.js';
import { makeId } from '../core/ids.js';
import {
  fetchRecipeFromUrl,
  parseRecipeText,
  validateImportedDraft,
} from '../core/recipe-import.js';
import { normalize } from '../core/search.js';
import { $, escapeHtml, formatTime } from './dom.js';
import { icon } from './icons.js';
import { showToast } from './toast.js';

let dialog = null;
let content = null;
let importDraft = null;

/* ---------- Инициализация ---------- */

export function initManage() {
  dialog = $('#appDialog');
  content = $('#appDialogContent');
  if (!dialog || !content) return;

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close-app-dialog]')) {
      closeDialog();
    }
  });

  dialog.addEventListener('close', () => {
    if (!$('#recipeDialog')?.open) {
      document.body.classList.remove('dialog-open');
    }
  });

  content.addEventListener('click', handleClick);
  content.addEventListener('submit', handleSubmit);
  content.addEventListener('change', handleChange);

  $('#addProductBtn')?.addEventListener('click', () => openProductForm());
  $('#manageProductsBtn')?.addEventListener('click', openProductManager);
  $('#myRecipesBtn')?.addEventListener('click', openRecipeManager);
  $('#dataBtn')?.addEventListener('click', openDataDialog);

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-add-product]')) {
      event.preventDefault();
      openProductForm();
      return;
    }

    if (event.target.closest('[data-open-recipe-editor]')) {
      event.preventDefault();
      openRecipeForm();
      return;
    }

    if (event.target.closest('[data-open-my-recipes]')) {
      event.preventDefault();
      openRecipeManager();
      return;
    }

    const editRecipe = event.target.closest('[data-edit-recipe]');
    if (editRecipe) {
      event.preventDefault();
      const id = editRecipe.dataset.editRecipe;
      $('#recipeDialog')?.close();
      openRecipeForm(id);
    }
  });
}

function showDialog(markup) {
  content.innerHTML = markup;
  if (!dialog.open) dialog.showModal();
  document.body.classList.add('dialog-open');

  window.requestAnimationFrame(() => {
    const focusable = content.querySelector(
      'input:not([type="hidden"]), select, textarea, button',
    );
    focusable?.focus();
  });
}

function closeDialog() {
  if (dialog?.open) dialog.close();
}

function dialogHead({ eyebrow, title, subtitle, action = '' }) {
  return `
    <div class="app-dialog-head">
      <div class="app-dialog-heading">
        <span class="eyebrow">${escapeHtml(eyebrow)}</span>
        <h2 id="appDialogTitle">${escapeHtml(title)}</h2>
        ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
      </div>
      <button type="button" class="dialog-close app-dialog-close" data-close-app-dialog aria-label="Закрыть окно">
        ${icon('close')}
      </button>
    </div>
    ${action ? `<div class="app-dialog-toolbar">${action}</div>` : ''}`;
}

function button(label, action, { id = '', variant = 'btn-ghost', iconName = '' } = {}) {
  return `
    <button type="button" class="btn ${variant} btn-sm" data-action="${action}"${id ? ` data-id="${id}"` : ''}>
      ${iconName ? icon(iconName) : ''}
      <span>${escapeHtml(label)}</span>
    </button>`;
}

/* ---------- Мои продукты ---------- */

function openProductManager() {
  const state = getState();
  const products = state.customProducts ?? [];
  const catalogRows = products.length
    ? `<ul class="manage-list">
        ${products.map(productManageRow).join('')}
      </ul>`
    : emptyState(
        '🛒',
        'Своих продуктов пока нет',
        'Добавьте то, что реально есть дома: любимый соус, крупу или запас воды.',
      );

  showDialog(`
    ${dialogHead({
      eyebrow: 'Мой каталог',
      title: 'Свои продукты',
      subtitle:
        'Свои продукты сохраняются в браузере и участвуют в поиске и подборе блюд.',
      action: button('Новый продукт', 'new-product', {
        variant: 'btn-primary',
        iconName: 'plus',
      }),
    })}
    <div class="app-dialog-body">
      ${catalogRows}
      <p class="form-hint">
        ${icon('info')}
        Отметка «запас» помогает найти консервы, воду и другие продукты для отключений.
      </p>
    </div>`);
}

function productManageRow(product) {
  const category = CATEGORY_BY_ID[product.category];
  const flags = [
    product.stock ? 'запас' : '',
    product.waterSource ? 'заменяет воду' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return `
    <li class="manage-item">
      <span class="manage-emoji" aria-hidden="true">${escapeHtml(product.emoji)}</span>
      <div class="manage-copy">
        <strong>${escapeHtml(product.name)}</strong>
        <small>${category ? `${category.emoji} ${escapeHtml(category.name)}` : 'Без категории'}${flags ? ` · ${escapeHtml(flags)}` : ''}</small>
      </div>
      <div class="manage-actions">
        ${button('Изменить', 'edit-product', { id: product.id, iconName: 'edit' })}
        ${button('Удалить', 'delete-product', { id: product.id, iconName: 'trash' })}
      </div>
    </li>`;
}

function openProductForm(id = '') {
  const state = getState();
  const existing = state.customProducts.find((product) => product.id === id);
  const product = existing ?? {
    id: '',
    name: '',
    emoji: '🛒',
    category: 'veg',
    aliases: [],
    tags: [],
    stock: false,
    waterSource: false,
  };

  const categories = CATEGORIES.map(
    (category) => `
      <option value="${category.id}" ${category.id === product.category ? 'selected' : ''}>
        ${category.emoji} ${escapeHtml(category.name)}
      </option>`,
  ).join('');

  showDialog(`
    ${dialogHead({
      eyebrow: existing ? 'Редактирование' : 'Новый продукт',
      title: existing ? product.name : 'Свой продукт',
      subtitle:
        'Название, категория и синонимы помогут найти продукт в общем каталоге.',
    })}
    <form class="app-form app-dialog-body" data-form="product" novalidate>
      <input type="hidden" name="id" value="${escapeHtml(product.id)}">

      <div class="form-grid">
        <label class="field field--wide">
          <span>Название*</span>
          <input name="name" value="${escapeHtml(product.name)}" maxlength="80" placeholder="Например, кокосовая стружка" required>
        </label>
        <label class="field field--emoji">
          <span>Эмодзи</span>
          <input name="emoji" value="${escapeHtml(product.emoji)}" maxlength="12" placeholder="🛒">
        </label>
        <label class="field">
          <span>Категория*</span>
          <select name="category">${categories}</select>
        </label>
      </div>

      <label class="field">
        <span>Синонимы и поисковые слова</span>
        <input name="aliases" value="${escapeHtml((product.aliases ?? []).join(', '))}" placeholder="например: томаты, помидоры, паста">
        <small>Через запятую. По этим словам продукт тоже найдётся.</small>
      </label>

      <label class="field">
        <span>Теги для рецептов</span>
        <input name="tags" value="${escapeHtml((product.tags ?? []).join(', '))}" placeholder="например: соус, завтрак, запас">
        <small>Необязательно. Помогают поиску и подсказкам.</small>
      </label>

      <div class="form-grid">
        <label class="field field--short">
          <span>Ккал / 100 г</span>
          <input type="number" name="nutritionKcal" value="${product.nutrition?.kcal ?? ''}" min="0" max="2000" step="1" inputmode="decimal">
        </label>
        <label class="field field--short">
          <span>Белки / 100 г</span>
          <input type="number" name="nutritionProtein" value="${product.nutrition?.protein ?? ''}" min="0" max="200" step="0.1" inputmode="decimal">
        </label>
        <label class="field field--short">
          <span>Жиры / 100 г</span>
          <input type="number" name="nutritionFat" value="${product.nutrition?.fat ?? ''}" min="0" max="200" step="0.1" inputmode="decimal">
        </label>
        <label class="field field--short">
          <span>Углеводы / 100 г</span>
          <input type="number" name="nutritionCarbs" value="${product.nutrition?.carbs ?? ''}" min="0" max="500" step="0.1" inputmode="decimal">
        </label>
      </div>

      <label class="field">
        <span>Описание</span>
        <textarea name="description" rows="2" maxlength="300" placeholder="Что это за продукт и для чего он подходит">${escapeHtml(product.description ?? '')}</textarea>
      </label>

      <label class="field">
        <span>Как хранить</span>
        <input name="storage" value="${escapeHtml(product.storage ?? '')}" maxlength="300" placeholder="Например: в холодильнике 3–5 дней">
      </label>

      <label class="field">
        <span>Варианты</span>
        <input name="variants" value="${escapeHtml((product.variants ?? []).join(', '))}" placeholder="например: белый, бурый, басмати">
        <small>Необязательно. Покажем как подсказку в карточке продукта.</small>
      </label>

      <div class="form-checks">
        <label class="form-check">
          <input type="checkbox" name="stock" ${product.stock ? 'checked' : ''}>
          <span class="check-box" aria-hidden="true">${icon('check')}</span>
          <span>
            <strong>Запас</strong>
            <small>Консервы, крупы, вода — то, что хранится долго</small>
          </span>
        </label>
        <label class="form-check">
          <input type="checkbox" name="waterSource" ${product.waterSource ? 'checked' : ''}>
          <span class="check-box" aria-hidden="true">${icon('check')}</span>
          <span>
            <strong>Может заменить воду</strong>
            <small>Например, бутилированная вода при отключении крана</small>
          </span>
        </label>
      </div>

      <p class="form-error" data-form-error hidden></p>

      <div class="app-form-actions">
        ${
          existing
            ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-product" data-id="${escapeHtml(product.id)}">${icon('trash')} Удалить</button>`
            : ''
        }
        <span class="app-form-spacer"></span>
        <button type="button" class="btn btn-ghost" data-action="back-products">Отмена</button>
        <button type="submit" class="btn btn-primary">${icon('check')} Сохранить продукт</button>
      </div>
    </form>`);
}

/* ---------- Мои блюда ---------- */

function openRecipeManager() {
  const state = getState();
  const recipes = state.customRecipes ?? [];
  const rows = recipes.length
    ? `<ul class="manage-list">
        ${recipes.map(recipeManageRow).join('')}
      </ul>`
    : emptyState(
        '👩‍🍳',
        'Своих блюд пока нет',
        'Соберите блюдо из продуктов, приборов и условий — оно сразу появится в подборе.',
      );

  showDialog(`
    ${dialogHead({
      eyebrow: 'Мой конструктор',
      title: 'Свои блюда',
      subtitle:
        'Свои рецепты учитывают продукты, приборы, воду, газ и электричество.',
      action: `${button('Новое блюдо', 'new-recipe', {
        variant: 'btn-primary',
        iconName: 'plus',
      })}${button('Импорт рецепта', 'import-recipe', {
        iconName: 'download',
      })}`,
    })}
    <div class="app-dialog-body">
      ${rows}
    </div>`);
}

function recipeManageRow(recipe) {
  const meta = CATEGORY_META[recipe.category] ?? { label: 'Блюдо', color: 'green' };
  const equipment = (recipe.equipment ?? [])
    .map((group) => group.label)
    .join(' · ');
  const conditions = [
    recipe.needsWater ? 'вода' : '',
    recipe.requiresGas ? 'газ' : '',
    recipe.requiresElectricity ? 'свет' : '',
  ]
    .filter(Boolean)
    .join(', ');

  return `
    <li class="manage-item manage-item--recipe">
      <span class="manage-emoji cat-${meta.color}" aria-hidden="true">${escapeHtml(recipe.emoji)}</span>
      <div class="manage-copy">
        <strong>${escapeHtml(recipe.title)}</strong>
        <small>
          ${escapeHtml(meta.label)} · ${formatTime(recipe.time)} ·
          ${(recipe.ingredients ?? []).length} ингр.
          ${equipment ? ` · ${escapeHtml(equipment)}` : ' · без приборов'}
        </small>
        <small class="manage-conditions">${conditions ? `Условия: ${escapeHtml(conditions)}` : 'Дополнительные условия не заданы'}</small>
      </div>
      <div class="manage-actions">
        ${button('Изменить', 'edit-recipe', { id: recipe.id, iconName: 'edit' })}
        ${button('Удалить', 'delete-recipe', { id: recipe.id, iconName: 'trash' })}
      </div>
    </li>`;
}

function openRecipeForm(id = '') {
  const state = getState();
  const existing = state.customRecipes.find((recipe) => recipe.id === id);
  const recipe = existing ?? {
    id: '',
    title: '',
    emoji: '🍽️',
    category: 'dinner',
    time: 30,
    servings: 2,
    difficulty: 'easy',
    description: '',
    equipment: [],
    needsWater: false,
    requiresGas: false,
    requiresElectricity: false,
    ingredients: [],
    steps: [''],
    tips: '',
  };

  const selectedEquipment = new Set(
    (recipe.equipment ?? []).flatMap((group) => group.anyOf ?? []),
  );
  const ingredientRows = (recipe.ingredients?.length ? recipe.ingredients : [{}])
    .map((ingredient) => ingredientRowMarkup(ingredient))
    .join('');
  const stepRows = (recipe.steps?.length ? recipe.steps : [''])
    .map((step) => stepRowMarkup(step))
    .join('');

  const categoryOptions = Object.entries(CATEGORY_META)
    .map(
      ([value, meta]) => `
        <option value="${value}" ${value === recipe.category ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`,
    )
    .join('');

  const equipmentTiles = APPLIANCES.map(
    (appliance) => `
      <label class="check-tile">
        <input type="checkbox" name="equipment" value="${appliance.id}" ${selectedEquipment.has(appliance.id) ? 'checked' : ''}>
        <span class="check-tile-box" aria-hidden="true">${icon('check')}</span>
        <span class="check-tile-copy">
          <strong>${escapeHtml(appliance.name)}</strong>
          <small>${appliance.energy === 'gas' ? 'газ' : 'электричество'}</small>
        </span>
      </label>`,
  ).join('');

  showDialog(`
    ${dialogHead({
      eyebrow: existing ? 'Редактирование блюда' : 'Конструктор блюда',
      title: existing ? recipe.title : 'Своё блюдо',
      subtitle:
        'Нужные приборы и условия проверяются при подборе. Ингредиенты можно отметить как обязательные или по желанию.',
    })}
    <form class="app-form app-dialog-body" data-form="recipe" novalidate>
      <input type="hidden" name="id" value="${escapeHtml(recipe.id)}">

      <div class="form-grid">
        <label class="field field--wide">
          <span>Название блюда*</span>
          <input name="title" value="${escapeHtml(recipe.title)}" maxlength="120" placeholder="Например, сырный суп с грибами" required>
        </label>
        <label class="field field--emoji">
          <span>Эмодзи</span>
          <input name="emoji" value="${escapeHtml(recipe.emoji)}" maxlength="12" placeholder="🍽️">
        </label>
        <label class="field">
          <span>Категория</span>
          <select name="category">${categoryOptions}</select>
        </label>
        <label class="field field--short">
          <span>Время, мин*</span>
          <input type="number" name="time" value="${Number(recipe.time)}" min="1" max="720" inputmode="numeric" required>
        </label>
        <label class="field field--short">
          <span>Порций*</span>
          <input type="number" name="servings" value="${Number(recipe.servings)}" min="1" max="20" inputmode="numeric" required>
        </label>
        <label class="field">
          <span>Сложность</span>
          <select name="difficulty">
            <option value="easy" ${recipe.difficulty !== 'medium' ? 'selected' : ''}>Просто</option>
            <option value="medium" ${recipe.difficulty === 'medium' ? 'selected' : ''}>Средне</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span>Короткое описание</span>
        <textarea name="description" rows="2" maxlength="300" placeholder="Что это за блюдо и почему его стоит приготовить">${escapeHtml(recipe.description)}</textarea>
      </label>

      <div class="form-section">
        <h3>Пищевая ценность</h3>
        <p class="form-hint">Необязательно. Значения на 100 г готового блюда и вес одной порции в граммах.</p>
        <div class="form-grid">
          <label class="field field--short">
            <span>Ккал / 100 г</span>
            <input type="number" name="nutritionKcal" value="${recipe.nutritionPer100g?.kcal ?? ''}" min="0" max="2000" step="1" inputmode="decimal">
          </label>
          <label class="field field--short">
            <span>Белки / 100 г</span>
            <input type="number" name="nutritionProtein" value="${recipe.nutritionPer100g?.protein ?? ''}" min="0" max="200" step="0.1" inputmode="decimal">
          </label>
          <label class="field field--short">
            <span>Жиры / 100 г</span>
            <input type="number" name="nutritionFat" value="${recipe.nutritionPer100g?.fat ?? ''}" min="0" max="200" step="0.1" inputmode="decimal">
          </label>
          <label class="field field--short">
            <span>Углеводы / 100 г</span>
            <input type="number" name="nutritionCarbs" value="${recipe.nutritionPer100g?.carbs ?? ''}" min="0" max="500" step="0.1" inputmode="decimal">
          </label>
          <label class="field field--short">
            <span>Вес порции, г</span>
            <input type="number" name="portionWeight" value="${recipe.portionWeight ?? ''}" min="1" max="5000" step="1" inputmode="numeric">
          </label>
        </div>
      </div>

      <label class="field">
        <span>Как хранить готовое блюдо</span>
        <input name="storage" value="${escapeHtml(recipe.storage ?? '')}" maxlength="300" placeholder="Например: в холодильнике до 2 суток">
      </label>

      <div class="form-section">
        <div class="form-section-head">
          <h3>Ингредиенты</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-action="add-ingredient-row">${icon('plus')} Добавить</button>
        </div>
        <p class="form-hint">Соль, масло и специи из базовой кладовки можно не добавлять — они считаются доступными.</p>
        <div class="recipe-ingredient-rows" data-ingredient-rows>${ingredientRows}</div>
      </div>

      <div class="form-section">
        <div class="form-section-head">
          <h3>Шаги приготовления</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-action="add-step-row">${icon('plus')} Добавить шаг</button>
        </div>
        <div class="recipe-step-rows" data-step-rows>${stepRows}</div>
      </div>

      <div class="form-section">
        <h3>Нужные приборы</h3>
        <p class="form-hint">Достаточно любого отмеченного прибора. Ничего не отмечайте для блюд без готовки.</p>
        <div class="check-grid">${equipmentTiles}</div>
      </div>

      <div class="form-section">
        <h3>Дополнительные условия</h3>
        <p class="form-hint">Проверяются отдельно от приборов. Например, для супа нужна вода, а для газовой горелки — газ.</p>
        <div class="check-grid check-grid--conditions">
          <label class="check-tile">
            <input type="checkbox" name="needsWater" ${recipe.needsWater ? 'checked' : ''}>
            <span class="check-tile-box" aria-hidden="true">${icon('check')}</span>
            <span class="check-tile-copy"><strong>Нужна вода</strong><small>варка, заваривание, тесто</small></span>
          </label>
          <label class="check-tile">
            <input type="checkbox" name="requiresGas" ${recipe.requiresGas ? 'checked' : ''}>
            <span class="check-tile-box" aria-hidden="true">${icon('check')}</span>
            <span class="check-tile-copy"><strong>Нужен газ</strong><small>только при наличии огня</small></span>
          </label>
          <label class="check-tile">
            <input type="checkbox" name="requiresElectricity" ${recipe.requiresElectricity ? 'checked' : ''}>
            <span class="check-tile-box" aria-hidden="true">${icon('check')}</span>
            <span class="check-tile-copy"><strong>Нужен свет</strong><small>электрический прибор</small></span>
          </label>
        </div>
      </div>

      <label class="field">
        <span>Совет или заметка</span>
        <textarea name="tips" rows="2" maxlength="500" placeholder="Необязательно">${escapeHtml(recipe.tips ?? '')}</textarea>
      </label>

      <p class="form-error" data-form-error hidden></p>

      <div class="app-form-actions">
        ${
          existing
            ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-recipe" data-id="${escapeHtml(recipe.id)}">${icon('trash')} Удалить</button>`
            : ''
        }
        <span class="app-form-spacer"></span>
        <button type="button" class="btn btn-ghost" data-action="back-recipes">Отмена</button>
        <button type="submit" class="btn btn-primary">${icon('check')} Сохранить блюдо</button>
      </div>
    </form>`);
}

function ingredientRowMarkup(ingredient = {}) {
  return `
    <div class="recipe-ingredient-row" data-ingredient-row>
      <select name="ingredient_id" aria-label="Продукт">
        ${ingredientOptionsMarkup(ingredient.id ?? '')}
      </select>
      <input name="ingredient_amount" value="${escapeHtml(ingredient.amount ?? '')}" maxlength="40" placeholder="200 г" aria-label="Количество">
      <label class="mini-check">
        <input type="checkbox" name="ingredient_optional" ${ingredient.optional ? 'checked' : ''}>
        <span>по желанию</span>
      </label>
      <button type="button" class="row-remove" data-action="remove-ingredient-row" aria-label="Удалить ингредиент">
        ${icon('trash')}
      </button>
    </div>`;
}

function stepRowMarkup(step = '') {
  return `
    <div class="recipe-step-row" data-step-row>
      <textarea name="step" rows="2" maxlength="700" placeholder="Опишите шаг приготовления">${escapeHtml(step)}</textarea>
      <button type="button" class="row-remove" data-action="remove-step-row" aria-label="Удалить шаг">
        ${icon('trash')}
      </button>
    </div>`;
}

function ingredientOptionsMarkup(selectedId) {
  const state = getState();
  const catalog = getIngredientCatalog(state.customProducts ?? []);
  const groups = CATEGORIES.map((category) => {
    const items = catalog.filter((ingredient) => ingredient.category === category.id);
    if (!items.length) return '';

    return `
      <optgroup label="${category.emoji} ${escapeHtml(category.name)}">
        ${items
          .map(
            (ingredient) => `
              <option value="${ingredient.id}" ${ingredient.id === selectedId ? 'selected' : ''}>
                ${escapeHtml(ingredient.emoji)} ${escapeHtml(ingredient.name)}${ingredient.pantry ? ' (база)' : ''}
              </option>`,
          )
          .join('')}
      </optgroup>`;
  });

  return `<option value="">Выберите продукт…</option>${groups.join('')}`;
}

/* ---------- Сохранение продуктов и блюд ---------- */

function handleSubmit(event) {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();

  if (form.dataset.form === 'product') {
    saveProduct(form);
  } else if (form.dataset.form === 'recipe') {
    saveRecipe(form);
  } else if (form.dataset.form === 'import-recipe') {
    saveImportedRecipe(form);
  }
}

function saveProduct(form) {
  const data = new FormData(form);
  const id = String(data.get('id') ?? '');
  const name = cleanInput(data.get('name'));
  const emoji = cleanInput(data.get('emoji')) || '🛒';
  const category = String(data.get('category') ?? 'grocery');
  const aliases = parseList(data.get('aliases'));
  const tags = parseList(data.get('tags'));
  const waterSource = data.get('waterSource') === 'on';
  const stock = data.get('stock') === 'on' || waterSource;
  const description = cleanInput(data.get('description'));
  const storage = cleanInput(data.get('storage'));
  const variants = parseList(data.get('variants'));
  const nutrition = {
    kcal: numberOrNull(data.get('nutritionKcal')),
    protein: numberOrNull(data.get('nutritionProtein')),
    fat: numberOrNull(data.get('nutritionFat')),
    carbs: numberOrNull(data.get('nutritionCarbs')),
  };
  const hasNutrition = Object.values(nutrition).some((value) => value !== null);

  if (!name) {
    setFormError(form, 'Введите название продукта.');
    form.elements.name?.focus();
    return;
  }

  if (!CATEGORY_BY_ID[category]) {
    setFormError(form, 'Выберите категорию.');
    return;
  }

  const state = getState();
  const normalizedName = normalize(name);
  const duplicate = buildIngredientMap(state.customProducts ?? []);
  const duplicateProduct = Object.values(duplicate).find(
    (product) =>
      product.id !== id && normalize(product.name) === normalizedName,
  );

  if (duplicateProduct) {
    setFormError(form, `Продукт «${duplicateProduct.name}» уже есть в каталоге.`);
    return;
  }

  const existing = state.customProducts.find((product) => product.id === id);
  const product = {
    id: existing?.id ?? makeId('custom_product'),
    name,
    emoji,
    category,
    aliases,
    tags,
    stock,
    waterSource,
    pantry: false,
    custom: true,
    ...(description ? { description } : {}),
    ...(storage ? { storage } : {}),
    ...(variants.length ? { variants } : {}),
    ...(hasNutrition ? { nutrition } : {}),
  };

  setState((current) => {
    const hasProduct = current.customProducts.some(
      (item) => item.id === product.id,
    );

    return {
      ...current,
      customProducts: hasProduct
        ? current.customProducts.map((item) =>
            item.id === product.id ? product : item,
          )
        : [...current.customProducts, product],
      products: hasProduct
        ? current.products
        : [...current.products, product.id],
    };
  });

  showToast(existing ? 'Продукт обновлён' : 'Продукт добавлен и выбран');
  openProductManager();
}

function saveRecipe(form) {
  const data = new FormData(form);
  const id = String(data.get('id') ?? '');
  const title = cleanInput(data.get('title'));

  if (!title) {
    setFormError(form, 'Введите название блюда.');
    form.elements.title?.focus();
    return;
  }

  const ingredientRows = [...form.querySelectorAll('[data-ingredient-row]')];
  const ingredientById = buildIngredientMap(getState().customProducts ?? []);
  const ingredients = [];
  const used = new Set();

  for (const row of ingredientRows) {
    const productId = row.querySelector('[name="ingredient_id"]')?.value;
    if (!productId || used.has(productId)) continue;

    const meta = ingredientById[productId];
    if (!meta) continue;

    used.add(productId);
    ingredients.push({
      id: productId,
      amount:
        cleanInput(row.querySelector('[name="ingredient_amount"]')?.value) ||
        'по вкусу',
      optional:
        row.querySelector('[name="ingredient_optional"]')?.checked &&
        !meta.pantry,
      ...(meta.pantry ? { pantry: true } : {}),
    });
  }

  if (!ingredients.some((ingredient) => !ingredient.pantry)) {
    setFormError(
      form,
      'Добавьте хотя бы один продукт, кроме соли, масла и специй.',
    );
    return;
  }

  const steps = [...form.querySelectorAll('[name="step"]')]
    .map((field) => cleanInput(field.value))
    .filter(Boolean);

  if (!steps.length) {
    setFormError(form, 'Добавьте хотя бы один шаг приготовления.');
    return;
  }

  const selectedEquipment = [...form.querySelectorAll('[name="equipment"]:checked')]
    .map((input) => input.value)
    .filter((applianceId) => APPLIANCES.some((item) => item.id === applianceId));

  const equipmentLabels = selectedEquipment
    .map(
      (applianceId) =>
        APPLIANCES.find((appliance) => appliance.id === applianceId)?.shortName,
    )
    .filter(Boolean);

  const nutrition = {
    kcal: numberOrNull(data.get('nutritionKcal')),
    protein: numberOrNull(data.get('nutritionProtein')),
    fat: numberOrNull(data.get('nutritionFat')),
    carbs: numberOrNull(data.get('nutritionCarbs')),
  };
  const hasNutrition = Object.values(nutrition).some((value) => value !== null);
  const portionWeight = numberOrNull(data.get('portionWeight'));
  const storage = cleanInput(data.get('storage'));

  const state = getState();
  const existing = state.customRecipes.find((recipe) => recipe.id === id);
  const recipe = {
    id: existing?.id ?? makeId('custom_recipe'),
    title,
    emoji: cleanInput(data.get('emoji')) || '🍽️',
    category: CATEGORY_META[data.get('category')] ? data.get('category') : 'dinner',
    time: clamp(Number(data.get('time')), 1, 720, 30),
    servings: clamp(Number(data.get('servings')), 1, 20, 2),
    difficulty: data.get('difficulty') === 'medium' ? 'medium' : 'easy',
    description:
      cleanInput(data.get('description')) ||
      'Ваше блюдо из сохранённых продуктов.',
    equipment: selectedEquipment.length
      ? [
          {
            anyOf: selectedEquipment,
            label: equipmentLabels.join(' или '),
          },
        ]
      : [],
    needsWater: data.get('needsWater') === 'on',
    requiresGas: data.get('requiresGas') === 'on',
    requiresElectricity: data.get('requiresElectricity') === 'on',
    ingredients,
    steps,
    tips: cleanInput(data.get('tips')),
    tags: ['своё'],
    custom: true,
    ...(hasNutrition ? { nutritionPer100g: nutrition } : {}),
    ...(portionWeight ? { portionWeight } : {}),
    ...(storage ? { storage } : {}),
  };

  setState((current) => {
    const hasRecipe = current.customRecipes.some((item) => item.id === recipe.id);
    return {
      ...current,
      customRecipes: hasRecipe
        ? current.customRecipes.map((item) =>
            item.id === recipe.id ? recipe : item,
          )
        : [...current.customRecipes, recipe],
    };
  });

  showToast(existing ? 'Блюдо обновлено' : 'Своё блюдо добавлено в подбор');
  openRecipeManager();
}

function removeProduct(id) {
  const state = getState();
  const product = state.customProducts.find((item) => item.id === id);
  if (!product) return;

  const usedBy = state.customRecipes.filter((recipe) =>
    (recipe.ingredients ?? []).some((ingredient) => ingredient.id === id),
  );

  if (usedBy.length) {
    window.alert(
      `Нельзя удалить «${product.name}»: продукт используется в своих блюдах «${usedBy
        .map((recipe) => recipe.title)
        .join('», «')}». Сначала измените эти блюда.`,
    );
    return;
  }

  if (!window.confirm(`Удалить продукт «${product.name}» из каталога и выбора?`)) {
    return;
  }

  setState((current) => ({
    ...current,
    customProducts: current.customProducts.filter((item) => item.id !== id),
    products: current.products.filter((item) => item !== id),
  }));

  showToast('Продукт удалён');
  openProductManager();
}

function removeRecipe(id) {
  const recipe = getState().customRecipes.find((item) => item.id === id);
  if (!recipe) return;

  if (!window.confirm(`Удалить своё блюдо «${recipe.title}»?`)) return;

  setState((current) => ({
    ...current,
    customRecipes: current.customRecipes.filter((item) => item.id !== id),
  }));

  showToast('Блюдо удалено');
  openRecipeManager();
}

/* ---------- Импорт рецептов ---------- */

function openRecipeImport() {
  importDraft = null;
  const state = getState();

  showDialog(`
    ${dialogHead({
      eyebrow: 'Импорт',
      title: 'Добавить рецепт из интернета',
      subtitle:
        'Вставьте текст рецепта или загрузите страницу через свой CORS-прокси. Публичные прокси не используем.',
    })}
    <div class="app-dialog-body import-dialog">
      <section class="import-panel">
        <h3>${icon('download')} По ссылке</h3>
        <div class="form-grid">
          <label class="field field--wide">
            <span>Ссылка на рецепт</span>
            <input type="url" id="importUrl" placeholder="https://example.com/recipe" autocomplete="off">
          </label>
          <label class="field field--wide">
            <span>Ваш CORS-прокси</span>
            <input type="url" id="importProxy" value="${escapeHtml(state.settings?.proxyUrl ?? '')}" placeholder="https://мой-прокси.example/?url={url}" autocomplete="off">
            <small>Можно указать шаблон с <code>{url}</code> или адрес, к которому добавится <code>?url=…</code>. Настройка сохранится в браузере.</small>
          </label>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="import-url">
          ${icon('download')} Загрузить по ссылке
        </button>
      </section>

      <div class="import-divider"><span>или</span></div>

      <section class="import-panel">
        <h3>${icon('book')} Текст или JSON-LD</h3>
        <label class="field">
          <span>Вставьте рецепт</span>
          <textarea id="importText" rows="9" placeholder="Название блюда
Короткое описание

Ингредиенты:
- 200 г муки
- 2 яйца

Приготовление:
1. Смешайте продукты.
2. Запекайте 20 минут."></textarea>
        </label>
        <button type="button" class="btn btn-primary btn-sm" data-action="import-text">
          ${icon('sparkles')} Разобрать текст
        </button>
      </section>

      <p class="form-error" data-import-error hidden></p>
      <p class="form-hint">
        ${icon('info')}
        Можно вставить JSON-LD из исходного кода страницы. Если продукт не найден в каталоге, предложим создать свой.
      </p>
    </div>`);
}

function setImportError(message, tone = 'error') {
  const error = content.querySelector('[data-import-error]');
  if (!error) return;
  error.hidden = !message;
  error.textContent = message;
  error.classList.toggle('is-info', tone === 'info');
}

async function handleImportSource(mode) {
  const state = getState();
  const proxy = content.querySelector('#importProxy')?.value.trim() ?? '';

  if (proxy !== (state.settings?.proxyUrl ?? '')) {
    setState((current) => ({
      ...current,
      settings: { ...current.settings, proxyUrl: proxy },
    }));
  }

  try {
    setImportError('');
    let draft;

    if (mode === 'url') {
      const url = content.querySelector('#importUrl')?.value.trim() ?? '';
      if (!url) throw new Error('Вставьте ссылку на рецепт.');
      setImportError('Загружаем страницу через прокси…', 'info');
      draft = await fetchRecipeFromUrl(url, proxy);
    } else {
      const text = content.querySelector('#importText')?.value ?? '';
      draft = parseRecipeText(text);
    }

    const invalid = validateImportedDraft(draft);
    if (invalid) throw new Error(invalid);

    importDraft = draft;
    renderImportPreview(draft);
  } catch (error) {
    setImportError(
      error instanceof Error ? error.message : 'Не удалось разобрать рецепт.',
    );
  }
}

function renderImportPreview(draft) {
  const matched = draft.ingredients.filter((ingredient) => ingredient.id);
  const ingredientRows = matched.length
    ? matched.map((ingredient) => ingredientRowMarkup(ingredient)).join('')
    : '<p class="form-hint">Ни один продукт не найден в каталоге. Ниже можно создать свои.</p>';

  const unmatched = draft.unmatched.length
    ? `<div class="import-unmatched">
        <h3>Не найдено в каталоге</h3>
        <p class="form-hint">Отметьте продукты, которые нужно создать. Они появятся в «Моих продуктах».</p>
        <div class="import-unmatched-list">
          ${draft.unmatched
            .map(
              (item) => `
                <label class="import-unmatched-item">
                  <input type="checkbox" name="create_unmatched" value="${escapeHtml(item.rawName)}" checked>
                  <span class="check-box" aria-hidden="true">${icon('check')}</span>
                  <span>
                    <strong>${escapeHtml(item.rawName)}</strong>
                    <small>${escapeHtml(item.amount)} · создать свой продукт</small>
                  </span>
                </label>`,
            )
            .join('')}
        </div>
      </div>`
    : '';

  const categoryOptions = Object.entries(CATEGORY_META)
    .map(
      ([value, meta]) => `
        <option value="${value}" ${value === draft.category ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`,
    )
    .join('');

  showDialog(`
    ${dialogHead({
      eyebrow: 'Предпросмотр',
      title: draft.title,
      subtitle:
        'Проверьте название, продукты и шаги. Потом рецепт появится в «Моих блюдах».',
      action: button('Начать заново', 'import-recipe', { iconName: 'reset' }),
    })}
    <form class="app-form app-dialog-body" data-form="import-recipe" novalidate>
      <div class="form-grid">
        <label class="field field--wide">
          <span>Название блюда*</span>
          <input name="title" value="${escapeHtml(draft.title)}" maxlength="120" required>
        </label>
        <label class="field field--emoji">
          <span>Эмодзи</span>
          <input name="emoji" value="${escapeHtml(draft.emoji)}" maxlength="12">
        </label>
        <label class="field">
          <span>Категория</span>
          <select name="category">${categoryOptions}</select>
        </label>
        <label class="field field--short">
          <span>Время, мин*</span>
          <input type="number" name="time" value="${Number(draft.time)}" min="1" max="720" inputmode="numeric" required>
        </label>
        <label class="field field--short">
          <span>Порций*</span>
          <input type="number" name="servings" value="${Number(draft.servings)}" min="1" max="20" inputmode="numeric" required>
        </label>
      </div>

      <label class="field">
        <span>Короткое описание</span>
        <textarea name="description" rows="2" maxlength="300">${escapeHtml(draft.description)}</textarea>
      </label>

      <div class="form-section">
        <div class="form-section-head">
          <h3>Ингредиенты из каталога</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-action="add-ingredient-row">${icon('plus')} Добавить</button>
        </div>
        <div class="recipe-ingredient-rows" data-ingredient-rows>${ingredientRows}</div>
      </div>

      ${unmatched}

      <div class="form-section">
        <div class="form-section-head">
          <h3>Шаги приготовления</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-action="add-step-row">${icon('plus')} Добавить шаг</button>
        </div>
        <div class="recipe-step-rows" data-step-rows>
          ${draft.steps.map((step) => stepRowMarkup(step)).join('')}
        </div>
      </div>

      <label class="field">
        <span>Как хранить готовое блюдо</span>
        <input name="storage" value="${escapeHtml(draft.storage)}" maxlength="300">
      </label>

      <label class="field">
        <span>Совет или заметка</span>
        <textarea name="tips" rows="2" maxlength="500">${escapeHtml(draft.tips)}</textarea>
      </label>

      <p class="form-hint">
        ${icon('info')}
        КБЖУ для импортированного блюда добавьте вручную при редактировании. Пока карточка покажет продукты и шаги без цифр.
      </p>

      <p class="form-error" data-form-error hidden></p>

      <div class="app-form-actions">
        <span class="app-form-spacer"></span>
        <button type="button" class="btn btn-ghost" data-action="import-recipe">Отмена</button>
        <button type="submit" class="btn btn-primary">${icon('check')} Сохранить рецепт</button>
      </div>
    </form>`);
}

function saveImportedRecipe(form) {
  if (!importDraft) {
    setFormError(form, 'Черновик импорта потерялся. Начните импорт заново.');
    return;
  }

  const data = new FormData(form);
  const title = cleanInput(data.get('title'));
  if (!title) {
    setFormError(form, 'Введите название блюда.');
    form.elements.title?.focus();
    return;
  }

  const state = getState();
  const ingredientById = buildIngredientMap(state.customProducts ?? []);
  const used = new Set();
  const ingredients = [];

  for (const row of form.querySelectorAll('[data-ingredient-row]')) {
    const productId = row.querySelector('[name="ingredient_id"]')?.value;
    if (!productId || used.has(productId) || !ingredientById[productId]) continue;

    used.add(productId);
    ingredients.push({
      id: productId,
      amount:
        cleanInput(row.querySelector('[name="ingredient_amount"]')?.value) ||
        'по вкусу',
      optional: Boolean(row.querySelector('[name="ingredient_optional"]')?.checked),
      ...(ingredientById[productId].pantry ? { pantry: true } : {}),
    });
  }

  const checkedRaw = new Set(
    [...form.querySelectorAll('[name="create_unmatched"]:checked')].map(
      (input) => input.value,
    ),
  );
  const newProducts = [];

  for (const item of importDraft.unmatched) {
    if (!checkedRaw.has(item.rawName)) continue;

    const existing = Object.values(ingredientById).find(
      (product) => normalize(product.name) === normalize(item.rawName),
    );

    let product = existing;
    if (!product) {
      product = {
        id: makeId('custom_product'),
        name: item.rawName,
        emoji: '🛒',
        category: 'grocery',
        aliases: [],
        tags: ['импорт'],
        stock: false,
        waterSource: false,
        pantry: false,
        custom: true,
      };
      newProducts.push(product);
      ingredientById[product.id] = product;
    }

    if (used.has(product.id)) continue;
    used.add(product.id);
    ingredients.push({
      id: product.id,
      amount: item.amount || 'по вкусу',
    });
  }

  if (!ingredients.some((ingredient) => !ingredient.pantry)) {
    setFormError(
      form,
      'Добавьте хотя бы один продукт или отметьте создание своих продуктов.',
    );
    return;
  }

  const steps = [...form.querySelectorAll('[name="step"]')]
    .map((field) => cleanInput(field.value))
    .filter(Boolean);
  if (!steps.length) {
    setFormError(form, 'Добавьте хотя бы один шаг приготовления.');
    return;
  }

  const recipe = {
    id: makeId('custom_recipe'),
    title,
    emoji: cleanInput(data.get('emoji')) || '🍽️',
    category: CATEGORY_META[data.get('category')] ? data.get('category') : 'dinner',
    time: clamp(Number(data.get('time')), 1, 720, 30),
    servings: clamp(Number(data.get('servings')), 1, 20, 2),
    difficulty: importDraft.difficulty,
    description:
      cleanInput(data.get('description')) ||
      'Рецепт, импортированный из интернета.',
    equipment: importDraft.equipment,
    needsWater: importDraft.needsWater,
    requiresGas: importDraft.requiresGas,
    requiresElectricity: importDraft.requiresElectricity,
    ingredients,
    steps,
    tips: cleanInput(data.get('tips')),
    storage:
      cleanInput(data.get('storage')) ||
      'В холодильнике до 2 суток.',
    tags: ['импорт', 'своё'],
    custom: true,
    ...(importDraft.image ? { image: importDraft.image } : {}),
    ...(importDraft.sourceUrl ? { sourceUrl: importDraft.sourceUrl } : {}),
  };

  setState((current) => {
    return {
      ...current,
      customProducts: [...current.customProducts, ...newProducts],
      products: [
        ...current.products,
        ...newProducts
          .map((product) => product.id)
          .filter((id) => !current.products.includes(id)),
      ],
      customRecipes: [...current.customRecipes, recipe],
    };
  });

  importDraft = null;
  showToast(
    newProducts.length
      ? 'Рецепт сохранён, новые продукты добавлены'
      : 'Импортированный рецепт сохранён',
  );
  openRecipeManager();
}

function saveProxySetting() {
  const input = content.querySelector('#proxyUrlInput');
  if (!input) return;

  const value = cleanInput(input.value);
  if (value && !/^https?:\/\//i.test(value)) {
    window.alert('Адрес прокси должен начинаться с http:// или https://');
    input.focus();
    return;
  }

  setState((current) => ({
    ...current,
    settings: { ...current.settings, proxyUrl: value },
  }));
  showToast(value ? 'Прокси для импорта сохранён' : 'Прокси удалён');
}

/* ---------- Данные: экспорт и импорт ---------- */

function openDataDialog() {
  const state = getState();
  const rows = [
    ['Своих продуктов', state.customProducts.length],
    ['Своих блюд', state.customRecipes.length],
    ['Выбрано продуктов', state.products.length],
    ['Приборов отмечено', state.appliances.length],
  ];

  showDialog(`
    ${dialogHead({
      eyebrow: 'Перенос данных',
      title: 'Экспорт и импорт',
      subtitle:
        'Сохраните продукты, блюда и текущий выбор в JSON и откройте файл на другом устройстве.',
    })}
    <div class="app-dialog-body">
      <div class="data-stats">
        ${rows
          .map(
            ([label, value]) => `
              <div class="data-stat">
                <strong>${value}</strong>
                <span>${escapeHtml(label)}</span>
              </div>`,
          )
          .join('')}
      </div>

      <section class="data-card data-card--settings">
        <h3>${icon('upload')} Импорт по ссылке</h3>
        <p>Укажите свой CORS-прокси. Он нужен, потому что сайты рецептов не разрешают браузеру читать их страницы напрямую.</p>
        <label class="field">
          <span>Адрес прокси</span>
          <input type="url" id="proxyUrlInput" value="${escapeHtml(state.settings?.proxyUrl ?? '')}" placeholder="https://мой-прокси.example/?url={url}" autocomplete="off">
          <small>Шаблон <code>{url}</code> заменяется на ссылку рецепта. Если шаблона нет, добавим параметр <code>?url=…</code>.</small>
        </label>
        <button type="button" class="btn btn-ghost btn-sm" data-action="save-proxy">
          ${icon('check')} Сохранить прокси
        </button>
      </section>

      <div class="data-grid">
        <section class="data-card">
          <h3>${icon('download')} Экспорт</h3>
          <p>Скачайте JSON со своими продуктами, блюдами и текущим выбором.</p>
          <button type="button" class="btn btn-primary btn-sm" data-action="export-data">
            ${icon('download')} Скачать JSON
          </button>
        </section>

        <section class="data-card">
          <h3>${icon('upload')} Импорт</h3>
          <p>Выберите файл, который ранее скачали на ПК или телефоне. Данные заменят текущие.</p>
          <label class="btn btn-ghost btn-sm file-button">
            ${icon('upload')} Выбрать JSON
            <input type="file" id="importFile" accept="application/json,.json" hidden>
          </label>
        </section>
      </div>

      <p class="form-hint">
        ${icon('info')}
        Данные не отправляются в интернет. Они хранятся в localStorage этого браузера.
      </p>

      <div class="danger-zone">
        <div>
          <strong>Удалить все данные</strong>
          <small>Продукты, блюда, выбор и настройки будут стёрты из этого браузера.</small>
        </div>
        <button type="button" class="btn btn-danger btn-sm" data-action="reset-all-data">
          ${icon('trash')} Удалить всё
        </button>
      </div>
    </div>`);
}

async function handleChange(event) {
  if (event.target.id !== 'importFile') return;
  const file = event.target.files?.[0];
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    window.alert('Файл слишком большой. Ожидается JSON до 5 МБ.');
    event.target.value = '';
    return;
  }

  try {
    const text = await file.text();
    const imported = parseBackup(text);

    if (
      !window.confirm(
        'Импорт заменит текущие продукты, блюда, приборы и настройки. Продолжить?',
      )
    ) {
      event.target.value = '';
      return;
    }

    replaceState(imported);
    showToast('Данные импортированы');
    openDataDialog();
  } catch (error) {
    window.alert(error instanceof Error ? error.message : 'Не удалось прочитать файл.');
    event.target.value = '';
  }
}

/* ---------- Обработчики кнопок ---------- */

function handleClick(event) {
  const actionButton = event.target.closest('[data-action]');
  if (!actionButton) return;

  const { action, id } = actionButton.dataset;

  switch (action) {
    case 'new-product':
      openProductForm();
      break;
    case 'edit-product':
      openProductForm(id);
      break;
    case 'delete-product':
      removeProduct(id);
      break;
    case 'back-products':
      openProductManager();
      break;
    case 'new-recipe':
      openRecipeForm();
      break;
    case 'import-recipe':
      openRecipeImport();
      break;
    case 'import-url':
      handleImportSource('url');
      break;
    case 'import-text':
      handleImportSource('text');
      break;
    case 'save-proxy':
      saveProxySetting();
      break;
    case 'edit-recipe':
      openRecipeForm(id);
      break;
    case 'delete-recipe':
      removeRecipe(id);
      break;
    case 'back-recipes':
      openRecipeManager();
      break;
    case 'add-ingredient-row': {
      const rows = content.querySelector('[data-ingredient-rows]');
      rows?.insertAdjacentHTML('beforeend', ingredientRowMarkup());
      rows?.querySelector('[data-ingredient-row]:last-child select')?.focus();
      break;
    }
    case 'remove-ingredient-row': {
      const row = actionButton.closest('[data-ingredient-row]');
      if (row) row.remove();
      break;
    }
    case 'add-step-row': {
      const rows = content.querySelector('[data-step-rows]');
      rows?.insertAdjacentHTML('beforeend', stepRowMarkup());
      rows?.querySelector('[data-step-row]:last-child textarea')?.focus();
      break;
    }
    case 'remove-step-row': {
      const row = actionButton.closest('[data-step-row]');
      if (row) row.remove();
      break;
    }
    case 'export-data':
      downloadBackup(getState());
      showToast('Файл с данными скачан');
      break;
    case 'reset-all-data':
      if (
        window.confirm(
          'Удалить ВСЕ данные приложения: свои продукты, блюда, выбор и настройки? Это действие нельзя отменить.',
        )
      ) {
        resetAllData();
        closeDialog();
        showToast('Все данные удалены');
      }
      break;
    default:
      break;
  }
}

/* ---------- Мелочи ---------- */

function emptyState(emoji, title, text) {
  return `
    <div class="empty-panel">
      <span class="empty-emoji" aria-hidden="true">${emoji}</span>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(text)}</p>
    </div>`;
}

function parseList(value) {
  const seen = new Set();
  return String(value ?? '')
    .split(',')
    .map((item) => cleanInput(item))
    .filter(Boolean)
    .filter((item) => {
      const key = item.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20);
}

function cleanInput(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function numberOrNull(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const number = Number(text.replace(',', '.'));
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 10) / 10 : null;
}

function setFormError(form, message) {
  const error = form.querySelector('[data-form-error]');
  if (!error) {
    window.alert(message);
    return;
  }
  error.textContent = message;
  error.hidden = false;
}
