// ===============================================================
// SK YOUTH MANAGEMENT SYSTEM - SWEETALERT2 NOTIFICATIONS
// Standard SweetAlert2 Dialogs, Confirms, Toasts & Loaders
// ===============================================================

interface UiAlertOptions {
  type?: string;
  title?: string;
  text?: string;
  html?: string;
  confirmText?: string;
}

interface UiConfirmOptions {
  type?: string;
  title?: string;
  text?: string;
  html?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

function uiAlert(opts: UiAlertOptions = {}): Promise<unknown> {
  const { type = 'info', title = '', text = '', html = '', confirmText = 'OK' } = opts;
  if (typeof Swal === 'undefined') {
    alert(title ? `${title}\n${text}` : text);
    return Promise.resolve();
  }
  const safeIcon = type === 'danger' ? 'error' : type;
  const confirmColor = safeIcon === 'error' ? '#dc2626' : '#2563eb';

  const swalOpts: Record<string, unknown> = {
    icon: safeIcon,
    title: title || undefined,
    confirmButtonText: confirmText || 'OK',
    confirmButtonColor: confirmColor
  };

  if (html) {
    swalOpts.html = html;
  } else if (text) {
    swalOpts.text = text;
  }

  return Swal.fire(swalOpts);
}

function uiConfirm(opts: UiConfirmOptions = {}): Promise<{ isConfirmed: boolean }> {
  const {
    type = 'question',
    title = 'Are you sure?',
    text = '',
    html = '',
    confirmText = 'Yes, Confirm',
    cancelText = 'Cancel',
    danger = false
  } = opts;

  if (typeof Swal === 'undefined') {
    const ok = confirm(title ? `${title}\n${text}` : text);
    return Promise.resolve({ isConfirmed: ok });
  }

  const safeIcon = danger ? 'warning' : (type === 'danger' ? 'error' : type);
  const confirmColor = danger ? '#dc2626' : (safeIcon === 'success' ? '#059669' : '#2563eb');

  const swalOpts: Record<string, unknown> = {
    icon: safeIcon,
    title: title || undefined,
    showCancelButton: true,
    confirmButtonText: confirmText || 'Yes',
    cancelButtonText: cancelText || 'Cancel',
    confirmButtonColor: confirmColor,
    cancelButtonColor: '#64748b'
  };

  if (html) {
    swalOpts.html = html;
  } else if (text) {
    swalOpts.text = text;
  }

  return Swal.fire(swalOpts);
}

function uiLoading(title = 'Processing...', subtitle = 'Please wait a moment'): Promise<unknown> {
  if (typeof Swal === 'undefined') return Promise.resolve();
  return Swal.fire({
    title: title || 'Loading...',
    text: subtitle || undefined,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    didOpen: () => {
      Swal.showLoading();
    }
  });
}

function uiClose(): void {
  if (typeof Swal !== 'undefined') {
    Swal.close();
  }
}

const _toastMixin = typeof Swal !== 'undefined'
  ? Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3500,
      timerProgressBar: true,
      didOpen: (toast: HTMLElement) => {
        toast.addEventListener('mouseenter', Swal.stopTimer);
        toast.addEventListener('mouseleave', Swal.resumeTimer);
      }
    })
  : null;

function uiToast(type = 'info', title = '', message = '', timer = 3500): Promise<unknown> {
  if (!_toastMixin) return Promise.resolve();
  const safeIcon = type === 'danger' ? 'error' : type;

  return _toastMixin.fire({
    icon: safeIcon,
    title: title || message,
    text: title ? (message || undefined) : undefined,
    timer: timer || 3500
  });
}

function getSwalBaseConfig(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    focusConfirm: true,
    confirmButtonColor: '#2563eb',
    cancelButtonColor: '#64748b',
    ...overrides
  };
}

function getActiveTheme(): 'light' | 'dark' {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function syncThemeToggleUI(theme?: string): void {
  const active = theme || getActiveTheme();
  const btn = document.getElementById('themeToggleBtn');
  if (!btn) return;
  const icon = btn.querySelector('i');
  const label = btn.querySelector('.theme-toggle-label');
  if (active === 'dark') {
    if (icon) icon.className = 'bi bi-sun-fill';
    if (label) label.textContent = 'Light';
    btn.setAttribute('aria-label', 'Switch to light mode');
    btn.setAttribute('title', 'Switch to light mode');
  } else {
    if (icon) icon.className = 'bi bi-moon-stars-fill';
    if (label) label.textContent = 'Dark';
    btn.setAttribute('aria-label', 'Switch to dark mode');
    btn.setAttribute('title', 'Switch to dark mode');
  }
}

function applyTheme(theme: string): void {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.setAttribute('data-bs-theme', next);
  try {
    localStorage.setItem('sk_theme', next);
  } catch {
    // Ignore storage quota / private mode errors
  }
  syncThemeToggleUI(next);
  window.dispatchEvent(new CustomEvent('sk-theme-changed', { detail: { theme: next } }));
}

function toggleTheme(): void {
  applyTheme(getActiveTheme() === 'dark' ? 'light' : 'dark');
}

document.addEventListener('DOMContentLoaded', () => syncThemeToggleUI());

window.uiToast = uiToast;
window.uiAlert = uiAlert;
window.uiConfirm = uiConfirm;
window.uiLoading = uiLoading;
window.uiClose = uiClose;
window.getSwalBaseConfig = getSwalBaseConfig;
window.getActiveTheme = getActiveTheme;
window.applyTheme = applyTheme;
window.toggleTheme = toggleTheme;
window.syncThemeToggleUI = syncThemeToggleUI;
