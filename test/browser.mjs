// The whole journey in a real browser: design, PDF, pen, photo, corrections, exports,
// backup, offline. Needs Playwright with Chromium, and pdftoppm.
//   node tools/build.mjs && node test/browser.mjs [artifact]
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { answers, photograph, jpeg, rng } from './fixtures.mjs';
import { marksFor, markStrokes, drawStrokes, PENS } from '../src/sim.js';
import { PAPER } from '../src/sheet.js';

const root = new URL('../dist/', import.meta.url).pathname + (process.argv[2] === 'artifact' ? 'artifact' : 'site'), pwa = !root.endsWith('artifact');
if (!existsSync(join(root, 'index.html'))) throw new Error('Build first: node tools/build.mjs');
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const out = mkdtempSync(join(tmpdir(), 'inkback-e2e-'));
const type = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const p = normalize(decodeURIComponent(q.url.split(/[?#]/)[0])), f = join(root, p === '/' ? 'index.html' : p); if (!existsSync(f)) return void r.writeHead(404).end(); r.writeHead(200, { 'content-type': type[extname(f)] || 'application/octet-stream' }).end(readFileSync(f)); });
await new Promise((ok) => srv.listen(0, ok));
const url = `http://localhost:${srv.address().port}/`, browser = await chromium.launch(), problems = [], away = [];
const open = async (options = {}) => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], ...options }), p = await c.newPage();
  p.on('pageerror', (e) => problems.push('page error: ' + e.message)); p.on('console', (m) => m.type() === 'error' && problems.push('console: ' + m.text()));
  p.on('request', (r) => { if (!r.url().startsWith(url) && !/^(blob|data):/.test(r.url())) away.push(r.url()); });
  await p.goto(url); await p.waitForSelector('.gallery button'); return [p, c];
};
const file = async (p, act) => { const [d] = await Promise.all([p.waitForEvent('download'), act()]), f = join(out, d.suggestedFilename()); await d.saveAs(f); return f; };
const state = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('inkback', 1); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('state'); g.onsuccess = () => { r.result.close(); ok(g.result); }; }; }));
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
// print a page of the downloaded PDF, mark it by hand, photograph it
async function snap(pdf, number, spec, values, name, camera = {}) {
  const scale = 8, base = join(out, `p${number}`); execFileSync('pdftoppm', ['-r', String(scale * 25.4), '-f', String(number), '-l', String(number), '-png', '-singlefile', pdf, base]);
  const img = await loadImage(readFileSync(base + '.png')), { w, h } = PAPER[spec.paper], c = createCanvas(Math.round(w * scale), Math.round(h * scale)), x = c.getContext('2d'), r = rng(number); x.drawImage(img, 0, 0, c.width, c.height);
  for (const [mx, my, rr] of marksFor(spec, values)) drawStrokes(x, markStrokes(r.pick(['fill', 'tick', 'cross']), mx, my, rr, r), PENS.blue, scale);
  if (camera.write) drawStrokes(x, [[[40, h - 24], [60, h - 28], [80, h - 22], [110, h - 27], [140, h - 23]]], PENS.blue, scale);
  const shot = await jpeg(photograph(x.getImageData(0, 0, c.width, c.height), scale, spec.paper, { width: 2600, height: 1950, seed: number, blur: 1, turn: 0.05, ...camera }), 85), f = join(out, name); writeFileSync(f, shot.buf); return f;
}
const add = async (p, f) => { await p.click('.top nav a[href="#read"]'); await p.setInputFiles('#rd-file', f); await p.waitForSelector('#rv-save, .err', { timeout: 30000 }); };

