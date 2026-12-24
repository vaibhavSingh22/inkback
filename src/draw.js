// One display list per page, in millimetres, with three ways to render it.
import qrcode from 'qrcode-generator';
import fonts from './gen/fonts.js';
import { layout, rowCount, addDays, weekday, fmtDate, qrParts, shortId } from './sheet.js';

export const INK = { line: '#ee8fae', tint: '#fdeef3', numeral: '#f6bfd0', text: '#1b1420', soft: '#6b5a66', rule: '#f3b4c8' };

export function measure(s, size, weight = 'regular') {
  const g = fonts[weight].glyphs;
  let w = 0;
  for (const ch of s) w += g[ch] ? g[ch][1] : ch.codePointAt(0) > 0x2e80 ? 1000 : 600;
  return (w / 1000) * size;
}
export const hasGlyphs = (s, weight) => [...s].every((ch) => fonts[weight].glyphs[ch]);
export function fit(s, size, max, weight = 'regular') {
  const w = measure(s, size, weight);
  if (w <= max) return { s, size };
  const small = Math.max(size * 0.78, (size * max) / w);
  if (measure(s, small, weight) <= max + 0.01) return { s, size: small };
  let chars = [...s];
  while (chars.length > 1 && measure(chars.join('') + '…', small, weight) > max) chars.pop();
  return { s: chars.join('').trimEnd() + '…', size: small };
}

const rect = (x, y, w, h, o) => ({ t: 'rect', x, y, w, h, ...o });
const circ = (cx, cy, r, o) => ({ t: 'circ', cx, cy, r, ...o });
const line = (x1, y1, x2, y2, o) => ({ t: 'line', x1, y1, x2, y2, ...o });
const text = (s, x, y, size, o = {}) => ({ t: 'text', s, x, y, size, weight: 'regular', anchor: 'start', fill: INK.text, ...o });
export const P = { rect, circ, line, text, path: (pts, o) => ({ t: 'path', pts, ...o }) };

export function makeQr([prefix, code]) {
  // Prefer larger dots over extra error correction once the code gets busy.
  let qr;
  for (const level of ['M', 'L']) {
    qr = qrcode(0, level);
    qr.addData(prefix, /^[A-Z:]+$/.test(prefix) ? 'Alphanumeric' : 'Byte'); qr.addData(code, 'Alphanumeric'); qr.make();
    if (qr.getModuleCount() <= 41) break;
  }
  return qr;
}
export function qrOps(parts, x, y, size) {
  const qr = makeQr(parts), ops = [];
  const n = qr.getModuleCount(), m = size / n;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!qr.isDark(r, c)) continue;
    let e = c; while (e + 1 < n && qr.isDark(r, e + 1)) e++;
    ops.push(rect(x + c * m, y + r * m, (e - c + 1) * m, m, { fill: '#000', crisp: true }));
    c = e;
  }
  return ops;
}

export function sheetOps(spec, { site, locale } = {}) {
  const L = layout(spec), ops = [rect(0, 0, L.w, L.h, { fill: '#fff' })];
  const { r } = L;
  // weekend shading, day headings
  for (let i = 0; i < spec.days; i++) {
    const iso = addDays(spec.start, i), wd = weekday(iso), x = L.cols[i];
    if (wd === 0 || wd === 6) ops.push(rect(x - L.pitchX / 2, L.gridTop - 11.5, L.pitchX, L.gridBottom - L.gridTop + 11.5, { fill: INK.tint }));
    if (wd === 1 && i) ops.push(line(x - L.pitchX / 2, L.gridTop - 11.5, x - L.pitchX / 2, L.gridBottom, { stroke: INK.rule, lw: 0.25 }));
    ops.push(text(fmtDate(iso, { weekday: 'narrow' }, locale), x, L.gridTop - 8.6, 2.5, { anchor: 'middle', fill: INK.soft }));
    ops.push(text(String(+iso.slice(8)), x, L.gridTop - 4.8, 3.5, { anchor: 'middle', weight: 'bold' }));
  }
  // registration marks
  for (const [x, y] of L.corners) ops.push(rect(x - L.cornerSize / 2, y - L.cornerSize / 2, L.cornerSize, L.cornerSize, { fill: '#000' }));
  const a = L.tickLong, b = L.tickShort;
  for (const [x, y] of [...L.ticks.top, ...L.ticks.bottom]) ops.push(rect(x - b / 2, y - a / 2, b, a, { fill: '#000' }));
  for (const [x, y] of [...L.ticks.left, ...L.ticks.right]) ops.push(rect(x - a / 2, y - b / 2, a, b, { fill: '#000' }));
  // header
  const wide = L.w - 18 - 52;
  const title = fit(spec.title || 'Untitled', 9, wide, 'bold');
  ops.push(text(title.s, 18, 17.2, title.size, { weight: 'bold' }));
  const last = addDays(spec.start, spec.days - 1);
  const whole = spec.start.endsWith('-01') && addDays(last, 1).endsWith('-01') && spec.days <= 31;
  ops.push(text(whole ? fmtDate(spec.start, { month: 'long', year: 'numeric' }, locale)
    : `${fmtDate(spec.start, { day: 'numeric', month: 'short' }, locale)} – ${fmtDate(last, { day: 'numeric', month: 'short', year: 'numeric' }, locale)}`, 18, 24.6, 5.4));
  ops.push(text('Any dark pen or pencil. Fill, tick or cross. Squares are yes/no; pick one circle a day.', 18, 31.2, 3.1, { fill: INK.soft }));
  ops.push(text(shortId(spec.id), L.qr.x - 3, L.qr.y + L.qr.size, 2.6, { anchor: 'end', fill: INK.soft }));
  ops.push(...qrOps(qrParts(spec, site), L.qr.x, L.qr.y, L.qr.size));
  // items
  L.blocks.forEach(({ item, top, bottom }, k) => {
    const it = spec.items[item], n = rowCount(it), subs = n > 1;
    if (k) ops.push(line(21, top - 0.8, L.gridR, top - 0.8, { stroke: INK.rule, lw: 0.25 }));
    const name = fit(it.name || 'Untitled', 4.1, subs ? 28 : 45, 'bold');
    ops.push(text(name.s, 21, top + L.pitchY / 2 + 1.35, name.size, { weight: 'bold' }));
    const word = (s, row) => { if (s) { const f = fit(s, 2.9, 17); ops.push(text(f.s, 66, row.y + 1, f.size, { anchor: 'end', fill: INK.soft })); } };
    const rows = L.rows.filter((q) => q.item === item);
    if (it.type === 'multi') it.parts.forEach((s, i) => word(s, rows[i]));
    if (it.type === 'scale') { word(it.high && `${it.levels} ${it.high}`, rows[0]); word(it.low && `1 ${it.low}`, rows[n - 1]); }
  });
  for (const row of L.rows) {
    const it = spec.items[row.item];
    for (const x of L.cols) {
      if (it.type === 'scale') {
        ops.push(circ(x, row.y, r, { stroke: INK.line, lw: 0.28, fill: '#fff' }));
        ops.push(text(String(it.levels - row.sub), x, row.y + r * 0.46, r * 1.3, { anchor: 'middle', fill: INK.numeral }));
      } else ops.push(rect(x - r, row.y - r, 2 * r, 2 * r, { stroke: INK.line, lw: 0.28, fill: '#fff', round: r * 0.25 }));
    }
  }
  // notes
  const N = L.notes;
  ops.push(text('Notes', N.x + 3, N.y + 4.4, 3.4, { weight: 'bold' }));
  for (let y = N.y + 7.4; y <= N.y + N.h - 0.5; y += 7) ops.push(line(N.x + 3, y, N.x + N.w - 3, y, { stroke: INK.rule, lw: 0.2 }));
  return ops;
}

