# Inkback

Paper trackers that turn into data. Design a one-page sheet for symptoms, medicines or habits, print it, fill it
in with any pen, and photograph it. The page reads the marks and gives you charts, a spreadsheet file and a
one-page PDF. It all happens in the browser: no account, no server, no AI.

![A pen fills in the sheet, the sheet is photographed, charts appear](launch/demo.gif)

## Run it

```bash
npm ci
```

```bash
npm run build
```

- `dist/site` is the installable, offline web app. Upload the folder to any static host.
- `dist/artifact/index.html` is the same app as one file. Open it from disk if you like.

`node tools/build.mjs --site https://your-address/` makes the square code on each sheet a link to your address, so
a phone's camera opens the reader.

## How a photo is read

1. The square code holds the whole layout (title, dates, rows), so the paper explains itself and nothing syncs.
2. Four black squares give the corners. Black ticks along the edges give every row and column, which follows
   the page when it is bent or folded.
3. Each box is compared with the paper around it. Darkness that carries on past a box on both sides is a crease
   or a shadow, and is not counted.
4. The threshold adapts to the pen in that photo. Faint marks, and days with two answers, become questions.

## Tests

| Command | What it does |
| --- | --- |
| `npm test` | Codes, dates, exports, patterns, and photos of four sheets with known answers |
| `npm run test:browser` | The whole journey in Chromium. Needs Playwright (`npm i --no-save playwright`) and `pdftoppm` |
| `npm run bench` | Hundreds of simulated photos: pencil, shadows, blur, folds, clutter, odd angles |

Latest run on random cases the reader had not been tuned on: 189 of 189 photos read, 35,604 answers, none wrong without a
question being asked, one question that was needed and none that weren't. About one second per photo.

**Every one of those photos is simulated.** The simulation covers perspective, bending, folds, blur, noise, uneven light, JPEG
compression and hand-drawn marks. It has not been checked against real printers and phones.

## Patterns

"Things that went together" compares each scale with everything else on the sheet, on the same day and the day
after. It needs 14 recorded days, allows for days that resemble the day before, and corrects for the number of
comparisons (Benjamini–Hochberg, 5%). Across 600 made-up two-month diaries with nothing in them, about 1 in 17
still showed a pattern. The app says so.

## Where things are

| File | Job |
| --- | --- |
| `src/sheet.js` | Page geometry, and the code that packs a design into the square code |
| `src/draw.js`, `src/pdf.js` | One drawing, shown as SVG, canvas or PDF |
| `src/reader.js` | Photo in, answers out |
| `src/insights.js`, `src/charts.js`, `src/summary.js` | Series, patterns, charts, the one-page PDF |
| `src/sim.js` | The pretend pen and camera used by the demo and the tests |
| `src/home.js`, `make.js`, `readview.js`, `dataview.js` | The four screens |
| `launch/` | Product Hunt text, pictures and film |

MIT licensed. Includes jsQR (Apache 2.0), qrcode-generator (MIT) and Atkinson Hyperlegible Next (OFL 1.1).
