# Launching Inkback on Product Hunt

## Do these first

1. **Print one sheet, fill in a week with a real pen, photograph it with a real phone.**
   Nobody has done this yet. Every photo Inkback has been tested on was simulated. Try daylight, a lamp, and
   the page still on the fridge. If something is misread, open `src/reader.js`: `measureInk` and `decide` are
   where the thresholds live, and `npm run bench` tells you whether a change made anything worse.
2. **Check the name.** A web search turned up no product called Inkback. Trademarks and domains were not checked.
3. **Put it on its own address.** Any static host works; it is one folder and needs no server.

   ```bash
   npm ci
   node tools/build.mjs --site https://your-address/
   ```

   Upload `dist/site`. The `--site` part turns the square code on each sheet into a link, so pointing a
   phone's camera at the paper opens the reader. Sheets printed before that still work.
4. **Swap in real photos.** Gallery pictures 1 and 3 and the film use the simulated photo. Picture 1 is worth
   replacing with your own printed page.

## Listing

**Name:** Inkback

**Tagline** (46 of 60 characters):

> Fill it in with a pen. Get it back as a chart.

**Description** (under 260 characters):

> Design a one-page tracker for symptoms, medicines or habits. Print it, mark it with any pen, photograph it. Inkback reads the marks on your device and gives you charts, a spreadsheet and a one-page summary. No account, no AI, no upload.

**Topics:** pick the closest to Health, Productivity and Privacy.

**Gallery order:** `demo.gif` (or upload `demo.mp4` to YouTube and link it), then `gallery/1` to `gallery/6`.
**Thumbnail:** `gallery/thumbnail.gif`, or the `.png` if you prefer it still.

## First comment

Edit this into your own voice. It says nothing about you that I would have had to invent.

> Hi, I made Inkback.
>
> In August somebody on Hacker News asked: "I've quit six systems for tracking my illness. What works?" (https://news.ycombinator.com/item?id=49313346). One reply came from a person who had kept it up: a sheet of paper on a clipboard, a row for each thing, a column for each day. The catch with paper is that the numbers stay on it.
>
> So this is that sheet, with a way back. You choose the rows and print a month. You mark it with whatever pen is nearby. When you want the numbers, you take a photo and the page turns into charts, a spreadsheet file, or one page for an appointment.
>
> It works the way exam papers are marked. It finds the black squares, straightens the page and measures how dark each box is. There is no AI in it and no server behind it. If a mark is faint or a day has two answers, it asks you.
>
> It can't read handwriting, it won't remind you, and it can't tell you why anything happened. The page has a sheet you can scribble on, so you can try it without a printer.
>
> What would you put on yours?

## Answers to have ready

**Isn't an app better?** For many people, yes. Some studies found slightly better diary-keeping on phones than on paper. This is for people who have already quit the apps. Don't claim that paper makes people stick to it.

**Why not just photograph any habit tracker and ask an AI?** Sometimes that works. Inkback reads pages it printed, so it knows where every box is, gives the same answer every time, works offline and doesn't send a health diary anywhere.

**How accurate is it?** On 189 simulated photos it had not been tuned on, it read all of them, and none of the 35,604 answers was wrong without it asking. Real photos are untested until you do step 1, so give your own number once you have it.

**Is it a medical device?** No. It copies down what you marked and shows patterns. Avoid the words "diagnose", "detect" and "treat" in anything you write about it.

**How do you know the photo isn't uploaded?** The hosted page carries a security policy that forbids it from connecting to anything, and the browser enforces it. Anyone can check in developer tools, or turn the wifi off and watch it work.

**What does it cost?** Free. It costs almost nothing to run because there is no server. If you want to charge later, printed pads and clinic or care-home versions fit better than a subscription.

**Who built it?** The code, tests and pictures were made with Claude Code. Say so if asked.

## On the day

- Launches start at 12:01 am Pacific time. Post the first comment straight away.
- Reply with sheets. When someone says what they track, build it, press "Copy a link to this design" and post the link. The design is stored in the link itself.
- There are no analytics, because the page can't contact anything. Your host's request log will count visits.
- The Hacker News thread above, chronic illness communities and bullet journal groups are where the need shows up. Read each group's rules on self-promotion first.

## Rebuilding the pictures

```bash
node tools/build.mjs
```

```bash
node launch/make-images.mjs
```
