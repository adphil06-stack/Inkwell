// Notebook editor: Apple Pencil input, gestures, tools, selection, pages and audio replay.
import { db, uid, newPage } from './db.js';
import {
  drawTemplate, drawContent, drawStroke, invalidateStroke, strokeHit, strokeInLasso, strokeReach, fillPath, imageBounds, strokeBounds, joinBounds, warmStroke, paintPencilFrom, eraseFromStroke, distToSeg,
  pointInPolygon, computeBBox, recognizeShape, loadImage, TEMPLATES, PAPER_COLORS, drawRotatedImage, textBounds, rotatePageCW, clearInkCaches,
} from './ink.js';
import { renderPageCanvas, bgURL, exportPDF, shareOrDownload, releasePage } from './export.js';
import { Recorder, fmtTime } from './audio.js';
import { importFile, IMPORT_ACCEPT } from './slides.js';
import { planCleanup } from './refine.js';
import { nowIn, maxPixels } from './trace.js';
import { themePicker, applyTheme, fontPicker, applyFont, withReveal } from './theme.js';
import { $, $$, el, icons, toast, actions, prompt, confirm, custom, progress, pickFile, colorPicker } from './ui.js';

// ---------- Settings ----------
const SETTINGS_KEY = 'inkwell.settings';
const DEFAULTS = {
  theme: 'paper',
  finger: 'auto',          // auto | draw | scroll
  penSeen: false,
  holdToShape: true,
  pressure: true,          // Apple Pencil pressure changes line weight
  tilt: true,              // tilting the Pencil shades (Pencil style) / widens (Brush)
  hoverDot: true,          // preview dot under a hovering Pencil / trackpad pointer
  edgeArrows: true,        // tap arrows on the screen edges to turn pages
  cleanup: false,          // tidy handwriting (baseline, size, spacing) after you pause
  tool: 'pen',
  tools: {
    pen: { color: '#000000', size: 5, style: 'ballpoint' },
    highlighter: { color: '#ffe14d', size: 28 },
    eraser: { size: 24, mode: 'stroke' },   // 'stroke' = whole line, 'smooth' = only what you rub over
    shape: { color: '#000000', size: 5 },
    fill: { color: '#7f9cf5' },
    text: { color: '#000000', size: 32 },
  },
};
export const settings = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    return { ...DEFAULTS, ...s, tools: { ...DEFAULTS.tools, ...(s.tools || {}) } };
  } catch { return structuredClone(DEFAULTS); }
})();
export function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }

// 10 everyday colors on the toolbar; the rainbow button opens the full picker.
// True black plus a pastel palette — soft, but still dark enough to read on white paper. The rainbow button opens every color.
const PEN_COLORS = ['#000000', '#8b93a7', '#7f9cf5', '#6fbfe8', '#6fc7a1', '#ef8a8a', '#f2a964', '#e5c25a', '#ad8ee8', '#ee9cc2'];
const HL_COLORS = ['#fff3a3', '#ffd6a5', '#ffc6e0', '#ffc2c2', '#e3d3ff', '#cdeaff', '#c8f2ea', '#cdf5d0', '#e9f7b8', '#e6e8ec'];
// Old bold colors map to their pastel version, so saved choices carry over.
const OLD_TO_PASTEL = {
  '#1d1d1f': '#000000', '#4a4a52': '#000000', '#6b6f76': '#8b93a7', '#1f5fbf': '#7f9cf5', '#2fa8e0': '#6fbfe8', '#2f8f4e': '#6fc7a1', '#d23a3a': '#ef8a8a',
  '#e07b1a': '#f2a964', '#e2b100': '#e5c25a', '#7d3cc4': '#ad8ee8', '#d63c8a': '#ee9cc2',
  '#ffe14d': '#fff3a3', '#ffb35c': '#ffd6a5', '#ff8fc8': '#ffc6e0', '#ff8a8a': '#ffc2c2', '#c9a7ff': '#e3d3ff', '#8fd3ff': '#cdeaff',
  '#7fe8d8': '#c8f2ea', '#8ef0a0': '#cdf5d0', '#d4f27a': '#e9f7b8', '#cfd3d9': '#e6e8ec',
};
for (const conf of Object.values(settings.tools)) if (conf.color && OLD_TO_PASTEL[conf.color]) conf.color = OLD_TO_PASTEL[conf.color];
const SIZES = { pen: [3, 5, 9], highlighter: [18, 28, 42], eraser: [10, 24, 50], shape: [3, 5, 9], text: [24, 32, 46] };
// Range of the custom size slider for each tool.
const SIZE_RANGE = { pen: [1, 30], highlighter: [8, 80], eraser: [6, 140], shape: [1, 30], text: [14, 96] };
const TOOLS = ['pen', 'highlighter', 'eraser', 'lasso', 'fill', 'shape', 'text'];

let clipboard = null;
let S = null;
let bound = false;
const R = {}; // element refs

function refs() {
  Object.assign(R, {
    view: $('#editor'), stage: $('#stage'), sheet: $('#sheet'),
    bg: $('#bgC'), ink: $('#inkC'), live: $('#liveC'), textLayer: $('#textLayer'), selLayer: $('#selLayer'),
    selMenu: $('#selMenu'), fillMenu: $('#fillMenu'), opts: $('#opts'), tools: $('#tools'), title: $('#edTitle'),
    undo: $('#undoBtn'), redo: $('#redoBtn'), mic: $('#micBtn'), pageLabel: $('#pageLabel'), zoom: $('#zoomRange'), zoomPct: $('#zoomPct'),
    pagesPanel: $('#pagesPanel'), audioBar: $('#audioBar'),
  });
  R.bgCtx = R.bg.getContext('2d');
  R.inkCtx = R.ink.getContext('2d');
  R.liveCtx = R.live.getContext('2d');
}

// ---------- Open / close ----------
export async function openEditor(nbId, onExit) {
  if (!bound) { refs(); bindUI(); bound = true; }
  nowIn('opening a notebook');
  const nb = await db.get('notebooks', nbId);
  S = {
    nb, idx: 0, page: null, edits: 0, thumbs: new Map(), cache: new Map(), hist: new Map(), h: null,
    view: { s: 1, tx: 0, ty: 0 }, fit: 1, r: 1, pointers: new Map(), late: new Map(), mode: null, drawPointer: null,
    cur: null, sel: null, saveTimer: null, onExit, thumbDirty: !nb.thumb, recorder: new Recorder(), play: null,
  };
  R.title.textContent = nb.title;
  R.view.hidden = false;
  document.getElementById('library').hidden = true;
  setTool(settings.tool || 'pen');
  let startIdx = 0;
  try { startIdx = JSON.parse(localStorage.getItem('inkwell.view.' + nb.id)).idx || 0; } catch {}
  await gotoPage(Math.min(startIdx, nb.pageIds.length - 1), true);
  setTimeout(() => S && S.nb === nb && nowIn('in a notebook'), 1500);
}

async function closeEditor() {
  if (S.recorder.active) await stopRecording();
  closeAudio();
  await flush();
  if (S.thumbDirty) {
    const first = await getPage(0);
    const c = await renderPageCanvas(first, 320);
    S.nb.thumb = c.toDataURL('image/jpeg', 0.8);
    c.width = c.height = 0;
    await db.put('notebooks', S.nb);
  }
  R.view.hidden = true;
  R.pagesPanel.hidden = true;
  // hand the notebook's memory back: page images, cached drawings and the three big canvases
  for (const p of S.cache.values()) releasePage(p);
  clearInkCaches();
  for (const c of [R.bg, R.ink, R.live]) c.width = c.height = 1;
  R.pagesPanel.querySelectorAll('canvas').forEach(c => { c.width = c.height = 0; });
  const done = S.onExit;
  nowIn('in the library');
  S = null;
  done && done();
}

// ---------- Pages ----------
// Only the last few pages you've used stay in memory; the rest are read back from storage when needed.
// (Every page is saved before you leave it, so nothing is lost.)
const KEEP_PAGES = 6;
async function getPage(i) {
  const id = S.nb.pageIds[i];
  if (S.cache.has(id)) { const p = S.cache.get(id); S.cache.delete(id); S.cache.set(id, p); return p; }
  const p = await db.get('pages', id);
  p.images = p.images || []; p.texts = p.texts || [];
  if (!S) return p;
  if (S.cache.has(id)) return S.cache.get(id);     // loaded twice at once: keep the first copy
  S.cache.set(id, p);
  trimPages();
  return p;
}
function trimPages() {
  for (const [id, p] of S.cache) {
    if (S.cache.size <= KEEP_PAGES) break;
    if (p === S.page) continue;
    S.cache.delete(id);
    releasePage(p, S.page);
  }
}

// While nothing else is going on, get the next and previous pages ready so turning to them is quick.
function warmNeighbours() {
  clearTimeout(S.warmT);
  const me = S, idx = S.idx, todo = [idx + 1, idx - 1].filter(i => i >= 0 && i < S.nb.pageIds.length);
  let list = null, n = 0;
  const later = ms => { me.warmT = setTimeout(step, ms); };
  const step = async () => {
    if (S !== me || S.idx !== idx) return;
    if (S.mode || S.pointers.size || penActive(1200)) { later(600); return; }
    if (!list) { if (!todo.length) return; list = (await getPage(todo.shift())).strokes; n = 0; later(40); return; }
    const until = performance.now() + 4;       // a few milliseconds at a time
    while (n < list.length && performance.now() < until) warmStroke(list[n++]);
    if (n >= list.length) list = null;
    later(30);
  };
  later(700);
}
async function gotoPage(i, refit = false) {
  i = Math.max(0, Math.min(S.nb.pageIds.length - 1, i));
  await flush();
  clearSelection();
  const prev = S.page;
  S.idx = i;
  S.page = await getPage(i);
  if (!S.hist.has(S.page.id)) S.hist.set(S.page.id, { undo: [], redo: [] });
  S.h = S.hist.get(S.page.id);
  if (refit && !restoreView()) fitWidth();
  else if (!refit) { S.view.ty = Math.min(12, S.view.ty); clampView(); applyView(); }
  if (!refit) rememberView();
  layoutCanvases(true);
  renderTexts();
  updateChrome();
  if (!R.pagesPanel.hidden) markCurrentThumb();
  // The last page is off screen now: let go of its decoded pictures (about 22 MB for an imported PDF page).
  if (prev && prev !== S.page) releasePage(prev, S.page);
  warmNeighbours();
}

// Play a short animation on the page itself (the canvases/text layer), never during drawing.
function animateSheet(cls, ms = 380, keep = false) {
  const sh = R.sheet;
  sh.classList.remove('slide-in-up', 'page-out', 'turn-in'); void sh.offsetWidth;
  sh.classList.add(cls);
  return new Promise(res => setTimeout(() => { if (!keep) sh.classList.remove(cls); res(); }, ms));
}

// Rotate the page on screen 90° clockwise (portrait ⇄ landscape). Only this page changes.
function rotateCurrentPage() {
  clearSelection();
  pushUndo();
  rotatePageCW(S.page);
  afterPageResize();
  renderBg(); renderInk(); renderTexts();
  if (S.idx === 0) S.thumbDirty = true;
  S.edits = (S.edits || 0) + 1; S.thumbs.delete(S.page.id);
  changed();
  if (!R.pagesPanel.hidden) markCurrentThumb();
  animateSheet('turn-in', 420);
  toast(S.page.width > S.page.height ? 'Landscape' : 'Portrait');
}
// The page changed shape: keep the zoom level, re-centre it, and resize the canvases.
function afterPageResize() {
  const r = stageRect();
  S.fit = Math.min((r.width - 24) / S.page.width, 2);
  // Keep your zoom, unless the turned page would no longer fit across the screen.
  if (S.view.s > S.fit) S.view.s = S.fit;
  const W = S.page.width * S.view.s;
  S.view.tx = W <= r.width ? (r.width - W) / 2 : 12;
  S.view.ty = Math.min(S.view.ty, 12);
  clampView(); applyView();
  layoutCanvases(true);
  rememberView();
}

async function addPage(after = S.idx, template = S.page.template, paperColor = S.page.paperColor) {
  const p = newPage(S.nb.id, template, paperColor);
  await db.put('pages', p);
  S.cache.set(p.id, p);
  S.nb.pageIds.splice(after + 1, 0, p.id);
  await saveNotebook();
  await gotoPage(after + 1);
  animateSheet('slide-in-up', 360);
  if (!R.pagesPanel.hidden) buildPagesPanel();
}

async function deletePage(i) {
  if (S.nb.pageIds.length === 1) { toast('A notebook needs at least one page'); return; }
  if (!(await confirm(`Delete page ${i + 1}? This can't be undone.`))) return;
  if (i === S.idx) await animateSheet('page-out', 220, true); // stays hidden until the next page is in place
  const [id] = S.nb.pageIds.splice(i, 1);
  await db.del('pages', id);
  S.cache.delete(id);
  if (i === 0) S.thumbDirty = true;
  await saveNotebook();
  S.page = null;
  await gotoPage(Math.min(i, S.nb.pageIds.length - 1));
  R.sheet.classList.remove('page-out');
  if (!R.pagesPanel.hidden) buildPagesPanel();
  toast(`Page ${i + 1} deleted`);
}

async function duplicatePage(i) {
  await flush();
  const src = await getPage(i);
  const p = { ...structuredClone(src), id: uid() };
  await db.put('pages', p);
  S.cache.set(p.id, p);
  S.nb.pageIds.splice(i + 1, 0, p.id);
  await saveNotebook();
  await gotoPage(i + 1);
  if (!R.pagesPanel.hidden) buildPagesPanel();
}

async function movePage(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= S.nb.pageIds.length) return;
  const ids = S.nb.pageIds;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  if (i === 0 || j === 0) S.thumbDirty = true;
  await saveNotebook();
  if (S.idx === i) S.idx = j; else if (S.idx === j) S.idx = i;
  buildPagesPanel();
  updateChrome();
}

// ---------- Saving ----------
function changed() {
  if (S.idx === 0) S.thumbDirty = true;
  S.edits = (S.edits || 0) + 1; S.thumbs.delete(S.page.id);
  if (!S.dirtyAt) S.dirtyAt = performance.now();
  clearTimeout(S.saveTimer);
  S.saveTimer = setTimeout(saveWhenIdle, 700);
}
// Saving a full page takes a moment, so wait for a gap in the writing (but never more than 6 seconds).
function saveWhenIdle() {
  if (!S) return;
  if ((S.mode || penActive(500)) && performance.now() - S.dirtyAt < 6000) { S.saveTimer = setTimeout(saveWhenIdle, 250); return; }
  save();
}
async function save() {
  S.saveTimer = null; S.dirtyAt = 0;
  if (!S.page) return;
  await db.put('pages', S.page);
  await saveNotebook();
}
async function saveNotebook() { S.nb.updated = Date.now(); await db.put('notebooks', S.nb); }
async function flush() { if (S && S.saveTimer) { clearTimeout(S.saveTimer); await save(); } }

