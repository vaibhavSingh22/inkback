// Example months, so the charts can be seen before there is anything real to show.
// Built with one true effect in it: bad sleep raises the next day's pain.
import { TEMPLATES, tidy } from './templates.js';
import { daysInMonth } from './sheet.js';
import { rng } from './sim.js';
export function exampleMonths(iso, months = 3) {
  const [y0, m0] = iso.split('-').map(Number), r = rng(2027), out = []; let sleep = 2, pain = 2.4;
  const base = tidy({ id: 0x3e1a7, paper: 'a4', title: 'How I felt', items: TEMPLATES[0].items });
  for (let k = months; k >= 1; k--) {
    const t = new Date(Date.UTC(y0, m0 - 1 - k, 1)), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, days = daysInMonth(y, m);
    const spec = { ...base, start: `${y}-${String(m).padStart(2, '0')}-01`, days }, v = spec.items.map(() => []);
    for (let d = 0; d < days; d++) {
      const skip = r() < 0.045, late = r() < 0.33, wine = r() < 0.24, walk = r() < 0.45;
      pain = Math.max(1, Math.min(5, 0.35 * pain + 1.35 + (sleep === 1 ? 1.35 : 0) + r.normal() * 0.62));
      sleep = r() < 0.18 + (late ? 0.3 : 0) + (wine ? 0.15 : 0) ? 1 : r() < 0.45 ? 2 : 3;
      const p = Math.round(pain), e = Math.max(1, Math.min(5, Math.round(4.7 - 0.5 * pain + r.normal() * 0.8)));
      const row = [p, e, sleep, [r() < 0.93, r() < 0.8], walk, late, wine];
      spec.items.forEach((it, i) => v[i].push(skip ? (it.type === 'scale' ? null : it.type === 'check' ? false : it.parts.map(() => false)) : row[i]));
    }
    out.push({ spec, values: v });
  }
  return out;
}
