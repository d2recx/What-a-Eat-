import { APPLIANCES } from '../data/appliances.js';
import { SELECTABLE_INGREDIENTS } from '../data/ingredients.js';
import { DEFAULT_UTILITIES } from './constraints.js';

export const STORAGE_KEY = 'what-to-eat:v1';

export const DEFAULT_STATE = {
  utilities: { ...DEFAULT_UTILITIES },
  appliances: ['stove_gas', 'microwave'],
  products: [],
};

const APPLIANCE_IDS = new Set(APPLIANCES.map((appliance) => appliance.id));
const PRODUCT_IDS = new Set(SELECTABLE_INGREDIENTS.map((ingredient) => ingredient.id));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function uniqueKnownIds(value, knownIds) {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((id) => typeof id === 'string' && knownIds.has(id)))];
}

function sanitizeUtilities(raw) {
  const utilities = { ...DEFAULT_UTILITIES };
  if (!raw || typeof raw !== 'object') return utilities;

  for (const key of Object.keys(DEFAULT_UTILITIES)) {
    if (typeof raw[key] === 'boolean') {
      utilities[key] = raw[key];
    }
  }

  // Запас воды имеет смысл только при отключённой воде.
  if (utilities.water) utilities.waterStock = false;

  return utilities;
}

/** Читает состояние из localStorage и чинит некорректные данные. */
export function loadState() {
  const fallback = clone(DEFAULT_STATE);

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const utilities = sanitizeUtilities(parsed.utilities);
    const appliances = uniqueKnownIds(parsed.appliances, APPLIANCE_IDS);
    const products = uniqueKnownIds(parsed.products, PRODUCT_IDS);

    return {
      utilities,
      appliances: appliances ?? fallback.appliances,
      products: products ?? fallback.products,
    };
  } catch {
    return fallback;
  }
}

/** Сохраняет только пользовательские данные, без производных значений. */
export function saveState(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        utilities: state.utilities,
        appliances: state.appliances,
        products: state.products,
      }),
    );
  } catch {
    // Приватный режим или переполненное хранилище — приложение продолжает работать.
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