// ---------- Undo / redo ----------
// Undo snapshots share everything that didn't change. Stroke point lists are never edited in place (an edit
// always makes a new list), so a snapshot only needs a small copy of each stroke's fields, and a stroke
// that hasn't changed reuses the copy from the last snapshot. 60 undo steps cost about as much as one page.
const snapCopies = new WeakMap();
function sameFields(a, b) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}
function snapItem(o) {
  const prev = snapCopies.get(o);
  if (prev && sameFields(prev, o)) return prev;
  const c = Object.freeze({ ...o });
  snapCopies.set(o, c);
  return c;
}
const snapshot = () => ({
  strokes: S.page.strokes.map(snapItem), texts: S.page.texts.map(snapItem), images: S.page.images.map(snapItem),
  width: S.page.width, height: S.page.height, bgRot: S.page.bgRot || 0,
});
// Restoring makes fresh, editable copies, so later edits never change the saved history.
const thaw = snap => ({ ...snap, strokes: snap.strokes.map(o => ({ ...o })), texts: snap.texts.map(o => ({ ...o })), images: snap.images.map(o => ({ ...o })) });
function pushUndo() {
  S.h.undo.push(snapshot());
  if (S.h.undo.length > 60) S.h.undo.shift();
  S.h.redo = [];
  updateChrome();
}
// The part of the page that differs between two versions: a box, 'none', or null for "redraw it all".
function changedArea(a, b) {
  if (a.images.length !== b.images.length || a.images.some((im, i) => !sameFields(im, b.images[i]))) return null;
  const old = new Map(a.strokes.map((s, i) => [s.id, [s, i]])), kept = new Set();
  let box = null, at = -1;
  for (const s of b.strokes) {
    const was = old.get(s.id);
    if (!was) { box = joinBounds(box, strokeBounds(s)); continue; }
    if (was[1] < at) return null;      // stacking order changed
    at = was[1]; kept.add(s.id);
    // every redraw rounds the box again, so compare where the line is, not the box object
    const { bbox: p, ...o } = was[0], { bbox: q, ...n } = s;
    if (!sameFields(o, n)) box = joinBounds(box, joinBounds(strokeBounds(was[0]), strokeBounds(s)));
  }
  for (const s of a.strokes) if (!kept.has(s.id)) box = joinBounds(box, strokeBounds(s));
  return box || 'none';
}
function restore(snap) {
  snap = thaw(snap);
  const turned = snap.width !== S.page.width || snap.height !== S.page.height || (snap.bgRot || 0) !== (S.page.bgRot || 0);
  const area = turned || S.play || S.mode || S.rot ? null : changedArea(S.page, snap);
  Object.assign(S.page, snap);
  clearSelection();
  if (turned) { afterPageResize(); renderBg(); }
  if (area !== 'none') renderInk(null, area);
  renderTexts();
  changed();
  updateChrome();
}
function nudge(btn) { btn.classList.remove('nudge'); void btn.offsetWidth; btn.classList.add('nudge'); }
function undo() { if (S.fillPts) { clearFill(); return; } if (!S.h.undo.length) return; S.h.redo.push(snapshot()); restore(S.h.undo.pop()); nudge(R.undo); }
function redo() { if (!S.h.redo.length) return; S.h.undo.push(snapshot()); restore(S.h.redo.pop()); nudge(R.redo); }

// ---------- View / canvas layout ----------
function stageRect() { return R.stage.getBoundingClientRect(); }

// The zoom you leave a notebook at is kept: across pages, and when you close and reopen it.
const viewKey = () => 'inkwell.view.' + S.nb.id;
function rememberView() {
  clearTimeout(S.viewTimer);
  S.viewTimer = setTimeout(() => {
    if (!S) return;
    try { localStorage.setItem(viewKey(), JSON.stringify({ ...S.view, idx: S.idx })); } catch {}
  }, 300);
}
function restoreView() {
  try {
    const v = JSON.parse(localStorage.getItem(viewKey()));
    if (!v || !(v.s > 0)) return false;
    S.fit = Math.min((stageRect().width - 24) / S.page.width, 2);
    S.view = { s: v.s, tx: v.tx, ty: v.ty };
    clampView(); applyView();
    return true;
  } catch { return false; }
}

function fitWidth() {
  const r = stageRect();
  const W = S.page.width;
  const s = Math.min((r.width - 24) / W, 2);
  S.fit = s;
  S.view = { s, tx: (r.width - W * s) / 2, ty: 12 };
  applyView();
}

function clampView(r = stageRect()) {
  // Free positioning: only stop the page from being lost entirely off-screen.
  const v = S.view, W = S.page.width * v.s, H = S.page.height * v.s, keep = 80;
  v.tx = Math.min(r.width - keep, Math.max(keep - W, v.tx));
  v.ty = Math.min(r.height - keep, Math.max(keep - H, v.ty));
}

