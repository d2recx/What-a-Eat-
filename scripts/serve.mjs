#!/usr/bin/env node
/**
 * Zero-dependency static server for «Что поесть?».
 *
 * - fixed port 8080 by default;
 * - listens on all interfaces, so a phone on the same Wi-Fi can connect;
 * - prints the local and LAN addresses;
 * - opens the app in the default browser on the PC.
 *
 * Usage:
 *   node scripts/serve.mjs
 *   node scripts/serve.mjs --port 8080 --no-open
 */

import http from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PORT = 8080;
const HOST = '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function parseArgs(argv) {
  let port = DEFAULT_PORT;
  let open = true;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--port' || arg === '-p') {
      const value = Number(argv[index + 1]);
      if (Number.isInteger(value) && value > 0 && value < 65536) {
        port = value;
        index += 1;
      }
    } else if (arg.startsWith('--port=')) {
      const value = Number(arg.slice('--port='.length));
      if (Number.isInteger(value) && value > 0 && value < 65536) port = value;
    } else if (arg === '--no-open') {
      open = false;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Что поесть? — локальный сервер

  node scripts/serve.mjs [--port 8080] [--no-open]

  --port N     порт (по умолчанию ${DEFAULT_PORT})
  --no-open    не открывать браузер автоматически
`);
      process.exit(0);
    }
  }

  return { port, open };
}

function localIPv4Addresses() {
  const result = [];
  const interfaces = networkInterfaces();

  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const address of addresses ?? []) {
      const isIPv4 = address.family === 'IPv4' || address.family === 4;
      if (!isIPv4 || address.internal) continue;
      if (address.address.startsWith('169.254.')) continue;
      result.push({ name, address: address.address });
    }
  }

  return result;
}

function isPrivateLan(address) {
  return (
    address.startsWith('192.168.') ||
    address.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address)
  );
}

function openInBrowser(url) {
  const platform = process.platform;
  const command =
    platform === 'win32' ? 'cmd' : platform === 'darwin' ? 'open' : 'xdg-open';
  const args =
    platform === 'win32' ? ['/c', 'start', '', url] : [url];

  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {
      console.log(`\nБраузер не открылся автоматически. Откройте вручную: ${url}`);
    });
    child.unref();
  } catch {
    console.log(`\nБраузер не открылся автоматически. Откройте вручную: ${url}`);
  }
}

function sendText(response, status, text) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(text);
}

function safePathname(decodedPathname) {
  const pathname =
    decodedPathname === '/' ? '/index.html' : decodedPathname;
  const filePath = resolve(ROOT, `.${pathname}`);
  const relativePath = relative(ROOT, filePath);

  if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
    return null;
  }

  return filePath;
}

async function handleRequest(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    sendText(response, 405, 'Method Not Allowed');
    return;
  }

  let pathname;
  try {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendText(response, 400, 'Bad Request');
    return;
  }

  let filePath = safePathname(pathname);
  if (!filePath) {
    sendText(response, 403, 'Forbidden');
    return;
  }

  try {
    let stats = await fs.stat(filePath);

    if (stats.isDirectory()) {
      filePath = join(filePath, 'index.html');
      stats = await fs.stat(filePath);
    }

    if (!stats.isFile()) {
      sendText(response, 404, 'Not Found');
      return;
    }

    const extension = extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME_TYPES[extension] ?? 'application/octet-stream',
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    };

    // Service worker должен иметь возможность управлять всем приложением.
    if (filePath.endsWith('sw.js')) {
      headers['Service-Worker-Allowed'] = '/';
    }

    response.writeHead(200, headers);

    if (request.method === 'HEAD') {
      response.end();
      return;
    }

    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (!response.headersSent) sendText(response, 500, 'Internal Server Error');
      else response.destroy();
    });
    stream.pipe(response);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      sendText(response, 404, 'Not Found');
    } else {
      sendText(response, 500, 'Internal Server Error');
    }
  }
}

function printBanner(port) {
  const lan = localIPv4Addresses().sort(
    (a, b) => Number(isPrivateLan(b.address)) - Number(isPrivateLan(a.address)),
  );

  console.log('');
  console.log('  🍳  Что поесть? — локальный сервер запущен');
  console.log('  ─────────────────────────────────────────────');
  console.log(`  ПК:      http://localhost:${port}`);
  console.log('');

  if (lan.length) {
    lan.forEach(({ name, address }, index) => {
      const suffix = index === 0 ? ' ← откройте на телефоне' : ` (${name})`;
      console.log(`  Телефон: http://${address}:${port}${suffix}`);
    });
  } else {
    console.log('  Телефон: не удалось определить локальный IP.');
    console.log('           Проверьте подключение к Wi-Fi/сети.');
  }

  console.log('');
  console.log('  Оба устройства должны быть в одной Wi-Fi-сети.');
  console.log('  Windows может спросить доступ к сети — разрешите Node.js.');
  console.log('');
  console.log('  На ПК localhost = полноценный PWA и офлайн-режим.');
  console.log('  На телефоне по http://<IP> браузер не даст установить PWA:');
  console.log('  добавьте ярлык вручную или используйте HTTPS-туннель.');
  console.log('  Подробности — кнопка «Как открыть на телефоне» в приложении.');
  console.log('');
  console.log('  Остановить сервер: Ctrl+C');
  console.log('');
}

const { port, open } = parseArgs(process.argv.slice(2));
const server = http.createServer(handleRequest);

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\nПорт ${port} уже занят. Закройте другой сервер или запустите:`);
    console.error(`  node scripts/serve.mjs --port ${port + 1}`);
  } else {
    console.error('Не удалось запустить сервер:', error.message);
  }
  process.exitCode = 1;
});

server.listen(port, HOST, () => {
  printBanner(port);
  if (open) {
    // Небольшая пауза, чтобы баннер появился раньше окна браузера.
    setTimeout(() => openInBrowser(`http://localhost:${port}`), 350);
  }
});

process.on('SIGINT', () => {
  console.log('\nСервер остановлен. До встречи!');
  server.close(() => process.exit(0));
});
