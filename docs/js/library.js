// Library: notebooks grid, folders, search, new notebook, PDF import, settings, backup.
import { db, uid, createNotebook, deleteNotebook, duplicateNotebook, exportBackup, importBackup } from './db.js';
import { drawTemplate, TEMPLATES, PAPER_COLORS } from './ink.js';
import { exportPDF, shareOrDownload } from './export.js';
import { importFile, IMPORT_ACCEPT } from './slides.js';
import { openEditor, settings, saveSettings } from './editor.js';
import { lastCrash } from './trace.js';
import { themePicker, applyTheme, fontPicker, applyFont, withReveal, themeIcon, iconTheme } from './theme.js';
import { $, el, icons, toast, actions, prompt, confirm, custom, progress, pickFile } from './ui.js';

// Pastel cover colors (same soft style as the pen palette).
const COVERS = ['#e8a385', '#ee9a96', '#f2c48d', '#e8d58a', '#a7c9a2', '#9fd0b3', '#8fd0d6', '#8fb3e8', '#c3a9ea', '#ee9cc2', '#a9aeb7', '#8a93a7'];
// Each theme's default cover color.
const THEME_COVER = { paper: '#e8a385', classic: '#8fb3e8', auto: '#8fb3e8', forest: '#a7c9a2', lavender: '#c3a9ea', graphite: '#a9aeb7', midnight: '#8fb3e8', ocean: '#8fd0d6' };
const themeCover = () => THEME_COVER[settings.theme || 'paper'] || COVERS[0];
// Old bold covers become their pastel version.
const OLD_COVERS = { '#3b6ea8': '#8fb3e8', '#c0504d': '#ee9a96', '#4f8a5b': '#9fd0b3', '#8064a2': '#c3a9ea', '#d98b2b': '#f2c48d', '#2f3b4c': '#8a93a7', '#c76b98': '#ee9cc2', '#3a9a9a': '#8fd0d6' };
// Library is layered: the top level ("Notebooks") shows folders plus notebooks that aren't in a folder.
// Tap a folder to go inside it. state.folder is the folder you're in (null = top level).
// state.sel is null, or while selecting, the Set of selected cards ('n:<id>' notebooks, 'f:<id>' folders).
let state = { folder: null, query: '', sort: 'recent', intro: true, nav: null, sel: null };

// ---------- folder helpers ----------
const pathTo = (folders, id) => {           // [root…id] folder objects
  const out = [];
  let f = folders.find(x => x.id === id);
  while (f) { out.unshift(f); f = folders.find(x => x.id === f.parentId); }
  return out;
};
const descendants = (folders, id) => {       // ids of every folder inside id (any depth)
  const out = new Set();
  const walk = pid => folders.filter(f => f.parentId === pid).forEach(f => { out.add(f.id); walk(f.id); });
  walk(id);
  return out;
};
const pathLabel = (folders, id) => (id ? pathTo(folders, id).map(f => f.name).join(' › ') : 'Notebooks');