// During a zoom or pan the page's position is written once per screen frame and nothing else is touched, so it
// stays right under the fingers. The rest (menus, percentage, handle sizes) follows in the same frame, cheaply.
let viewQueued = false;
function moveView() {
  if (viewQueued) return;
  viewQueued = true;
  requestAnimationFrame(() => {
    viewQueued = false;
    if (!S || !S.page) return;
    const v = S.view;
    R.sheet.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
    if (S.sel) positionSelMenu();
    if (S.fillPts) { positionFillMenu(); scheduleLive(); }
    paintZoom();
  });
}
// Redrawing the page at a new sharpness takes a moment, so wait until the fingers have really stopped.
// Otherwise it lands between two pinches and holds up the second one.
function layoutSoon(ms = 350) {
  clearTimeout(S.layT);
  S.layT = setTimeout(() => { if (!S || !S.page) return; requestAnimationFrame(() => {
    if (!S || !S.page) return;
    if (S.mode || S.zoomFrom || S.pointers.size || penActive(500)) layoutSoon(ms); else layoutCanvases();
  }); }, ms);
}
// Safari can leave a canvas blank after it's been resized and redrawn, until something else on screen changes.
// So for the next few frames, touch both canvases and the page's layer to make it show the new drawing.
function showDrawing(frames = 3) {
  requestAnimationFrame(() => {
    if (!S || !S.page) return;
    for (const [ctx, c] of [[R.bgCtx, R.bg], [R.inkCtx, R.ink]]) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (c === R.bg) ctx.drawImage(c, 0, 0, 1, 1, 0, 0, 1, 1); else ctx.clearRect(0, 0, 1, 1);
      ctx.restore();
    }
    const v = S.view;
    R.sheet.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})` + (frames > 1 ? ` translateZ(${frames % 2 ? 0.01 : 0.02}px)` : '');
    if (frames > 1) showDrawing(frames - 1);
  });
}
// iPadOS may throw a canvas's contents away to save memory, mostly while the app is in the background.
// While you're in another app, give the page's drawing memory back. iPadOS shuts down the heaviest apps in the
// background first, and Inkwell would then have to start over. It's drawn again the moment you return.
let parkTimer = null, parked = false;
function parkCanvases() {
  if (!S || !S.page || !document.hidden || S.recorder.active) return;
  parked = true;
  for (const c of [R.bg, R.ink, R.live]) c.width = c.height = 1;
  S.liveRect = null;
  clearInkCaches();
}
function redrawPage() {
  if (!S || !S.page || R.view.hidden || parked) return;
  renderBg();
  renderInk(S.mode === 'move' || S.mode === 'scale' ? selIds() : null);
  scheduleLive();
  showDrawing();
}
function applyView() {
  const v = S.view;
  R.sheet.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
  R.sheet.style.setProperty('--inv', 1 / v.s);
  positionSelMenu();
  if (S.fillPts) { positionFillMenu(); scheduleLive(); }
  paintZoom();
}

// ---------- Zoom slider (bottom left) ----------
// 100% is the page fitted to the screen's width. The slider is logarithmic, so each bit of travel feels the
// same, and it covers the same range as pinching.
const ZOOM_MIN = 0.25, ZOOM_MAX = 8;
const zoomToPos = z => Math.log(z / ZOOM_MIN) / Math.log(ZOOM_MAX / ZOOM_MIN) * 1000;
const posToZoom = p => ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, p / 1000);
function paintZoom() {
  if (!(S.fit > 0)) return;
  const z = S.view.s / S.fit, pos = Math.max(0, Math.min(1000, zoomToPos(z))), pct = Math.round(z * 100) + '%';
  if (!S.zoomFrom) R.zoom.value = pos;            // don't fight the finger while it's dragging
  R.zoom.style.setProperty('--fill', (pos / 10).toFixed(1) + '%');
  R.zoom.setAttribute('aria-valuetext', pct);
  if (R.zoomPct.textContent !== pct) R.zoomPct.textContent = pct;
}
function bindZoom() {
  R.zoom.addEventListener('input', () => {
    if (!S) return;
    const r = stageRect(), cx = r.width / 2, cy = r.height / 2;
    // the spot in the middle of the screen when the drag began stays in the middle
    if (!S.zoomFrom) S.zoomFrom = [(cx - S.view.tx) / S.view.s, (cy - S.view.ty) / S.view.s];
    let z = posToZoom(+R.zoom.value);
    if (Math.abs(z - 1) < 0.015) z = 1;           // easy to land on exactly 100%
    const s = S.fit * z, [px, py] = S.zoomFrom;
    S.view = { s, tx: cx - px * s, ty: cy - py * s };
    clampView(r); moveView();
    clearTimeout(S.zoomT); S.zoomT = setTimeout(settleZoom, 600);
  });
  R.zoom.addEventListener('change', settleZoom);
  R.zoomPct.onclick = () => { fitWidth(); layoutCanvases(); rememberView(); };
}
function settleZoom() {      // redraw the page sharply at the new size, and remember the zoom
  if (!S) return;
  clearTimeout(S.zoomT); S.zoomFrom = null;
  applyView(); layoutSoon(150); rememberView();
}

function targetRes() {
  const W = S.page.width, H = S.page.height;
  const maxR = Math.min(3, Math.sqrt(maxPixels / (W * H)));
  return Math.max(0.5, Math.min(maxR, S.view.s * (window.devicePixelRatio || 1)));
}

function layoutCanvases(force = false) {
  const r = targetRes();
  if (!force && Math.abs(r - S.r) / S.r < 0.2) return;
  if (!force && S.r > r && S.r <= r * 2.05) return;   // zoomed out: the page is already sharper than needed
  S.r = r;
  const W = S.page.width, H = S.page.height;
  R.sheet.style.width = W + 'px';
  R.sheet.style.height = H + 'px';
  for (const c of [R.bg, R.ink]) {
    c.width = Math.round(W * r); c.height = Math.round(H * r);
    c.style.width = W + 'px'; c.style.height = H + 'px';
  }
  S.liveRect = null;
  renderBg();
  renderInk();
  showDrawing();
}

function renderBg() {
  const ctx = R.bgCtx, page = S.page;
  ctx.setTransform(S.r, 0, 0, S.r, 0, 0);
  drawTemplate(ctx, page);
  const url = bgURL(page);
  if (url) {
    const img = loadImage(url, () => S && S.page === page && renderBg());
    if (img.complete && img.naturalWidth) drawRotatedImage(ctx, img, 0, 0, page.width, page.height, page.bgRot || 0);
  }
}

function alphaFor(s) {
  const p = S.play;
  if (!p || !p.replay) return 1;
  const start = p.rec.created, end = start + p.rec.duration + 1500;
  return s.ts >= start && s.ts <= end && s.ts > start + p.t ? 0.13 : 1;
}

// region (page units): redraw only that part, for changes that touch a small area like erasing.
function renderInk(skip = null, region = null) {
  const ctx = R.inkCtx, page = S.page;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (region) {
    // whole device pixels, so the edge of the redrawn part can't show
    const x0 = Math.max(0, Math.floor(region[0] * S.r)), y0 = Math.max(0, Math.floor(region[1] * S.r));
    const x1 = Math.min(R.ink.width, Math.ceil(region[2] * S.r)), y1 = Math.min(R.ink.height, Math.ceil(region[3] * S.r));
    if (x1 <= x0 || y1 <= y0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    ctx.setTransform(S.r, 0, 0, S.r, 0, 0);
    drawContent(ctx, page, { skip, alphaFor: S.play ? alphaFor : null, region: [x0 / S.r, y0 / S.r, x1 / S.r, y1 / S.r], onImageLoad: () => S && S.page === page && renderInk(skip) });
    ctx.restore();
    return;
  }
  ctx.clearRect(0, 0, R.ink.width, R.ink.height);
  ctx.setTransform(S.r, 0, 0, S.r, 0, 0);
  drawContent(ctx, page, { skip, alphaFor: S.play ? alphaFor : null, onImageLoad: () => S && S.page === page && renderInk(skip) });
}
let inkQueued = false;
let inkRegion = null, inkAll = false, inkPage = null;
function renderInkSoon(region = null) {
  if (inkPage !== (S && S.page)) { inkRegion = null; inkAll = false; inkPage = S && S.page; }
  if (region) inkRegion = joinBounds(inkRegion, region); else inkAll = true;
  if (inkQueued) return;
  inkQueued = true;
  requestAnimationFrame(() => {
    inkQueued = false;
    const part = inkAll || !S || inkPage !== S.page ? null : inkRegion;
    inkRegion = null; inkAll = false;
    S && renderInk(S.mode === 'move' || S.mode === 'scale' ? selIds() : null, part);
  });
}

let liveQueued = false;
function scheduleLive() { if (liveQueued) return; liveQueued = true; requestAnimationFrame(drawLive); }
// liveBox: the part of the live layer the current stroke covers, when that's all there is to clear.
// livePencil: how far a Pencil stroke has been painted, so each frame only adds the new marks.
let liveBox = null, livePencil = null;
function clearLive() {
  const ctx = R.liveCtx, L = S && S.liveRect;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (liveBox && L) {
    const x = Math.floor((liveBox[0] - L.x0) * S.r) - 2, y = Math.floor((liveBox[1] - L.y0) * S.r) - 2;
    ctx.clearRect(x, y, Math.ceil((liveBox[2] - liveBox[0]) * S.r) + 5, Math.ceil((liveBox[3] - liveBox[1]) * S.r) + 5);
  } else ctx.clearRect(0, 0, R.live.width, R.live.height);
  liveBox = null; livePencil = null;
}

// The live layer (the stroke you're drawing, eraser ring, lasso, hover dot) only covers the part of the page
// on screen plus a margin, not the whole page, so zooming in doesn't make it huge. Its edges snap to a
// coarse grid so ordinary panning rarely needs a new canvas.
function placeLive() {
  const v = S.view, r = S.rect || stageRect(), W = S.page.width, H = S.page.height;
  const pad = Math.max(r.width, r.height) * 0.12 / v.s, g = 256;
  const x0 = Math.max(0, Math.floor((-v.tx / v.s - pad) / g) * g);
  const y0 = Math.max(0, Math.floor((-v.ty / v.s - pad) / g) * g);
  const x1 = Math.min(W, Math.ceil(((r.width - v.tx) / v.s + pad) / g) * g);
  const y1 = Math.min(H, Math.ceil(((r.height - v.ty) / v.s + pad) / g) * g);
  const L = S.liveRect;
  if (L && L.x0 === x0 && L.y0 === y0 && L.x1 === x1 && L.y1 === y1 && L.r === S.r) return;
  S.liveRect = { x0, y0, x1, y1, r: S.r };
  const c = R.live, w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const pw = Math.max(1, Math.round(w * S.r)), ph = Math.max(1, Math.round(h * S.r));
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  c.style.left = x0 + 'px'; c.style.top = y0 + 'px'; c.style.width = w + 'px'; c.style.height = h + 'px';
}

function drawLive() {
  liveQueued = false;
  if (!S) return;
  const ctx = R.liveCtx;
  const before = S.liveRect;
  placeLive();
  const L = S.liveRect;
  if (L !== before) { liveBox = null; livePencil = null; }          // a new or moved layer
  const c = S.mode === 'draw' ? S.cur : null;
  if (c && c.style === 'pencil' && c.tool === 'pen' && !c.crisp) {
    const first = c.points[0][2], started = livePencil && livePencil.points === c.points && livePencil.first === first && livePencil.pressure === c.pressure;
    if (!started) { clearLive(); livePencil = { points: c.points, first, pressure: c.pressure, done: 0 }; }
    ctx.setTransform(S.r, 0, 0, S.r, -L.x0 * S.r, -L.y0 * S.r);
    livePencil.done = paintPencilFrom(ctx, c, livePencil.done);
    return;
  }
  clearLive();
  ctx.setTransform(S.r, 0, 0, S.r, -L.x0 * S.r, -L.y0 * S.r);   // same scale as the ink layer, shifted to the visible area
  if (S.rot && S.rot.live && S.sel) {
    const { cx, cy, deg } = S.rot, page = S.page;
    ctx.translate(cx, cy); ctx.rotate(deg * Math.PI / 180); ctx.translate(-cx, -cy);
    for (const im of page.images) if (S.sel.images.has(im.id)) { const img = loadImage(im.src); if (img.complete) drawRotatedImage(ctx, img, im.x, im.y, im.w, im.h, im.rot || 0, im); }
    for (const fills of [true, false]) for (const s of page.strokes) if (S.sel.strokes.has(s.id) && (s.tool === 'fill') === fills) drawStroke(ctx, s);
  } else if (S.mode === 'draw' && S.cur) {
    invalidateStroke(S.cur);
    // Predicted points only fill the gap on screen; they're never saved
    const shown = S.ahead && S.ahead.length && !S.cur.snapped ? { ...S.cur, points: S.cur.points.concat(S.ahead) } : S.cur;
    drawStroke(ctx, shown);
    liveBox = strokeBounds(shown);
  } else if (S.mode === 'erase' && S.eraserPos) {
    const [x, y] = S.eraserPos;
    ctx.beginPath(); ctx.arc(x, y, settings.tools.eraser.size / 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,120,120,0.15)'; ctx.fill();
    ctx.lineWidth = 1.5 / S.view.s; ctx.strokeStyle = 'rgba(80,80,80,0.6)'; ctx.stroke();
  } else if (S.mode === 'lasso' && S.lasso) {
    ctx.beginPath();
    S.lasso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.setLineDash([8 / S.view.s, 6 / S.view.s]);
    ctx.lineWidth = 2 / S.view.s; ctx.strokeStyle = '#2b7de9'; ctx.stroke();
    ctx.fillStyle = 'rgba(43,125,233,0.06)'; ctx.fill();
  } else if (S.mode === 'fill' ? S.lasso : S.fillPts) {
    // The outline being drawn, or the finished one waiting for Fill (shown lightly tinted)
    const pts = S.mode === 'fill' ? S.lasso : S.fillPts, path = fillPath(pts), color = settings.tools.fill.color;
    ctx.save();
    ctx.globalAlpha = S.mode === 'fill' ? 0.15 : 0.35; ctx.fillStyle = color; ctx.fill(path);
    ctx.globalAlpha = 1; ctx.setLineDash([8 / S.view.s, 6 / S.view.s]);
    ctx.lineWidth = 2 / S.view.s; ctx.strokeStyle = '#2b7de9'; ctx.stroke(path);
    ctx.restore();
  } else if ((S.mode === 'move' || S.mode === 'scale') && S.sel) {
    applySelTransform(ctx);
    const page = S.page;
    for (const im of page.images) if (S.sel.images.has(im.id)) { const img = loadImage(im.src); if (img.complete) drawRotatedImage(ctx, img, im.x, im.y, im.w, im.h, im.rot || 0, im); }
    for (const fills of [true, false]) for (const s of page.strokes) if (S.sel.strokes.has(s.id) && (s.tool === 'fill') === fills) drawStroke(ctx, s);
  } else if (!S.mode && S.hover) {
    drawHover(ctx, S.hover);
  }
}

// Hover preview: a translucent dot under a hovering Apple Pencil (or trackpad pointer)
// showing where the tip will land, in the current tool's color and size.
function drawHover(ctx, [x, y]) {
  const inv = 1 / S.view.s, t = settings.tools, tool = S.tool;
  ctx.save();
  if (tool === 'eraser') {
    ctx.beginPath(); ctx.arc(x, y, t.eraser.size / 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(120,120,120,0.12)'; ctx.fill();
    ctx.lineWidth = 1.5 * inv; ctx.strokeStyle = 'rgba(80,80,80,0.55)'; ctx.stroke();
  } else if (tool === 'pen' || tool === 'shape' || tool === 'highlighter') {
    const conf = t[tool];
    const r = Math.max(3 * inv, (tool === 'highlighter' ? conf.size : conf.size * 0.9) / 2);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.globalAlpha = tool === 'highlighter' ? 0.35 : 0.4;
    ctx.fillStyle = conf.color; ctx.fill();
    ctx.globalAlpha = 0.5; ctx.lineWidth = 1 * inv; ctx.strokeStyle = 'rgba(90,90,90,0.8)'; ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(x, y, 4 * inv, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(110,110,110,0.45)'; ctx.fill();
  }
  ctx.restore();
}
function setHover(e) {
  const r = S.rect || stageRect();
  S.hover = [(e.clientX - r.left - S.view.tx) / S.view.s, (e.clientY - r.top - S.view.ty) / S.view.s];
  scheduleLive();
}
function clearHover() { if (S && S.hover) { S.hover = null; scheduleLive(); } }

// ---------- Input ----------
const fingerDraws = () => settings.finger === 'draw' || (settings.finger === 'auto' && !settings.penSeen);
function toPage(e) {
  const r = S.rect || stageRect();
  return [(e.clientX - r.left - S.view.tx) / S.view.s, (e.clientY - r.top - S.view.ty) / S.view.s];
}
const touchList = () => [...S.pointers.values()].filter(p => p.type === 'touch');

function onDown(e) {
  if (!S) return;
  S.hover = null;
  if (e.target.closest('#selMenu, #fillMenu, .tb-grip, .tb-width')) return;
  // A finger that lands on an edge arrow still counts as one half of a pinch.
  const onArrow = !!e.target.closest('.edge-arrow'), second = e.pointerType === 'touch' && touchList().length === 1;
  if (onArrow && e.pointerType === 'mouse') return;
  // The Pencil can write straight over a page arrow. Only a quick tap there, when you weren't just writing, turns the page.
  let arrowTap = 0;
  if (onArrow && e.pointerType === 'pen' && !penActive(1200)) {
    arrowTap = e.target.closest('.edge-arrow').id === 'edgePrev' ? -1 : 1;
    if (S.tool === 'eraser' || S.tool === 'text') { S.lastPen = performance.now(); turnPage(arrowTap); return; }
  }
  if (S.tool === 'text' && e.target.closest('.textbox') && !second) return;
  if (document.activeElement && document.activeElement.classList.contains('textbox') && !e.target.closest('.textbox')) {
    document.activeElement.blur();
    if (S.tool === 'text') { // tapping away just finishes editing (but remember the finger, in case it's the start of a pinch)
      if (e.pointerType === 'touch') S.pointers.set(e.pointerId, { type: 'touch', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      return;
    }
  }
  S.rect = stageRect();

  // ---- Palm rejection ----
  // Once an Apple Pencil has been used, ignore touches that look like a resting hand: a large contact area,
  // or anything that lands while the Pencil is writing or just after it lifts.
  // (A flat thumb can look as big as a palm, so size alone only counts while the Pencil is in use.)
  const big = e.pointerType === 'touch' && isPalm(e);
  if (e.pointerType === 'touch') {
    S.touchSeq = (S.touchSeq || 0) + 1;
    if (settings.penSeen && (contactSize(e) > 130 || (big && !second && penActive(1200)) || penActive(150))) {
      // Landed just after writing: if it turns out to be a moving finger, onMove lets it back in.
      if (!big && S.drawType !== 'pen') S.late.set(e.pointerId, { x0: e.clientX, y0: e.clientY });
      return;
    }
  }
  if (e.pointerType === 'touch' && S.mode === 'swipe3done') return;
  if (e.pointerType === 'pen') {
    S.lastPen = performance.now();
    if (!settings.penSeen) { settings.penSeen = true; saveSettings(); }
    // If the last lift was never reported, finish that stroke now instead of ignoring this new one.
    if (S.drawPointer != null && S.drawType === 'pen') {
      const q = S.pointers.get(S.drawPointer) || { x: e.clientX, y: e.clientY };
      onUp({ type: 'pointerup', pointerId: S.drawPointer, pointerType: 'pen', clientX: q.x, clientY: q.y });
    }
    rejectHandTouches();
    S.arrowTap = arrowTap;
  }

  S.pointers.set(e.pointerId, { type: e.pointerType, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), big });
  if (!onArrow) try { R.stage.setPointerCapture(e.pointerId); } catch {}

  if (e.pointerType === 'touch') {
    const touches = touchList();
    if (touches.length === 2) {
      if (touches[0].big && touches[1].big) return;   // two large contacts are a hand, not a pinch
      if (penActive(1500) && Math.abs(touches[1].t0 - touches[0].t0) > 400) return;   // a hand settling between words
      if (S.drawPointer != null && S.drawType === 'touch') cancelAction();
      if (S.mode === 'pan' || S.mode === null || S.drawPointer == null) startPinch();
      return;
    }
    if (touches.length === 3) {
      // Already zooming: a stray third contact (knuckle, palm edge) must not turn it into a page swipe.
      if (S.mode === 'pinch' && (S.pinch.zoomed || performance.now() - S.pinch.t0 > 250)) { S.pointers.delete(e.pointerId); return; }
      if (penActive(700)) return;
      startSwipe3(); return;
    }
    if (touches.length > 3 || S.mode === 'swipe3') return;
    if (S.mode || onArrow || (big && settings.penSeen)) return;   // pencil is busy, an arrow tap, or a resting hand: wait for a second finger
    if (!fingerDraws() && !onSelHandle(...toPage(e))) { startPan(e); return; }
  }
  if (e.pointerType === 'mouse' && e.button !== 0) { startPan(e); return; }
  if (e.pointerType === 'pen' && S.drawType === 'touch' && S.drawPointer != null) cancelAction(); // palm started a stroke first
  if (S.drawPointer != null || S.mode === 'pinch') return;
  beginTool(e);
}

// A fingertip reports roughly 20–50px of contact on iPad; a resting palm is much larger.
const contactSize = e => Math.max(e.width || 0, e.height || 0);
const isPalm = e => contactSize(e) > 80;
const penActive = (ms = 450) => S.drawType === 'pen' || performance.now() - (S.lastPen || -1e9) < ms;

// The Pencil just touched down: any finger/hand contact already on the screen was the palm.
// Undo whatever it did (scroll/zoom/stroke) and stop listening to it.
function rejectHandTouches() {
  if (S.mode === 'pan' && S.pan) { S.view.tx = S.pan.tx0; S.view.ty = S.pan.ty0; applyView(); S.mode = null; S.pan = null; }
  if (S.mode === 'pinch' && S.pinch) { S.view = { s: S.pinch.s0, tx: S.pinch.tx0, ty: S.pinch.ty0 }; applyView(); layoutSoon(); S.mode = null; S.pinch = null; }
  if (S.mode === 'swipe3' && S.sw) { S.view.tx = S.sw.tx0; S.view.ty = S.sw.ty0; applyView(); }
  if (S.mode === 'swipe3' || S.mode === 'swipe3done') S.mode = null;
  S.late.clear();
  if (S.drawPointer != null && S.drawType === 'touch') cancelAction();
  for (const [id, p] of S.pointers) if (p.type === 'touch') S.pointers.delete(id);
}

function forgetTouches() {
  S.late.clear();
  for (const [id, p] of S.pointers) if (p.type === 'touch') S.pointers.delete(id);
  if (S.mode === 'pinch') { S.pinch.moved = true; endPinch(); }
  else if (S.mode === 'swipe3') finishSwipe3(true);
  if (S.mode === 'pan' || S.mode === 'swipe3done') { S.mode = null; S.pan = null; rememberView(); }
  if (S.drawPointer != null && S.drawType === 'touch') cancelAction();
}

// Apple Pencil pressure, eased so light writing still registers. Non-Pencil input gets a neutral 0.5.
function pressureOf(e) {
  if (e.pointerType !== 'pen' || !settings.pressure) return 0.5;
  const raw = rawPressure(e);
  return raw > 0 ? Math.min(1, Math.pow(raw, 0.7) * 1.05) : 0.5;
}
// A pressure that is exactly 0.5 (or 0) is what browsers report when the stylus has no pressure sensor.
const realPressure = e => e.pointerType === 'pen' && rawPressure(e) > 0 && rawPressure(e) !== 0.5;
// If a sample carries no pressure of its own, use the latest one from the same movement, or Safari's touch reading.
let penForce = 0, movePressure = 0;
const rawPressure = e => {
  if (e.pressure > 0 && e.pressure !== 0.5) return e.pressure;
  if (movePressure > 0 && movePressure !== 0.5) return movePressure;
  return penForce || e.pressure || 0;
};

// Pencil tilt as 0 (upright) … 1 (lying flat), plus azimuth (which way it leans), in radians.
function tiltOf(e) {
  if (e.pointerType !== 'pen' || !settings.tilt) return [0, 0];
  let alt, az;
  if (typeof e.altitudeAngle === 'number' && !(e.altitudeAngle === Math.PI / 2 && !e.tiltX && !e.tiltY)) {
    alt = e.altitudeAngle; az = e.azimuthAngle || 0;
  } else {
    const tx = Math.tan((e.tiltX || 0) * Math.PI / 180), ty = Math.tan((e.tiltY || 0) * Math.PI / 180);
    const r = Math.hypot(tx, ty);
    alt = r ? Math.atan(1 / r) : Math.PI / 2;
    az = Math.atan2(ty, tx);
  }
  const raw = 1 - alt / (Math.PI / 2);            // 0 upright, 1 flat
  const k = Math.min(1, Math.max(0, (raw - 0.42) / (0.78 - 0.42)));
  return [k * k * (3 - 2 * k), az];               // normal writing angles stay crisp; shading starts when you lean it over
}
function penPoint(x, y, ev) {
  const [t, az] = tiltOf(ev);
  const pt = [x, y, pressureOf(ev)];
  if (t > 0.01) pt.push(t, az);
  return pt;
}

// Show pressure in the line while it's being drawn, not only once the Pencil lifts.
// Fountain and Brush respond to pressure (and Pencil shading gets darker); Ballpoint keeps an even line.
const usesPressure = c => settings.pressure && ['fountain', 'brush', 'pencil'].includes(c.style);
function livePressure(c) { if (usesPressure(c)) { c.pressure = true; c.feel = 2; } }
function beginTool(e) {
  penForce = 0; movePressure = e.pressure; S.ahead = null;
  R.stage.classList.add('writing'); clearTimeout(S.writingT); clearTimeout(S.cleanT);
  const [x, y] = toPage(e);
  S.drawPointer = e.pointerId; S.drawType = e.pointerType;
  const t = settings.tools;
  switch (S.tool) {
    case 'pen': case 'highlighter': case 'shape': {
      const conf = t[S.tool];
      const first = penPoint(x, y, e);
      S.mode = 'draw';
      S.cur = {
        id: uid(), tool: S.tool === 'highlighter' ? 'highlighter' : 'pen', style: S.tool === 'pen' ? conf.style : 'ballpoint',
        color: conf.color, size: conf.size, points: [first], ts: Date.now(), pressure: false,
        _real: realPressure(e), _firstFixed: e.pointerType !== 'pen' || e.pressure > 0.05, _t0: performance.now(), _pen: e.pointerType === 'pen',
      };
      if (S.cur._real) livePressure(S.cur);
      S.holdAnchor = [x, y];
      armHold();
      scheduleLive();
      break;
    }
    case 'eraser':
      S.mode = 'erase'; S.erased = false; eraseAt(x, y); break;
    case 'fill':
      S.mode = 'fill'; S.lasso = [[x, y]]; break;      // a waiting outline stays until a new one is really drawn
    case 'lasso':
      if (S.sel) {
        if (onRotateHandle(x, y)) { beginRotate(x, y); break; }
        const [x0, y0, x1, y1] = S.sel.bbox;
        const hr = 34 / S.view.s;
        if (Math.hypot(x - x1, y - y1) < hr) { beginSelTransform('scale', x, y); break; }
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { beginSelTransform('move', x, y); break; }
        clearSelection();
      }
      S.mode = 'lasso'; S.lasso = [[x, y]]; break;
    case 'text':
      e.preventDefault(); // keep focus in the new text box
      S.drawPointer = null;
      createText(x, y);
      break;
  }
}

function onMove(e) {
  if (!S) return;
  const p = S.pointers.get(e.pointerId);
  if (!p) {
    const late = S.late.get(e.pointerId);
    if (late) {
      if (penActive(200) || Math.hypot(e.clientX - late.x0, e.clientY - late.y0) < 14) return;
      S.late.delete(e.pointerId);
      if (S.mode || touchList().length > 1) return;
      S.pointers.set(e.pointerId, { type: 'touch', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      if (touchList().length === 2) { S.rect = stageRect(); startPinch(); }
      return;
    }
    // A hovering Pencil (newer iPads) or a trackpad/mouse pointer with no button pressed
    if (settings.hoverDot && !S.mode && (e.pointerType === 'pen' || e.pointerType === 'mouse') && !e.buttons) setHover(e);
    return;
  }
  p.x = e.clientX; p.y = e.clientY;
  if (S.mode === 'pinch') { updatePinch(); return; }
  if (S.mode === 'swipe3') { updateSwipe3(); return; }
  if (S.mode === 'pan' && e.pointerId === S.pan.id) {
    if (!S.pan.live) {      // ignore small shifts (more so just after writing, when it's probably your hand)
      if (Math.hypot(e.clientX - S.pan.x0, e.clientY - S.pan.y0) < (penActive(1500) ? 24 : 6)) return;
      S.pan.live = true; S.pan.x0 = e.clientX; S.pan.y0 = e.clientY;
    }
    S.view.tx = S.pan.tx0 + (e.clientX - S.pan.x0);
    S.view.ty = S.pan.ty0 + (e.clientY - S.pan.y0);
    clampView(S.rect || undefined); moveView(); return;
  }
  if (e.pointerType === 'pen') S.lastPen = performance.now();
  if (e.pointerId !== S.drawPointer) return;
  let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
  if (!evs || !evs.length) evs = [e];
  movePressure = e.pressure;
  S.ahead = null;
  if (S.mode === 'draw' && e.pointerType === 'pen' && S.cur.style !== 'pencil' && e.getPredictedEvents)
    S.ahead = e.getPredictedEvents().slice(0, 2).map(ev => [...toPage(ev), pressureOf(e)]);
  for (const ev of evs) {
    const [x, y] = toPage(ev);
    switch (S.mode) {
      case 'draw': {
        const c = S.cur;
        if (c.snapped) break;
        const last = c.points[c.points.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) < 0.6 / S.view.s) break;
        const pt = penPoint(x, y, ev);
        if (realPressure(ev)) { c._real = true; livePressure(c); }
        // iPad often reports ~0 pressure on the very first Pencil contact; borrow the next reading so strokes don't start with a blob or a hairline.
        if (!c._firstFixed) { c.points[0][2] = pt[2]; c._firstFixed = true; }
        c.points.push(pt);
        if (Math.hypot(x - S.holdAnchor[0], y - S.holdAnchor[1]) > 5 / S.view.s) { S.holdAnchor = [x, y]; armHold(); }
        break;
      }
      case 'erase': eraseAt(x, y); break;
      case 'fill': case 'lasso': { const l = S.lasso[S.lasso.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 3) S.lasso.push([x, y]); break; }
      case 'rotate': dragRotate(x, y); break;
      case 'move': S.xf = { dx: x - S.xfStart[0], dy: y - S.xfStart[1], k: 1 }; moveTextDOM(); break;
      case 'scale': {
        const [x0, y0, x1, y1] = S.sel.bbox;
        const k = Math.max(0.15, ((x - x0) / (x1 - x0 || 1) + (y - y0) / (y1 - y0 || 1)) / 2);
        S.xf = { dx: 0, dy: 0, k }; moveTextDOM(); break;
      }
    }
  }
  scheduleLive();
}

function onUp(e) {
  if (!S) return;
  const p = S.pointers.get(e.pointerId);
  S.pointers.delete(e.pointerId); S.late.delete(e.pointerId);
  if (e.pointerType === 'pen') S.lastPen = performance.now();
  if (S.mode === 'swipe3') { onSwipe3Up(e); return; }
  if (S.mode === 'swipe3done') { if (!touchList().length) S.mode = null; return; }
  if (S.mode === 'pinch') {
    if (touchList().length < 2) endPinch();
    return;
  }
  if (S.mode === 'pan' && S.pan && e.pointerId === S.pan.id) { endPan(e); return; }
  if (e.pointerId !== S.drawPointer) return;
  const arrow = S.arrowTap;
  S.arrowTap = 0;
  if (arrow && p && Math.hypot(p.x - p.x0, p.y - p.y0) < 8 && performance.now() - p.t0 < 400) { cancelAction(); turnPage(arrow); return; }
  // iPadOS sometimes interrupts the Pencil partway through. Keep what was written; only drop interrupted finger strokes.
  if (e.type === 'pointercancel' && S.mode === 'draw' && e.pointerType !== 'pen') { cancelAction(); return; }
  clearTimeout(S.holdTimer);
  switch (S.mode) {
    case 'draw': commitStroke(p); break;
    case 'erase':
      if (!S.erased && p && Math.hypot(p.x - p.x0, p.y - p.y0) < 12) eraseFillAt(...toPage(e));
      if (S.erased) changed();
      break;
    case 'lasso': finishLasso(); break;
    case 'fill': finishFillOutline(); break;
    case 'move': case 'scale': finishSelTransform(); break;
    case 'rotate': finishRotate(); break;
  }
  S.mode = null; S.drawPointer = null; S.drawType = null; S.cur = null; S.lasso = null; S.eraserPos = null;
  clearLive();
  clearTimeout(S.writingT); S.writingT = setTimeout(() => R.stage.classList.remove('writing'), 900);
}

function cancelAction() {
  clearTimeout(S.holdTimer);
  if (S.mode === 'move' || S.mode === 'scale' || S.mode === 'rotate') { S.xf = S.rot = null; renderInk(); renderTexts(); showSelection(); }
  S.mode = null; S.drawPointer = null; S.drawType = null; S.cur = null; S.lasso = null;
  clearLive();
}

// Draw-and-hold turns a rough shape into a clean one (like GoodNotes).
function armHold() {
  clearTimeout(S.holdTimer);
  if (!settings.holdToShape && S.tool !== 'shape') return;
  S.holdTimer = setTimeout(() => {
    if (!S || S.mode !== 'draw' || !S.cur || S.cur.snapped || S.cur.points.length < 6) return;
    const [a, b, c, d] = computeBBox(S.cur.points);
    if (Math.hypot(c - a, d - b) < (S.tool === 'shape' ? 30 : 90)) return;
    const sh = recognizeShape(S.cur.points);
    if (sh) { S.cur.points = sh; S.cur.crisp = true; S.cur.snapped = true; scheduleLive(); }
  }, 650);
}

function commitStroke(ptr) {
  const c = S.cur;
  if (!c) return;
  // Replay: a quick tap on ink that was written during the recording jumps the audio there.
  if (S.play && ptr && performance.now() - c._t0 < 300) {
    const [a, b, cc, d] = computeBBox(c.points);
    if (Math.hypot(cc - a, d - b) < 8) {
      const [x, y] = c.points[0];
      const hit = [...S.page.strokes].reverse().find(s => strokeHit(s, x, y, 10) && s.ts >= S.play.rec.created && s.ts <= S.play.rec.created + S.play.rec.duration + 1500);
      if (hit) { seekAudio(hit.ts - S.play.rec.created - 1000); return; }
    }
  }
  c.pressure = !!(c._pen && c._real && usesPressure(c));
  if (c.pressure) c.feel = 2;
  if (S.tool === 'shape' && !c.snapped) {
    const sh = recognizeShape(c.points);
    if (sh) { c.points = sh; c.crisp = true; }
  }
  for (const k of ['_real', '_firstFixed', '_t0', '_pen', 'snapped']) delete c[k];
  c.points = c.points.map(roundPoint);
  c.bbox = computeBBox(c.points);
  const reach = strokeReach(c);
  if (reach > c.size) c.reach = Math.round(reach * 10) / 10;
  pushUndo();
  S.page.strokes.push(c);
  invalidateStroke(c);
  R.inkCtx.setTransform(S.r, 0, 0, S.r, 0, 0);
  drawStroke(R.inkCtx, c);
  changed();
  if (settings.cleanup && S.tool === 'pen' && !c.crisp) queueCleanup(c.id);
}

// ---------- Handwriting cleanup ----------
// After a short pause, the lines you just wrote on glide into a tidier layout. One Undo puts them back.
function queueCleanup(id) {
  if (S.cleanPage !== S.page) { S.cleanIds = new Set(); S.cleanPage = S.page; }
  S.cleanIds.add(id);
  clearTimeout(S.cleanT);
  S.cleanT = setTimeout(() => {
    if (S.mode || S.cleanPage !== S.page) return;
    const ids = S.cleanIds; S.cleanIds = new Set();
    cleanupHandwriting(ids);
  }, 1100);
}
function cleanupHandwriting(ids = null) {
  const plan = planCleanup(S.page.strokes, ids);
  if (!plan.size) return 0;
  pushUndo();
  const from = new Map([...plan.keys()].map(s => [s, s.points]));
  let area = null;                    // only the words that move need redrawing
  for (const [s, to] of plan) area = joinBounds(area, joinBounds(strokeBounds(s), strokeBounds({ ...s, bbox: computeBBox(to) })));
  const set = t => {
    const e = t < 1 ? 1 - Math.pow(1 - t, 3) : 1;
    for (const [s, to] of plan) {
      const a = from.get(s);
      s.points = t >= 1 ? to : to.map((q, i) => [a[i][0] + (q[0] - a[i][0]) * e, a[i][1] + (q[1] - a[i][1]) * e, ...q.slice(2)]);
      s.bbox = computeBBox(s.points); invalidateStroke(s);
    }
    renderInk(null, area);
  };
  const finish = () => {
    for (const s of plan.keys()) {
      s.points = s.points.map(roundPoint); s.bbox = computeBBox(s.points); s.tidy = 1;
      const reach = strokeReach(s); if (reach > s.size) s.reach = Math.round(reach * 10) / 10; else delete s.reach;
      invalidateStroke(s);
    }
    renderInk(); changed();
  };
  const page = S.page;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { set(1); finish(); return plan.size; }
  const t0 = performance.now(), dur = 320;
  const step = now => {
    if (S.page !== page) { set(1); return; }
    const t = Math.min(1, (now - t0) / dur);
    if (S.mode === 'draw' && t < 1) { set(1); finish(); return; }
    set(t);
    if (t < 1) requestAnimationFrame(step); else finish();
  };
  requestAnimationFrame(step);
  return plan.size;
}

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
function roundPoint([x, y, p, t, az]) { return t ? [r1(x), r1(y), r2(p), r2(t), r2(az)] : [r1(x), r1(y), r2(p)]; }

function eraseAt(x, y) {
  const [px, py] = S.eraserPos || [x, y];   // erase along the path since the last move, so fast swipes leave no gaps
  S.eraserPos = [x, y];
  const r = settings.tools.eraser.size / 2;
  const startUndo = () => { if (!S.erased) { pushUndo(); S.erased = true; } };

  if (settings.tools.eraser.mode === 'smooth') {
    // Smooth erase: rub out only the ink under the eraser; the rest of each line stays.
    let changedAny = false, area = null;
    const out = [];
    for (const s of S.page.strokes) {
      const pieces = s.tool === 'fill' ? null : eraseFromStroke(s, px, py, x, y, r);
      if (pieces === null) { out.push(s); continue; }
      if (!changedAny) { startUndo(); changedAny = true; }
      area = joinBounds(area, strokeBounds(s));
      for (const pc of pieces) { pc.id = uid(); const reach = strokeReach(pc); if (reach > pc.size) pc.reach = Math.round(reach * 10) / 10; else delete pc.reach; out.push(pc); }
    }
    if (changedAny) { S.page.strokes = out; renderInkSoon(area); }
    return;
  }

  // Whole-line erase: any stroke the eraser touches disappears.
  const hits = S.page.strokes.filter(s => {
    if (s.tool === 'fill') return false;       // fills are erased by tapping them, so rubbing out writing keeps the color behind it
    const rr = r + (s.reach || s.size) / 2;
    const [a, b, c, d] = s.bbox || computeBBox(s.points);
    if (Math.max(px, x) < a - rr || Math.min(px, x) > c + rr || Math.max(py, y) < b - rr || Math.min(py, y) > d + rr) return false;
    const p = s.points;
    if (p.length === 1) return distToSeg(p[0][0], p[0][1], px, py, x, y) <= rr;
    return strokeHit(s, x, y, r) || p.some(q => distToSeg(q[0], q[1], px, py, x, y) <= rr);
  });
  if (!hits.length) return;
  startUndo();
  const gone = new Set(hits);
  S.page.strokes = S.page.strokes.filter(s => !gone.has(s));
  renderInkSoon(hits.reduce((box, s) => joinBounds(box, strokeBounds(s)), null));
}

// ---------- Pinch zoom / pan ----------
function startPinch() {
  const [a, b] = touchList();
  if (!b) return;
  S.pan = null; clearTimeout(S.layT);
  S.mode = 'pinch';
  S.pinch = {
    d0: Math.hypot(a.x - b.x, a.y - b.y), m0: [(a.x + b.x) / 2, (a.y + b.y) / 2],
    s0: S.view.s, tx0: S.view.tx, ty0: S.view.ty, t0: performance.now(), moved: false,
  };
  S.pinch.dI = S.pinch.d0; S.pinch.mI = S.pinch.m0;      // where the fingers first landed
  S.pinch.hand = penActive(700);      // landed right after writing: could be your hand, so it must never count as an Undo tap
}
function updatePinch() {
  const [a, b] = touchList();
  if (!b) return;
  // Two fingers close together can be merged by the iPad, which makes one leap. Carry on from there instead of jumping.
  const last = S.pinch.last;
  const d = Math.max(30, Math.hypot(a.x - b.x, a.y - b.y)), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
  if (last) {
    const was = Math.max(30, Math.hypot(last[0] - last[2], last[1] - last[3])), leap = Math.max(Math.hypot(a.x - last[0], a.y - last[1]), Math.hypot(b.x - last[2], b.y - last[3]));
    if (leap > 110 || (leap > 25 && Math.max(d / was, was / d) > 1.3)) {
      const { moved, zoomed, t0, dI, mI } = S.pinch;
      startPinch(); Object.assign(S.pinch, { moved, zoomed, t0, dI, mI, live: true });
    }
  }
  S.pinch.last = [a.x, a.y, b.x, b.y];
  const P = S.pinch, r = S.rect;
  if (!P.live) {
    // Wait for a clear movement, then start from there so nothing jumps. Just after writing it takes a bit more,
    // because two resting points of your hand look a lot like two fingers.
    const need = penActive(1500) ? 22 : 5;
    if (Math.max(Math.abs(d - P.d0), Math.hypot(m[0] - P.m0[0], m[1] - P.m0[1])) < need) return;
    P.live = true; P.d0 = d; P.m0 = m;
  }
  if (Math.abs(d - P.dI) > 14) P.zoomed = P.moved = true;   // a small quick pinch is a zoom, not an undo tap
  if (Math.hypot(m[0] - P.mI[0], m[1] - P.mI[1]) > 22) P.moved = true;
  const s = Math.max(S.fit * 0.25, Math.min(S.fit * 8, P.s0 * d / P.d0));
  const px = (P.m0[0] - r.left - P.tx0) / P.s0, py = (P.m0[1] - r.top - P.ty0) / P.s0;
  S.view = { s, tx: m[0] - r.left - px * s, ty: m[1] - r.top - py * s };
  clampView(r);     // as you go, so nothing shifts when you let go
  moveView();
}
function endPinch() {
  const P = S.pinch;
  S.mode = null;
  // Two-finger tap = undo, unless it lands within 0.7 s of the Pencil lifting.
  S.pinchEnd = performance.now();
  if (P && !P.moved && !P.hand && performance.now() - P.t0 < 420 && S.drawType !== 'pen') {
    S.view = { s: P.s0, tx: P.tx0, ty: P.ty0 };   // a tap leaves the page exactly where it was
    undo(); toast('Undo');
  }
  // Keep whatever zoom the user pinched to — no snapping back to a preset.
  clampView();
  applyView();
  layoutSoon();
  rememberView();
}
// ---- Three-finger swipe: left = next page, right = previous page. Three-finger tap = redo. ----
// Each finger is tracked from where it landed, so fingers lifting at different times (or the iPad
// dropping one touch) don't cut the swipe short.
function startSwipe3() {
  // A third finger turns a pinch (or an accidental finger stroke) into a page swipe.
  if (S.mode === 'pinch' && S.pinch) { S.view = { s: S.pinch.s0, tx: S.pinch.tx0, ty: S.pinch.ty0 }; applyView(); }
  if (S.drawPointer != null && S.drawType === 'touch') cancelAction();
  const starts = new Map();
  for (const [id, p] of S.pointers) if (p.type === 'touch') starts.set(id, [p.x, p.y]);
  S.mode = 'swipe3';
  S.sw = { starts, last: new Map(starts), t0: performance.now(), tx0: S.view.tx, ty0: S.view.ty, dx: 0, dy: 0, peak: 0 };
}
function swipeDelta() {
  let sx = 0, sy = 0, n = 0;
  for (const [id, [x0, y0]] of S.sw.starts) {
    const p = S.pointers.get(id);
    const [x, y] = p ? [p.x, p.y] : S.sw.last.get(id); // a lifted finger keeps its last position
    if (p) S.sw.last.set(id, [p.x, p.y]);
    sx += x - x0; sy += y - y0; n++;
  }
  return n ? [sx / n, sy / n] : [0, 0];
}
function updateSwipe3() {
  // Fingers spreading or closing rather than travelling together: it was a zoom all along.
  const live = [...S.sw.starts].filter(([id]) => S.pointers.has(id)).map(([id, at]) => ({ id, at, p: S.pointers.get(id) }));
  const [mx] = swipeDelta();
  let best = null;
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const A = live[i], B = live[j];
    const change = Math.abs(Math.hypot(A.p.x - B.p.x, A.p.y - B.p.y) - Math.hypot(A.at[0] - B.at[0], A.at[1] - B.at[1]));
    if (!best || change > best.change) best = { change, ids: [A.id, B.id] };
  }
  if (best && best.change > 45 && best.change > Math.abs(mx) * 1.5) {
    for (const [id, p] of S.pointers) if (p.type === 'touch' && !best.ids.includes(id)) S.pointers.delete(id);
    S.view.tx = S.sw.tx0; S.view.ty = S.sw.ty0;
    startPinch(); S.pinch.moved = S.pinch.zoomed = true;
    return;
  }
  const [dx, dy] = swipeDelta();
  S.sw.dx = dx; S.sw.dy = dy;
  if (Math.abs(dx) > Math.abs(S.sw.peak)) S.sw.peak = dx;
  S.view.tx = S.sw.tx0 + dx * 0.6;   // page follows your fingers
  applyView();
}
function onSwipe3Up(e) {
  updateSwipe3();
  if (S.mode !== 'swipe3') { if (touchList().length < 2) endPinch(); return; }
  const cancelled = e.type === 'pointercancel';
  const stillDown = [...S.sw.starts.keys()].some(id => S.pointers.has(id));
  if (stillDown && !cancelled) return;   // wait for the last finger
  finishSwipe3(cancelled);
}
function finishSwipe3(cancelled) {
  const { dx, dy, tx0, ty0, t0, peak } = S.sw;
  S.mode = touchList().length ? 'swipe3done' : null;
  S.view.tx = tx0; S.view.ty = ty0;
  const moved = Math.hypot(dx, dy);
  // Tap with three fingers (barely moved) = redo
  if (!cancelled && moved < 24 && performance.now() - t0 < 450) {
    applyView();
    if (S.h.redo.length) { redo(); toast('Redo'); }
    return;
  }
  // If the iPad took over the gesture partway (it cancels the touches), go by the direction so far.
  const travel = Math.abs(dx) >= Math.abs(peak) * 0.5 ? dx : peak;
  const need = cancelled ? 30 : 60;
  const go = Math.abs(travel) > need && Math.abs(travel) > Math.abs(dy) * 1.2 ? (travel < 0 ? 1 : -1) : 0;
  if (go && turnPage(go)) return;
  if (go) toast(go > 0 ? 'Last page' : 'First page');
  R.sheet.classList.add('animate'); applyView();
  setTimeout(() => R.sheet.classList.remove('animate'), 220);
}

// Turn one page forward (1) or back (-1) with a short slide. Returns false at the first/last page.
function turnPage(dir) {
  const target = S.idx + dir;
  if (target < 0 || target >= S.nb.pageIds.length) return false;
  gotoPage(target);
  R.sheet.classList.remove('slide-in-left', 'slide-in-right'); void R.sheet.offsetWidth;
  R.sheet.classList.add('slide-in-' + (dir > 0 ? 'left' : 'right'));
  setTimeout(() => R.sheet.classList.remove('slide-in-left', 'slide-in-right'), 260);
  return true;
}

// ---- Edge arrows: tap to turn pages. Only a quick tap counts, so a pen stroke that
// happens to start on an arrow never flips the page.
function bindEdgeArrows() {
  for (const [id, dir] of [['edgePrev', -1], ['edgeNext', 1]]) {
    const b = $('#' + id);
    b.innerHTML = icons[dir < 0 ? 'prev' : 'next'];
    let down = null;
    b.addEventListener('pointerdown', e => { if (e.pointerType === 'pen') return; if (e.pointerType !== 'touch') e.stopPropagation(); e.preventDefault(); down = { x: e.clientX, y: e.clientY, t: performance.now() }; b.classList.add('pressed'); });
    b.addEventListener('pointerup', e => {
      if (e.pointerType === 'pen') { b.classList.remove('pressed'); return; }     // the page handles the Pencil
      if (e.pointerType !== 'touch') e.stopPropagation(); b.classList.remove('pressed');
      const pinching = S && (S.mode || performance.now() - (S.pinchEnd || -1e9) < 500);
      if (down && !pinching && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 16 && performance.now() - down.t < 700) turnPage(dir);
      down = null;
    });
    b.addEventListener('pointercancel', () => { down = null; b.classList.remove('pressed'); });
    b.addEventListener('pointerleave', () => b.classList.remove('pressed'));
  }
}
function updateEdgeArrows() {
  const on = settings.edgeArrows !== false;
  $('#edgePrev').hidden = !on || S.idx === 0;
  $('#edgeNext').hidden = !on || S.idx >= S.nb.pageIds.length - 1;
}

function startPan(e) {
  S.mode = 'pan';
  S.pan = { id: e.pointerId, x0: e.clientX, y0: e.clientY, tx0: S.view.tx, ty0: S.view.ty, t0: performance.now() };
}
function endPan(e) {
  const dx = e.clientX - S.pan.x0, dy = e.clientY - S.pan.y0;
  S.mode = null;
  rememberView();
  if (S.fillPts && !S.pan.live && Math.hypot(dx, dy) < 8 && performance.now() - S.pan.t0 < 500) { S.rect = stageRect(); fillTap(...toPage(e)); return; }
  // Swipe left/right at normal zoom flips pages
  if (!penActive(900) && S.view.s <= S.fit * 1.05 && Math.abs(dx) > 110 && Math.abs(dx) > Math.abs(dy) * 2 && performance.now() - S.pan.t0 < 600) {
    gotoPage(S.idx + (dx < 0 ? 1 : -1));
  }
}

// ---------- Fill: draw an outline, then tap Fill ----------
// A fill is stored like a stroke (tool: 'fill') whose points are its outline, so undo, lasso, copy, rotate,
// backup and export all work on it. Fills are always drawn behind the ink.
function finishFillOutline() {
  const pts = S.lasso, [a, b, c, d] = computeBBox(pts);
  if (pts.length < 4 || Math.max(c - a, d - b) < 12 / S.view.s) { fillTap(...pts[0]); return; }   // just a tap
  S.fillPts = pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  R.fillMenu.hidden = false;
  positionFillMenu();
  scheduleLive();
}
// Tapping inside a waiting outline fills it too; tapping elsewhere leaves it waiting.
function fillTap(x, y) {
  if (S.fillPts && pointInPolygon(x, y, S.fillPts)) applyFill();
  else scheduleLive();
}
function applyFill() {
  if (!S || !S.fillPts) return;
  const points = S.fillPts;
  clearFill();
  pushUndo();
  S.page.strokes.push({ id: uid(), tool: 'fill', style: 'fill', color: settings.tools.fill.color, size: 1, points, bbox: computeBBox(points), ts: Date.now() });
  renderInk(); changed();
}
function clearFill() {
  if (!S || !S.fillPts) return;
  S.fillPts = null; R.fillMenu.hidden = true;
  scheduleLive();
}
function positionFillMenu() {
  if (!S || !S.fillPts) return;
  const [x0, y0, x1, y1] = computeBBox(S.fillPts), v = S.view, r = S.rect || stageRect(), w = R.fillMenu.offsetWidth;
  let top = v.ty + y0 * v.s - 62;
  if (top < 8) top = v.ty + y1 * v.s + 12;
  const left = Math.max(8, Math.min(r.width - w - 8, v.tx + (x0 + x1) / 2 * v.s - w / 2));
  R.fillMenu.style.transform = `translate(${left}px, ${Math.max(8, Math.min(top, r.height - 62))}px)`;
}
function eraseFillAt(x, y) {
  const hit = [...S.page.strokes].reverse().find(s => s.tool === 'fill' && pointInPolygon(x, y, s.points));
  if (!hit) return;
  pushUndo(); S.erased = true;
  S.page.strokes = S.page.strokes.filter(s => s !== hit);
  renderInk();
}

// ---------- Lasso selection ----------
const selIds = () => (S.sel ? new Set([...S.sel.strokes, ...S.sel.images]) : null);

function finishLasso() {
  const poly = S.lasso;
  if (!poly || poly.length < 4) return;
  const page = S.page;
  const sel = { strokes: new Set(), texts: new Set(), images: new Set() }, box = computeBBox(poly);
  for (const s of page.strokes) if (strokeInLasso(s, poly, box)) sel.strokes.add(s.id);
  for (const t of page.texts) { const [a, b, c, d] = textBounds(t, textHeight(t)); if (pointInPolygon((a + c) / 2, (b + d) / 2, poly)) sel.texts.add(t.id); }
  for (const im of page.images) if (pointInPolygon(im.x + im.w / 2, im.y + im.h / 2, poly)) sel.images.add(im.id);
  if (!sel.strokes.size && !sel.texts.size && !sel.images.size) return;
  S.sel = sel;
  showSelection();
}

function selectItems({ strokes = [], texts = [], images = [] }) {
  setTool('lasso');
  S.sel = { strokes: new Set(strokes), texts: new Set(texts), images: new Set(images) };
  showSelection();
}

function textHeight(t) {
  const node = R.textLayer.querySelector(`[data-id="${t.id}"]`);
  return node ? node.offsetHeight : t.size * 1.6;
}

function selBBox() {
  const page = S.page, sel = S.sel;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const add = (x0, y0, x1, y1) => { a = Math.min(a, x0); b = Math.min(b, y0); c = Math.max(c, x1); d = Math.max(d, y1); };
  for (const s of page.strokes) if (sel.strokes.has(s.id)) { const bb = s.bbox || computeBBox(s.points), h = (s.reach || s.size) / 2; add(bb[0] - h, bb[1] - h, bb[2] + h, bb[3] + h); }
  for (const t of page.texts) if (sel.texts.has(t.id)) add(...textBounds(t, textHeight(t)));
  for (const im of page.images) if (sel.images.has(im.id)) add(...imageBounds(im));
  return [a - 8, b - 8, c + 8, d + 8];
}

function showSelection() {
  if (!S.sel) return;
  S.rot = null;
  S.sel.bbox = selBBox();
  const [x0, y0, x1, y1] = S.sel.bbox;
  R.selLayer.innerHTML = '';
  R.selLayer.append(el('div', { class: 'selbox', style: `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px` }, [el('div', { class: 'rot-handle', html: icons.turn }), el('div', { class: 'sel-handle' })]));
  buildSelMenu();
  R.selMenu.hidden = false;
  positionSelMenu();
}

function clearSelection() {
  if (!S) return;
  clearFill();
  S.sel = null; S.rot = null;
  R.selLayer.innerHTML = '';
  R.selMenu.hidden = true;
}

function positionSelMenu() {
  if (!S || !S.sel || R.selMenu.hidden) return;
  const [x0, y0, , y1] = S.sel.bbox, v = S.view, r = S.rect || stageRect();
  let top = v.ty + y0 * v.s - 56;
  if (top < 8) top = v.ty + y1 * v.s + ROT_GAP + 36;      // below the rotate handle
  const left = Math.max(8, Math.min(r.width - R.selMenu.offsetWidth - 8, v.tx + x0 * v.s));
  R.selMenu.style.transform = `translate(${left}px, ${Math.min(top, r.height - 60)}px)`;
}

function buildSelMenu() {
  R.selMenu.innerHTML = '';
  const btn = (label, fn, cls = '') => R.selMenu.append(el('button', { class: 'chip ' + cls, onclick: fn }, label));
  btn('Delete', deleteSelection, 'danger');
  btn('Duplicate', () => duplicateSelection(30));
  btn('Copy', copySelection);
  for (const [icon, label, across] of [['flipH', 'Flip left to right', true], ['flipV', 'Flip top to bottom', false]])
    R.selMenu.append(el('button', { class: 'chip sel-icon', 'aria-label': label, title: label, html: icons[icon], onclick: () => mirrorSelection(across) }));
  for (const c of PEN_COLORS.slice(0, 5)) R.selMenu.append(el('button', { class: 'swatch small', style: `--c:${c}`, onclick: () => recolorSelection(c), 'aria-label': 'Color' }));
}

function beginSelTransform(mode, x, y) {
  S.mode = mode; S.xfStart = [x, y]; S.xf = { dx: 0, dy: 0, k: 1 };
  R.selMenu.hidden = true;
  renderInk(selIds());
}

function applySelTransform(ctx) {
  const { dx, dy, k } = S.xf || { dx: 0, dy: 0, k: 1 };
  const [x0, y0] = S.sel.bbox;
  ctx.translate(dx, dy);
  if (k !== 1) { ctx.translate(x0, y0); ctx.scale(k, k); ctx.translate(-x0, -y0); }
  if (R.selLayer.firstChild) {
    R.selLayer.firstChild.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`;
    R.selLayer.firstChild.style.transformOrigin = '0 0';
  }
}

