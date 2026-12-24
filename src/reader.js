// The reader: a photo of a sheet in, the marks out. Plain pixel arithmetic,
// no model and no network.
//   1. find the QR code, which says what the sheet is and which way up it is
//   2. find the four corner squares, and undo the camera angle
//   3. find every black tick around the edge, and undo the paper's bend
//   4. measure how much ink sits inside each box, against the paper around it
import jsQR from 'jsqr';
import { PAPER, layout, parseQr } from './sheet.js';

// ---------- small linear algebra ----------
export function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-12) return null;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const k = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= k * A[i][c];
      b[r] -= k * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c];
    b[i] /= A[i][i];
  }
  return b;
}
export function homography(src, dst) {
  const A = [], b = [];
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(u, v);
  });
  const s = solve(A, b);
  return s && [...s, 1];
}
export const project = (H, x, y) => {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };

// ---------- image planes ----------
// Darkest channel: blue, red and black ink all come out dark.
function planes(img) {
  const { data, width: w, height: h } = img, g = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = Math.min(data[p], data[p + 1], data[p + 2]);
  // Paper brightness: a high percentile per block, smoothed, so shadows cancel out.
  const B = Math.max(16, Math.round(Math.max(w, h) / 56)), bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  let bg = new Float32Array(bw * bh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    hist.fill(0); let n = 0;
    for (let y = by * B; y < Math.min(h, by * B + B); y += 2) for (let x = bx * B; x < Math.min(w, bx * B + B); x += 2) { hist[g[y * w + x]]++; n++; }
    let k = 255, left = n * 0.12; while (k > 0 && (left -= hist[k]) > 0) k--;
    bg[by * bw + bx] = k;
  }
  const max3 = new Float32Array(bg.length);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const v = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (y + j >= 0 && y + j < bh && x + i >= 0 && x + i < bw) v.push(bg[(y + j) * bw + x + i]);
    v.sort((a, b) => b - a); max3[y * bw + x] = v[Math.min(2, v.length - 1)];
  }
  bg = max3;
  const paper = (x, y) => {
    const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5)), fy = Math.min(bh - 1, Math.max(0, y / B - 0.5));
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), a = fx - x0, b = fy - y0;
    return (bg[y0 * bw + x0] * (1 - a) + bg[y0 * bw + x1] * a) * (1 - b) + (bg[y1 * bw + x0] * (1 - a) + bg[y1 * bw + x1] * a) * b;
  };
  return { g, w, h, paper };
}
function sample(P, x, y) {
  if (x < 0 || y < 0 || x >= P.w - 1 || y >= P.h - 1) return 255;
  const x0 = x | 0, y0 = y | 0, a = x - x0, b = y - y0, i = y0 * P.w + x0, g = P.g;
  return (g[i] * (1 - a) + g[i + 1] * a) * (1 - b) + (g[i + P.w] * (1 - a) + g[i + P.w + 1] * a) * b;
}
const dark = (P, x, y) => 1 - sample(P, x, y) / Math.max(1, P.paper(x, y));

export function shrink(img, max) {
  const k = Math.max(img.width, img.height) / max;
  if (k <= 1.02) return { img, k: 1 };
  const w = Math.round(img.width / k), h = Math.round(img.height / k), out = new Uint8ClampedArray(w * h * 4), s = img.data;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * img.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / w));
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0, p = (j * img.width + x0) * 4; i < x1; i++, p += 4) { r += s[p]; g += s[p + 1]; b += s[p + 2]; n++; }
      const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { img: { data: out, width: w, height: h }, k };
}
function crop(img, x, y, w, h) {
  x = Math.max(0, x | 0); y = Math.max(0, y | 0); w = Math.min(img.width - x, w | 0); h = Math.min(img.height - y, h | 0);
  const d = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) d.set(img.data.subarray(((y + j) * img.width + x) * 4, ((y + j) * img.width + x + w) * 4), j * w * 4);
  return { data: d, width: w, height: h };
}

