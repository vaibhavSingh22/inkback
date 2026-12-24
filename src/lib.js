// Small shared helpers for the page.
import fonts from './gen/fonts.js';
import { FAMILY, fontCss } from './draw.js';
import workerCode from 'worker-code';

export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function toast(text, action, run) {
  const t = $('toast'); t.textContent = ''; const s = document.createElement('span'); s.textContent = text; t.append(s);
  if (action) { const b = document.createElement('button'); b.textContent = action; b.onclick = () => { t.hidden = true; run(); }; t.append(b); }
  t.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.hidden = true), action ? 9000 : 4000);
}

// ---- files out ----
const hosted = typeof window.claude?.use === 'function' ? Promise.resolve(window.claude.use('downloads')).catch(() => null) : null;
export async function save(filename, data, type) {
  if (hosted) {
    const d = await hosted;
    if (!d) { toast('Saving files isn’t available in this view. Open the page itself and try again.'); return false; }
    try { await d.save({ filename, data }); return true; } catch (e) {
      if (e.code !== 'declined') toast(e.code === 'rate_limited' ? 'One save at a time. Try again in a moment.' : 'The file could not be saved here. Try in a desktop browser.');
      return false;
    }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
export const fileName = (s, ext) => (s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Inkback') + '.' + ext;

// ---- what is kept in this browser ----
const open = () => new Promise((ok, no) => { const r = indexedDB.open('inkback', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export const EMPTY = { v: 1, trackers: {}, designs: {}, draft: null };
export const store = { state: structuredClone(EMPTY), works: true };
export async function load() {
  try {
    const db = await open();
    const got = await new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get('state'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    if (got?.v === 1) store.state = { ...structuredClone(EMPTY), ...got };
    db.close();
  } catch { store.works = false; }
}
let writing = Promise.resolve();
export function keep() {
  const copy = structuredClone(store.state);
  writing = writing.then(async () => {
    try { const db = await open(); await new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(copy, 'state'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); db.close(); store.works = true; } catch { store.works = false; }
  });
  return writing;
}

// ---- type ----
export const fontsReady = Promise.all(['regular', 'bold'].map(async (k) => {
  const f = new FontFace(FAMILY, `url(data:font/woff2;base64,${fonts[k].woff2})`, { weight: k === 'bold' ? '700' : '400' });
  document.fonts.add(await f.load());
})).catch(() => {});
// Letters the embedded typeface lacks are drawn by the browser and placed as pictures.
export function rasterText(op) {
  const scale = 14, c = document.createElement('canvas'), x = c.getContext('2d'), font = fontCss(op.size * scale, op.weight);
  x.font = font; c.width = Math.max(1, Math.ceil(x.measureText(op.s).width)); c.height = Math.ceil(op.size * scale * 1.5);
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.font = font; x.fillStyle = op.fill; x.textBaseline = 'alphabetic'; const ascent = op.size * scale * 1.1; x.fillText(op.s, 0, ascent);
  return { jpeg: c.toDataURL('image/jpeg', 0.95).split(',')[1], w: c.width, h: c.height, scale, ascent };
}

// ---- background worker ----
let worker, seq = 0; const waiting = new Map();
export function run(job, transfer = []) {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.ok(data); waiting.delete(data.id); };
    worker.onerror = (e) => { for (const w of waiting.values()) w.no(new Error(e.message || 'worker')); waiting.clear(); worker = null; };
  }
  const id = ++seq;
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ id, ...job }, transfer); });
}
export async function pixels(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 4000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const d = x.getImageData(0, 0, c.width, c.height); c.width = c.height = 0;
  return { data: d.data, width: d.width, height: d.height };
}
export function paint(canvas, { data, width, height }) { canvas.width = width; canvas.height = height; canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0); return canvas; }
