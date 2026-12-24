import { getState, resetSelection, setState, subscribe } from './state.js';
import { matchRecipes } from './core/matcher.js';
import {
  renderApplianceStep,
  renderProductStep,
  renderStepper,
  renderUtilityStep,
} from './ui/steps.js';
import {
  renderResults,
  selectVariation,
  toggleVariationRotation,
} from './ui/results.js';
import {
  selectProductVariation,
  syncProductVariationTimer,
  toggleProductVariationRotation,
} from './ui/catalog.js';
import { initRecipeDialog, openRecipeDialog } from './ui/dialog.js';
import {
  initProductDialog,
  openProductDialog,
} from './ui/product-dialog.js';
import { initManage } from './ui/manage.js';
import { initPwa } from './ui/pwa.js';
import { showToast } from './ui/toast.js';
import { $, $$ } from './ui/dom.js';

const VALID_STEPS = new Set(['1', '2', '3', 'results']);

const ui = {
  step: '1',
  productQuery: '',
  productCategory: 'all',
  productVariants: {},
};

let currentMatch = matchRecipes(getState());

/* ---------- Рендер ---------- */

function renderAll(state) {
  currentMatch = matchRecipes(state);
  renderUtilityStep(state);
  renderApplianceStep(state);
  renderProductStep(state, currentMatch, ui);
  renderResults(state, currentMatch);
  renderStepper(ui.step);
}

function goTo(step, { scroll = true } = {}) {
  const target = String(step);
  if (!VALID_STEPS.has(target)) return;

  ui.step = target;

  $$('.panel').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== target;
  });

  renderStepper(ui.step);
  syncProductVariationTimer();

  if (scroll) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  }
}

/* ---------- Действия с состоянием ---------- */

function toggleUtility(key) {
  setState((state) => ({
    ...state,
    utilities: {
      ...state.utilities,
      [key]: !state.utilities[key],
    },
  }));
}

function toggleAppliance(id) {
  if (id === 'none') {
    setState((state) => ({ ...state, appliances: [] }));
    return;
  }

  setState((state) => {
    const has = state.appliances.includes(id);
    return {
      ...state,
      appliances: has
        ? state.appliances.filter((item) => item !== id)
        : [...state.appliances, id],
    };
  });
}

function toggleProduct(id) {
  setState((state) => {
    const has = state.products.includes(id);
    return {
      ...state,
      products: has
        ? state.products.filter((item) => item !== id)
        : [...state.products, id],
    };
  });
}

function refreshProducts() {
  renderProductStep(getState(), currentMatch, ui);
}

/* ---------- Инициализация ---------- */

function initUtilityEvents() {
  $$('[data-utility]').forEach((button) => {
    button.addEventListener('click', () => toggleUtility(button.dataset.utility));
  });

  $('#waterStock').addEventListener('change', (event) => {
    setState((state) => ({
      ...state,
      utilities: { ...state.utilities, waterStock: event.target.checked },
    }));
  });

  $('#ignition').addEventListener('change', (event) => {
    setState((state) => ({
      ...state,
      utilities: { ...state.utilities, ignition: event.target.checked },
    }));
  });
}

function initApplianceEvents() {
  $('#applianceGrid').addEventListener('click', (event) => {
    const card = event.target.closest('[data-appliance]');
    if (!card) return;
    toggleAppliance(card.dataset.appliance);
  });
}

