// Library: notebooks grid, folders, search, new notebook, PDF import, settings, backup.
import { db, uid, createNotebook, deleteNotebook, duplicateNotebook, exportBackup, importBackup } from './db.js';
import { drawTemplate, TEMPLATES, PAPER_COLORS } from './ink.js';
import { exportPDF, shareOrDownload } from './export.js';
import { importFile, IMPORT_ACCEPT } from './slides.js';
import { openEditor, settings, saveSettings } from './editor.js';
import { themePicker, applyTheme, fontPicker, applyFont, withReveal } from './theme.js';
import { $, el, icons, toast, actions, prompt, confirm, custom, progress, pickFile } from './ui.js';

const COVERS = ['#3b6ea8', '#c0504d', '#4f8a5b', '#8064a2', '#d98b2b', '#2f3b4c', '#c76b98', '#3a9a9a'];
let state = { folder: 'all', query: '', sort: 'recent', intro: true };

export async function renderLibrary() {
  const [notebooks, folders] = await Promise.all([db.all('notebooks'), db.all('folders')]);
  renderFolders(folders, notebooks);
  const grid = $('#grid');
  grid.innerHTML = '';
  grid.classList.toggle('intro', state.intro); // cards fade in when the library opens, not while you type a search
  state.intro = true;
  let list = notebooks.filter(n => state.folder === 'all' || n.folderId === state.folder);
  if (state.query) list = list.filter(n => n.title.toLowerCase().includes(state.query.toLowerCase()));
  list.sort(state.sort === 'name' ? (a, b) => a.title.localeCompare(b.title) : (a, b) => b.updated - a.updated);

  grid.append(el('button', { class: 'card new-card', onclick: newNotebookDialog }, [
    el('div', { class: 'cover new', html: icons.plus }), el('div', { class: 'card-title' }, 'New notebook'),
  ]));
  for (const nb of list) {
    const cover = el('div', { class: 'cover', style: `--cover:${nb.cover}` });
    if (nb.thumb) cover.append(el('img', { src: nb.thumb, alt: '' }));
    const more = el('button', { class: 'card-more', html: icons.more, 'aria-label': 'Notebook options', onclick: e => { e.stopPropagation(); notebookMenu(nb, folders, e.currentTarget); } });
    const card = el('div', { class: 'card', role: 'button', tabindex: 0, style: `--i:${Math.min(grid.children.length, 20)}` }, [
      cover,
      el('div', { class: 'card-meta' }, [
        el('div', {}, [el('div', { class: 'card-title' }, nb.title), el('div', { class: 'card-date' }, `${nb.pageIds.length} page${nb.pageIds.length === 1 ? '' : 's'} · ${relTime(nb.updated)}`)]),
        more,
      ]),
    ]);
    card.addEventListener('click', () => { if (card.dataset.dragged) return; open(nb.id, card); });
    makeDraggable(card, nb, folders);
    grid.append(card);
  }
  $('#emptyHint').hidden = notebooks.length > 0;
}

