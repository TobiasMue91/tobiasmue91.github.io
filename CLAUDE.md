# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

gptgames.dev — a static catalogue of ~125 browser games and ~215 browser tools, almost all written by
language models. Plain HTML/CSS/JS, no framework. GitHub Pages runs Jekyll over the repo on push to
`main`, but nothing is compiled: what is in the repo is what ships.

## How a page works

Every game and tool is a single self-contained `.html` file in `games/` or `tools/` — markup, CSS and JS
inline, no shared stylesheet, no bundler. Pages are free to look nothing like each other; the closest
thing to a shared convention is the floating logo:

```html
<script src="../logo.js"></script>
```

It is optional, and about a quarter of pages leave it out — a page that already credits gptgames.dev,
or whose design the floating mark would spoil, does not need it. It sits bottom-right on its own;
`data-position` (`top-left`, `top-right`, `bottom-left`, `bottom-middle`) is only worth setting on the
rare page where that corner is already occupied.

Assets are rare. Sound comes from Web Audio, graphics from canvas or CSS, and anything that should be
reproducible (levels, songs, boards) from a seeded PRNG, so a seed in the URL is a shareable artefact.
A few older pages do ship images, under `games/img/`.

An iPhone zooms the whole page in when a text field or `<select>` under 16px is tapped, and leaves it zoomed. `related.js`
prevents that on every page that loads it; a page with such fields and without it carries the `<script data-iphone>` line
right after its viewport tag (copy it from `games/minesweeper.html`). Never write `maximum-scale=1` into the tag itself on
a tool: on Android that takes pinch-zoom away. `npm run test:fieldzoom` checks every page.

iPhones save photos as HEIC, which only Safari can read. `heic.js` (its header says how) hands a page such a photo as a JPEG, so every page
with a field for photos loads `<script src="../heic.js" defer></script>` after its viewport tag and needs no HEIC code or
message of its own; the field must be in the document. `npm run test:heic` checks every page.

A file let go beside a page's drop box is opened by the browser, in a tab of its own, and a file or screenshot pasted with Ctrl+V goes nowhere. A page with an `<input type="file">` that does not take
both anywhere itself loads `<script src="../drop.js" defer></script>` (its header says how) after its viewport tag; the field must be in the document. A paste handler of the page's own calls `preventDefault()` on
the file it takes, or the file is opened twice. As a missed drop or a paste now opens the file, a page whose file replaces typed or edited work needs a way back (undo, or a question). `npm run test:drop` checks every page.

What one tool saves goes on into the next: `onward.js` (its header says how) sees a page save a picture, an SVG, a PDF, a sound or a video, offers "Open this picture in another tool" and opens the tool picked in a new tab with the file in it.
A page that opens and saves such files loads `<script src="../onward.js" defer></script>` after its viewport tag and needs no code for it; a tool that others should lead to gets a line in its `TOOLS` and `NAMES`.
A page that shows an example must not let it push out a file that came first. `npm run test:onward` hands a file to every tool in the lists.

Safari, and so every browser on an iPhone, cannot write WebP: `canvas.toBlob(cb, 'image/webp')` hands back a PNG without a word. A page that
offers WebP to save loads `<script src="../webp.js"></script>` (its header says how) after its viewport tag, uses `toBlob` and not `toDataURL` for it, and puts
`self.webpWorker || ''` in front of the source of a worker that calls `convertToBlob`. `npm run test:webp` checks every page.

Nor does it know the canvas's `ctx.filter`: there the assignment sets a property nobody reads, so the Photo Editor's exposure slider did nothing and soft shadows were hard. A page that sets it
loads `<script src="../canvasfilter.js"></script>` (its header says how, and what it costs) after its viewport tag. `npm run test:canvasfilter` checks every page.

An iPhone 6s, 7 or SE and an iPad Air 2 stay on Safari 15 for good, and there a regular expression with a lookbehind, `(?<=a)` or `(?<!a)`, is a syntax error that stops its whole script, and `ctx.roundRect` and import maps are missing:
54 pages broke there as they opened, the Tip Calculator, Pong and Suika among them. A page that uses one of them has the `<script data-older>` line as its first script, right after the viewport tag, `data-older="regex"` for a lookbehind anywhere, `data-older="modules"` for an import map (copy it from `games/pong.html`; the header of `older.js` says how it works);
only old browsers load anything for it. `npm run test:older` checks every page and prints the line that is missing. Of anything newer than Safari 15.4 a page asks first whether it is there.

