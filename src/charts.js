// Charts as display lists, so the screen and the PDF draw the same picture.
import { P, measure } from './draw.js';
import { fmtDate } from './sheet.js';
import { summary, asNumber } from './insights.js';

export const SCREEN = { ink: 'var(--ink)', soft: 'var(--soft)', rule: 'var(--rule)', pen: 'var(--pen)', bg: 'var(--bg)' };
export const PRINT = { ink: '#1b1420', soft: '#66545f', rule: '#dcc5ce', pen: '#1d3a9e', bg: '#ffffff' };

export function figure(S, dates) {
  const s = summary(S, dates);
  if (!s.n) return 'No marks yet';
  if (S.type === 'scale') return `${s.mean.toFixed(1)} on average, out of ${S.levels}`;
  if (S.type === 'check') return `${s.yes} of ${s.n} days`;
  return `${s.done} of ${s.of}, ${Math.round((100 * s.done) / s.of)}%`;
}
export function valueText(S, v) {
  if (v == null) return 'not recorded';
  if (S.type === 'scale') return `${v}${v === 1 && S.low ? ` (${S.low})` : v === S.levels && S.high ? ` (${S.high})` : ''}`;
  if (S.type === 'check') return v ? 'yes' : 'no';
  return S.parts.filter((_, i) => v[i]).join(', ') || 'none';
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + +y, 0) / a.length : null);
export const stripHeight = (S, u) => (S.type === 'scale' ? 62 : S.type === 'check' ? 16 : S.parts.length * 15 + 1) * u + 17 * u;

// u: size of one screen pixel in the units being drawn (1 on screen, ~0.22 mm on paper)
export function strip(S, dates, w, u, c, dateRow = true) {
  const ops = [], left = (S.type === 'multi' ? Math.min(92, Math.max(...S.parts.map((p) => measure(p, 13))) + 10) : S.type === 'scale' ? 18 : 0) * u, step = (w - left) / dates.length, x = (i) => left + step * (i + 0.5);
  // Once single days get too thin to see, each step is a week, then four weeks.
  const per = step >= 2.6 * u ? 1 : step * 7 >= 2.6 * u ? 7 : 28, groups = [];
  if (per > 1) for (let i = 0, end = dates.length % per || per; i < dates.length; i = end, end += per) { const days = dates.slice(i, end).map((d) => S.points.get(d)); groups.push({ x: left + (step * (i + end)) / 2, w: step * (end - i) * 0.74, days, v: mean(days.map((v) => asNumber(S, v ?? null)).filter((n) => n != null)) }); }
  const share = (y, part) => groups.forEach((g) => { const own = part == null ? g.v : mean(g.days.filter((n) => n != null).map((v) => v[part])); if (own == null) return; const h = Math.max(0.8 * u, 12 * u * own); ops.push(P.rect(g.x - g.w / 2, y + 6 * u - h, g.w, h, { fill: own ? c.pen : c.rule })); });
  const small = 13 * u, bodyH = stripHeight(S, u) - 17 * u;
  const box = (i, y, on) => { const s = Math.min(12 * u, step * 0.78); ops.push(P.rect(x(i) - s / 2, y - s / 2, s, s, on ? { fill: c.pen, round: Math.min(2 * u, s / 4) } : { stroke: c.rule, lw: 1.2 * u, round: Math.min(2 * u, s / 4) })); };
  if (S.type === 'scale') {
    const top = 9 * u, bot = 53 * u, y = (v) => bot - ((v - 1) / (S.levels - 1)) * (bot - top);
    for (const v of [1, S.levels]) { ops.push(P.line(left, y(v), w, y(v), { stroke: c.rule, lw: u })); ops.push(P.text(String(v), 0, y(v) + 4.5 * u, small, { fill: c.soft })); }
    let run = [];
    const flush = () => { if (run.length > 1) ops.push(P.path(run, { stroke: c.pen, lw: 2 * u })); run = []; };
    const pts = per > 1 ? groups.map((g) => (g.v == null ? null : [g.x, y(g.v)])) : dates.map((d, i) => { const v = S.points.get(d); return v == null ? null : [x(i), y(v)]; });
    pts.forEach((p) => (p ? run.push(p) : flush())); flush();
    const r = Math.max(1.6, Math.min(4, step * 0.36)) * u;
    // a day with nothing recorded on either side has no line, so it always gets its dot
    pts.forEach((p, i) => { if (p && ((per === 1 && step > 3.4 * u) || (!pts[i - 1] && !pts[i + 1]))) ops.push(P.circ(...p, r, r > 2.6 * u ? { fill: c.pen, stroke: c.bg, lw: 1.5 * u } : { fill: c.pen })); });
  } else if (S.type === 'check' && per > 1) share(8 * u);
  else if (S.type === 'check') dates.forEach((d, i) => { if (S.points.has(d)) box(i, 8 * u, S.points.get(d)); });
  else S.parts.forEach((p, k) => { const y = (8 + k * 15) * u; ops.push(P.text(p, 0, y + 4.5 * u, small, { fill: c.soft })); if (per > 1) share(y, k); else dates.forEach((d, i) => { const v = S.points.get(d); if (v) box(i, y, v[k]); }); });
  if (dateRow) { // a few dates, never touching
    let end = -1e9;
    dates.forEach((d, i) => {
      const day = +d.slice(8), month = +d.slice(5, 7); if (dates.length > 400 ? (day !== 1 || month !== 1) && i : dates.length > 45 ? day !== 1 && i : !(i === 0 || day === 1 || day % 5 === 0)) return;
      const s = dates.length > 400 && i ? d.slice(0, 4) : i === 0 || day === 1 ? fmtDate(d, dates.length > 400 ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }) : String(day), tw = measure(s, 13) * u, a = i === 0 ? x(i) - Math.min(tw / 2, step / 2) : Math.min(w - tw, x(i) - tw / 2);
      if (a < end + 9 * u) return; end = a + tw; ops.push(P.text(s, a, bodyH + 14 * u, small, { fill: c.soft }));
    });
  }
  return { ops, h: stripHeight(S, u), left, step, how: per === 1 ? '' : per === 7 ? ', drawn by the week' : ', drawn in four-week steps' };
}
