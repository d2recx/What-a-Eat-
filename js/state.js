import { DEFAULT_STATE, loadState, saveState } from './core/storage.js';

let state = loadState();
const listeners = new Set();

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
  const draft = typeof updater === 'function' ? updater(state) : { ...state, ...updater };
  if (!draft || draft === state) return;

  // Запас воды не имеет смысла, когда вода есть.
  if (draft.utilities?.water && draft.utilities.waterStock) {
    draft.utilities = { ...draft.utilities, waterStock: false };
  }

  state = draft;
  saveState(state);
  notify();
}

export function resetState() {
  state = JSON.parse(JSON.stringify(DEFAULT_STATE));
  saveState(state);
  notify();
}
