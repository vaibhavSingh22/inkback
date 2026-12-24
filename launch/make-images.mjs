// Rebuilds the launch pictures from the real app:  node tools/build.mjs && node launch/make-images.mjs
// Every screenshot is the running app. The page photos in them are simulated by the
// app's own demo; swap in photos of your printed sheet before launch (see launch/README.md).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fonts from '../src/gen/fonts.js';
const { chromium } = createRequire(import.meta.url)('playwright'), here = new URL('.', import.meta.url).pathname, app = 'file://' + new URL('../dist/artifact/index.html', import.meta.url).pathname;
const only = process.argv[2], browser = await chromium.launch(), out = here + 'gallery/'; mkdirSync(out, { recursive: true });
const uri = (b, t = 'png') => `data:image/${t};base64,${b.toString('base64')}`;
const view = async (w, h, f, o = {}) => { const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: 'en-US', ...o }), p = await c.newPage(); await p.goto(app); await p.waitForSelector('.gallery button'); await p.waitForTimeout(250); const r = await f(p); await c.close(); return r; };
const go = (p, v) => p.evaluate((x) => (location.hash = x), v).then(() => p.waitForTimeout(150));

const css = `@font-face{font-family:A;src:url(data:font/woff2;base64,${fonts.regular.woff2})}@font-face{font-family:A;font-weight:700;src:url(data:font/woff2;base64,${fonts.bold.woff2})}
*{box-sizing:border-box;margin:0}body{width:1270px;height:760px;overflow:hidden;font:26px/1.35 A;color:#1b1420}
.s{position:relative;width:1270px;height:760px;background:#f7b6ca;padding:74px 84px;display:flex;gap:44px}.s.pen{background:#1d3a9e;color:#fff}
.k{position:absolute;width:24px;height:24px;background:#000}.pen .k,.pen .t{--k:#fff}.k,.t{--k:#000}.k{background:var(--k)}
.k.a{left:26px;top:26px}.k.b{right:26px;top:26px}.k.c{right:26px;bottom:26px}.k.d{left:26px;bottom:26px}
.t{position:absolute;left:84px;right:84px;height:14px;background:repeating-linear-gradient(90deg,var(--k) 0 7px,transparent 7px 38px)}.t.u{top:31px}.t.l{bottom:31px}
h1{font-size:62px;line-height:1.04;letter-spacing:-.015em;text-wrap:balance}h2{font-size:30px;line-height:1.2}p{text-wrap:pretty}.note{font-size:17px;opacity:.8}
img{display:block}.shot{border-radius:6px;box-shadow:0 26px 50px -18px rgb(60 0 30/.5);background:#fff}.col{display:flex;flex-direction:column;gap:22px}.mid{justify-content:center}`;
const slide = async (name, inner, cls = '') => { const c = await browser.newContext({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: 2 }), p = await c.newPage(); await p.setContent(`<style>${css}</style><div class="s ${cls}"><i class="k a"></i><i class="k b"></i><i class="k c"></i><i class="k d"></i><i class="t u"></i><i class="t l"></i>${inner}</div>`); await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())])); await p.screenshot({ path: `${out}${name}.png` }); await c.close(); };

