// Drawing engine: paper templates, stroke rendering, hit testing, lasso, shape recognition.
import { getStroke } from '../vendor/perfect-freehand.mjs';

export const PAPER_COLORS = {
  white: { bg: '#ffffff', line: '#c9d6e8', strong: '#e8a0a0', dot: '#b8c2cf' },
  cream: { bg: '#fbf5e3', line: '#d9cfae', strong: '#e2a48e', dot: '#c9bd99' },
  gray:  { bg: '#f1f2f4', line: '#cfd3d9', strong: '#d9a3a3', dot: '#b5bac2' },
  dark:  { bg: '#1f2226', line: '#3a4049', strong: '#7a4545', dot: '#4a515b' },
};

export const TEMPLATES = [
  { id: 'blank', name: 'Blank' },
  { id: 'lined', name: 'College ruled' },
  { id: 'narrow', name: 'Narrow ruled' },
  { id: 'linedfull', name: 'Lined, no margin' },
  { id: 'grid', name: 'Grid' },
  { id: 'dotted', name: 'Dotted' },
  { id: 'cornell', name: 'Cornell notes' },
  { id: 'music', name: 'Music staff' },
];

const PEN_STYLES = {
  ballpoint: { thinning: 0.2, smoothing: 0.55, streamline: 0.45 },
  fountain:  { thinning: 0.65, smoothing: 0.6, streamline: 0.5 },
  brush:     { thinning: 0.85, smoothing: 0.7, streamline: 0.55, start: { taper: 20 }, end: { taper: 30 } },
  pencil:    { thinning: 0.3, smoothing: 0.5, streamline: 0.4 }, // used only for crisp/outline fallbacks
};

const FEEL_2 = { fountain: 0.8, brush: 0.92 };

export function drawTemplate(ctx, page) {
  const { width: W, height: H } = page;
  const c = PAPER_COLORS[page.paperColor] || PAPER_COLORS.white;
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = c.line;
  const hline = (y, x0 = 0, x1 = W) => { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); };
  const vline = (x, y0 = 0, y1 = H) => { ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); };
  switch (page.template) {
    case 'lined':
    case 'narrow': {
      const gap = page.template === 'lined' ? 44 : 34;
      for (let y = 170; y < H - 40; y += gap) hline(y);
      ctx.strokeStyle = c.strong; vline(150);
      break;
    }
    case 'linedfull':
      for (let y = 60; y < H; y += 44) hline(y);
      break;
    case 'grid':
      for (let y = 40; y < H; y += 40) hline(y);
      for (let x = 40; x < W; x += 40) vline(x);
      break;
    case 'dotted':
      ctx.fillStyle = c.dot;
      for (let y = 40; y < H; y += 40) for (let x = 40; x < W; x += 40) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'cornell': {
      for (let y = 210; y < H - 340; y += 44) hline(y, 360);
      ctx.lineWidth = 2.5; ctx.strokeStyle = c.strong;
      hline(150); vline(360, 150, H - 340); hline(H - 340);
      break;
    }
    case 'music': {
      ctx.strokeStyle = c.line; ctx.lineWidth = 1.6;
      for (let top = 160; top + 4 * 16 < H - 60; top += 150) for (let i = 0; i < 5; i++) hline(top + i * 16, 80, W - 80);
      break;
    }
  }
}

// Points are [x, y, pressure, tilt?, azimuth?]. tilt is 0 (upright) … 1 (Pencil lying on its side).
export function strokeOutline(stroke) {
  const style = PEN_STYLES[stroke.style] || PEN_STYLES.ballpoint;
  let pts = stroke.points;
  // Brush: tilting the Pencil spreads the bristles, so the line gets wider.
  if (stroke.style === 'brush' && stroke.pressure) pts = pts.map(q => [q[0], q[1], Math.min(1, q[2] + 0.55 * (q[3] || 0))]);
  // feel 2: stronger pressure response. Older strokes keep the look they were written with.
  const feel = stroke.feel === 2 && FEEL_2[stroke.style] ? { thinning: FEEL_2[stroke.style] } : {};
  const opts = { size: stroke.size, ...style, ...feel, simulatePressure: !stroke.pressure, last: true };
  if (stroke.cutStart) opts.start = { taper: 0, cap: true };
  if (stroke.cutEnd) opts.end = { taper: 0, cap: true };
  return getStroke(pts, opts);
}