All suites run in Chromium. A page that uses something less common, or is about files, sound or pictures, is worth a run in Safari's engine and in Firefox: `node .claude/skills/free-choice/probes/engines.mjs --install`,
then with page names; its header shows how to press buttons there. `--install-old` and `--safari15` do the same in the engine of an iPhone 7. What is missing in Safari is mostly missing without an error, so compare what the page shows or saves.

`file.text()` and `readAsText(file)` take every file for UTF-8, but Excel's plain CSV and files of older programs are in the code page of their country and come out as `M�ller`. A page
that opens text files loads `<script src="../anytext.js"></script>` (its header says how) after its viewport tag and keeps its code as it is; a CSV to save starts with `'\ufeff'`, or Excel does
the same to it. `npm run test:anytext` checks every page.

A page that reads another website for the visitor ("fetch a page") loads `<script src="../readpage.js"></script>` (its header says how) after its viewport tag and names no relay itself: free relays die without a word, so it also offers a way that needs none.
Whoever copies a web page has its links and formatting on the clipboard as `text/html`, and a text area takes only the words: a page that wants more reads that half in its `paste` handler. `npm run test:readpage`; `node .claude/skills/free-choice/probes/outside.mjs` asks relays and libraries whether they still answer.

An iPhone's silent switch mutes Web Audio. A tool that is there for its sound loads `<script src="../loud.js"></script>` (its header says how, and why games and
mere clicks do not) after its viewport tag; an alarm asks for it only while it rings. `npm run test:loud` checks every tool.

An iPhone takes the sound from a page for a call, a lock or another app, and leaves its AudioContext "interrupted" for good; 115 of 127 pages stayed silent until a reload. `resound.js` (its header says how) wakes it, and `related.js`
loads it wherever a page's scripts mention AudioContext, so there is nothing to do; a page with sound and without `related.js` loads `<script src="../resound.js" defer></script>` after its viewport tag. To mute or pause, call `ctx.suspend()` without asking whether it is running. `npm run test:resound` checks every page.

A phone locks itself after half a minute without a touch, and an iPhone then freezes the page: a video half compressed stands still, the microphone closes. A page that can work or listen for longer than
about 20 seconds, or is read rather than touched, loads `<script src="../awake.js" data-while="#busy"></script>` (its header says how, also for camera, microphone and reading) after its viewport tag. `npm run test:awake` checks every page.

An iPhone's number pad (`inputmode="numeric"` or `"decimal"`) has no minus, no colon, no letters and no way to another keyboard: 5.11 was all one could type for 5'11 on the BMI Calculator, and it was read as
5 ft 1. A field that takes more than a plain number names what is missing, `data-keys="-"`, `":"`, and its page loads `<script src="../keys.js" defer></script>` (its header says how) after the viewport tag;
a field for words gets no `inputmode`. `npm run test:keys` checks every page.

A stylesheet or script of another host in the head keeps the page blank until that host has answered: 1.2 s instead of 0.5 s on a phone, for ever where it never does. Write a Google Fonts link as Google gives it and run
`python util/fonts.py <page>`: it writes the `@font-face` rules into the page (`<style data-fonts="...">`, one long line to skip when reading; to change the fonts, change that address and run it with `--renew`). A library goes to the end of the body, before
the script that uses it, or gets `defer`; a stylesheet the first screen can do without gets `media="print" onload="this.media='all'"`. `npm run test:firstpaint` opens every page while no other host answers.

Many visitors read a page through Chrome's translator, which takes every text for prose: the I key became "Ich", JSON keys and CSS German words, `$1,580.17` on its own
`1.580,17 €`. Put `translate="no"` (in a script `el.translate = false`) on what must stay as it is: words to type, letters and cards, code, the visitor's own text, output to copy,
an amount that stands alone. Not on labels, and not on a word or amount inside a sentence, which it tears apart. `npm run test:translated` checks every page.