if (!only || only === 'slides') {
  const [demo, make, review, data] = await Promise.all([
    view(1280, 900, async (p) => { await p.click('#demo-fill'); await p.click('#demo-shoot'); await p.waitForSelector('#demo-strips .strip'); await p.waitForTimeout(700); return { photo: await p.locator('#demo-photo').screenshot(), charts: await p.locator('#demo-strips .strip').nth(0).screenshot(), sleep: await p.locator('#demo-strips .strip').nth(1).screenshot(), tablets: await p.locator('#demo-strips .strip').nth(2).screenshot() }; }),
    view(1280, 900, async (p) => { await go(p, 'make'); const one = async (k) => { await p.click(`#templates [data-t=${k}]`); await p.waitForTimeout(100); return p.locator('#mk-preview').screenshot(); }; return { migraine: await one('migraine'), pet: await one('pet'), habits: await one('habits') }; }),
    view(1280, 900, async (p) => { await go(p, 'read'); await p.click('#rd-sample'); await p.waitForSelector('#rv-save'); await p.waitForTimeout(400); return { page: await p.locator('#rv-stage').screenshot(), ask: await p.locator('.ask').first().screenshot() }; }),
    view(1160, 900, async (p) => { await go(p, 'data'); await p.evaluate(() => document.querySelector('#dt-strips .strip:last-child').remove()); return { strips: await p.locator('#dt-strips').screenshot(), card: await p.locator('.pattern').first().screenshot() }; }),
  ]);
  const im = (b, style = '', cls = 'shot') => `<img class="${cls}" src="${uri(b)}" style="${style}">`;
  await Promise.all([
    slide('1-pen-to-chart', `<div class="col mid" style="width:380px;flex:none"><h1>Fill it in with a pen. Get it back as a chart.</h1><p>Paper trackers your phone can read. No account, no AI, no upload.</p></div><div class="col mid" style="flex:1;position:relative">${im(demo.photo, 'width:680px')}<div class="shot" style="position:absolute;right:-8px;bottom:-6px;width:400px;padding:4px 20px 10px">${im(demo.charts, 'width:100%', '')}</div><p class="note" style="position:absolute;left:0;bottom:22px">Simulated photo</p></div>`),
    slide('2-any-page', `<div class="col mid" style="width:360px;flex:none"><h1>Make the page you need</h1><p>Yes-or-no boxes, scales and doses. Change every word, then print a month or a year.</p></div><div style="flex:1;position:relative">${im(make.habits, 'position:absolute;width:560px;right:-20px;top:0;transform:rotate(3deg)')}${im(make.pet, 'position:absolute;width:560px;left:20px;top:92px;transform:rotate(-3deg)')}${im(make.migraine, 'position:absolute;width:600px;left:60px;bottom:-14px')}</div>`),
    slide('3-it-asks', `<div class="col" style="flex:none;width:690px;justify-content:center">${im(review.page, 'width:690px')}<p class="note">Simulated photo, read by the real reader</p></div><div class="col mid" style="flex:1"><h1 style="font-size:52px">It asks when a mark isn’t clear</h1><div class="shot" style="padding:4px 18px 16px">${im(review.ask, 'width:100%', '')}</div></div>`),
    slide('4-went-together', `<div class="col mid" style="flex:none;width:600px"><div class="shot" style="padding:6px 24px 14px">${im(data.strips, 'width:100%', '')}</div></div><div class="col mid" style="flex:1"><h1 style="font-size:54px">See what went together</h1><p>It checks for chance before it says anything, and prints one page for your doctor.</p><div class="shot" style="padding:4px 20px 12px">${im(data.card, 'width:100%', '')}</div><p class="note">Example data</p></div>`),
    slide('5-stays-here', `<div class="col mid" style="flex:1;gap:44px"><h1 style="font-size:76px;max-width:16ch">The photo never leaves your device</h1><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:40px"><div><h2>No server</h2><p>The page’s own security rules stop it from contacting one.</p></div><div><h2>No account</h2><p>The square code on the paper holds the whole layout.</p></div><div><h2>Works offline</h2><p>Open it once, then print and read with the wifi off.</p></div></div></div>`, 'pen'),
    slide('6-bad-at', `<div class="col mid" style="width:400px;flex:none"><h1>What it is bad at</h1><p>Worth knowing before you print one.</p></div><div class="col mid" style="flex:1;gap:0">${[['Reading handwriting', 'Notes are kept as a picture.'], ['Reminding you', 'It is a piece of paper. Put it by the kettle.'], ['Hidden corners', 'All four black squares must be in the photo.'], ['Diagnosis', 'It shows patterns, never causes.'], ['Syncing', 'Data stays in one browser. Move it with a backup.']].map(([a, b]) => `<div style="border-top:3px solid #d94f7e;padding:17px 0;display:grid;grid-template-columns:40px 1fr;gap:0 14px"><i style="width:28px;height:28px;border:3px solid #d94f7e;border-radius:6px;margin-top:5px;background:#fff"></i><div><h2>${a}</h2><p>${b}</p></div></div>`).join('')}</div>`),
  ]);
  // the picture shown when somebody shares the link
  const c = await browser.newContext({ viewport: { width: 1200, height: 630 } }), p = await c.newPage(); await p.setContent(`<style>${css}body,.s{width:1200px;height:630px}</style><div class="s" style="padding:64px 78px"><i class="k a"></i><i class="k b"></i><i class="k c"></i><i class="k d"></i><div class="col mid" style="width:400px;flex:none"><h1 style="font-size:58px">Fill it in with a pen. Get it back as a chart.</h1><p>Inkback: paper trackers your phone can read.</p></div><div class="col mid" style="flex:1">${im(demo.photo, 'width:620px')}</div></div>`); await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())])); await p.screenshot({ path: here + 'social-card.png' }); await c.close();
}

