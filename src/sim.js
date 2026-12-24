// A pretend pen and a pretend camera. The demo uses them so people can try the
// reader without a printer; the benchmark uses them to test it with known answers.
import { homography, project } from './reader.js';
import { PAPER, layout } from './sheet.js';

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.pick = (a2) => a2[Math.floor(f() * a2.length)];
  f.normal = () => Math.sqrt(-2 * Math.log(1 - f())) * Math.cos(2 * Math.PI * f());
  return f;
}

export const PENS = {
  blue: { color: '#1d3a9e', alpha: 0.95, width: 0.55 },
  black: { color: '#191919', alpha: 0.95, width: 0.5 },
  felt: { color: '#141414', alpha: 1, width: 0.95 },
  red: { color: '#c22020', alpha: 0.9, width: 0.55 },
  green: { color: '#1c6b3a', alpha: 0.95, width: 0.55 },
  pencil: { color: '#3c3c40', alpha: 0.62, width: 0.55 },
};

// Points of one hand-made mark, in mm around (x, y).
export function markStrokes(style, x, y, r, rand) {
  const j = (k) => (rand() - 0.5) * 2 * k * r, ox = x + j(0.14), oy = y + j(0.14);
  const p = (a, b) => [ox + a * r + j(0.07), oy + b * r + j(0.07)];
  if (style === 'tick') return [[p(-0.65, 0.02), p(-0.35, 0.35), p(-0.12, 0.66), p(0.3, -0.2), p(0.95, -1.05)]];
  if (style === 'cross') return [[p(-0.72, -0.72), p(0, 0.03), p(0.74, 0.72)], [p(0.7, -0.74), p(0.02, 0), p(-0.72, 0.7)]];
  if (style === 'slash') return [[p(-0.6, 0.75), p(0.05, 0), p(0.65, -0.8)]];
  if (style === 'dot') return [[p(-0.22, 0), p(0.1, -0.2), p(0.22, 0.08), p(-0.05, 0.24), p(-0.2, 0.02), p(0.12, 0.05)]];
  const pts = []; // a scribble back and forth
  const n = 8 + Math.floor(rand() * 3);
  for (let i = 0; i <= n; i++) { const v = -0.72 + (1.44 * i) / n, half = Math.sqrt(Math.max(0, 0.72 - v * v * 0.95)); pts.push(p(i % 2 ? half : -half, v)); }
  return [pts];
}
export function drawStrokes(ctx, strokes, pen, scale) {
  ctx.save(); ctx.globalAlpha = pen.alpha; ctx.strokeStyle = pen.color; ctx.lineWidth = pen.width * scale; ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.beginPath(); ctx.moveTo(s[0][0] * scale, s[0][1] * scale);
    if (s.length === 1) ctx.lineTo(s[0][0] * scale + 0.1, s[0][1] * scale);
    for (let i = 1; i < s.length - 1; i++) { const mx = (s[i][0] + s[i + 1][0]) / 2, my = (s[i][1] + s[i + 1][1]) / 2; ctx.quadraticCurveTo(s[i][0] * scale, s[i][1] * scale, mx * scale, my * scale); }
    if (s.length > 1) { const e = s[s.length - 1]; ctx.lineTo(e[0] * scale, e[1] * scale); }
    ctx.stroke();
  }
  ctx.restore();
}

// Which boxes to mark for a set of answers.
export function marksFor(spec, values) {
  const L = layout(spec), out = [];
  for (const row of L.rows) for (let d = 0; d < spec.days; d++) {
    const it = spec.items[row.item], v = values[row.item][d];
    if (it.type === 'check' ? v : it.type === 'scale' ? v === it.levels - row.sub : v && v[row.sub]) out.push([L.cols[d], row.y, L.r]);
  }
  return out;
}

