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
};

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

export function strokeOutline(stroke) {
  const style = PEN_STYLES[stroke.style] || PEN_STYLES.ballpoint;
  return getStroke(stroke.points, { size: stroke.size, ...style, simulatePressure: !stroke.pressure, last: true });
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

const pathCache = new WeakMap();

export function drawStroke(ctx, stroke, alpha = 1) {
  ctx.save();
  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.35 * alpha;
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(stroke.crisp ? straightPath(stroke.points) : polylinePath(stroke.points));
  } else if (stroke.crisp) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size * 0.6;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke(straightPath(stroke.points));
  } else {
    ctx.globalAlpha = alpha;
    let path = pathCache.get(stroke);
    if (!path) { path = outlineToPath(strokeOutline(stroke)); pathCache.set(stroke, path); }
    ctx.fillStyle = stroke.color;
    ctx.fill(path);
  }
  ctx.restore();
}

export function invalidateStroke(stroke) { pathCache.delete(stroke); }

function straightPath(points) {
  const p = new Path2D();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  return p;
}

// Render a page's images + strokes. opts: { imgCache, onImageLoad, alphaFor(stroke), skip:Set }
export function drawContent(ctx, page, opts = {}) {
  for (const im of page.images || []) {
    if (opts.skip && opts.skip.has(im.id)) continue;
    const img = loadImage(im.src, opts.onImageLoad);
    if (img.complete && img.naturalWidth) ctx.drawImage(img, im.x, im.y, im.w, im.h);
  }
  for (const s of page.strokes) {
    if (opts.skip && opts.skip.has(s.id)) continue;
    drawStroke(ctx, s, opts.alphaFor ? opts.alphaFor(s) : 1);
  }
}

const imgCache = new Map();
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
    let y = t.y + 6;
    for (const para of (t.text || '').split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > t.w - 12 && line) { ctx.fillText(line, t.x + 6, y); y += lineH; line = word; }
        else line = test;
      }
      ctx.fillText(line, t.x + 6, y); y += lineH;
    }
    ctx.restore();
  }
}

export function computeBBox(points, pad = 0) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of points) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a - pad, b - pad, c + pad, d + pad];
}

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.hypot(px - x, py - y);
}

export function strokeHit(stroke, x, y, r) {
  const rr = r + stroke.size / 2;
  const [a, b, c, d] = stroke.bbox || computeBBox(stroke.points);
  if (x < a - rr || x > c + rr || y < b - rr || y > d + rr) return false;
  const p = stroke.points;
  if (p.length === 1) return Math.hypot(p[0][0] - x, p[0][1] - y) <= rr;
  for (let i = 1; i < p.length; i++) if (distToSeg(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= rr) return true;
  return false;
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function strokeInLasso(stroke, poly) {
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