function moveTextDOM() {
  const { dx, dy, k } = S.xf, [x0, y0] = S.sel.bbox;
  for (const t of S.page.texts) {
    if (!S.sel.texts.has(t.id)) continue;
    const node = R.textLayer.querySelector(`[data-id="${t.id}"]`);
    if (!node) continue;
    const nx = x0 + (t.x - x0) * k + dx, ny = y0 + (t.y - y0) * k + dy;
    node.style.transform = `translate(${nx - t.x}px, ${ny - t.y}px) scale(${k})` + (t.rot ? ` rotate(${t.rot}deg)` : '');
  }
}

function finishSelTransform() {
  const { dx, dy, k } = S.xf || { dx: 0, dy: 0, k: 1 };
  S.xf = null;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(k - 1) < 0.005) { renderInk(); showSelection(); return; }
  pushUndo();
  const [x0, y0] = S.sel.bbox, page = S.page;
  const X = x => x0 + (x - x0) * k + dx, Y = y => y0 + (y - y0) * k + dy;
  for (const s of page.strokes) if (S.sel.strokes.has(s.id)) {
    s.points = s.points.map(([x, y, ...rest]) => [r1(X(x)), r1(Y(y)), ...rest]);
    s.size *= k; if (s.reach) s.reach *= k; s.bbox = computeBBox(s.points); invalidateStroke(s);
  }
  for (const t of page.texts) if (S.sel.texts.has(t.id)) { t.x = X(t.x); t.y = Y(t.y); t.w *= k; t.size *= k; }
  for (const im of page.images) if (S.sel.images.has(im.id)) { im.x = X(im.x); im.y = Y(im.y); im.w *= k; im.h *= k; }
  renderInk(); renderTexts(); showSelection(); changed();
}

