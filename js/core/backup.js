import { sanitizeState } from './storage.js';

export const BACKUP_FORMAT = 'what-to-eat-backup';
export const BACKUP_VERSION = 3;

export function createBackup(state) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'Что поесть?',
    exportedAt: new Date().toISOString(),
    data: JSON.parse(JSON.stringify(state)),
  };
}

/**
 * Разбирает JSON-файл. Поддерживает текущий формат, «сырое» состояние
 * и старые резервные копии. Все данные проходят через sanitizeState.
 */
export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Это не JSON-файл. Выберите файл, сохранённый кнопкой «Скачать JSON».');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('В файле нет данных приложения.');
  }

  if (parsed.format && parsed.format !== BACKUP_FORMAT) {
    throw new Error('Неизвестный формат резервной копии.');
  }

  if (Number(parsed.version) > BACKUP_VERSION) {
    throw new Error('Файл создан более новой версией приложения. Обновите страницу и попробуйте снова.');
  }

  const raw =
    parsed.data && typeof parsed.data === 'object'
      ? parsed.data
      : parsed;

  const hasStateFields =
    raw.utilities ||
    raw.appliances ||
    raw.products ||
    raw.customProducts ||
    raw.customRecipes ||
    raw.settings;

  if (!hasStateFields) {
    throw new Error('В файле нет ни продуктов, ни блюд, ни настроек.');
  }

  return sanitizeState(raw);
}

function dateStamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Скачивает резервную копию в браузере. */
export function downloadBackup(state) {
  const payload = createBackup(state);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `what-to-eat-${dateStamp()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
