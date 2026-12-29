// Safe UI rendering helpers, toast notifications, and native <dialog> sheet/modal controllers

export function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatRichText(text = '') {
  const safe = esc(text);
  // Highlight #hashtags and @mentions safely
  return safe
    .replace(/(#[a-zA-Z0-9_]+)/g, '<span class="hashtag">$1</span>')
    .replace(/(@[a-zA-Z0-9_]+)/g, '<span class="mention">$1</span>');
}

export function formatRoleplayText(text = '') {
  const safe = esc(text);
  return safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

export function renderAvatar({ url, name = 'D', size = 36, gradient = '' }) {
  const initials = esc((name || 'D').slice(0, 2).toUpperCase());
  if (url) {
    return `<img class="avatar avatar-${size}" src="${esc(url)}" alt="${esc(name)}" loading="lazy" />`;
  }
  const style = gradient ? ` style="background:${esc(gradient)}"` : '';
  return `<span class="avatar avatar-${size} avatar-fallback"${style} aria-label="${esc(name)}">${initials}</span>`;
}

export function showToast(message, duration = 2800) {
  // If a top-layer <dialog> is open, mount toast inside it so it is never obscured behind the modal
  const openDialog = document.querySelector('dialog[open]');
  let host = document.getElementById('toast-root');
  if (openDialog) {
    host = openDialog.querySelector('.dialog-toast-root');
    if (!host) {
      host = document.createElement('div');
      host.className = 'toast-root dialog-toast-root';
      openDialog.appendChild(host);
    }
  }
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

const sheetDialog = () => document.getElementById('sheet-dialog');
const sheetContent = () => document.getElementById('sheet-content');
const modalDialog = () => document.getElementById('modal-dialog');
const modalContent = () => document.getElementById('modal-content');

let dialogsBound = false;

export function initDialogs() {
  if (dialogsBound) return;
  dialogsBound = true;

  const sd = sheetDialog();
  if (sd) {
    // Light dismiss on backdrop click
    sd.addEventListener('click', (e) => {
      if (e.target === sd) sd.close();
    });
  }
  const md = modalDialog();
  if (md) {
    md.addEventListener('click', (e) => {
      if (e.target === md) md.close();
    });
  }
}

export function openSheet(html, onBind) {
  initDialogs();
  const sd = sheetDialog();
  const sc = sheetContent();
  if (!sd || !sc) return;
  sc.innerHTML = html;
  if (typeof onBind === 'function') onBind(sc, () => sd.close());
  if (!sd.open) sd.showModal();
}

export function closeSheet() {
  const sd = sheetDialog();
  if (sd?.open) sd.close();
}

export function openModal(html, onBind) {
  initDialogs();
  const md = modalDialog();
  const mc = modalContent();
  if (!md || !mc) return;
  mc.innerHTML = html;
  if (typeof onBind === 'function') onBind(mc, () => md.close());
  if (!md.open) md.showModal();
}

export function closeModal() {
  const md = modalDialog();
  if (md?.open) md.close();
}
