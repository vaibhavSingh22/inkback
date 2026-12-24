import { $, esc, store, keep, save, fileName, toast, rasterText, today, plural } from './lib.js';
import { PAPER, capacity, addDays, daysInMonth, fmtDate, newId, pack, weekday } from './sheet.js';
import { sheetOps, toSvg } from './draw.js';
import { makePdf } from './pdf.js';
import { TEMPLATES, itemOf, tidy } from './templates.js';

export const SITE = __SITE__;
let D; // the draft: {id, template, title, paper, span, start, items}
const usesLetter = () => { try { return /-(US|CA|MX|PH|CL|CO)\b/.test(navigator.language); } catch { return false; } };
const firstMonth = () => { const t = today(), [y, m, d] = t.split('-').map(Number); return d > 20 ? (m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`) : `${t.slice(0, 8)}01`; };
export function startFrom(key, keepDates = true) {
  const t = TEMPLATES.find((x) => x.key === key) || TEMPLATES[0];
  D = { id: newId(), template: t.key, title: t.title, paper: (keepDates && D?.paper) || (usesLetter() ? 'letter' : 'a4'), span: (keepDates && D?.span) || 'month', start: (keepDates && D?.start) || firstMonth(), items: structuredClone(t.items) };
  draw();
}
// A design from a link: the rows are theirs, the tracker and the dates are yours.
export function startShared(spec) {
  const old = D && structuredClone(D), start = spec.days > 28 ? firstMonth() : today();
  D = { id: newId(), template: '', title: spec.title, paper: usesLetter() ? 'letter' : 'a4', span: spec.days > 28 ? 'month' : String(spec.days === 14 ? 14 : 28), start, items: structuredClone(spec.items) };
  draw(); toast('Opened a shared sheet. Change anything you like.', old ? 'Undo' : '', () => { D = old; draw(); });
}
async function share() {
  const url = `${location.origin}${location.pathname}#d=${pack({ ...specAt(0), id: 0 })}`;
  try { await navigator.clipboard.writeText(url); $('mk-status').textContent = 'Link copied. It holds the sheet’s design and none of your marks.'; } catch { $('mk-status').innerHTML = `<a href="${esc(url)}">Link to this design</a>`; }
}
// The same tracker again, for the period after its last sheet.
export function continueFrom(spec) {
  const next = addDays(spec.start, spec.days), month = spec.days > 28 || spec.start.endsWith('-01');
  D = { id: spec.id, template: '', title: spec.title, paper: spec.paper, span: month ? 'month' : String(spec.days === 14 ? 14 : 28), start: month ? `${next.slice(0, 8)}01` : next, items: structuredClone(spec.items) };
  draw();
}
function specAt(k) {
  let start = D.start, days = +D.span;
  if (D.span === 'month') { const [y, m] = D.start.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + k, 1)); start = t.toISOString().slice(0, 10); days = daysInMonth(t.getUTCFullYear(), t.getUTCMonth() + 1); } else start = addDays(D.start, k * days);
  return tidy({ id: D.id, title: D.title, paper: D.paper, start, days, items: D.items });
}
function draw() { fields(); items(); preview(); }
function fields() {
  $('templates').innerHTML = TEMPLATES.map((t) => `<button data-t="${t.key}" aria-pressed="${t.key === D.template}">${esc(t.key === 'blank' ? 'Blank' : t.key === 'pet' ? 'Pet care' : t.key === 'chores' ? 'Shared chores' : t.title)}</button>`).join('');
  $('mk-title').value = D.title; $('mk-span').value = D.span; $('mk-paper').value = D.paper;
  const month = D.span === 'month'; $('mk-month-l').hidden = !month; $('mk-start-l').hidden = month; $('mk-start').value = D.start;
  const [y, m] = today().split('-').map(Number), opts = Array.from({ length: 15 }, (_, k) => new Date(Date.UTC(y, m - 3 + k, 1)).toISOString().slice(0, 10)); if (month && !opts.includes(D.start)) opts.push(D.start);
  $('mk-month').innerHTML = opts.sort().map((s) => `<option value="${s}">${esc(fmtDate(s, { month: 'short', year: 'numeric' }))}</option>`).join(''); if (month) $('mk-month').value = D.start;
  const n = $('mk-copies').value || '1', word = month ? 'month' : 'sheet';
  $('mk-copies').innerHTML = [1, 2, 3, 6, 12].map((k) => `<option value="${k}">${plural(k, word)}</option>`).join(''); $('mk-copies').value = n;
}
function items() {
  $('mk-items').innerHTML = D.items.map((it, i) => `<div class="item" data-i="${i}">
    <input id="it-${i}" data-k="name" maxlength="40" value="${esc(it.name)}" placeholder="What is it called?" aria-label="Name of row ${i + 1}" autocomplete="off">
    <div class="tools"><button data-do="up" aria-label="Move ${esc(it.name)} up" ${i ? '' : 'disabled'}>↑</button><button data-do="down" aria-label="Move ${esc(it.name)} down" ${i < D.items.length - 1 ? '' : 'disabled'}>↓</button><button data-do="cut" aria-label="Remove ${esc(it.name)}">×</button></div>
    ${it.type === 'scale' ? `<div class="opts"><label>1 to <select id="lv-${i}" data-k="levels" aria-label="Highest number">${[3, 4, 5, 7, 10].map((n) => `<option ${n === it.levels ? 'selected' : ''}>${n}</option>`).join('')}</select></label><input id="lo-${i}" data-k="low" maxlength="16" value="${esc(it.low)}" aria-label="Word for 1" placeholder="1 means…"><span>to</span><input id="hi-${i}" data-k="high" maxlength="16" value="${esc(it.high)}" aria-label="Word for the highest number" placeholder="top means…"></div>`
    : it.type === 'multi' ? `<div class="opts">${it.parts.map((p, k) => `<input id="pt-${i}-${k}" data-k="part" data-p="${k}" maxlength="16" value="${esc(p)}" aria-label="Box ${k + 1}">`).join('')}<div class="tools">${it.parts.length < 6 ? '<button data-do="more" aria-label="Add a box">+</button>' : ''}${it.parts.length > 2 ? '<button data-do="less" aria-label="Remove the last box">−</button>' : ''}</div></div>` : ''}</div>`).join('');
}
function preview() {
  const spec = specAt(0), cap = capacity(spec), meter = $('mk-meter');
  meter.className = 'meter small' + (cap.ok ? '' : ' bad');
  meter.textContent = cap.ok ? `${cap.rows} of ${cap.max} lines used.` : cap.rows ? `That needs ${cap.rows} lines and one page fits ${cap.max}. Remove a row or shorten a scale.` : 'Add at least one row.';
  $('mk-pdf').disabled = !cap.ok;
  if (cap.ok) { const p = PAPER[spec.paper]; $('mk-preview').innerHTML = toSvg(sheetOps(spec, { site: SITE }), p.w, p.h, `Preview of ${spec.title}`); }
  store.state.draft = D; clearTimeout(preview.t); preview.t = setTimeout(keep, 500);
}
async function pdf() {
  const n = +$('mk-copies').value, specs = Array.from({ length: n }, (_, k) => specAt(k)), p = PAPER[D.paper];
  const bytes = makePdf(specs.map((s) => ({ w: p.w, h: p.h, ops: sheetOps(s, { site: SITE }) })), { title: specs[0].title, rasterText });
  const label = D.span === 'month' ? fmtDate(specs[0].start, { month: 'long', year: 'numeric' }) : specs[0].start;
  for (const s of specs) store.state.designs[pack(s)] = s;
  const all = Object.keys(store.state.designs); all.slice(0, Math.max(0, all.length - 60)).forEach((k) => delete store.state.designs[k]); keep();
  if (await save(fileName(`${specs[0].title}, ${label}`, 'pdf'), bytes, 'application/pdf')) $('mk-status').textContent = `${plural(n, 'page')}, ready to print.`;
}
export function initMake() {
  const saved = store.state.draft; if (saved?.items?.length) { D = saved; draw(); } else startFrom('symptoms', false);
  $('templates').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; const old = structuredClone(D); startFrom(b.dataset.t); toast('Started a new sheet.', 'Undo', () => { D = old; draw(); }); };
  $('mk-title').oninput = (e) => { D.title = e.target.value; preview(); };
  $('mk-paper').onchange = (e) => { D.paper = e.target.value; preview(); };
  $('mk-span').onchange = (e) => { D.span = e.target.value; if (D.span === 'month') D.start = `${D.start.slice(0, 8)}01`; else if (weekday(D.start) !== 1 && D.start.endsWith('-01')) D.start = today(); fields(); preview(); };
  $('mk-month').onchange = (e) => { D.start = e.target.value; preview(); };
  $('mk-start').onchange = (e) => { if (/^20[2-9]\d-\d\d-\d\d$/.test(e.target.value)) { D.start = e.target.value; preview(); } else e.target.value = D.start; };
  $('mk-items').oninput = (e) => {
    const el = e.target, it = D.items[el.closest('.item').dataset.i], k = el.dataset.k;
    if (k === 'levels') it.levels = +el.value; else if (k === 'part') it.parts[el.dataset.p] = el.value; else it[k] = el.value; preview();
  };
  $('mk-items').onclick = (e) => {
    const b = e.target.closest('[data-do]'); if (!b) return; const i = +b.closest('.item').dataset.i, it = D.items[i], act = b.dataset.do;
    if (act === 'cut') { const [gone] = D.items.splice(i, 1); toast(`Removed ${gone.name || 'the row'}.`, 'Undo', () => { D.items.splice(i, 0, gone); items(); preview(); }); }
    if (act === 'up' || act === 'down') { const j = i + (act === 'up' ? -1 : 1); [D.items[i], D.items[j]] = [D.items[j], D.items[i]]; }
    if (act === 'more') it.parts.push(''); if (act === 'less') it.parts.pop();
    items(); preview();
    if (act === 'up' || act === 'down') { const j = i + (act === 'up' ? -1 : 1), t = document.querySelector(`.item[data-i="${j}"] [data-do=${act}]`); (t.disabled ? $(`it-${j}`) : t).focus(); }
  };
  for (const type of ['check', 'scale', 'multi']) $('add-' + type).onclick = () => { D.items.push(itemOf[type]()); items(); preview(); $(`it-${D.items.length - 1}`).focus(); };
  $('mk-share').hidden = !__PWA__; $('mk-share').onclick = share;
  $('mk-pdf').onclick = pdf; $('mk-copies').onchange = () => ($('mk-status').textContent = '');
}