A Windows contrast theme takes every background, shadow and gradient away: Minesweeper had no field there, Mastermind no pegs, and no tab showed that it was open. `contrast.js` (its header says how) gives buttons an edge and marks
what is pressed or picked; `related.js` loads it where such a theme is on, a page without `related.js` loads `<script src="../contrast.js" defer></script>` after its viewport tag. A board, pieces, colour samples or a sheet for dark ink, whatever backgrounds
alone draw, keep their colours with `@media (forced-colors: active) { #board { forced-color-adjust: none } }` at the end of the page's CSS. `npm run test:contrast` checks every page.

Browsers leave backgrounds out when they print, and a background laid over something comes out as white: Sudoku printed an empty box, the Nonogram no grid, the Flashcard Maker a blank page on Ctrl+P. A page people
put on paper (a puzzle, cards, a plan) draws a sheet of its own on `beforeprint`, with lines and letters and no buttons: copy `paperSVG` and the `@media print` rules of `games/nonogram.html`. Look at the result with
`page.pdf({printBackground: false})`. `npm run test:paper` checks the pages that do it.

Pages open without a connection. `sw.js` (registered by `offline.js`, which `related.js` loads, on https only) copies what passes, asks the network first, always, and
shows a copy only when there is no answer; its header says what is kept and how to switch it off. `offline/index.html` saves all games that need no server, for a trip.
It reads in a page's source what it needs, so a file a game loads has its whole path or address written out there, not put together from parts, and a library from a new host goes
into `LIBS` in both files. `npm run test:offline` opens every game with the server gone (`--online`: with the real fonts and libraries; run it for a game that loads some).

Every page can go on the home screen as an app of its own: `homescreen.js` gives it a name and an icon from `apps/` and offers it above "Play next" / "Related tools" to who opens
the same page on a second day, never on a first visit and never over the page. `related.js` loads it; a page without `related.js` loads `<script src="../homescreen.js" defer></script>`
after its viewport tag and has a `<home-screen></home-screen>` where there is room (its header says how). `npm run test:homescreen` checks it; `node test/related.mjs --returning <id>` looks at an end screen with the offer on it.

What a game keeps stays in one browser, and an app on an iPhone's home screen is another one. `saves/` packs it into a file, a text or a QR code and unpacks it elsewhere; on an iPhone the steps for the home screen
offer to copy the save, and the app asks for it at its first start (`saves.js`; its header says how, what never leaves and what is refused). `data/saves.json` says which localStorage keys are whose: a page that
changes its save key runs `node util/saves.mjs <id>`. `npm run test:saves` checks it, `node test/saves.mjs games <id>` plays a game and moves it to an empty browser.

`index.html` + `arcade.js` are the catalogue front end. They fetch `data/games.json` and
`data/tools.json` at runtime and render the cards, filters, search and daily pick — so a new page
appears on the site only once it is in that JSON. The ranking lives in `search.js`, shared with `404.html`
(which GitHub Pages serves for every unknown address, so all its paths start at the root); a name people
search for that a page's title and description lack goes into its `ALIASES` (only if the page really
does it), a true synonym of a common word into `SAME`. What people *say* when they want the page ("turn video sideways", "flash cards",
"shopping list") goes into its line of `data/search_words.json`: those words count less than names and are loaded only by who searches.
`npm run test:search` holds the ranking to `test/catalogue_queries.tsv`, `test/catalogue_sentences.tsv` and `test/catalogue_blind.tsv`; nobody tunes the last one, so it is
the one that says how good the search is.

The top of the homepage is a showcase: one big game in motion and five more, each a picture that opens its game. **What stands there is
`showcase` in `data/home.json`**: six places, the first is the big one, each with a list of games of one kind that take turns, a new one every day by the visitor's calendar
(`line` is the sentence on a game, `short` the few words a phone shows instead; `node util/showcase.mjs --days` prints the next two weeks). A game that is good
but not one to stand there often belongs into the longest list. After any change run `node util/showcase.mjs`: it plays and films every game there that lacks pictures in
`img/showcase/` (a line in `util/showcase_shots.mjs` says how to play it well) and writes the lists into `index.html`. Pick games that convince within a minute. The page
arrives with stills; `arcade.js` loads the clips after it, and never with reduced motion.
`five_minutes` in the same file is the hand-picked list behind "Five minutes to kill" (`?list=five-minutes`), in the order shown: about eight games that
run after one tap, without rules or a choice first. "Random" opens games only.
The homepage promises that every game plays on a phone, so a new one has to be playable by touch alone.
The search and the tool shortcuts stay on the first screen, on a phone too: many visitors come for a tool.