function deleteSelection() {
  if (!S.sel) return;
  pushUndo();
  const p = S.page, sel = S.sel;
  p.strokes = p.strokes.filter(s => !sel.strokes.has(s.id));
  p.texts = p.texts.filter(t => !sel.texts.has(t.id));
  p.images = p.images.filter(i => !sel.images.has(i.id));
  clearSelection(); renderInk(); renderTexts(); changed();
}

function cloneItems(items, off) {
  const shift = ([x, y, ...rest]) => [x + off, y + off, ...rest];
  return {
    strokes: items.strokes.map(s => { const n = { ...structuredClone(s), id: uid() }; n.points = n.points.map(shift); n.bbox = computeBBox(n.points); return n; }),
    texts: items.texts.map(t => ({ ...structuredClone(t), id: uid(), x: t.x + off, y: t.y + off })),
    images: items.images.map(i => ({ ...structuredClone(i), id: uid(), x: i.x + off, y: i.y + off })),
  };
}
function selectedItems() {
  const p = S.page, sel = S.sel;
  return { strokes: p.strokes.filter(s => sel.strokes.has(s.id)), texts: p.texts.filter(t => sel.texts.has(t.id)), images: p.images.filter(i => sel.images.has(i.id)) };
}
function insertItems(items) {
  pushUndo();
  S.page.strokes.push(...items.strokes); S.page.texts.push(...items.texts); S.page.images.push(...items.images);
  renderInk(); renderTexts(); changed();
  selectItems({ strokes: items.strokes.map(s => s.id), texts: items.texts.map(t => t.id), images: items.images.map(i => i.id) });
}
function duplicateSelection(off) { if (S.sel) insertItems(cloneItems(selectedItems(), off)); }
function copySelection() { if (!S.sel) return; clipboard = cloneItems(selectedItems(), 0); toast('Copied'); }
function paste() { if (clipboard) insertItems(cloneItems(clipboard, 20)); }
// ---------- Rotate the selection ----------
// Drag the round handle that hangs below the selection box. The angle shows next to it as you turn.
const ROT_GAP = 46;                            // handle's distance below the box, in screen pixels
function onRotateHandle(x, y) {
  const [x0, , x1, y1] = S.sel.bbox, v = S.view.s;
  return Math.hypot(x - (x0 + x1) / 2, y - (y1 + ROT_GAP / v)) < 28 / v;
}
// Fingers can always grab the resize and rotate handles, even when only the Pencil draws.
function onSelHandle(x, y) {
  if (S.tool !== 'lasso' || !S.sel) return false;
  const [, , x1, y1] = S.sel.bbox;
  return onRotateHandle(x, y) || Math.hypot(x - x1, y - y1) < 34 / S.view.s;
}
function beginRotate(x, y) {
  const [a, b, c, d] = S.sel.bbox, items = selectedItems(), cx = (a + c) / 2, cy = (b + d) / 2;
  S.mode = 'rotate';
  S.rot = {
    cx, cy, half: (d - b) / 2, deg: 0, from: Math.atan2(y - cy, x - cx), live: false,
    badge: el('div', { class: 'rot-badge' }),
    strokes: items.strokes.map(s => [s, s.points]),
    images: items.images.map(i => [i, { x: i.x, y: i.y, ang: i.ang || 0 }]),
    texts: items.texts.map(t => [t, { x: t.x, y: t.y, rot: t.rot || 0 }]),
  };
  R.selLayer.append(S.rot.badge);
  R.selMenu.hidden = true;
  previewRotate(0);
}
function dragRotate(x, y) {
  const Q = S.rot;
  let deg = (Math.atan2(y - Q.cy, x - Q.cx) - Q.from) * 180 / Math.PI;
  deg = ((deg % 360) + 540) % 360 - 180;
  const near = Math.round(deg / 45) * 45;
  if (Math.abs(deg - near) < (near % 90 ? 1.5 : 2.5)) deg = near;      // easy to land on straight or halfway
  previewRotate(Math.round(deg * 10) / 10);
}
function turnAbout(x, y, deg) {
  const { cx, cy } = S.rot, r = deg * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
  return [cx + (x - cx) * c - (y - cy) * n, cy + (x - cx) * n + (y - cy) * c];
}
function previewRotate(deg) {
  const Q = S.rot;
  if (!Q.live) { Q.live = true; renderInk(selIds()); }   // the selection turns on the live layer
  Q.deg = deg;
  for (const [t, o] of Q.texts) {
    const node = R.textLayer.querySelector(`[data-id="${t.id}"]`), [x, y] = turnAbout(o.x, o.y, deg);
    if (node) { node.style.left = x + 'px'; node.style.top = y + 'px'; node.style.transform = `rotate(${o.rot + deg}deg)`; }
  }
  const box = R.selLayer.firstChild;
  if (box) { box.style.transformOrigin = '50% 50%'; box.style.transform = `rotate(${deg}deg)`; box.style.animation = 'none'; }
  const [bx, by] = turnAbout(Q.cx, Q.cy + Q.half + (ROT_GAP + 40) / S.view.s, deg);
  Q.badge.style.left = bx + 'px'; Q.badge.style.top = by + 'px'; Q.badge.textContent = Math.round(deg) + '°';
  scheduleLive();
}
function finishRotate() {
  const Q = S.rot;
  S.rot = null;
  if (Q.deg === 0) { renderInk(); renderTexts(); showSelection(); return; }
  pushUndo();
  S.rot = Q;                                   // turnAbout works from the pivot
  const r1 = v => Math.round(v * 10) / 10, turn = Q.deg * Math.PI / 180;
  for (const [s, pts] of Q.strokes) {
    s.points = pts.map(([x, y, ...rest]) => {
      if (rest.length >= 3) rest[2] = Math.round((rest[2] + turn) * 100) / 100;    // the Pencil's lean turns too
      const [nx, ny] = turnAbout(x, y, Q.deg);
      return [r1(nx), r1(ny), ...rest];
    });
    s.bbox = computeBBox(s.points);
    invalidateStroke(s);
  }
  for (const [im, o] of Q.images) {
    const [x, y] = turnAbout(o.x + im.w / 2, o.y + im.h / 2, Q.deg);
    im.x = x - im.w / 2; im.y = y - im.h / 2; im.ang = (o.ang + Q.deg) % 360;
  }
  for (const [t, o] of Q.texts) { [t.x, t.y] = turnAbout(o.x, o.y, Q.deg); t.rot = (o.rot + Q.deg) % 360; }
  S.rot = null;
  renderInk(); renderTexts(); showSelection(); changed();
}