// ---------- 1. QR ----------
function findQr(full, thorough) {
  const attempt = (img, k, ox, oy) => {
    const q = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    const spec = q && parseQr(q.data);
    if (!spec) return null;
    const L = q.location;
    return { spec, quad: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map((p) => [p.x * k + ox, p.y * k + oy]) };
  };
  const long = Math.max(full.width, full.height);
  if (!thorough) for (const size of [1500, 2300]) {
    if (size > long * 1.4) continue;
    const s = shrink(full, size), hit = attempt(s.img, s.k, 0, 0);
    if (hit) return hit;
  }
  if (!thorough) return null;
  // Closer looks: overlapping tiles at full detail.
  const tw = full.width * 0.5, th = full.height * 0.5;
  for (const ty of [0, 0.5, 0.25]) for (const tx of [0, 0.5, 0.25]) {
    const x = full.width * tx, y = full.height * ty, s = shrink(crop(full, x, y, tw, th), 1600), hit = attempt(s.img, s.k, x | 0, y | 0);
    if (hit) return hit;
  }
  return null;
}

// ---------- 2. corner squares ----------
function shapes(P) {
  const { w, h } = P, bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bin[y * w + x] = 1 - P.g[y * w + x] / Math.max(1, P.paper(x, y)) > 0.5 ? 1 : 0;
  const stack = new Int32Array(w * h), out = [], bars = [], minA = (Math.max(w, h) * 0.006) ** 2, maxA = (Math.max(w, h) * 0.05) ** 2;
  for (let i = 0; i < bin.length; i++) {
    if (bin[i] !== 1) continue;
    let sp = 0, n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack[sp++] = i; bin[i] = 2;
    while (sp) {
      const p = stack[--sp], x = p % w, y = (p / w) | 0;
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bin[p - 1] === 1) { bin[p - 1] = 2; stack[sp++] = p - 1; }
      if (x < w - 1 && bin[p + 1] === 1) { bin[p + 1] = 2; stack[sp++] = p + 1; }
      if (y > 0 && bin[p - w] === 1) { bin[p - w] = 2; stack[sp++] = p - w; }
      if (y < h - 1 && bin[p + w] === 1) { bin[p + w] = 2; stack[sp++] = p + w; }
    }
    if (n < 14 || n > maxA || x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue;
    const cx = sx / n, cy = sy / n, a = sxx / n - cx * cx, b = syy / n - cy * cy, c = sxy / n - cx * cy;
    const t = Math.sqrt(((a - b) / 2) ** 2 + c * c), l1 = (a + b) / 2 + t, l2 = (a + b) / 2 - t;
    // A solid quadrilateral has area ≈ 12·√(λ1·λ2); rings, letters and lines do not.
    const solid = n / (12 * Math.sqrt(Math.max(1e-6, l1 * l2)));
    if (n >= minA && solid > 0.86 && solid < 1.12 && l1 / l2 < 7) out.push({ x: cx, y: cy, area: n });
    if (n < maxA / 8 && solid > 0.78 && l1 / l2 > 1.7 && l1 / l2 < 12) bars.push([cx, cy]);
  }
  return { squares: out, bars };
}

