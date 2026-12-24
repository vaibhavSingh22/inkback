// A small PDF writer: vector shapes, the embedded typeface, and a picture
// fallback for any label the typeface has no letters for (Hindi, Greek, emoji…).
import fonts from './gen/fonts.js';
import { measure, hasGlyphs } from './draw.js';

const MM = 72 / 25.4;
const n = (v) => +v.toFixed(3);
const rgb = (hex) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return [0, 2, 4].map((i) => n(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
};
const latin1 = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const fromB64 = (s) => latin1(atob(s));

// pages: [{w, h, ops}] in mm. rasterText(op) → {jpeg: base64, w, h, ascent} for foreign scripts.
export function makePdf(pages, { title = '', rasterText } = {}) {
  const objs = []; // each entry: array of strings / byte arrays
  const add = (...parts) => objs.push(parts); // returns object number (1-based)
  const stream = (dict, data) => add(`<< ${dict} /Length ${data.length} >>\nstream\n`, data, '\nendstream');
  const fontIds = {};
  for (const [k, name] of [['regular', 'F1'], ['bold', 'F2']]) {
    const F = fonts[k], ps = `AAAAAA+InkbackSans-${k === 'bold' ? 'Bold' : 'Regular'}`;
    const entries = Object.entries(F.glyphs).sort((a, b) => a[1][0] - b[1][0]);
    const file = stream(`/Filter /FlateDecode /Length1 ${F.ttfLength}`, fromB64(F.ttf));
    const desc = add(`<< /Type /FontDescriptor /FontName /${ps} /Flags 32 /FontBBox [${F.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${F.ascent} /Descent ${F.descent} /CapHeight 668 /StemV ${k === 'bold' ? 140 : 80} /FontFile2 ${file} 0 R >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${ps} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 600 /W [${entries.map(([, [g, w]]) => `${g} [${w}]`).join(' ')}] >>`);
    const hex4 = (v) => v.toString(16).padStart(4, '0');
    const chunks = [];
    for (let i = 0; i < entries.length; i += 100) {
      const c = entries.slice(i, i + 100);
      chunks.push(`${c.length} beginbfchar\n${c.map(([ch, [g]]) => `<${hex4(g)}> <${hex4(ch.charCodeAt(0))}>`).join('\n')}\nendbfchar`);
    }
    const uni = stream('', latin1(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange\n${chunks.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`));
    fontIds[name] = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${ps} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${uni} 0 R >>`);
  }

  const pageIds = [];
  const pagesId = objs.length + 1; objs.push(null);
  for (const { w, h, ops } of pages) {
    const out = [], used = [];
    const X = (v) => n(v * MM), Y = (v) => n((h - v) * MM);
    for (const o of ops) {
      if (o.t === 'text') {
        const weight = o.weight || 'regular';
        if (!o.s) continue;
        if (!hasGlyphs(o.s, weight) && rasterText) {
          const im = rasterText(o);
          const data = fromB64(im.jpeg);
          const id = stream(`/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, data);
          const wmm = im.w / im.scale, hmm = im.h / im.scale;
          const x = o.x - (o.anchor === 'end' ? wmm : o.anchor === 'middle' ? wmm / 2 : 0);
          used.push(id);
          out.push(`q ${n(wmm * MM)} 0 0 ${n(hmm * MM)} ${X(x)} ${Y(o.y - im.ascent / im.scale + hmm)} cm /I${id} Do Q`);
          continue;
        }
        const g = fonts[weight].glyphs, w0 = measure(o.s, o.size, weight);
        const x = o.x - (o.anchor === 'end' ? w0 : o.anchor === 'middle' ? w0 / 2 : 0);
        const hex = [...o.s].map((ch) => (g[ch]?.[0] ?? 0).toString(16).padStart(4, '0')).join('');
        out.push(`BT /${weight === 'bold' ? 'F2' : 'F1'} ${n(o.size * MM)} Tf ${rgb(o.fill)} rg ${X(x)} ${Y(o.y)} Td <${hex}> Tj ET`);
        continue;
      }
      if (o.t === 'image') {
        const id = stream(`/Type /XObject /Subtype /Image /Width ${o.pw} /Height ${o.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, fromB64(o.jpeg));
        used.push(id); out.push(`q ${n(o.w * MM)} 0 0 ${n(o.h * MM)} ${X(o.x)} ${Y(o.y + o.h)} cm /I${id} Do Q`);
        continue;
      }
      if (o.fill) out.push(`${rgb(o.fill)} rg`);
      if (o.stroke) out.push(`${rgb(o.stroke)} RG ${n(o.lw * MM)} w`);
      const op = o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S';
      if (o.t === 'rect' && !o.round) out.push(`${X(o.x)} ${Y(o.y + o.h)} ${n(o.w * MM)} ${n(o.h * MM)} re ${op}`);
      else if (o.t === 'line') out.push(`${X(o.x1)} ${Y(o.y1)} m ${X(o.x2)} ${Y(o.y2)} l S`);
      else if (o.t === 'path') out.push(`1 j 1 J ${o.pts.map((p, i) => `${X(p[0])} ${Y(p[1])} ${i ? 'l' : 'm'}`).join(' ')} ${o.fill ? 'h ' : ''}${op}`);
      else {
        // circle, or a rectangle with round corners, as four Bézier corners
        const rr = o.t === 'circ' ? o.r : o.round, k = rr * 0.5523;
        const x0 = o.t === 'circ' ? o.cx - rr : o.x, y0 = o.t === 'circ' ? o.cy - rr : o.y;
        const x1 = o.t === 'circ' ? o.cx + rr : o.x + o.w, y1 = o.t === 'circ' ? o.cy + rr : o.y + o.h;
        const c = (a, b, d, e, p, q) => `${X(a)} ${Y(b)} ${X(d)} ${Y(e)} ${X(p)} ${Y(q)} c`;
        out.push(`${X(x0 + rr)} ${Y(y0)} m ${X(x1 - rr)} ${Y(y0)} l ${c(x1 - rr + k, y0, x1, y0 + rr - k, x1, y0 + rr)} ${X(x1)} ${Y(y1 - rr)} l ${c(x1, y1 - rr + k, x1 - rr + k, y1, x1 - rr, y1)} ${X(x0 + rr)} ${Y(y1)} l ${c(x0 + rr - k, y1, x0, y1 - rr + k, x0, y1 - rr)} ${X(x0)} ${Y(y0 + rr)} l ${c(x0, y0 + rr - k, x0 + rr - k, y0, x0 + rr, y0)} h ${op}`);
      }
    }
    const content = stream('', latin1(out.join('\n')));
    pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n(w * MM)} ${n(h * MM)}] /Contents ${content} 0 R /Resources << /Font << /F1 ${fontIds.F1} 0 R /F2 ${fontIds.F2} 0 R >> /XObject << ${used.map((i) => `/I${i} ${i} 0 R`).join(' ')} >> >> >>`));
  }
  objs[pagesId - 1] = [`<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${pageIds.length} >>`];
  const utf16 = 'FEFF' + [...title].flatMap((ch) => ch.length > 1 ? [ch.charCodeAt(0), ch.charCodeAt(1)] : [ch.charCodeAt(0)]).map((v) => v.toString(16).padStart(4, '0')).join('');
  const info = add(`<< /Title <${utf16}> /Producer (Inkback) >>`);
  const root = add(`<< /Type /Catalog /Pages ${pagesId} 0 R /ViewerPreferences << /PrintScaling /None >> >>`);

  const chunks = [latin1('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], offsets = [];
  let pos = chunks[0].length;
  const put = (d) => { const b = typeof d === 'string' ? latin1(d) : d; chunks.push(b); pos += b.length; };
  objs.forEach((parts, i) => { offsets.push(pos); put(`${i + 1} 0 obj\n`); parts.forEach(put); put('\nendobj\n'); });
  const xref = pos;
  put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const all = new Uint8Array(pos); let p = 0;
  for (const c of chunks) { all.set(c, p); p += c.length; }
  return all;
}
