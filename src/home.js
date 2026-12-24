import { $, esc, run, paint, fontsReady, plural, today } from './lib.js';
import { layout, addDays, PAPER, daysInMonth } from './sheet.js';
import { sheetOps, toSvg, toCanvas } from './draw.js';
import { rng, PENS, markStrokes, drawStrokes, marksFor } from './sim.js';
import { TEMPLATES, tidy } from './templates.js';
import { series } from './insights.js';
import { strip, figure, SCREEN } from './charts.js';
import { startFrom } from './make.js';

const pick = (k) => TEMPLATES[0].items[k];
const spec = tidy({ id: 0x1dea, paper: 'a4', title: 'How I felt', start: addDays(today(), -9), days: 14, items: [pick(0), pick(2), pick(3), pick(4), pick(5)] });
const L = layout(spec), seed = [
  [2, 2, 4, 3, 2, 1, 2, 5, 4], [3, 2, 1, 2, 3, 3, 1, 1, 2],
  [[1, 1], [1, 1], [1, 0], [1, 1], [1, 1], [1, 1], [1, 0], [0, 1], [1, 1]], [1, 0, 0, 1, 1, 1, 0, 0, 1], [0, 1, 1, 0, 0, 0, 1, 1, 0]];
const rest = [[3, 2, 2, 1, 2], [2, 3, 3, 3, 2], [[1, 1], [1, 1], [0, 1], [1, 1], [1, 1]], [0, 1, 1, 1, 0], [1, 0, 0, 0, 1]];
const rand = rng(12), styles = ['fill', 'fill', 'tick', 'cross'];
let strokes = [], history = [];
const cellAt = (x, y) => {
  let best = null;
  L.rows.forEach((q, k) => L.cols.forEach((cx, day) => { const d = Math.hypot((cx - x) * (L.pitchY / L.pitchX) * 1.4, q.y - y); if (!best || d < best.d) best = { d, item: q.item, sub: q.sub, day, x: cx, y: q.y, k }; }));
  return best.d < L.pitchY * 0.75 ? best : null;
};
const mark = (c, style = rand.pick(styles)) => ({ cell: c, lines: markStrokes(style, c.x, c.y, L.r, rand) });
function put(values, offset) {
  const full = spec.items.map((it, i) => Array.from({ length: spec.days }, (_, d) => values[i][d - offset] ?? (it.type === 'scale' ? null : it.type === 'check' ? false : [0, 0])));
  for (const [x, y] of marksFor(spec, full)) { const c = cellAt(x, y); if (!strokes.some((s) => s.cell && s.cell.day === c.day && s.cell.item === c.item && (spec.items[c.item].type === 'scale' || s.cell.sub === c.sub))) strokes.push(mark(c)); }
}
function ink() {
  const c = $('demo-ink'), w = $('demo-paper').clientWidth, k = Math.min(3, devicePixelRatio || 1); if (!w) return;
  c.width = w * k; c.height = (w * k * L.h) / L.w; const x = c.getContext('2d');
  for (const s of strokes) drawStrokes(x, s.lines, PENS.blue, c.width / L.w);
}
const remember = () => { history.push([...strokes]); if (history.length > 60) history.shift(); $('demo-undo').disabled = false; };

