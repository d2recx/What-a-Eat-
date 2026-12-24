/**
 * Защитный слой импорта.
 *
 * Здесь собраны лимиты, очистка строк, проверка ссылок, разбор КБЖУ
 * и загрузка страницы через пользовательский CORS-прокси.
 *
 * Модуль не доверяет ни тексту, ни JSON, ни HTML с чужих сайтов.
 */

export const LIMITS = {
  /** Сколько символов можно вставить в поле рецепта или продуктов. */
  text: 50_000,
  /** Максимальный размер HTML-страницы, которую читаем через прокси. */
  html: 2_000_000,
  /** Сколько продуктов можно разобрать за один раз. */
  products: 80,
  /** Сколько ингредиентов принимаем у одного рецепта. */
  ingredients: 60,
  /** Сколько шагов принимаем у одного рецепта. */
  steps: 40,
  title: 120,
  description: 600,
  step: 700,
  amount: 60,
  name: 80,
  url: 1000,
  imageUrl: 800,
  author: 120,
  keyword: 40,
  cuisine: 40,
  note: 300,
  proxy: 500,
};

const NUTRIENT_LIMITS = {
  kcal: 2000,
  protein: 200,
  fat: 200,
  carbs: 500,
};

const SERVING_NUTRIENT_LIMITS = {
  kcal: 5000,
  protein: 500,
  fat: 500,
  carbs: 1000,
};

const NUTRIENT_ALIASES = {
  kcal: ['kcal', 'calories', 'energy', 'калории', 'калорийность', 'энергия'],
  protein: ['protein', 'proteinContent', 'белки', 'белка'],
  fat: ['fat', 'fatContent', 'жиры', 'жира'],
  carbs: ['carbs', 'carbohydrates', 'carbohydrateContent', 'углеводы', 'углеводов'],
};

const HTML_ENTITIES = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
};

/** Убирает управляющие символы и лишние пробелы, но сохраняет переносы строк. */
export function normalizeInputText(value, maxLength = LIMITS.text) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\r\n?/g, '\n')
    .slice(0, maxLength);
}

/** Удаляет HTML-разметку и опасные блоки, оставляя читаемый текст. */
export function stripHtml(value) {
  return normalizeInputText(value)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:nbsp|amp|lt|gt|quot|apos);|&#39;/gi, (entity) => {
      return HTML_ENTITIES[entity.toLowerCase()] ?? ' ';
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Однострочная очистка: без переносов и лишних пробелов. */
export function cleanText(value, maxLength = 300) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function assertLength(value, maxLength, label = 'Текст') {
  if (String(value ?? '').length > maxLength) {
    throw new Error(
      `${label} слишком большой. Максимум — ${maxLength.toLocaleString('ru-RU')} символов.`,
    );
  }
}

/**
 * Проверяет ссылку. Для ссылок разрешаем http/https, для картинок — только https.
 * javascript:, data:, file: и blob: не проходят.
 */
export function safeHttpUrl(value, { image = false, maxLength = LIMITS.url } = {}) {
  const text = cleanText(value, maxLength);
  if (!text) return '';

  try {
    const url = new URL(text);
    if (url.username || url.password) return '';
    if (url.protocol === 'https:') return url.toString();
    if (!image && url.protocol === 'http:') return url.toString();
    return '';
  } catch {
    return '';
  }
}

/** Разбирает число из строки «165 ккал», «3,6 г», «350 calories» или «500 kJ». */
export function parseNutritionNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  const text = String(value ?? '').replace(',', '.');
  const match = text.match(/\d+(?:\.\d+)?/);
  if (!match) return null;

  let number = Number(match[0]);
  if (!Number.isFinite(number) || number < 0) return null;

  // В JSON-LD иногда указывают килоджоули.
  if (/(?:к\s*дж|kj)/i.test(text)) number /= 4.184;

  return number;
}

/**
 * Приводит КБЖУ к безопасному виду. Недостающие значения остаются null:
 * лучше честно показать «—», чем придумать ноль.
 */
