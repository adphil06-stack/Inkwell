// Handwriting cleanup ("Clean up handwriting" in Settings).
// It doesn't redraw letters — it tidies the layout of what you wrote:
//   • groups strokes into lines and words,
//   • lines words up on a common baseline (straightens drifting / bouncing words),
//   • evens out word size,
//   • evens out the gaps between words (big gaps such as columns are kept),
//   • lightly smooths shaky strokes.
// Drawings, long underlines, shapes, highlighter and tilt shading are left alone.

const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function metrics(s) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const ys = [];
  for (const [x, y] of s.points) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; ys.push(y); }
  ys.sort((a, b) => a - b);
  return { s, x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cy: (pct(ys, 0.2) + pct(ys, 0.8)) / 2 };
}

const isWriting = s => s.tool === 'pen' && !s.crisp && s.points.length >= 2 && !(s.reach && s.reach > s.size * 2.2);

// Returns Map(stroke -> new points, same length) for the lines that should change.
// onlyIds: if given, only lines containing one of these strokes are cleaned (used after a pause).
export function planCleanup(strokes, onlyIds = null) {
  const out = new Map();
  const cand = strokes.filter(isWriting).map(metrics);
  const H = median(cand.filter(m => m.h > 4).map(m => m.h));        // typical letter-stroke height
  if (!H || cand.length < 2) return out;
  // Drawings, long underlines and big marks stay as they are.
  const core = cand.filter(m => m.h <= 2.6 * H && m.w <= 7 * H);

  // ---- lines: follow each line left to right, so a line that drifts up or down stays one line ----
  core.sort((a, b) => a.x0 - b.x0);
  let lines = [];
  for (const m of core) {
    let best = null, bestD = Infinity;
    for (const l of lines) {
      const near = l.items.reduce((acc, i) => (acc && acc.x1 > i.x1 ? acc : i), null);   // rightmost so far
      if (m.x0 - near.x1 > 8 * H) continue;
      const d = Math.abs(near.cy - m.cy);
      if (d < bestD) { bestD = d; best = l; }
    }
    if (best && bestD <= 0.9 * H) { best.items.push(m); best.cy = median(best.items.map(i => i.cy)); }
    else lines.push({ cy: m.cy, items: [m] });
  }
  // dots, dashes and accents that formed a "line" of their own join the line just below them
  lines.sort((a, b) => a.cy - b.cy);
  for (const l of [...lines]) {
    if (l.items.every(i => i.h < 0.45 * H && i.w < 1.2 * H)) {
      const below = lines.find(o => o !== l && o.cy > l.cy && o.cy - l.cy < 1.3 * H);
      if (below) { below.items.push(...l.items); lines = lines.filter(o => o !== l); }
    }
  }

  for (const line of lines) {
    if (onlyIds && !line.items.some(i => onlyIds.has(i.s.id))) continue;
    if (line.items.length < 2) continue;

    // ---- words: strokes whose horizontal extents are close together ----
    line.items.sort((a, b) => a.x0 - b.x0);
    const words = [];
    for (const m of line.items) {
      const w = words[words.length - 1];
      if (w && m.x0 <= w.x1 + 0.5 * H) { w.items.push(m); w.x1 = Math.max(w.x1, m.x1); }
      else words.push({ items: [m], x0: m.x0, x1: m.x1 });
    }
    for (const w of words) {
      const ys = w.items.flatMap(i => i.s.points.map(p => p[1])).sort((a, b) => a - b);
      w.base = pct(ys, 0.82);                // baseline (most points sit above it; descenders are few)
      w.top = pct(ys, 0.18);
      w.body = Math.max(1, w.base - w.top);
      w.tiny = w.items.every(i => i.h < 0.45 * H) && (w.x1 - w.x0) < 0.8 * H;   // punctuation
    }
    const real = words.filter(w => !w.tiny);
    if (!real.length) continue;
    // the line's baseline: where the first words sit (robust to one stray word), then held level
    const firsts = real.slice(0, Math.min(3, real.length));
    const base = median(firsts.map(w => w.base));
    const body = median(real.map(w => w.body));
    const gaps = [];
    for (let i = 1; i < words.length; i++) { const g = words[i].x0 - words[i - 1].x1; if (g < 2.5 * H) gaps.push(g); }
    const gap = clamp(median(gaps) || 0.6 * H, 0.4 * H, 1.1 * H);

    // ---- lay the words out again ----
    let cursor = null, prevOrigX1 = null;
    for (const w of words) {
      const k0 = w.tiny ? 1 : clamp(body / w.body, 0.8, 1.25);
      const k = 1 + 0.6 * (k0 - 1);                                   // gentle: 60% of the way to even size
      const dy = clamp(base - w.base, -2.5 * H, 2.5 * H);
      let nx0 = w.x0;
      if (cursor !== null) {
        const origGap = w.x0 - prevOrigX1;
        nx0 = origGap > 2.5 * H ? Math.max(w.x0, cursor + gap) : cursor + (w.tiny ? Math.min(origGap, 0.25 * H) : gap);
      }
      const newBase = w.base + dy;
      for (const m of w.items) {
        const pts = m.s.points.map(([x, y, ...rest]) => [nx0 + (x - w.x0) * k, newBase + (y - w.base) * k, ...rest]);
        out.set(m.s, m.s.tidy ? pts : smooth(pts));   // smooth each stroke only once
      }
      cursor = nx0 + (w.x1 - w.x0) * k;
      prevOrigX1 = w.x1;
    }
  }
  // drop changes too small to notice
  for (const [s, pts] of out) {
    if (!s.tidy) continue;                         // first pass always counts (it marks the stroke tidy)
    let d = 0;
    for (let i = 0; i < pts.length; i++) d = Math.max(d, Math.abs(pts[i][0] - s.points[i][0]), Math.abs(pts[i][1] - s.points[i][1]));
    if (d < 0.6) out.delete(s);
  }
  return out;
}

// Light smoothing: a 1-2-1 average on inner points (endpoints and pressure/tilt are kept).
function smooth(pts) {
  if (pts.length < 4) return pts;
  return pts.map((p, i) => {
    if (i === 0 || i === pts.length - 1) return p;
    const a = pts[i - 1], b = pts[i + 1];
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, ...p.slice(2)];
  });
}
