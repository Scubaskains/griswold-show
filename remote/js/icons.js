// The Griswold icon set (from the Griswold design system): 24px grid,
// 2px stroke, round caps and joins. They use the text color.
const svg = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  window: svg('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v18M4 12h16"/>'),
  face: svg('<path d="M12 3L2.5 20.5h19z"/><path d="M10 13h.01M14 13h.01"/><ellipse cx="12" cy="16.7" rx="1.6" ry="1.2"/>'),
  pixeltree: svg('<path d="M12 4h.01M10 8h.01M14 8h.01M8 12h.01M12 12h.01M16 12h.01M6 16h.01M10 16h.01M14 16h.01M18 16h.01"/><path d="M12 19v3"/>'),
  wrapped: svg('<rect x="9" y="3" width="6" height="16" rx="1"/><path d="M9 8l6-2.5M9 12l6-2.5M9 16l6-2.5"/><path d="M12 19v3"/>'),
  tree: svg('<rect x="9" y="3" width="6" height="16" rx="1"/><path d="M9 8l6-2.5M9 12l6-2.5M9 16l6-2.5"/><path d="M12 19v3"/>'),
  bush: svg('<path d="M6 19a3.5 3.5 0 0 1-.6-6.95A5 5 0 0 1 14.6 8.6 4 4 0 0 1 20 12.3 3.4 3.4 0 0 1 18.5 19z"/><path d="M3 22h18"/>'),
  roofline: svg('<path d="M2.5 11.5L12 3.5l9.5 8"/><path d="M5.5 9.5V21h13V9.5"/><path d="M10 21v-5h4v5"/>'),
  arch: svg('<path d="M4.5 21V12a7.5 7.5 0 0 1 15 0v9"/><path d="M8.5 20h.01M8.5 16h.01M9.3 11.8h.01M12 9h.01M14.7 11.8h.01M15.5 16h.01M15.5 20h.01"/>'),
  other: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
  // Interface icons
  'power': svg('<path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>'),
  'bulb': svg('<path d="M12 2.5C9 5.5 7 8.6 7 11.5a5 5 0 0 0 10 0c0-2.9-2-6-5-9z"/><path d="M9.5 16.5V20h5v-3.5"/><path d="M10.5 22.5h3"/>'),
  'check': svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  'plus': svg('<path d="M12 5v14M5 12h14"/>'),
  'x': svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  'play': svg('<path d="M7 4.5v15l12-7.5z"/>'),
  'pause': svg('<path d="M8 5v14M16 5v14"/>'),
  'skip': svg('<path d="M6 5l9 7-9 7z"/><path d="M18 5v14"/>'),
  'music': svg('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  'camera': svg('<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h3L9 4.5h6L16.5 7h3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.5"/>'),
  'calendar': svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  'clock': svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  'zap': svg('<path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12z"/>'),
  'alert': svg('<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5"/><path d="M12 17.5h.01"/>'),
  'map-pin': svg('<path d="M12 21.5s-7-6.2-7-11.5a7 7 0 0 1 14 0c0 5.3-7 11.5-7 11.5z"/><circle cx="12" cy="10" r="2.5"/>'),
  'plug': svg('<path d="M9 2.5v5M15 2.5v5"/><path d="M6 7.5h12v3a6 6 0 0 1-12 0z"/><path d="M12 16.5v5"/>'),
  'search': svg('<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5L16 16"/>'),
  'chevron-right': svg('<path d="M9 5l7 7-7 7"/>'),
  'matrix': svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h.01M11 9h.01M15 9h.01M19 9h.01M7 13h.01M11 13h.01M15 13h.01M7 17h.01M11 17h.01M15 17h.01"/>')
};

// The kinds offered when adding a prop, in the order they show.
export const PICK_KINDS = [
  ['window', 'Window or door'], ['wrapped', 'Wrapped tree'], ['pixeltree', 'Pixel tree'], ['bush', 'Bush'],
  ['roofline', 'Roofline'], ['arch', 'Arch'], ['matrix', 'Pixel matrix'], ['face', 'Singing face'], ['other', 'Something else']
];

// Props are listed in these groups.
export const CATEGORIES = [
  { key: 'trees', name: 'Trees', icon: 'tree' },
  { key: 'bushes', name: 'Bushes', icon: 'bush' },
  { key: 'windows', name: 'Windows and doors', icon: 'window' },
  { key: 'faces', name: 'Singing faces', icon: 'face' },
  { key: 'roofline', name: 'Roofline', icon: 'roofline' },
  { key: 'arches', name: 'Arches', icon: 'arch' },
  { key: 'other', name: 'Everything else', icon: 'other' }
];
// p: a prop or a summary of one ({kind, face, tree}).
export function categoryOf(p) {
  if (p.face) return 'faces';
  if (p.kind === 'matrix') return 'other';
  if (p.tree || ['pixeltree', 'wrapped', 'tree'].includes(p.kind)) return 'trees';
  return { bush: 'bushes', window: 'windows', roofline: 'roofline', arch: 'arches' }[p.kind] || 'other';
}
export function iconOf(p) {
  if (p.face) return 'face';
  if (p.kind === 'matrix') return 'matrix';
  if (p.tree) return 'pixeltree';
  return ICONS[p.kind] ? p.kind : 'other';
}
// Group items by category, keeping only categories that have items.
export function byCategory(items) {
  return CATEGORIES.map(c => ({ ...c, items: items.filter(p => categoryOf(p) === c.key) })).filter(c => c.items.length);
}