export function sanitizeNutrition(raw, { perServing = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const limits = perServing ? SERVING_NUTRIENT_LIMITS : NUTRIENT_LIMITS;
  const nutrition = {};

  for (const [key, aliases] of Object.entries(NUTRIENT_ALIASES)) {
    let value = null;

    for (const alias of aliases) {
      if (raw[alias] === undefined || raw[alias] === null) continue;
      const parsed = parseNutritionNumber(raw[alias]);
      if (parsed !== null) {
        value = parsed;
        break;
      }
    }

    nutrition[key] = value === null ? null : Math.min(limits[key], value);
  }

  if (Object.values(nutrition).every((value) => value === null)) return null;
  return nutrition;
}

/** Разбирает вес порции: «150 г», «1 порция (250 г)», «240 ml», «2 oz». */
export function parseServingWeight(value) {
  const text = String(value ?? '').replace(',', '.').toLowerCase();
  if (!text) return null;

  const match = text.match(/(\d+(?:\.\d+)?)\s*(кг|kg|гр|г|g|мл|ml|л|l|oz|lb)(?=\s|$|\))/i);
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const unit = match[2].toLowerCase();
  let grams;

  if (unit === 'кг' || unit === 'kg') grams = amount * 1000;
  else if (unit === 'л' || unit === 'l') grams = amount * 1000;
  else if (unit === 'oz') grams = amount * 28.3495;
  else if (unit === 'lb') grams = amount * 453.592;
  else grams = amount;

  return Math.round(Math.min(grams, 100_000) * 10) / 10;
}

/** Собирает адрес запроса через прокси пользователя. */
export function buildProxyUrl(targetUrl, proxyUrl) {
  if (!/^https?:\/\//i.test(String(targetUrl ?? '').trim())) {
    throw new Error('Ссылка должна начинаться с http:// или https://');
  }
  if (!String(proxyUrl ?? '').trim()) {
    throw new Error(
      'Для импорта по ссылке укажите свой CORS-прокси в настройках. Публичные прокси мы не используем.',
    );
  }

  const target = safeHttpUrl(targetUrl);
  if (!target) throw new Error('Ссылка выглядит небезопасно. Нужен обычный адрес http:// или https://.');

  const proxy = safeHttpUrl(proxyUrl, { maxLength: LIMITS.proxy });
  if (!proxy) throw new Error('Адрес прокси должен начинаться с http:// или https://');

  if (proxy.includes('{url}')) {
    return proxy.replaceAll('{url}', encodeURIComponent(target));
  }

  const url = new URL(proxy);
  url.searchParams.set('url', target);
  return url.toString();
}

/**
 * Загружает страницу через прокси с таймаутом и ограничением размера.
 * Cookies и авторизация не отправляются.
 */
export async function fetchPageThroughProxy(
  targetUrl,
  proxyUrl,
  { maxBytes = LIMITS.html, timeoutMs = 20_000 } = {},
) {
  const requestUrl = buildProxyUrl(targetUrl, proxyUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(requestUrl, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'text/html,application/xhtml+xml,application/json;q=0.9' },
    });

    if (!response.ok) {
      throw new Error(`Прокси ответил ошибкой ${response.status}.`);
    }

    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error('Страница слишком большая для разбора.');
    }

    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      assertLength(text, maxBytes, 'Страница');
      return text;
    }

    const decoder = new TextDecoder();
    let text = '';
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        throw new Error('Страница слишком большая для разбора.');
      }

      text += decoder.decode(value, { stream: true });
    }

    text += decoder.decode();
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Сайт не ответил за 20 секунд. Попробуйте ещё раз.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Безопасно читает JSON и возвращает объект или null. */
export function safeJsonParse(text) {
  try {
    const parsed = JSON.parse(String(text ?? ''));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Проверяет, что перед нами обычный объект, а не массив или null. */
export function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Ограничивает массив и отбрасывает пустые значения. */
export function limitArray(value, maxItems = 50) {
  return Array.isArray(value) ? value.slice(0, maxItems) : [];
}
