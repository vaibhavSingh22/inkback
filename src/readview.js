import { $, esc, store, keep, run, pixels, paint, toast, fontsReady, plural, today } from './lib.js';
import { layout, pack, parseQr, shortId, fmtDate, addDays } from './sheet.js';
import { sheetOps, toCanvas } from './draw.js';
import { rng, PENS, markStrokes, drawStrokes, marksFor } from './sim.js';
import { exampleMonths } from './example.js';
import { openTracker } from './dataview.js';

const WHY = {
  nothing: ['There is no Inkback sheet in this photo', 'Photograph the whole page, flat, with its black corner squares and square code showing.'],
  qr: ['The square code is too blurred or hidden to read', 'Move closer or hold steadier. If you made this sheet in this browser, you can also choose it below.'],
  corners: ['One of the four black corner squares is missing', 'Step back until all four are in the picture, and keep fingers and shadows’ edges off them.'],
  edges: ['Part of the page is covered or too creased to line up', 'Flatten the page and clear anything lying on it, then try again.'],
  image: ['That file couldn’t be opened as a picture', 'Use a JPEG or PNG. HEIC photos from an iPhone open in Safari but not in most other browsers.'],
  broken: ['Something went wrong while reading', 'Try another photo of the same page.'],
};
let R = null, queue = [], total = 0, hint = null;

export function expect(spec) { hint = spec; $('rd-msg').innerHTML = `<div class="err"><b>This is “${esc(spec.title)}”</b><span>Now add a photo of the whole page.</span></div>`; }
export function initRead() {
  const drop = $('rd-drop'), file = $('rd-file');
  file.onchange = () => { take([...file.files]); file.value = ''; };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]); };
  addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith('image/')); if (f.length && !$('view-read').hidden) take(f); });
  $('rd-sample').onclick = sample;
}
function take(files) { if (!files.length) return; queue = files; total = files.length; next(); }
async function next(known) {
  const f = queue[0]; if (!f) return;
  $('rd-review').hidden = true; $('rd-start').hidden = false; $('rd-msg').innerHTML = '<p>Reading…</p>';
  let img; try { img = await pixels(f); } catch { return fail('image'); }
  const w = img.width; let out; try { out = await run({ job: 'read', img, known: known || hint }, [img.data.buffer]); } catch { return fail('broken'); }
  if (!out.ok) return fail(out.code, w); queue.shift(); review(out);
}
function fail(code, width) {
  const [a, b] = WHY[code] || WHY.broken, designs = code === 'qr' ? Object.entries(store.state.designs) : [];
  $('rd-msg').innerHTML = `<div class="err"><b>${a}</b><span>${b}${width && width < 1100 ? ' This picture is also quite small. Chat apps often shrink photos, so use the original.' : ''}</span>${designs.length ? `<label class="f">Which sheet is it?<select id="rd-known"><option value="">Choose…</option>${designs.reverse().map(([k, s]) => `<option value="${esc(k)}">${esc(s.title)}, ${esc(fmtDate(s.start, { day: 'numeric', month: 'long', year: 'numeric' }))}</option>`).join('')}</select></label>` : ''}${queue.length > 1 ? '<p><button class="btn line" id="rd-skip">Skip to the next photo</button></p>' : ''}</div>`;
  if ($('rd-known')) $('rd-known').onchange = (e) => { const s = store.state.designs[e.target.value]; if (s) next(s); };
  if ($('rd-skip')) $('rd-skip').onclick = () => { queue.shift(); next(); };
}
async function sample() {
  $('rd-msg').innerHTML = '<p>Taking a sample photo…</p>'; await fontsReady;
  const { spec, values } = exampleMonths(today(), 1)[0], L = layout(spec), scale = 8, r = rng(5), c = document.createElement('canvas'); c.width = Math.round(L.w * scale); c.height = Math.round(L.h * scale);
  const s = { ...spec, title: 'How I felt (sample)', id: 0x5a3b1e }, x = c.getContext('2d', { willReadFrequently: true }); toCanvas(x, sheetOps(s), scale);
  marksFor(s, values).forEach(([mx, my, rr], i) => drawStrokes(x, markStrokes(r.pick(['fill', 'tick', 'cross']), mx, my, rr, r), i === 40 ? { ...PENS.pencil, alpha: 0.2, width: 0.4 } : PENS.black, scale));
  const day = 11, sc = L.rows.find((q) => q.item === 0 && q.sub === (values[0][day] >= 3 ? 4 : 0)); drawStrokes(x, markStrokes('cross', L.cols[day], sc.y, L.r, r), PENS.black, scale); // one day with two answers
  const g = x.getImageData(0, 0, c.width, c.height);
  try { const out = await run({ job: 'shoot', page: { data: g.data, width: g.width, height: g.height }, scale, paper: s.paper, camera: { width: 2200, height: 1600, seed: 8, turn: -0.06, tilt: 0.1, curl: 1.2, blur: 0.8, light: 0.35, noise: 5, fill: 0.92 } }, [g.data.buffer]); if (!out.ok) return fail(out.code); total = 1; queue = []; review(out); } catch { fail('broken'); }
}

