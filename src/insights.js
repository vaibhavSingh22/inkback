// Turning marks into series, and series into cautious sentences.
import { addDays, rowCount } from './sheet.js';

const blank = (it, v) => (it.type === 'scale' ? v == null : it.type === 'check' ? !v : !v || !v.some(Boolean));

// All sheets of one tracker, joined by date. A day with no mark anywhere is "not
// recorded", which is different from a day where a box was left empty.
export function series(sheets) {
  const items = new Map(), days = new Map();
  for (const { spec, values } of [...sheets].sort((a, b) => (a.spec.start < b.spec.start ? -1 : 1))) {
    const used = Array.from({ length: spec.days }, (_, d) => spec.items.some((it, i) => !blank(it, values[i][d])));
    used.forEach((u, d) => { const date = addDays(spec.start, d); if (u || !days.has(date)) days.set(date, u); });
    spec.items.forEach((it, i) => {
      const key = it.type + ':' + it.name.toLowerCase();
      if (!items.has(key)) items.set(key, { key, name: it.name, type: it.type, points: new Map() });
      const S = items.get(key);
      Object.assign(S, { levels: it.levels, low: it.low, high: it.high, parts: it.parts });
      for (let d = 0; d < spec.days; d++) {
        if (used[d]) S.points.set(addDays(spec.start, d), values[i][d]);
      }
    });
  }
  return { dates: [...days.keys()].sort(), recorded: [...days.values()].filter(Boolean).length, isRecorded: (d) => !!days.get(d), items: [...items.values()] };
}
export const asNumber = (S, v) => (v == null ? null : S.type === 'scale' ? v : S.type === 'check' ? (v ? 1 : 0) : v.filter(Boolean).length);

export function summary(S, dates) {
  const v = dates.map((d) => asNumber(S, S.points.get(d) ?? null)).filter((x) => x != null), sum = v.reduce((a, b) => a + b, 0);
  if (!v.length) return { n: 0 };
  if (S.type === 'scale') return { n: v.length, mean: sum / v.length, bad: v.filter((x) => x === S.levels).length };
  if (S.type === 'check') return { n: v.length, yes: sum };
  return { n: v.length, done: sum, of: v.length * S.parts.length };
}

// ---- patterns ----
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function lag1(a) { const m = mean(a); let n = 0, d = 0; for (let i = 0; i < a.length; i++) { d += (a[i] - m) ** 2; if (i) n += (a[i] - m) * (a[i - 1] - m); } return d ? n / d : 0; }
function corr(a, b) { const p = mean(a), q = mean(b); let n = 0, x = 0, y = 0; a.forEach((v, i) => { n += (v - p) * (b[i] - q); x += (v - p) ** 2; y += (b[i] - q) ** 2; }); return x && y ? n / Math.sqrt(x * y) : 0; }
// Two-sided p-value of Student's t, by numeric integration of its density.
function tTail(t, df) {
  t = Math.abs(t); if (!isFinite(t)) return 0;
  const f = (x) => (1 + (x * x) / df) ** (-(df + 1) / 2), top = Math.atan(t / Math.sqrt(df)), N = 200;
  const g = (u) => f(Math.sqrt(df) * Math.tan(u)) * Math.sqrt(df) / Math.cos(u) ** 2, area = (lo, hi) => { let s = 0; const h = (hi - lo) / N; for (let i = 0; i < N; i++) s += g(lo + h * (i + 0.5)); return s * h; };
  return area(top, Math.PI / 2 - 1e-9) / area(0, Math.PI / 2 - 1e-9);
}