export async function renderLibrary() {
  const [notebooks, folders] = await Promise.all([db.all('notebooks'), db.all('folders')]);
  for (const f of folders) if (f.parentId === undefined) f.parentId = null;
  for (const nb of notebooks) if (OLD_COVERS[nb.cover]) { nb.cover = OLD_COVERS[nb.cover]; db.put('notebooks', nb); }
  if (state.folder && !folders.some(f => f.id === state.folder)) state.folder = null;
  renderCrumbs(folders);

  const grid = $('#grid');
  grid.innerHTML = '';
  grid.classList.remove('intro', 'nav-in', 'nav-out');
  if (state.nav) { void grid.offsetWidth; grid.classList.add(state.nav === 'in' ? 'nav-in' : 'nav-out'); }
  else grid.classList.toggle('intro', state.intro); // cards fade in when the library opens, not while you type a search
  state.intro = true; state.nav = null;

  const byRecent = (a, b) => b.updated - a.updated, byName = (a, b) => a.title.localeCompare(b.title);
  const q = state.query.trim().toLowerCase();
  const addIdx = node => { node.style.setProperty('--i', Math.min(grid.children.length, 20)); grid.append(node); };

  if (q) {
    // Search looks everywhere, and says which folder each match is in.
    const fs = folders.filter(f => f.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    const ns = notebooks.filter(n => n.title.toLowerCase().includes(q)).sort(state.sort === 'name' ? byName : byRecent);
    fs.forEach(f => addIdx(folderCard(f, folders, notebooks, true)));
    ns.forEach(n => addIdx(notebookCard(n, folders, true)));
    if (!fs.length && !ns.length) grid.append(el('p', { class: 'folder-empty' }, `No notebooks or folders match "${state.query}".`));
  } else {
    if (!state.folder) grid.append(el('button', { class: 'card new-card', onclick: newNotebookDialog }, [
      el('div', { class: 'cover new', html: icons.plus }), el('div', { class: 'card-title' }, 'New notebook'),
    ]));
    const subs = folders.filter(f => f.parentId === state.folder).sort((a, b) => a.name.localeCompare(b.name));
    const here = notebooks.filter(n => (n.folderId || null) === state.folder).sort(state.sort === 'name' ? byName : byRecent);
    subs.forEach(f => addIdx(folderCard(f, folders, notebooks)));
    here.forEach(n => addIdx(notebookCard(n, folders)));
    if (state.folder && !subs.length && !here.length) {
      grid.append(el('div', { class: 'folder-empty' }, [
        el('div', { class: 'folder-empty-art', html: icons.folder }),
        el('p', {}, 'This folder is empty.'),
        el('p', { class: 'small' }, 'Go back to Notebooks, then hold a notebook and drag it onto this folder.'),
      ]));
    }
  }
  $('#emptyHint').hidden = notebooks.length > 0 || !!state.folder || !!q;
  drawSelection();
}

function goFolder(id, dir) {
  state.folder = id;
  state.nav = dir;
  renderLibrary();
}

// ---------- path bar (replaces the old folder buttons) ----------
function renderCrumbs(folders) {
  const bar = $('#folderBar');
  bar.innerHTML = '';
  bar.classList.add('crumbs');
  const trail = [{ id: null, name: 'Notebooks' }, ...pathTo(folders, state.folder)];
  if (state.folder) {
    const parent = trail[trail.length - 2];
    bar.append(el('button', { class: 'crumb-back', 'aria-label': 'Back to ' + parent.name, html: icons.back, 'data-drop': parent.id || 'root', onclick: () => goFolder(parent.id, 'out') }));
  }
  trail.forEach((f, i) => {
    const last = i === trail.length - 1;
    if (i) bar.append(el('span', { class: 'crumb-sep' }, '›'));
    bar.append(el('button', {
      class: 'crumb' + (last ? ' here' : ''), 'data-drop': f.id || 'root',
      onclick: () => { if (!last) goFolder(f.id, 'out'); },
      html: (i === 0 ? icons.pages : icons.folder) + `<span>${escapeHTML(f.name)}</span>`,
    }));
  });
  bar.append(el('span', { class: 'grow' }));
  if (state.sel) {
    bar.append(el('button', { class: 'chip', id: 'selAll', onclick: toggleAll }, 'Select all'));
    bar.append(el('button', { class: 'chip on', id: 'selDone', onclick: () => setSelecting(false) }, 'Done'));
    return;
  }
  bar.append(el('button', { class: 'chip ghost', id: 'selStart', onclick: () => setSelecting(true), html: icons.check + '<span>Select</span>' }));
  bar.append(el('button', { class: 'chip ghost', id: 'addFolder', onclick: newFolder, html: icons.plus + '<span>Folder</span>' }));
}
const escapeHTML = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- cards ----------
function notebookCard(nb, folders, showPath = false) {
  const cover = el('div', { class: 'cover', style: `--cover:${nb.cover}` });
  if (nb.thumb) cover.append(el('img', { src: nb.thumb, alt: '', draggable: 'false' }));
  const more = el('button', { class: 'card-more', html: icons.more, 'aria-label': 'Notebook options', onclick: e => { e.stopPropagation(); notebookMenu(nb, folders, e.currentTarget); } });
  const sub = `${nb.pageIds.length} page${nb.pageIds.length === 1 ? '' : 's'} · ${relTime(nb.updated)}`;
  const card = el('div', { class: 'card', role: 'button', tabindex: 0, 'data-key': 'n:' + nb.id }, [
    cover,
    el('div', { class: 'card-meta' }, [
      el('div', {}, [
        el('div', { class: 'card-title' }, nb.title),
        el('div', { class: 'card-date' }, showPath ? `${pathLabel(folders, nb.folderId)} · ${sub}` : sub),
      ]),
      more,
    ]),
  ]);
  card.addEventListener('click', () => { if (card.dataset.dragged) return; if (state.sel) { toggleCard(card); return; } open(nb.id, card); });
  makeDraggable(card, { kind: 'notebook', item: nb, folders });
  return card;
}

function folderCard(f, folders, notebooks, showPath = false) {
  const inside = descendants(folders, f.id); inside.add(f.id);
  const nbs = notebooks.filter(n => inside.has(n.folderId)).sort((a, b) => b.updated - a.updated);
  const subCount = folders.filter(x => x.parentId === f.id).length;
  // up to three notebooks peek out of the folder
  const peeks = nbs.slice(0, 3).map((n, i) => {
    const p = el('div', { class: 'peek', style: `--cover:${n.cover};--k:${i}` });
    if (n.thumb) p.append(el('img', { src: n.thumb, alt: '', draggable: 'false' }));
    return p;
  });
  // f.color is only set once you pick one; without it the folder follows the theme
  const art = el('div', f.color ? { class: 'folder-art tinted', style: `--fc:${f.color}` } : { class: 'folder-art' }, [el('div', { class: 'f-back' }), ...peeks, el('div', { class: 'f-front', html: icons.folder })]);
  const more = el('button', { class: 'card-more', html: icons.more, 'aria-label': 'Folder options', onclick: e => { e.stopPropagation(); folderMenu(f, folders, e.currentTarget); } });
  const parts = [`${nbs.length} notebook${nbs.length === 1 ? '' : 's'}`];
  if (subCount) parts.push(`${subCount} folder${subCount === 1 ? '' : 's'}`);
  const card = el('div', { class: 'card folder-card', role: 'button', tabindex: 0, 'data-folder-id': f.id, 'data-key': 'f:' + f.id }, [
    art,
    el('div', { class: 'card-meta' }, [
      el('div', {}, [el('div', { class: 'card-title' }, f.name), el('div', { class: 'card-date' }, showPath ? `${pathLabel(folders, f.parentId)} · ${parts.join(' · ')}` : parts.join(' · '))]),
      more,
    ]),
  ]);
  card.addEventListener('click', () => { if (card.dataset.dragged) return; if (state.sel) { toggleCard(card); return; } state.query = ''; $('#search').value = ''; goFolder(f.id, 'in'); });
  makeDraggable(card, { kind: 'folder', item: f, folders });
  return card;
}

// ---- Drag: hold a notebook or folder, then drop it onto a folder (move in), onto the path bar
// (move up a level) or onto the trash. With a mouse, just drag.
function makeDraggable(card, { kind, item, folders }) {
  let start = null, timer = null, drag = null;
  const reset = () => { clearTimeout(timer); timer = null; start = null; card.classList.remove('lifting'); };
  const currentParent = kind === 'notebook' ? (item.folderId || null) : (item.parentId || null);
  const blocked = kind === 'folder' ? descendants(folders, item.id) : new Set();
  if (kind === 'folder') blocked.add(item.id);

  card.addEventListener('pointerdown', e => {
    if (state.sel) return;   // selecting: taps pick cards, nothing drags
    if (e.target.closest('.card-more') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, type: e.pointerType };
    if (e.pointerType !== 'mouse') {
      timer = setTimeout(() => { card.classList.add('lifting'); timer = setTimeout(() => beginDrag(e), 120); }, 280);
    }
  });
  card.addEventListener('pointermove', e => {
    if (!start || e.pointerId !== start.id) return;
    if (drag) { moveDrag(e); return; }
    const d = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (start.type === 'mouse') { if (e.buttons && d > 6) beginDrag(e); }
    else if (d > 10) reset();   // moved before the hold finished: it's a scroll
  });
  card.addEventListener('pointerup', e => { if (drag) endDrag(e); reset(); });
  card.addEventListener('pointercancel', () => { if (drag) cleanup(drag.home); reset(); });
  card.addEventListener('contextmenu', e => e.preventDefault());

  const dropOK = id => id !== currentParent && !blocked.has(id);

  function beginDrag(e) {
    timer = null;
    const src = card.querySelector('.cover, .folder-art');
    const r = src.getBoundingClientRect();
    const ghost = src.cloneNode(true);
    ghost.classList.add('drag-ghost');
    if (kind === 'folder') ghost.classList.add('folder-ghost');
    Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transformOrigin: `${start.x - r.left}px ${start.y - r.top}px` });
    document.body.append(ghost);
    drag = { ghost, ox: start.x - r.left, oy: start.y - r.top, home: r, target: null, targetEl: null, x: start.x, y: start.y };
    card.classList.remove('lifting');
    card.classList.add('dragging');
    try { card.setPointerCapture(start.id); } catch {}
    const trash = $('#trashZone');
    trash.innerHTML = icons.trash + '<span>Drop to delete</span>';
    trash.classList.add('show');
    document.querySelectorAll('.folder-card[data-folder-id]').forEach(c => { if (c !== card && dropOK(c.dataset.folderId)) c.classList.add('drop-ok'); });
    document.querySelectorAll('#folderBar [data-drop]').forEach(c => { const id = c.dataset.drop === 'root' ? null : c.dataset.drop; if (dropOK(id)) c.classList.add('drop-ok'); });
    document.addEventListener('touchmove', blockScroll, { passive: false });
    autoScroll();
    moveDrag(e);
  }
  // Scroll the library while dragging near its top or bottom edge, to reach folders off screen.
  function autoScroll() {
    if (!drag) return;
    const grid = $('#grid'), r = grid.getBoundingClientRect();
    if (drag.y > r.bottom - 70) grid.scrollTop += Math.min(18, (drag.y - (r.bottom - 70)) / 3);
    else if (drag.y < r.top + 50 && drag.y > r.top - 10) grid.scrollTop -= Math.min(18, ((r.top + 50) - drag.y) / 3);
    requestAnimationFrame(autoScroll);
  }
  function moveDrag(e) {
    const { ghost } = drag;
    drag.x = e.clientX; drag.y = e.clientY;
    ghost.style.left = e.clientX - drag.ox + 'px';
    ghost.style.top = e.clientY - drag.oy + 'px';
    const trash = $('#trashZone');
    const tr = trash.getBoundingClientRect();
    const overTrash = e.clientX > tr.left - 20 && e.clientX < tr.right + 20 && e.clientY > tr.top - 30 && e.clientY < tr.bottom + 20;
    trash.classList.toggle('over', overTrash);
    ghost.classList.toggle('over-trash', overTrash);
    let target = overTrash ? 'trash' : null, targetEl = null;
    if (!target) {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      targetEl = under && under.closest('.folder-card.drop-ok, #folderBar .drop-ok');
      if (targetEl) target = targetEl.dataset.folderId || targetEl.dataset.drop;
    }
    if (targetEl !== drag.targetEl) {
      if (drag.targetEl) drag.targetEl.classList.remove('over');
      if (targetEl) targetEl.classList.add('over');
    }
    ghost.classList.toggle('over-folder', !!targetEl);
    drag.target = target; drag.targetEl = targetEl;
  }
  async function endDrag() {
    const { target, targetEl } = drag;
    card.dataset.dragged = '1';
    setTimeout(() => delete card.dataset.dragged, 60);
    if (target === 'trash') {
      cleanup(null);
      if (kind === 'notebook') {
        if (await confirm(`Delete "${item.title}"? This can't be undone.`)) { card.classList.remove('dragging'); await vanish(card); await deleteNotebook(item.id); toast(`Deleted "${item.title}"`); }
      } else if (await confirm(`Delete folder "${item.name}"? Everything inside it moves to ${pathLabel(folders, item.parentId)}.`)) {
        card.classList.remove('dragging'); await vanish(card); await removeFolder(item);
      }
      card.classList.remove('dragging');
      renderLibrary();
      return;
    }
    if (target) {
      const dest = target === 'root' ? null : target;
      await flyInto(targetEl);   // the item swoops into the folder, which bounces to catch it
      if (kind === 'notebook') item.folderId = dest; else item.parentId = dest;
      await db.put(kind === 'notebook' ? 'notebooks' : 'folders', item);
      await collapse(card);
      toast(`Moved to ${pathLabel(folders, dest)}`);
      renderLibrary();
      return;
    }
    cleanup(drag.home);
  }
  function flyInto(targetEl) {
    const { ghost } = drag;
    const tr = (targetEl.querySelector('.folder-art') || targetEl).getBoundingClientRect();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    targetEl.classList.remove('over');
    clearDragUI();
    drag = null;
    if (reduce) { ghost.remove(); return Promise.resolve(); }
    const gr = ghost.getBoundingClientRect();
    ghost.classList.remove('over-folder', 'over-trash');
    ghost.style.transition = 'left .32s cubic-bezier(.5,0,.3,1), top .32s cubic-bezier(.5,0,.3,1), transform .32s cubic-bezier(.5,0,.3,1), opacity .32s ease';
    ghost.style.transformOrigin = '50% 50%';
    ghost.style.left = tr.left + tr.width / 2 - gr.width / 2 + 'px';
    ghost.style.top = tr.top + tr.height * 0.35 - gr.height / 2 + 'px';
    ghost.style.transform = 'scale(.12) rotate(-12deg)';
    ghost.style.opacity = '0.2';
    targetEl.classList.add('catching');
    return new Promise(res => setTimeout(() => {
      ghost.remove();
      targetEl.classList.remove('catching'); void targetEl.offsetWidth; targetEl.classList.add('gulp');
      setTimeout(res, 260);
    }, 320));
  }
  function clearDragUI() {
    document.removeEventListener('touchmove', blockScroll);
    $('#trashZone').classList.remove('show', 'over');
    document.querySelectorAll('.drop-ok, .over').forEach(c => c.classList.remove('drop-ok', 'over'));
  }
  function cleanup(home) {
    const { ghost } = drag;
    drag = null;
    clearDragUI();
    if (home) { // fly back to where it came from
      ghost.style.transition = 'left .22s ease, top .22s ease, transform .22s ease';
      ghost.style.left = home.left + 'px'; ghost.style.top = home.top + 'px'; ghost.style.transform = 'none';
      setTimeout(() => { ghost.remove(); card.classList.remove('dragging'); }, 230);
    } else { ghost.remove(); card.classList.remove('dragging'); }
  }
}
function blockScroll(e) { e.preventDefault(); }
// The empty spot a moved card leaves closes smoothly.
function collapse(card) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  card.classList.add('collapse');
  return new Promise(res => setTimeout(res, 220));
}

