import { APPLIANCE_BY_ID } from '../data/appliances.js';

export const DEFAULT_UTILITIES = {
  water: true,
  waterStock: false,
  gas: true,
  ignition: true,
  electricity: true,
};

export function isWaterAvailable(utilities) {
  return Boolean(utilities.water || utilities.waterStock);
}

export function isGasAvailable(utilities) {
  return Boolean(utilities.gas && utilities.ignition);
}

/**
 * Доступен ли конкретный прибор при текущих коммуникациях.
 * Выбранность прибора здесь не проверяется — только физическая возможность.
 */
export function applianceAvailability(applianceId, utilities) {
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

  return { available: true, reason: null };
}

/** Множество выбранных пользователем и реально работающих приборов. */
export function getAvailableAppliances(state) {
  return new Set(
    state.appliances.filter(
      (id) => applianceAvailability(id, state.utilities).available,
    ),
  );
}

/** Выбранные, но недоступные приборы — для предупреждения в интерфейсе. */
export function getUnavailableSelected(state) {
  return state.appliances
    .map((id) => ({
      id,
      appliance: APPLIANCE_BY_ID[id],
      ...applianceAvailability(id, state.utilities),
    }))
    .filter((item) => item.appliance && !item.available);
}

/** Короткие тезисы о текущих ограничениях для шапки результатов. */
export function getConstraintNotes(state) {
  const { utilities } = state;
  const notes = [];

  if (!isWaterAvailable(utilities)) {
    notes.push({ type: 'danger', text: 'Нет воды' });
  } else if (!utilities.water && utilities.waterStock) {
    notes.push({ type: 'warn', text: 'Вода из запаса' });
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