// Flip what's selected in place: left-right (across = true) or top-bottom. Text boxes move to their mirrored
// spot but stay readable.
function mirrorSelection(across) {
  if (!S.sel) return;
  pushUndo();
  const [a, b, c, d] = selBBox(), sum = across ? a + c : b + d, { strokes, texts, images } = selectedItems();
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  for (const s of strokes) {
    s.points = s.points.map(([x, y, ...rest]) => {
      if (rest.length >= 3) rest[2] = r2(across ? Math.PI - rest[2] : -rest[2]);   // the Pencil's lean flips too
      return across ? [r1(sum - x), y, ...rest] : [x, r1(sum - y), ...rest];
    });
    s.bbox = computeBBox(s.points);
    invalidateStroke(s);
  }
  for (const im of images) {
    if (across) { im.x = sum - im.x - im.w; im.mx = !im.mx; } else { im.y = sum - im.y - im.h; im.my = !im.my; }
    if (im.ang) im.ang = -im.ang;
  }
  for (const t of texts) {
    const q = textBounds(t, textHeight(t));
    if (across) t.x += sum - q[0] - q[2]; else t.y += sum - q[1] - q[3];
  }
  renderInk(); renderTexts(); changed();
  showSelection();
}
function recolorSelection(color) {
  pushUndo();
  for (const s of S.page.strokes) if (S.sel.strokes.has(s.id) && s.tool !== 'highlighter') { s.color = color; invalidateStroke(s); }
  for (const t of S.page.texts) if (S.sel.texts.has(t.id)) t.color = color;
  renderInk(); renderTexts(); changed();
}

