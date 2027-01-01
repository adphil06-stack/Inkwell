// Rendering pages to images, PDF import (annotate PDFs) and PDF export.
import { drawTemplate, drawContent, drawTexts, loadImage, drawRotatedImage, forgetImage } from './ink.js';
import { newPage, PAGE_W } from './db.js';

const bgUrls = new Map();
export function bgURL(page) {
  if (!page.bg) return null;
  let url = bgUrls.get(page.bg);
  if (!url) { url = URL.createObjectURL(page.bg); bgUrls.set(page.bg, url); }
  return url;
}

// Free a page's decoded background and pictures once it's off screen. Anything the page `keep` also uses stays.
export function releasePage(page, keep = null) {
  const keepSrc = new Set(keep ? (keep.images || []).map(i => i.src) : []);
  if (page.bg && bgUrls.has(page.bg) && !(keep && keep.bg === page.bg)) {
    const url = bgUrls.get(page.bg);
    bgUrls.delete(page.bg);
    forgetImage(url);
    setTimeout(() => URL.revokeObjectURL(url), 3000);   // anything still drawing it finishes first
  }
  for (const im of page.images || []) if (!keepSrc.has(im.src)) forgetImage(im.src);
}

function whenLoaded(img) {
  if (img.complete && img.naturalWidth) return Promise.resolve();
  return new Promise(res => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); });
}

// Draw everything (paper, PDF background, images, ink, text) for one page.
export async function renderPageCanvas(page, width) {
  const scale = width / page.width;
  const c = document.createElement('canvas');
  c.width = Math.round(page.width * scale);
  c.height = Math.round(page.height * scale);
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  drawTemplate(ctx, page);
  const url = bgURL(page);
  if (url) { const img = loadImage(url); await whenLoaded(img); if (img.naturalWidth) drawRotatedImage(ctx, img, 0, 0, page.width, page.height, page.bgRot || 0); }
  await Promise.all((page.images || []).map(im => whenLoaded(loadImage(im.src))));
  drawContent(ctx, page);
  drawTexts(ctx, page);
  return c;
}

let pdfjsPromise = null;
function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('../vendor/pdf.min.mjs').then(lib => {
      lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
      return lib;
    });
  }
  return pdfjsPromise;
}

// Turn each page of a PDF into a notebook page with the PDF as its background.
export async function importPDF(file, onProgress = () => {}) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress(i, doc.numPages);
    const p = await doc.getPage(i);
    const vp1 = p.getViewport({ scale: 1 });
    const pageW = PAGE_W, pageH = Math.round(PAGE_W * vp1.height / vp1.width);
    const renderScale = (pageW * 1.6) / vp1.width; // render sharper than page units
    const vp = p.getViewport({ scale: renderScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await p.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.88));
    canvas.width = canvas.height = 0; // free memory on iPad
    const page = newPage(null, 'blank', 'white', pageW, pageH);
    page.bg = blob;
    pages.push(page);
    p.cleanup();
  }
  await doc.destroy();          // the PDF itself isn't needed any more
  return pages;
}

let jspdfPromise = null;
function loadJsPDF() {
  if (!jspdfPromise) {
    jspdfPromise = new Promise((res, rej) => {
      if (window.jspdf) return res(window.jspdf);
      const s = document.createElement('script');
      s.src = new URL('../vendor/jspdf.umd.min.js', import.meta.url).href;
      s.onload = () => res(window.jspdf);
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  return jspdfPromise;
}

// pages: an array, or { count, get(i), keep } to load one page at a time (the whole notebook is never in memory).
export async function exportPDF(pages, onProgress = () => {}) {
  const { jsPDF } = await loadJsPDF();
  const count = Array.isArray(pages) ? pages.length : pages.count;
  const keep = Array.isArray(pages) ? null : pages.keep;
  let pdf = null;
  for (let i = 0; i < count; i++) {
    onProgress(i + 1, count);
    const page = Array.isArray(pages) ? pages[i] : await pages.get(i);
    const wPt = 595.28, hPt = wPt * page.height / page.width;
    const orient = hPt >= wPt ? 'p' : 'l';
    if (!pdf) pdf = new jsPDF({ orientation: orient, unit: 'pt', format: [wPt, hPt], compress: true });
    else pdf.addPage([wPt, hPt], orient);
    const c = await renderPageCanvas(page, 1654);
    pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, wPt, hPt, undefined, 'FAST');
    c.width = c.height = 0;
    if (!keep || keep.id !== page.id) releasePage(page, keep);
  }
  return pdf.output('blob');
}

// Use the iPad share sheet when possible (Save to Files, AirDrop, etc), else download.
export async function shareOrDownload(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