export const MIN_DAYS = 14, MIN_GROUP = 4;
// Compares every scale with everything else, on the same day and the day before.
// Days resemble their neighbours, so each comparison counts fewer effective days;
// many comparisons are made, so the bar rises with their number (Benjamini–Hochberg, 5%).
export function patterns(data) {
  const tests = [];
  for (const Y of data.items.filter((s) => s.type === 'scale')) for (const X of data.items) for (const lag of [0, 1]) {
    if (X === Y) continue;
    if (lag === 0 && X.type === 'scale' && data.items.indexOf(X) > data.items.indexOf(Y)) continue; // same pair, same day: once
    const x = [], y = [];
    for (const d of data.dates) {
      const b = asNumber(Y, Y.points.get(d) ?? null), a = asNumber(X, X.points.get(addDays(d, -lag)) ?? null);
      if (a != null && b != null) { x.push(a); y.push(b); }
    }
    if (x.length < MIN_DAYS) continue;
    const cut = X.type === 'check' ? 0.5 : mean([Math.min(...x), Math.max(...x)]);
    const hi = y.filter((_, i) => x[i] > cut), lo = y.filter((_, i) => x[i] <= cut);
    if (hi.length < MIN_GROUP || lo.length < MIN_GROUP) continue;
    const r = corr(x, y), k = Math.max(0, lag1(x) * lag1(y)), n = Math.max(4, (x.length * (1 - k)) / (1 + k));
    const p = tTail(r * Math.sqrt((n - 2) / Math.max(1e-9, 1 - r * r)), n - 2);
    tests.push({ Y, X, lag, r, p, hi: mean(hi), lo: mean(lo), nHi: hi.length, nLo: lo.length, cut });
  }
  const ranked = tests.sort((a, b) => a.p - b.p); let keep = 0;
  ranked.forEach((t, i) => { if (t.p <= (0.05 * (i + 1)) / ranked.length) keep = i + 1; });
  const seen = new Set();
  return { tested: tests.length, found: ranked.slice(0, keep).filter((t) => Math.abs(t.hi - t.lo) >= 0.5 && Math.sign(t.hi - t.lo) === Math.sign(t.r)).filter((t) => { const k = [t.Y.key, t.X.key].sort().join('|'); return !seen.has(k) && seen.add(k); }).slice(0, 5) };
}
// Row names are whatever a person typed ("Alcohol", "Slept well"), so they are
// quoted as labels rather than bent into the grammar.
export function sentence(t) {
  const { X, Y, lag, hi, lo, nHi, nLo, cut } = t, name = `“${X.name}”`, when = lag ? 'after days' : 'on days';
  const top = X.type === 'scale' ? X.levels : X.type === 'multi' ? X.parts.length : 1, from = Math.floor(cut) + 1, low = X.type === 'scale' ? 1 : 0;
  const span = (a, b) => (a >= b ? `${b}` : `${a} to ${b}`), unit = X.type === 'multi' ? ' marked' : '';
  const cond = X.type === 'check' ? ` marked ${name}` : X.type === 'scale' ? ` when ${name} was higher` : ` with more ${name} marked`;
  const say = X.type === 'check' ? [lag ? `Day after ${name}` : `${name} marked`, lag ? 'Other days' : 'Not marked'] : [[from, top], [low, from - 1]].map(([a, b]) => `${lag ? 'Day after ' : ''}${name} ${span(a, b)}${unit}`);
  return { head: `${Y.name} was ${hi > lo ? 'higher' : 'lower'} ${when}${cond}.`, a: { label: say[0], value: hi, n: nHi }, b: { label: say[1], value: lo, n: nLo } };
}

// ---- export ----
const cell = (s) => { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(data) {
  const cols = data.items.flatMap((S) => (S.type === 'multi' ? S.parts.map((p, i) => ({ h: `${S.name}: ${p}`, get: (v) => (v == null ? '' : v[i] ? 1 : 0) })) : [{ h: S.type === 'scale' ? `${S.name} (1-${S.levels})` : S.name, get: (v) => (v == null ? '' : S.type === 'check' ? (v ? 1 : 0) : v) }]).map((c) => ({ ...c, S })));
  const rows = data.dates.filter(data.isRecorded).map((d) => [d, ...cols.map((c) => c.get(c.S.points.get(d) ?? null))]);
  return [['Date', ...cols.map((c) => c.h)], ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export { rowCount };
