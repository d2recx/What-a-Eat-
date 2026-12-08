import { $, escapeHtml } from './dom.js';
import { icon } from './icons.js';
import { showToast } from './toast.js';

const LAN_BANNER_KEY = 'what-to-eat:lan-banner-dismissed';

let deferredInstallPrompt = null;

function isLocalhost(hostname = window.location.hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isAndroid() {
  return /Android/i.test(navigator.userAgent);
}

function pwaContext() {
  const protocol = window.location.protocol;
  const localhost = isLocalhost();
  const secure = Boolean(window.isSecureContext);
  const canRegisterServiceWorker =
    'serviceWorker' in navigator &&
    secure &&
    (protocol === 'http:' || protocol === 'https:');

  return {
    origin: window.location.origin,
    hostname: window.location.hostname,
    protocol,
    localhost,
    secure,
    standalone: isStandalone(),
    serviceWorkerSupported: 'serviceWorker' in navigator,
    serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
    canRegisterServiceWorker,
    installPromptAvailable: Boolean(deferredInstallPrompt),
    isIOS: isIOS(),
    isAndroid: isAndroid(),
  };
}

export function initPwa() {
  const installButton = $('#installBtn');

  if (installButton) {
    installButton.hidden = isStandalone();
    installButton.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        const installed = await promptInstall();
        if (!installed) openInstallDialog();
      } else {
        openInstallDialog();
      }
    });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installButton) installButton.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installButton) installButton.hidden = true;
    showToast('Приложение установлено');
  });

  $('#phoneHelpBtn')?.addEventListener('click', openInstallDialog);
  $('#lanBannerHelpBtn')?.addEventListener('click', openInstallDialog);
  $('#lanBannerClose')?.addEventListener('click', dismissLanBanner);

  initInstallDialog();
  renderLanBanner();

  // Удобно для диагностики в консоли браузера.
  window.whatToEatPwa = { context: pwaContext, openInstallDialog };

  registerServiceWorker();
}

async function promptInstall() {
  if (!deferredInstallPrompt) return false;

  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  prompt.prompt();
  const choice = await prompt.userChoice;

  if (choice.outcome === 'accepted') {
    $('#installBtn') && ($('#installBtn').hidden = true);
    showToast('Приложение установлено');
    closeInstallDialog();
    return true;
  }

  return false;
}

function registerServiceWorker() {
  const context = pwaContext();

  if (!context.canRegisterServiceWorker) {
    // Это нормальная ситуация для http://192.168.x.x: на телефоне такой
    // origin не является безопасным контекстом. Страница работает без SW.
    console.info(
      '[PWA] Service Worker не регистрируется: нужен localhost или HTTPS.',
    );
    return;
  }

  const start = () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch((error) => {
        console.info('[PWA] Service Worker не зарегистрирован:', error?.message);
      });
  };

  if (document.readyState === 'complete') {
    start();
  } else {
    window.addEventListener('load', start, { once: true });
  }
}

function initInstallDialog() {
  const dialog = $('#installDialog');
  if (!dialog) return;

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close-install]')) {
      dialog.close();
    }

    if (event.target.closest('[data-install-now]')) {
      promptInstall();
    }
  });

  dialog.addEventListener('close', () => {
    if (!$('#recipeDialog')?.open && !$('#appDialog')?.open) {
      document.body.classList.remove('dialog-open');
    }
  });
}

export function openInstallDialog() {
  const dialog = $('#installDialog');
  const content = $('#installDialogContent');
  if (!dialog || !content) return;

  content.innerHTML = installMarkup(pwaContext());
  if (!dialog.open) dialog.showModal();
  document.body.classList.add('dialog-open');

  window.requestAnimationFrame(() => {
    content.querySelector('[data-close-install]')?.focus();
  });
}

function closeInstallDialog() {
  const dialog = $('#installDialog');
  if (dialog?.open) dialog.close();
}

