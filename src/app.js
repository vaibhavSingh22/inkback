import { $, load, fontsReady } from './lib.js';
import { parseQr, parseDesign } from './sheet.js';
import { initHome } from './home.js';
import { initMake, startShared } from './make.js';
import { initRead, expect } from './readview.js';
import { initData, drawData } from './dataview.js';

const VIEWS = ['home', 'make', 'read', 'data'];
function route(first) {
  const scanned = parseQr(location.hash), shared = parseDesign(location.hash); let name = scanned ? 'read' : shared ? 'make' : location.hash.slice(1); if (!VIEWS.includes(name)) name = 'home';
  for (const v of VIEWS) $('view-' + v).hidden = v !== name;
  document.querySelectorAll('.top nav a').forEach((a) => (a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('tip').hidden = true; if (name === 'data') drawData(); if (scanned) { expect(scanned); history.replaceState(null, '', '#read'); } if (shared) { startShared(shared); history.replaceState(null, '', '#make'); }
  if (!first) scrollTo(0, 0);
}
initHome(); initRead(); initData();
load().then(() => { initMake(); route(true); addEventListener('hashchange', () => route(false)); });
fontsReady.then(() => document.documentElement.classList.add('ready'));
if (__PWA__ && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