// Opening a notebook: its cover grows to fill the screen, then fades away to reveal the pages.
function open(id, card = null) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cover = card && card.querySelector('.cover');
  const onExit = () => {
    const lib = $('#library');
    lib.hidden = false;
    renderLibrary();
    if (!reduce) { lib.classList.remove('returning'); void lib.offsetWidth; lib.classList.add('returning'); setTimeout(() => lib.classList.remove('returning'), 400); }
  };
  if (!cover || reduce) { openEditor(id, onExit); return; }
  const r = cover.getBoundingClientRect();
  const ghost = cover.cloneNode(true);
  ghost.className = 'cover open-ghost';
  ghost.style.cssText += `;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;`;
  document.body.append(ghost);
  requestAnimationFrame(() => requestAnimationFrame(() => ghost.classList.add('grow')));
  const grown = new Promise(res => setTimeout(res, 330));
  const ready = openEditor(id, onExit);
  Promise.all([grown, ready]).then(() => {
    ghost.classList.add('fade');
    setTimeout(() => ghost.remove(), 260);
  });
}
// Deleted items shrink away before the grid closes the gap.
function vanish(card) {
  if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  card.classList.add('vanish');
  return new Promise(res => setTimeout(res, 260));
}

function relTime(t) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return Math.floor(d / 60) + ' min ago';
  if (d < 86400) return Math.floor(d / 3600) + ' hr ago';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d > 300 * 86400 ? 'numeric' : undefined });
}

