import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fonts from '../src/gen/fonts.js';
import { FAMILY, sheetOps, toCanvas } from '../src/draw.js';
import { makePdf } from '../src/pdf.js';
import { PAPER, layout } from '../src/sheet.js';
import { rng, PENS, markStrokes, drawStrokes, marksFor, photograph } from '../src/sim.js';

for (const k of ['regular', 'bold']) GlobalFonts.register(Buffer.from(fonts[k].woff2, 'base64'), FAMILY);

export const SPECS = {
  symptoms: { id: 0x1234abcd, title: 'How I felt', paper: 'a4', start: '2027-01-01', days: 31, items: [
    { type: 'scale', name: 'Pain', levels: 5, low: 'none', high: 'worst' }, { type: 'scale', name: 'Energy', levels: 5, low: 'empty', high: 'full' },
    { type: 'scale', name: 'Sleep', levels: 3, low: 'bad', high: 'good' }, { type: 'multi', name: 'Naproxen', parts: ['Morning', 'Evening'] },
    { type: 'check', name: 'Walk' }, { type: 'check', name: 'Caffeine' }, { type: 'check', name: 'Alcohol' }] },
  habits: { id: 77, title: 'January habits', paper: 'letter', start: '2027-01-01', days: 31, items: ['Read 10 pages', 'Stretch', 'No phone in bed', 'Water', 'Walk', 'Tidy desk', 'Call someone', 'Vitamins'].map((name) => ({ type: 'check', name })) },
  short: { id: 0xffffffff, title: 'Migraine log', paper: 'a4', start: '2027-02-08', days: 14, items: [
    { type: 'scale', name: 'Headache', levels: 5, low: 'none', high: 'severe' }, { type: 'multi', name: 'Tablets', parts: ['Morning', 'Midday', 'Evening', 'Night'] }, { type: 'check', name: 'Period' }, { type: 'check', name: 'Slept badly' }] },
  dense: { id: 5150, title: 'Everything at once', paper: 'a4', start: '2027-03-01', days: 31, items: [
    { type: 'scale', name: 'Mood', levels: 5, low: 'low', high: 'high' }, { type: 'scale', name: 'Anxiety', levels: 5, low: 'calm', high: 'tense' }, { type: 'scale', name: 'Sleep', levels: 5, low: 'bad', high: 'good' },
    { type: 'multi', name: 'Medication', parts: ['Morning', 'Evening'] }, { type: 'check', name: 'Exercise' }, { type: 'check', name: 'Alcohol' }, { type: 'check', name: 'Outside' }, { type: 'check', name: 'Saw someone' }] },
};
export function answers(spec, rand, filled = spec.days) {
  return spec.items.map((it) => Array.from({ length: spec.days }, (_, d) => {
    if (d >= filled) return it.type === 'scale' ? null : it.type === 'check' ? false : it.parts.map(() => false);
    if (it.type === 'scale') return rand() < 0.06 ? null : 1 + Math.floor(rand() * it.levels);
    return it.type === 'check' ? rand() < 0.5 : it.parts.map(() => rand() < 0.6);
  }));
}
export function page(spec, values, { scale = 9, styles = ['fill'], pen = 'blue', rand = rng(1), viaPdf = false } = {}) {
  const { w, h } = PAPER[spec.paper], c = createCanvas(Math.round(w * scale), Math.round(h * scale)), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (!viaPdf) toCanvas(x, sheetOps(spec, { locale: 'en-GB' }), scale);
  return Promise.resolve(viaPdf ? rasterPdf(makePdf([{ w, h, ops: sheetOps(spec, { locale: 'en-GB' }) }]), scale) : null).then((img) => {
    if (img) x.drawImage(img, 0, 0, c.width, c.height);
    for (const [mx, my, r] of marksFor(spec, values)) drawStrokes(x, markStrokes(rand.pick(styles), mx, my, r, rand), PENS[pen], scale);
    return { canvas: c, ctx: x, data: x.getImageData(0, 0, c.width, c.height) };
  });
}
export async function rasterPdf(bytes, scale, keep) {
  const dir = mkdtempSync(join(tmpdir(), 'inkback-')), f = join(dir, 's.pdf');
  writeFileSync(keep || f, bytes);
  execFileSync('pdftoppm', ['-r', String(scale * 25.4), '-png', '-singlefile', keep || f, join(dir, 's')]);
  const img = await loadImage(readFileSync(join(dir, 's.png'))); rmSync(dir, { recursive: true });
  return img;
}
export async function jpeg(photo, quality) {
  const c = createCanvas(photo.width, photo.height), x = c.getContext('2d'), im = x.createImageData(photo.width, photo.height);
  im.data.set(photo.data); x.putImageData(im, 0, 0);
  const buf = c.toBuffer('image/jpeg', quality), back = await loadImage(buf); x.drawImage(back, 0, 0);
  return { data: x.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height, buf };
}
export function savePng(img, path) {
  const c = createCanvas(img.width, img.height), x = c.getContext('2d'), im = x.createImageData(img.width, img.height); im.data.set(img.data); x.putImageData(im, 0, 0); writeFileSync(path, c.toBuffer('image/png'));
}
export { photograph, rng, layout };