// ---------- checking the reading ----------
const isOn = (it, v, sub) => (it.type === 'check' ? !!v : it.type === 'scale' ? v === it.levels - sub : !!v[sub]);
const dateOf = (d, o = { weekday: 'short', day: 'numeric', month: 'long' }) => fmtDate(addDays(R.spec.start, d), o);
function review(out) {
  const { spec } = out, id = shortId(spec.id), key = pack(spec), old = store.state.trackers[id]?.sheets[key];
  R = { ...out, L: layout(spec), id, key, raw: structuredClone(out.values), asks: out.doubts, old, answered: new Set(), at: [0, 0] };
  let changed = 0;
  if (old) spec.items.forEach((it, i) => { for (let d = 0; d < spec.days; d++) {
    // a correction made last time still stands if the camera saw the same thing again
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(old.values[i][d], old.raw[i][d]) && same(old.raw[i][d], R.raw[i][d])) { R.values[i][d] = structuredClone(old.values[i][d]); R.asks = R.asks.filter((q) => q.item !== i || q.day !== d); }
    if (!same(old.values[i][d], R.values[i][d])) changed++;
  } });
  $('rd-start').hidden = true; const box = $('rd-review'); box.hidden = false; hint = null; $('rd-msg').textContent = '';
  box.innerHTML = `<div class="head"><div><h1>${esc(spec.title)}</h1><p>${esc(dateOf(0, { day: 'numeric', month: 'long' }))} to ${esc(dateOf(spec.days - 1, { day: 'numeric', month: 'long', year: 'numeric' }))}${total > 1 ? `, photo ${total - queue.length} of ${total}` : ''}</p></div><div class="bar"><button class="btn pen" id="rv-save">${old ? 'Update this sheet' : 'Save these marks'}</button><button class="btn line" id="rv-drop">Discard</button></div></div>
  <div class="review"><div><div class="flatpage" tabindex="0" id="rv-stage" role="application" aria-label="Your page, straightened. Arrow keys move between boxes, space changes one."><div><canvas id="rv-page"></canvas><svg id="rv-over" viewBox="0 0 ${R.L.w} ${R.L.h}" aria-hidden="true"></svg></div></div><p class="small" style="margin-top:10px" id="rv-live" aria-live="polite">Your page, straightened. Ringed marks were read as filled. Tap any box to change it.</p></div>
  <div class="side"><div id="rv-asks"></div>${old ? `<p class="small">You saved this sheet before. ${changed ? `${plural(changed, 'answer')} will change.` : 'Nothing has changed since.'}</p>` : ''}${out.inkInNotes ? '<div class="notes"><h2>Your notes</h2><canvas id="rv-notes" style="width:100%"></canvas></div>' : ''}</div></div>`;
  paint($('rv-page'), out.flat); if (out.inkInNotes) paint($('rv-notes'), out.notes);
  asks(); over();
  $('rv-stage').querySelector('div').onclick = (e) => { const b = $('rv-over').getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * R.L.w, y = ((e.clientY - b.top) / b.height) * R.L.h; let best = null; R.L.rows.forEach((q, k) => R.L.cols.forEach((cx, d) => { const z = Math.hypot(cx - x, q.y - y); if (!best || z < best.z) best = { z, k, d }; })); if (best.z < R.L.pitchY) { R.at = [best.k, best.d]; flip(); } };
  $('rv-stage').onkeydown = (e) => {
    const m = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (m) { R.at = [Math.min(R.L.rows.length - 1, Math.max(0, R.at[0] + m[0])), Math.min(R.spec.days - 1, Math.max(0, R.at[1] + m[1]))]; R.keys = true; over(); tell(); e.preventDefault(); } else if (e.key === ' ' || e.key === 'Enter') { flip(); e.preventDefault(); }
  };
  $('rv-save').onclick = commit; $('rv-drop').onclick = () => { $('rd-review').hidden = true; $('rd-start').hidden = false; R = null; if (queue.length) next(); };
  scrollTo({ top: 0 });
}
function tell() { const q = R.L.rows[R.at[0]], it = R.spec.items[q.item], n = it.type === 'scale' ? ` ${it.levels - q.sub}` : it.type === 'multi' ? `, ${it.parts[q.sub]}` : ''; $('rv-live').textContent = `${it.name}${n}, ${dateOf(R.at[1])}: ${isOn(it, R.values[q.item][R.at[1]], q.sub) ? 'marked' : 'empty'}.`; }
function flip() {
  const q = R.L.rows[R.at[0]], d = R.at[1], it = R.spec.items[q.item], v = R.values[q.item];
  if (it.type === 'check') v[d] = !v[d]; else if (it.type === 'scale') v[d] = v[d] === it.levels - q.sub ? null : it.levels - q.sub; else v[d][q.sub] = !v[d][q.sub];
  R.answered.add(`${q.item}:${d}`); over(); asks(); tell();
}
function over() {
  const { L, spec, values } = R; let s = '';
  L.rows.forEach((q, k) => { for (let d = 0; d < spec.days; d++) if (isOn(spec.items[q.item], values[q.item][d], q.sub)) s += `<circle cx="${L.cols[d].toFixed(2)}" cy="${q.y.toFixed(2)}" r="${(L.r * 1.38).toFixed(2)}" fill="none" stroke="#e0195e" stroke-width=".55"/>`; });
  for (const a of open()) { const rows = L.rows.filter((q) => q.item === a.item), y = rows[0].y - L.pitchY / 2; s += `<rect x="${(L.cols[a.day] - L.pitchX / 2).toFixed(2)}" y="${y.toFixed(2)}" width="${L.pitchX.toFixed(2)}" height="${(rows.length * L.pitchY).toFixed(2)}" rx="1" fill="#f59e0b" fill-opacity=".2" stroke="#b45309" stroke-width=".6"/>`; }
  if (R.keys) { const q = L.rows[R.at[0]]; s += `<rect x="${L.cols[R.at[1]] - L.r * 1.6}" y="${q.y - L.r * 1.6}" width="${L.r * 3.2}" height="${L.r * 3.2}" fill="none" stroke="#1d3a9e" stroke-width=".8"/>`; }
  $('rv-over').innerHTML = s;
}
const open = () => R.asks.filter((a) => !R.answered.has(`${a.item}:${a.day}`));
function asks() {
  const left = open(), el = $('rv-asks'), marked = R.values.reduce((n, row, i) => n + row.filter((v) => (R.spec.items[i].type === 'multi' ? v.some(Boolean) : v)).length, 0);
  if (!R.asks.length) { el.innerHTML = `<h2>Every mark was clear</h2><p>${plural(marked, 'answer')} read. Have a look over the page, then save.</p>`; return; }
  el.innerHTML = `<h2>${left.length ? `Check ${plural(left.length, 'mark')}` : 'All checked'}</h2>` + R.asks.map((a, k) => {
    const it = R.spec.items[a.item], v = R.values[a.item][a.day], b = (on, val, label) => `<button data-a="${k}" data-v="${val}" aria-pressed="${on}">${esc(label)}</button>`;
    return `<div class="ask"><p><b>${esc(it.name)}, ${esc(dateOf(a.day))}</b><br><span class="small">${a.why === 'two' ? 'Two answers on one day. Which did you mean?' : 'Very faint. Is it a mark?'}</span></p><canvas data-crop="${k}"></canvas><div class="pick">${it.type === 'scale' ? Array.from({ length: it.levels }, (_, i) => b(v === i + 1, i + 1, i + 1)).join('') + b(v == null, 0, 'None') : it.type === 'check' ? b(!!v, 1, 'Yes') + b(!v, 0, 'No') : it.parts.map((p, i) => b(!!v[i], i, p)).join('')}</div></div>`;
  }).join('');
  el.querySelectorAll('[data-crop]').forEach((c) => {
    const a = R.asks[c.dataset.crop], z = R.flat.width / R.L.w, rows = R.L.rows.filter((q) => q.item === a.item), h = Math.max(rows.length * R.L.pitchY + 3, 11), w = h * 1.9, y = (rows[0].y + rows[rows.length - 1].y) / 2 - h / 2;
    c.width = w * z * 1.5; c.height = h * z * 1.5; const x = c.getContext('2d'); x.drawImage($('rv-page'), (R.L.cols[a.day] - w / 2) * z, y * z, w * z, h * z, 0, 0, c.width, c.height);
    x.strokeStyle = '#b45309'; x.lineWidth = 3; x.strokeRect(c.width / 2 - (R.L.pitchX * z * 1.5) / 2, 2, R.L.pitchX * z * 1.5, c.height - 4);
  });
  el.onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; const a = R.asks[b.dataset.a], it = R.spec.items[a.item], v = +b.dataset.v, row = R.values[a.item]; if (it.type === 'scale') row[a.day] = v || null; else if (it.type === 'check') row[a.day] = !!v; else row[a.day][v] = !row[a.day][v]; R.answered.add(`${a.item}:${a.day}`); const sel = `[data-a="${b.dataset.a}"][data-v="${b.dataset.v}"]`; asks(); over(); el.querySelector(sel)?.focus(); };
}
async function commit() {
  const t = (store.state.trackers[R.id] ||= { id: R.spec.id, title: R.spec.title, sheets: {} }); t.title = R.spec.title;
  t.sheets[R.key] = { spec: R.spec, values: R.values, raw: R.raw, notes: R.inkInNotes ? { jpeg: $('rv-notes').toDataURL('image/jpeg', 0.72), w: R.notes.width, h: R.notes.height } : null, read: Date.now() };
  store.state.designs[R.key] = R.spec; await keep();
  toast(store.works ? 'Saved in this browser.' : 'This browser won’t keep data after you close the page. Export it from Your data.');
  const id = R.id; $('rd-review').hidden = true; $('rd-start').hidden = false; $('rd-review').innerHTML = ''; R = null;
  if (queue.length) next(); else { openTracker(id); location.hash = 'data'; }
}
export { parseQr };