// A blurred code defeats an ordinary decoder. But the corner squares survive blur
// and say exactly where the code must be, so read it dot by dot and redraw it sharp.
const FINDER = Array.from({ length: 49 }, (_, i) => { const x = Math.abs((i % 7) - 3), y = Math.abs(((i / 7) | 0) - 3), m = Math.max(x, y); return m === 2 ? -1 : 1; });
// Undo a blur of `soft` dots: guess the dots, blur the guess, correct by the difference.
function redraw(v, n, soft) {
  const k1 = Math.exp(-1 / (2 * soft * soft)), k2 = k1 ** 4, sum = 1 + 2 * k1 + 2 * k2;
  const blur = (a) => {
    let o = a;
    for (const [dx, dy] of [[1, 0], [0, 1]]) { const f = o, at = (p, q) => (p < 0 || q < 0 || p >= n || q >= n ? 0 : f[q * n + p]); o = f.map((x, z) => { const i = z % n, j = (z / n) | 0; return (x + k1 * (at(i - dx, j - dy) + at(i + dx, j + dy)) + k2 * (at(i - 2 * dx, j - 2 * dy) + at(i + 2 * dx, j + 2 * dy))) / sum; }); }
    return o;
  };
  const sorted = [...v].sort((a, b) => a - b), lo = sorted[(n * n * 0.03) | 0], hi = sorted[(n * n * 0.97) | 0], want = v.map((x) => (x - lo) / (hi - lo || 1));
  let g = want.slice();
  for (let i = 0; i < 25; i++) { const b = blur(g); g = g.map((x, z) => Math.min(1, Math.max(0, x + want[z] - b[z]))); }
  const K = 4, W = (n + 8) * K, out = new Uint8ClampedArray(W * W * 4).fill(255);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (g[j * n + i] > 0.5) for (let q = 0; q < K; q++) for (let p = 0; p < K; p++) { const o = (((j + 4) * K + q) * W + (i + 4) * K + p) * 4; out[o] = out[o + 1] = out[o + 2] = 0; }
  return [out, W, W];
}
function qrFromCorners(P, all) {
  const c = [...all].sort((a, b) => b.area - a.area).slice(0, 8), sets = [];
  for (const p of c) for (const q of c) for (const r of c) for (const t of c) {
    if (p === q || p === r || p === t || q === r || q === t || r === t) continue;
    const quad = [p, q, r, t].map((s) => [s.x, s.y]); if (!convex(quad)) continue;
    const side = (i, j) => Math.hypot(quad[i][0] - quad[j][0], quad[i][1] - quad[j][1]);
    const wide = side(0, 1) + side(3, 2), tall = side(1, 2) + side(0, 3), ar = wide / tall;
    const areas = [p, q, r, t].map((s) => s.area);
    if (ar < 0.95 || ar > 2.2 || Math.max(...areas) > 5 * Math.min(...areas)) continue;
    sets.push({ quad, size: wide * tall });
  }
  sets.sort((a, b) => b.size - a.size);
  for (const { quad } of sets.slice(0, 24)) for (const paper of Object.keys(PAPER)) {
    const { w, h } = PAPER[paper], F = 11.5, S = 26, X = w - 44, Y = 9;
    const H = homography([[F, F], [w - F, F], [w - F, h - F], [F, h - F]], quad); if (!H) continue;
    const sizes = [];
    for (let n = 25; n <= 69; n += 4) {
      const m = S / n, eyes = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5]].map(([i, j]) => {
        let top = { s: -9 };
        const look = (x0, y0, R, st) => { for (let dy = -R; dy <= R + 1e-9; dy += st) for (let dx = -R; dx <= R + 1e-9; dx += st) {
          let on = 0, off = 0;
          for (let k = 0; k < 49; k++) { const v = dark(P, ...project(H, X + (i + (k % 7) - 3) * m + x0 + dx, Y + (j + ((k / 7) | 0) - 3) * m + y0 + dy)); if (FINDER[k] > 0) on += v; else off += v; }
          const s = on / 33 - off / 16; if (s > top.s) top = { s, dx: x0 + dx, dy: y0 + dy };
        } };
        look(0, 0, 1.6, 0.4); look(top.dx, top.dy, 0.3, 0.1);
        return { s: top.s, x: X + i * m + top.dx, y: Y + j * m + top.dy };
      });
      sizes.push({ s: Math.min(...eyes.map((e) => e.s)), n, eyes });
    }
    sizes.sort((a, b) => b.s - a.s);
    if (sizes[0].s < 0.22) continue;
    for (const { n, eyes: [a, b, d] } of sizes.slice(0, 4)) {
      const span = n - 7, v = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        let t = 0;
        for (const [e, f] of [[0, 0], [-0.2, 0], [0.2, 0], [0, -0.2], [0, 0.2]]) { const u = (i + e - 3) / span, z = (j + f - 3) / span; t += dark(P, ...project(H, a.x + (b.x - a.x) * u + (d.x - a.x) * z, a.y + (b.y - a.y) * u + (d.y - a.y) * z)); }
        v[j * n + i] = t / 5;
      }
      // the row of alternating dots between the eyes tells a right size from a near miss
      let beat = 0; for (let i = 8; i < n - 8; i++) beat += (i % 2 ? -1 : 1) * (v[6 * n + i] + v[i * n + 6]);
      if (beat / (n - 16) < 0.12) continue;
      for (const soft of [0.45, 0.6, 0.3, 0.75]) {
        const spec = parseQr(jsQR(...redraw(v, n, soft), { inversionAttempts: 'dontInvert' })?.data);
        if (spec && spec.paper === paper) return { spec, corners: quad };
      }
    }
  }
  return null;
}