const tests = {
  async 'the demo sheet takes a tap, a scribble and a photo'() {
    const [p, c] = await open(), box = await p.locator('#demo-ink').boundingBox(), pixels = () => p.evaluate(() => { const c = document.getElementById('demo-ink'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 40; return n; });
    const at = (x, y) => [box.x + (x / 297) * box.width, box.y + (y / 210) * box.height], before = await pixels();
    await p.locator('#demo-ink').scrollIntoViewIfNeeded(); await p.mouse.move(...at(120, 180)); await p.mouse.down(); await p.mouse.move(...at(150, 186), { steps: 6 }); await p.mouse.move(...at(180, 181), { steps: 6 }); await p.mouse.up();
    assert.ok(await pixels() > before, 'the scribble shows'); await p.click('#demo-undo'); assert.equal(await pixels(), before, 'undo takes it away');
    await p.click('#demo-fill'); await p.click('#demo-shoot'); await p.waitForSelector('#demo-strips .strip', { timeout: 20000 });
    assert.match(await p.textContent('#demo-result h2'), /^14 days/); assert.equal(await p.locator('#demo-strips .strip').count(), 5);
    await p.click('#demo-back'); assert.ok(await p.isVisible('#demo-ink')); await c.close();
  },
  async 'design, print, photograph, correct, export, back up, restore'() {
    const [p, c] = await open(); await p.click('.top nav a[href="#make"]');
    await p.fill('#mk-title', 'Щоденник її'); await p.fill('#it-0', 'पानी'); await p.fill('#it-4', 'Slept, badly'); await p.click('[data-i="6"] [data-do=cut]'); await p.click('#toast button'); await p.selectOption('#mk-paper', 'a4');
    await p.selectOption('#mk-month', '2027-01-01').catch(() => {}); await p.selectOption('#mk-copies', '2');
    const pdf = await file(p, () => p.click('#mk-pdf')); assert.equal(readFileSync(pdf).subarray(0, 5).toString(), '%PDF-');
    assert.match(execFileSync('pdfinfo', [pdf]).toString(), /Pages:\s+2/);
    await p.waitForTimeout(700); const specs = Object.values((await state(p)).designs).sort((a, b) => (a.start < b.start ? -1 : 1)); assert.equal(specs.length, 2); assert.equal(specs[0].items[0].name, 'पानी'); assert.equal(specs[0].id, specs[1].id);
    const r = rng(8), truth = specs.map((s) => answers(s, r)), [one, two] = [await snap(pdf, 1, specs[0], truth[0], 'one.jpg', { write: true }), await snap(pdf, 2, specs[1], truth[1], 'two.jpg', { turn: 3.1, fold: 1.6 })];
    await add(p, [one, two]); assert.ok(await p.isVisible('#rv-notes'), 'notes are kept'); const asked = await p.locator('.ask').count(); assert.ok(asked <= 3, `${asked} questions`);
    // change one box with the keyboard
    const day = 3, had = truth[0][5][day], row = specs[0].items.slice(0, 5).reduce((n, i) => n + (i.type === 'scale' ? i.levels : i.type === 'multi' ? i.parts.length : 1), 0);
    await p.focus('#rv-stage'); for (let i = 0; i < row; i++) await p.keyboard.press('ArrowDown'); for (let i = 0; i < day; i++) await p.keyboard.press('ArrowRight'); await p.keyboard.press('Space');
    assert.match(await p.textContent('#rv-live'), had ? /empty\.$/ : /marked\.$/); await p.click('#rv-save');
    await p.waitForSelector('#rv-save', { timeout: 30000 }); assert.match(await p.textContent('#rd-review .head p'), /photo 2 of 2/); await p.click('#rv-save'); await p.waitForSelector('#dt-strips .strip');
    let s = await state(p); const sheets = Object.values(Object.values(s.trackers)[0].sheets).sort((a, b) => (a.spec.start < b.spec.start ? -1 : 1)); assert.equal(sheets.length, 2);
    const expect = structuredClone(truth); expect[0][5][day] = !had; if (!asked) assert.deepEqual(sheets.map((x) => x.values), expect, 'every answer is right'); assert.ok(sheets[0].notes && !sheets[1].notes);
    // the same photo again must not undo the correction
    await add(p, one); assert.match(await p.textContent('.side'), /Nothing has changed since/); await p.click('#rv-save'); await p.waitForSelector('#dt-strips .strip'); s = await state(p);
    assert.deepEqual(Object.values(Object.values(s.trackers)[0].sheets).find((x) => x.spec.start === specs[0].start).values, sheets[0].values);
    await p.selectOption('#dt-span', 'all');
    const csv = readFileSync(await file(p, () => p.click('#dt-csv')), 'utf8'); assert.match(csv.split('\r\n')[0], /^\ufeffDate,पानी \(1-5\),.*"Slept, badly"/); assert.ok(csv.split('\r\n').length > 50);
    const sum = await file(p, () => p.click('#dt-pdf')); execFileSync('pdftoppm', ['-r', '80', '-png', '-singlefile', sum, join(out, 'summary')]);
    const backup = await file(p, () => p.click('#dt-backup'));
    await p.click('#dt-delete'); assert.match(await p.textContent('#data'), /This is an example/); await p.click('#toast button'); assert.doesNotMatch(await p.textContent('#data'), /This is an example/);
    await p.click('#dt-delete'); await p.waitForTimeout(200); assert.equal(Object.keys((await state(p)).trackers).length, 0);
    await p.setInputFiles('#dt-restore', backup); await p.waitForFunction(() => document.getElementById('toast').textContent.includes('Restored 2 sheets')); assert.deepEqual((await state(p)).trackers, s.trackers);
    await p.setInputFiles('#dt-restore', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"inkback","trackers":{"a":{"sheets":{"b":{"spec":{"days":99},"values":[]}}}}}') }); await p.waitForFunction(() => /already here/.test(document.getElementById('toast').textContent));
    await p.setInputFiles('#dt-restore', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') }); await p.waitForFunction(() => /isn’t an Inkback backup/.test(document.getElementById('toast').textContent));
    await p.click('#dt-table'); assert.ok(await p.locator('#dt-numbers tbody tr').count() > 50); await p.click('#dt-next'); await p.waitForSelector('#mk-title:visible'); assert.equal(await p.inputValue('#mk-title'), 'Щоденник її');
    await p.reload(); await p.waitForSelector('#mk-title:visible'); assert.equal(await p.inputValue('#mk-title'), 'Щоденник її', 'the draft is still there'); await c.close();
  },
  async 'bad pictures get a reason'() {
    const [p, c] = await open(), say = () => p.textContent('.err b');
    await add(p, { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }); assert.match(await say(), /opened as a picture/);
    const k = createCanvas(800, 600), x = k.getContext('2d'); x.fillStyle = '#7a9'; x.fillRect(0, 0, 800, 600); await p.evaluate(() => (document.getElementById('rd-msg').innerHTML = ''));
    await add(p, { name: 'b.png', mimeType: 'image/png', buffer: k.toBuffer('image/png') }); assert.match(await say(), /no Inkback sheet/); assert.match(await p.textContent('.err'), /quite small/); await c.close();
  },
  async 'phone, tablet and dark screens never scroll sideways'() {
    for (const o of [{ ...devices['iPhone 13'], defaultBrowserType: undefined }, { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, { viewport: { width: 700, height: 900 } }, { viewport: { width: 1000, height: 700 }, colorScheme: 'dark' }, { viewport: { width: 1920, height: 1080 } }]) {
      const [p, c] = await open(o); for (const v of ['home', 'make', 'read', 'data']) { await p.evaluate((h) => (location.hash = h), v); await p.waitForTimeout(80); assert.ok(await wide(p) <= 0, `${v} at ${o.viewport.width}: ${await wide(p)} px too wide`); }
      if (o.hasTouch) { await p.evaluate(() => (location.hash = 'home')); await p.waitForTimeout(80); await p.locator('#demo-ink').scrollIntoViewIfNeeded(); const b = await p.locator('#demo-ink').boundingBox(); await p.touchscreen.tap(b.x + b.width * 0.42, b.y + b.height * 0.35); assert.ok(await p.isEnabled('#demo-undo'), 'a finger can mark a box'); }
      await c.close();
    }
  },
};
if (pwa) {
  tests['works offline once loaded'] = async () => {
    const [p, c] = await open(); await p.evaluate(async () => { await navigator.serviceWorker.ready; }); await p.waitForTimeout(400); await c.setOffline(true); await p.reload(); await p.waitForSelector('.gallery button');
    await p.click('#demo-shoot'); await p.waitForSelector('#demo-strips .strip', { timeout: 20000 }); await c.close();
  };
  tests['the page is not able to phone home'] = async () => {
    const [p, c] = await open(), n = problems.length, r = await p.evaluate(async (u) => { const blocked = []; try { await fetch(u + 'icon.svg'); } catch { blocked.push('fetch'); } if (!navigator.sendBeacon || !(() => { try { return navigator.sendBeacon(u + 'x', 'y'); } catch { return false; } })()) blocked.push('beacon'); await new Promise((ok) => { const i = new Image(); i.onerror = () => { blocked.push('image'); ok(); }; i.onload = ok; i.src = 'https://example.com/x.png'; }); return blocked; }, url);
    problems.splice(n); away.length = 0; assert.ok(r.includes('fetch') && r.includes('image'), r.join()); await c.close();
  };
  tests['a shared design opens as your own new sheet'] = async () => {
    const [p, c] = await open(); await p.click('.top nav a[href="#make"]'); await p.click('#templates [data-t=pet]'); await p.fill('#mk-title', 'Rex'); await p.click('#mk-share'); await p.waitForFunction(() => /copied/.test(document.getElementById('mk-status').textContent)); const link = await p.evaluate(() => navigator.clipboard.readText()); await c.close();
    const [q, d] = await open(); await q.goto(link); await q.reload(); await q.waitForSelector('#mk-title:visible'); assert.equal(await q.inputValue('#mk-title'), 'Rex'); assert.equal(await q.inputValue('#it-0'), 'Appetite'); await q.waitForTimeout(700); assert.ok((await state(q)).draft.id > 0); await d.close();
  };
  tests['a square code scanned by the phone’s own camera opens the reader'] = async () => {
    const { pack } = await import('../src/sheet.js'), { SPECS } = await import('./fixtures.mjs'), [p, c] = await open(); await p.goto(url + '#s=' + pack(SPECS.short)); await p.waitForSelector('#rd-msg b'); assert.match(await p.textContent('#rd-msg b'), /This is “Migraine log”/); await c.close();
  };
}
const only = process.argv[3], names = Object.keys(tests).filter((n) => !only || n.includes(only)); let bad = 0;
await Promise.all([0, 1].map(async (lane) => { for (const [i, n] of names.entries()) if (i % 2 === lane) { const t = Date.now(); try { await tests[n](); console.log('ok     ', n, `(${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { bad++; console.log('NOT OK ', n, '\n', e.stack.split('\n').slice(0, 12).join('\n ')); } } }));
if (problems.length) { bad++; console.log('NOT OK  errors in the page\n ', [...new Set(problems)].join('\n  ')); }
if (away.length) { bad++; console.log('NOT OK  requests to other places\n ', [...new Set(away)].join('\n  ')); } else console.log('ok      no request left the page');
console.log('files in', out); await browser.close(); srv.close(); process.exitCode = bad ? 1 : 0;
