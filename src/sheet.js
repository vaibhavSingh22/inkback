// The sheet: what is on it, where everything sits (in millimetres), and how it
// is packed into the QR code so that any device can read any sheet.

export const PAPER = {
  a4: { w: 297, h: 210, name: 'A4' },
  letter: { w: 279.4, h: 215.9, name: 'US Letter' },
};

const MIN_PITCH = 5; // smallest comfortable row height in mm
const MAX_PITCH = 9;
const ITEM_GAP = 1.6;
const GRID_TOP = 48;
const NOTES_MIN = 14;

export const rowCount = (it) =>
  it.type === 'check' ? 1 : it.type === 'scale' ? it.levels : it.parts.length;

// ---- dates: plain local calendar days, never through UTC strings ----
const DAY = 86400000;
const EPOCH = Date.UTC(2020, 0, 1);
export const toDayNum = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY);
};
export const fromDayNum = (n) => new Date(EPOCH + n * DAY).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromDayNum(toDayNum(iso) + n);
export const weekday = (iso) => new Date(EPOCH + toDayNum(iso) * DAY).getUTCDay();
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const fmtDate = (iso, opts, locale) =>
  new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(new Date(EPOCH + toDayNum(iso) * DAY));

// ---- capacity ----
const available = (paper) => PAPER[paper].h - 10 - NOTES_MIN - 6 - GRID_TOP;
export function capacity(spec) {
  const rows = spec.items.reduce((n, it) => n + rowCount(it), 0);
  const free = available(spec.paper) - Math.max(0, spec.items.length - 1) * ITEM_GAP;
  const max = Math.floor(free / MIN_PITCH);
  return { rows, max, ok: rows > 0 && rows <= max };
}

// ---- layout ----
export function layout(spec) {
  const { w, h } = PAPER[spec.paper];
  const total = spec.items.reduce((n, it) => n + rowCount(it), 0);
  const free = available(spec.paper) - Math.max(0, spec.items.length - 1) * ITEM_GAP;
  const pitchY = Math.min(MAX_PITCH, free / Math.max(1, total));
  const gridX = 68, gridR = w - 20;
  const pitchX = (gridR - gridX) / spec.days;
  const r = Math.min(3.2, 0.4 * Math.min(pitchX, pitchY));

  const cols = Array.from({ length: spec.days }, (_, i) => gridX + pitchX * (i + 0.5));
  const rows = [];
  const blocks = [];
  let y = GRID_TOP;
  spec.items.forEach((it, item) => {
    const n = rowCount(it), top = y;
    for (let sub = 0; sub < n; sub++) {
      rows.push({ item, sub, y: y + pitchY / 2 });
      y += pitchY;
    }
    blocks.push({ item, top, bottom: y });
    y += ITEM_GAP;
  });
  const gridBottom = y - ITEM_GAP;

  // Registration: four corner squares, then a black tick for every row and column.
  const F = 11.5;
  const labelTicks = [24, 38, 52];
  const colTicks = [...labelTicks, ...cols];
  return {
    w, h, r, pitchX, pitchY, cols, rows, blocks, gridX, gridR,
    gridTop: GRID_TOP, gridBottom,
    corners: [[F, F], [w - F, F], [w - F, h - F], [F, h - F]], cornerSize: 5,
    ticks: {
      top: colTicks.map((x) => [x, GRID_TOP - 2.6]),
      bottom: colTicks.map((x) => [x, gridBottom + 2.6]),
      left: rows.map((q) => [17.5, q.y]),
      right: rows.map((q) => [w - 17.5, q.y]),
    },
    tickLong: 2.4, tickShort: 1.2,
    qr: { x: w - 44, y: 9, size: 26 },
    notes: { x: 18, y: gridBottom + 6, w: w - 36, h: h - 10 - (gridBottom + 6) },
  };
}

// ---- QR payload ----
// Common words cost one byte, so a full sheet still makes a QR code a phone can read.
const DICT = ['Morning', 'Midday', 'Evening', 'Night', 'Afternoon', 'none', 'worst', 'low', 'high', 'bad', 'good',
  'awful', 'great', 'Pain', 'Sleep', 'Mood', 'Energy', 'Fatigue', 'Stress', 'Headache', 'Nausea', 'Anxiety', 'Exercise',
  'Water', 'Alcohol', 'Caffeine', 'Medication', 'Meditation', 'Reading', 'Walk', 'poor', 'severe', 'flat', 'bright',
  'Breakfast', 'Lunch', 'Dinner', 'Slept badly', 'Period', 'calm', 'tense', 'empty', 'full'];