// How well does a homography explain the sheet? Black ticks should be black and
// the gaps between them should not be.
function tickScore(P, L, H, every = 1) {
  let hit = 0, n = 0;
  const test = (list, dx, dy) => {
    for (let i = 0; i < list.length; i += every) {
      const [x, y] = list[i], a = project(H, x, y), b = project(H, x + dx, y + dy);
      hit += (dark(P, a[0], a[1]) > 0.42 ? 1 : 0) - (dark(P, b[0], b[1]) > 0.42 ? 1 : 0); n++;
    }
  };
  test(L.ticks.top, 0, 2.4); test(L.ticks.bottom, 0, -2.4); test(L.ticks.left, 2.4, 0); test(L.ticks.right, -2.4, 0);
  return hit / n;
}
const convex = (q) => {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [q[i], q[(i + 1) % 4], q[(i + 2) % 4]], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (z <= 0) return false; s += z;
  }
  return s > 0;
};
function findCorners(P, L, quad, all, bars) {
  const ticks = Object.values(L.ticks).flat();
  let best = null;
  const consider = (pts) => {
    const c = pts.map((p) => [p.x, p.y]);
    if (!convex(c)) return;
    const areas = pts.map((p) => p.area); if (Math.max(...areas) / Math.min(...areas) > 6) return;
    const H = homography(L.corners, c); if (!H) return;
    if (quad) {
      // the QR code must land where the QR code is
      const q = L.qr, side = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]);
      const e = [[q.x, q.y], [q.x + q.size, q.y], [q.x + q.size, q.y + q.size], [q.x, q.y + q.size]].reduce((m, p, i) => { const r = project(H, ...p); return Math.max(m, Math.hypot(r[0] - quad[i][0], r[1] - quad[i][1])); }, 0);
      if (e > side * 0.22) return;
    }
    // share of the expected ticks that have a tick-shaped blob within reach, bend allowed
    const back = homography(c, L.corners); if (!back) return;
    const at = bars.map(([x, y]) => project(back, x, y));
    let hit = 0; for (const [x, y] of ticks) if (at.some((p) => Math.abs(p[0] - x) < 2.8 && Math.abs(p[1] - y) < 4.5)) hit++;
    const s = Math.max(hit / ticks.length, tickScore(P, L, H, 3));
    if (!best || s > best.s) best = { H, s, c };
  };
  if (quad) {
    const [tl, tr, , bl] = quad, q = L.qr;
    const ux = [(tr[0] - tl[0]) / q.size, (tr[1] - tl[1]) / q.size], uy = [(bl[0] - tl[0]) / q.size, (bl[1] - tl[1]) / q.size];
    const guess = L.corners.map(([x, y]) => [tl[0] + ux[0] * (x - q.x) + uy[0] * (y - q.y), tl[1] + ux[1] * (x - q.x) + uy[1] * (y - q.y)]);
    const px = Math.hypot(...ux), py = Math.hypot(...uy), want = L.cornerSize ** 2 * px * py;
    const near = guess.map((p, i) => {
      const reach = [0.45, 0.16, 0.45, 0.6][i] * Math.hypot(L.w * px, L.h * py);
      return all.filter((s) => s.area > want * 0.2 && s.area < want * 4).map((s) => ({ ...s, d: Math.hypot(s.x - p[0], s.y - p[1]) })).filter((s) => s.d < reach).sort((a, b) => a.d / reach + Math.abs(Math.log(a.area / want)) - b.d / reach - Math.abs(Math.log(b.area / want))).slice(0, i === 1 ? 4 : 9);
    });
    for (const b of near[1]) for (const a of near[0]) for (const c of near[2]) for (const d of near[3]) if (a !== b && c !== d) consider([a, b, c, d]);
  }
  if (!best || best.s <= 0.35) {
    // Extreme angles, or no QR: try every plausible set of four, any way up.
    const c = [...all].sort((a, b) => b.area - a.area).slice(0, 14);
    for (const p of c) for (const q of c) for (const r of c) for (const s of c) if (p !== q && p !== r && p !== s && q !== r && q !== s && r !== s) consider([p, q, r, s]);
  }
  return best && best.s > 0.35 ? best : null;
}

