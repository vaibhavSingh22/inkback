// Runs away from the page so that nothing freezes while a photo is read.
import { read, flatten } from './reader.js';
import { photograph } from './sim.js';

export function handle({ job, img, page, scale, paper, camera, known }) {
  const photo = job === 'shoot' ? photograph(page, scale, paper, camera) : img;
  const out = job === 'shoot' ? { photo: { data: photo.data, width: photo.width, height: photo.height } } : {};
  try {
    const r = read(photo, { known }), L = r.layout, N = L.notes, k = photo.width / r.work.width, cells = {};
    for (const c of r.cells) (cells[c.row.item] ||= {})[`${c.row.sub}:${c.day}`] = r.map(L.cols[c.day], c.row.y).map((v) => v * k);
    Object.assign(out, {
      ok: true, spec: r.spec, values: r.values, doubts: r.doubts, quality: r.quality, flat: r.flat, cells,
      ring: L.r * r.quality.pxPerMm * k, notes: whiten(flatten(r.work, r.map, L, 7, N)), inkInNotes: notesInk(flatten(r.work, r.map, L, 3, N)),
    });
  } catch (e) { Object.assign(out, { ok: false, code: e.code || 'broken', message: e.message }); }
  return out;
}
// Evens out the light, so that notes read like a scan and don't print as a grey slab.
function whiten(img) {
  const { data, width: w, height: h } = img, gx = 24, gy = Math.max(2, Math.round((gx * h) / w)), grid = [];
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const v = [[], [], []], x0 = Math.floor((i * w) / gx), x1 = Math.floor(((i + 1) * w) / gx), y0 = Math.floor((j * h) / gy), y1 = Math.floor(((j + 1) * h) / gy);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) for (let c = 0; c < 3; c++) v[c].push(data[(y * w + x) * 4 + c]);
    grid.push(v.map((a) => Math.max(40, a.sort((p, q) => p - q)[Math.floor(a.length * 0.8)] || 255)));
  }
  const at = (n, m) => Math.max(0, Math.min(m - 1, n));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = ((x + 0.5) / w) * gx - 0.5, b = ((y + 0.5) / h) * gy - 0.5, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, z = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) { const g = (p, q) => grid[at(q, gy) * gx + at(p, gx)][c]; data[z + c] = (data[z + c] * 252) / ((g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t); }
  }
  return img;
}
// Is anything written in the notes box, or is it only ruled lines?
function notesInk({ data, width, height }) {
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (((i >> 2) % width) > width * 0.09 && Math.min(data[i], data[i + 1], data[i + 2]) < 105) n++;
  return n / (width * height) > 0.0012;
}
if (typeof self !== 'undefined' && typeof document === 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = ({ data: { id, ...job } }) => {
    const out = handle(job);
    self.postMessage({ id, ...out }, [out.photo, out.flat, out.notes].filter(Boolean).map((i) => i.data.buffer));
  };
}