`daily/index.html` is the page of the day: five games from the rota in `daily.js`, the other games with a daily round
below, and the visitor's results and streak. `daily.js` only reads what each game keeps in localStorage. A game that
changes its save key or format, or gains a daily round, needs its `read()` there, its row in `daily/index.html` and its
sample in `test/daily.mjs`; `npm run test:daily` fails otherwise.

## Mistakes that have come back in more than one game

Check these before calling a remade page done; each has now shipped broken in several games.

- **Balance tuned on top of a bug.** Tilt's mega balls stuck and Snow Day's knocked-down kids could not be hit by the
  next snowball; both games were paced around the fault, and mending it took ten and more minutes off a bot's game. The
  remade Unwelcome Guests counted a thing standing on a floor to the floor below, so its whirl never lifted a chair.
  Before tuning anything, have a bot count what the core verb actually achieves (hits against throws, by cause) and
  look for a cause that should be rare and is not; after a fix, run the pacing again.
- **Backdrops that move wrong under the camera.** Every layer has a depth: the ground and what grows on it (soil,
  pebbles, grass lip, rocks) move 1:1 with the camera, distant layers (hills, clouds) move by a small fraction of it, the
  sky and sun not at all. Whatever moves must move *rigidly*: give each layer's shapes positions on a fixed grid in that
  layer's own space (a hash of the cell index, never of the pixel index and never `Math.random()` per frame) and only
  translate it; re-sampling a curve at fixed screen positions makes the outline morph, and a wrap-around or an
  "avoid the sun" nudge that happens on screen makes things pop. Wrap only while fully off screen. Check it by gliding the
  camera in a script and comparing frames: the ground band must equal itself shifted by the camera step, and the
  frame-to-frame change of the sky must have no spikes.
- **Round things that never stop.** A circle on flat ground only turns its slide into a roll, so without rolling
  resistance it carries on to the edge of the level. Anything round that can roll needs damping while it touches
  something, and a test that pushes it along the floor and wants it at rest.
