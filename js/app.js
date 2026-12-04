import { getState, resetState, setState, subscribe } from './state.js';
import { matchRecipes } from './core/matcher.js';
import {
  renderApplianceStep,
  renderProductStep,
  renderStepper,
  renderUtilityStep,
} from './ui/steps.js';
import { renderResults } from './ui/results.js';
import { initRecipeDialog, openRecipeDialog } from './ui/dialog.js';
import { showToast } from './ui/toast.js';
import { $, $$ } from './ui/dom.js';

const VALID_STEPS = new Set(['1', '2', '3', 'results']);

const ui = {
  step: '1',
  productQuery: '',
  productCategory: 'all',
};

let currentMatch = matchRecipes(getState());
let deferredInstallPrompt = null;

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

  $('#productGrid').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-product]');
    if (!chip) return;
    toggleProduct(chip.dataset.product);
  });

  $('#showResultsBtn').addEventListener('click', () => goTo('results'));
}

function initNavigation() {
  document.addEventListener('click', (event) => {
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
    $('#productSearch').value = '';
    resetState();
    goTo('1');
    showToast('Выбор сброшен');
  });
}

function initInstallPrompt() {
  const installButton = $('#installBtn');

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.hidden = false;
  });

  installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;

    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;

    if (choice.outcome === 'accepted') {
      installButton.hidden = true;
      showToast('Приложение установлено');
    }

    deferredInstallPrompt = null;
  });

  window.addEventListener('appinstalled', () => {
    installButton.hidden = true;
    deferredInstallPrompt = null;
    showToast('Приложение установлено');
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!/^https?:$/.test(window.location.protocol)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Офлайн-режим просто не включится — остальное работает.
    });
  });
}

function init() {
  initUtilityEvents();
  initApplianceEvents();
  initProductEvents();
  initNavigation();
  initRecipeDialog();
  initInstallPrompt();

  subscribe(renderAll);
  renderAll(getState());
  goTo('1', { scroll: false });

  registerServiceWorker();
}

init();
