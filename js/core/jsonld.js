/**
 * Небольшие помощники для JSON-LD.
 *
 * JSON-LD — это обычный JSON внутри <script type="application/ld+json">.
 * Мы не выполняем скрипты и не вставляем HTML: только JSON.parse и обход
 * объектов. Поэтому даже вредоносная разметка не может выполнить код.
 */

import { cleanText, safeJsonParse } from './import-guard.js';

/** Достаёт все блоки JSON-LD из HTML. */
export function parseJsonLdBlocks(html) {
  const blocks = [];
  const source = String(html ?? '');
  const scriptRe =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = scriptRe.exec(source))) blocks.push(match[1]);

  const trimmed = source.trim();
  if (!blocks.length && /^[[{]/.test(trimmed)) blocks.push(trimmed);

  return blocks
    .map((block) => safeJsonParse(block.trim()))
    .filter(Boolean);
}

function hasType(node, type) {
  const value = node?.['@type'];
  return Array.isArray(value) ? value.includes(type) : value === type;
}

/** Рекурсивно собирает объекты с нужным @type. */
export function collectByType(node, type, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectByType(item, type, out);
    return out;
  }
  if (typeof node !== 'object') return out;

  if (hasType(node, type)) {
    out.push(node);
    return out;
  }

  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') collectByType(value, type, out);
  }
  return out;
}

/** Первый читаемый текст из строки, массива или объекта. */
export function firstText(value, maxLength = 300) {
  if (!value) return '';
  if (typeof value === 'string' || typeof value === 'number') {
    return cleanText(value, maxLength);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = firstText(item, maxLength);
      if (text) return text;
    }
    return '';
  }
  if (typeof value === 'object') {
    return firstText(value.name ?? value.text ?? value['@value'], maxLength);
  }
  return '';
}

/** Достаёт ссылку на картинку из строки, массива или ImageObject. */
export function extractImage(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return extractImage(value[0]);
  if (typeof value === 'object') {
    return extractImage(value.url ?? value.contentUrl ?? value.thumbnailUrl);
  }
  return '';
}

/** Достаёт автора: строку, Person или Organization. */
export function extractAuthor(value) {
  if (!value) return '';
  if (typeof value === 'string') return cleanText(value, 120);
  if (Array.isArray(value)) {
    for (const item of value) {
      const author = extractAuthor(item);
      if (author) return author;
    }
    return '';
  }
  if (typeof value === 'object') {
    return cleanText(value.name ?? value['@id'] ?? '', 120);
  }
  return '';
}

/** Разбирает ключевые слова: строку через запятую или массив. */
export function extractKeywords(value, maxItems = 8) {
  const source = Array.isArray(value)
    ? value
    : String(value ?? '').split(/[,;]/);

  return [
    ...new Set(
      source
        .map((item) => cleanText(item, 40))
        .filter(Boolean)
        .slice(0, maxItems),
    ),
  ];
}
