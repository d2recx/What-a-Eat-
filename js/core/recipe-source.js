/**
 * Честные подписи источников рецептов.
 *
 * Приложение не придумывает сайты и авторов: для встроенных рецептов
 * источник — само приложение, для шаблонных — генератор приложения,
 * для импортированных показываем только реальные данные страницы.
 */

import { cleanText, safeHttpUrl } from './import-guard.js';

export const RECIPE_SOURCE_TYPES = ['app', 'template', 'imported', 'custom'];
const SOURCE_TYPE_SET = new Set(RECIPE_SOURCE_TYPES);

export function normalizeRecipeSourceType(value) {
  const type = String(value ?? '').trim();
  return SOURCE_TYPE_SET.has(type) ? type : '';
}

function hostFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/**
 * Определяет источник по явному полю или по старым данным.
 * Старые свои рецепты с ссылкой или названием сайта считались импортом.
 */
export function inferRecipeSourceType(recipe = {}) {
  const explicit = normalizeRecipeSourceType(recipe.sourceType);
  if (explicit) return explicit;

  const hasSourceLink = Boolean(
    safeHttpUrl(recipe.sourceUrl, { maxLength: 1000 }) ||
      cleanText(recipe.sourceName, 120),
  );

  if (recipe.custom) return hasSourceLink ? 'imported' : 'custom';
  if (String(recipe.id ?? '').startsWith('x_')) return 'template';
  return 'app';
}

/** Возвращает готовые подписи и проверенную ссылку источника. */
export function recipeSourceInfo(recipe = {}) {
  const type = inferRecipeSourceType(recipe);

  if (type === 'app') {
    return {
      type,
      label: 'Авторский рецепт приложения “Что поесть?”',
      badge: 'Авторский',
      site: '',
      author: '',
      url: '',
    };
  }

  if (type === 'template') {
    return {
      type,
      label: 'Шаблон приложения “Что поесть?”, собран из продуктов каталога',
      badge: 'Шаблон',
      site: '',
      author: '',
      url: '',
    };
  }

  if (type === 'custom') {
    return {
      type,
      label: 'Ваш рецепт',
      badge: 'Ваш рецепт',
      site: '',
      author: '',
      url: '',
    };
  }

  const url = safeHttpUrl(recipe.sourceUrl, { maxLength: 1000 });
  const site =
    cleanText(recipe.sourceName, 120) || (url ? hostFromUrl(url) : '');
  const author = cleanText(recipe.author, 120);

  return {
    type,
    label: site ? `Рецепт с сайта ${site}` : 'Импортированный рецепт',
    badge: site || 'Импорт',
    site,
    author,
    url,
  };
}
