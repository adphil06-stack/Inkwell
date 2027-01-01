// IndexedDB storage for notebooks, pages, folders and audio recordings.
const DB_NAME = 'inkwell';
const DB_VERSION = 1;
const STORES = ['folders', 'notebooks', 'pages', 'audio', 'meta'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: 'id' });
          if (name === 'pages' || name === 'audio') store.createIndex('notebookId', 'notebookId');
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(store, mode = 'readonly') {
  const db = await open();
  return db.transaction(store, mode).objectStore(store);
}

export const db = {
  async get(store, id) { return wrap((await tx(store)).get(id)); },
  async all(store) { return wrap((await tx(store)).getAll()); },
  async keys(store) { return wrap((await tx(store)).getAllKeys()); },
  async put(store, value) { return wrap((await tx(store, 'readwrite')).put(value)); },
  async del(store, id) { return wrap((await tx(store, 'readwrite')).delete(id)); },
  async byNotebook(store, notebookId) {
    const s = await tx(store);
    return wrap(s.index('notebookId').getAll(notebookId));
  },
  async clearAll() {
    const db = await open();
    const t = db.transaction(STORES, 'readwrite');
    STORES.forEach(s => t.objectStore(s).clear());
    return new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
  },
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Ask the browser not to evict our data (important for Home Screen apps on iPad).
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch (e) { /* ignore */ }
  return false;
}

// ---- Notebook helpers ----
export const PAGE_W = 1240;
export const PAGE_H = 1754;

export function newPage(notebookId, template = 'blank', paperColor = 'white', w = PAGE_W, h = PAGE_H) {
  return { id: uid(), notebookId, template, paperColor, width: w, height: h, strokes: [], texts: [], images: [], bg: null };
}

export async function createNotebook({ title, cover, template, paperColor, folderId = null, pages = null }) {
  const nb = {
    id: uid(), title: title || 'Untitled', cover: cover || '#e8a385', template, paperColor,
    folderId, created: Date.now(), updated: Date.now(), pageIds: [], thumb: null,
  };
  const list = pages || [newPage(nb.id, template, paperColor)];
  for (const p of list) { p.notebookId = nb.id; await db.put('pages', p); nb.pageIds.push(p.id); }
  await db.put('notebooks', nb);
  return nb;
}

export async function deleteNotebook(id) {
  // by key, in one go, without loading the pages or recordings
  const t = (await open()).transaction(['pages', 'audio', 'notebooks'], 'readwrite');
  for (const name of ['pages', 'audio']) {
    const s = t.objectStore(name);
    s.index('notebookId').getAllKeys(id).onsuccess = e => e.target.result.forEach(k => s.delete(k));
  }
  t.objectStore('notebooks').delete(id);
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
}

export async function duplicateNotebook(id) {
  const nb = await db.get('notebooks', id);
  const copy = { ...nb, id: uid(), title: nb.title + ' copy', created: Date.now(), updated: Date.now(), pageIds: [] };
  for (const pid of nb.pageIds) {
    const p = await db.get('pages', pid);
    if (!p) continue;
    const np = { ...p, id: uid(), notebookId: copy.id };
    await db.put('pages', np);
    copy.pageIds.push(np.id);
  }
  await db.put('notebooks', copy);
  return copy;
}

// ---- Backup / restore (everything in one JSON file) ----
function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}
async function dataURLToBlob(url) { return (await fetch(url)).blob(); }

export async function exportBackup() {
  const out = { app: 'inkwell', version: 1, exported: Date.now() };
  try { out.settings = JSON.parse(localStorage.getItem('inkwell.settings') || 'null'); } catch {}
  // One item at a time, so a big library never has to fit in memory all at once. Same file format as always.
  const parts = [JSON.stringify(out).slice(0, -1)];
  for (const s of ['folders', 'notebooks', 'pages', 'audio']) {
    parts.push(`,"${s}":[`);
    let first = true;
    for (const key of await db.keys(s)) {
      const r = await db.get(s, key);
      if (!r) continue;
      if (r.bg instanceof Blob) r.bg = { __blob: await blobToDataURL(r.bg) };
      if (r.blob instanceof Blob) r.blob = { __blob: await blobToDataURL(r.blob) };
      parts.push(new Blob([(first ? '' : ',') + JSON.stringify(r)]));
      first = false;
    }
    parts.push(']');
  }
  parts.push('}');
  return new Blob(parts, { type: 'application/json' });
}

export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'inkwell') throw new Error('Not an Inkwell backup file');
  for (const s of ['folders', 'notebooks', 'pages', 'audio']) {
    for (const r of data[s] || []) {
      if (r.bg && r.bg.__blob) r.bg = await dataURLToBlob(r.bg.__blob);
      if (r.blob && r.blob.__blob) r.blob = await dataURLToBlob(r.blob.__blob);
      await db.put(s, r);
    }
  }
  return { count: (data.notebooks || []).length, settings: data.settings || null };
}
