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

export function applyTheme(id) {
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
      grid.append(el('button', { class: 'theme-card' + (t.id === sel ? ' on' : ''), onclick: () => { onPick(t.id); draw(t.id); } }, [mini, el('b', {}, t.name), el('small', {}, t.note)]));
    }
  };
  draw(current || 'auto');
  return grid;
}
