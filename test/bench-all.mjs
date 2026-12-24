// Runs the benchmark on every core and prints one table.
// node test/bench-all.mjs [photos per scenario] [scenario,scenario | all] [first case]
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
const n = Math.min(4, availableParallelism()), per = process.argv[2] || '6', only = [process.argv[3] || 'all', process.argv[4] || '0'];
const parts = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => {
  const p = spawn(process.execPath, [new URL('./bench.mjs', import.meta.url).pathname, i, n, per, ...only]); let s = '';
  p.stdout.on('data', (d) => (s += d)); p.stderr.pipe(process.stderr); p.on('close', (c) => (c ? no(new Error('shard ' + i + ' failed')) : ok(JSON.parse(s))));
})));
const sum = {}, tot = { photos: 0, failed: 0, cells: 0, silent: 0, flagged: 0, needless: 0, ms: 0 };
for (const p of parts) for (const k in p) { const a = (sum[k] ||= { photos: 0, failed: 0, cells: 0, silent: 0, flagged: 0, needless: 0, ms: 0, why: [] }); for (const f in tot) { a[f] += p[k][f]; tot[f] += p[k][f]; } a.why.push(...p[k].why); }
const row = (k, a) => console.log(k.padEnd(12), `photos ${String(a.photos).padStart(3)}  unread ${a.failed}  answers ${String(a.cells).padStart(6)}  silent errors ${String(a.silent).padStart(3)}  caught by a question ${String(a.flagged).padStart(3)}  needless questions ${String(a.needless).padStart(3)}  ${Math.round(a.ms / Math.max(1, a.photos - a.failed))} ms`, (a.why || []).slice(0, 4).join(' | '));
for (const k of ['everyday', 'ticks', 'pencil', 'redPen', 'smallDots', 'hardShadow', 'steep', 'bent', 'sideways', 'upsideDown', 'lowRes', 'outOfFocus', 'dimNoisy', 'greyPrint', 'whiteDesk', 'farAway', 'folded', 'foldedShort', 'fitToPage', 'blackDesk', 'clutter']) if (sum[k]) row(k, sum[k]);
row('TOTAL', tot);