// ---- Drag a notebook: hold, then drag to the trash (delete) or onto a folder button (move) ----
// A short hold starts the drag so normal scrolling of the library still works; with a mouse, just drag.
function makeDraggable(card, nb, folders) {
  let start = null, timer = null, drag = null;
  const reset = () => { clearTimeout(timer); timer = null; start = null; card.classList.remove('lifting'); };

  card.addEventListener('pointerdown', e => {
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
  const finish = e => {
    if (drag) endDrag(e);
    reset();
  };
  card.addEventListener('pointerup', finish);
  card.addEventListener('pointercancel', e => { if (drag) cancelDrag(); reset(); });
  card.addEventListener('contextmenu', e => e.preventDefault());

  function beginDrag(e) {
    timer = null;
    const cover = card.querySelector('.cover');
    const r = cover.getBoundingClientRect();
    const ghost = cover.cloneNode(true);
    ghost.classList.add('drag-ghost');
    Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.append(ghost);
    // The floating copy shrinks around your finger so the trash and folders stay visible.
    ghost.style.transformOrigin = `${start.x - r.left}px ${start.y - r.top}px`;
    drag = { ghost, ox: start.x - r.left, oy: start.y - r.top, home: r, target: null };
    card.classList.remove('lifting');
    card.classList.add('dragging');
    try { card.setPointerCapture(start.id); } catch {}
    const trash = $('#trashZone');
    trash.innerHTML = icons.trash + '<span>Drop to delete</span>';
    trash.classList.add('show');
    document.querySelectorAll('#folderBar .chip[data-folder]').forEach(c => { if (c.dataset.folder !== (nb.folderId || 'all')) c.classList.add('drop-target'); });
    document.addEventListener('touchmove', blockScroll, { passive: false });
    moveDrag(e);
  }
  function moveDrag(e) {
    const { ghost } = drag;
    ghost.style.left = e.clientX - drag.ox + 'px';
    ghost.style.top = e.clientY - drag.oy + 'px';
    const trash = $('#trashZone');
    const tr = trash.getBoundingClientRect();
    const overTrash = e.clientX > tr.left - 20 && e.clientX < tr.right + 20 && e.clientY > tr.top - 30 && e.clientY < tr.bottom + 20;
    trash.classList.toggle('over', overTrash);
    ghost.classList.toggle('over-trash', overTrash);
    let target = overTrash ? 'trash' : null;
    document.querySelectorAll('#folderBar .chip.over').forEach(c => c.classList.remove('over'));
    if (!target) {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const chip = under && under.closest('#folderBar .chip.drop-target');
      if (chip) { chip.classList.add('over'); target = chip.dataset.folder; }
    }
    drag.target = target;
  }
  async function endDrag() {
    const { target } = drag;
    cleanup(target ? null : drag.home);
    card.dataset.dragged = '1';
    setTimeout(() => delete card.dataset.dragged, 60);
    if (target === 'trash') {
      if (await confirm(`Delete "${nb.title}"? This can't be undone.`)) { card.classList.remove('dragging'); await vanish(card); await deleteNotebook(nb.id); toast(`Deleted "${nb.title}"`); }
      renderLibrary();
    } else if (target) {
      nb.folderId = target === 'all' ? null : target;
      await db.put('notebooks', nb);
      const f = folders.find(x => x.id === target);
      toast(target === 'all' ? `Moved "${nb.title}" out of its folder` : `Moved "${nb.title}" to ${f ? f.name : 'folder'}`);
      renderLibrary();
    }
  }
  function cancelDrag() { cleanup(drag.home); }
  function cleanup(home) {
    const { ghost } = drag;
    drag = null;
    document.removeEventListener('touchmove', blockScroll);
    $('#trashZone').classList.remove('show', 'over');
    document.querySelectorAll('#folderBar .chip').forEach(c => c.classList.remove('drop-target', 'over'));
    if (home) { // fly back to where it came from
      ghost.style.transition = 'left .22s ease, top .22s ease, transform .22s ease';
      ghost.style.left = home.left + 'px'; ghost.style.top = home.top + 'px'; ghost.style.transform = 'none';
      setTimeout(() => { ghost.remove(); card.classList.remove('dragging'); }, 230);
    } else { ghost.remove(); card.classList.remove('dragging'); }
  }
}
function blockScroll(e) { e.preventDefault(); }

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
// Deleted notebooks shrink away before the grid closes the gap.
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

function renderFolders(folders, notebooks) {
  const bar = $('#folderBar');
  bar.innerHTML = '';
  const chip = (id, label, count) => {
    const b = el('button', { class: 'chip' + (state.folder === id ? ' on' : ''), 'data-folder': id }, `${label} ${count != null ? '· ' + count : ''}`);
    b.onclick = () => { state.folder = id; renderLibrary(); };
    if (id !== 'all') {
      let timer;
      const f = folders.find(x => x.id === id);
      b.addEventListener('contextmenu', e => { e.preventDefault(); folderMenu(f, b); });
      b.addEventListener('pointerdown', () => (timer = setTimeout(() => folderMenu(f, b), 550)));
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(timer)));
    }
    bar.append(b);
  };
  chip('all', 'All notebooks', notebooks.length);
  for (const f of folders.sort((a, b) => a.name.localeCompare(b.name))) chip(f.id, f.name, notebooks.filter(n => n.folderId === f.id).length);
  bar.append(el('button', { class: 'chip ghost', onclick: newFolder }, '+ Folder'));
}

async function newFolder() {
  const name = await prompt('New folder', '', 'e.g. Biology, Work, Ideas');
  if (!name) return;
  const f = { id: uid(), name, created: Date.now() };
  await db.put('folders', f);
  state.folder = f.id;
  renderLibrary();
}

function folderMenu(f, anchor) {
  actions(f.name, [
    { label: 'Rename folder', icon: 'rename', fn: async () => { const n = await prompt('Rename folder', f.name); if (n) { f.name = n; await db.put('folders', f); renderLibrary(); } } },
    { label: 'Delete folder (keeps notebooks)', icon: 'trash', danger: true, fn: async () => {
      if (!(await confirm(`Delete folder "${f.name}"? Notebooks inside move to All notebooks.`))) return;
      for (const nb of await db.all('notebooks')) if (nb.folderId === f.id) { nb.folderId = null; await db.put('notebooks', nb); }
      await db.del('folders', f.id);
      state.folder = 'all';
      renderLibrary();
    } },
  ], anchor);
}

