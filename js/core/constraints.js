import { APPLIANCE_BY_ID } from '../data/appliances.js';
import { buildIngredientMap } from '../data/ingredients.js';

export const DEFAULT_UTILITIES = {
  water: true,
  waterStock: false,
  gas: true,
  ignition: true,
  electricity: true,
};

export function isGasAvailable(utilities) {
  return Boolean(utilities.gas && utilities.ignition);
}

/**
 * Откуда берётся вода для готовки.
 * tap — водопровод, stock — галочка «есть запас воды»,
 * product — выбранный продукт с waterSource (бутилированная вода).
 */
export function getWaterSource(state, ingredientById = null) {
  const utilities = state.utilities ?? state;
  if (utilities.water) return 'tap';
  if (utilities.waterStock) return 'stock';

  const map = ingredientById ?? buildIngredientMap(state.customProducts ?? []);
  const hasWaterProduct = (state.products ?? []).some(
    (id) => map[id]?.waterSource,
  );

  return hasWaterProduct ? 'product' : 'none';
}

export function isWaterAvailable(state, ingredientById = null) {
  return getWaterSource(state, ingredientById) !== 'none';
}

/**
 * Доступен ли конкретный прибор при текущих коммуникациях.
 * selectedAppliances нужен для приборов с зависимостью: обычный чайник
 * работает, только если выбрана и работает плита.
 */
export function applianceAvailability(
  applianceId,
  utilities,
  selectedAppliances = null,
) {
  const appliance = APPLIANCE_BY_ID[applianceId];
  if (!appliance) {
    return { available: false, reason: 'Неизвестный прибор' };
  }

  if (appliance.energy === 'electric' && !utilities.electricity) {
    return { available: false, reason: 'Нет света' };
  }

  if (appliance.energy === 'gas' && !isGasAvailable(utilities)) {
    return {
      available: false,
      reason: utilities.gas ? 'Нечем зажечь газ' : 'Нет газа',
    };
  }

  if (Array.isArray(appliance.requires) && appliance.requires.length) {
    const selected = Array.isArray(selectedAppliances)
      ? selectedAppliances
      : [];
    const dependencyOk = appliance.requires.some(
      (id) =>
        selected.includes(id) &&
        applianceAvailability(id, utilities).available,
    );

    if (!dependencyOk) {
      return {
        available: false,
        reason: 'Нужна работающая плита',
      };
    }
  }

  return { available: true, reason: null };
}

/** Множество выбранных пользователем и реально работающих приборов. */
export function getAvailableAppliances(state) {
  const selected = state.appliances ?? [];
  return new Set(
    selected.filter(
      (id) => applianceAvailability(id, state.utilities, selected).available,
    ),
  );
}

/** Выбранные, но недоступные приборы — для предупреждения в интерфейсе. */
export function getUnavailableSelected(state) {
  const selected = state.appliances ?? [];
  return selected
    .map((id) => ({
      id,
      appliance: APPLIANCE_BY_ID[id],
      ...applianceAvailability(id, state.utilities, selected),
    }))
    .filter((item) => item.appliance && !item.available);
}

/** Короткие тезисы о текущих ограничениях для шапки результатов. */
export function getConstraintNotes(state, ingredientById = null) {
  const { utilities } = state;
  const notes = [];
  const waterSource = getWaterSource(state, ingredientById);

  if (waterSource === 'none') {
    notes.push({ type: 'danger', text: 'Нет воды' });
  } else if (waterSource === 'stock') {
    notes.push({ type: 'warn', text: 'Вода из запаса' });
  } else if (waterSource === 'product') {
    notes.push({ type: 'warn', text: 'Вода из выбранных запасов' });
  }

  if (!utilities.gas) {
    notes.push({ type: 'warn', text: 'Газа нет' });
  } else if (!utilities.ignition) {
    notes.push({ type: 'warn', text: 'Газ нечем зажечь' });
  }

  if (!utilities.electricity) {
    notes.push({ type: 'warn', text: 'Света нет' });
  }

  return notes;
}
