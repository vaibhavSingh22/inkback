// Reads simulated photos with known answers. node test/bench.mjs [shard] [shards] [cases per scenario]
import { SPECS, answers, page, photograph, jpeg, rng } from './fixtures.mjs';
import { read } from '../src/reader.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
const shard = +(process.argv[2] ?? 0), shards = +(process.argv[3] ?? 1), per = +(process.argv[4] ?? 6), only = process.argv[5] === 'all' ? '' : process.argv[5], from = +(process.argv[6] ?? 0); // `from` picks other random cases

const all = ['fill', 'tick', 'cross', 'slash'];
export const SCENARIOS = {
  everyday: { width: 2600, height: 1950, blur: 1 },
  ticks: { width: 2600, height: 1950, blur: 1, styles: ['tick'] },
  pencil: { width: 2600, height: 1950, blur: 1, pen: 'pencil' },
  redPen: { width: 2600, height: 1950, blur: 1, pen: 'red' },
  smallDots: { width: 2600, height: 1950, blur: 1, styles: ['dot'], pen: 'felt' },
  hardShadow: { width: 2600, height: 1950, blur: 1, shadow: [0.35, 0.6], light: 0.45 },
  steep: { width: 2600, height: 1950, blur: 1, tilt: 0.26 },
  bent: { width: 2600, height: 1950, blur: 1, curl: 2.4 },
  sideways: { width: 1950, height: 2600, blur: 1, turnBy: Math.PI / 2 },
  upsideDown: { width: 2600, height: 1950, blur: 1, turnBy: Math.PI },
  lowRes: { width: 1800, height: 1350, blur: 0.6 },
  outOfFocus: { width: 2600, height: 1950, blur: 2.6 },
  dimNoisy: { width: 2600, height: 1950, blur: 1, noise: 16, light: 0.6 },
  greyPrint: { width: 2600, height: 1950, blur: 1, grey: true },
  whiteDesk: { width: 2600, height: 1950, blur: 1, desk: [226, 224, 220] },
  farAway: { width: 4000, height: 3000, blur: 1, fill: 0.55 },
  folded: { width: 2600, height: 1950, blur: 1, fold: 2.2 },
  foldedShort: { width: 2600, height: 1950, blur: 1, fold: 2.2, sheet: 'short' },
  fitToPage: { width: 2600, height: 1950, blur: 1, shrink: 0.9 },
  blackDesk: { width: 2600, height: 1950, blur: 1, desk: [30, 30, 33] },
  clutter: { width: 2600, height: 1950, blur: 1, clutter: true },
};
// Things people leave around a page: phones, keys, dice, a pen across the bottom margin.
function litter(shot, r) {
  const c = createCanvas(shot.width, shot.height), x = c.getContext('2d'), im = x.createImageData(shot.width, shot.height); im.data.set(shot.data); x.putImageData(im, 0, 0);
  const cs = shot.corners, mid = [shot.width / 2, shot.height / 2], u = Math.hypot(cs[1][0] - cs[0][0], cs[1][1] - cs[0][1]) / 297, dark = () => { const v = r.range(12, 60); return `rgb(${v},${v},${v + 6})`; };
  for (let i = 0; i < 9; i++) { const a = r.range(0, 6.28), k = r.range(1.08, 1.3), e = cs[i % 4], f = cs[(i + 1) % 4], t = r(), p = [e[0] + (f[0] - e[0]) * t, e[1] + (f[1] - e[1]) * t].map((v, j) => mid[j] + (v - mid[j]) * k), s = r.range(3, 14) * u; x.save(); x.translate(...p); x.rotate(a); x.fillStyle = dark(); x.fillRect(-s / 2, -s / 2, s, s * r.pick([1, 1, 2])); x.restore(); }
  const [A, B] = [cs[3], cs[2]], at = (t, up) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - up * u]; x.strokeStyle = dark(); x.lineWidth = 7 * u; x.lineCap = 'round'; x.beginPath(); x.moveTo(...at(0.3, 2)); x.lineTo(...at(0.62, -4)); x.stroke();
  shot.data = x.getImageData(0, 0, c.width, c.height).data;
}
const names = Object.keys(SPECS), res = {};
let k = 0;
for (const [name, s] of Object.entries(SCENARIOS)) {
  if (only && !only.split(',').includes(name)) continue;
  for (let i = 0; i < per; i++, k++) {
    if (k % shards !== shard) continue;
    const seed = 1000 * Object.keys(SCENARIOS).indexOf(name) + from + i, r = rng(seed), spec = SPECS[s.sheet || names[i % names.length]];
    const filled = i % 3 === 2 ? Math.ceil(spec.days * 0.6) : spec.days, v = answers(spec, r, filled);
    const pg = await page(spec, v, { scale: 8, styles: s.styles || all, pen: s.pen || r.pick(['blue', 'black', 'felt']), rand: r });
    if (s.grey) for (let p = 0; p < pg.data.data.length; p += 4) { const d = pg.data.data; d[p] = d[p + 1] = d[p + 2] = 0.3 * d[p] + 0.59 * d[p + 1] + 0.11 * d[p + 2]; }
    if (s.shrink) { const c = createCanvas(pg.canvas.width, pg.canvas.height), x = c.getContext('2d'), k = s.shrink * r.range(0.96, 1.04), w = c.width * k, h = c.height * k; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(pg.canvas, (c.width - w) * r(), (c.height - h) * r(), w, h); pg.data = x.getImageData(0, 0, c.width, c.height); }
    const o = { ...s, seed, turn: (s.turnBy || 0) + r.range(-0.12, 0.12), tilt: (s.tilt || 0.08) * r.range(0.6, 1.2) * (r() < 0.5 ? -1 : 1), tiltX: r.range(-1, 1), curl: (s.curl || 0.9) * r.range(0.6, 1.3), lightAngle: r.range(0, 6.28), fill: (s.fill || 0.84) * r.range(0.94, 1.02) * (s.tilt ? 0.86 : 1) };
    if (s.shadow) o.shadow = { depth: r.range(...s.shadow), at: r.range(0.45, 0.95) };
    const shot = photograph(pg.data, 8, spec.paper, o); if (s.clutter) litter(shot, r);
    const ph = await jpeg(shot, 82);
    const R = (res[name] ||= { photos: 0, failed: 0, cells: 0, silent: 0, flagged: 0, needless: 0, ms: 0, why: [] });
    R.photos++; const t = performance.now(); let out;
    try { out = read(ph, { zoom: 0 }); } catch (e) { R.failed++; R.why.push(`${seed}:${e.code || e.message}`); mkdirSync('.tmp/fail', { recursive: true }); writeFileSync(`.tmp/fail/${name}-${seed}.jpg`, ph.buf); continue; }
    R.ms += performance.now() - t;
    spec.items.forEach((it, a) => v[a].forEach((want, d) => {
      R.cells++; const got = out.values[a][d], same = JSON.stringify(got) === JSON.stringify(want), asked = out.doubts.some((q) => q.item === a && q.day === d);
      if (!same && !asked) { R.silent++; if (R.why.length < 6) R.why.push(`${seed}:${it.name}@${d} ${want}→${got}`); } else if (!same) R.flagged++; else if (asked) R.needless++;
    }));
  }
}
if (process.argv[1].endsWith('bench.mjs')) console.log(JSON.stringify(res));
