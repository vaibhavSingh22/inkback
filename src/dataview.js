import { $, esc, store, keep, save, fileName, toast, rasterText, plural, today } from './lib.js';
import { PAPER, addDays, fmtDate, shortId, capacity, pack } from './sheet.js';
import { toSvg } from './draw.js';
import { makePdf } from './pdf.js';
import { series, patterns, sentence, toCsv, MIN_DAYS } from './insights.js';
import { strip, figure, valueText, SCREEN } from './charts.js';
import { summaryPages } from './summary.js';
import { exampleMonths } from './example.js';
import { continueFrom } from './make.js';

let current = null, span = '3', table = false, view = null;
export function openTracker(id) { current = id; }
const example = () => { const list = exampleMonths(today()); return { id: list[0].spec.id, title: 'How I felt', example: true, sheets: Object.fromEntries(list.map((s) => [pack(s.spec), { ...s, notes: null }])) }; };

export function drawData() {
  const all = Object.entries(store.state.trackers), t = all.length ? store.state.trackers[current] || all.sort((a, b) => Math.max(...Object.values(b[1].sheets).map((s) => s.read)) - Math.max(...Object.values(a[1].sheets).map((s) => s.read)))[0][1] : example();
  const id = shortId(t.id), sheets = Object.values(t.sheets), data = series(sheets), days = data.dates.filter(data.isRecorded), last = days[days.length - 1] || data.dates[data.dates.length - 1];
  let from = days[0] || data.dates[0]; if (span !== 'all') { const f = addDays(last, -(span === '1' ? 30 : 91)); if (f > from) from = f; }
  const dates = []; for (let d = from; d <= last && dates.length < 3000; d = addDays(d, 1)) dates.push(d);
  const part = { ...data, dates }, pat = patterns(part), rec = dates.filter(data.isRecorded).length, notes = sheets.filter((s) => s.notes).sort((a, b) => (a.spec.start < b.spec.start ? 1 : -1));
  view = { t, sheets, data: part, dates, pat, notes, full: data };
  $('data').innerHTML = `${t.example ? '<p class="example"><b>This is an example.</b> Three made-up months, so you can see what a tracker turns into. It goes away when you save your first sheet.</p>' : ''}
  <div class="head"><div><h1>${esc(t.title)}</h1><p>${esc(fmtDate(dates[0], { day: 'numeric', month: 'long' }))} to ${esc(fmtDate(last, { day: 'numeric', month: 'long', year: 'numeric' }))}, recorded on ${rec} of ${plural(dates.length, 'day')}</p></div>
  <div class="row">${all.length > 1 ? `<label class="f">Tracker<select id="dt-which">${all.map(([k, v]) => `<option value="${k}" ${k === id ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}</select></label>` : ''}<label class="f">Show<select id="dt-span"><option value="1">Last month</option><option value="3">Last 3 months</option><option value="all">Everything</option></select></label></div></div>
  <div class="cols"><div id="dt-strips"></div><div class="stack">
    <div><h2>Things that went together</h2>${pat.tested === 0 ? `<p>Needs a scale, at least ${MIN_DAYS} recorded days, and a few days of each kind to compare.</p>` : pat.found.length ? pat.found.map(card).join('') : `<p>Nothing stood out from chance across ${plural(pat.tested, 'comparison')}. That is worth knowing too.</p>`}${pat.found.length ? `<p class="small">From ${plural(pat.tested, 'comparison')}. These are patterns in one person’s marks, not proof that one thing causes another.</p>` : ''}</div>
    ${notes.length ? `<div class="notes"><h2>Your notes</h2>${notes.slice(0, 6).map((s) => `<p class="small">${esc(fmtDate(s.spec.start, { month: 'long', year: 'numeric' }))}<img alt="Handwritten notes from this sheet" src="${s.notes.jpeg}"></p>`).join('')}</div>` : ''}
    <div><h2>Take it with you</h2><div class="bar"><button class="btn pen" id="dt-pdf">One-page summary</button><button class="btn line" id="dt-csv">Spreadsheet file</button><button class="btn line" id="dt-next">Print the next sheet</button></div>
    <div class="bar" style="margin-top:22px"><button class="btn line" id="dt-table">${table ? 'Hide' : 'Show'} the numbers</button>${t.example ? '' : '<button class="btn line" id="dt-backup">Back up everything</button>'}<label class="btn line" for="dt-restore">Restore a backup</label><input class="hide" type="file" id="dt-restore" accept=".json,application/json">${t.example ? '' : '<button class="btn line danger" id="dt-delete">Delete this tracker</button>'}</div><p class="small" style="margin-top:12px">${store.works ? 'Kept in this browser only. Clearing your browser’s site data removes it, so keep a backup.' : 'This browser isn’t letting the page keep data. Export before you close it.'}</p></div>
  </div></div><div id="dt-numbers"></div>`;
  draw(); if (table) numbers(); $('dt-span').value = span;
  $('dt-span').onchange = (e) => { span = e.target.value; drawData(); $('dt-span').focus(); };
  if ($('dt-which')) $('dt-which').onchange = (e) => { current = e.target.value; drawData(); $('dt-which').focus(); };
  $('dt-csv').onclick = () => save(fileName(t.title, 'csv'), '\ufeff' + toCsv(view.full), 'text/csv');
  $('dt-pdf').onclick = pdf; $('dt-table').onclick = () => { table = !table; drawData(); if (table) $('dt-numbers').scrollIntoView({ block: 'nearest' }); };
  $('dt-next').onclick = () => { continueFrom(sheets.map((s) => s.spec).sort((a, b) => (a.start < b.start ? 1 : -1))[0]); location.hash = 'make'; };
  if ($('dt-backup')) $('dt-backup').onclick = () => save(fileName(`Inkback backup ${today()}`, 'json'), JSON.stringify({ app: 'inkback', v: 1, trackers: store.state.trackers, designs: store.state.designs }), 'application/json');
  $('dt-restore').onchange = restore;
  if ($('dt-delete')) $('dt-delete').onclick = () => { const gone = store.state.trackers[id]; delete store.state.trackers[id]; current = null; keep(); drawData(); toast(`Deleted ${gone.title}.`, 'Undo', () => { store.state.trackers[id] = gone; current = id; keep(); drawData(); }); };
}
function card(p) {
  const s = sentence(p), bar = (r, o) => `<span>${esc(r.label)} <small>(${plural(r.n, 'day')})</small></span><b>${r.value.toFixed(1)}</b><i class="${o}" style="width:${(100 * r.value) / p.Y.levels}%"></i>`;
  return `<div class="pattern"><h3>${esc(s.head)}</h3><div class="cmp">${bar(s.a, '')}${bar(s.b, 'o')}</div></div>`;
}
export function draw() {
  const box = $('dt-strips'); if (!box || !view || !box.clientWidth) return; const w = box.clientWidth, { data, dates } = view;
  box.innerHTML = data.items.map((S, i) => { const s = strip(S, dates, w, 1, SCREEN); return `<div class="strip" data-s="${i}" data-left="${s.left}" data-step="${s.step}"><header><h3>${esc(S.name)}</h3><span>${esc(figure(S, dates) + s.how)}</span></header>${toSvg(s.ops, w, s.h, `${S.name}: ${figure(S, dates)}`)}</div>`; }).join('');
}
function numbers() {
  const { data, dates } = view;
  $('dt-numbers').innerHTML = `<h2 style="margin:36px 0 12px">The numbers</h2><div class="tablewrap" tabindex="0" role="region" aria-label="All recorded days"><table><thead><tr><th>Date</th>${data.items.map((S) => `<th>${esc(S.name)}</th>`).join('')}</tr></thead><tbody>${dates.filter(data.isRecorded).reverse().map((d) => `<tr><th scope="row">${esc(fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</th>${data.items.map((S) => `<td>${esc(valueText(S, S.points.get(d)))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
async function pdf() {
  const { t, data, dates, pat, notes } = view, paper = view.sheets[0].spec.paper;
  const pages = summaryPages({ title: t.title, data, dates, found: pat.found, tested: pat.tested, paper, notes: notes.slice(0, 4).map((s) => ({ ...s.notes, label: fmtDate(s.spec.start, { month: 'long', year: 'numeric' }) })) });
  await save(fileName(`${t.title}, summary`, 'pdf'), makePdf(pages, { title: `${t.title}, summary`, rasterText }), 'application/pdf');
}
// Backups are files, and files can be damaged or edited: check everything before keeping it.
export function sound(s) {
  try {
    const { spec, values, raw } = s; if (!capacity(spec).ok || !(spec.days >= 1 && spec.days <= 31) || !/^20\d\d-\d\d-\d\d$/.test(spec.start) || !Number.isInteger(spec.id)) return null;
    const good = (v) => Array.isArray(v) && v.length === spec.items.length && spec.items.every((it, i) => v[i].length === spec.days && v[i].every((x) => (it.type === 'scale' ? x === null || (Number.isInteger(x) && x >= 1 && x <= it.levels) : it.type === 'check' ? typeof x === 'boolean' : Array.isArray(x) && x.length === it.parts.length && x.every((b) => typeof b === 'boolean'))));
    if (!good(values)) return null; pack(spec);
    const n = s.notes, notes = n && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(n.jpeg) && n.w > 0 && n.h > 0 ? { jpeg: n.jpeg, w: +n.w, h: +n.h } : null;
    return { spec, values, raw: good(raw) ? raw : values, notes, read: +s.read || Date.now() };
  } catch { return null; }
}
async function restore(e) {
  const f = e.target.files[0]; if (!f) return; let n = 0;
  try {
    const b = JSON.parse(await f.text()); if (b.app !== 'inkback') throw 0;
    for (const t of Object.values(b.trackers || {})) for (const s0 of Object.values(t.sheets || {})) {
      const s = sound(s0); if (!s) continue; const id = shortId(s.spec.id), mine = (store.state.trackers[id] ||= { id: s.spec.id, title: String(t.title || s.spec.title).slice(0, 80), sheets: {} }), k = pack(s.spec);
      if (!mine.sheets[k] || mine.sheets[k].read < s.read) { mine.sheets[k] = s; n++; } current = id;
    }
    await keep(); drawData(); toast(n ? `Restored ${plural(n, 'sheet')}.` : 'Everything in that backup is already here.');
  } catch { toast('That isn’t an Inkback backup file.'); }
}
export function initData() {
  let w = 0; new ResizeObserver(() => { const n = $('data').clientWidth; if (n && n !== w) { w = n; draw(); } }).observe($('data'));
  const tip = $('tip');
  $('data').addEventListener('pointermove', (e) => {
    const s = e.target.closest('.strip'); if (!s || !view) return void (tip.hidden = true); const svg = s.querySelector('svg'), b = svg.getBoundingClientRect(), i = Math.floor((e.clientX - b.left - s.dataset.left) / s.dataset.step), d = view.dates[i]; if (!d || e.clientY < b.top - 6) return void (tip.hidden = true);
    const S = view.data.items[s.dataset.s]; tip.textContent = `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${valueText(S, S.points.get(d))}`; tip.hidden = false;
    tip.style.left = Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, e.clientX - tip.offsetWidth / 2)) + 'px'; tip.style.top = b.top - 26 + 'px';
  });
  $('data').addEventListener('pointerleave', () => (tip.hidden = true));
}
