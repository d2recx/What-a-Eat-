import {
  DEFAULT_STATE,
  clearState,
  loadState,
  saveState,
} from './core/storage.js';
import { DEFAULT_UTILITIES } from './core/constraints.js';

let state = loadState();
const listeners = new Set();

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) listener(state);
}

/**
 * Единственная точка изменения состояния.
 * updater может вернуть новый объект или изменить переданный.
 */
export function setState(updater) {
  const draft =
    typeof updater === 'function' ? updater(state) : { ...state, ...updater };
  if (!draft || draft === state) return;

  // Запас воды не имеет смысла, когда вода есть.
  if (draft.utilities?.water && draft.utilities.waterStock) {
    draft.utilities = { ...draft.utilities, waterStock: false };
  }

  state = draft;
  saveState(state);
  notify();
}

/** Сбрасывает только текущий подбор, сохраняя свои продукты и блюда. */
export function resetSelection() {
  state = {
    ...state,
    utilities: { ...DEFAULT_UTILITIES },
    appliances: [...DEFAULT_STATE.appliances],
    products: [],
  };

  saveState(state);
  notify();
}

/** Полностью удаляет данные приложения, включая пользовательский каталог. */
export function resetAllData() {
  state = clone(DEFAULT_STATE);
  clearState();
  notify();
}

/** Заменяет состояние после импорта JSON. */
export function replaceState(nextState) {
  state = nextState;
  saveState(state);
  notify();
}