// Centre of a dark blob near a point: weighted centroid, repeated.
function centre(P, x, y, half) {
  for (let k = 0; k < 4; k++) {
    let s = 0, sx = 0, sy = 0; const step = Math.max(0.5, half / 12);
    for (let j = -half; j <= half; j += step) for (let i = -half; i <= half; i += step) {
      const d = Math.max(0, dark(P, x + i, y + j) - 0.35);
      s += d; sx += d * i; sy += d * j;
    }
    if (s < 1) return null;
    x += sx / s; y += sy / s;
    if (Math.hypot(sx / s, sy / s) < 0.05) break;
  }
  return [x, y];
}

// ---------- 3. bend ----------
// Each tick says how far the page has strayed at that point on the edge. A Coons
// patch carries those four edge curves smoothly across the inside.
function bend(P, L, H) {
  const curve = (list, axis, long, short) => {
    const score = (x, y) => {
      let ins = 0, outs = 0;
      for (let j = -1; j <= 1; j += 0.5) for (let i = -1; i <= 1; i += 0.5) ins += dark(P, ...project(H, x + (i * short) / 2.4, y + (j * long) / 2.4));
      for (const s of [-1, 1]) for (const [i, j] of [[s * (short / 2 + 0.7), 0], [s * (short / 2 + 0.7), long / 3], [s * (short / 2 + 0.7), -long / 3], [0, s * (long / 2 + 0.7)]]) outs += dark(P, ...project(H, x + i, y + j));
      return ins / 25 - outs / 8;
    };
    // Start where the page strays least (next to a corner) and carry the drift along.
    const follow = (order) => {
      const got = []; let prev = null, before = null;
      for (const [x, y] of order) {
        const g = prev ? [prev[1] + (before ? (prev[1] - before[1]) * 0.7 : 0), prev[2] + (before ? (prev[2] - before[2]) * 0.7 : 0)] : [0, 0];
        let best = { s: -9 };
        const look = (cx, cy, r, st) => { for (let dy = -r; dy <= r + 1e-9; dy += st) for (let dx = -r; dx <= r + 1e-9; dx += st) { const s = score(x + cx + dx, y + cy + dy) - 0.01 * Math.hypot(dx, dy); if (s > best.s) best = { s, dx: cx + dx, dy: cy + dy }; } };
        look(...g, prev ? 1.2 : 2.8, 0.4); look(best.dx, best.dy, 0.3, 0.1);
        if (best.s > 0.3) { before = prev; prev = [axis === 'x' ? x : y, best.dx, best.dy, best.s]; got.push(prev); }
      }
      return got;
    };
    const there = follow(list), back = follow([...list].reverse()), sum = (a) => a.reduce((n, q) => n + q[3], 0);
    const pts = (sum(there) >= sum(back) ? there : back).sort((a, b) => a[0] - b[0]);
    // drop ticks that disagree with their neighbours (a thumb, a pen stroke, a fold)
    const ok = pts.filter((p, i) => {
      const near = pts.slice(Math.max(0, i - 3), i + 4);
      return Math.hypot(p[1] - median(near.map((q) => q[1])), p[2] - median(near.map((q) => q[2]))) < 0.6;
    });
    return { ok, share: ok.length / list.length, at(t) {
      if (!ok.length) return [0, 0];
      if (t <= ok[0][0]) return [ok[0][1], ok[0][2]];
      for (let i = 1; i < ok.length; i++) if (t <= ok[i][0]) { const a = ok[i - 1], b = ok[i], k = (t - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
      const e = ok[ok.length - 1]; return [e[1], e[2]];
    } };
  };
  const T = curve(L.ticks.top, 'x', L.tickLong, L.tickShort), B = curve(L.ticks.bottom, 'x', L.tickLong, L.tickShort);
  const Lf = curve(L.ticks.left, 'y', L.tickShort, L.tickLong), Rt = curve(L.ticks.right, 'y', L.tickShort, L.tickLong);
  const x0 = L.ticks.left[0][0], x1 = L.ticks.right[0][0], y0 = L.ticks.top[0][1], y1 = L.ticks.bottom[0][1];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const c00 = mid(T.at(x0), Lf.at(y0)), c10 = mid(T.at(x1), Rt.at(y0)), c01 = mid(B.at(x0), Lf.at(y1)), c11 = mid(B.at(x1), Rt.at(y1));
  const shift = (x, y) => {
    const u = Math.min(1, Math.max(0, (x - x0) / (x1 - x0))), v = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
    const t = T.at(x), b = B.at(x), l = Lf.at(y), r = Rt.at(y);
    return [0, 1].map((k) => (1 - v) * t[k] + v * b[k] + (1 - u) * l[k] + u * r[k] - ((1 - u) * (1 - v) * c00[k] + u * (1 - v) * c10[k] + (1 - u) * v * c01[k] + u * v * c11[k]));
  };
  const seen = (T.ok.length + B.ok.length + Lf.ok.length + Rt.ok.length) / (2 * L.ticks.top.length + 2 * L.ticks.left.length);
  return { map: (x, y) => { const d = shift(x, y); return project(H, x + d[0], y + d[1]); }, seen };
}

// ---------- 4. ink ----------
function measureInk(P, L, map, spec) {
  const N = 11, r = L.r, cells = [];
  for (const row of L.rows) {
    const round = spec.items[row.item].type === 'scale';
    for (let day = 0; day < L.cols.length; day++) {
      const cx = L.cols[day], cy = row.y;
      // paper right beside the box
      const around = [];
      const e = r + Math.min(L.pitchX, L.pitchY) * 0.5 - r * 0.5 + 0.15;
      for (const [i, j] of [[-e, -e], [e, -e], [-e, e], [e, e], [0, -e], [0, e], [-e, 0], [e, 0]]) around.push(sample(P, ...map(cx + i, cy + j)));
      around.sort((a, b) => b - a);
      const white = Math.max(1, around[2]);
      const lim = r * (round ? 0.8 : 0.82);
      // A crease or the edge of a shadow carries on past the box; a pen mark stops. So
      // darkness found in the gaps on both opposite sides is not ink.
      const dark = (x, y) => 1 - sample(P, ...map(cx + x, cy + y)) / white, gap = r * 1.25, up = [], across = [];
      for (let i = 0; i < N; i++) { const t = ((i + 0.5) / N * 2 - 1) * lim; up.push(Math.max(0, Math.min(dark(t, -gap), dark(t, gap)))); across.push(Math.max(0, Math.min(dark(-gap, t), dark(gap, t)))); }
      let s = 0, n = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const dx = ((i + 0.5) / N * 2 - 1) * lim, dy = ((j + 0.5) / N * 2 - 1) * lim;
        if (round && dx * dx + dy * dy > lim * lim) continue;
        const d = dark(dx, dy) - Math.max(up[i], across[j]);
        s += Math.min(1, Math.max(0, (d - 0.13) / 0.35)); n++;
      }
      cells.push({ row, day, ink: s / n });
    }
  }
  return cells;
}

export function decide(spec, L, cells) {
  // Whatever an empty box of each kind measures in this photo becomes the zero.
  for (const round of [true, false]) {
    const set = cells.filter((c) => (spec.items[c.row.item].type === 'scale') === round);
    const v = set.map((c) => c.ink).sort((a, b) => a - b), zero = v.length ? Math.min(0.05, v[Math.floor(v.length * 0.35)]) : 0;
    set.forEach((c) => { c.ink = Math.max(0, c.ink - zero); });
  }
  // How dark is this person's pen? A faint pencil gets a gentler test than a felt tip.
  // Below LOW is blank, above HIGH is a mark, and anything between becomes a question.
  const usual = median(cells.map((c) => c.ink).filter((v) => v > 0.045));
  const HIGH = Math.min(0.09, Math.max(0.045, usual * 0.3)), LOW = HIGH / 2;
  const at = {};
  cells.forEach((c) => { (at[c.row.item] ||= {})[c.day] ||= []; at[c.row.item][c.day][c.row.sub] = c.ink; });
  const values = spec.items.map(() => Array(spec.days).fill(null)), doubts = [];
  spec.items.forEach((it, i) => {
    for (let d = 0; d < spec.days; d++) {
      const ink = at[i][d];
      if (it.type === 'scale') {
        const order = ink.map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]), [top, second] = [order[0], order[1] || [0, 0]];
        if (top[0] >= LOW) {
          values[i][d] = it.levels - top[1];
          if (top[0] < HIGH) doubts.push({ item: i, day: d, why: 'faint' });
          else if (second[0] >= HIGH && second[0] > top[0] * 0.42) doubts.push({ item: i, day: d, why: 'two' });
        }
      } else {
        const on = ink.map((v) => v >= (LOW + HIGH) / 2);
        if (ink.some((v) => v >= LOW && v < HIGH)) doubts.push({ item: i, day: d, why: 'faint' });
        values[i][d] = it.type === 'check' ? on[0] : on;
      }
    }
  });
  return { values, doubts };
}