// page: RGBA of the flat sheet at `scale` px/mm. Returns an RGBA "photo".
export function photograph(page, scale, paper, o = {}) {
  const { w: PW, h: PH } = PAPER[paper], W = o.width || 1600, H = o.height || 1200, seed = o.seed || 1, rand = rng(seed);
  const tilt = o.tilt ?? 0.06, turn = o.turn ?? 0.03, fill = o.fill ?? 0.86, curl = o.curl ?? 1, noise = o.noise ?? 4, light = o.light ?? 0.25, desk = o.desk || [122, 86, 60];
  const k = fill * Math.min(W / PW, H / PH), c = Math.cos(turn), s = Math.sin(turn);
  const q = [[0, 0], [PW, 0], [PW, PH], [0, PH]].map(([x, y]) => {
    const a = (x - PW / 2) * k * (1 + tilt * (y / PH - 0.5) * (o.tiltY ?? 1)), b = (y - PH / 2) * k * (1 + tilt * (x / PW - 0.5) * (o.tiltX ?? 0.6));
    return [W / 2 + a * c - b * s, H / 2 + a * s + b * c];
  });
  const inv = homography(q, [[0, 0], [PW, 0], [PW, PH], [0, PH]]);
  const out = new Uint8ClampedArray(W * H * 4), src = page.data, w = page.width, h = page.height;
  const grit = new Float32Array(8191); for (let i = 0; i < grit.length; i++) grit[i] = (rand() + rand() - 1) * noise * 1.6;
  const la = o.lightAngle ?? 0.6, lx = Math.cos(la), ly = Math.sin(la), tint = o.tint || [1, 0.97, 0.9];
  const shadow = o.shadow ? (x, y) => { const d = (x / W) * 0.7 + (y / H) * 0.7 - o.shadow.at; return 1 - o.shadow.depth / (1 + Math.exp(-d * 40)); } : () => 1;
  const ph = curl ? rand() * 1.2 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = (y * W + x) * 4; let [px, py] = project(inv, x, y);
    // the page bows: points shift up and sideways along a slow wave
    let crease = 1; const u = px / PW, v = py / PH, bow = Math.sin(Math.PI * u * 1.1 + ph);
    py += curl * 1.6 * bow * (0.55 + 0.45 * v); px += curl * 0.7 * Math.sin(Math.PI * v + ph * 0.5);
    // a sheet that has been folded in half stands up along the crease, and one side is darker
    if (o.fold) { const side = u < 0.5 ? 1 : -1, rise = 1 - Math.abs(u - 0.5) * 2; py += o.fold * rise; px += o.fold * 0.35 * Math.sin(2 * Math.PI * u); crease = 1 - (side > 0 ? 0 : 0.16) - 0.25 * Math.max(0, 1 - Math.abs(px - PW / 2) / 0.6); }
    let r, g, b, shade = crease * shadow(x, y) * (1 - light * (0.5 + ((x / W - 0.5) * lx + (y / H - 0.5) * ly)));
    if (px >= 0 && py >= 0 && px < PW - 0.2 && py < PH - 0.2) {
      const X = Math.min(w - 2, px * scale), Y = Math.min(h - 2, py * scale), xi = X | 0, yi = Y | 0, a = X - xi, d = Y - yi, p = (yi * w + xi) * 4, n = p + w * 4;
      const mix = (i) => (src[p + i] * (1 - a) + src[p + 4 + i] * a) * (1 - d) + (src[n + i] * (1 - a) + src[n + 4 + i] * a) * d;
      shade *= 0.96 + 0.04 * curl * bow;
      r = mix(0) * tint[0]; g = mix(1) * tint[1]; b = mix(2) * tint[2];
    } else {
      const grain = Math.sin(y * 0.045 + Math.sin(x * 0.004 + y * 0.01) * 3) * 7 + Math.sin(y * 0.31 + x * 0.002) * 3;
      const near = Math.max(0, 1 - Math.max(-px, px - PW, -py, py - PH) / 5); // soft contact shadow
      const f = 1 - 0.45 * near; r = (desk[0] + grain) * f; g = (desk[1] + grain * 0.8) * f; b = (desk[2] + grain * 0.6) * f;
    }
    const e = grit[(x * 7 + y * 3571 + ((x * y) >> 5)) % 8191];
    out[z] = r * shade * 0.97 + e; out[z + 1] = g * shade * 0.97 + e; out[z + 2] = b * shade * 0.97 + e; out[z + 3] = 255;
  }
  return { data: o.blur ? boxBlur(out, W, H, o.blur) : out, width: W, height: H, corners: q };
}
// Two passes of a fractional box, each way: close enough to a soft lens.
function boxBlur(d, w, h, radius) {
  const R = Math.ceil(radius), edge = 1 - (R - radius), norm = 1 / (2 * (R - 1) + 1 + 2 * edge);
  let a = d, o = new Uint8ClampedArray(d.length).fill(255);
  const run = (n, start, step) => { // blur n pixels along a line with a sliding window
    for (let c = 0; c < 3; c++) {
      const at = (i) => a[start + c + (i < 0 ? 0 : i >= n ? n - 1 : i) * step];
      let core = 0; for (let i = -(R - 1); i <= R - 1; i++) core += at(i);
      for (let i = 0, z = start + c; i < n; i++, z += step) { o[z] = (core + edge * (at(i - R) + at(i + R))) * norm; core += at(i + R) - at(i - R + 1); }
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) run(w, y * w * 4, 4);
    [a, o] = [o, a === d ? new Uint8ClampedArray(d.length).fill(255) : a];
    for (let x = 0; x < w; x++) run(h, x * 4, w * 4);
    [a, o] = [o, a];
  }
  return a;
}
