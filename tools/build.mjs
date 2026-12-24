// node tools/build.mjs [--site https://your.address/]
// dist/site      the installable, offline web app: upload this folder anywhere
// dist/artifact  the same app as one self-contained page
import * as esbuild from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const root = new URL('..', import.meta.url).pathname, arg = process.argv.indexOf('--site'), site = arg > 0 ? process.argv[arg + 1] : null;
if (site && !/^https:\/\/[^#?]+$/.test(site)) throw new Error('--site needs a plain https:// address');
const bundle = async (entry, extra = {}) => (await esbuild.build({ entryPoints: [root + entry], bundle: true, write: false, format: 'iife', target: 'es2022', legalComments: 'none', charset: 'utf8', ...extra })).outputFiles[0].text;
const worker = await bundle('src/worker.js', { minify: true });
const code = { name: 'worker-code', setup(b) { b.onResolve({ filter: /^worker-code$/ }, () => ({ path: 'worker-code', namespace: 'w' })); b.onLoad({ filter: /.*/, namespace: 'w' }, () => ({ contents: 'export default ' + JSON.stringify(worker), loader: 'js' })); } };
// The licences of what is bundled travel with both builds.
const mit = readFileSync(root + 'LICENSE', 'utf8'), nm = (f) => readFileSync(root + 'node_modules/' + f, 'utf8');
const licenses = [['Inkback', mit], ['jsQR, https://github.com/cozmo/jsQR (Apache License 2.0)', nm('jsqr/LICENSE')], ['qrcode-generator, https://github.com/kazuhikoarase/qrcode-generator', mit.replace(/Copyright .*/, 'Copyright (c) 2009 Kazuhiko Arase')], ['Atkinson Hyperlegible Next (SIL Open Font License 1.1)', nm('@fontsource/atkinson-hyperlegible-next/LICENSE')]].map(([n, t]) => `${n}\n${'='.repeat(60)}\n\n${t.trim()}\n`).join('\n\n');
const html = readFileSync(root + 'src/index.html', 'utf8'), css = readFileSync(root + 'src/style.css', 'utf8');
const page = async (pwa, head) => {
  const js = (await bundle('src/app.js', { plugins: [code], define: { __PWA__: String(pwa), __SITE__: JSON.stringify(pwa ? site : null) } })).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  // The privacy promise, enforced by the browser: this page may run its own script and
  // nothing else, and may not open a connection to any server.
  const hash = (t) => `'sha256-${createHash('sha256').update(t).digest('base64')}'`;
  const csp = pwa ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hash(js)} blob:; worker-src 'self' blob:; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; manifest-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'">` : '';
  const host = pwa ? '' : '<claude-people></claude-people><claude-comment></claude-comment><claude-share></claude-share>'; // drawn by claude.ai, invisible elsewhere
  return html.replace('<!--HEAD-->', () => csp + head).replace('<!--HOST-->', () => host).replace('/*CSS*/', () => css).replace('/*JS*/', () => js).replace('</html>', () => `<!--\n${licenses.replace(/--+/g, (m) => m.replace(/-/g, '='))}-->\n</html>`);
};
rmSync(root + 'dist', { recursive: true, force: true }); mkdirSync(root + 'dist/site', { recursive: true }); mkdirSync(root + 'dist/artifact', { recursive: true });
const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#f7b6ca"/><rect x="104" y="104" width="304" height="304" rx="56" fill="#fff" stroke="#d94f7e" stroke-width="26"/><path d="M176 190 344 172 180 226 344 222 180 276 338 270 188 326 332 316" fill="none" stroke="#1d3a9e" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/></svg>';
writeFileSync(root + 'dist/site/icon.svg', icon);
for (const s of [180, 192, 512]) { const c = createCanvas(s, s); c.getContext('2d').drawImage(await loadImage(Buffer.from(icon.replace('<svg ', `<svg width="${s}" height="${s}" `))), 0, 0, s, s); writeFileSync(`${root}dist/site/icon-${s}.png`, c.toBuffer('image/png')); }
writeFileSync(root + 'dist/site/licenses.txt', licenses);
const card = existsSync(root + 'launch/social-card.png'); if (card) copyFileSync(root + 'launch/social-card.png', root + 'dist/site/social-card.png');
const out = await page(true, '<link rel="icon" href="icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="icon-180.png"><link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#f7b6ca"><meta property="og:type" content="website"><meta property="og:title" content="Inkback: paper trackers that turn into data"><meta property="og:description" content="Print a tracker, fill it in with any pen, photograph it, get charts. No account, and the photo never leaves your device.">'
  + (site ? `<link rel="canonical" href="${site}"><meta property="og:url" content="${site}">${card ? `<meta property="og:image" content="${site.replace(/\/?$/, '/')}social-card.png"><meta name="twitter:card" content="summary_large_image">` : ''}` : ''));
writeFileSync(root + 'dist/site/index.html', out);
writeFileSync(root + 'dist/site/manifest.webmanifest', JSON.stringify({ name: 'Inkback', short_name: 'Inkback', description: 'Paper trackers that turn into data', start_url: './', scope: './', display: 'standalone', background_color: '#ffffff', theme_color: '#f7b6ca', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, null, 1));
const version = createHash('sha256').update(out).digest('hex').slice(0, 12);
writeFileSync(root + 'dist/site/sw.js', `// Keeps the whole app available offline. Nothing else is ever stored or sent.
const CACHE = 'inkback-${version}', FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('inkback-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request))); });
`);
const art = await page(false, ''); writeFileSync(root + 'dist/artifact/index.html', art);
console.log('site', (out.length / 1024) | 0, 'KB  artifact', (art.length / 1024) | 0, 'KB', site ? 'links to ' + site : '(no site address set: codes are plain, not links)');
