const CACHE_NAME = 'what-to-eat-v9';
const IMAGE_CACHE = 'what-to-eat-images-v1';
const MAX_IMAGE_CACHE = 60;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/state.js',
  './js/core/backup.js',
  './js/core/constraints.js',
  './js/core/ids.js',
  './js/core/import-guard.js',
  './js/core/jsonld.js',
  './js/core/matcher.js',
  './js/core/nutrition.js',
  './js/core/product-import.js',
  './js/core/product-list.js',
  './js/core/recipe-import.js',
  './js/core/recipe-source.js',
  './js/core/search.js',
  './js/core/share.js',
  './js/core/storage.js',
  './js/data/appliances.js',
  './js/data/emoji.js',
  './js/data/extra-products.js',
  './js/data/extra-recipes.js',
  './js/data/ingredients.js',
  './js/data/product-aliases.js',
  './js/data/product-info.js',
  './js/data/recipe-info.js',
  './js/data/recipes.js',
  './js/ui/catalog.js',
  './js/ui/dialog.js',
  './js/ui/dom.js',
  './js/ui/icons.js',
  './js/ui/manage.js',
  './js/ui/product-dialog.js',
  './js/ui/pwa.js',
  './js/ui/results.js',
  './js/ui/steps.js',
  './js/ui/toast.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
];

async function trimImageCache(cache) {
  const keys = await cache.keys();
  const extra = keys.length - MAX_IMAGE_CACHE;
  if (extra > 0) {
    await Promise.all(keys.slice(0, extra).map((key) => cache.delete(key)));
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // Кэшируем по одному файлу: отсутствие любой картинки или модуля
      // не должно отменять установку service worker целиком.
      .then((cache) =>
        Promise.allSettled(APP_SHELL.map((path) => cache.add(path))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== IMAGE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Картинки: отдельный кэш, чтобы фото продуктов и блюд открывались офлайн.
  if (request.destination === 'image') {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then(async (response) => {
            if (response.ok || response.type === 'opaque') {
              await cache.put(request, response.clone());
              await trimImageCache(cache);
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Навигация: свежая страница из сети, при офлайне — оболочка из кэша.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(request)) ||
            (await caches.match('./index.html')) ||
            Response.error()
          );
        }),
    );
    return;
  }

  // Статика: сначала кэш, параллельно обновляем его из сети.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || network;
    }),
  );
});
