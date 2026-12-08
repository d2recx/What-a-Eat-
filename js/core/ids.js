/** Генерирует безопасный уникальный id для пользовательских сущностей. */
export function makeId(prefix = 'item') {
  const random =
    globalThis.crypto?.randomUUID?.().slice(0, 8) ??
    Math.random().toString(36).slice(2, 10);

  return `${prefix}_${Date.now().toString(36)}_${random}`.replace(
    /[^a-z0-9_]/gi,
    '',
  );
}