function initProductEvents() {
  const searchInput = $('#productSearch');

  searchInput.addEventListener('input', () => {
    ui.productQuery = searchInput.value;

    // Поиск всегда по всем категориям — так ничего не теряется.
    if (ui.productQuery.trim() && ui.productCategory !== 'all') {
      ui.productCategory = 'all';
    }

    refreshProducts();
  });

  $('#clearSearch').addEventListener('click', () => {
    searchInput.value = '';
    ui.productQuery = '';
    ui.productCategory = 'all';
    refreshProducts();
    searchInput.focus();
  });

  $('#categoryTabs').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-category]');
    if (!chip) return;

    ui.productCategory = chip.dataset.category;
    ui.productQuery = '';
    searchInput.value = '';
    refreshProducts();
  });

  $('#catalogCrumb').addEventListener('click', (event) => {
    if (!event.target.closest('[data-category-back]')) return;

    ui.productCategory = 'all';
    ui.productQuery = '';
    searchInput.value = '';
    refreshProducts();
  });

  $('#productGrid').addEventListener('click', (event) => {
    const productChip = event.target.closest('[data-product-variation-index]');
    if (productChip) {
      const card = productChip.closest('[data-product-variation-key]');
      if (card) {
        selectProductVariation(
          card.dataset.productVariationKey,
          Number(productChip.dataset.productVariationIndex),
        );
      }
      return;
    }

    const productVariationToggle = event.target.closest(
      '[data-product-variation-toggle]',
    );
    if (productVariationToggle) {
      toggleProductVariationRotation();
      return;
    }

    const info = event.target.closest('[data-info-product]');
    if (info) {
      openProductDialog(info.dataset.infoProduct, getState(), ui);
      return;
    }

    const card = event.target.closest('[data-product]');
    if (!card) return;
    toggleProduct(card.dataset.product);
  });

  $('#showResultsBtn').addEventListener('click', () => goTo('results'));

  document.addEventListener('product-info', (event) => {
    const id = event.detail?.id;
    if (id) openProductDialog(id, getState(), ui);
  });

  document.addEventListener('product-toggle', (event) => {
    const id = event.detail?.id;
    if (!id) return;

    const wasSelected = getState().products.includes(id);
    toggleProduct(id);
    showToast(wasSelected ? 'Продукт убран из выбора' : 'Продукт добавлен в выбор');
  });

  document.addEventListener('product-variant', (event) => {
    const { id, variant } = event.detail ?? {};
    if (!id) return;
    ui.productVariants[id] = variant;
    refreshProducts();
  });

  document.addEventListener('error', (event) => {
    if (!event.target.matches?.('img[data-media-image]')) return;

    // Сломанная или заблокированная картинка не должна оставлять пустой квадрат.
    const fallback = event.target.dataset.fallback ?? '';
    if (fallback) event.target.replaceWith(document.createTextNode(fallback));
    else event.target.remove();
  }, true);
}

function initNavigation() {
  document.addEventListener('click', (event) => {
    const variationChip = event.target.closest('[data-variation-index]');
    if (variationChip) {
      const card = variationChip.closest('[data-variation-key]');
      if (card) {
        selectVariation(
          card.dataset.variationKey,
          Number(variationChip.dataset.variationIndex),
        );
      }
      return;
    }

    const variationToggle = event.target.closest('[data-variation-toggle]');
    if (variationToggle) {
      toggleVariationRotation();
      return;
    }

    const recipeCard = event.target.closest('[data-recipe]');
    if (recipeCard) {
      const id = recipeCard.dataset.recipe;
      const analysis = [...currentMatch.ready, ...currentMatch.almost].find(
        (item) => item.recipe.id === id,
      );
      if (analysis) openRecipeDialog(analysis);
      return;
    }

    const go = event.target.closest('[data-go]');
    if (go) {
      goTo(go.dataset.go);
      return;
    }

    const next = event.target.closest('[data-next]');
    if (next) {
      goTo(next.dataset.next);
      return;
    }

    const prev = event.target.closest('[data-prev]');
    if (prev) {
      goTo(prev.dataset.prev);
    }
  });

  $('#brandBtn').addEventListener('click', () => goTo('1'));

  $('#resetBtn').addEventListener('click', () => {
    ui.productQuery = '';
    ui.productCategory = 'all';
    ui.productVariants = {};
    ui.productFamilies = {};
    $('#productSearch').value = '';
    resetSelection();
    goTo('1');
    showToast('Выбор сброшен. Свои продукты и блюда сохранены');
  });
}

function init() {
  initUtilityEvents();
  initApplianceEvents();
  initProductEvents();
  initNavigation();
  initRecipeDialog();
  initProductDialog();
  initManage();
  initPwa();

  subscribe(renderAll);
  renderAll(getState());
  goTo('1', { scroll: false });
}

init();
