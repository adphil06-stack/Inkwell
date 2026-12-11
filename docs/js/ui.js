// Small UI helpers: icons, action sheets, prompts, toasts.
const P = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const icons = {
  pen: P('<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>'),
  highlighter: P('<path d="M9 15l-3 3v2h4l3-3"/><path d="M9 15l7-11 4 4-11 7z"/><path d="M4 21h16" opacity=".5"/>'),
  eraser: P('<path d="M7 21h12"/><path d="M5 15l9-9 5 5-8 8H8z"/><path d="M10 10l5 5"/>'),
  lasso: P('<path d="M7 17c-3-1-4-3-4-6 0-4 4-7 9-7s9 3 9 7-4 7-9 7c-1 0-2 0-3-.3"/><circle cx="7" cy="18" r="1.6"/><path d="M7 19.5c0 1.5-1 2.5-2 2.5"/>'),
  shape: P('<circle cx="8" cy="8" r="4.5"/><rect x="11" y="11" width="9" height="9" rx="1"/>'),
  text: P('<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>'),
  image: P('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/>'),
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

function modal(content, { onClose } = {}) {
  const back = el('div', { class: 'modal-back' });
  const box = el('div', { class: 'modal' }, content);
  back.append(box);
  const close = () => { back.classList.remove('show'); setTimeout(() => back.remove(), 200); onClose && onClose(); };
  back.addEventListener('pointerdown', e => { if (e.target === back && !back.classList.contains('locked')) close(); });
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('show'));
  return { back, box, close };
}

// Action sheet. items: [{label, icon?, danger?, fn}] ; returns nothing
export function actions(title, items) {
  const list = el('div', { class: 'sheet-list' });
  const m = modal([el('h3', {}, title), list]);
  for (const it of items) {
    if (!it) continue;
    list.append(el('button', {
      class: 'sheet-item' + (it.danger ? ' danger' : ''),
      html: (it.icon ? icons[it.icon] : '') + `<span>${it.label}</span>`,
      onclick: () => { m.close(); setTimeout(() => it.fn(), 50); },
    }));
  }
  list.append(el('button', { class: 'sheet-item cancel', onclick: m.close }, 'Cancel'));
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
