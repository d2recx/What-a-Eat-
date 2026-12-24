import { safeHttpUrl } from '../core/import-guard.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * Безопасная картинка: только https, без куки и реферера.
 * Если адрес небезопасен, возвращает пустую строку — интерфейс покажет эмодзи.
 * data-fallback помогает заменить сломанную картинку эмодзи без пустого квадрата.
 */
export function imageMarkup(url, { className = '', alt = '', fallback = '' } = {}) {
  const src = safeHttpUrl(url, { image: true, maxLength: 800 });
  if (!src) return '';

  const classes = className ? ` class="${escapeHtml(className)}"` : '';
  return `<img${classes} data-media-image src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${
    fallback ? ` data-fallback="${escapeHtml(fallback)}"` : ''
  } loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}

export function formatTime(minutes) {
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} ч ${rest} мин` : `${hours} ч`;
}

/** Русские формы множественного числа: plural(3, ['блюдо','блюда','блюд']). */
export function plural(count, forms) {
  const abs = Math.abs(count);
  const lastTwo = abs % 100;
  const last = abs % 10;

  if (last === 1 && lastTwo !== 11) return forms[0];
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return forms[1];
  return forms[2];
}

export function countLabel(count, forms) {
  return `${count} ${plural(count, forms)}`;
}

export function recipeCount(count) {
  return countLabel(count, ['блюдо', 'блюда', 'блюд']);
}

export function variationCount(count) {
  return countLabel(count, ['вариант', 'варианта', 'вариантов']);
}

export function productCount(count) {
  return countLabel(count, ['продукт', 'продукта', 'продуктов']);
}

export function applianceCount(count) {
  return countLabel(count, ['прибор', 'прибора', 'приборов']);
}

export function servingsLabel(count) {
  return countLabel(count, ['порция', 'порции', 'порций']);
}