// ---------- Text boxes ----------
function renderTexts() {
  R.textLayer.innerHTML = '';
  const editable = S.tool === 'text';
  R.textLayer.classList.toggle('active', editable);
  for (const t of S.page.texts) {
    const node = el('div', {
      class: 'textbox', 'data-id': t.id, contenteditable: editable ? 'true' : 'false', spellcheck: 'true',
      style: `left:${t.x}px;top:${t.y}px;width:${t.w}px;font-size:${t.size}px;color:${t.color}` + (t.rot ? `;transform:rotate(${t.rot}deg)` : ''),
    });
    node.innerText = t.text;
    node.addEventListener('focus', () => { if (S.skipFocusUndo) S.skipFocusUndo = false; else pushUndo(); });
    node.addEventListener('input', () => { t.text = node.innerText.replace(/\n$/, ''); changed(); });
    node.addEventListener('blur', () => {
      if (!t.text.trim()) { S.page.texts = S.page.texts.filter(x => x !== t); node.remove(); changed(); }
    });
    if (editable) {
      const grip = el('div', { class: 'tb-grip', title: 'Move' });
      const width = el('div', { class: 'tb-width', title: 'Resize' });
      dragHandle(grip, (dx, dy) => { t.x += dx; t.y += dy; node.style.left = t.x + 'px'; node.style.top = t.y + 'px'; });
      dragHandle(width, dx => { t.w = Math.max(80, t.w + dx); node.style.width = t.w + 'px'; });
      node.append(grip, width);
    }
    R.textLayer.append(node);
  }
}

function dragHandle(handle, onDelta) {
  handle.contentEditable = 'false';
  handle.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    pushUndo();
    let lx = e.clientX, ly = e.clientY;
    handle.setPointerCapture(e.pointerId);
    const move = ev => { onDelta((ev.clientX - lx) / S.view.s, (ev.clientY - ly) / S.view.s); lx = ev.clientX; ly = ev.clientY; };
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); changed(); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
}

function createText(x, y) {
  const conf = settings.tools.text;
  pushUndo();
  S.skipFocusUndo = true;
  const t = { id: uid(), x: x - 8, y: y - conf.size * 0.8, w: Math.min(560, S.page.width - x - 20), text: '', size: conf.size, color: conf.color };
  t.w = Math.max(160, t.w);
  S.page.texts.push(t);
  renderTexts();
  const node = R.textLayer.querySelector(`[data-id="${t.id}"]`);
  node && node.focus(); // must happen inside the tap so the iPad keyboard opens
}

// ---------- Images ----------
async function insertImage() {
  const file = await pickFile('image/*');
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const src = file.type === 'image/png' && file.size < 1.5e6 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
  const w = Math.min(640, S.page.width * 0.6), h = w * c.height / c.width;
  c.width = c.height = 0;
  const r = stageRect();
  const cx = (r.width / 2 - S.view.tx) / S.view.s, cy = (r.height / 2 - S.view.ty) / S.view.s;
  const im = { id: uid(), x: cx - w / 2, y: Math.max(20, cy - h / 2), w, h, src };
  pushUndo();
  S.page.images.push(im);
  renderInk(); changed();
  selectItems({ images: [im.id] });
}

// ---------- Audio recording & replay ----------
async function toggleRecording() {
  if (S.recorder.active) return stopRecording();
  try {
    await S.recorder.begin();
    R.mic.classList.add('recording');
    R.mic.innerHTML = icons.stop + '<span>Stop</span>';
    toast('Recording — your notes will sync with the audio');
  } catch (e) {
    toast('Microphone not available: ' + e.message, 3500);
  }
}
async function stopRecording() {
  const rec = await S.recorder.finish(S.nb.id);
  R.mic.classList.remove('recording');
  R.mic.innerHTML = icons.mic + '<span>Record</span>';
  if (rec) toast(`Recording saved (${fmtTime(rec.duration)})`);
}

async function showRecordings() {
  const recs = (await db.byNotebook('audio', S.nb.id)).sort((a, b) => b.created - a.created);
  if (!recs.length) { toast('No recordings yet — tap the mic to record'); return; }
  actions('Recordings', recs.map(r => ({ label: `${r.name} · ${fmtTime(r.duration)}`, icon: 'play', fn: () => openAudio(r) })), R.mic);
}

function openAudio(rec) {
  closeAudio();
  const audio = new Audio(URL.createObjectURL(rec.blob));
  S.play = { rec, audio, t: 0, replay: true };
  const bar = R.audioBar;
  bar.innerHTML = '';
  const playBtn = el('button', { class: 'icon-btn', html: icons.play });
  const range = el('input', { type: 'range', min: 0, max: rec.duration, value: 0, step: 100 });
  const time = el('span', { class: 'time' }, `0:00 / ${fmtTime(rec.duration)}`);
  const replay = el('label', { class: 'toggle' }, [el('input', { type: 'checkbox', checked: true }), ' Replay ink']);
  const del = el('button', { class: 'icon-btn', html: icons.trash, title: 'Delete recording' });
  const close = el('button', { class: 'chip' }, 'Done');
  bar.append(playBtn, range, time, replay, del, close);
  bar.hidden = false;
  const sync = () => {
    if (!S || !S.play) return;
    S.play.t = audio.currentTime * 1000;
    range.value = S.play.t;
    time.textContent = `${fmtTime(S.play.t)} / ${fmtTime(rec.duration)}`;
    renderInkSoon();
  };
  let loop = null;
  const tick = () => { sync(); if (!audio.paused) loop = requestAnimationFrame(() => setTimeout(tick, 100)); };
  audio.onplay = () => { playBtn.innerHTML = icons.pause; tick(); };
  audio.onpause = audio.onended = () => { playBtn.innerHTML = icons.play; sync(); };
  playBtn.onclick = () => (audio.paused ? audio.play() : audio.pause());
  range.oninput = () => { audio.currentTime = range.value / 1000; sync(); };
  replay.firstChild.onchange = e => { S.play.replay = e.target.checked; renderInk(); };
  del.onclick = async () => { if (await confirm('Delete this recording?')) { await db.del('audio', rec.id); closeAudio(); } };
  close.onclick = closeAudio;
  S.play.stopLoop = () => cancelAnimationFrame(loop);
  renderInk();
}

function seekAudio(ms) {
  const a = S.play.audio;
  a.currentTime = Math.max(0, ms / 1000);
  a.play();
}

function closeAudio() {
  if (!S || !S.play) return;
  S.play.audio.pause();
  S.play.stopLoop && S.play.stopLoop();
  URL.revokeObjectURL(S.play.audio.src);
  S.play = null;
  R.audioBar.hidden = true;
  renderInk();
}

// ---------- Toolbar & options ----------
function setTool(tool) {
  if (S && S.tool === 'lasso' && tool !== 'lasso') clearSelection();
  if (tool !== 'fill') clearFill();
  if (S) S.tool = tool;
  settings.tool = tool; saveSettings();
  $$('#tools [data-tool]').forEach(b => {
    const on = b.dataset.tool === tool;
    b.classList.toggle('on', on);
    if (on) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  });
  if (R.stage) R.stage.className = 'stage tool-' + tool;
  movePill(true);
  if (S && S.hover) scheduleLive();
  buildOptions();
  if (S && S.page) renderTexts();
}

function buildOptions() {
  const tool = S ? S.tool : settings.tool;
  const o = R.opts;
  o.innerHTML = '';
  const conf = settings.tools[tool];
  if (tool === 'lasso') { o.append(el('span', { class: 'hint' }, 'Circle items to select them, then drag to move. The corner handle resizes and the one below rotates.')); return; }
  if (conf.color !== undefined) {
    const colors = tool === 'highlighter' ? HL_COLORS : PEN_COLORS;
    for (const c of colors) o.append(el('button', { class: 'swatch' + (conf.color === c ? ' on' : ''), style: `--c:${c}`, 'aria-label': c, onclick: () => setOpt('color', c) }));
    const isCustom = !colors.includes(conf.color);
    const custom = el('button', { class: 'swatch custom' + (isCustom ? ' on' : ''), title: 'More colors', 'aria-label': 'More colors', style: isCustom ? `--c:${conf.color}` : '' });
    custom.onclick = () => colorPicker(custom, conf.color, c => setOpt('color', c));
    o.append(custom, el('span', { class: 'sep' }));
  }
  if (tool === 'fill') {
    o.append(el('span', { class: 'hint' }, 'Draw around an area, then tap Fill.'));
    if (S && S.fillPts) scheduleLive();   // preview the new color
    return;
  }
  SIZES[tool].forEach((sz, i) => {
    o.append(el('button', {
      class: 'size' + (conf.size === sz ? ' on' : ''), onclick: () => setOpt('size', sz), 'aria-label': 'Size ' + (i + 1), 'data-size': sz,
      html: tool === 'text' ? `<span style="font-size:${12 + i * 4}px">A</span>` : `<i style="width:${6 + i * 6}px;height:${6 + i * 6}px"></i>`,
    }));
  });
  o.append(sizeSlider(tool, conf));
  if (tool === 'pen') {
    // Pen style lives in one compact button so the row fits on an iPad in portrait.
    o.append(el('span', { class: 'sep' }));
    const STYLES = [['ballpoint', 'Ballpoint'], ['fountain', 'Fountain'], ['brush', 'Brush'], ['pencil', 'Pencil']];
    const cur = STYLES.find(x => x[0] === conf.style) || STYLES[0];
    const btn = el('button', { class: 'chip style-pick', html: `${icons.pen}<span>${cur[1]}</span><svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>` });
    btn.onclick = () => actions('Pen style', STYLES.map(([id, label]) => ({
      label: label + (id === conf.style ? '  ✓' : ''), icon: id === 'pencil' ? 'pen' : id === 'brush' ? 'highlighter' : 'pen', fn: () => setOpt('style', id),
    })), btn);
    o.append(btn);
  }
  if (tool === 'eraser') {
    o.append(el('span', { class: 'sep' }));
    const seg = el('div', { class: 'seg eraser-mode' });
    for (const [id, label] of [['stroke', 'Whole line'], ['smooth', 'Smooth']]) {
      seg.append(el('button', { class: (conf.mode || 'stroke') === id ? 'on' : '', onclick: () => setOpt('mode', id) }, label));
    }
    o.append(seg);
  }
  if (tool === 'shape') o.append(el('span', { class: 'hint' }, 'Draw a rough line, circle, rectangle or triangle.'));
  if (tool === 'text') o.append(el('span', { class: 'hint' }, 'Tap the page to add text.'));
}

// The highlight behind the chosen tool glides to the new one.
function movePill(animate) {
  const pill = R.tools && R.tools.querySelector('.tool-pill');
  const btn = R.tools && R.tools.querySelector('.tool.on');
  if (!pill || !btn) return;
  pill.classList.toggle('no-anim', !animate || !pill.dataset.placed);
  pill.style.width = btn.offsetWidth + 'px';
  pill.style.transform = `translateX(${btn.offsetLeft}px)`;
  pill.dataset.placed = '1';
}

function updateToolInk() {
  const pen = R.tools.querySelector('[data-tool=pen]'), hl = R.tools.querySelector('[data-tool=highlighter]'), sh = R.tools.querySelector('[data-tool=shape]');
  pen && pen.style.setProperty('--ink', settings.tools.pen.color);
  hl && hl.style.setProperty('--ink', settings.tools.highlighter.color);
  sh && sh.style.setProperty('--ink', settings.tools.shape.color);
  const fl = R.tools.querySelector('[data-tool=fill]');
  fl && fl.style.setProperty('--ink', settings.tools.fill.color);
}

// Custom size: drag for any size in the tool's range. A dot (or "A" for text) previews it live.
function sizeSlider(tool, conf) {
  const [min, max] = SIZE_RANGE[tool];
  const range = el('input', { type: 'range', min, max, step: tool === 'pen' || tool === 'shape' ? 0.5 : 1, value: conf.size, 'aria-label': 'Custom size' });
  const dot = el('span', { class: 'size-preview' + (tool === 'text' ? ' text' : '') });
  const num = el('span', { class: 'size-num' });
  const wrap = el('div', { class: 'size-slider' }, [range, el('span', { class: 'size-bubble' }, [dot, num])]);
  const paint = () => {
    const v = +range.value, f = (v - min) / (max - min);
    range.style.setProperty('--fill', (f * 100).toFixed(1) + '%');
    num.textContent = v % 1 ? v.toFixed(1) : v;
    if (tool === 'text') { dot.textContent = 'A'; dot.style.fontSize = Math.round(10 + f * 16) + 'px'; }
    else {
      const d = Math.round(3 + f * 19);
      dot.style.width = dot.style.height = d + 'px';
      dot.style.background = conf.color || 'var(--muted)';
      dot.style.opacity = tool === 'highlighter' ? .7 : 1;
    }
  };
  let saveT;
  range.addEventListener('input', () => {
    conf.size = +range.value;
    paint();
    R.opts.querySelectorAll('.size[data-size]').forEach(b => b.classList.toggle('on', +b.dataset.size === conf.size));
    applyTextStyle();
    if (S && S.hover) scheduleLive();
    clearTimeout(saveT); saveT = setTimeout(saveSettings, 250);
  });
  // keep the drag on the slider: don't let it start a stroke or scroll the toolbar
  range.addEventListener('pointerdown', e => e.stopPropagation());
  paint();
  return wrap;
}

function setOpt(key, value) {
  settings.tools[S.tool][key] = value;
  if (S.tool === 'pen' && key === 'color') settings.tools.fill.color = value;   // Fill follows the pen (picking a fill color leaves the pen alone)
  saveSettings();
  buildOptions();
  applyTextStyle();
  updateToolInk();
}

function applyTextStyle() {
  // Changing color/size while editing a text box restyles that box.
  const node = document.activeElement;
  if (!S || S.tool !== 'text' || !node || !node.classList.contains('textbox')) return;
  const t = S.page.texts.find(x => x.id === node.dataset.id);
  if (!t) return;
  t.color = settings.tools.text.color; t.size = settings.tools.text.size;
  node.style.color = t.color; node.style.fontSize = t.size + 'px';
  changed();
}

function updateChrome() {
  if (!S || !S.h) return;
  R.undo.disabled = !S.h.undo.length;
  R.redo.disabled = !S.h.redo.length;
  R.pageLabel.textContent = `${S.idx + 1} / ${S.nb.pageIds.length}`;
  updateEdgeArrows();
}

