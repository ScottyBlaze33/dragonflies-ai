// Dragonflies AI UI Icons — Custom neon PNG icon pack + crisp SVG fallbacks

const CUSTOM_PNG_ICONS = {
  bell: () => 'assets/icons/icon-bell.png',
  bookmark: (filled) => (filled ? 'assets/icons/icon-bookmark-filled.png' : 'assets/icons/icon-bookmark.png'),
  comment: () => 'assets/icons/icon-comment.png',
  camera: () => 'assets/icons/icon-camera.png',
  heart: (filled) => (filled ? 'assets/icons/icon-heart-filled.png' : 'assets/icons/icon-heart.png'),
  spark: () => 'assets/icons/icon-spark.png',
  send: () => 'assets/icons/icon-send.png',
  repost: () => 'assets/icons/icon-repost.png',
  settings: () => 'assets/icons/icon-settings.png',
};

export function iconSvg(name, filled = false) {
  if (CUSTOM_PNG_ICONS[name]) {
    const src = CUSTOM_PNG_ICONS[name](filled);
    const stateClass = filled ? ' is-filled' : '';
    return `<img class="df-icon df-icon-${name}${stateClass}" src="${src}" alt="" aria-hidden="true" draggable="false" />`;
  }

  const f = filled ? 'currentColor' : 'none';
  const sw = filled ? '1.8' : '2';

  const paths = {
    home: `<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z" fill="${f}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round"/>`,
    search: `<circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="${filled ? '2.6' : '2'}"/><path d="m20 20-3.8-3.8" stroke="currentColor" stroke-width="${filled ? '2.6' : '2'}" stroke-linecap="round"/>`,
    mail: `<rect x="3" y="5" width="18" height="14" rx="3" fill="${f}" stroke="currentColor" stroke-width="${sw}"/><path d="m4 7 8 6 8-6" fill="none" stroke="${filled ? 'var(--surface-primary)' : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    profile: `<circle cx="12" cy="8" r="4" fill="${f}" stroke="currentColor" stroke-width="${sw}"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0" fill="${f}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round"/>`,
    share: `<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M16 6l-4-4-4 4M12 2v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    more: `<circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/>`,
    back: `<path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    chevronRight: `<path d="M9 18l6-6-6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    chevronDown: `<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    close: `<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
    plus: `<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>`,
    image: `<rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="9.5" r="1.5" fill="currentColor"/><path d="m21 16-5-5-6 6-3-3-4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    key: `<circle cx="8" cy="15" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="m11 12 9-9m-3 3 3 3m-5-1 2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
    moon: `<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" fill="${f}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`,
    refresh: `<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 3v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    check: `<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    trash: `<path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    pin: `<path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/>`,
  };

  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ''}</svg>`;
}