// ---------- select several at once ----------
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const visibleCards = () => [...document.querySelectorAll('#grid .card[data-key]')];
function setSelecting(on) {
  state.sel = on ? new Set() : null;
  state.intro = false;
  return renderLibrary();
}
function toggleCard(card) {
  const k = card.dataset.key;
  if (!state.sel.delete(k)) state.sel.add(k);
  drawSelection();
}
function toggleAll() {
  const keys = visibleCards().map(c => c.dataset.key);
  state.sel = new Set(state.sel.size === keys.length ? [] : keys);
  drawSelection();
}
function drawSelection() {
  const on = !!state.sel, cards = visibleCards(), bar = $('#selBar');
  $('#library').classList.toggle('selecting', on);
  bar.classList.toggle('show', on);
  bar.inert = !on;
  const start = $('#selStart');
  if (start) start.hidden = !cards.length;
  if (!on) { cards.forEach(c => c.removeAttribute('aria-pressed')); return; }
  // Only what's on screen can stay selected, so nothing out of sight is ever changed or deleted.
  const shown = new Set(cards.map(c => c.dataset.key));
  for (const k of [...state.sel]) if (!shown.has(k)) state.sel.delete(k);
  for (const c of cards) {
    const sel = state.sel.has(c.dataset.key);
    c.classList.toggle('selected', sel);
    c.setAttribute('aria-pressed', sel);
    const art = c.querySelector('.cover, .folder-art');
    if (!art.querySelector('.sel-check')) art.append(el('span', { class: 'sel-check', html: icons.check }));
  }
  const n = state.sel.size, notebooks = [...state.sel].filter(k => k[0] === 'n').length;
  $('#selAll').textContent = n && n === cards.length ? 'Select none' : 'Select all';
  bar.querySelector('.sel-count').textContent = n ? `${n} selected` : 'Tap items to select';
  bar.querySelectorAll('button').forEach(b => { b.disabled = b.dataset.act === 'copy' ? !notebooks : !n; });
}
// Fresh copies of the selected notebooks and folders.
async function selected() {
  const [nbs, fs] = await Promise.all([db.all('notebooks'), db.all('folders')]);
  return { folders: fs, ns: nbs.filter(n => state.sel.has('n:' + n.id)), fs: fs.filter(f => state.sel.has('f:' + f.id)) };
}
const describe = ({ ns, fs }) => [ns.length && plural(ns.length, 'notebook'), fs.length && plural(fs.length, 'folder')].filter(Boolean).join(' and ');
async function runBulk(message, work) {
  const pr = progress(message);
  let error = null;
  try { await work(pr); } catch (e) { error = e; }
  pr.close();
  await setSelecting(false);
  if (error) toast('Something went wrong: ' + error.message, 4000);
  return !error;
}
async function bulkMove(anchor) {
  const picked = await selected(), { ns, fs, folders } = picked;
  const blocked = new Set();   // a folder can't go inside itself
  for (const f of fs) { blocked.add(f.id); descendants(folders, f.id).forEach(id => blocked.add(id)); }
  const move = async dest => {
    const ok = await runBulk('Moving…', async () => {
      for (const n of ns) { n.folderId = dest; await db.put('notebooks', n); }
      for (const f of fs) { f.parentId = dest; await db.put('folders', f); }
    });
    if (ok) toast(`Moved ${describe(picked)} to ${pathLabel(folders, dest)}`);
  };
  const opts = folders.filter(f => !blocked.has(f.id)).map(f => ({ f, label: pathLabel(folders, f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  actions(`Move ${plural(ns.length + fs.length, 'item')} to…`, [
    { label: 'Notebooks (top level)', icon: 'pages', fn: () => move(null) },
    ...opts.map(({ f, label }) => ({ label, icon: 'folder', fn: () => move(f.id) })),
    { label: 'New folder here…', icon: 'plus', fn: async () => {
      const name = await prompt('New folder');
      if (!name) return;
      const f = { id: uid(), name, parentId: state.folder, created: Date.now() };
      await db.put('folders', f);
      folders.push(f);
      await move(f.id);
    } },
  ], anchor);
}
async function bulkColor() {
  const picked = await selected(), { ns, fs } = picked;
  const row = el('div', { class: 'row wrap' });
  const set = async c => {   // null = match the theme
    m.close();
    const ok = await runBulk('Changing color…', async () => {
      for (const n of ns) { n.cover = c || themeCover(); await db.put('notebooks', n); }
      for (const f of fs) { if (c) f.color = c; else delete f.color; await db.put('folders', f); }
    });
    if (ok) toast(`Changed the color of ${describe(picked)}`);
  };
  const m = custom([el('h3', {}, `Color for ${describe(picked)}`), row, el('div', { class: 'row' }, [el('button', { class: 'chip match-theme', onclick: () => set(null) }, 'Match theme')])]);
  for (const c of COVERS) row.append(el('button', { class: 'swatch big', style: `--c:${c}`, onclick: () => set(c) }));
}
async function bulkCopy() {
  const { ns } = await selected();
  if (await runBulk('Duplicating…', async pr => { for (let i = 0; i < ns.length; i++) { pr.set(`Duplicating ${i + 1} of ${ns.length}…`); await duplicateNotebook(ns[i].id); } })) toast(`Duplicated ${plural(ns.length, 'notebook')}`);
}
async function bulkDelete() {
  const picked = await selected(), { ns, fs } = picked;
  const notes = [ns.length && "Deleted notebooks can't be recovered.", fs.length && `Anything else inside the ${fs.length === 1 ? 'folder is' : 'folders is'} kept and moves up a level.`].filter(Boolean).join(' ');
  if (!(await confirm(`Delete ${describe(picked)}? ${notes}`))) return;
  await Promise.all(visibleCards().filter(c => state.sel.has(c.dataset.key)).map(vanish));
  const ok = await runBulk('Deleting…', async () => {
    for (const n of ns) await deleteNotebook(n.id);
    for (const f of fs) await removeFolder(await db.get('folders', f.id));   // re-read: its parent may have just been deleted
  });
  if (ok) toast(`Deleted ${describe(picked)}`);
}
function bindSelection() {
  const bar = $('#selBar');
  const button = (act, icon, label, fn, cls = '') => el('button', { class: 'sel-act ' + cls, 'data-act': act, html: icons[icon] + `<span>${label}</span>`, onclick: e => fn(e.currentTarget) });
  bar.append(el('span', { class: 'sel-count', 'aria-live': 'polite' }),
    button('move', 'folder', 'Move', bulkMove), button('color', 'palette', 'Color', bulkColor),
    button('copy', 'copy', 'Duplicate', bulkCopy), button('delete', 'trash', 'Delete', bulkDelete, 'danger'));
  for (const id of ['#newBtn', '#importBtn']) $(id).addEventListener('click', () => { if (state.sel) setSelecting(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.sel && !document.querySelector('.modal, .popover')) setSelecting(false); });
}

// ---------- folders ----------
async function newFolder() {
  const name = await prompt('New folder', '', 'e.g. Biology, Work, Ideas');
  if (!name) return;
  const f = { id: uid(), name, parentId: state.folder, created: Date.now() };
  await db.put('folders', f);
  await renderLibrary();
  const c = document.querySelector(`.folder-card[data-folder-id="${f.id}"]`);
  if (c) { c.classList.add('pop-in'); c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}

// Deleting a folder keeps everything in it: its notebooks and folders move up one level.
async function removeFolder(f) {
  const up = f.parentId || null;
  for (const nb of await db.all('notebooks')) if (nb.folderId === f.id) { nb.folderId = up; await db.put('notebooks', nb); }
  for (const sub of await db.all('folders')) if (sub.parentId === f.id) { sub.parentId = up; await db.put('folders', sub); }
  await db.del('folders', f.id);
  if (state.folder === f.id) state.folder = up;
}

function folderMenu(f, folders, anchor) {
  actions(f.name, [
    { label: 'Open', icon: 'folder', fn: () => goFolder(f.id, 'in') },
    { label: 'Rename folder', icon: 'rename', fn: async () => { const n = await prompt('Rename folder', f.name); if (n) { f.name = n; await db.put('folders', f); renderLibrary(); } } },
    { label: 'Move to…', icon: 'folder', fn: () => moveTo({ kind: 'folder', item: f }, folders, anchor) },
    { label: 'Change folder color', icon: 'palette', fn: () => folderColorPicker(f) },
    '-',
    { label: 'Delete folder (keeps its notebooks)', icon: 'trash', danger: true, fn: async () => {
      if (!(await confirm(`Delete folder "${f.name}"? Everything inside it moves to ${pathLabel(folders, f.parentId)}.`))) return;
      await vanish(anchor && anchor.closest('.card'));
      await removeFolder(f);
      renderLibrary();
    } },
  ], anchor);
}

function notebookMenu(nb, folders, anchor) {
  actions(nb.title, [
    { label: 'Open', icon: 'pages', fn: () => open(nb.id) },
    { label: 'Rename', icon: 'rename', fn: async () => { const t = await prompt('Rename notebook', nb.title); if (t) { nb.title = t; await db.put('notebooks', nb); renderLibrary(); } } },
    { label: 'Move to…', icon: 'folder', fn: () => moveTo({ kind: 'notebook', item: nb }, folders, anchor) },
    { label: 'Change cover color', icon: 'palette', fn: () => coverPicker(nb) },
    { label: 'Duplicate', icon: 'copy', fn: async () => { await duplicateNotebook(nb.id); renderLibrary(); } },
    { label: 'Export as PDF', icon: 'share', fn: () => exportNb(nb) },
    '-',
    { label: 'Delete', icon: 'trash', danger: true, fn: async () => {
      if (await confirm(`Delete "${nb.title}"? This can't be undone.`)) { await vanish(anchor && anchor.closest('.card')); await deleteNotebook(nb.id); renderLibrary(); }
    } },
  ], anchor);
}

// "Move to…" lists every folder with its full path (a folder can't go inside itself).
function moveTo({ kind, item }, folders, anchor) {
  const blocked = kind === 'folder' ? descendants(folders, item.id) : new Set();
  if (kind === 'folder') blocked.add(item.id);
  const current = kind === 'notebook' ? (item.folderId || null) : (item.parentId || null);
  const set = async dest => {
    if (kind === 'notebook') item.folderId = dest; else item.parentId = dest;
    await db.put(kind === 'notebook' ? 'notebooks' : 'folders', item);
    toast(`Moved to ${pathLabel(folders, dest)}`);
    renderLibrary();
  };
  const opts = folders.filter(f => !blocked.has(f.id))
    .map(f => ({ f, label: pathLabel(folders, f.id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  actions('Move to…', [
    { label: 'Notebooks (top level)' + (current === null ? '  ✓' : ''), icon: 'pages', fn: () => set(null) },
    ...opts.map(({ f, label }) => ({ label: label + (current === f.id ? '  ✓' : ''), icon: 'folder', fn: () => set(f.id) })),
    { label: 'New folder here…', icon: 'plus', fn: async () => {
      const name = await prompt('New folder');
      if (!name) return;
      const f = { id: uid(), name, parentId: state.folder, created: Date.now() };
      await db.put('folders', f);
      folders.push(f);
      await set(f.id);
    } },
  ], anchor);
}

function coverPicker(nb) {
  const row = el('div', { class: 'row wrap' });
  const m = custom([el('h3', {}, 'Cover color'), row]);
  for (const c of COVERS) row.append(el('button', { class: 'swatch big' + (c === nb.cover ? ' on' : ''), style: `--c:${c}`, onclick: async () => { nb.cover = c; await db.put('notebooks', nb); m.close(); renderLibrary(); } }));
}

// Same colors as notebook covers, plus "Match theme" to go back to the default.
function folderColorPicker(f) {
  const row = el('div', { class: 'row wrap' });
  const set = async c => { if (c) f.color = c; else delete f.color; await db.put('folders', f); m.close(); renderLibrary(); };
  const m = custom([el('h3', {}, 'Folder color'), row,
    el('div', { class: 'row' }, [el('button', { class: 'chip match-theme' + (f.color ? '' : ' on'), onclick: () => set(null) }, 'Match theme')])]);
  for (const c of COVERS) row.append(el('button', { class: 'swatch big' + (c === f.color ? ' on' : ''), style: `--c:${c}`, onclick: () => set(c) }));
}

async function exportNb(nb) {
  const pr = progress('Preparing PDF…');
  try {
    const pages = { count: nb.pageIds.length, get: i => db.get('pages', nb.pageIds[i]).then(p => { p.images = p.images || []; p.texts = p.texts || []; return p; }) };
    const blob = await exportPDF(pages, (i, n) => pr.set(`Rendering page ${i} of ${n}…`));
    pr.close();
    await shareOrDownload(blob, nb.title + '.pdf');
  } catch (e) { pr.close(); toast('Export failed: ' + e.message, 4000); }
}

function newNotebookDialog() {
  let cover = themeCover(), template = 'blank', paper = 'white';   // cover starts as the theme's color
  const title = el('input', { class: 'field', type: 'text', placeholder: 'Notebook title', value: '' });
  const covers = el('div', { class: 'row wrap' });
  const grid = el('div', { class: 'tpl-grid' });
  const papers = el('div', { class: 'row wrap' });
  const draw = () => {
    covers.innerHTML = '';
    for (const c of COVERS) covers.append(el('button', { class: 'swatch big' + (c === cover ? ' on' : ''), style: `--c:${c}`, onclick: () => { cover = c; draw(); } }));
    grid.innerHTML = '';
    for (const t of TEMPLATES) {
      const c = document.createElement('canvas');
      c.width = 124; c.height = 175;
      const ctx = c.getContext('2d'); ctx.scale(0.1, 0.1);
      drawTemplate(ctx, { width: 1240, height: 1754, template: t.id, paperColor: paper });
      grid.append(el('button', { class: 'tpl' + (t.id === template ? ' on' : ''), onclick: () => { template = t.id; draw(); } }, [c, el('span', {}, t.name)]));
    }
    papers.innerHTML = '';
    for (const p of Object.keys(PAPER_COLORS)) papers.append(el('button', { class: 'chip' + (p === paper ? ' on' : ''), onclick: () => { paper = p; draw(); } }, p[0].toUpperCase() + p.slice(1)));
  };
  draw();
  const create = el('button', { class: 'btn primary' }, 'Create');
  const cancel = el('button', { class: 'btn' }, 'Cancel');
  const m = custom([el('h3', {}, 'New notebook'), title, el('h4', {}, 'Cover'), covers, el('h4', {}, 'Paper'), grid, el('h4', {}, 'Paper color'), papers, el('div', { class: 'row end' }, [cancel, create])]);
  m.box.classList.add('wide');
  cancel.onclick = m.close;
  create.onclick = async () => {
    // New notebooks always start in the top level (Notebooks); drag them into a folder later.
    const nb = await createNotebook({ title: title.value.trim() || 'Untitled notebook', cover, template, paperColor: paper, folderId: null });
    m.close();
    state.folder = null;
    open(nb.id);
  };
}

async function importFlow() {
  const files = await pickFile(IMPORT_ACCEPT, true);
  if (!files || !files.length) return;
  const pr = progress('Opening file…');
  let last = null, made = 0;
  const errors = [];
  for (const file of files) {
    try {
      const { pages, title } = await importFile(file, (i, n, msg) => pr.set(msg || `${file.name}: page ${i} of ${n}…`));
      last = await createNotebook({
        title, cover: themeCover(),
        template: 'blank', paperColor: 'white', folderId: null, pages,   // imports start in the top level too
      });
      made++;
    } catch (e) { errors.push(e.message); }
  }
  pr.close();
  if (made) state.folder = null;
  if (errors.length) toast(errors.join(' '), 6000);
  if (made === 1 && files.length === 1) open(last.id); else renderLibrary();
}

async function settingsDialog() {
  const fingerOpts = [['auto', 'Automatic'], ['draw', 'Finger draws'], ['scroll', 'Finger scrolls']];
  const finger = el('div', { class: 'seg' });
  const drawSeg = () => {
    finger.innerHTML = '';
    for (const [v, l] of fingerOpts) finger.append(el('button', { class: settings.finger === v ? 'on' : '', onclick: () => { settings.finger = v; saveSettings(); drawSeg(); } }, l));
  };
  drawSeg();
  const check = (key, label) => {
    const box = el('input', { type: 'checkbox' });
    box.checked = settings[key] !== false;
    box.onchange = () => { settings[key] = box.checked; saveSettings(); };
    return el('label', { class: 'toggle' }, [box, ' ' + label]);
  };
  const hold = el('input', { type: 'checkbox' });
  hold.checked = settings.holdToShape;
  hold.onchange = () => { settings.holdToShape = hold.checked; saveSettings(); };
  let usage = '';
  try { const est = await navigator.storage.estimate(); usage = `Using ${(est.usage / 1048576).toFixed(1)} MB of storage on this device.`; } catch {}
  const crash = lastCrash();
  if (crash) usage += ` Last closed unexpectedly ${new Date(crash.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, while ${crash.what}.`;
  const backup = el('button', { class: 'btn' }, 'Back up all notebooks');
  const restore = el('button', { class: 'btn' }, 'Restore from backup');
  const iconImg = el('img', { class: 'app-icon-preview', src: themeIcon(settings.theme || 'paper'), alt: 'App icon for this theme' });
  const themes = themePicker(settings.theme || 'paper', (id, at) => {
    withReveal(at, () => { settings.theme = id; saveSettings(); applyTheme(id); iconImg.src = themeIcon(id); });
  });
  const fonts = fontPicker(settings.font || 'system', id => { settings.font = id; saveSettings(); applyFont(id); });
  const m = custom([
    el('h3', {}, 'Settings'),
    el('h4', {}, 'Theme'),
    themes,
    el('h4', {}, 'Font'),
    fonts,
    el('h4', {}, 'Home Screen icon'),
    el('div', { class: 'row app-icon-row' }, [iconImg, el('div', {}, [
      el('p', { class: 'small' }, 'Each theme has its own icon. iPad keeps the icon from when Inkwell was added to the Home Screen, so to switch it, add Inkwell again — your notebooks come along with a backup.'),
      el('button', { class: 'btn', onclick: () => changeIconGuide() }, 'Change Home Screen icon…'),
    ])]),
    el('h4', {}, 'Apple Pencil'),
    check('pressure', 'Pressure sensitivity — press harder for thicker lines (Fountain and Brush) and darker shading (Pencil)'),
    check('tilt', 'Tilt shading — lean the Pencil over to shade (Pencil and Brush pens)'),
    check('hoverDot', 'Hover dot — show where the tip will land before it touches (Pencil hover needs an M2 or newer iPad; also works with a trackpad)'),
    el('p', { class: 'small' }, 'Palm rejection is automatic: after you use the Pencil, a resting hand won\u2019t draw, scroll, zoom or turn pages.'),
    el('h4', {}, 'Handwriting'),
    check('cleanup', 'Clean up handwriting — when you pause, straighten lines and even out word size and spacing (Undo puts it back)'),
    el('p', { class: 'small' }, 'Only handwriting is tidied. Drawings, shapes, underlines and highlighter are left alone. You can also tidy a whole page from the ••• menu.'),
    el('h4', {}, 'Turning pages'),
    check('edgeArrows', 'Edge arrows — tap the arrows on the left/right edges to turn pages'),
    el('h4', {}, 'Finger input'),
    finger,
    el('p', { class: 'small' }, 'Automatic: your finger draws until you use an Apple Pencil, then fingers scroll and only the Pencil writes (palm rejection).'),
    el('label', { class: 'toggle' }, [hold, ' Draw and hold to make perfect shapes']),
    el('h4', {}, 'Your data'),
    el('p', { class: 'small' }, `Notebooks are stored on this iPad only. Back up regularly (save the file to iCloud Drive or Files). ${usage}`),
    el('div', { class: 'row wrap' }, [backup, restore]),
    el('h4', {}, 'Gestures'),
    el('p', { class: 'small' }, 'Pinch to zoom · two fingers to scroll · two-finger tap to undo · three-finger tap to redo · three-finger swipe left/right to change pages · draw and hold to snap shapes · while a recording plays, tap any ink to jump to that moment.'),
  ]);
  m.box.classList.add('wide');
  backup.onclick = async () => {
    const pr = progress('Creating backup…');
    const blob = await exportBackup();
    pr.close();
    await shareOrDownload(blob, `Inkwell backup ${new Date().toISOString().slice(0, 10)}.json`);
  };
  restore.onclick = async () => {
    const f = await pickFile('application/json,.json');
    if (!f) return;
    try { const n = await restoreBackupFile(f); m.close(); toast(`Restored ${n} notebook${n === 1 ? '' : 's'}`); renderLibrary(); }
    catch (e) { toast('Restore failed: ' + e.message, 4000); }
  };
}

// Restore notebooks, and the settings saved with them (pens, toggles, font). The theme stays as it is here,
// so it keeps matching this copy's Home Screen icon.
async function restoreBackupFile(f) {
  const { count, settings: saved } = await importBackup(f);
  if (saved && typeof saved === 'object') {
    const theme = settings.theme;
    // keep defaults for tools the backup doesn't know about (it may be older than, say, Fill)
    Object.assign(settings, saved, { theme, tools: { ...settings.tools, ...(saved.tools || {}) } });
    saveSettings();
    applyFont(settings.font || 'system');
  }
  return count;
}

// Step-by-step: give the Home Screen app the current theme's icon without losing anything.
function changeIconGuide() {
  const id = settings.theme || 'paper';
  const link = `${location.origin}${location.pathname}?theme=${iconTheme(id)}`;
  const step = (n, title, body, action) => el('li', { class: 'icon-step' }, [
    el('span', { class: 'num' }, String(n)),
    el('div', {}, [el('b', {}, title), el('p', { class: 'small' }, body), action || ''].filter(Boolean)),
  ]);
  const backupBtn = el('button', { class: 'btn primary' }, 'Back up now');
  backupBtn.onclick = async () => {
    const pr = progress('Creating backup…');
    try { const blob = await exportBackup(); pr.close(); await shareOrDownload(blob, `Inkwell backup ${new Date().toISOString().slice(0, 10)}.json`); }
    catch (e) { pr.close(); toast('Backup failed: ' + e.message, 4000); }
  };
  const copyBtn = el('button', { class: 'btn' }, 'Copy link');
  copyBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); }
    catch { prompt('Copy this link', link); }
  };
  const m = custom([
    el('h3', {}, 'Change Home Screen icon'),
    el('div', { class: 'row app-icon-row' }, [el('img', { class: 'app-icon-preview', src: themeIcon(id, '512'), alt: '' }),
      el('p', { class: 'small' }, 'This is the icon for your current theme. Your current Inkwell stays untouched until the very last step, so nothing can get lost.')]),
    el('ol', { class: 'icon-steps' }, [
      step(1, 'Back up your notebooks', 'Save the file to Files or iCloud Drive.', backupBtn),
      step(2, 'Copy the link for this icon', link, copyBtn),
      step(3, 'Add the new Inkwell', 'Open Safari, paste the link, then tap Share → Add to Home Screen. A second Inkwell appears with the new icon.'),
      step(4, 'Bring your notebooks over', 'Open the new Inkwell → Settings → Restore from backup, and pick the file from step 1.'),
      step(5, 'Remove the old one', 'Once everything is there, press and hold the old icon and delete it. (Deleting a Home Screen app also deletes the notes stored inside it, which is why the backup comes first.)'),
    ]),
    el('div', { class: 'row end' }, [el('button', { class: 'btn', onclick: () => m.close() }, 'Done')]),
  ]);
  m.box.classList.add('wide');
}

export function bindLibrary() {
  bindSelection();
  $('#newBtn').innerHTML = icons.plus + '<span>New</span>';
  $('#newBtn').onclick = newNotebookDialog;
  $('#importBtn').innerHTML = icons.share + '<span>Import</span>';
  $('#importBtn').title = 'Import PDF, PowerPoint or images';
  $('#importBtn').onclick = importFlow;
  $('#settingsBtn').innerHTML = icons.gear;
  $('#settingsBtn').onclick = settingsDialog;
  $('#searchIcon').innerHTML = icons.search;
  $('#search').addEventListener('input', e => { state.query = e.target.value; state.intro = false; renderLibrary(); });
  $('#sortSel').addEventListener('change', e => { state.sort = e.target.value; state.intro = false; renderLibrary(); });
}