// Straighten the page into a flat picture, for people to check the reading against.
export function flatten(img, map, L, scale, box = { x: 0, y: 0, w: L.w, h: L.h }) {
  const w = Math.round(box.w * scale), h = Math.round(box.h * scale), out = new Uint8ClampedArray(w * h * 4), s = img.data, W = img.width, G = 12;
  const gw = Math.ceil(w / G) + 1, gh = Math.ceil(h / G) + 1, mesh = new Float32Array(gw * gh * 2);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const p = map(box.x + (i * G) / scale, box.y + (j * G) / scale); mesh[(j * gw + i) * 2] = p[0]; mesh[(j * gw + i) * 2 + 1] = p[1]; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (x / G) | 0, j = (y / G) | 0, a = x / G - i, b = y / G - j, m = (j * gw + i) * 2, n = m + gw * 2;
    const X = (mesh[m] * (1 - a) + mesh[m + 2] * a) * (1 - b) + (mesh[n] * (1 - a) + mesh[n + 2] * a) * b;
    const Y = (mesh[m + 1] * (1 - a) + mesh[m + 3] * a) * (1 - b) + (mesh[n + 1] * (1 - a) + mesh[n + 3] * a) * b;
    const o = (y * w + x) * 4; out[o + 3] = 255;
    if (X < 0 || Y < 0 || X >= W - 1 || Y >= img.height - 1) { out[o] = out[o + 1] = out[o + 2] = 235; continue; }
    const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, p = (yi * W + xi) * 4, q = p + W * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (s[p + c] * (1 - fx) + s[p + 4 + c] * fx) * (1 - fy) + (s[q + c] * (1 - fx) + s[q + 4 + c] * fx) * fy;
  }
  return { data: out, width: w, height: h };
}