- **Animations that snap.** State changes (a thing jumping into place, being released, leaving) need an eased or
  sprung path with a start and an end pose, never a position swap. Record frames at 20 to 60 ms around the moment
  (Playwright's `recordVideo`, then `ffmpeg -vf fps=12`), and never time an end pose from a clock that restarts
  with the next step: it snaps back.
- **Sequences timed by the wall clock.** A ceremony whose actors move in game time but whose cards, sounds or next
  steps come from `setTimeout` falls apart on a slow device, under a speed-up, or paused: cards before the judges
  arrive, a fold that starts before its parts exist. Anything that follows the game's own motion waits on game time
  (a small queue drained by the frame's `dt`); keep `setTimeout` for things that are truly about real time.
- **Sound that plays on in a hidden tab.** Frames stop when the tab is hidden or the phone locked, the audio clock does not:
  a game that only pauses left its music, wind or engine on at the last frame's level (twelve games did). A game with
  music or any endless sound loads `<script src="../quiet.js"></script>` right after its viewport tag, or suspends its
  own AudioContext; `npm run test:quiet` listens to every game. A suite with its own server has to serve that file too.
- **Canvas text in the wrong face.** `ctx.font = '700 20px Caveat'` draws in the browser's default serif until the web
  font has loaded, and a sprite or backdrop cached in that moment keeps the serif for good. Give every canvas font a
  generic fallback (`'700 20px Caveat, cursive'`, `'400 12px Bungee, sans-serif'`) and clear cached drawings when
  `document.fonts.ready` resolves.
- **Props drawn as primitives.** Parts that float free (leaves without stems), lines left where two shapes were
  joined, a solid drawn over what should be in front of it, light that stops in a hard edge. Fill a many-part
  thing as one silhouette and outline it once, draw back to front (a crock's mouth, the spoons, the crock's front),
  give everything something that holds it and a shadow, fade light with gradients. Then look at each prop alone at
  two or three times its size (`util/cmv_props.mjs` does this for Contents May Vary from `K.debug.props`).
- **Layers ignored.** Whatever stands up off the ground (trees, houses, walls, defenders, enemies) must be drawn in one pass
  sorted by the line it stands on; baking trees into the ground tiles and drawing every unit over them put an archer in
  front of a trebuchet that stood before him, and rabbits on top of the woods they ran behind (Here Be Rabbits). Someone the
  player needs who ends up hidden is shown as a silhouette over what hides them, not by making the tree see-through.
- **A count drawn as walkers that pop.** A view that keeps its own sprites for a crowd the rules only count must never fade
  them in or out where it can be seen: a liquid count spreads along a road while sprites keep together, and the correction
  then deletes them at the back and adds them at the front. Make and drop sprites only off screen, at a spawn point or deep
  in a crowd, let a surplus walk to a shortfall, and count the fades that remain in view with a debug counter.
- **Controls cut off on a phone.** A page with `overflow:hidden` that is a little too tall or wide loses its last buttons, and no
  width check sees it: on a phone held sideways Icy Tower had no start button and Hangman no letters, and Drawing for Kids could not
  save on one held upright (26 pages). A card or menu over the page gets `overflow-y:auto` and `safe center` (plain `center` pushes the top
  out of reach), a board gets a layout of its own, usually board left and everything else right, in `@media (max-height:520px) and
  (min-width:560px)` (not `orientation`: an open keyboard turns an upright phone into "landscape"); rules for `max-width:820px` match
  a sideways phone as well and may have to give way. `100vh` is no measure of what is in sight either: browsers on phones count it with their
  own bars slid away, and the PDF Editor, 100vh high, had all its tools under Safari's. Write `height:100vh;height:100dvh`, for the `max-height` of a
  dialog too. `npm run test:reach` imitates those bars and checks every page; it cannot see a board that merely became
  tiny, so `npm run test:sideways` holds a table of games to a board size. Nor does it see parts that lie on each other: Color Flood's board, sized by the window's height less a fixed number, and Bingo's last rows
  lay under their buttons on most phones. Size a board by the box it stands in (`container-type: size`, `100cqh`), give grid rows `minmax(0,1fr)`; `npm run test:covered` checks every page. Look at the end card sideways as well.
- **Pages that freeze while they open.** Textures, terrain and samples painted in one go on load are instant on a desktop and lock a
  phone for many seconds: nothing scrolls, no tap lands. Timberbound, Fresh Oil, 8-Ball Pool, Watershed, Lanternwind and the Audio
  Pitch Shifter each held it for an estimated 6 to 23 s. The causes were a sine or `pow` per pixel or sample (a table or a recurrence gives the
  same picture), noise asked for where it is multiplied by nothing or again at the same point, and a layer drawn a second time at
  the size it already had. `node test/opening.mjs <id>` names the functions that take the time.
- **Rounds that a reload throws away.** A phone drops a page it no longer shows, so a glance at a message ended a game of
  Minesweeper, Mastermind, Connect Four, Color Flood and Shopfloor. A round that takes longer than a minute or two, or
  waits for the player, is written to localStorage as it goes (after each move, and on `visibilitychange` and `pagehide`
  where a clock runs) and is there on return, in sight on the first screen. It goes once it is over or given up, a damaged save
  starts afresh, and there must be a button to give a round up: a reload no longer does it. `test/half_played.mjs` shows how to check it.
  The same goes for what is made by hand on a tool (a table, a drawing, a document): `keep.js` keeps it with a few lines, its header says how,
  and the page gets an entry in `test/kept_work.mjs`. Not for signatures, passwords or text that only passes through.
- **An old tab that writes over newer progress.** The catalogue opens games in new tabs, so a game is soon open twice, and one that saves
  on `pagehide` or by a timer put yesterday's state over today's when the forgotten tab was closed (27 games). A game that is one running
  thing with one save loads `<script src="../onetab.js" data-save="<its keys>"></script>` right after its viewport tag; its header says how, and when not:
  a list reads what is stored again before each change and listens for `storage` instead (ToDo List, Hourly Rate Calculator). `npm run test:onetab` checks
  the pages that load it.
- **Browser shortcuts taken for the page's own keys.** A handler that asks only for `ArrowLeft` or `KeyD` also takes Alt+Left and Ctrl+D: on
  48 pages the visitor could not go back, bookmark or reload, or Ctrl+F went fullscreen. A key handler on the window begins with
  `if (e.ctrlKey || e.metaKey || e.altKey) return;`, after any Ctrl+Z of its own; keep Ctrl and Alt free of game controls, and let characters
  typed with AltGr (`[`, `]`, `@`) through where the page uses them. `npm run test:shortcuts` checks every page.
- **Things hidden that stay in sight.** `el.hidden = true` does nothing to an element whose CSS sets a `display`: the Voice Recorder kept "Press record" printed
  over the running recording and "Mic on" lit with the microphone off, and 17 other pages kept dead buttons, empty boxes or labels that did not apply. A page that uses `hidden` has
  `[hidden] { display: none !important; }` near the top of its CSS (an exception that fades or keeps its place stands in its own rule). `npm run test:hidden` checks every page.
- **AI answers in the wrong language.** "Do not translate to English" got English motions answered in Italian (Argumentator),
  and a language rule in the middle of a list was ignored: German topics got English quotes (Quotosaurus). Name no other language
  in the prompt; let the reply's JSON name the language first, or say the rule again at the very end. Such a prompt is measured,
  not read: a dozen real requests each in English, German, French and Spanish, before and after.

## Search is part of every page

Most visitors arrive from a search for one page, not through the catalogue, so a page's search identity
is as much part of it as its rules. Every change to a page in `games/` or `tools/` keeps or improves it:

- **`<title>` leads with the words people search for** - the genre or the job ("Wordle", "Sudoku",
  "QR Code Generator"), then what sets the page apart, then its own name if it has one. A remake may give
  a game a new name on screen; the title keeps the query it is found by in front (`Wordle — Daily Word
  Puzzle & Unlimited Practice | Proof`). Never drop a term the old title ranked for without data saying
  it brings nothing.
  Google indexes the title as it stands after the page's scripts ran: a script may change it for a running round or a
  result, never on a first visit, and goes back to the page's own (`const TITLE = document.title`). `npm run test:titles` checks both.
- **`<meta name="description">`** says in one sentence, with the query in it, what the visitor can do here.
- **`<link rel="canonical">`** and the `og:title` / `og:description` / `og:image` / `og:url` tags stay if the
  old page had them, and a new page gets them (`og:image` is its catalogue screenshot).
- **One visible or screen-reader `<h1>`** that names the page in the same words.
- **`sitemap.xml`**: the page's `<lastmod>` moves to the time of the change together with `updated` (`python util/touch.py <id>` sets both).
- **Conventions players already know are part of the mechanics.** A genre's colour meanings (green in place
  in a Wordle game), controls and terms are what a searcher expects to find; keep them as the default and offer
  any departure as a setting.

Before reworking a page, read the old one's head (title, description, canonical, og, h1) and note the query
it serves. If Search Console or Bing exports are at hand, `python util/seo_report.py exports/` shows what the
page is actually found by and whether its click rate is below its position; `python util/claim.py --seo exports/`
uses the same exports to put pages that are seen most first in the rework queue.

## Adding a game or tool

`util/new_entry.py` does this interactively (Selenium screenshot, LLM classification, JSON and sidebar
edits). By hand it means nine edits:

1. `games/<id>.html` or `tools/<id>.html` — the `<title>` and `<meta name="description">` are what the
   catalogue and its search read.
2. `data/games.json` / `data/tools.json` — append an entry. `id` matches the filename. Add the names people know it by to
   `ALIASES` in `search.js`, and a line of everyday words for what it does to `data/search_words.json`. `category` is exactly one id from `data/categories.json`, which also says what belongs in
   each: go by what a visitor does on the page. There is no "other"; when a group passes 40 entries (`util/check_site.py` says so), split it there.
   A game two or more people can play together gets `"multiplayer": true`, `aiPowered` marks entries that call a language model, and a daily
   round is known from `daily.js`: these three are the switches beside the categories. `tags` (vocabulary in `util/new_entry.py`) and, on older entries,
   `categories` are shown nowhere: the search ranks by them, and links to the old filters (`?kind=puzzle`, `?tag=retro`) still work through them.

   `featured` defaults to **no**. It is a shelf, not a changelog: roughly one game and one tool a
   month earn it, and a new entry is not a candidate simply because it is the newest. Ask whether it
   still belongs there next to what is already featured — if a run of similar entries would all get
   the flag, feature the best one and leave the rest off. Setting it on a new entry is a good moment
   to clear it on an older one.

3. `sidebar.html` — one `<li>` before the `<!-- end -->` marker.
4. `sitemap.xml` — one `<url>` block, in alphabetical order by path.
5. `screenshots/screenshot_<n>.webp` — next free number, captured at 800×800 with the floating logo
   hidden, then resized to 260×260 and saved as lossless WebP.
6. `python util/hub_pages.py` (after step 7, whose short names it takes) — rewrites the list in `offline/index.html`, `games/index.html` / `tools/index.html` and `ai-games/index.html` (every
   `aiPowered` game, plus the AI toys listed in `AI_TOOLS`; a new AI game gets a line in its `AI_ROLE`). The homepage builds its
   cards with JavaScript, so these two generated lists are the plain links a crawler follows to every
   entry; run it again after a rename or removal, too.
7. `node util/related.mjs` — rewrites `data/related.json`, the two or three pages `related.js` suggests under a tool
   and on a game's end screen. `--show <id>` prints a page's suggestions; if they miss, add the id to a line of
   `SUBJECTS` there. Run it after a changed title or description, too (`npm run test:related` fails otherwise).
   In the page: `<script src="../related.js" defer></script>` and `<related-pages></related-pages>` under the tool, or
   `<related-pages compact>` inside the card a game shows when a round is over, never where it can be seen in play. Every game has one:
   a game without an end has it in its pause or settings menu, and a line in `GAMES` or `ENDS` of `test/related.mjs` that opens it.
8. `util/app_icons/icons.txt` — one line for the icon on a home screen: a drawing or letters, and a colour that sets it apart from its neighbours of the same subject; then
   `node util/app_icons/build.mjs` (its header says what to install once) writes `apps/<games|tools>/<id>.png` and `.webmanifest`. Look at the icon. Run it after a renamed page, too, after step 7.
9. `node util/saves.mjs <id>` — writes the page's line in `data/saves.json`, the keys of its scores and saves, so that visitors can take them to another device. A tool only if people make or collect something
   on it: then its id goes into `WORK` there first. Read the line it wrote; run it again after a renamed page.

## Changing an existing game or tool

Any commit that changes a page in `games/` or `tools/` - a remake, a fix, a tweak - also sets that page's
`updated` field in `data/games.json` / `data/tools.json` to the current moment in UTC (`2026-12-22T01:15:44Z`), in the
same commit. `python util/touch.py <id> ...` does it, for the sitemap's `<lastmod>` too; run it just before committing.
The catalogue sorts by it, so two pages changed on one day keep their order. Do not run `update.py` over the whole file
for it, leave `date` (the first release, only a day) alone, and check the diff of the JSON before committing. A remake that renames the
page also updates `title` and `description` there and its line in `sidebar.html`.

## Commands

```sh
npx http-server -p 8099     # serve locally; pages need http, not file://
python util/update.py       # refresh entry dates from git, re-shoot stale screenshots
python util/new_entry.py    # register a newly added page
python util/timeline.py     # rebuild timeline_data.json and timeline_pages.json: the days and page versions time travel offers
node util/trailer/render.mjs # the site's trailer, filmed from its own history - four steps, see util/trailer/README.md
node util/dot/render.mjs     # the 28-second trailer, one dot through thirteen pages - three steps, see util/dot/README.md
node util/quick/render.mjs   # the 74-second trailer, one evening in too many tabs - four steps, see util/quick/README.md
node util/reddit/render.mjs  # the 32-second trailer for a feed, cut to a beat - three steps, see util/reddit/README.md
python util/claim.py        # claim a game (--tools: a tool) before reworking it, so two sessions never take the same one; --seo exports/ ranks by search impressions; --topic <name> claims work that is not one existing page
python util/seo_report.py exports/  # Search Console / Bing CSV exports -> title rewrites, near-page-one pages, unanswered queries (exports/ is gitignored: search data never goes in the repo)
python util/check_site.py   # do catalogue, sitemap, sidebar, canonicals, og images and lists agree? --fix adds missing og: tags and sets the sitemap dates from `updated`
python util/fonts.py        # writes the rules of every Google Fonts link into its page, so that no page waits for them (--renew: ask Google again, --check: exit 1 if a page waits)
python util/touch.py snake  # these pages change now: `updated` and the sitemap's <lastmod>; without ids it gives day-only entries their time from git
node util/showcase.mjs      # film the games of the homepage's showcase (data/home.json) that have no clip yet; --check <id> shows a clip as one sheet, --days what stands there when
python util/hub_pages.py    # rewrite games/, tools/ and ai-games/ index.html, the static lists of every entry, the list in offline/index.html, and the counts in index.html (--check: exit 1 if stale)
node util/cmv_props.mjs starter out/ # Contents May Vary: every prop of a box shot large, to find drawing faults
```

Page tests live in `test/`; `cypress/` (homepage e2e) stays separate because Cypress dictates its layout.
Most pages have no tests and do not need them. **Before changing `games/<x>.html` or `tools/<x>.html`, run
`grep -l "<x>.html" test/*.mjs`.** If a suite exists, read its header, run it before and after the change
(`npm run test:<name>`, names in `package.json`) and keep it green. Each suite's header and `test/README.md` say
what it promises, which ones need Chromium, a server or an `npm i --no-save` dependency, and how to re-record
golden tables. A page earns a new suite once a change to one corner can quietly break another; describe it in its
own header and in `test/README.md`, add its `test:` script to `package.json`, and leave this file alone.

`util/` is the site-maintenance toolkit - mostly Python, and nothing in it is a test; its scripts need `pillow`,
`selenium`, `beautifulsoup4` and `requests`. Data files some tools load (`data/describing_words*.txt`,
`data/opposites*.json`, `data/synonyms*.txt`, `data/word_explainer/`, `data/names.txt`, the Daily Quote bank) are built by scripts in
`util/<tool>/`, never edited by hand; `test/README.md` names the script for each. `util/hands_up/hands.py`
re-makes the hands Hands Up embeds, from Microsoft's MIT-licensed Fluent Emoji 3D set. Tells
(`games/rock_paper_scissors.html`) inlines the same set's Flat SVGs verbatim, coloured by CSS, so it needs no script.

## Opening a pull request

Many sessions work here at once. Before a pull request is opened its branch holds the newest main and is pushed:
`git fetch origin main && git merge origin/main`, then the suites of the pages the merge touched. A hook
(`.claude/hooks/pr_is_current.py`) stops the call otherwise; open the pull request in a command of its own. Another one can still be
merged afterwards, so before you report that yours is done, and whenever you return to it, look at its `mergeable_state`
(`gh api repos/<owner>/<repo>/pulls/<n> --jq .mergeable_state`; `unknown` means ask again in a few seconds). On `dirty` merge main and push.

## Shared services

- **OpenAI** — ~27 tools call a Cloudflare Worker proxy (`https://chatgpt.tobiasmue91.workers.dev/`)
  that holds the key, so nothing sensitive is in the pages.
- **Firebase** — 6 pages share one project via `firebase.js` for multiplayer, highscores and saved
  plans. Everything else runs entirely client-side.
- **Relay** — The Scribble Inn's devices talk to each other directly (PeerJS). Where a mobile network or an office allows no such line, Cloudflare's TURN passes it on;
  the Worker in `util/relay/` hands out keys to it, its README says how. The page works without it, but not on such networks.
- **Feedback** — `feedback/index.html` (linked by `related.js` beside every "Play next" / "Related tools") sends notes through the Worker in
  `util/feedback/` to a private GitHub repository; its README says how. No logs and no IP addresses: the site promises no tracking.

`README.md` covers intent and licence; `IDEAS.md` is the backlog — read it before pitching a new entry,
starting with **Read this first**, which measures how the last year of entries narrowed and names what in
the file caused it, then **Axes, not categories**, the gap lists, and the **Tried and rejected** list so an
idea that was already turned down does not come back; `PROMPTS.md` and `TIPS.md` are the prompting notes.
`CONTENTS_MAY_VARY.md` is the rulebook of the incremental anthology in `games/contents_may_vary.html`; read it before
touching that page.
