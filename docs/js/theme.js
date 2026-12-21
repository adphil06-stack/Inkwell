// App color themes. "auto" follows the iPad's light/dark setting.
import { el } from './ui.js';

export const THEMES = [
  { id: 'auto', name: 'Auto', note: 'Follows iPad light/dark', bar: '#ffffff', accent: '#2b6fd6', desk: '#e9e9ee', bar2: '#222225', desk2: '#0f0f11' },
  { id: 'classic', name: 'Classic', note: 'Bright & clean', bar: '#ffffff', accent: '#2b6fd6', desk: '#e9e9ee' },
  { id: 'paper', name: 'Paper', note: 'Warm notebook tones', bar: '#fbf8f1', accent: '#b5562b', desk: '#e8dfcd' },
  { id: 'forest', name: 'Forest', note: 'Calm sage green', bar: '#fbfdfb', accent: '#2f7a4f', desk: '#dde7df' },
  { id: 'lavender', name: 'Lavender', note: 'Soft purple', bar: '#fdfcff', accent: '#7a4fd6', desk: '#e7e1f3' },
  { id: 'graphite', name: 'Graphite', note: 'Minimal black & white', bar: '#ffffff', accent: '#111111', desk: '#e4e4e4' },
  { id: 'midnight', name: 'Midnight', note: 'Dark, easy on the eyes', bar: '#1d1f25', accent: '#6ea8ff', desk: '#0b0c0f' },
  { id: 'ocean', name: 'Ocean', note: 'Deep blue dark', bar: '#142533', accent: '#3fc1c9', desk: '#091218' },
];

// The app icon that goes with a theme (used when Inkwell is added to the Home Screen, and for the browser tab).
export const iconTheme = id => (!id || id === 'auto') ? 'classic' : id;
export const themeIcon = (id, size = '192') => `icons/themes/${iconTheme(id)}-${size}.png`;
export function setAppIcon(id) {
  const t = iconTheme(id), set = (sel, href) => { const l = document.getElementById(sel); if (l) l.href = href; };
  set('appManifest', `manifest-${t}.webmanifest`);
  set('appFavicon', themeIcon(t, 'fav'));
  set('appTouchIcon', themeIcon(t, 'apple'));
}

export function applyTheme(id) {
  setAppIcon(id);
  const root = document.documentElement;
  if (!id || id === 'auto') delete root.dataset.theme; else root.dataset.theme = id;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim() || '#f5f5f7';
}

export function themePicker(current, onPick) {
  const grid = el('div', { class: 'theme-grid' });
  const draw = sel => {
    grid.innerHTML = '';
    for (const t of THEMES) {
      const bar = t.bar2 ? `linear-gradient(90deg, ${t.bar} 50%, ${t.bar2} 50%)` : t.bar;
      const desk = t.desk2 ? `linear-gradient(90deg, ${t.desk} 50%, ${t.desk2} 50%)` : t.desk;
      const mini = el('div', { class: 'tmini' }, [
        el('div', { class: 'bar', style: `background:${bar}` }, [el('i', { style: `background:${t.accent}` }), el('i', { style: `background:${t.accent};opacity:.35` }), el('i', { style: `background:${t.accent};opacity:.35` })]),
        el('div', { class: 'desk', style: `background:${desk}` }, el('div', { class: 'pg' })),
      ]);
      grid.append(el('button', { class: 'theme-card' + (t.id === sel ? ' on' : ''), onclick: e => { const at = e.currentTarget.getBoundingClientRect(); onPick(t.id, at); draw(t.id); } }, [mini, el('b', {}, t.name), el('small', {}, t.note)]));
    }
  };
  draw(current || 'auto');
  return grid;
}

// ---- App fonts (Settings → Font) ----
export const FONTS = [
  { id: 'system', name: 'System', note: 'iPad default (SF Pro)' },
  { id: 'rounded', name: 'Rounded', note: 'Soft & friendly' },
  { id: 'newyork', name: 'New York', note: 'Apple serif' },
  { id: 'mono', name: 'Mono', note: 'Typewriter feel' },
  { id: 'nunito', name: 'Nunito', note: 'Round & warm' },
  { id: 'quicksand', name: 'Quicksand', note: 'Light & airy' },
  { id: 'inter', name: 'Inter', note: 'Crisp & modern' },
  { id: 'lora', name: 'Lora', note: 'Bookish serif' },
  { id: 'fraunces', name: 'Fraunces', note: 'Vintage serif' },
  { id: 'patrick', name: 'Patrick Hand', note: 'Handwritten' },
];

export function applyFont(id) {
  const root = document.documentElement;
  if (!id || id === 'system') delete root.dataset.font; else root.dataset.font = id;
}

// Each card previews the font in its own lettering.
export function fontPicker(current, onPick) {
  const grid = el('div', { class: 'font-grid' });
  const draw = sel => {
    grid.innerHTML = '';
    for (const f of FONTS) {
      const card = el('button', { class: 'font-card' + (f.id === sel ? ' on' : ''), 'data-font-preview': f.id, onclick: () => { onPick(f.id); draw(f.id); } }, [
        el('span', { class: 'font-sample' }, 'Aa'),
        el('b', {}, f.name),
        el('small', {}, f.note),
      ]);
      grid.append(card);
    }
  };
  draw(current || 'system');
  return grid;
}

// Theme changes wash across the screen from the tapped card where the browser supports it.
export function withReveal(fromRect, change) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce || !fromRect) { change(); return; }
  const r = fromRect;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(change);
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
      { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => {});
}
