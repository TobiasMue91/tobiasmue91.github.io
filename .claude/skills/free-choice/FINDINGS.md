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

* **The To-Do List's focus timer runs slow in a hidden tab.** It counts ticks (`timer.seconds--` in a `setInterval`), which
  browsers hold back there, down to one a minute. Read from the code, not timed, 2026-12-23. Passed over: #703, #706, #708.
* **A catalogue search without a hit ends in "GAME OVER".** "No entries match, try clearing filters" and nothing to go on
  with: no close match, no kind to browse. Of 71 everyday queries 18 ended there, all for things the site lacks (CV maker,
  GPA, meme generator, collage, currency, whiteboard), by a script on `search.js`, 2026-12-23. Passed over: #702, #705, #706,
  #708.

## Open

* **Text too faint to read.** The same probe: 215 texts under 3:1 on 37 first screens, most on Rack (42, the 9 px marks of
  the bonus squares), Contrast Checker (samples, on purpose), Monkeytype (18), CSS Border Radius (14), Family Tree and the
  HTML Template Generator (its 10.5 px hints). 2048's "Score" and "Best" are at 1.7:1. Not looked at by hand,
  2026-12-23. Passed over: #703.
* **About 60 games suggest nothing when a round is over.** They have no `<related-pages>`: `grep -L related-pages
  games/*.html`. Some have no end at all (Doodling, Strata), and each end card is its own design. 2026-12-23. Passed
  over: #703, #706.
* **HTML Table Generator: templates and swatches.** "Colorful" stays grey and "Modern" leaves its hover effect off,
  though the page promises both; at 1280 px its colour swatches are slivers 8 px wide. One tester, 2026-12-23. Seven
  of its controls have no name for a screen reader (`probes/names.mjs --tools`). Passed over: #695, #706.
* **The homepage forgets the place in a filtered list on a reload** and goes to the top of the results. Seen on phone and
  desktop in #698, but cards open in a new tab, so few people meet it. Passed over: #698, #703, #704.
* **Subtitle Timing Shifter reads UTF-8 and Windows-1252 only**, so older Cyrillic or Greek subtitles would be garbled.
  Read from the code, not tried, 2026-12-23. Passed over: #693.
* **HTML Template Generator: the button in the preview's header** is hard to read, dark on purple. Seen once,
  2026-12-23. Passed over: #689.
* **Bubble Shooter tells a phone "Aim with the mouse, click to shoot".** First screen at 390 px with touch emulated, seen
  once, 2026-12-23; whether other games do the same was not looked at. Passed over: #706.
* **Age Calculator on a phone** opens with a slogan and a paragraph; the date field starts two thirds down the first screen.
  Seen by two sessions, 2026-12-23. Passed over: #705, #708.
* **The Voice Recorder saves WAV or the browser's own format**, no MP3, which people who send a recording on would expect.
  Seen on the page and in its code, 2026-12-23. Passed over: #705.
* **Files a page asks for by a field it makes on the click** cannot be found by `drop.js`: Timberbound and Bottom of the Sea
  open a saved game (`.txt`) that way, so one dropped on them opens in a new tab. From the code, 2026-12-23. New in #704.
* **`test/epub_reader.mjs` fails now and then**, each time at another place (three runs in three, on plain main as well): it reads the book
  before the chapter's text is there. In a container with 4 cores, 2026-12-23. New in #708.
* **A double tap may zoom the page on an iPhone in 35 games** whose first-screen buttons have no `touch-action` (Connect Four, Bingo,
  Mahjong Solitaire, Backgammon among them): `node .claude/skills/free-choice/probes/double_tap.mjs`, 2026-12-23. The zoom itself cannot be
  seen in headless Chromium. Passed over: #708.
* **E-Number Converter answers `1,5e3` with dashes** and does not say why. Typed by hand, 2026-12-23. Passed over: #708.
* **Connect Four looks like a form** beside the other board games; it plays to the end without a fault. One round on a phone,
  2026-12-23. Passed over: #708.

## For Tobias

* **Should tools that only convert keep pasted text?** 20 tools came up as losing it, a few of them wrongly (the probe's
  header says why): `node .claude/skills/free-choice/probes/typed_text.mjs`, 2026-12-23. It would help on a reload and
  would show the text to the next person on a shared computer. The Signature Maker raises the same question. #695.
* **Larger pictures for link previews.** Nearly all pages share a 260x260 picture and 103 ask for the large card, which
  needs at least 300x157. About 350 new pictures would make the repository bigger. Measured in #696.

* **Beeps and chimes on an iPhone in silent mode.** Pomodoro, To-Do List and Workout Rep Counter stay mute there on purpose (`QUIET` in
  `test/loud.mjs`): to be heard they would have to end the music people work or train to, and it does not come back by itself.
  Somebody with an iPhone could also confirm that the tools with `loud.js` are now heard. #708.

## Dropped

* **Board games without a keyboard.** About nine, Checkers among them; in Solitaire and FreeCell Tab never reaches the cards. Too much
  work, page by page, for the few who play them that way: it belongs into the next remake of each, with the `keydown` handler and
  roving `tabIndex` of Minesweeper (#703) to copy. #705, after eight passes.
* **Pull-to-refresh on games.** About 50 games leave a downward swipe to the browser (a script that watched for `pointercancel`,
  2026-12-23), but most are played by taps, long rounds are saved, and whether the page really reloads cannot be seen in
  headless Chromium. Comes back with a report from a real phone. #702.
* **Buttons and fields without a name for screen readers, site-wide.** Passed over eight times (#660 to #703) while the count fell
  from 53 pages to 20 controls on 10 pages. Seven are the HTML Table Generator's and stand with that page above, about six
  are buttons nobody meets before they have a text; the seven or so left are one here and one there, to be named when their page
  is next worked on. `probes/names.mjs` finds them. Comes back if it grows again. #704.
