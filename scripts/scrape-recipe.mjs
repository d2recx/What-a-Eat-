#!/usr/bin/env node
/**
 * Загрузка рецепта по ссылке без браузера.
 *
 * Запуск:
 *   node scripts/scrape-recipe.mjs https://example.com/recipe
 *   node scripts/scrape-recipe.mjs https://example.com/recipe --out recipe.json
 *
 * Скрипт получает HTML и достаёт JSON-LD. Полученный JSON можно вставить
 * в приложении в поле «Текст или JSON-LD» на экране импорта.
 *
 * Это вспомогательный инструмент: приложение остаётся статическим и
 * не требует Node.js для работы.
 */

import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseRecipeFromHtml } from '../js/core/recipe-import.js';

function usage() {
  console.error(
    'Использование: node scripts/scrape-recipe.mjs <url> [--out файл.json] [--json]',
  );
}

function readArgs(argv) {
  const args = { url: '', out: '', json: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--out' || arg === '-o') {
      args.out = argv[index + 1] ?? '';
      index += 1;
    } else if (arg === '--json') {
      args.json = true;
    } else if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    } else if (!args.url) {
      args.url = arg;
    }
  }

  return args;
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  if (!args.url) {
    usage();
    process.exit(1);
  }

  if (!/^https?:\/\//i.test(args.url)) {
    console.error('Ссылка должна начинаться с http:// или https://');
    process.exit(1);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(args.url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; WhatToEatRecipeImport/3.0; +https://github.com/d2recx/What-a-Eat-)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!response.ok) {
      throw new Error(`Сайт ответил ошибкой ${response.status}.`);
    }

    const html = await response.text();
    const draft = parseRecipeFromHtml(html, args.url);
    const json = JSON.stringify(draft, null, 2);

    if (args.out) {
      const target = resolve(args.out);
      await writeFile(target, `${json}\n`, 'utf8');
      console.error(`Рецепт сохранён: ${target}`);
      console.error(
        `Найдено продуктов: ${draft.ingredients.filter((item) => item.id).length}, требуют создания: ${draft.unmatched.length}.`,
      );
    } else if (args.json) {
      console.log(json);
    } else {
      console.log(`Рецепт: ${draft.title}`);
      console.log(`Время: ${draft.time} мин · Порций: ${draft.servings}`);
      console.log(`Ингредиентов: ${draft.ingredients.length} (не найдено: ${draft.unmatched.length})`);
      console.log('');
      console.log('Скопируйте JSON ниже и вставьте в приложении на экране импорта:');
      console.log('');
      console.log(json);
    }
  } finally {
    clearTimeout(timer);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
