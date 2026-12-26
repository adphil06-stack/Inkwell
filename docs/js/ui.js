// Small UI helpers: icons, action sheets, prompts, toasts.
const P = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const icons = {
  pen: P('<path d="M15.2 3.8l5 5L9 20.2l-6 .8.8-6z" fill="var(--tool-fill)"/><path d="M13 6l5 5"/><path d="M3.8 15l5.2 5.2-6 .8z" fill="var(--ink, currentColor)" stroke="var(--ink, currentColor)"/>'),
  highlighter: P('<path d="M14 3.5l6.5 6.5-7.5 7.5H9.5V14z" fill="var(--tool-fill)"/><path d="M9.5 14l3.5 3.5"/><path d="M9.5 17.5L7 20h4z" fill="currentColor"/><rect x="2.5" y="20.3" width="19" height="2.6" rx="1.3" fill="var(--ink, #ffe14d)" stroke="none"/>'),
  eraser: P('<path d="M3.6 14.4l9.6-9.6a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L10 20H8.4z" fill="var(--tool-fill)"/><path d="M3.6 14.4L8.4 20H10l3.2-3.2-5.6-5.6z" fill="#f4a5b5"/><path d="M10 20h10"/>'),
  lasso: P('<ellipse cx="12.5" cy="9.5" rx="8" ry="5.5" stroke-dasharray="3.2 2.6"/><circle cx="7.6" cy="14.6" r="1.7" fill="currentColor"/><path d="M7.2 16.3c-.6 2 .2 3.8 2.3 4.9"/>'),
  fill: P('<path style="fill:var(--ink,none)" d="M12.5 4.2c4.3-.9 7.9 1.700 7.700 5.600-.2 3.300-2.900 3.700-2.600 6.200.2 2.500-2.200 4.200-5.300 3.900-4.500-.4-8.300-2.600-8.500-6.500C3.600 9 7.600 5.200 12.500 4.200z"/>'),
  shape: P('<circle cx="7.5" cy="8" r="4.5" fill="var(--tool-fill)"/><path d="M17 3l4.2 7h-8.4z" fill="var(--tool-fill)"/><rect x="10.5" y="12.5" width="9" height="8.5" rx="1.5" fill="var(--tool-fill)"/>'),
  text: P('<rect x="2.8" y="3.5" width="18.4" height="17" rx="3" fill="var(--tool-fill)"/><path d="M7.5 8.2h9M12 8.2v8.6M10 16.8h4" stroke-width="2"/>'),
  image: P('<rect x="2.8" y="4" width="18.4" height="16" rx="2.5" fill="var(--tool-fill)"/><circle cx="8.5" cy="9.5" r="1.9" fill="#f2b632" stroke="none"/><path d="M3 17.5l5-4.5 4 3.5 3.5-3 5.7 5"/>'),
  undo: P('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'),
  redo: P('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
  back: P('<path d="M15 18l-6-6 6-6"/>'),
  more: P('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  mic: P('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0"/><path d="M12 18v3"/>'),
  stop: P('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>'),
  play: P('<path d="M7 4l13 8-13 8z" fill="currentColor"/>'),
  pause: P('<path d="M8 4v16M16 4v16" stroke-width="3"/>'),
  pages: P('<rect x="4" y="3" width="11" height="14" rx="1.5"/><path d="M9 21h9a2 2 0 002-2V8"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  prev: P('<path d="M15 18l-6-6 6-6"/>'),
  next: P('<path d="M9 18l6-6-6-6"/>'),
  paper: P('<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  share: P('<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/>'),
  folder: P('<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
  trash: P('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>'),
  copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>'),
  rotate: P('<rect x="4" y="9" width="11" height="12" rx="1.5"/><path d="M10 3.5h3.5a6 6 0 016 6V12"/><path d="M16.5 9.5l3 3 3-3"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  fit: P('<path d="M4 9V5a1 1 0 011-1h4M20 9V5a1 1 0 00-1-1h-4M4 15v4a1 1 0 001 1h4M20 15v4a1 1 0 01-1 1h-4"/><rect x="8" y="8" width="8" height="8" rx="1"/>'),
  rename: P('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>'),
  palette: P('<path d="M12 3a9 9 0 100 18c1.2 0 1.8-.9 1.4-2-.5-1.2.3-2.5 1.6-2.5H17a4 4 0 004-4c0-5-4-9.5-9-9.5z"/><circle cx="7.5" cy="11" r="1.3" fill="currentColor"/><circle cx="10.5" cy="7" r="1.3" fill="currentColor"/><circle cx="15.5" cy="7.5" r="1.3" fill="currentColor"/>'),
  flipH: P('<path d="M12 3v18" stroke-dasharray="2.4 2.6"/><path d="M9 7v10H3.500z" fill="currentColor"/><path d="M15 7v10h5.500z"/>'),
  flipV: P('<path d="M3 12h18" stroke-dasharray="2.4 2.6"/><path d="M7 9h10V3.500z" fill="currentColor"/><path d="M7 15h10v5.500z"/>'),
  turn: P('<path d="M19.500 12a7.500 7.500 0 11-2.300-5.400"/><path d="M19.800 3.200v4.300h-4.300"/>'),
  check: P('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  search: P('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>'),
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c != null) e.append(c);
  return e;
}

export function toast(msg, ms = 2200) {
  const t = el('div', { class: 'toast' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

function modal(content, { onClose, anchor } = {}) {
  const nodes = [].concat(content);
  const pop = anchor && window.innerWidth >= 600;
  const back = el('div', { class: 'modal-back' + (pop ? ' pop' : '') });
  const box = el('div', { class: pop ? 'popover' : 'modal' });
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    back.classList.remove('show'); setTimeout(() => back.remove(), 180); onClose && onClose();
  };
  // Dialogs get a header bar (title + close button) that matches the app's toolbars.
  if (nodes[0] instanceof HTMLElement && nodes[0].tagName === 'H3') {
    const title = nodes.shift();
    box.append(el('div', { class: 'modal-head' }, [title, el('button', { class: 'icon-btn close-x', 'aria-label': 'Close', html: icons.close, onclick: close })]));
  }
  box.append(el('div', { class: 'modal-body' }, nodes));
  back.append(box);
  back.addEventListener('pointerdown', e => { if (e.target === back && !back.classList.contains('locked')) close(); });
  document.body.append(back);
  if (pop) placePopover(box, anchor);
  requestAnimationFrame(() => back.classList.add('show'));
  return { back, box, close };
}

// Position a popover under (or above) the button that opened it, with an arrow pointing at it.
function placePopover(box, anchor) {
  const r = anchor.getBoundingClientRect();
  const w = box.offsetWidth, vw = window.innerWidth, vh = window.innerHeight;
  const left = Math.max(10, Math.min(vw - w - 10, r.left + r.width / 2 - w / 2));
  const below = vh - r.bottom > r.top;
  box.style.left = left + 'px';
  if (below) { box.style.top = r.bottom + 12 + 'px'; box.style.maxHeight = vh - r.bottom - 24 + 'px'; }
  else { box.style.bottom = vh - r.top + 12 + 'px'; box.style.maxHeight = r.top - 24 + 'px'; box.classList.add('above'); }
  box.style.setProperty('--arrow-x', Math.max(18, Math.min(w - 18, r.left + r.width / 2 - left)) + 'px');
  box.style.transformOrigin = `${r.left + r.width / 2 - left}px ${below ? 0 : '100%'}`;
}

// Menu. items: [{label, icon?, danger?, fn}] or '-' for a divider. anchor: the button that opened it.
export function actions(title, items, anchor = null) {
  const list = el('div', { class: 'sheet-list' });
  const pop = anchor && window.innerWidth >= 600;
  const m = modal(pop ? [el('div', { class: 'pop-title' }, title), list] : [el('h3', {}, title), list], { anchor });
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { list.append(el('div', { class: 'sheet-sep' })); continue; }
    list.append(el('button', {
      class: 'sheet-item' + (it.danger ? ' danger' : ''),
      html: `<span class="sheet-icon">${it.icon ? icons[it.icon] : ''}</span><span>${it.label}</span>`,
      onclick: () => { m.close(); setTimeout(() => it.fn(), 50); },
    }));
  }
}

// In-app color picker (instead of the iPad's system picker), opened from a button.
// Light to deep.
const SKIN_TONES = ['#fde3d0', '#f6cfb0', '#e8b48c', '#d49a6e', '#b97a50', '#96603c', '#6f442b', '#46291b'];
export function colorPicker(anchor, current, onPick) {
  const hues = [0, 25, 45, 60, 90, 140, 175, 200, 220, 260, 285, 320];
  const rows = [[92, 70], [80, 55], [65, 45], [55, 33]];
  const grid = el('div', { class: 'color-grid' });
  const grays = ['#000000', '#3a3a3c', '#636366', '#8e8e93', '#c7c7cc', '#ffffff'];
  const add = c => grid.append(el('button', { class: 'swatch' + (c.toLowerCase() === (current || '').toLowerCase() ? ' on' : ''), style: `--c:${c}`, 'aria-label': c, onclick: () => { onPick(c); m.close(); } }));
  for (const [sat, light] of rows) for (const h of hues) add(hslHex(h, sat, light));
  const grayRow = el('div', { class: 'color-grid grays' });
  for (const g of grays) grayRow.append(el('button', { class: 'swatch' + (g === current ? ' on' : ''), style: `--c:${g}`, 'aria-label': g, onclick: () => { onPick(g); m.close(); } }));
  const skinRow = el('div', { class: 'color-grid skin', role: 'group', 'aria-label': 'Skin tones' });
  for (const c of SKIN_TONES) skinRow.append(el('button', { class: 'swatch' + (c === (current || '').toLowerCase() ? ' on' : ''), style: `--c:${c}`, 'aria-label': 'Skin tone ' + c, onclick: () => { onPick(c); m.close(); } }));
  const swatches = el('div', {}, [grid, grayRow, skinRow]), any = anyColor(current, onPick);
  // Two views; the one used last opens next time
  const seg = el('div', { class: 'seg picker-tabs' });
  const show = id => {
    swatches.hidden = id !== 'swatches'; any.hidden = id !== 'any';
    [...seg.children].forEach(b => b.classList.toggle('on', b.dataset.id === id));
    try { localStorage.setItem('inkwell.picker', id); } catch {}
  };
  for (const [id, label] of [['swatches', 'Swatches'], ['any', 'Any color']]) seg.append(el('button', { 'data-id': id, onclick: () => show(id) }, label));
  let last = null;
  try { last = localStorage.getItem('inkwell.picker'); } catch {}
  show(last === 'any' ? 'any' : 'swatches');
  const m = modal([seg, swatches, any], { anchor });
}

// One pane holding every hue, from white at the top to black at the bottom, with a selector to drag around.
// The slider under it goes from gray to vivid, which makes every color reachable. Stays open while you explore.
function anyColor(current, onPick) {
  const n = parseInt((current || '#000000').slice(1), 16), [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let l = (max + min) / 2, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 1;     // grays start with a full-color pane
  let h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  const hex = () => '#' + [0, 8, 4].map(k => {
    const q = (k + h / 30) % 12;
    return Math.round((l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(q - 3, 9 - q, 1))) * 255).toString(16).padStart(2, '0');
  }).join('');
  const knob = el('span', { class: 'any-knob' }), pane = el('div', { class: 'any-pane', role: 'application', 'aria-label': 'Color: drag to choose' }, [knob]);
  const dot = el('span', { class: 'any-dot' });
  const range = el('input', { type: 'range', class: 'any-range', min: '0', max: '100', step: '1', 'aria-label': 'Gray to vivid' });
  range.value = Math.round(sat * 100);
  const paint = c => {
    pane.style.setProperty('--sat', Math.round(sat * 1000) / 10 + '%');
    knob.style.left = h / 360 * 100 + '%'; knob.style.top = (1 - l) * 100 + '%';
    knob.style.background = dot.style.background = c;
    range.style.setProperty('--vivid', `hsl(${Math.round(h)} 100% ${Math.round(Math.max(.3, Math.min(.7, l)) * 100)}%)`);
  };
  const move = e => {
    const box = pane.getBoundingClientRect();
    h = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * 360;
    l = 1 - Math.max(0, Math.min(1, (e.clientY - box.top) / box.height));
    paint(hex());
  };
  let id = null;
  pane.addEventListener('pointerdown', e => { if (id !== null) return; e.preventDefault(); id = e.pointerId; try { pane.setPointerCapture(id); } catch {} pane.classList.add('dragging'); move(e); });
  pane.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; pane.classList.remove('dragging'); onPick(hex()); };
  pane.addEventListener('pointerup', end); pane.addEventListener('pointercancel', end);
  range.addEventListener('input', () => { sat = range.value / 100; paint(hex()); });
  range.addEventListener('change', () => onPick(hex()));
  paint(current || '#000000');
  return el('div', { class: 'any-color' }, [pane, el('div', { class: 'any-row' }, [dot, range])]);
}
function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function prompt(title, value = '', placeholder = '') {
  return new Promise(resolve => {
    let done = false;
    const input = el('input', { type: 'text', value, placeholder, class: 'field' });
    const ok = el('button', { class: 'btn primary' }, 'OK');
    const cancel = el('button', { class: 'btn' }, 'Cancel');
    const m = modal([el('h3', {}, title), input, el('div', { class: 'row end' }, [cancel, ok])], { onClose: () => !done && resolve(null) });
    const finish = v => { done = true; resolve(v); m.close(); };
    ok.onclick = () => finish(input.value.trim());
    cancel.onclick = () => finish(null);
    input.addEventListener('keydown', e => e.key === 'Enter' && finish(input.value.trim()));
    setTimeout(() => { input.focus(); input.select(); }, 60);
  });
}

export function confirm(title, okLabel = 'Delete') {
  return new Promise(resolve => {
    let done = false;
    const ok = el('button', { class: 'btn danger' }, okLabel);
    const cancel = el('button', { class: 'btn' }, 'Cancel');
    const m = modal([el('h3', {}, title), el('div', { class: 'row end' }, [cancel, ok])], { onClose: () => !done && resolve(false) });
    ok.onclick = () => { done = true; resolve(true); m.close(); };
    cancel.onclick = () => { done = true; resolve(false); m.close(); };
  });
}

export function custom(nodes, opts) { return modal(nodes, opts); }

export function progress(msg) {
  const label = el('p', {}, msg);
  const m = modal([el('div', { class: 'spinner' }), label]);
  m.back.classList.add('locked');
  return { set: t => (label.textContent = t), close: m.close };
}

export function pickFile(accept, multiple = false) {
  return new Promise(resolve => {
    const input = el('input', { type: 'file', accept, style: 'display:none' });
    if (multiple) input.multiple = true;
    input.onchange = () => { resolve(multiple ? [...input.files] : input.files[0] || null); input.remove(); };
    document.body.append(input);
    input.click();
  });
}