function tap(x, y) {
  const c = cellAt(x, y); if (!c) return; remember();
  const same = strokes.findIndex((s) => s.cell && s.cell.item === c.item && s.cell.day === c.day && s.cell.sub === c.sub);
  if (same >= 0) strokes = strokes.filter((_, i) => i !== same);
  else { if (spec.items[c.item].type === 'scale') strokes = strokes.filter((s) => !(s.cell && s.cell.item === c.item && s.cell.day === c.day)); strokes.push(mark(c)); }
  ink();
}
export function initHome() {
  $('demo-sheet').innerHTML = toSvg(sheetOps(spec), L.w, L.h, 'Sample sheet: How I felt, two weeks');
  put(seed, 0); ink(); new ResizeObserver(ink).observe($('demo-paper')); $('demo-undo').disabled = true;
  const c = $('demo-ink'), at = (e) => { const b = c.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * L.w, ((e.clientY - b.top) / b.height) * L.h]; };
  let line = null;
  c.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' || e.button) return; c.setPointerCapture(e.pointerId); line = [at(e)]; });
  c.addEventListener('pointermove', (e) => { if (!line) return; const p = at(e), q = line[line.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.35) return; line.push(p); const x = c.getContext('2d'); drawStrokes(x, [[q, p]], { ...PENS.blue, alpha: 1 }, c.width / L.w); });
  c.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return; if (!line) return;
    const [a] = line, far = Math.max(...line.map((p) => Math.hypot(p[0] - a[0], p[1] - a[1])));
    if (far < 1.1) tap(...a); else { remember(); strokes.push({ cell: null, lines: [line] }); ink(); } line = null;
  });
  c.addEventListener('pointercancel', () => { line = null; ink(); });
  let touched = 0; c.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touched = Date.now(); });
  c.addEventListener('click', (e) => { if (Date.now() - touched < 900) { touched = 0; tap(...at(e)); } });
  $('demo-undo').onclick = () => { if (history.length) strokes = history.pop(); $('demo-undo').disabled = !history.length; ink(); };
  $('demo-fill').onclick = () => { remember(); put(rest, 9); ink(); };
  $('demo-shoot').onclick = shoot;
  $('demo-back').onclick = () => { show(false); $('demo-status').textContent = ''; };
  gallery();
}
const show = (photo) => {
  $('demo-paper').hidden = photo; $('demo-photo').hidden = !photo; $('demo-back').hidden = !photo; $('demo-result').hidden = !photo;
  for (const id of ['demo-shoot', 'demo-fill', 'demo-undo']) $(id).hidden = photo;
  $('demo-cue').textContent = photo ? 'A simulated photo of your page. Every ringed mark was found by the real reader.' : 'This sheet is live. Tap a box or scribble on it, then photograph it.';
  if (!photo) ink();
};
let shots = 0;
async function shoot() {
  const b = $('demo-shoot'); b.disabled = true; $('demo-status').textContent = 'Reading…';
  try {
    await fontsReady; const scale = 6.5, c = document.createElement('canvas'); c.width = Math.round(L.w * scale); c.height = Math.round(L.h * scale); const x = c.getContext('2d', { willReadFrequently: true });
    toCanvas(x, sheetOps(spec), scale); for (const s of strokes) drawStrokes(x, s.lines, PENS.blue, scale);
    const page = x.getImageData(0, 0, c.width, c.height), n = ++shots, t = performance.now();
    const out = await run({ job: 'shoot', page: { data: page.data, width: page.width, height: page.height }, scale, paper: spec.paper, camera: { width: 1640, height: 1180, seed: n + 3, turn: n % 2 ? -0.045 : 0.05, tilt: n % 2 ? 0.09 : -0.08, tiltX: 0.7, curl: 1, blur: 0.7, noise: 4, light: 0.3, fill: 0.93, lightAngle: 0.7 + n } }, [page.data.buffer]);
    if (!out.ok) throw new Error(out.message);
    paint($('demo-photo'), out.photo); rings($('demo-photo'), out); show(true); result(out, performance.now() - t);
  } catch { $('demo-status').textContent = 'That one could not be read. Undo any ink over the black squares and try again.'; }
  b.disabled = false;
}
export function rings(canvas, out) {
  const x = canvas.getContext('2d'); x.lineWidth = Math.max(2, out.ring * 0.2); x.strokeStyle = '#e0195e';
  layout(out.spec).rows.forEach((q) => { for (let d = 0; d < out.spec.days; d++) { const it = out.spec.items[q.item], v = out.values[q.item][d]; if (!(it.type === 'check' ? v : it.type === 'scale' ? v === it.levels - q.sub : v[q.sub])) continue; const [cx, cy] = out.cells[q.item][`${q.sub}:${d}`]; x.beginPath(); x.arc(cx, cy, out.ring * 1.55, 0, 7); x.stroke(); } });
}
function result(out, ms) {
  const el = $('demo-result'), data = series([out]), dates = data.dates;
  el.innerHTML = `<div class="card"><div class="head" style="margin-bottom:12px"><h2>${plural(data.recorded, 'day')} off the paper</h2><p class="small" style="color:var(--soft)">Found and read in ${(ms / 1000).toFixed(1)} seconds, in this page.${out.doubts.length ? ` It would ask you about ${plural(out.doubts.length, 'unclear mark')}.` : ''}</p></div><div class="two" style="margin-top:0" id="demo-strips"></div></div>`;
  const box = $('demo-strips'), w = Math.max(240, box.clientWidth > 740 ? (box.clientWidth - 56) / 2 : box.clientWidth);
  box.innerHTML = data.items.map((S) => { const s = strip(S, dates, w, 1, SCREEN); return `<div class="strip"><header><h3>${esc(S.name)}</h3><span>${figure(S, dates)}</span></header>${toSvg(s.ops, w, s.h, `${S.name}: ${figure(S, dates)}`)}</div>`; }).join('')
    + (out.inkInNotes ? '<div class="strip notes"><h3>Notes, kept as a picture</h3><canvas id="demo-notes" style="width:100%"></canvas></div>' : '');
  if (out.inkInNotes) paint($('demo-notes'), out.notes);
  $('demo-status').textContent = 'Scroll down for the charts.';
}
function gallery() {
  const [y, m] = today().split('-').map(Number), start = `${today().slice(0, 8)}01`, days = daysInMonth(y, m);
  $('gallery').innerHTML = TEMPLATES.slice(0, 6).map((t) => { const s = tidy({ id: 1, paper: 'a4', start, days, title: t.title, items: t.items }); return `<button data-t="${t.key}"><div class="paper">${toSvg(sheetOps(s), PAPER.a4.w, PAPER.a4.h, 'Preview')}</div><b>${esc(t.title)}</b><span>${esc(t.about)}</span></button>`; }).join('');
  $('gallery').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { startFrom(b.dataset.t); location.hash = 'make'; } };
}