// ---------- Pages panel ----------
let thumbObserver = null;
function buildPagesPanel() {
  const panel = R.pagesPanel;
  panel.innerHTML = '';
  panel.append(el('div', { class: 'panel-head' }, [el('strong', {}, 'Pages'), el('button', { class: 'chip', onclick: () => addPage(S.nb.pageIds.length - 1) }, '+ Add page')]));
  thumbObserver && thumbObserver.disconnect();
  thumbObserver = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) { thumbObserver.unobserve(en.target); drawThumb(en.target); }
  }, { root: panel });
  S.nb.pageIds.forEach((id, i) => {
    const holder = el('div', { class: 'thumb-img', 'data-i': i });
    const item = el('div', { class: 'thumb' + (i === S.idx ? ' on' : ''), 'data-i': i, style: `--i:${Math.min(i, 14)}` }, [
      holder,
      el('div', { class: 'thumb-bar' }, [
        el('span', {}, String(i + 1)),
        el('button', { class: 'mini', html: '↑', title: 'Move up', onclick: e => { e.stopPropagation(); movePage(i, -1); } }),
        el('button', { class: 'mini', html: '↓', title: 'Move down', onclick: e => { e.stopPropagation(); movePage(i, 1); } }),
        el('button', { class: 'mini', html: icons.copy, title: 'Duplicate', onclick: e => { e.stopPropagation(); duplicatePage(i); } }),
        el('button', { class: 'mini', html: icons.trash, title: 'Delete', onclick: e => { e.stopPropagation(); deletePage(i); } }),
      ]),
    ]);
    item.addEventListener('click', () => gotoPage(i));
    panel.append(item);
    thumbObserver.observe(holder);
  });
}
async function drawThumb(holder) {
  if (!S) return;
  const i = +holder.dataset.i, id = S.nb.pageIds[i];
  const show = src => { holder.innerHTML = ''; holder.append(el('img', { src, alt: '', draggable: 'false' })); };
  if (S.thumbs.has(id)) { show(S.thumbs.get(id)); return; }      // unchanged since it was last drawn
  const edits = S.edits;
  const page = await getPage(i);
  const c = await renderPageCanvas(page, 150);
  // keep a small JPEG instead of a live canvas (Safari limits how much canvas memory a page may hold)
  const src = c.toDataURL('image/jpeg', 0.85);
  c.width = c.height = 0;
  if (!S) return;
  if (page !== S.page) releasePage(page, S.page);
  if (S.edits === edits) S.thumbs.set(id, src);
  show(src);
}
function markCurrentThumb() {
  $$('.thumb', R.pagesPanel).forEach(t => t.classList.toggle('on', +t.dataset.i === S.idx));
  const cur = R.pagesPanel.querySelector('.thumb.on');
  cur && cur.scrollIntoView({ block: 'nearest' });
  const holder = cur && cur.querySelector('.thumb-img');
  holder && drawThumb(holder);
}

// ---------- Menus ----------
function paperDialog(onPick, current) {
  let template = current.template, paper = current.paperColor;
  const grid = el('div', { class: 'tpl-grid' });
  const papers = el('div', { class: 'row wrap' });
  const draw = () => {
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
  const thisPage = el('button', { class: 'btn' }, 'This page');
  const allPages = el('button', { class: 'btn primary' }, 'All pages');
  const m = custom([el('h3', {}, 'Paper'), grid, el('h4', {}, 'Paper color'), papers, el('div', { class: 'row end' }, [thisPage, allPages])]);
  thisPage.onclick = () => { m.close(); onPick(template, paper, false); };
  allPages.onclick = () => { m.close(); onPick(template, paper, true); };
}

async function applyPaper(template, paperColor, all) {
  const ids = all ? S.nb.pageIds : [S.page.id];
  for (let i = 0; i < S.nb.pageIds.length; i++) {
    if (!ids.includes(S.nb.pageIds[i])) continue;
    const p = await getPage(i);
    if (p.bg) continue; // keep PDF pages as they are
    p.template = template; p.paperColor = paperColor;
    await db.put('pages', p);
  }
  if (all) { S.nb.template = template; S.nb.paperColor = paperColor; await saveNotebook(); }
  S.thumbDirty = true; S.edits++; S.thumbs.clear();
  renderBg();
}

function moreMenu(anchor) {
  actions(S.nb.title, [
    { label: 'Fit page to screen', icon: 'fit', fn: () => { fitWidth(); layoutCanvases(); rememberView(); } },
    { label: 'Paper & template…', icon: 'paper', fn: () => paperDialog(applyPaper, S.page) },
    { label: 'Add page after this one', icon: 'plus', fn: () => addPage() },
    { label: 'Insert PDF, slides or images…', icon: 'share', fn: insertFromFile },
    clipboard && { label: 'Paste', icon: 'copy', fn: paste },
    '-',
    { label: 'Recordings…', icon: 'mic', fn: showRecordings },
    { label: 'Export notebook as PDF', icon: 'share', fn: exportNotebook },
    { label: 'Export this page as image', icon: 'image', fn: exportPageImage },
    '-',
    { label: 'Theme & font…', icon: 'palette', fn: () => {
      const m = custom([el('h3', {}, 'Theme & font'),
        themePicker(settings.theme || 'paper', (id, at) => {
          withReveal(at, () => { settings.theme = id; saveSettings(); applyTheme(id); });
        }),
        el('h4', {}, 'Font'),
        fontPicker(settings.font || 'system', id => { settings.font = id; saveSettings(); applyFont(id); })]);
      m.box.classList.add('wide');
    } },
    { label: 'Clean up handwriting on this page', icon: 'pen', fn: () => {
      clearTimeout(S.cleanT);
      if (!cleanupHandwriting()) toast('Your handwriting on this page already looks tidy');
    } },
    { label: 'Rename notebook', icon: 'rename', fn: rename },
    { label: 'Clear this page', icon: 'trash', danger: true, fn: async () => {
      if (!(await confirm('Erase everything on this page?', 'Clear'))) return;
      pushUndo(); S.page.strokes = []; S.page.texts = []; S.page.images = []; clearSelection(); renderInk(); renderTexts(); changed();
    } },
  ], anchor);
}

async function insertFromFile() {
  const files = await pickFile(IMPORT_ACCEPT, true);
  if (!files || !files.length) return;
  await flush();
  const pr = progress('Opening file…');
  let at = S.idx, added = 0;
  for (const file of files) {
    try {
      const { pages } = await importFile(file, (i, n, msg) => pr.set(msg || `${file.name}: page ${i} of ${n}…`));
      for (const p of pages) {
        p.notebookId = S.nb.id;
        await db.put('pages', p);
        S.cache.set(p.id, p);
        S.nb.pageIds.splice(++at, 0, p.id);
        added++;
      }
    } catch (e) { toast(e.message, 6000); }
  }
  pr.close();
  if (!added) return;
  await saveNotebook();
  await gotoPage(S.idx + 1);
  if (!R.pagesPanel.hidden) buildPagesPanel();
  toast(`Added ${added} page${added === 1 ? '' : 's'}`);
}

async function exportNotebook() {
  await flush();
  const pr = progress('Preparing PDF…');
  try {
    const pages = { count: S.nb.pageIds.length, get: i => getPage(i), keep: S.page };
    const blob = await exportPDF(pages, (i, n) => pr.set(`Rendering page ${i} of ${n}…`));
    pr.close();
    await shareOrDownload(blob, safeName(S.nb.title) + '.pdf');
  } catch (e) { pr.close(); toast('Export failed: ' + e.message, 4000); }
}
async function exportPageImage() {
  await flush();
  const c = await renderPageCanvas(S.page, 2000);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  c.width = c.height = 0;
  await shareOrDownload(blob, `${safeName(S.nb.title)} page ${S.idx + 1}.png`);
}
const safeName = s => s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Notebook';

async function rename() {
  const t = await prompt('Rename notebook', S.nb.title);
  if (!t) return;
  S.nb.title = t; R.title.textContent = t;
  await saveNotebook();
}

// ---------- Wiring ----------
function bindUI() {
  const LABELS = { pen: 'Pen', highlighter: 'Highlight', eraser: 'Eraser', lasso: 'Lasso', fill: 'Fill', shape: 'Shapes', text: 'Text' };
  const btn = (attrs, icon, label) => el('button', { class: 'tool', ...attrs, html: `${icons[icon]}<span>${label}</span>` });
  for (const t of TOOLS) R.tools.append(btn({ 'data-tool': t, 'aria-label': LABELS[t], onclick: () => setTool(t) }, t, LABELS[t]));
  R.tools.append(btn({ 'aria-label': 'Insert photo', onclick: insertImage }, 'image', 'Photo'));
  updateToolInk();
  R.tools.prepend(el('div', { class: 'tool-pill', 'aria-hidden': 'true' }));
  new ResizeObserver(() => movePill(false)).observe(R.tools);
  $('#edBack').innerHTML = icons.back + '<span>Library</span>';
  $('#edBack').onclick = closeEditor;
  $('#delPageBtn').innerHTML = icons.trash + '<span>Delete</span>'; $('#delPageBtn').onclick = () => deletePage(S.idx);
  R.undo.innerHTML = icons.undo + '<span>Undo</span>'; R.undo.onclick = undo;
  R.redo.innerHTML = icons.redo + '<span>Redo</span>'; R.redo.onclick = redo;
  R.mic.innerHTML = icons.mic + '<span>Record</span>'; R.mic.onclick = toggleRecording;
  $('#edMore').innerHTML = icons.more + '<span>More</span>'; $('#edMore').onclick = e => moreMenu(e.currentTarget);
  R.title.onclick = rename;
  $('#prevPage').innerHTML = icons.prev; $('#prevPage').onclick = () => turnPage(-1);
  $('#nextPage').innerHTML = icons.next; $('#nextPage').onclick = () => turnPage(1);
  bindEdgeArrows();
  $('#addPageBtn').innerHTML = icons.plus; $('#addPageBtn').onclick = () => addPage();
  $('#rotatePageBtn').innerHTML = icons.rotate; $('#rotatePageBtn').onclick = rotateCurrentPage;
  $('#pagesBtn').innerHTML = icons.pages;
  bindZoom();
  R.fillMenu.append(el('button', { class: 'btn primary', onclick: applyFill }, 'Fill'), el('button', { class: 'btn', onclick: clearFill }, 'Cancel'));
  $('#pagesBtn').onclick = () => { R.pagesPanel.hidden = !R.pagesPanel.hidden; if (!R.pagesPanel.hidden) buildPagesPanel(); };

  const st = R.stage;
  st.addEventListener('pointerdown', onDown);
  st.addEventListener('pointermove', onMove);
  st.addEventListener('pointerup', onUp);
  st.addEventListener('pointercancel', onUp);
  st.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') clearHover(); });
  st.addEventListener('lostpointercapture', e => { if (S && S.pointers.has(e.pointerId)) onUp(e); });
  // Stop iOS from scrolling/zooming the whole web page or showing the magnifier.
  st.addEventListener('touchstart', e => {
    const stylus = [...e.changedTouches].some(t => t.touchType === 'stylus');
    if (!e.target.closest(stylus ? '.textbox, #selMenu, #fillMenu' : '.textbox, #selMenu, #fillMenu, .edge-arrow')) e.preventDefault();
  }, { passive: false });
  st.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  st.addEventListener('contextmenu', e => e.preventDefault());
  // Buttons that float over the page (Fill, and the lasso menu) react to the press itself. Safari doesn't send a
  // click while a palm is resting on the screen.
  for (const menu of [R.fillMenu, R.selMenu]) {
    let down = null, fired = -1e9;
    menu.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) down = { b, id: e.pointerId, x: e.clientX, y: e.clientY }; });
    menu.addEventListener('pointerup', e => {
      const d = down;
      if (!d || d.id !== e.pointerId) return;
      down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 24) return;
      fired = performance.now(); d.b.click();
    });
    menu.addEventListener('pointercancel', () => { down = null; });
    menu.addEventListener('click', e => { if (e.isTrusted && performance.now() - fired < 600) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  // Safari sometimes never reports a finger lifting. A leftover "finger" would make the next pinch look like a
  // three-finger swipe, so once the screen is clear, forget any that remain.
  const readForce = e => { for (const t of e.changedTouches) if (t.touchType === 'stylus' && t.force > 0) penForce = t.force; };
  st.addEventListener('touchstart', readForce, { passive: true });
  st.addEventListener('touchmove', readForce, { passive: true });
  const screenClear = e => {
    if (!S || e.touches.length) return;
    const seq = S.touchSeq;
    setTimeout(() => { if (S && S.touchSeq === seq) forgetTouches(); }, 0);
  };
  document.addEventListener('touchend', screenClear);
  document.addEventListener('touchcancel', screenClear);
  document.addEventListener('visibilitychange', () => {
    clearTimeout(parkTimer);
    if (!S) return;
    if (document.hidden) { forgetTouches(); parkTimer = setTimeout(parkCanvases, 1500); }
    else if (parked) { parked = false; layoutCanvases(true); scheduleLive(); }
    else redrawPage();
  });
  window.addEventListener('pageshow', redrawPage);
  for (const c of [R.bg, R.ink, R.live]) c.addEventListener('contextrestored', redrawPage);
  document.addEventListener('gesturestart', e => { if (S) e.preventDefault(); });   // never zoom the web page itself
  st.addEventListener('wheel', e => {
    if (!S) return;
    e.preventDefault();
    const r = stageRect();
    if (e.ctrlKey || e.metaKey) {
      const px = (e.clientX - r.left - S.view.tx) / S.view.s, py = (e.clientY - r.top - S.view.ty) / S.view.s;
      const s = Math.max(S.fit * 0.25, Math.min(S.fit * 8, S.view.s * Math.exp(-e.deltaY * 0.01)));
      S.view = { s, tx: e.clientX - r.left - px * s, ty: e.clientY - r.top - py * s };
    } else { S.view.tx -= e.deltaX; S.view.ty -= e.deltaY; }
    clampView(r); moveView();
    clearTimeout(S.wheelT); S.wheelT = setTimeout(() => { if (!S) return; applyView(); layoutSoon(0); rememberView(); }, 200);
  }, { passive: false });

  // Refit when the iPad rotates or the pages panel opens/closes.
  let lastW = 0;
  new ResizeObserver(() => {
    const w = R.stage.clientWidth;
    if (!S || !S.page || !w || Math.abs(w - lastW) < 2) return;
    lastW = w;
    S.fit = Math.min((w - 24) / S.page.width, 2); // reference for zoom limits only
    clampView(); applyView(); layoutCanvases(true);
  }).observe(R.stage);
  document.addEventListener('keydown', e => {
    if (!S || R.view.hidden) return;
    const typing = document.activeElement && (document.activeElement.isContentEditable || /INPUT|TEXTAREA/.test(document.activeElement.tagName));
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (typing) return;
    if (e.key === 'ArrowRight') gotoPage(S.idx + 1);
    else if (e.key === 'ArrowLeft') gotoPage(S.idx - 1);
    else if ((e.key === 'Backspace' || e.key === 'Delete') && S.sel) deleteSelection();
    else if ((e.metaKey || e.ctrlKey) && e.key === 'c' && S.sel) copySelection();
    else if ((e.metaKey || e.ctrlKey) && e.key === 'v') paste();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', () => flush());
}
