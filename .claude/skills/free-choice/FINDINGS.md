# Findings: what free choices saw and did not take

Read this before you look around, so that nothing is searched for or measured twice. It is evidence, not a queue: a
fresh find may well be better than anything here.

* **One bullet per finding**: what is wrong or missing and for whom; how it is known (script, seen by hand, guess);
  the date it was last checked; the pull requests that passed it over.
* **You considered a finding and took something else:** add your PR to its `passed over`. **You found something new and
  proven:** add it. **It is mended, by whomever:** delete it.
* **Due:** a finding passed over in three pull requests moves to *Due*. Every free choice settles at least one of these:
  it takes it, or moves it to *Dropped* with the reason. The others stay as they are.
* **Dropped** comes back only with something new: search data, a visitor's report, a cheaper way.
* **For Tobias:** it hangs on a decision that is Tobias's. It does not count as passed over, and no session takes it
  before there is an answer; the answer is then written here or into CLAUDE.md.
* A script that measured something across the site goes into `probes/`, on top of `probes/site.mjs`, so that the next
  session runs it instead of writing it. A check that must stay green belongs into `test/` instead.

## Due

* **Buttons and fields without a name for screen readers.** 14 pages with about 28 of them, by a sweep of first screens
  in #685, far fewer than earlier sweeps said; Drawing for Kids has 22 (#682). Its script was not kept. 2026-12-23.
  Passed over: #660, #664, #667, #672, #674, #678, #683, #685, #PR.

## Open

* **HTML Table Generator: templates and swatches.** "Colorful" stays grey and "Modern" leaves its hover effect off,
  though the page promises both; at 1280 px its colour swatches are slivers 8 px wide. One tester, 2026-12-23. Passed
  over: #695.
* **The homepage forgets the place in a filtered list on a reload** and goes to the top of the results. Seen on phone and
  desktop in #698, but cards open in a new tab, so few people meet it. Passed over: #698.
* **Subtitle Timing Shifter reads UTF-8 and Windows-1252 only**, so older Cyrillic or Greek subtitles would be garbled.
  Read from the code, not tried, 2026-12-23. Passed over: #693.
* **HTML Template Generator: the button in the preview's header** is hard to read, dark on purple. Seen once,
  2026-12-23. Passed over: #689.

* **A catalogue search without a hit ends in "GAME OVER".** "No entries match, try clearing filters" and nothing to go on
  with: no close match, no kind to browse. Of 71 everyday queries 18 ended there, all for things the site lacks (CV maker,
  GPA, meme generator, collage, currency, whiteboard), by a script on `search.js`, 2026-12-23. Passed over: #702, #PR.
* **Cron Expression Builder on a phone.** The result (explanation and next run times) lies far below the fields, and the three tabs are
  stacked as full rows. One look at the first screen and its code, 2026-12-23. Passed over: #702, #PR.
* **Age Calculator on a phone** opens with a slogan and a paragraph; the date field starts two thirds down the first screen.
  One look at 390x844, 2026-12-23. Passed over: #PR.
* **The Voice Recorder saves WAV or the browser's own format**, no MP3, which people who send a recording on would expect.
  Seen on the page and in its code, 2026-12-23. Passed over: #PR.

## For Tobias

* **Should tools that only convert keep pasted text?** 20 tools came up as losing it, a few of them wrongly (the probe's
  header says why): `node .claude/skills/free-choice/probes/typed_text.mjs`, 2026-12-23. It would help on a reload and
  would show the text to the next person on a shared computer. The Signature Maker raises the same question. #695.
* **Larger pictures for link previews.** Nearly all pages share a 260x260 picture and 103 ask for the large card, which
  needs at least 300x157. About 350 new pictures would make the repository bigger. Measured in #696.

## Dropped

* **Board games without a keyboard.** About ten (Minesweeper, Checkers, Solitaire, FreeCell ...). Each needs a keyboard scheme of its
  own, too much work for the few who play them that way; it belongs into the next remake of each page. #PR, after seven passes.
* **Pull-to-refresh on games.** About 50 games leave a downward swipe to the browser (a script that watched for `pointercancel`,
  2026-12-23), but most are played by taps, long rounds are saved, and whether the page really reloads cannot be seen in
  headless Chromium. Comes back with a report from a real phone. #702.
