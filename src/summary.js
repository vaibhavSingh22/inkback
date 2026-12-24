// The one page to hand over: every row charted, patterns with their counts, and
// the caveat printed beside them.
import { PAPER, fmtDate, addDays } from './sheet.js';
import { P, fit, measure } from './draw.js';
import { strip, stripHeight, figure, PRINT as C } from './charts.js';
import { sentence } from './insights.js';

function wrap(s, size, max) { const out = ['']; for (const w of s.split(' ')) { const t = (out[out.length - 1] + ' ' + w).trim(); if (measure(t, size) > max && out[out.length - 1]) out.push(w); else out[out.length - 1] = t; } return out; }

export function summaryPages({ title, data, dates, found, tested, notes, paper }) {
  const { w: long, h: short } = PAPER[paper], W = short, H = long, M = 15, pages = []; let ops, y;
  const fresh = () => { ops = [P.rect(0, 0, W, H, { fill: '#ffffff' })]; pages.push({ w: W, h: H, ops }); y = M; };
  const need = (h) => { if (y + h > H - M) fresh(); };
  const say = (s, size, o = {}) => { for (const l of wrap(s, size, W - 2 * M)) { need(size * 1.4); ops.push(P.text(l, M, y + size, size, o)); y += size * 1.4; } };
  fresh();
  const t = fit(title, 8, W - 2 * M, 'bold'); ops.push(P.text(t.s, M, y + 6.5, t.size, { weight: 'bold' })); y += 10;
  const n = dates.filter(data.isRecorded).length, f = (d) => fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' });
  say(`${f(dates[0])} to ${f(dates[dates.length - 1])}. Recorded on ${n} of ${dates.length} days.`, 4);
  y += 3; ops.push(P.text('Name', M, y + 4, 3.6, { fill: C.soft }), P.line(M + 11, y + 4.6, M + 90, y + 4.6, { stroke: C.rule, lw: 0.3 })); y += 10;
  for (const S of data.items) {
    const u = 0.235, h = stripHeight(S, u); need(h + 12);
    ops.push(P.line(M, y, W - M, y, { stroke: C.rule, lw: 0.3 }));
    const s = strip(S, dates, W - 2 * M, u, C);
    ops.push(P.text(S.name, M, y + 5.2, 4.2, { weight: 'bold' }), P.text(figure(S, dates) + s.how, W - M, y + 5.2, 3.6, { anchor: 'end' })); y += 8.5;
    for (const o of s.ops) ops.push(shift(o, M, y));
    y += h + 2.5;
  }
  if (tested) {
    need(24); y += 2; ops.push(P.text('Things that went together', M, y + 5, 5.2, { weight: 'bold' })); y += 9;
    if (!found.length) say('Nothing stood out from chance in these days.', 3.7);
    for (const p of found) { const s = sentence(p); say(`${s.head} ${s.a.label}: ${s.a.value.toFixed(1)} on average (${s.a.n} days). ${s.b.label}: ${s.b.value.toFixed(1)} (${s.b.n} days).`, 3.7); y += 1; }
    say(`${tested} comparisons were made. These are patterns in one person’s marks, not proof that one thing causes another.`, 3.2, { fill: C.soft }); y += 3;
  }
  for (const m of notes) {
    const h = ((W - 2 * M) * m.h) / m.w; need(h + 9);
    ops.push(P.text(`Notes, ${m.label}`, M, y + 4, 3.6, { fill: C.soft })); y += 6;
    ops.push({ t: 'image', x: M, y, w: W - 2 * M, h, jpeg: m.jpeg.split(',')[1], pw: m.w, ph: m.h }); y += h + 4;
  }
  pages.forEach((p, i) => p.ops.push(P.text(`Made with Inkback from a paper tracker${pages.length > 1 ? `, page ${i + 1} of ${pages.length}` : ''}`, M, H - 8, 2.8, { fill: C.soft })));
  return pages;
}
export function shift(o, dx, dy) {
  if (o.t === 'path') return { ...o, pts: o.pts.map((p) => [p[0] + dx, p[1] + dy]) };
  if (o.t === 'line') return { ...o, x1: o.x1 + dx, x2: o.x2 + dx, y1: o.y1 + dy, y2: o.y2 + dy };
  if (o.t === 'circ') return { ...o, cx: o.cx + dx, cy: o.cy + dy };
  return { ...o, x: o.x + dx, y: o.y + dy };
}
export { addDays };
