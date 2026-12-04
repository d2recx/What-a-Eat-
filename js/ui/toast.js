import { $ } from './dom.js';

let hideTimer = null;

export function showToast(message) {
  const toast = $('#toast');
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    toast.classList.remove('is-visible');
  }, 2800);
}