// ---- Pencil style: pressure sets darkness, tilt shades wide and light like a real pencil on its side ----
// Soft overlapping marks build up density the way graphite does; a grain texture gives the paper "tooth".
const grainCache = new Map();
function grainPattern(ctx, color) {
  let pat = grainCache.get(color);
  if (pat) return pat;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const img = g.createImageData(96, 96);
  const [r, gr, b] = hexRGB(color);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = rnd();
    img.data[i] = r; img.data[i + 1] = gr; img.data[i + 2] = b;
    img.data[i + 3] = n < 0.18 ? 40 : Math.round(150 + 105 * n);   // speckled graphite
  }
  g.putImageData(img, 0, 0);
  pat = ctx.createPattern(c, 'repeat');
  grainCache.set(color, pat);
  return pat;
}
function hexRGB(hex) {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.replace(/./g, m => m + m) : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function pencilMark(stroke, p, t) {
  const pr = stroke.pressure ? p : 0.55;
  const w = stroke.size * (0.5 + 0.7 * pr) * (1 + 3.4 * t);   // wider when tilted
  const a = (0.25 + 0.75 * pr) * (1 - 0.72 * t);               // lighter when tilted
  return [w, a];
}

// Walk the stroke at small spacing, calling fn(x, y, width, opacity, tilt, azimuth).
function walkPencil(stroke, fn) {
  const pts = stroke.points;
  if (!pts.length) return;
  let [px, py, pp, pt = 0, pa = 0] = pts[0];
  let [w, a] = pencilMark(stroke, pp, pt);
  fn(px, py, w, a, pt, pa);
  for (let i = 1; i < pts.length; i++) {
    const [x, y, p, t = 0, az = 0] = pts[i];
    const d = Math.hypot(x - px, y - py);
    const n = Math.max(1, Math.ceil(d / Math.max(0.5, w * 0.22)));
    for (let k = 1; k <= n; k++) {
      const f = k / n, pk = pp + (p - pp) * f, tk = pt + (t - pt) * f;
      [w, a] = pencilMark(stroke, pk, tk);
      fn(px + (x - px) * f, py + (y - py) * f, w, a, tk, pa + (az - pa) * f);
    }
    [px, py, pp, pt, pa] = [x, y, p, t, az];
  }
}

// While a Pencil stroke is being drawn, only its new marks need painting: they go on top of the ones already on
// the live layer. `done` is how many points were painted before; returns the new count.
export function paintPencilFrom(ctx, stroke, done) {
  const pts = stroke.points;
  if (!done) { ctx.save(); paintPencil(ctx, stroke); ctx.restore(); return pts.length; }
  if (pts.length > done) { ctx.save(); paintPencil(ctx, { ...stroke, points: pts.slice(done - 1) }, true); ctx.restore(); }
  return pts.length;
}
function paintPencil(ctx, stroke, skipFirst = false) {
  ctx.fillStyle = grainPattern(ctx, stroke.color);
  // Each mark overlaps ~4 neighbours, so give it the opacity that builds up to the target after overlap.
  walkPencil(stroke, (x, y, w, a, t, az) => {
    if (skipFirst) { skipFirst = false; return; }
    ctx.globalAlpha = 1 - Math.pow(1 - Math.min(0.97, a), 1 / 4);
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2, (w / 2) * (1 - 0.55 * t), az, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Pencil strokes are made of many small marks, so each finished stroke is painted once into its own small
// image (per zoom level) and reused. Redraws after erasing, undo or page turns stay fast.
const pencilCache = new WeakMap();
// All the cached pictures together stay under a memory budget. The least recently drawn go first, and a
// picture drawn in the last half second is never dropped (so a page full of shading can't thrash).
const PENCIL_BUDGET = 64e6;                 // bytes (about 16 million pixels)
const pencilLRU = new Map();                // entry -> { points, scale }
let pencilBytes = 0;
function dropPencilEntry(entry) {
  const info = pencilLRU.get(entry);
  if (!info) return;
  pencilLRU.delete(entry);
  pencilBytes -= entry.bytes;
  const byScale = pencilCache.get(info.points);
  if (byScale && byScale.get(info.scale) === entry) byScale.delete(info.scale);
  entry.canvas.width = entry.canvas.height = 0;   // Safari frees canvas memory right away when it's sized to 0
}
function makeRoomFor(bytes) {
  const now = performance.now();
  for (const entry of pencilLRU.keys()) {
    if (pencilBytes + bytes <= PENCIL_BUDGET) return true;
    if (now - entry.used < 500) return false;     // everything left is on screen right now
    dropPencilEntry(entry);
  }
  return pencilBytes + bytes <= PENCIL_BUDGET;
}
export function clearInkCaches() {
  for (const entry of [...pencilLRU.keys()]) dropPencilEntry(entry);
  imgCache.clear();
}
function drawPencil(ctx, stroke, alpha) {
  const m = ctx.getTransform();
  const scale = Math.round(Math.hypot(m.a, m.b) * 100) / 100 || 1;
  // The stroke being drawn right now changes every frame: paint it directly.
  if (!stroke.bbox) { ctx.save(); ctx.globalAlpha = alpha; paintPencil(ctx, stroke); ctx.restore(); return; }
  const key = stroke.points;
  let byScale = pencilCache.get(key);
  if (!byScale) { byScale = new Map(); pencilCache.set(key, byScale); }
  let entry = byScale.get(scale);
  if (entry && (entry.color !== stroke.color || entry.size !== stroke.size || entry.pressure !== stroke.pressure)) { dropPencilEntry(entry); entry = null; }
  if (!entry) {
    const reach = (stroke.reach || strokeReach(stroke)) / 2 + 2;
    const [a, b, c, d] = computeBBox(stroke.points);
    const x0 = a - reach, y0 = b - reach, w = c - a + reach * 2, h = d - b + reach * 2;
    const cw = Math.ceil(w * scale), ch = Math.ceil(h * scale);
    if (cw * ch > 9e6 || cw < 1 || ch < 1 || !makeRoomFor(cw * ch * 4)) { ctx.save(); ctx.globalAlpha = alpha; paintPencil(ctx, stroke); ctx.restore(); return; }
    const off = document.createElement('canvas');
    off.width = cw; off.height = ch;
    const octx = off.getContext('2d');
    octx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    paintPencil(octx, stroke);
    entry = { canvas: off, x0, y0, w: cw / scale, h: ch / scale, bytes: cw * ch * 4, used: 0, color: stroke.color, size: stroke.size, pressure: stroke.pressure };
    if (byScale.size >= 2) dropPencilEntry(byScale.values().next().value); // keep the screen + one other size (thumbnails/export)
    byScale.set(scale, entry);
    pencilLRU.set(entry, { points: key, scale });
    pencilBytes += entry.bytes;
  } else { const info = pencilLRU.get(entry) || { points: key, scale }; pencilLRU.delete(entry); pencilLRU.set(entry, info); }   // most recently drawn goes last
  entry.used = performance.now();
  ctx.globalAlpha = alpha;
  ctx.drawImage(entry.canvas, entry.x0, entry.y0, entry.w, entry.h);
}

// Widest mark a stroke can make (for erasing and selecting tilted shading).
export function strokeReach(stroke) {
  if (stroke.style === 'pencil' && !stroke.crisp) { let m = 0; walkPencil(stroke, (x, y, w) => { if (w > m) m = w; }); return m; }
  if (stroke.style === 'brush') return stroke.size * 1.6;
  return stroke.size;
}

function outlineToPath(outline) {
  const path = new Path2D();
  if (!outline.length) return path;
  path.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length - 1; i++) {
    const [x0, y0] = outline[i], [x1, y1] = outline[i + 1];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.closePath();
  return path;
}

function polylinePath(points) {
  const path = new Path2D();
  if (!points.length) return path;
  path.moveTo(points[0][0], points[0][1]);
  if (points.length === 1) { path.lineTo(points[0][0] + 0.1, points[0][1]); return path; }
  for (let i = 1; i < points.length - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1];
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  const last = points[points.length - 1];
  path.lineTo(last[0], last[1]);
  return path;
}

// Finished outlines, kept by the stroke's point list. Point lists are never edited in place, and undo steps share
// them, so undoing, erasing or turning back to a page doesn't have to work the outlines out again.
const pathCache = new WeakMap();
const LOOK = ['tool', 'style', 'size', 'crisp', 'pressure', 'feel', 'cutStart', 'cutEnd'];
function strokePath(s) {
  const hit = pathCache.get(s.points);
  if (hit) {
    let same = true;
    for (const k of LOOK) if (hit[k] !== s[k]) { same = false; break; }
    if (same) return hit.path;
  }
  const path = s.tool === 'fill' ? fillPath(s.points) : s.crisp ? straightPath(s.points)
    : s.tool === 'highlighter' ? polylinePath(s.points) : outlineToPath(strokeOutline(s));
  const entry = { path };
  for (const k of LOOK) entry[k] = s[k];
  pathCache.set(s.points, entry);
  return path;
}
// Work an outline out ahead of time, for a page that's likely to be opened next.
export function warmStroke(s) { if (s.style !== 'pencil' || s.crisp || s.tool !== 'pen') strokePath(s); }

// Everything a stroke can touch on the page, including line width.
export function strokeBounds(s) {
  const [a, b, c, d] = s.bbox || computeBBox(s.points), pad = Math.max(s.size, s.reach || 0) + 4;
  return [a - pad, b - pad, c + pad, d + pad];
}
export const joinBounds = (p, q) => (!p ? q : !q ? p : [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]);

// Closed, gently rounded path around a fill's outline.
export function fillPath(pts) {
  const path = new Path2D(), n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  path.moveTo(...mid(pts[n - 1], pts[0]));
  for (let i = 0; i < n; i++) path.quadraticCurveTo(pts[i][0], pts[i][1], ...mid(pts[i], pts[(i + 1) % n]));
  path.closePath();
  return path;
}
export function drawStroke(ctx, stroke, alpha = 1) {
  ctx.save();
  if (stroke.tool === 'fill') {
    ctx.globalAlpha = alpha; ctx.fillStyle = stroke.color; ctx.fill(strokePath(stroke));
    ctx.restore();
    return;
  }
  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.35 * alpha;
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(strokePath(stroke));
  } else if (stroke.style === 'pencil' && !stroke.crisp) {
    drawPencil(ctx, stroke, alpha);
  } else if (stroke.crisp) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size * 0.6;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(strokePath(stroke));
  } else {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = stroke.color;
    ctx.fill(strokePath(stroke));
  }
  ctx.restore();
}

export function invalidateStroke(stroke) {
  pathCache.delete(stroke.points);
  const byScale = pencilCache.get(stroke.points);
  if (byScale) for (const entry of [...byScale.values()]) dropPencilEntry(entry);
  pencilCache.delete(stroke.points);
}

function straightPath(points) {
  const p = new Path2D();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  return p;
}

// Render a page's images + strokes. opts.region limits it to what touches that box. opts: { imgCache, onImageLoad, alphaFor(stroke), skip:Set }
export function drawContent(ctx, page, opts = {}) {
  for (const im of page.images || []) {
    if (opts.skip && opts.skip.has(im.id)) continue;
    if (opts.region && !overlaps(imageBounds(im), opts.region)) continue;
    const img = loadImage(im.src, opts.onImageLoad);
    if (img.complete && img.naturalWidth) drawRotatedImage(ctx, img, im.x, im.y, im.w, im.h, im.rot || 0, im);
  }
  // Fills first, so ink always stays visible on top of them
  for (const fills of [true, false]) for (const s of page.strokes) {
    if ((s.tool === 'fill') !== fills || (opts.skip && opts.skip.has(s.id))) continue;
    if (opts.region && !overlaps(strokeBounds(s), opts.region)) continue;
    drawStroke(ctx, s, opts.alphaFor ? opts.alphaFor(s) : 1);
  }
}

const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

const imgCache = new Map();
// Let go of a decoded image (an imported PDF page can take 30 MB or more once decoded).
export function forgetImage(src) { if (src) imgCache.delete(src); }
export function loadImage(src, onload) {
  let img = imgCache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    imgCache.set(src, img);
  }
  if (!img.complete && onload) img.addEventListener('load', onload, { once: true });
  return img;
}

// Draw text boxes onto a canvas (used for export and thumbnails).
export function drawTexts(ctx, page) {
  for (const t of page.texts || []) {
    ctx.save();
    ctx.fillStyle = t.color;
    ctx.font = `${t.size}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    ctx.textBaseline = 'top';
    const lineH = t.size * 1.3;
    ctx.translate(t.x, t.y);
    if (t.rot) ctx.rotate(t.rot * Math.PI / 180);
    let y = 6;
    for (const para of (t.text || '').split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > t.w - 12 && line) { ctx.fillText(line, 6, y); y += lineH; line = word; }
        else line = test;
      }
      ctx.fillText(line, 6, y); y += lineH;
    }
    ctx.restore();
  }
}

// Draw a picture turned by 0/90/180/270° so it fills the box (x, y, w, h).
// The box an image takes up on the page, including any free rotation (ang, in degrees, about its middle).
export function imageBounds(im) {
  if (!im.ang) return [im.x, im.y, im.x + im.w, im.y + im.h];
  const r = im.ang * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const cx = im.x + im.w / 2, cy = im.y + im.h / 2, w = (im.w * c + im.h * s) / 2, h = (im.w * s + im.h * c) / 2;
  return [cx - w, cy - h, cx + w, cy + h];
}
// flip: { mx, my } mirrors the picture left-right / top-bottom as it appears on the page
export function drawRotatedImage(ctx, img, x, y, w, h, rot, flip = {}) {
  if (!rot && !flip.mx && !flip.my && !flip.ang) { ctx.drawImage(img, x, y, w, h); return; }
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (flip.ang) ctx.rotate(flip.ang * Math.PI / 180);
  ctx.scale(flip.mx ? -1 : 1, flip.my ? -1 : 1);
  ctx.rotate(rot * Math.PI / 180);
  const side = rot % 180 !== 0;
  const dw = side ? h : w, dh = side ? w : h;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

// Axis-aligned bounds of a (possibly rotated) text box whose unrotated size is w × h.
export function textBounds(t, h) {
  const r = ((t.rot || 0) % 360 + 360) % 360;
  if (r === 90) return [t.x - h, t.y, t.x, t.y + t.w];
  if (r === 180) return [t.x - t.w, t.y - h, t.x, t.y];
  if (r === 270) return [t.x, t.y - t.w, t.x + h, t.y];
  if (r) {   // any other angle: the box around its four corners
    const a = r * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
    const xs = [0, t.w * c, -h * n, t.w * c - h * n], ys = [0, t.w * n, h * c, t.w * n + h * c];
    return [t.x + Math.min(...xs), t.y + Math.min(...ys), t.x + Math.max(...xs), t.y + Math.max(...ys)];
  }
  return [t.x, t.y, t.x + t.w, t.y + h];
}

// Turn a whole page 90° clockwise: the sheet's width and height swap, and every stroke,
// text box, photo and the page background (e.g. an imported PDF) turns with it.
export function rotatePageCW(page) {
  const H = page.height;
  const map = (x, y) => [Math.round((H - y) * 10) / 10, Math.round(x * 10) / 10];
  for (const s of page.strokes) {
    s.points = s.points.map(([x, y, ...rest]) => {
      const [nx, ny] = map(x, y);
      if (rest.length >= 3) rest[2] = Math.round((rest[2] + Math.PI / 2) * 100) / 100; // tilt direction turns too
      return [nx, ny, ...rest];
    });
    s.bbox = computeBBox(s.points);
    invalidateStroke(s);
  }
  for (const t of page.texts || []) {
    const [nx, ny] = map(t.x, t.y);
    t.x = nx; t.y = ny; t.rot = ((t.rot || 0) + 90) % 360;
  }
  for (const im of page.images || []) {
    const nx = H - (im.y + im.h), ny = im.x;
    [im.x, im.y, im.w, im.h] = [nx, ny, im.h, im.w];
    im.rot = ((im.rot || 0) + 90) % 360;
    if (im.mx || im.my) [im.mx, im.my] = [!!im.my, !!im.mx];
  }
  [page.width, page.height] = [page.height, page.width];
  page.bgRot = ((page.bgRot || 0) + 90) % 360;
}

export function computeBBox(points, pad = 0) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of points) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a - pad, b - pad, c + pad, d + pad];
}

export function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.hypot(px - x, py - y);
}

export function strokeHit(stroke, x, y, r) {
  const rr = r + (stroke.reach || stroke.size) / 2;
  const [a, b, c, d] = stroke.bbox || computeBBox(stroke.points);
  if (x < a - rr || x > c + rr || y < b - rr || y > d + rr) return false;
  const p = stroke.points;
  if (p.length === 1) return Math.hypot(p[0][0] - x, p[0][1] - y) <= rr;
  for (let i = 1; i < p.length; i++) if (distToSeg(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= rr) return true;
  return false;
}

// ---- Smooth (partial) eraser ----
// Removes only the part of a stroke under the eraser's path (the segment a→b, radius r).
// Returns null if the stroke isn't touched, otherwise the list of pieces that remain (maybe none).
// Original points are kept as they are (so line weight doesn't change); new points are added only
// exactly where the eraser edge cuts the line.
export function eraseFromStroke(stroke, ax, ay, bx, by, r) {
  const rr = r + Math.min(stroke.size, 40) * 0.3;
  const [x0, y0, x1, y1] = stroke.bbox || computeBBox(stroke.points);
  if (Math.max(ax, bx) < x0 - rr || Math.min(ax, bx) > x1 + rr || Math.max(ay, by) < y0 - rr || Math.min(ay, by) > y1 + rr) return null;
  const inside = q => distToSeg(q[0], q[1], ax, ay, bx, by) <= rr;
  const lerp = (p, q, t) => p.map((v, i) => (q[i] === undefined ? v : v + (q[i] - v) * t));
  // split long segments so a small eraser can't slip between two far-apart points
  const pts = [];
  const src = stroke.points;
  for (let i = 0; i < src.length; i++) {
    if (i) {
      const a = src[i - 1], b = src[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(d / Math.max(2, rr * 0.5));
      for (let k = 1; k < n; k++) pts.push(lerp(a, b, k / n));
    }
    pts.push(src[i]);
  }
  const flags = pts.map(inside);
  if (!flags.includes(true)) return null;
  const edge = (a, b, aIn) => { // binary search for where the eraser edge crosses a→b
    let lo = 0, hi = 1;
    for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (inside(lerp(a, b, m)) === aIn) lo = m; else hi = m; }
    return lerp(a, b, (lo + hi) / 2);
  };
  const pieces = [];
  let cur = null, cutStart = false;
  for (let i = 0; i < pts.length; i++) {
    if (!flags[i]) {
      if (!cur) { cur = []; cutStart = i > 0; if (i > 0) cur.push(edge(pts[i - 1], pts[i], true)); }
      cur.push(pts[i]);
    } else if (cur) {
      cur.push(edge(pts[i - 1], pts[i], false));
      pieces.push({ points: cur, cutStart, cutEnd: true });
      cur = null;
    }
  }
  if (cur) pieces.push({ points: cur, cutStart, cutEnd: !!stroke.cutEnd });
  return pieces
    .filter(pc => pc.points.length >= 2 && Math.hypot(pc.points.at(-1)[0] - pc.points[0][0], pc.points.at(-1)[1] - pc.points[0][1]) > 0.8)
    .map(pc => {
      const piece = { ...stroke, points: pc.points.map(q => q.map((v, i) => (i < 2 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100))) };
      piece.cutStart = pc.cutStart || !!stroke.cutStart; // the first piece keeps the original start
      piece.cutEnd = pc.cutEnd;
      piece.bbox = computeBBox(piece.points);
      return piece;
    });
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function strokeInLasso(stroke, poly, box = computeBBox(poly)) {
  if (stroke.bbox && !overlaps(stroke.bbox, box)) return false;
  let n = 0;
  for (const [x, y] of stroke.points) if (pointInPolygon(x, y, poly)) n++;
  return n / stroke.points.length > 0.5;
}

// ---- Shape recognition ("draw and hold" or Shape tool) ----
function pathLength(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }

function rdp(points, eps) {
  if (points.length < 3) return points.slice();
  const [ax, ay] = points[0], [bx, by] = points[points.length - 1];
  let maxD = 0, idx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distToSeg(points[i][0], points[i][1], ax, ay, bx, by);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > eps) {
    const left = rdp(points.slice(0, idx + 1), eps);
    const right = rdp(points.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [points[0], points[points.length - 1]];
}

export function recognizeShape(points) {
  if (points.length < 4) return null;
  const L = pathLength(points);
  const [x0, y0, x1, y1] = computeBBox(points);
  const diag = Math.hypot(x1 - x0, y1 - y0);
  if (diag < 30) return null;
  const s = points[0], e = points[points.length - 1];
  const gap = Math.hypot(e[0] - s[0], e[1] - s[1]);
  const P = (x, y) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10, 0.5];

  if (gap > L * 0.25) {
    // Open stroke: straight line if nearly straight
    if (gap / L > 0.9) return [P(s[0], s[1]), P(e[0], e[1])];
    const simp = rdp(points, diag * 0.06);
    if (simp.length <= 4) return simp.map(p => P(p[0], p[1]));
    return null;
  }
  // Closed: split at farthest point from start for robust simplification
  let far = 0, fd = 0;
  points.forEach((p, i) => { const d = Math.hypot(p[0] - s[0], p[1] - s[1]); if (d > fd) { fd = d; far = i; } });
  const a = rdp(points.slice(0, far + 1), diag * 0.07);
  const b = rdp(points.slice(far), diag * 0.07);
  let verts = a.slice(0, -1).concat(b.slice(0, -1));
  // merge vertices that are very close together
  verts = verts.filter((v, i) => { const n = verts[(i + 1) % verts.length]; return Math.hypot(v[0] - n[0], v[1] - n[1]) > diag * 0.08; });

  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  let dev = 0;
  for (const [x, y] of points) dev += Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1);
  dev /= points.length;

  if (dev < 0.09 || verts.length > 5 || verts.length < 3) {
    const pts = [];
    for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; pts.push(P(cx + rx * Math.cos(t), cy + ry * Math.sin(t))); }
    return pts;
  }
  if (verts.length === 4) {
    // Snap near-axis-aligned quads to rectangles
    const axisAligned = verts.every((v, i) => {
      const n = verts[(i + 1) % 4];
      const ang = Math.abs(Math.atan2(n[1] - v[1], n[0] - v[0])) % (Math.PI / 2);
      return ang < 0.2 || ang > Math.PI / 2 - 0.2;
    });
    if (axisAligned) return [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1), P(x0, y0)];
  }
  return verts.concat([verts[0]]).map(p => P(p[0], p[1]));
}