function installMarkup(context) {
  if (context.standalone) {
    return `
      <div class="app-dialog-head">
        <div class="app-dialog-heading">
          <span class="eyebrow">PWA</span>
          <h2 id="installDialogTitle">Приложение уже установлено</h2>
          <p>Вы открыли «Что поесть?» в отдельном окне — можно пользоваться как обычным приложением.</p>
        </div>
        <button type="button" class="dialog-close app-dialog-close" data-close-install aria-label="Закрыть">${icon('close')}</button>
      </div>
      <div class="app-dialog-body">
        <div class="install-status-row">
          <span class="status-pill status-pill--ok">${icon('check')} standalone</span>
          <span class="status-pill ${context.secure ? 'status-pill--ok' : 'status-pill--warn'}">
            ${context.secure ? 'безопасный контекст' : 'без HTTPS'}
          </span>
          <span class="status-pill ${context.serviceWorkerControlled ? 'status-pill--ok' : 'status-pill--warn'}">
            ${context.serviceWorkerControlled ? 'офлайн включён' : 'офлайн не активен'}
          </span>
        </div>
      </div>`;
  }

  const contextTone = context.secure ? 'ok' : 'warn';
  const swTone = context.serviceWorkerControlled ? 'ok' : 'warn';

  return `
    <div class="app-dialog-head">
      <div class="app-dialog-heading">
        <span class="eyebrow">Установка и телефон</span>
        <h2 id="installDialogTitle">Открыть на ПК и телефоне</h2>
        <p>На ПК через localhost доступна полноценная установка PWA. На телефоне по локальному IP — обычная вкладка и ярлык.</p>
      </div>
      <button type="button" class="dialog-close app-dialog-close" data-close-install aria-label="Закрыть">${icon('close')}</button>
    </div>

    <div class="app-dialog-body">
      <div class="install-status-row">
        <span class="status-pill ${contextTone}">
          ${context.secure ? icon('check') : icon('warning')}
          ${context.secure ? 'безопасный контекст' : 'небезопасный контекст'}
        </span>
        <span class="status-pill ${swTone}">
          ${context.serviceWorkerControlled ? 'офлайн-кэш активен' : 'service worker не активен'}
        </span>
        <span class="status-pill status-pill--muted">${escapeHtml(context.origin)}</span>
      </div>

      ${
        context.installPromptAvailable
          ? `<div class="install-highlight">
              <div>
                <strong>Браузер готов установить приложение</strong>
                <p>Нажмите кнопку — приложение появится в меню «Пуск» или на рабочем столе.</p>
              </div>
              <button type="button" class="btn btn-primary" data-install-now>${icon('install')} Установить сейчас</button>
            </div>`
          : ''
      }

      ${
        !context.secure
          ? `<div class="install-warning">
              ${icon('warning')}
              <div>
                <strong>Вы открыли приложение по локальному IP без HTTPS</strong>
                <p>
                  Браузер не считает такой адрес безопасным: service worker не регистрируется,
                  офлайн-режим и автоматическая установка PWA недоступны. Сама страница и все
                  функции работают. Ярлык можно добавить вручную.
                </p>
              </div>
            </div>`
          : `<div class="install-ok">
              ${icon('check')}
              <div>
                <strong>Контекст безопасный</strong>
                <p>${context.localhost ? 'localhost считается безопасным даже по HTTP — на этом ПК PWA работает полноценно.' : 'Открыто по HTTPS — service worker и установка доступны.'}</p>
              </div>
            </div>`
      }

      <div class="install-steps-grid">
        <section class="install-step-card">
          <span class="install-step-num">1</span>
          <h3>На ПК</h3>
          <p>Откройте <code>http://localhost:8080</code> в Chrome или Edge.</p>
          <ul>
            <li>Нажмите иконку установки в адресной строке.</li>
            <li>Или меню браузера → «Установить приложение».</li>
            <li>После установки запускайте с ярлыка — окно откроется без адресной строки.</li>
          </ul>
        </section>

        <section class="install-step-card">
          <span class="install-step-num">2</span>
          <h3>${context.isIOS ? 'На iPhone / iPad' : context.isAndroid ? 'На Android' : 'На телефоне'}</h3>
          ${
            context.isIOS
              ? `<ol>
                  <li>Откройте адрес в <strong>Safari</strong>.</li>
                  <li>Нажмите «Поделиться» (квадрат со стрелкой).</li>
                  <li>Выберите «На экран „Домой“».</li>
                </ol>`
              : `<ol>
                  <li>Откройте адрес в Chrome.</li>
                  <li>Меню ⋮ → «Добавить на главный экран».</li>
                  <li>При HTTPS появится «Установить приложение».</li>
                </ol>`
          }
          <p class="install-note">Адрес для телефона печатает скрипт запуска: <code>http://&lt;IP компьютера&gt;:8080</code>.</p>
        </section>

        <section class="install-step-card install-step-card--wide">
          <span class="install-step-num">3</span>
          <h3>Если нужен полноценный PWA на телефоне</h3>
          <p>
            <strong>localhost на телефоне — это сам телефон</strong>, а не ваш ПК. Локальный IP
            по HTTP не даёт установку PWA. Для офлайн-режима и установки нужен HTTPS — например,
            временный туннель с ПК:
          </p>
          <pre><code>npx localtunnel --port 8080</code></pre>
          <p>или</p>
          <pre><code>cloudflared tunnel --url http://localhost:8080</code></pre>
          <p>
            Откройте полученную HTTPS-ссылку на телефоне. Альтернатива — выложить папку на любой
            HTTPS-хостинг (GitHub Pages, Netlify, Cloudflare Pages).
          </p>
        </section>
      </div>

      <div class="install-tip">
        ${icon('info')}
        <span>
          В локальной сети оба устройства должны быть подключены к одному Wi-Fi, а на ПК
          брандмауэр должен разрешать входящие подключения для Node.js или Python.
        </span>
      </div>
    </div>`;
}

function renderLanBanner() {
  const banner = $('#lanBanner');
  if (!banner) return;

  const context = pwaContext();
  const dismissed =
    sessionStorage.getItem(LAN_BANNER_KEY) === '1';

  const shouldShow =
    !context.standalone &&
    !context.secure &&
    !context.localhost &&
    !dismissed;

  banner.hidden = !shouldShow;
  if (!shouldShow) return;

  const text = $('#lanBannerText');
  if (text) {
    text.textContent =
      'Открыто по локальной сети без HTTPS. Приложение работает, но офлайн-режим и установка PWA недоступны — ярлык можно добавить вручную.';
  }
}

function dismissLanBanner() {
  const banner = $('#lanBanner');
  if (banner) banner.hidden = true;

  try {
    sessionStorage.setItem(LAN_BANNER_KEY, '1');
  } catch {
    // ignore
  }
}