// ---- SVG ----
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const f = (n) => +n.toFixed(3);
export function toSvg(ops, w, h, label) {
  const paint = (o) => `fill="${o.fill || 'none'}"` + (o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.lw}"` : '');
  const body = ops.map((o) => {
    if (o.t === 'rect') return `<rect x="${f(o.x)}" y="${f(o.y)}" width="${f(o.w)}" height="${f(o.h)}"${o.round ? ` rx="${f(o.round)}"` : ''} ${paint(o)}${o.crisp ? ' shape-rendering="crispEdges"' : ''}/>`;
    if (o.t === 'circ') return `<circle cx="${f(o.cx)}" cy="${f(o.cy)}" r="${f(o.r)}" ${paint(o)}/>`;
    if (o.t === 'line') return `<path d="M${f(o.x1)} ${f(o.y1)}L${f(o.x2)} ${f(o.y2)}" ${paint(o)}/>`;
    if (o.t === 'path') return `<path d="M${o.pts.map((p) => f(p[0]) + ' ' + f(p[1])).join('L')}" ${paint(o)} stroke-linejoin="round" stroke-linecap="round"/>`;
    return `<text x="${f(o.x)}" y="${f(o.y)}" font-size="${f(o.size)}"${o.weight === 'bold' ? ' font-weight="700"' : ''}${o.anchor !== 'start' ? ` text-anchor="${o.anchor}"` : ''} fill="${o.fill}">${esc(o.s)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label || 'Page')}">${body}</svg>`;
}

// ---- canvas ----
export const FAMILY = 'Atkinson Hyperlegible Next';
export const fontCss = (size, weight) => `${weight === 'bold' ? 700 : 400} ${size}px "${FAMILY}", "Helvetica Neue", Arial, sans-serif`;
export function toCanvas(ctx, ops, scale) {
  for (const o of ops) {
    ctx.beginPath();
    if (o.t === 'rect') {
      if (o.crisp) { const x = Math.round(o.x * scale), y = Math.round(o.y * scale); ctx.rect(x, y, Math.round((o.x + o.w) * scale) - x, Math.round((o.y + o.h) * scale) - y); }
      else if (o.round) ctx.roundRect(o.x * scale, o.y * scale, o.w * scale, o.h * scale, o.round * scale);
      else ctx.rect(o.x * scale, o.y * scale, o.w * scale, o.h * scale);
    } else if (o.t === 'circ') ctx.arc(o.cx * scale, o.cy * scale, o.r * scale, 0, 7);
    else if (o.t === 'line') { ctx.moveTo(o.x1 * scale, o.y1 * scale); ctx.lineTo(o.x2 * scale, o.y2 * scale); }
    else if (o.t === 'path') { ctx.lineJoin = ctx.lineCap = 'round'; o.pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0] * scale, p[1] * scale)); }
    else {
      ctx.font = fontCss(o.size * scale, o.weight); ctx.fillStyle = o.fill;
      ctx.textAlign = o.anchor === 'middle' ? 'center' : o.anchor; ctx.fillText(o.s, o.x * scale, o.y * scale);
      continue;
    }
    if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
    if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.lw * scale; ctx.stroke(); }
  }
}