function notebookMenu(nb, folders, anchor) {
  actions(nb.title, [
    { label: 'Open', icon: 'pages', fn: () => open(nb.id) },
    { label: 'Rename', icon: 'rename', fn: async () => { const t = await prompt('Rename notebook', nb.title); if (t) { nb.title = t; await db.put('notebooks', nb); renderLibrary(); } } },
    { label: 'Move to folder…', icon: 'folder', fn: () => moveToFolder(nb, folders, anchor) },
    { label: 'Change cover color', icon: 'palette', fn: () => coverPicker(nb) },
    { label: 'Duplicate', icon: 'copy', fn: async () => { await duplicateNotebook(nb.id); renderLibrary(); } },
    { label: 'Export as PDF', icon: 'share', fn: () => exportNb(nb) },
    '-',
    { label: 'Delete', icon: 'trash', danger: true, fn: async () => {
      if (await confirm(`Delete "${nb.title}"? This can't be undone.`)) { await vanish(anchor && anchor.closest('.card')); await deleteNotebook(nb.id); renderLibrary(); }
    } },
  ], anchor);
}

function moveToFolder(nb, folders, anchor) {
  actions('Move to…', [
    { label: 'No folder', fn: async () => { nb.folderId = null; await db.put('notebooks', nb); renderLibrary(); } },
    ...folders.map(f => ({ label: f.name, icon: 'folder', fn: async () => { nb.folderId = f.id; await db.put('notebooks', nb); renderLibrary(); } })),
    { label: 'New folder…', icon: 'plus', fn: async () => {
      const name = await prompt('New folder');
      if (!name) return;
      const f = { id: uid(), name, created: Date.now() };
      await db.put('folders', f); nb.folderId = f.id; await db.put('notebooks', nb); renderLibrary();
    } },
  ], anchor);
}

function coverPicker(nb) {
  const row = el('div', { class: 'row wrap' });
  const m = custom([el('h3', {}, 'Cover color'), row]);
  for (const c of COVERS) row.append(el('button', { class: 'swatch big', style: `--c:${c}`, onclick: async () => { nb.cover = c; await db.put('notebooks', nb); m.close(); renderLibrary(); } }));
}

async function exportNb(nb) {
  const pr = progress('Preparing PDF…');
  try {
    const pages = [];
    for (const id of nb.pageIds) pages.push(await db.get('pages', id));
    const blob = await exportPDF(pages, (i, n) => pr.set(`Rendering page ${i} of ${n}…`));
    pr.close();
    await shareOrDownload(blob, nb.title + '.pdf');
  } catch (e) { pr.close(); toast('Export failed: ' + e.message, 4000); }
}

function newNotebookDialog() {
  let cover = COVERS[0], template = 'lined', paper = 'white';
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
    const nb = await createNotebook({ title: title.value.trim() || 'Untitled notebook', cover, template, paperColor: paper, folderId: state.folder === 'all' ? null : state.folder });
    m.close();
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
        title, cover: COVERS[Math.floor(Math.random() * COVERS.length)],
        template: 'blank', paperColor: 'white', folderId: state.folder === 'all' ? null : state.folder, pages,
      });
      made++;
    } catch (e) { errors.push(e.message); }
  }
  pr.close();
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
  const backup = el('button', { class: 'btn' }, 'Back up all notebooks');
  const restore = el('button', { class: 'btn' }, 'Restore from backup');
  const themes = themePicker(settings.theme || 'paper', (id, at) => {
    withReveal(at, () => { settings.theme = id; saveSettings(); applyTheme(id); });
  });
  const fonts = fontPicker(settings.font || 'system', id => { settings.font = id; saveSettings(); applyFont(id); });
  const m = custom([
    el('h3', {}, 'Settings'),
    el('h4', {}, 'Theme'),
    themes,
    el('h4', {}, 'Font'),
    fonts,
    el('h4', {}, 'Apple Pencil'),
    check('pressure', 'Pressure sensitivity — press harder for thicker, darker lines'),
    check('tilt', 'Tilt shading — lean the Pencil over to shade (Pencil and Brush pens)'),
    check('hoverDot', 'Hover dot — show where the tip will land before it touches (Pencil hover needs an M2 or newer iPad; also works with a trackpad)'),
    el('p', { class: 'small' }, 'Palm rejection is automatic: after you use the Pencil, a resting hand won\u2019t draw, scroll, zoom or turn pages.'),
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
    try { const n = await importBackup(f); m.close(); toast(`Restored ${n} notebook${n === 1 ? '' : 's'}`); renderLibrary(); }
    catch (e) { toast('Restore failed: ' + e.message, 4000); }
  };
}

export function bindLibrary() {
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