if (!only || only === 'thumb') { // the logo draws itself: a 240 px square, animated and still
  const c = await browser.newContext({ viewport: { width: 240, height: 240 } }), p = await c.newPage(), dir = here + '.frames/'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  await p.setContent('<body style="margin:0"><svg viewBox="0 0 512 512" width="240" height="240"><rect width="512" height="512" fill="#f7b6ca"/><rect x="104" y="104" width="304" height="304" rx="56" fill="#fff" stroke="#d94f7e" stroke-width="26"/><path id="i" pathLength="100" stroke-dasharray="100 200" d="M176 190 344 172 180 226 344 222 180 276 338 270 188 326 332 316" fill="none" stroke="#1d3a9e" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  await p.screenshot({ path: out + 'thumbnail.png' });
  for (let k = 0; k < 40; k++) { const t = k < 4 ? 0 : Math.min(1, (k - 4) / 20); await p.evaluate((v) => { const i = document.getElementById('i'); i.style.visibility = v ? '' : 'hidden'; i.setAttribute('stroke-dashoffset', 100 - 100 * v); }, t); await p.screenshot({ path: `${dir}${String(k).padStart(3, '0')}.png` }); }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '20', '-i', dir + '%03d.png', '-vf', 'split[a][b];[a]palettegen=max_colors=32[p];[b][p]paletteuse=dither=none', out + 'thumbnail.gif']); rmSync(dir, { recursive: true }); await c.close();
}

if (!only || only === 'film') { // a pen fills in the last days, the page is photographed, the charts appear
  const dir = here + '.frames/'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir); let n = 0;
  await view(1270, 760, async (p) => {
    const snap = async (k = 1) => { const b = await p.screenshot(); for (let i = 0; i < k; i++) writeFileSync(`${dir}${String(n++).padStart(4, '0')}.png`, b); };
    await p.evaluate(() => { const d = document.createElement('div'); d.id = 'pen'; d.style.cssText = 'position:fixed;z-index:99;pointer-events:none;width:70px;height:70px;left:-99px;top:-99px'; d.innerHTML = '<svg viewBox="0 0 70 70" width="70" height="70"><path d="M2 68 9 48 50 7a7 7 0 0 1 10 0l3 3a7 7 0 0 1 0 10L22 61Z" fill="#1b1420" stroke="#fff" stroke-width="2.5"/><path d="M2 68 9 48l13 13Z" fill="#f7b6ca" stroke="#fff" stroke-width="2.500"/><path d="m2 68 3-8 5 5Z" fill="#1d3a9e"/></svg>'; document.body.append(d); });
    const pen = (x, y, up = 0) => p.evaluate(([a, b]) => { const d = document.getElementById('pen'); d.style.left = a + 'px'; d.style.top = b - 70 + 'px'; }, [x, y - up]);
    const b = await p.locator('#demo-ink').boundingBox(), svg = await p.evaluate(() => { const s = document.querySelector('#demo-sheet svg').viewBox.baseVal; return [s.width, s.height]; });
    const { layout } = await import('../src/sheet.js'), it = [['scale', 5], ['scale', 3], ['multi', 2], ['check'], ['check']].map(([type, k]) => ({ type, name: 'x', levels: k, low: '', high: '', parts: Array(k).fill('x') })), L = layout({ paper: 'a4', start: '2027-01-01', days: 14, items: it }), at = (row, d) => [b.x + (L.cols[d] / svg[0]) * b.width, b.y + (L.rows[row].y / svg[1]) * b.height];
    await snap(14);
    const marks = [[2, 9], [5, 9], [8, 9], [9, 9], [11, 9], [3, 10], [6, 10], [8, 10], [10, 10], [3, 11], [5, 11], [8, 11], [9, 11], [10, 11], [4, 12], [5, 12], [8, 12], [9, 12], [10, 12], [3, 13], [6, 13], [8, 13], [11, 13]];
    let last = at(0, 8); for (const [r, d] of marks) { const q = at(r, d); await pen((last[0] + q[0]) / 2, (last[1] + q[1]) / 2, 6); await snap(); await pen(...q); await p.mouse.click(...q); await snap(2); last = q; }
    const s = await p.locator('#demo-shoot').boundingBox(); await pen(s.x + 60, s.y + 26); await snap(5); await pen(-200, -200);
    await p.click('#demo-shoot'); await p.waitForSelector('#demo-strips .strip'); await p.addStyleTag({ content: '.photo{animation:none!important}' });
    const flash = (o) => p.evaluate((v) => { let f = document.getElementById('fl'); if (!f) { f = document.createElement('div'); f.id = 'fl'; f.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:98'; document.body.append(f); } f.style.opacity = v; }, o);
    for (const o of [1, 0.75, 0.45, 0.2, 0]) { await flash(o); await snap(); } await snap(22);
    const top = await p.evaluate(() => document.getElementById('demo-result').getBoundingClientRect().top - 24); for (let i = 1; i <= 10; i++) { const e = i / 10, t = e * e * (3 - 2 * e); await p.evaluate((y) => scrollTo(0, y), top * t); await snap(); } await snap(38);
  }, { deviceScaleFactor: 1 });
  const f = ['-y', '-loglevel', 'error', '-framerate', '12', '-i', dir + '%04d.png'];
  execFileSync('ffmpeg', [...f, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', here + 'demo.mp4']);
  execFileSync('ffmpeg', [...f, '-vf', 'fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', here + 'demo.gif']);
  console.log(n, 'frames'); rmSync(dir, { recursive: true });
}
await browser.close();