const TYPES = ['check', 'scale', 'multi'];
export const MAX_NAME = 40; // bytes

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
export function clip(s, max = MAX_NAME) {
  let out = '';
  for (const ch of String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()) {
    if (enc.encode(out + ch).length > max) break;
    out += ch;
  }
  return out;
}
// QR codes store digits, capitals and a few signs in fewer dots than other text,
// and all of these are safe in a link: two bytes become three characters.
const A41 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ+-.:*';
const toText = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i += 2) { let v = i + 1 < b.length ? b[i] * 256 + b[i + 1] : b[i]; for (let k = i + 1 < b.length ? 3 : 2; k--; v = Math.floor(v / 41)) s += A41[v % 41]; }
  return s;
};
const toBytes = (s) => {
  const out = [];
  for (let i = 0; i < s.length; i += 3) {
    const c = [...s.slice(i, i + 3)].map((ch) => A41.indexOf(ch)); if (c.includes(-1) || c.length === 1) throw new Error('Not an Inkback sheet');
    const v = c.reduce((n, d, k) => n + d * 41 ** k, 0); if (c.length === 3) out.push(v >> 8, v & 255); else out.push(v);
  }
  return Uint8Array.from(out);
};
const checksum = (bytes) => { let c = 0x5a; for (const b of bytes) c = ((c << 1 | c >> 7) ^ b) & 255; return c; };

export function pack(spec) {
  const out = [1, spec.paper === 'letter' ? 1 : 0];
  const id = spec.id >>> 0;
  out.push(id >>> 24, (id >>> 16) & 255, (id >>> 8) & 255, id & 255);
  const start = toDayNum(spec.start);
  out.push(start >> 8, start & 255, spec.days, spec.items.length);
  const str = (s) => {
    const k = DICT.indexOf(s);
    if (k >= 0) return void out.push(128 + k);
    const bytes = enc.encode(clip(s));
    out.push(bytes.length, ...bytes);
  };
  str(spec.title);
  for (const it of spec.items) {
    out.push((TYPES.indexOf(it.type) << 6) | rowCount(it));
    str(it.name);
    if (it.type === 'scale') { str(it.low || ''); str(it.high || ''); }
    if (it.type === 'multi') it.parts.forEach(str);
  }
  out.push(checksum(out));
  return toText(out);
}

export function unpack(code) {
  const b = toBytes(code);
  if (b.length < 12 || b[0] !== 1 || checksum(b.slice(0, -1)) !== b[b.length - 1]) throw new Error('Not an Inkback sheet');
  let p = 10;
  const str = () => {
    const n = b[p++];
    if (n >= 128) return DICT[n - 128] ?? '';
    const s = dec.decode(b.slice(p, p + n));
    p += n;
    return s;
  };
  const spec = {
    id: ((b[2] << 24) | (b[3] << 16) | (b[4] << 8) | b[5]) >>> 0,
    paper: b[1] & 1 ? 'letter' : 'a4',
    start: fromDayNum((b[6] << 8) | b[7]), days: b[8], title: str(), items: [],
  };
  for (let i = 0; i < b[9]; i++) {
    const head = b[p++], type = TYPES[head >> 6], n = head & 63, name = str();
    if (type === 'check') spec.items.push({ type, name });
    else if (type === 'scale') spec.items.push({ type, name, levels: n, low: str(), high: str() });
    else if (type === 'multi') spec.items.push({ type, name, parts: Array.from({ length: n }, str) });
    else throw new Error('Not an Inkback sheet');
  }
  return spec;
}

const PREFIX = 'INKBACK:';
// With a site address the code is a link, so a phone's own camera opens the reader.
export const qrParts = (spec, site) => [site ? site.replace(/#.*$/, '') + '#s=' : PREFIX, pack(spec)];
export function parseQr(text) {
  return decode(/(?:^INKBACK:|#s=)([0-9A-Z+\-.:*]+)$/.exec(text || '')?.[1]);
}
// A design somebody shared: the same code behind a different word, so that opening it
// starts a new sheet and not a reading.
export const parseDesign = (hash) => decode(/^#d=([0-9A-Z+\-.:*]+)$/.exec(hash || '')?.[1]);
function decode(code) {
  try { const s = unpack(code); return s.days >= 1 && s.days <= 31 && capacity(s).ok ? s : null; } catch { return null; }
}

const A32 = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const shortId = (id) => { let s = '', n = id >>> 0; for (let i = 0; i < 6; i++) { s = A32[n & 31] + s; n >>>= 5; } return s; };
export const newId = () => crypto.getRandomValues(new Uint32Array(1))[0];
export const sheetKey = (spec) => `${shortId(spec.id)}-${spec.start}`;