export class ReadError extends Error { constructor(code, message) { super(message); this.code = code; } }

// img: {data, width, height} (RGBA). known: a spec to use if the QR code cannot be read.
export function read(img, { known, zoom = 6 } = {}) {
  const { img: work, k } = shrink(img, 2800), P = planes(work), { squares: all, bars } = shapes(P);
  let qr = findQr(img), guided = null;
  if (!qr) guided = qrFromCorners(P, all);
  if (!qr && !guided) qr = findQr(img, true);
  const spec = qr?.spec || guided?.spec || known;
  if (!spec) throw new ReadError(all.length >= 4 ? 'qr' : 'nothing', 'No Inkback code found in this photo.');
  const L = layout(spec);
  const found = guided ? { H: homography(L.corners, guided.corners), c: guided.corners, s: 0 } : findCorners(P, L, qr && qr.quad.map(([x, y]) => [x / k, y / k]), all, bars);
  if (!found) throw new ReadError('corners', 'Could not see all four corner squares.');
  const scale = Math.hypot(found.c[1][0] - found.c[0][0], found.c[1][1] - found.c[0][1]) / (L.corners[1][0] - L.corners[0][0]);
  const fine = found.c.map(([x, y]) => centre(P, x, y, L.cornerSize * 0.8 * scale) || [x, y]);
  let H = homography(L.corners, fine);
  if (!H) H = found.H;
  const B = bend(P, L, H);
  if (B.seen < 0.55) throw new ReadError('edges', 'Part of the page is hidden or too blurred to line up.');
  const cells = measureInk(P, L, B.map, spec), res = decide(spec, L, cells);
  return { spec, ...res, cells, layout: L, fromQr: !!(qr || guided), quality: { pxPerMm: scale, ticks: B.seen }, map: B.map, work, flat: zoom ? flatten(work, B.map, L, zoom) : null };
}
