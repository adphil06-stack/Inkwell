// Import slideshows and images as notebook pages.
// PowerPoint (.pptx) slides are rendered in the browser, then saved as page backgrounds you can write on.
import { newPage, PAGE_W } from './db.js';
import { importPDF } from './export.js';

const scripts = new Map();
function loadScript(name) {
  if (!scripts.has(name)) {
    scripts.set(name, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/' + name, import.meta.url).href;
      s.onload = res;
      s.onerror = () => rej(new Error('Could not load ' + name));
      document.head.appendChild(s);
    }));
  }
  return scripts.get(name);
}

const ext = f => (f.name.split('.').pop() || '').toLowerCase();

export const IMPORT_ACCEPT = [
  '.pdf', 'application/pdf',
  '.pptx', '.ppsx', '.potx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt', '.key', '.odp',
  'image/*',
].join(',');

// Returns { pages, title } or throws an Error with a friendly message.
export async function importFile(file, onProgress = () => {}) {
  const e = ext(file);
  const title = file.name.replace(/\.[^.]+$/, '');
  if (e === 'pdf' || file.type === 'application/pdf') return { title, pages: await importPDF(file, onProgress) };
  if (['pptx', 'ppsx', 'potx', 'pptm'].includes(e)) return { title, pages: await importPPTX(file, onProgress) };
  if (file.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'heic', 'gif', 'webp'].includes(e)) return { title, pages: [await imagePage(file)] };
  if (e === 'key') throw new Error('Keynote files can\'t be opened directly. In Keynote, tap ••• → Export → PDF (best) or PowerPoint, then import that file.');
  if (e === 'ppt') throw new Error('Old .ppt files can\'t be opened. Open it in PowerPoint or Keynote and export it as PDF or .pptx, then import that.');
  if (e === 'odp') throw new Error('OpenDocument slides can\'t be opened directly. Export them as PDF or .pptx first.');
  throw new Error(`"${file.name}" isn't a supported file. Use PDF, PowerPoint (.pptx) or an image.`);
}

async function canvasToPage(canvas, quality = 0.88) {
  const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', quality));
  const h = Math.round(PAGE_W * canvas.height / canvas.width);
  const page = newPage(null, 'blank', 'white', PAGE_W, h);
  page.bg = blob;
  canvas.width = canvas.height = 0; // free memory
  return page;
}

async function imagePage(file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return canvasToPage(c);
}

export async function importPPTX(file, onProgress = () => {}) {
  onProgress(0, 0, 'Loading slides…');
  await Promise.all([loadScript('pptx-preview.umd.js'), loadScript('html2canvas-pro.min.js')]);
  const buf = await file.arrayBuffer();
  const W = 1600;

  // Render off to the side (behind the progress dialog) so html2canvas can capture each slide.
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;z-index:-1;pointer-events:none;opacity:1;`;
  document.body.appendChild(host);
  try {
    let viewer = window.pptxPreview.init(host, { width: W, mode: 'list' });
    let pptx;
    try { pptx = await viewer.load(buf); }
    catch (err) { throw new Error('This PowerPoint file could not be read. Try exporting it as PDF.'); }
    const ratio = pptx.height / pptx.width || 9 / 16;
    viewer.destroy && viewer.destroy();
    host.innerHTML = '';
    viewer = window.pptxPreview.init(host, { width: W, height: Math.round(W * ratio), mode: 'list' });
    await viewer.preview(buf);

    const slides = [...host.querySelectorAll('.pptx-preview-slide-wrapper')];
    if (!slides.length) throw new Error('No slides found in this file.');
    const pages = [];
    for (let i = 0; i < slides.length; i++) {
      onProgress(i + 1, slides.length);
      const el = slides[i];
      await waitForImages(el);
      await svgsToImages(el);
      const canvas = await window.html2canvas(el, {
        backgroundColor: '#ffffff', scale: 1.25, useCORS: true, logging: false,
        width: el.offsetWidth, height: el.offsetHeight, windowWidth: W,
      });
      pages.push(await canvasToPage(canvas));
    }
    viewer.destroy && viewer.destroy();
    return pages;
  } finally {
    host.remove();
  }
}

// Shapes are inline SVGs, which html2canvas draws badly. Swap each one for an <img> of the same SVG,
// which it handles reliably (the slide's photos already come through fine).
async function svgsToImages(root) {
  const jobs = [];
  for (const svg of [...root.querySelectorAll('svg')]) {
    const box = svg.parentElement;
    const w = box.offsetWidth, h = box.offsetHeight;
    if (!w || !h || !svg.childElementCount) continue;
    const pad = 6; // room for strokes drawn on the edge
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', w + pad * 2);
    clone.setAttribute('height', h + pad * 2);
    clone.setAttribute('viewBox', `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`);
    clone.removeAttribute('style');
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    img.style.cssText = `position:absolute;left:${-pad}px;top:${-pad}px;width:${w + pad * 2}px;height:${h + pad * 2}px;max-width:none;`;
    svg.replaceWith(img);
    jobs.push(img.decode().catch(() => {}));
  }
  await Promise.all(jobs);
}

function waitForImages(root) {
  const imgs = [...root.querySelectorAll('img')].filter(i => !i.complete);
  return Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 3000); })))
    .then(() => (document.fonts ? document.fonts.ready : null));
}
