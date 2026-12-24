// node --test test/unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECS, answers, page, photograph, jpeg, rng } from './fixtures.mjs';
import { pack, unpack, qrParts, parseQr, parseDesign, capacity, layout, addDays, clip, PAPER } from '../src/sheet.js';
import { read } from '../src/reader.js';
import { series, patterns, sentence, summary, toCsv } from '../src/insights.js';
import { makePdf } from '../src/pdf.js';
import { sheetOps } from '../src/draw.js';
import { TEMPLATES, tidy } from '../src/templates.js';

test('a sheet survives its own square code, as text and as a link', () => {
  for (const s of Object.values(SPECS)) for (const site of [undefined, 'https://sheets.example/']) assert.deepEqual(parseQr(qrParts(s, site).join('')), s);
});
test('damaged, foreign and absurd codes are refused', () => {
  const code = pack(SPECS.symptoms);
  for (const bad of ['', 'https://example.com', 'INKBACK:', `INKBACK:${code.slice(0, -3)}`, `INKBACK:${code.slice(0, 20)}Z${code.slice(21)}`]) assert.equal(parseQr(bad), null, bad);
  assert.equal(parseQr('INKBACK:' + pack({ ...SPECS.symptoms, days: 200 })), null);
  assert.equal(parseQr('INKBACK:' + pack({ ...SPECS.symptoms, items: [] })), null);
  assert.equal(parseDesign('#s=' + code), null); assert.deepEqual(parseDesign('#d=' + code), SPECS.symptoms);
});
test('names in any script are kept, and cut only between characters', () => {
  const spec = { ...SPECS.habits, title: 'Щоденник її', items: [{ type: 'check', name: 'पानी पिया' }, { type: 'check', name: '薬を飲んだ' }, { type: 'check', name: 'Café 🚶' }] };
  assert.deepEqual(unpack(pack(spec)), spec);
  const long = clip('🙂'.repeat(60)); assert.ok(long.length > 0 && !long.includes('\ufffd') && [...long].every((c) => c === '🙂'));
});
test('every template fits on both papers, for the longest month', () => {
  for (const t of TEMPLATES) for (const paper of Object.keys(PAPER)) { const s = tidy({ id: 1, title: t.title, paper, start: '2027-01-01', days: 31, items: t.items }); assert.ok(capacity(s).ok, `${t.key} on ${paper}`); assert.ok(layout(s).cols.length === 31); }
});
test('dates cross months, years and leap days', () => {
  assert.equal(addDays('2027-12-31', 1), '2028-01-01'); assert.equal(addDays('2028-02-28', 1), '2028-02-29'); assert.equal(addDays('2027-03-28', 1), '2027-03-29');
});
test('the PDF is well formed', () => {
  const s = SPECS.symptoms, pdf = Buffer.from(makePdf([{ ...PAPER.a4, ops: sheetOps(s) }], { title: 'Test (one) \\ two' })).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.') && pdf.trimEnd().endsWith('%%EOF')); const at = +/startxref\s+(\d+)/.exec(pdf)[1]; assert.ok(pdf.slice(at).startsWith('xref'));
});

const day = (spec, v) => ({ spec, values: v });
const three = { id: 9, title: 'T', paper: 'a4', start: '2027-01-01', days: 3, items: [{ type: 'scale', name: 'Pain', levels: 5, low: '', high: '' }, { type: 'check', name: '=SUM(1)' }, { type: 'multi', name: 'Pills', parts: ['a', 'b, c'] }] };
test('a day with no marks is not recorded, a blank box on a marked day is a no', () => {
  const d = series([day(three, [[3, null, null], [false, false, true], [[true, false], [false, false], [false, true]]])]);
  assert.deepEqual(d.dates.map(d.isRecorded), [true, false, true]);
  const [pain, sum, pills] = d.items; assert.deepEqual(summary(pain, d.dates), { n: 1, mean: 3, bad: 0 }); assert.deepEqual(summary(sum, d.dates), { n: 2, yes: 1 }); assert.deepEqual(summary(pills, d.dates), { n: 2, done: 2, of: 4 });
});
test('the spreadsheet file cannot smuggle in a formula and quotes its commas', () => {
  const csv = toCsv(series([day(three, [[3, null, null], [false, false, true], [[true, false], [false, false], [false, true]]])]));
  assert.equal(csv, "Date,Pain (1-5),'=SUM(1),Pills: a,\"Pills: b, c\"\r\n2027-01-01,3,0,1,0\r\n2027-01-03,,1,0,1\r\n");
});
test('a strong link is found and described the right way round, and too few days say nothing', () => {
  const r = rng(4), spec = { ...three, days: 31, items: [three.items[0], { type: 'check', name: 'Alcohol' }] }, drank = Array.from({ length: 31 }, () => r() < 0.4), pain = drank.map((_, d) => (d && drank[d - 1] ? 4 : 2) + (r() < 0.3 ? 1 : 0));
  const p = patterns(series([day(spec, [pain, drank])])); assert.equal(p.found.length, 1); assert.equal(p.found[0].lag, 1); assert.equal(sentence(p.found[0]).head, 'Pain was higher after days marked “Alcohol”.');
  assert.equal(patterns(series([day({ ...spec, days: 10 }, [pain.slice(0, 10), drank.slice(0, 10)])])).tested, 0);
});

for (const [name, viaPdf, o] of [['symptoms', true, { turn: 0.05 }], ['habits', true, { turn: Math.PI + 0.06, curl: 1.6 }], ['short', false, { fold: 2 }], ['dense', false, { turn: -0.08, shadow: { depth: 0.4, at: 0.7 } }]]) {
  test(`reads a photo of the ${name} sheet${viaPdf ? ', printed from the real PDF' : ''}`, async () => {
    const spec = SPECS[name], r = rng(21), v = answers(spec, r), pg = await page(spec, v, { scale: 8, styles: ['fill', 'tick', 'cross', 'slash'], rand: r, viaPdf });
    const out = read(await jpeg(photograph(pg.data, 8, spec.paper, { width: 2600, height: 1950, seed: 6, blur: 1, ...o }), 84));
    assert.deepEqual(out.spec, spec); const asked = new Set(out.doubts.map((q) => `${q.item}:${q.day}`)); assert.ok(asked.size <= 6, `${asked.size} questions`);
    spec.items.forEach((it, i) => v[i].forEach((want, d) => { if (!asked.has(`${i}:${d}`)) assert.deepEqual(out.values[i][d], want, `${it.name}, day ${d + 1}`); }));
  });
}
test('a picture with no sheet in it is refused with a reason', () => {
  const w = 900, h = 700, data = new Uint8ClampedArray(w * h * 4), r = rng(2); for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : 90 + r() * 120;
  assert.throws(() => read({ data, width: w, height: h }), (e) => ['nothing', 'qr'].includes(e.code));
});
