# test/

Tests for individual pages. Distinct from `util/`, which is the site-maintenance toolkit
(screenshots, sitemap, sidebar, new entries) — nothing in here changes the site.

- `npm run test:scribble_inn` checks The Scribble Inn, the collection of multiplayer drawing games. Without a browser: words, strokes, the rules of all five games, drop-outs, points, and what each seat may know. Then whole evenings in Chromium with four to five contexts over real WebRTC (only PeerJS's introduction service is played, `test/scribble_inn_table.mjs`): every game from the lobby to the end, artists and hosts who reload, people who drop out or come late, rounds and rooms closed early, secrets and other people's drawings searched in every byte a device receives, stores and shows, equal galleries after a reload, PNG and ZIP files, a browser without room or database, the colour mixer by touch and by mouse, the one-device round, two people who play together (`two`), a full house of twelve whose host reloads (`crowd`), and a further game that needs nothing but `register()`. About four minutes, forty seconds with its parts side by side; `node test/scribble_inn.mjs rules` takes ten seconds, `evening`, `dropouts`, `hosts`, `gallery`, `party`, `extend`, `gossip`, `titles`, `corpse` run one part. A game added there gets its rules and its evening in this suite. `-- german` plays all five games in two rooms where German and English devices sit together, writes down everything each of them shows or reads out, and wants nothing English on the one, nothing German on the other and no sentence without its German (`T.missing`); English is what every browser gets that does not have German first. `-- looks` lays fifteen moments out on seven sizes of screen in both languages, with long names, and wants no button, placeholder, row of people or room code cut off or covered (`SHOTS=dir` keeps the pictures); `-- return` changes devices in the middle of a round, leaves and comes back, and sets an older page beside a newer one.
- `npm run test:scribble_inn_net` plays the same page between homes: each browser sits in a Linux network namespace behind a router of its own (`test/netlab/`), with PeerJS's real server and a STUN server in the middle, slow lines and lost packets. `-- networks` shows who can reach whom (a guest or host behind a strict carrier's NAT cannot without a relay, and has to be told; with a key to the relay that comes late the page tries again by itself), `-- moving` lets a guest and a host walk out of their Wi-Fi and back, `-- chaos` lets five players who tap and draw by themselves live through cut lines, reloads and a change from Wi-Fi to mobile data in every game and wants equal galleries and no standstill. Needs root, `apt install iproute2 iptables coturn` and `npm i peer@1` in some folder named by `PEER`; without them it is skipped and says so. `openLab()` knows nothing of the page and serves any other that connects players directly.
- `npm run test:search` checks the catalogue search (`search.js`, used by the home page and `404.html`) against the real `data/*.json`: which page comes first for common queries, word order, typos, filler words, and that every entry is found by its own title. `test/catalogue_queries.tsv` holds some 500 everyday queries with the pages that answer them; at least 95 in 100 must have a right page first, and 75 in 100 of the whole sentences in `test/catalogue_sentences.tsv`. A visitor's word that was missed goes in there, and its page's name into `ALIASES` in `search.js` or, if it is no name but what people say, into `data/search_words.json`; every page has a line there and every phrase must find its page. `test/catalogue_blind.tsv` holds 397 queries written by two helpers before they had seen the search or the catalogue: do not add to it and do not tune for it (about 20 seconds in all).
- `npm run test:relay` checks the Worker that hands out keys to the relay for The Scribble Inn (`util/relay/worker.js`), without a network: this site alone, a limit, keys that run out, never the secret, no logs, errors instead of crashes.
- `npm run test:feedback` checks the feedback form (`feedback/index.html`), the links to it and the Worker behind it (`util/feedback/worker.js`): what a visitor writes can do nothing in the issue it becomes, the limits hold, nothing is sent before Send and then only what is on the page, and a failed note keeps its text. It never calls the real Worker; `node test/feedback.mjs worker` needs no browser.
- `npm run test:related` checks the suggestions (`related.js`, `data/related.json`): the file is current, every entry suggests two or three others and is suggested somewhere, and in Chromium that every page with `<related-pages>` shows them only after a round is over or under the tool, inside the window, on top of nothing. Tools are found by the element, so a new one needs no entry; a full run takes several minutes, named pages run on their own. `node test/related.mjs rules` needs no browser; `node test/related.mjs wordle --shots=out/` saves the end screens. A page that gains `<related-pages>` on an end screen gets a way there in `ENDS` (one of the game's own functions, called in its own scope) or, where a round has to be played, in `GAMES`; a page without one fails. `--returning` does the same for somebody who comes back, with the offer of `homescreen.js` above the links; `--part=1/6` runs every sixth page.
- `npm run test:homescreen` checks the offer to put a page on the home screen (`homescreen.js`, `apps/`): every entry has an icon and a manifest that Chromium accepts, nothing is offered on the first day, in a browser that cannot do it or inside the installed app, the cross and an installation end it for good, an iPhone and Firefox on Android get the steps, and on the full-screen tools, which carry the element themselves, it is in the window and under nothing (about 30 seconds). The installation itself and Safari are not checked.
- `npm run test:saves` checks that scores and saves can be taken to another browser (`saves.js`, `saves/`, the first start of an iPhone's app in `homescreen.js`): every game has a line in `data/saves.json` that fits its source; what goes out as file, text or QR code comes back the same, a text cut short is refused, undo puts everything back, nothing changes before the tap; the App Creator's key to a paid account never leaves, a game with markup in its save is not taken; the running game does not write over what has just come in (about 15 seconds). `node test/saves.mjs games` plays every game for a second and moves it to an empty browser (two minutes; `games snake` for some). The QR code is read back with `npm i --no-save jsqr`. A real iPhone and a real camera are not checked.
- `npm run test:animalsize` checks the Animal Size Comparison: that every outline stands on one scale and its other dimension and weight agree with ranges published for the species and looked up elsewhere than the figures of the page, that the sentences say what the labels say whichever way round two animals are asked for, old links, typing errors in the search, that a word like "rhino" offers all of them and an animal that is not here is said to be missing and never quietly becomes another, a layout without anything cut off on 14 sizes of screen, one row wherever that is fair and otherwise exactly the rows and the order the visitor chose, through dragging, undo and a link, a saved picture that is the board on the screen pixel for pixel, a fair quiz, and in Chromium the pixels of the picture. The figures live in `util/animal_size/animals.txt`, the outlines in `outlines.json` beside it (`trace.py` makes them from PhyloPic and a few from Wikimedia Commons), the animals that are missing and the nearest to each in `nearest.txt`; `node util/animal_size/build.mjs` writes both into the page.
- `npm run test:planetsize` checks the Planet & Star Size Comparison: sizes against figures published elsewhere, that no body, ring or name lies on another in any set on nine stage sizes, the shape a turned and flattened body shows (its shader is fed from the same numbers), the sentences for every pair in every unit, the scale model with whatever people type for a size, every old link, and in Chromium the widths in pixels, the picture saved, swipes and the wheel, and that the page also draws without WebGL 2, without its maps and with a shader that fails. The 19 maps in `tools/img/planets/` are made from USGS and NASA pictures by `util/planets/build.py` (its header says what to install); never edit them by hand.
- `npm run test:periodic` checks the Interactive Periodic Table: all 118 elements against weights, places and configurations known independently of the script that writes them (`util/periodic_table/build.py`), molar masses against published ones, everything a visitor may type (names in eight languages, small letters, hydrates, ions, isotopes, questions, lists), 20,000 random strings, and in Chromium the first screen of a phone, compare, units, keys, a finger drawn across the table, a reload and that no request carries the input (about 10 seconds). `node test/interactive_periodic_table.mjs data molar` runs suites by name; only `ui` needs the browser.
- `npm run test:speedreading` checks the Speed Reading Trainer: that N words per minute are N words in a minute with every pause included, what counts as a word (dashes, line ends of a PDF, forwarded mail, Japanese), whole characters as focus letters, that questions made from any text have one right answer among four that would fit (numbers, days, colours …) and never set a best, that a measured speed and a pace set are never one figure, advice and bests, results saved by both older versions, and in Chromium a whole story, a reload in the middle, files, undo, keyboard and that no request carries the text. `node test/speed_reading_trainer.mjs words pace` runs suites by name; only `page` needs the browser.
- `npm run test:epub` checks the EPUB Reader in Chromium with the real page and books packed in the test: the start card and the open book fill the screen at every width (up to 980px the reader was 0 wide for five months), the three classics in `data/books/` open, theme, type and page width reach the text without losing the place, phrases are found over line ends and tags, damaged and copy-protected files are told, nothing in a book runs, swipes and edges turn pages, and a reload or a save of the version before opens where it was left (about 20 seconds; `node test/epub_reader.mjs files` for one part). Needs cdnjs and jsDelivr for JSZip and epub.js.
- `npm run test:fieldzoom` opens every page that can take text in Chromium, as an iPhone and as an Android phone: a field under 16px never makes an iPhone zoom in, and nothing is taken from Android, where the same setting would stop pinching. Chromium does not zoom itself, so it checks what WebKit decides by (font size, viewport tag); `node test/field_zoom.mjs strata url_encoder` checks named pages.
- `npm run test:sideways` opens the games in its table in Chromium on a phone held sideways (740x340, 667x320) and in a low laptop window (1093x500), starts them and wants the board and every control of a turn in the window, uncovered and large enough to tap, without scrolling. `node test/sideways.mjs hangman` checks named games; `SITE=<another checkout>` asks an older version the same.
- `npm run test:keysonly` wins a whole deal of Solitaire and of FreeCell and plays Checkers with key presses alone, in Chromium: every move is spoken in the live region, the ring never shows for the mouse, a button keeps its own Enter and Space, a sheet holds the focus and gives it back.
- `npm run test:halfplayed` plays part of a round of Minesweeper, Mastermind, Connect Four, Color Flood and Shopfloor in Chromium, reloads and wants it back as it was left: board, clock, score, whose turn. Also that a finished or abandoned round stays gone, that a damaged save starts afresh, and that the games play without storage. Run it after changing how one of them saves or starts; `node test/half_played.mjs minesweeper` checks one game, `--site=/path` another copy of the site.
- `npm run test:kept` makes something on each tool that uses `keep.js` (a table, a drawing, a LaTeX document, a letter, a pattern …) in Chromium, reloads and wants it back with its preview or output; also that an untouched visit stores nothing, that "Start over" and its "Undo" work, that a damaged save, a full storage or a missing `keep.js` leave a working page, and that what older versions stored is taken over (about 30 seconds). Run it after changing how one of these pages holds its state; `node test/kept_work.mjs latex_editor` checks one page. A page that loads `keep.js` without an entry there fails.
- `npm run test:onetab` opens a game in two tabs, for every page that loads `onetab.js`: the old tab, left and then closed, does not write over what the second one stored, and coming back to it takes the newer save once and without an error (about 90 seconds; `node test/onetab.mjs suika` for named pages). Also `onetab.js` on a bare page, and the Hourly Rate Calculator, whose log gathers what several tabs add. Run it after changing where one of them saves. Timberbound and Bottom of the Sea need the network. Hiding is simulated.
- `npm run test:quiet` checks that a game falls silent once nobody looks at it (background tab, locked phone): it starts every game with sound in Chromium, hides the page and listens for two seconds (about 80 seconds in all; `node test/quiet.mjs jump` for named games, with levels). Every game with a looping sound needs `quiet.js` or its own `ctx.suspend()`, and with `quiet.js` its sound is back on return. Hiding is simulated.
- `npm run test:resound` checks that sound comes back after a call, a locked phone or another app (`resound.js`): fourteen short cases for the file itself, then it starts every page with sound in Chromium, takes the sound away as an iPhone does and wants it back after a few taps (about a minute; `--alone` for the file only, or name pages).
- `npm run test:voicerecorder` records with Chromium’s simulated microphone. Stop, R and the microphone button release the input, Pause keeps it, and playback, WAV export and saved takes work with the microphone off. It also checks a late permission grant, a cancelled countdown and a recorder that fails to start. A real device and its permission prompts are outside this test.
- `npm run test:loud` checks that a tool whose job is sound is heard on an iPhone whose silent switch is on, through `loud.js` or a line of its own, and that its microphone still opens after sound was played (about 15 seconds). Every tool with an `AudioContext` must do so or stand in the suite's `QUIET` list with the reason. Safari's audio session is played by a stand-in; that it is really heard needs an iPhone.
- `npm run test:awake` checks that a phone's screen stays on while a page needs it and goes dark otherwise, through `awake.js` or a lock of the page's own: every page that opens a camera or microphone, encodes video or reads text from pictures must do so or stand in the suite's `SHORT` list with the reason; each page with `awake.js` is opened, holds nothing, is given a job as a visitor would, holds the lock meanwhile and lets it go afterwards, also when the job is stopped or its library does not load (about a minute; `node test/awake.mjs overtone` for named pages, `--online` lets the jobs run with their real libraries). Also `awake.js` on a bare page: another app and back, a refusal, Safari's rule that the page must have been touched. A page that loads `awake.js` without a line in `PAGES` fails. The lock is a stand-in; that a real screen stays on needs a phone.
- `npm run test:firstpaint` opens every catalogue page while no other host answers at all, and wants something on the screen all the same: no stylesheet or script of another host in the head that the page has to wait for, web fonts written into the page by `python util/fonts.py` under lasting addresses. Four pages built on a library from elsewhere are left out by name, with the reason. It also opens every page with web fonts while those are refused, which no script may trip over. About a minute; `node test/first_paint.mjs snake` for named pages.
- `npm run test:titles` checks that every page's `<title>` is more than its name, that it has an `og:title` and a description, and that no script swaps the title on a first visit (Google indexes the page after its scripts ran; Hangman and Word Search had lost their own names that way). About 45 seconds; `node test/titles.mjs hangman` for named pages.
- `npm run test:heic` checks that an iPhone photo (HEIC) opens on every page that takes pictures, through `heic.js`: chosen, dropped and pasted it arrives as an upright JPEG with its colour profile, a damaged photo or a missing decoder leaves the page the original, and browsers that read HEIC are left alone (about 20 seconds; `node test/heic.mjs pixelate` for one page). Needs the decoder from jsDelivr; offline, put `heic-to@1.6.7` into `node_modules`, without letting npm install another Playwright beside it.
- `npm run test:drop` checks that a file dropped anywhere on a page that opens files is opened by the page and never by the browser, through `drop.js` or the page's own handlers: real files are dragged over six spots of every page with a file field, one of them a file the page cannot open, and one is pasted, which has to arrive once and not twice; text always wins over a picture beside it in the clipboard (about a minute; `node test/drop.mjs qr_generator` for named pages, `SITE=<another checkout>` asks an older version). Two pages whose own handlers wait for a library are only checked with `--online`. What a page then does with the file, and whether replaced work can be had back, is its own suite's business.
- `npm run test:onward` checks that a file one tool has saved goes on into the next with a tap, through `onward.js`: every way pages save brings the offer (and text, ZIP files, cancelled clicks and abandoned shares do not), it stays away once closed or ignored, the file lies in the browser only until the other tool has it, and every tool in the lists gets the file in the right field, once (about 15 seconds; `node test/onward.mjs image_cropper` for named tools). A page that opens and saves pictures, PDFs, sound or video must load the script or stand in the suite's `WITHOUT` list with the reason. What a tool makes of the file is its own suite's business.
- `npm run test:webp` checks that a page asked for WebP saves one in Safari as well, through `webp.js`: Chromium is made to answer like Safari (a PNG instead), then every page that offers WebP is driven to its download and the file's bytes are read. Also that weight, colours and transparency match Chromium's own encoder, that a missing connection is said, and that browsers which write WebP are left alone (about 25 seconds; `node test/webp.mjs pixelate` for one page). Needs the encoder from jsDelivr; offline, `npm i --no-save @jsquash/webp@1.5.0` first. Real Safari is not here to be asked: try one page on an iPhone after changing `webp.js`.
- `npm run test:canvasfilter` checks that what a page draws through `ctx.filter` looks in Safari, which has none, as it does elsewhere, through `canvasfilter.js`: the property is taken out of Chromium, then 68 drawings (pictures, paths, text, gradients, blend modes) are compared with Chromium's own, the Photo Editor, CSS Filter Generator, Image Cropper and Image Comparison Slider are driven in both and must show or save the same picture, and every page that sets a canvas filter must load the script (about 15 seconds; `node test/canvasfilter.mjs image_editor` for one page, `ROOT=<another checkout>` asks an older version). In a real WebKit the same drawings came out within the same limits on 2026-12-26; `.claude/skills/free-choice/probes/engines.mjs` starts one.
- `npm run test:older` checks that pages work in a Safari older than 16.4, through `older.js`: its matcher for lookbehinds against V8's own on thousands of made-up expressions, that no literal with a lookbehind is left in a rewritten page, `roundRect` pixel by pixel, that every page that needs the line has it, and that each of them opens in a Chromium without the two and says what it says otherwise (about 40 seconds; `node test/older.mjs tip_calculator` for one page, `--fuzz=60` for the matcher alone). The old engine itself: `probes/engines.mjs --safari15` of the skill free-choice.
- `npm run test:pdfpages` checks `pdfpages.js`, which puts pages of PDFs together for the PDF Merger, the PDF Splitter and the Everything Converter: a page split off holds nothing of the pages left out, links and bookmarks lead to the right page, two copies of one form keep their own answers, a signature becomes a picture, hidden layers stay hidden. It reads the results back object by object and uses the three real pages in Chromium. Run `test:pdfmerger` and `test:pdfsplitter` as well after a change to it (`npm i --no-save` also installs a newer Playwright from `package.json`, without a browser here: remove `node_modules/playwright*` again).
- `npm run test:readpage` checks `readpage.js`, which gets the HTML of another website for the HTML Link Extractor and the Web Accessibility Checker: the order of the relays, their time limits, what is said when none answers, and that an address of the visitor's own network reaches none (Node, a made-up network, under a second). Whether the relays live today: `node .claude/skills/free-choice/probes/outside.mjs`.
- `npm run test:anytext` checks that a text file from Excel, an old Notepad or another country opens in its own letters, through `anytext.js`: some 80 samples in 18 encodings, damaged UTF-8 and binary files that must stay as they were, then every page that opens text files gets a Windows-1252 file in Chromium and must show "Müller" (about 15 seconds; `node test/anytext.mjs text_to_speech` for named pages, `SITE=<another checkout>` asks an older version). A page that reads files as text without it needs a reason in `OWN`.
- `npm run test:shortcuts` presses the browser's shortcuts (Back, reload, find, bookmark, print, copy, save, zoom) on every page that listens to keys, in games also behind the start button, and wants that no page takes them, goes fullscreen or writes to the clipboard (about a minute; `node test/shortcuts.mjs snake` for named pages, `SITE=<another checkout>` asks an older version). A page that means it, such as Ctrl+S in an editor, stands in `OWN` with the reason. Blockdrop, which turns with Ctrl, is held to still doing so.
- `npm run test:keys` checks that a phone's number pad can type what a field takes: a minus, a colon, 5 ft 11 (`keys.js`; about 10 seconds). It taps the added keys on 18 tools and looks at what the page makes of the value,
  checks where the bar stands, in a dialog and at the edge too, and reads every page's source for a number pad in a field whose own example shows a sign the pad lacks. That an iPhone keeps its keyboard up needs the phone.
- `npm run test:paper` checks what comes out of the printer (about 10 seconds; `node test/paper.mjs sudoku` for one part: `sudoku`, `others`, `logo`): Sudoku's sheets have one solution each, right answers and the
  number of pages asked for on A4 and Letter; Word Search, Nonogram and the Flashcard Maker print the puzzle or the cards alone, also on Ctrl+P; the floating logo stays off the paper.
- `npm run test:contrast` photographs every page as it is and under a Windows contrast theme, which takes all backgrounds away (about four minutes; `--part 1/4` to `4/4` side by side take under two, `--light` tries a light theme, `--shots=dir` keeps the pictures, names after it look at these pages only): parts without words, words, drawings and picked buttons that stand out normally still do there, on the first screen and in games behind a Start button. The cure is `contrast.js` or one line in the page; what may go is in the table `MEANT`, with the reason. With `contrast.js` alone 103 of 365 pages still failed, some of them by false alarm.
- `npm run test:hidden` checks on every page that what it puts away with `hidden` is gone from the screen (about a minute; `node test/hidden.mjs sudoku` for named pages, `SITE=<another checkout>` asks an older version, `--online` lets the style sheets of other hosts in): the attribute in the markup, everything the scripts set it on while the page opens and its first buttons are pressed, and what the source sets `.hidden` on. A `display` in the page's CSS outranks the attribute; on 18 pages something stayed in sight that way. Things that fade or keep their place (`visibility: hidden`, or opacity 0 without a pointer) count as gone. An element made by a script further in is not seen.
- `npm run test:translated` checks on every page that the browser's translator leaves alone what must stay as it is (about a minute; `node test/translated.mjs wordle` for named pages): code, editable text, single letters and amounts of money by rule, words to type and output to copy by a table in the suite. It asks for `translate="no"` and needs no network; what the real translator does to a page shows `.claude/skills/free-choice/probes/translated.mjs`.
- `npm run test:redgreen` checks the games that ask for colours to be told apart (Rubik's Cube, Topple, Ludo, Scatter, Mind Meter, Lumenwright) for a player who cannot tell red from green: palettes that stay apart where only the colour counts, and a shape or letter for every colour, really drawn, where colours cannot do it (15 seconds). A new game of that kind gets an entry in its table; `node .claude/skills/free-choice/probes/redgreen.mjs '#a3180f' '#4f9168' ...` measures colours before they go in, with `--shots out/ <id>` it shows a page as such an eye sees it.
- `npm run test:reach` opens every page on a small phone, upright and turned on its side (and on a long phone), in games also behind the start button: every visible control is on the screen or can be scrolled to with a finger (about two minutes; `--part 1/2` and `--part 2/2` side by side halve that, `node test/reach.mjs hangman` for named pages). It works out what a finger can scroll, so `overflow:hidden` pages, which look fine to a width check, are covered. Pages are served with every `vh` as long as it is on a phone whose browser shows its bars (a headless browser has none), so a page 100vh high fails when its foot lies under them; so does a dialog or fixed panel, open or not, that may grow taller than what is in sight.
- `npm run test:covered` opens every page on small and long phones, upright and sideways, on a tablet and in a low laptop window, and wants no two parts of the page's normal flow painted over each other, on the first screen and behind a start button (about three minutes; `--part 1/2` and `--part 2/2` side by side, `node test/covered.mjs color_flood` for named pages). Half of Color Flood's board lay under its colour buttons on most phones, and every other suite was green. Overlaps that are meant stand in `MEANT` with their reason; what is placed absolutely, drawn on a canvas or shown later is not seen.
- `npm run test:image_editor` checks the Photo Editor with a finger on a phone, upright and sideways: crop, text and marked region are finished from the strip under the picture without opening the drawer, a text is readable on a 4000 px photo and stays inside it, the dialogs fit; and that a desktop has no strip (about 5 seconds).
- `npm run test:opening` opens every page at phone size and adds up the JavaScript that runs before a visitor can scroll or tap (about 90 seconds; `node test/opening.mjs 8-ball` for named pages, with the functions that take the time). Over 1.5 s here is about six seconds of a frozen page on a phone. Waiting for the graphics card is not counted, and a page over the limit is measured again on its own.
- `npm run test:cps` checks the CPS Test: a score is presses by seconds, the fastest second and the longest pause against a slow count, saves of the first version; in Chromium that two overlapping thumbs are all counted, that hammering on after the end keeps the result, a swipe that scrolls, right click, keys, undo of Clear (12 seconds; `node test/cps_test.mjs --core` without a browser).
- `npm run test:reaction` checks the Reaction Time Trainer: averages, warm-up, sessions and times of day by hand-counted examples, that saves of the first version are kept, marked and never compared; in Chromium that a finger can start and react, that how long a press is held changes nothing, a swipe scrolls, nothing on the screen gives the tone away, no press is no result, and two tabs keep each other's tries. `-- --core` runs without a browser.
- `npm run test:htmltable` checks the HTML Table Generator: 400 random tables with merged cells stay whole under every change; the code with a class, the code with inline styles and the table in the editor are the same picture for 60 random tables and designs, and another table on that page keeps its look; typing, pasting, merging, undo, copying, the way by keyboard alone and by touch, what is kept and the settings of the older page in Chromium. The CSS is written twice (rules and per cell): a new option goes into both, and `same` says when it did not.
- `npm run test:mdtable` checks the Markdown Table Generator: what people paste (Excel cells with line breaks, CSV with decimal commas, psql output, Markdown in a longer text), 500 random tables written and read back, the preview against the GFM specification's examples, and the page itself in Chromium.
- `npm run test:subtitles` checks the Subtitle Timing Shifter: files in 25 languages and code pages read in their own alphabet (`test/subtitles.fixtures.json`, bytes made by Python's codecs), SRT without blank lines or numbers, unmoved files written as they came, moves below zero and back, stretching between two lines, conversions; in Chromium opening, undo, a wrong file, paste, a film, 4000 lines (about 5 seconds). `node test/subtitles.mjs letters` runs one part.
- `npm run test:latex` checks the LaTeX Editor against pdfLaTeX, bibtex and biber, whose answers are written down in `test/latex_editor_golden.json`: 40 documents of `test/latex_editor_cases.txt` (numbers, references, tables, ten bibliography styles, floats, German, slides, the page's own templates) print the same words and numbers in the same order; of 227 typical mistakes the page names those that stop pdfLaTeX and stays quiet at the others (`LOOSE` lists what it only hints at or misses); every one-press fix mends what it stands beside; nothing out of a document runs as a script; 1,500 damaged documents neither throw nor hang (`--seed=5` for others); and in Chromium typing, suggestions, inserts, files, the .zip, saving, old saved work, a phone and an A4 PDF (about 25 seconds). `node test/latex_editor.mjs mistakes page` runs suites by name. `print` and `mistakes` need KaTeX (`npm i --no-save katex@0.19.2`, or `KATEX=<folder of that package>`) and are skipped without it. `--record` asks a TeX Live again (texlive-latex-extra, -science, -publishers, -lang-german, -bibtex-extra, lmodern, biber; `pdftotext`) after a new case: read the diff of the golden file.
- `npm run test:regex` checks the Regex Tester: 120,000 random patterns, which its own reader has to accept exactly when the browser's engine does, the sentence for each part and each mistake, the cures offered when nothing matches, patterns from Python and PCRE, and 500 patterns whose Python, PHP, Java and Go code is run by those languages and has to find and replace what JavaScript does (a language that is not installed is left out, and it says so); in Chromium marks, pasting, copying, link, reload, a search that never ends and 200,000 characters (about 15 seconds). `node test/regex_tester.mjs words why` runs suites by name; only `page` needs the browser.
- `npm run test:cron` checks the Cron Expression Builder: 600 random crontabs minute by minute against a second cron written in the test from cronie's rules, the sentences, everything people paste (crontab lines, YAML, `@Scheduled`, `cron(...)`, a whole crontab), refusals and their repairs, Quartz, Spring and AWS and converting between them, daylight saving, and in Chromium the builder, copy, link and reload (about 20 seconds). `node test/cron_expression_builder.mjs brute words` runs suites by name; only `page` needs the browser.
- `npm run test:webcam` checks the Webcam and Mic Test: a voice against a hum, a knock and silence, a window behind the head against dark skin in good light, a reason and fitting steps for every way a browser refuses a device; in Chromium with its pretend devices one tap to both verdicts, hearing oneself, one device missing, both refused, pulled out or muted, the copied text, and that leaving switches everything off (about 12 seconds; `-- --core` without a browser).
- `npm run test:whats_my_screen` checks What's My Screen: that every common desktop screen at every system scale and browser zoom comes out with its real resolution, or as "probably"; what Chrome and Firefox really reported when measured; phones, iPads and Macs, refresh rates from coarse clocks, inches as people type them; in Chromium with a real browser zoom, the copied report, the kept diagonal and a browser that hides the screen (about 15 seconds; `node test/whats_my_screen.mjs core` needs no browser).
- `npm run test:converters` drives the Unit, File Size, Time Zone and Number to Words converters in Chromium: what people type, published values, links, saves of older versions, daylight saving against the browser's own clock. `node test/converters.mjs zone` runs one of `unit`, `size`, `zone`, `words`.
- `npm run test:offline` checks that what was opened opens again without a connection (`sw.js`, `offline.js`), and `offline/`, which saves the games for a trip: whoever is online never sees an old copy, a failing or hanging server is stood in for, a page that is not there leads to `offline/`, and every game of its list opens with the server gone (about a minute, needs `openssl`; three parts, `worker`, `page` and `games`, can run side by side; `--online` uses the real fonts and libraries and checks the size the page names).
- `npm run test:daily` checks the daily page (`daily/index.html`) and `daily.js`: the rota, the streak, broken saves, and in Chromium that every game with a daily round still accepts a sample of its own save and shows it, that the link on the daily page opens the day's round rather than a menu, and that every daily game links back to `/daily/`. Run it after changing how any of those games saves; `node test/daily.mjs rules` skips the browser.
- `npm run test:app_creator` checks the AI App Creator: that an AI answer becomes exactly the app in it or an honest error, that no version is lost, that links and galleries of the first version of the page still open (`test/fixtures/app_creator_old.json`, recorded from it), that the language of a description is recognised (`test/fixtures/app_creator_prompts.json`), file names, ZIP and manifest; and in Chromium, with mocked answers, that a shared app cannot reach the site's storage, that a slow answer lands in the app it was asked for, repair, full storage, own key and an installed app opening offline. `node test/app_creator.mjs answers links` runs named suites; only `page` needs the browser. Links carry the generated apps' stylesheet as the token `BASE 1`, so a hash in the suite freezes it: a new look becomes `BASE 2`.
- `npm run test:prompt_injection` checks the Prompt Injection Sanitizer: the OWASP cheat sheet's attack types and examples, hidden Unicode against encoders written in the test, ordinary text, emoji and other scripts left alone (this site's own README and IDEAS.md among them), that the clean text is the input minus the cuts to the character, hostile and huge input, and in Chromium the copy, undo, files, old settings and that no request carries the text. Suites run by name: `node test/prompt_injection_sanitizer.mjs owasp calm`; only `page` needs the browser.
- `npm run test:recipe_converter` checks the Recipe Converter core without dependencies: numbers as people paste them (fractions, ranges, decimal commas), scaling into measures a cook owns, counted nouns, cup-to-gram weights from King Arthur Baking's chart, °F/°C, pan sizes, servings lines, and a 15 000-line list.
- `npm run test:mahjong` checks Mahjong Solitaire: stacks are sound, every deal can be cleared and is the same in a browser that sorts differently, shuffles and saves keep the table; in Chromium touch, undo, reload, one unfinished game per table, the way out of a stuck table, damaged saves (about ten seconds; `node test/mahjong_solitaire.mjs rules` skips the browser).
- `npm run test:spider` checks Spider Solitaire: the rules, that a sample of the listed deals can still be won (`--all` for every one, many minutes), hints that never go in circles; in Chromium tap, drag, keys, undo, reload, a damaged save and a whole game to the finished web (about 20 seconds). Another shuffle or deal voids the page's lists of winnable deals: solve them again.
- `npm run test:sunset_hoops` checks 3D rim and board contacts, seeded shooting positions, flick release position, slingshot power, jump timing, wind, spin, scoring and embedded court audio without a browser.
- `npm run test:menagerie` runs the rules out of `games/menagerie.html` in Node, without a browser: a seed always breeds the same herd, broods by rank, genes in range, released animals, bodies that hold together and come to rest on all eleven lands, roofs that stop them, what each kind of foot is good at, and that selection crosses the first land. Run it after any change to the body, the muscles or a land; it takes about ten seconds.
- `npm run test:video_to_gif` checks trim parsing, frame order, GIF timing, estimates and LZW round-trips without dependencies.
- `npm run test:document_scanner` photographs a page with known marks through a pinhole camera written in the test and wants it back: corners, true proportions, paper format, white paper with its grey print and pale boxes still there, curled edges, which way up. Its fax code is read by a T.6 decoder written there, its PDF by a small parser; then Chromium: example, scan, dragging, undo, reload, size limit, card sheet, wrong and broken files, and that a scan sends nothing. `node test/document_scanner.mjs core` needs no browser (about 20 seconds).
- `npm run test:jpg_to_pdf` checks that JPEGs and plain PNGs go into the PDF byte for byte, without Exif, that photos lie upright for all eight Exif orientations and every turn (Poppler's `pdftoppm` draws the PDFs; skipped without it), that the PDF is sound, and that size limits are kept. `node test/jpg_to_pdf.mjs browser` drives the page in Chromium and needs a server on 8099.
- `npm run test:handwriting_to_font` draws the printed sheet with known letters, bends, shades and tilts it into a photo and checks that every letter comes back where it was drawn; then the TTF writer (tables, checksums, accents, alternates, kerning) and, in Chromium, writing on the pad, reload and download. `node test/handwriting_to_font.mjs read|font|browser` runs one part. With `pip install fonttools opentype-sanitizer uharfbuzz` (`PYTHON=path` picks the interpreter) the font also goes through those; without them that step says SKIPPED.
- `npm run test:text_to_handwriting` checks Text to Handwriting: no word, indent or tab is lost between the text and the pages, nothing stands beyond the margins, every hand writes every Latin letter of Europe, equal letters differ, the PDF and ZIP are whole; and in Chromium typing, saving, a font of one's own, what the earlier version stored and a phone's first screen.

Most pages in `games/` and `tools/` do not have tests and do not need them: they are small
enough to check by opening them. A page earns a suite here when it grows past the point
where a person can hold it in their head — when a change to one corner can quietly break
another, and the breakage would not be visible from the page itself.

The homepage has a separate Cypress suite in `cypress/`, kept there because Cypress dictates
its own layout. `cypress/e2e/index.cy.js` drives `index.html` + `arcade.js` at a 1280px viewport
(the desktop search hides at 1000px and below) and promises: no `console.error` or uncaught
exception; typing in `#srch` cuts the library cards (`#cards a.cab`) down to exactly the entries
`search.js` finds in `data/*.json`, best match first; the kind filter shows only entries of that kind; one card per entry, each linking to a page
that answers 200; and the footer of the served HTML links to `games/` and `tools/`, whose static
lists link every entry - the path crawlers take. Run it with `npx http-server -p 8099` and
`npx cypress run --config baseUrl=http://localhost:8099` (needs `npm i --no-save cypress`).

## Last Piece (Jigsaw Puzzle)

`npm run test:jigsaw` runs the core out of `games/jigsaw.html` in Node, without a browser, in under two seconds.

| area | promise |
| --- | --- |
| the cut | a random point of the sheet lies in exactly one piece, for every size and a photo's odd shapes; three cuts broken on purpose must fail the same check |
| the rules | a bot that lays every piece roughly right finishes, with and without turned pieces, on the board and off it; a piece in the wrong place or with the wrong turn never joins |
| saves | a save comes back the same, a damaged one is refused, and a half-finished puzzle of the page's first version (`jigsaw.save.v1`) keeps its joined pieces |
| the pictures | 300 seeds of each scene are drawn without an endless loop, and one seed always draws the same picture |

The daily result is covered by `npm run test:daily`.

## Everything Converter

`npm run test:converter-batch` tests the multi-output queue, then uses a 390 px Chromium window
to check WebP and JPEG bytes, copied JSON, merged downloads, duplicate ZIP names, a failed row
and its repair, Unicode CSV columns (also on their way to TOML, XML, INI, env and properties), what
pasted text is taken for, undo, Stop, a late microphone, and a large table converted in a worker. It serves
the page itself and needs Playwright, Chromium and jszip@3.10.1. Use
`node test/everything_batch.mjs core` for the DOM-free batch logic with Node alone.

```sh
npx http-server -p 8099                  # the page needs http, not file://
npm run test:converter                   # or: node test/everything_converter.mjs
node test/everything_converter.mjs graph edges   # one or more named suites
VERBOSE=1 node test/everything_converter.mjs     # print passing assertions too
```

`everything_converter.mjs` drives the real `tools/everything_converter.html` in headless
Chromium rather than unit-testing extracted copies of its code, because the failures that
matter there are the quiet ones — a conversion that returns the wrong file type, a parser
that drops half its input, a route through five steps that could never work.

Eleven suites:

| suite | what it checks |
| --- | --- |
| `graph` | duplicate top-level functions, mimes missing from the registry, formats with no producer or consumer, route lengths, terminal edges used mid-chain, and that everyday conversions stay short |
| `detect` | what a dropped file is taken to be — extension first, content only when the extension says nothing |
| `edges` | every declared (converter, input, output) triple against a generated fixture |
| `roundtrip` | convert out and back, and insist the data survives |
| `adversarial` | malformed, empty, unicode and otherwise unkind input |
| `codecs` | the hand-written QR, BMP and TIFF codecs against reference implementations |
| `media` | the ffmpeg engine under failure — crashes, repeated failures, formats that once failed every time |
| `documents` | Word, slides, e-books, rich text, spreadsheets, Markdown and web pages turned into PDFs, read back with pdf.js: words, order, page numbers, heads and feet, page breaks, links, no source code printed, nothing fetched or run; locked, old and damaged files say so; on a phone the file, the button and the result are in sight |
| `odd` | the curiosities against definitions from outside the page: known Brainfuck, Whitespace, XPM, XBM, Sixel, G-code, GPX, RTTTL and ABC by hand, punch codes, EBCDIC bytes, the Spectrum's scrambled rows, 440 Hz; cassette, SSTV and Morse also through a hiss at another rate; what is packed comes out the same with its name; and the numbers on the first screen are the real ones |
| `tours` | the scenic route: 77 seeded tours from ten kinds of file all run and arrive, few need a detour, and the link of each gives the same route again |
| `ui` | the real page flows with a hostile file name, merging, and the default target a dropped file gets |

`edges` makes some 170 FFmpeg runs on one page, which the tab only survives because the page replaces the engine every 20 runs.
One engine used to take the tab down after 50 to 85, and this suite with it.

Fixtures are generated at runtime — the office files in `everything_converter_documents.js`, the rest in
`everything_converter_fixtures.js`, which is injected into the
page and builds one sample per format (using the tool's own converters for the formats with
no convenient literal form), and `tiff_fixtures.mjs` writes TIFFs from the spec in every
byte order, photometric interpretation, strip layout and compression the decoder claims to
support. Nothing binary is committed.

Converters that fetch a library from a CDN (ffmpeg.wasm, pdf.js, tesseract, JSZip, mammoth,
js-yaml, marked, xlsx and more) are reported as **skipped, not passed**, when the network is
unavailable. To run them offline anyway, install the same pinned versions and pass
`--mirror`, which answers the page's CDN requests from `node_modules` — the exact files
production loads, with no network:

```sh
npm i --no-save heic2any@0.0.4 json5@2.2.3 pdf-lib@1.17.1 xlsx@0.18.5 js-yaml@4.1.0 \
  jszip@3.10.1 mammoth@1.11.0 marked@15.0.4 msgpack-lite@0.1.26 pdfjs-dist@3.11.174 \
  tesseract.js@5.1.0 turndown@7.2.1 jspdf@2.5.2 @ffmpeg/ffmpeg@0.12.10 \
  @ffmpeg/util@0.12.1 @ffmpeg/core@0.12.10 @tesseract.js-data/eng \
  @pdf-lib/fontkit@1.1.1 docx-preview@0.3.7 @expo-google-fonts/arimo@0.4.1 \
  @expo-google-fonts/carlito@0.4.1 @expo-google-fonts/cousine@0.4.2 @expo-google-fonts/tinos@0.4.2
node test/everything_converter.mjs --mirror
```

The versions must match the URLs in the page; `cdn_mirror.mjs` lists them and says which it
could not serve. With the libraries available, fixtures that need them are built too — PDF,
spreadsheets, DOCX and every audio and video container — so their converters are exercised
rather than skipped.

`qrcode`, `jsqr`, `utif` and `bmp-js` are optional: the `codecs` suite cross-checks against
them when they are installed and skips those comparisons when they are not.

## Pingu Throw

```sh
npm run test:pingu                       # or: node test/pingu_throw.mjs
node test/pingu_throw.mjs gameplay       # one or more named suites
```

`pingu_throw.mjs` needs no browser and no server. The page is almost all presentation — the
camera, the yeti, the penguin, the tape and the level, particles, sound — around a small
fixed-step physics core in `<script id="core">`, and the promise is that none of it touches the
throw. So the test runs that block in Node's `vm`, feeds it frame times the way the page's
`requestAnimationFrame` loop does, and presses on chosen frames.

| suite | what it checks |
| --- | --- |
| `gameplay` | the distance for 21 swings at 60 Hz and 144 Hz, to the centimetre, against a table recorded from the version before the remake (a55e355); no swing, a whiff and its timing, and that the page's slow motion after a hit moves nothing |
| `ghost` | a ghost — your best, or a friend's challenge link — carries only the height the penguin was struck at, and flown from that alone lands on the same number |
| `page` | the page's own script in a bare window: it saves a throw under the old keys, shows a best the old page saved, reads a friend's link and ignores malformed ones |

If a change is meant to alter the physics, the `GOLDEN` table has to be re-recorded on
purpose — that is the point of it.

## Moor Chicken

```sh
npm run test:moorhuhn                    # or: node test/moorhuhn.mjs, under half a minute
node test/moorhuhn.mjs shot secrets      # named suites only
node test/moorhuhn.mjs --page=old.html   # run against another copy of the page
VERBOSE=1 node test/moorhuhn.mjs balance # also print what every bot scores
```

Runs the DOM-free `<script id="core">` block of `games/moorhuhn.html` in Node's `vm`: no DOM, no browser, no
server. The core is the whole hunt in metres and seconds, the page draws it in WebGL and turns clicks into
directions from the eye.

| suite | what it checks |
| --- | --- |
| `moor` | the same seed gives the same birds, there is one to shoot at when the clock starts and the moor is never empty, two giants a hunt and both whole on a phone held upright |
| `shot` | a shell on the middle of a bird takes it, whatever it is doing; the edge of the bird is the edge of the target; help for fingertips takes the nearest bird and never makes a double; two through one shell pay double |
| `gun` | ten shells, a dry pull that loads, a shot that ends the loading, a click too early that is kept |
| `score` | what each distance pays, the rows of five, the feathers on the result card |
| `secrets` | all eight can be found from the hunter's stand, the sign costs 25, the stones want their order |
| `balance` | bots from a first-timer to an expert stay in their bands, aiming beats spraying, choosing birds beats staying with one distance, a phone is as good as a desktop |

## Flyway (Duck Hunt)

```sh
npm run test:flyway                      # or: node test/duck_hunt.mjs
node test/duck_hunt.mjs shot flight      # named suites only
node test/duck_hunt.mjs --page=old.html  # run against another copy of the page
VERBOSE=1 node test/duck_hunt.mjs pacing # also print each bot's reach and its escapes by cause
```

Runs the DOM-free `<script id="core">` block of `games/duck_hunt.html` in Node's `vm`: no DOM,
no browser, no server. The core is the whole hunt in plate units and game time; the page only
paints it, so this is where a change to one corner shows up in another.

| suite | what it checks |
| --- | --- |
| `rules` | quota, speed and flush time only climb (with floors and ceilings), species arrive in order, the goose closes every third stop, the stop plan's shape and its banded birds, and that a daily seed is the date |
| `shot` | the pattern radius to the unit, doubles at twice the price, the clean-flush bonus, dry fire, an empty gun sending the flush off, the goose's three hits (never in the tally), and the fourth-shell and calm-air perks |
| `flight` | over whole bot seasons on a wide and a tall plate: every flush ends, no bird leaves the plate sideways or flies into the treeline, every fall lands in the water; the same seed and shots replay the same season; a miss does not change today's birds; a resize keeps birds in place |
| `pacing` | three deterministic bots (sharp, average, new) must each clear a band of stops, and the phone and desktop plates must play alike |

If the balance is changed on purpose, move the bands in `pacing` with it and say why.

## Minesweeper

```sh
npm run test:minesweeper                 # or: node test/minesweeper.mjs
node test/minesweeper.mjs solver game    # one or more named suites
node test/minesweeper.mjs --page=old.html
```

The page's "No guessing" box promises that every board can be cleared by deduction from the
first click. A board that secretly needs a coin flip looks exactly like one that does not, so
the promise cannot be checked by playing. The page keeps its board, game rules, solver and
generator in a `<script id="core">` block with no DOM; the suite runs that block alone in
Node's `vm`. The page around them is checked in Chromium.

| suite | what it checks |
| --- | --- |
| `solver` | on 4,500 random boards the solver never opens a mine or flags a safe cell; it reports a real 50/50 as needing a guess; the subset rule and the mine count each clear a board nothing else would |
| `generate` | exact mine counts, the first click and its neighbours never mined (with and without no-guess), every no-guess board cleared by the solver, a board too dense for no-guess giving up inside its time budget; prints tries and milliseconds per level |
| `deduce` | the cell the page calls certainly safe after a loss never holds a mine, the numbers it rings touch the cells they prove, and on a no-guess board there is always one |
| `page` | in Chromium (skipped without Playwright): a game won by keyboard alone, holding to flag, best times that last, older settings, the proof shown after a loss |
| `game` | the first click never loses, re-clicking an open number changes nothing, flags block opening and do not count toward the win, chording opens the right cells and loses on a wrong flag, and solver-played no-guess games are won exactly when the last safe cell opens |

Each check has been seen failing: a solver that settles a subset difference as mines too
eagerly, a flood fill that reopens open cells, and a deal that spares only the clicked cell.

## Blobby Volley

```sh
npm run test:blobby                      # or: node test/blobby_volley.mjs, about 25 s
node test/blobby_volley.mjs rules ladder # one or more named suites: physics, rules, ladder, page
```

`physics`, `rules` and `ladder` run the page's `<script id="core">` in Node: the ball's one speed and direction after a touch, jump heights, both
sides mirror images; touches, serve, scoring, two clear points; and that each of the five opponents beats the one before it and none ever stands still
for good (a serve it jumped past did that once). `page` needs Chromium and plays with real touches, keys and the mouse, upright and sideways.
A changed number in `CAST` needs `ladder`; how a newcomer fares was tuned with a bot, see the pull request that brought the suite.

## Connect Four

```sh
npm run test:connect4                    # or: node test/connect_four.mjs
node test/connect_four.mjs search        # one or more named suites
node test/connect_four.mjs --page=old.html
```

The computer opponent is a search — negamax with alpha-beta, a transposition table, history
ordering and a narrowed window at the root — and every one of those is a way to skip a move
that should have been looked at. A pruning bug does not crash; it plays a slightly worse move,
which nobody can see from the page. The suite takes the page's DOM-free `<script id="core">`, splices a
plain minimax beside it that shares the board and evaluation, and runs both in Node. `decider` checks what the
page says after a game, which move decided it and what would have been better, against a solver that shares no
code with it, on 60 played-out games, and earlier positions against the opponent's search. The judge names a
disc only when it has searched to the last one. Without the time for that it names the last disc if that left a four open,
and otherwise what made the trap: two fours at once, a hole above the block, or no harmless column left.
Easy overlooks a threat now and then on purpose (`slip`), the other two never do.
Rounds that survive a reload, the keyboard and the sideways phone are in `test/half_played.mjs`,
`test/keys_only.mjs` and `test/sideways.mjs`.

| suite | what it checks |
| --- | --- |
| `search` | on 400 random positions at depths 1–5 the pruned search returns exactly the minimax score, and the narrowed root finds the same best score and the same set of best moves as a full-window root |
| `tactics` | on 250 random positions, at every difficulty: the answer is a legal column, a win on the board is taken, a single threat is blocked (even when the game is lost anyway), and no move hands over a win that another move would avoid; each level also finds the last empty column |

Each check has been seen failing: swapped transposition-table bounds, move ordering that drops
the last candidate, and a lost position where the computer stopped blocking.

Playing strength is not asserted here, because Hard searches against a clock and its games
are not reproducible. It was measured when the search went in: against a red bot that looks
six moves ahead, Hard went 37–0 with 3 draws over 40 games (the old one-move heuristic lost
39 of 40), and a copy of the search given three seconds a move as red still beats it.

## Downhill Dreamer

```sh
npm run test:downhill                    # or: node test/downhill_dreamer.mjs  (about 30 seconds)
node test/downhill_dreamer.mjs rules guide
node test/downhill_dreamer.mjs --record  # print a fresh golden table instead of checking
node test/downhill_dreamer.mjs --page=old.html
```

The page is a one-button game and everything it promises is feel: that diving into the hills
gets you somewhere, that the landing guide tells the truth, that nobody ever crawls up a hill at
walking pace, that the night wins in the end. None of that shows in a diff, and every number in
the tuning table pulls on all of it at once. The page keeps its terrain, fixed-step flight and
rules in a `<script id="core">` block with no DOM; the suite runs that block alone in Node's
`vm`. Four bots play whole days on fixed seeds, each deciding 60 times a second and acting after
a reaction delay: `idle` never presses, `diver` holds whenever the bird is going down, `reader`
follows the guide ring (ten looks a second, a fifth of a second slow), and `sharp` compares
diving with floating every frame.

| suite | what it checks |
| --- | --- |
| `world` | seeds build the same hills every time; islands start where `islandAt` says and grow longer; no step or cliff at any border out past Dreamland; Dreamland's hills are flatter |
| `rules` | one landing at a time: perfect, great, good, hop and crash by angle; a slide comes out faster, a crash slower but moving; fever on the third slide, super fever on the eighth, a crash ends both; islands, speed milestones and nightfall |
| `guide` | from ~800 moments in the air, the prediction behind the ring (float a reaction time, then dive) and the plain dive and float predictions land within 3% of the real flight, with the same verdict |
| `feel` | each bot's day: the diver still slides more than a quarter of its landings; the reader slides seven in ten and chains a dozen; nobody crawls; skill pays in score, distance and time; the night wins within seven minutes |
| `golden` | the reader's first 90 seconds on three seeds, to the point; re-record on purpose with `--record` |

Each check has been seen failing: no dive tuck (the feel floors fall), a prediction that forgets
the push at an island border (the ring drifts), a border blend too short for Dreamland's hills
(a cliff at island 29), and a fever one slide late.

## Mushy Peas

```sh
npm run test:peas                        # or: node test/mushy_peas.mjs  (about fifteen seconds)
npm run test:peas-browser                # the real page in Chromium (a few minutes; needs cdn.jsdelivr.net)
node test/mushy_peas.mjs curve           # named suites only
node test/mushy_peas_browser.mjs phone buttons
```

`test/mushy_peas.mjs` runs the DOM-free `<script id="core">` block of `games/mushy_peas.html` (the park, its physics, tools, prices
and the ending). `stand`: 43,683 pieces, woken and left alone, lose nothing. `fall`: a water tower or a hotel without its foot comes
down whole and leaves nothing in the air. `shop`: needs, prices and levels. `free`: the player walks away from forty places in a
half-destroyed park. `save`: a round trip piece for piece, junk refused; what is in the air when one leaves is paid for once, a golden Pim among it found. `skills`: a player who only presses E or R gets
upgrades for the newest tool, and with its first ones it beats the tenderiser at the same eight places. `curve`: six casual players (`test/mushy_peas_bot.js`) reach
the last pea; it prints when each had every tool and the best minute with each, and wants the tools in their windows, the masher to
beat everything before it and the pin to have a minute of 5,000 pieces. Run it after touching any price or strength.
`offices`: the second address, open once the park is finished: it stands, its save and prices are its own, the fork pulls an office
tower over, the drain never opens under one's feet, four casual players see it through.

`test/mushy_peas_browser.mjs` lets the same bot play the page from the Start button to the field after the ending through the page's own
controls, on an upright phone, a sideways one and a desktop, with real taps for every order, and carries on past the ending (letter,
walk, menu, reload, start over). `buttons` taps everything there is at seven sizes, `price` buys while prices move and tickets swing, `mouse` tries the captured mouse, `picture` the
adapting resolution. `offices`, `offices_desk` and `offices_buttons` do the same at the second address, `visit` goes there and back from
the letter, the menu and the title. `surface` draws every surface, whole and cracked, at four places in the air: a flying wall keeps its cracks where they are. `loading` holds the
drawing that goes up while the page loads against the title it turns into: same camera, same pieces, same picture, for every kind of save, and no button that cannot be pressed yet. `SHOTS=dir` leaves a picture at each tool and step of the ending.

## Cul-de-Slash

```sh
npm run test:slash                       # or: node test/cul_de_slash.mjs  (about forty seconds on four cores)
npm run test:slash-browser               # the real page in Chromium (about two minutes; needs cdn.jsdelivr.net)
node test/cul_de_slash.mjs pieces broom  # one piece, with its figures
node test/cul_de_slash_browser.mjs reload book
```

`test/cul_de_slash.mjs` runs the DOM-free core between the marks `CORE` and `/CORE` of `games/cul_de_slash.html`. `plan`: every piece, node and
artefact has its line, and the four written builds can be drawn. `fight`: a good player is at least twice as fast as one who only
swings, who gets there all the same. `rules`: the one rule of each foe, what players stumbled over (holes one walks through, foes that walk home, the
throw, the last blow with every weapon), the strength shown over a foe (by its kind, one more for a captain, never by the player), a lesson that hurts nobody, a first trick
that is felt, and a second of grace from whoever stands out of sight. `pieces`: each piece beats some group of foes clearly faster than the same
player without it. `save`: a summer packed in a fight comes back. `summer`: four players (`test/cul_de_slash_bot.cjs`) reach the ending with
the whole picture drawn. Run it after touching any figure in there.

`test/cul_de_slash_browser.mjs` plays the page itself: `first` (real mouse, keys and two thumbs at three sizes), `lesson` (the first minutes with the real controls, left and come back to, skipped), `escape` (one press opens the menu, the next closes it, and the music
keeps its tempo), `reload` (left in the middle of a
great fight, on the giant, before the last blow), `book` (drawing, keeping, starting over), `set` (the sliders, figures and bars, scratches
that lie on what was struck), `picture` (the resolution gives way and comes back), `summer` (a whole one through the page's own events).

## Bottom of the Sea

```sh
npm run test:sea                         # or: node test/bottom_of_the_sea.mjs  (about fifteen seconds)
npm run test:sea-browser                 # the real page in Chromium (a few minutes; needs cdn.jsdelivr.net)
node test/bottom_of_the_sea.mjs rules pacing      # named suites only
node test/bottom_of_the_sea.mjs --page=old.html
```

`test/bottom_of_the_sea.mjs` runs the DOM-free `<script id="core">` block of `games/bottom_of_the_sea.html` (tools,
carriers, ways about, contracts, buyers, helpers, stages and finds, all in its `CFG`). `rules`: a scoop goes into what you
carry and spills when it is full, selling pays the price a litre, the pipeline sells every scoop at once, each rail goes
exactly as far as its stage allows, a helper waits for the buyer tier that can take its water, what the buyer cannot
take runs back (or, under the clouds, is blown away with some of it raining back), promotions wait for their depth and
their price, finds and the plug open only once the gauge passes them, the walk to the water grows with the beach's
slope, and the forecast starts at "never". `effects`: every find, the duck and the milestones change the number their
card names. `save`: a game round-trips, an old basin save starts afresh, nonsense is clamped. `idle`: time away is paid
for no faster than the buyer takes it, for at most eight hours, and is not play time. `pacing`: three bots (eager,
casual, and a newcomer who buys the cheapest thing but stops hiring once the shop says their water runs back) walk the
beach and play the whole sea; each must pull the plug in its window (22-34, 30-50, 45-85 minutes) with no long wait for
anything new, lay the pipeline before the promotion and the promotion before orbit, and find everything; the eager bot
spends more than half the game on foot, walks kilometres and earns the records an eager player would. Run it after
touching any number in `CFG`.

`test/bottom_of_the_sea_browser.mjs` drives the page itself in headless Chromium with its loop switched off
(`window.__botsManual`) and frames stepped through `window.__bots`, drawing one only now and then because SwiftShader
takes about a second a frame. `beach`: by real input, W walks you down the sand and the walk is counted, clicks on the
water fill the bag until it says it is full, a click on the machine walks you up and sells, the receipt prints the
sea's remaining litres and the machine shows a new price after a contract. `career`: the rest of a game bought through
the core and seen through the page; the pipeline lies on the sand and statements come in by the minute, the promotion lifts the view to above the bay, a
button takes you back down to the water's edge and up again, a click from orbit sends the Moon spoon down to the sea, the planet's oceans shrink until the
plug's glint can be clicked, a click on the plug at the bottom pulls it and the end card comes up, with no page or
console error, and a reload opens at the bottom of the empty sea. `walk`: a bot walks the real
beach through the page's own goals and lays the pipeline within 30 % of the core's straight-line reckoning. `duck`: a duck bobs up in view and a click on it
starts the boost. `offline`: a save two hours old returns with what the helpers sold meanwhile.

## Bubble Break

```sh
npm run test:bubble                      # or: node test/bubble_break.mjs  (about five minutes)
node test/bubble_break.mjs sheet rules materials   # named suites only
node test/bubble_break.mjs --page=old.html
```

An incremental is a web of numbers in which every constant pulls on all the others: one cheaper
node, one more second of break time or a bigger sheet can turn a ninety-minute career into
twenty minutes, or a break into one that never ends, and nothing in the diff shows it. The page
keeps its sheets, verbs, trees and economy in a `<script id="core">` block with no DOM; the suite
runs that block alone in Node's `vm`. Its player is limited the way a person is: five taps a
second with a few pixels of aim error, swipes at 1,500 px a second across a sheet drawn 900 px
wide, specials first (sugar before the rest), thick bubbles held, and once it has Cordon tape it
draws loops at the same speed. On fragile wrap it never presses the print and ends a swipe short of
it. Between breaks it buys the cheapest thing it can, and it quits when its callus gain stops growing.

| suite | what it checks |
| --- | --- |
| `sheet` | a circle pops exactly the bubbles whose centres lie inside it (480 circles against brute force), and so does a hand-drawn loop (30 loops); the count of bubbles left matches the bitset after mixed actions; a swipe never pops more than its strength; a press, a swipe and a new sheet at half a million bubbles, and a sheet, a press and a loop at thirty million, stay within a frame's budget |
| `rules` | thick bubbles need a held press; pressing a flat one spoils the combo, swiping over it costs strength; machines leave gold and espresso to the player; espresso never adds more than 75 % of the break; giants take exactly their presses, a swipe counts once, and their shockwave pops; a cleared sheet pays and stops the clock while the next slides in; no forks (the intern buys both sides), Own mug; quitting and the coffee fund's first five breaks; the calluses shown live during a break are what quitting pays, and the next one comes at exactly the Plopps shown (200 mixed states); workplaces promoted by calluses earned and never sold, the next job always at the newest one (an old save's pick of an older one dropped), the world opened by calluses earned in the country; a visit plays one break at another reached workplace with this job's upgrades, counts its bubbles, sheets and time, and leaves the job's Plopps, upgrades, orders and progress untouched; a sugar rush multiplies and holds the combo, and machines leave sugar alone; a zipper opens its row, Cross stitch its column; a closed loop pops its inside and pays triple, an open curve does not; a chain reaction spreads and dies out by itself; Iron thumb; lightning: a press charges it, a full charge sends one bolt of exactly its strikes that pop and charge nothing back, no bolt goes where nothing is left to pop and the charge waits, none on fragile wrap, a bolt pays the combo, Forked lightning branches, Thunderstorm strikes only in a sugar rush, the Tesla coil starts a job with it; a country sheet counts a hundred bubbles to a cell and pops and pays them all; orders, their bonus and who gets which; stickers; a first-version save still loads, gets back the calluses it spent on workplaces and the promotions it has earned, and an order its workplace no longer gives is swapped on load |
| `materials` | special deliveries: none at the desk, jumbo wrap on the second sheet in the warehouse and then one sheet in four, fragile wrap first in the factory, a visit brings only its own workplace's; the first sheet of a new material holds the clock. Jumbo: about 160 giant bubbles at every workplace, the machine off, worth 11 s of the player's usual popping; the first touch only squashes, one stroke never pops what it squashed, and a pop sets off exactly the squashed bubbles connected to it (against a flood fill). Fragile: by fingertip with no machine, no lasso, waves or giants, and the clock at half speed; the print is not in the count and a machine goes round it; pressing it cracks it, pays nothing and ends the combo; an untouched print pays ×4, one crack ×2, more ×1. A small sheet carries a few specials, not the dozens its rates would give. Shrink: warm bubbles pay ×1.5, the heat takes exactly what is left and pays nothing for it, its pace is four fifths of yours on ordinary wrap, between 5 and 40 s. Mastery levels and what each gives, the four new stickers, a save from before deliveries |
| `idle` | a break without touching the wrap earns nothing; a fully built machine earns under 40 % of a player, at the desk and in the city |
| `pacing` | two seeded careers: first quit, warehouse, factory, city, country and world each inside their window, no break's clock past 90 s and fragile wrap's half-speed clock adding at most 20 s, each workplace popping far faster than the last, no job handing over half its break tree after one break, one to four jobs per workplace, orders done along the way |

Each check has been seen failing: bonus time without its cap, flat bubbles that spoil a swipe,
machines that take gold, a swipe that overshoots its strength, a circle a third of a bubble too
wide, a giant counted twice by one swipe, thick bubbles that pop at a
touch, a clock that runs during the slide, a machine that takes gold and giants (87 % of a
player), a start-of-job lump sum worth most of the tree, and a first break stretched to 137 s;
and for the second version: loops paying single, a chain reaction with no cap (181 blasts
waiting), machines taking sugar, a missing cross stitch, loop edges rounded instead of floored,
combos that lapse during a rush, Iron thumb without effect, orders worth nothing, a lost save
migration, loops without Cordon tape, stickers worth double, a zipper that stops at one end, and
an unreachable order kept in an old save; and for the third: a swipe popping what it squashed
itself, a machine cracking the print, a crack that keeps the combo, the wrong print bonus, jumbo
wrap at full strength (the world twelve minutes early), deliveries one sheet too often, the new
material arriving on the first sheet or at a workplace it does not belong to, a heat gun that pays
for what it takes or runs at the player's full pace, a cascade that pops unsquashed bubbles, the
clock running through a new material's first sheet, and the lasso on fragile wrap. Then, after the
first player's notes on it: a small sheet worth a whole ordinary one (six times the pace in the city),
the pace measured on the special sheets themselves, thirty specials on a sheet of 165, and a bot that
tapped thick bubbles with Iron thumb and never held one, which stalled it on fragile wrap for a whole break.
And for the fourth: lightning whose strikes paid no combo, so buying it lost a player money, and a
country whose first break bought two thirds of the tree. After the first player's notes: bolts striking
wrap that was already popped, and lightning cracking the print on fragile wrap.

## Three Gates

```sh
npm run test:towers                       # or: node test/tower_defense.mjs  (about 15 seconds)
node test/tower_defense.mjs rules balance
node test/tower_defense.mjs planner       # opt-in, about two minutes
node test/tower_defense.mjs --page=old.html
```

`games/mini_tower_defense.html` used to be a tower defense nobody could lose: two fully upgraded
towers held sixty waves, gold piled up past twenty thousand, and nothing about any wave asked for
a different answer. The rework rests on three promises a screenshot cannot show - that the card
naming the next wave tells the truth, that different waves need different towers, and that a board
which ignores both eventually falls. The page keeps maps, waves, towers and rules in a
`<script id="core">` block with no DOM; the suite runs that block alone in Node's `vm` and plays
whole games through the same commands the buttons use, one decision every 0.7 game seconds.

Bots: `idle` builds nothing; `pair` is the old page's winning build (one laser, one gun, fully
upgraded); `greedy` is its dominant strategy (guns and lasers 2:1 on the best road cells, never
reading the card); `reader` builds the tower the card names for the coming wave's main threat;
`unread` is the same player building from a fixed rotation instead; `planner` tries every
affordable purchase in a copy of the game and plays each forward to the end of the coming wave;
`blind` is the planner shown a generic wave of the same strength instead of the card.

| suite | what it checks |
| --- | --- |
| `maps` | 300 seeds: three gates opening at waves 1, 7 and 15; routes one cell a step and inside the board; no road touches another or itself except where a side road joins; flyers' lines end at the core; room to build |
| `rules` | armour per hit with a 15% floor; every wave spawns exactly what its card listed, and the card does not depend on how you play; the five-wave introduction and alternating bosses; flyers keep to their line and ground towers never hit them; refunds, early calls, shield and bomb; same seed and play, same game |
| `balance` | twelve seeds per bot: building nothing loses by wave 5; the old two-tower build and the old greedy strategy fall by the mid-teens; the reader beats its blind twin by two waves at the median and four in the worst game, and beats the old build by four; nothing reaches wave 40 |
| `planner` | careful play gets five waves past the reader, still ends, and uses all five towers for at least 5% of its damage; reports, without asserting, what the card is worth to it |

Two mutants have been seen failing the balance suite: the old linear health curve (the reader
survives to wave 61) and a card that always says "grunts" (the reader falls to wave 10, behind
its blind twin). The planner's number is worth knowing: a bot that can price every answer the
instant a wave appears gains almost nothing from the card. The card is for people, who cannot.

## Firefly Jar

```sh
npm run test:firefly                      # or: node test/firefly_jar.mjs  (a few minutes)
node test/firefly_jar.mjs rules sky skill
node test/firefly_jar.mjs pace --report   # the bots' year, night by night
node test/firefly_jar.mjs pace --seed=11  # the same year on another seed
node test/firefly_jar.mjs --page=old.html
```

`games/firefly_jar.html` is an incremental, and an incremental goes wrong in ways no single
screen shows: a season that takes three times as long as the last, two multipliers that feed each
other until one night earns fifty nights' worth, a wall of saving in front of a gate, jars in the
grass that play better than the player. The page keeps its rules, its tree and its economy in a
`<script id="core">` block with no DOM, and the suite runs that block alone in Node's `vm`.

Players look at the meadow every 0.3 s and move the pointer at most 650 px/s on a 390×844 phone
meadow or 1000 px/s on a 1280×800 desktop one; the jar trails the pointer as it does on the page.
Both moving players follow wisp trails, ride the aurora and drop their catch at path stones and,
every other night, into buds; they differ only in which fireflies they go for. `hunter` steers for
the rarer kinds it can reach (glow-worms, blue ghosts, femmes fatales, synchronous clouds), valued
at what they are worth where they are (a coloured beam, a puddle); `sweeper` takes whatever is nearest; `idle` never moves. The shop lights
whatever is cheapest and turns the season once nothing cheaper than the gate is left to buy. A
person is assumed to take about half as long again as the bots.

| suite | what it checks |
| --- | --- |
| `rules` | a dark firefly is caught at once and is worth the same as one caught in its flash; each rarer kind is worth what its page says and the femme fatale eats one firefly from the jar; a glow-worm sits still and never goes dark; a synchronous cloud flashes in unison and is dark most of the time; a brimming jar counts ×1.5; each journal page adds 4%; a full jar catches nothing; the lantern takes the whole jar and dawn takes what is left unless Late Homecoming keeps it; no night is longer than 80 s; turning a season darkens the crown, keeps gates and roots, pays rings and remembers levels, relit lanterns cost a quarter (Old Wood a tenth), Relight restores exactly what burned, Embers starts with 6% of the gate; a finished wisp trail lays a path and what is dropped at its stone arrives home; a bud stores the jar and blooms after three nights; a night replays from its seed and resumes from a save with the same flight, catches and time, including after rotating a meadow with buds and paths |
| `sky` | the first three nights are clear; every season has at least four kinds of night, none more than 45% of them, and always opens under its own sky; the moon runs through eight phases every eight nights; after rain there are 1.3× the fireflies, puddles lie clear of the lantern and a catch over one counts ×2; lightning makes every firefly flash back and doubles catches for a moment; fog lets the jar empty from further away; snow slows the fireflies to 85%; a full moon makes them flash less often and a moonless night brings more; wind drifts them downwind without blowing them off the meadow; no weather earns less than 80% of a clear night; lighting the Milky Way hangs the year's tree in the sky as a constellation, another year keeps the journal and the stars and makes light ×1.5, and an older finished save gets its constellation on load |
| `skill` | on both meadows, from early summer to late spring: steering for the rare lights never costs more than 3% and earns at least ×1.12 on average once they are about, sweeping keeps at least 60% of the steerer, and the jars in the grass earn at most 12% of it on their own |
| `pace` | the whole year on both meadows: Summer 11–20 bot minutes, each later season 9–22, the year 60–105; each later season relights the summer lanterns at least three times as fast as the first summer lit them; outside Midsummer no night earns more than four times the one before; Midsummer runs away over at least seven nights and at most ×16 a night; never more than four nights in a row with nothing to light; on the phone meadow, year two takes 55–85% of year one without any season shorter than five minutes |

The numbers came from a tuner that priced each season in turn, so that a bot has lit all of its
lanterns about three minutes before its target and meets a gate worth about two and a half of its
best nights. Three things the suite caught on the way: paths that multiplied everything by 6.5 and
turned Autumn into a jump, the prestige re-climb running only 1.5× faster than the first summer
(a multiplier on income barely shortens an exponential climb; cheaper relights do), and Keen Eye
widening the glow until hunting it was worth nothing. Version 2 then dropped the bonus for catching
a firefly in its flash altogether (a flash lasts under a second, and people sweep), and moved the
reason to watch the lights to the rarer species, which are told apart by colour and rhythm.
Version 3 added weather and years: rain, storms, three more journal pages and ×1.5 a year made
everything richer, so every season's prices were raised by 15 to 60 percent, most in Midsummer
with its storms and in summer and spring, which see the most rain, until the year took as long as
before.

## Audio Cutter

```sh
npm run test:cutter                      # or: node test/audio_cutter.mjs
node test/audio_cutter.mjs join files    # one or more named suites
```

What you hear is what you save, a cut never clicks, and the file is exactly as long as it says. The `time`, `edges`, `join`
and `files` suites run the DOM-free core of `tools/audio_cutter.html` in Node: crossfades must keep their level and leave no
step in the wave, and reading the result in chunks of any size must give the same samples, because the preview and both
encoders read it that way. `page` opens files in Chromium by typing, mouse and phone, saves, and decodes the MP3 again: its
length and its first sample must be those of the selection, which holds only while the page writes its own Info frame. It
needs Playwright, no server, and the LAME encoder: from `node_modules` after `npm i --no-save @breezystack/lamejs@1.2.7`, else
from the CDN; without either the MP3 part is skipped and says so.

## Online Music Player

```sh
npm run test:musicplayer                     # or: node test/online_music_player.mjs
node test/online_music_player.mjs tags play  # one or more named suites
```

The page it replaced shuffled some songs twice and others never, called every FLAC, M4A and OGG file "Unknown artist", decoded the whole library into
memory and forgot it on a reload; none of that shows in a screenshot. `tags` builds files byte by byte (ID3 2.2 to 2.4 with the mistakes real programs
make, FLAC, Ogg, Opus, M4A, WAV, AIFF, and 1,200 damaged ones), `names` reads titles out of file names, `order` plays 400 shuffled rounds and wants every
song once in each, `picture` checks the coloured waveform against known tones. `add`, `play`, `lists` and `old` use the page in Chromium with WAV files
made on the spot: what is added, moved, renamed or removed is so after a reload and in a second tab, the next song starts within 0.15 s of the end of the
last, and the playlists of the old page (database `resonate`) move over before that database is deleted. Needs Playwright, no server, about 20 seconds.

## Audio Normalizer

```sh
npm run test:normalizer                  # or: node test/audio_normalizer.mjs
node test/audio_normalizer.mjs meter     # one or more named suites
node test/audio_normalizer.mjs --page=old.html
```

The page's promise is a number: pick the Podcast preset and a loudness meter reads -16 LUFS,
with no true peak past -1 dBTP. The page cannot check that itself, because it measures its own
output with the same meter it normalizes by - the version this replaced reported -16.0 to -16.3
on six recordings while ffmpeg's `ebur128` read anywhere from -18.3 to -13.8. The meter, the true-peak scan
and the limiter live in a `<script id="core">` block with no DOM, and the suite runs that block
in Node's `vm` against references that do not come from the page. Programme material is
synthesised from a seed (talkers with pauses and plosives, a bass-heavy groove), since no
recordings are committed. `page` uses the page in Chromium with files made on the spot and measures what it saves. All of it takes about 45 seconds;
the MP3 checks need the encoder (`npm i --no-save @breezystack/lamejs@1.2.7`, else it is fetched from its CDN; without either they are left out and the suite says so).

| suite | what it checks |
| --- | --- |
| `meter` | EBU Tech 3341 tests 1–5 within ±0.1 LU at 48 and 44.1 kHz; 997 Hz at 0 dBFS reads -3.01; sines from 20 Hz to 10 kHz read the gain of the 48 kHz K-weighting coefficients printed in BS.1770 within 0.05 dB; 30 s of silence inside the programme and a passage 20 dB down both drop out; surrounds count 1.41×, the LFE not at all; silence, under 400 ms, and everything under -70 LUFS have no loudness |
| `truepeak` | the fast scan agrees with a plain implementation of the Annex 2 interpolator on arrays of awkward lengths with bursts at both ends; a quarter-rate sine at 45° reads 0 dBTP though its samples sit 3 dB lower |
| `limiter` | speech and music driven 3 to 20 dB over stay under -1 dBTP at 44.1 and 48 kHz; audio under the ceiling passes through bit for bit; a lone spike gets exactly the gain it needs, reached by a straight ramp that starts 5 ms ahead; a file that starts loud and one that ends on a burst are both caught |
| `render` | speech and music land within 0.1 LU of -23, -16 and -14 under -1 dBTP; a 0 LUFS target stops short instead of piling on gain; without a ceiling it is a plain gain; a DC offset comes off first |
| `even` | two talkers 18 dB apart come within 4 dB, by at most 24 dB up and 10 down, without a step and without lifting the pauses; a steady sound stays; several files read as one programme like the same sound in one file |
| `files` | a tag keeps title and cover and loses old volume notes (ReplayGain, iTunNORM, RVA2); 16 and 24 bit WAV; CRC-32; an MP3 encoded in pieces has the same frames as one encoded in one go, none leaning on an earlier one |
| `page` | many files each land on the target under -1 dBTP, the ZIP is whole, another target sets all again, an album keeps its distances also at a loud target, a comma in the target, settings after a reload, changing one's mind while it works, an MP3 keeps its tag and lands on the number once decoded, bad files and a missing encoder say so |

Each check has been seen failing, by planting the bug back into a copy of the page: the
high-pass Q read as decibels and the missing gate (both in the page this replaced, caught by 12
and 9 checks), a clamp in place of the limiter (25), a ramp that starts from unity at the top
of the file (11), a make-up loop that chases an unreachable target (1), surrounds weighted like
fronts (2), and in-between peaks attributed three samples early (1) or late (10).

## SVG Path Editor

```sh
npm run test:svgpath                                  # or: node test/svg_path_editor.mjs
node test/svg_path_editor.mjs folder <dir of .svg> 300 # real icons through open, flip, turn and optimize
```

What `tools/svg_path_editor.html` opens has to look the same when it is exported, flipped or turned. `read` and `write` check
its `<script id="core">` in Node against SVG's path grammar; `random` compares 220 made-up paths and `shapes` a dozen
awkward SVGs (nested transforms, `<use>`, style sheets, a file that tries to run and load things) with the browser's own
drawing, pixel by pixel; `page` uses the page by hand, and opens work kept by its earlier version. `folder` was run
on 1,300 icons of Lucide, Material Design, Tabler, Bootstrap and Simple Icons (`npm view <package> dist.tarball`).

## SQL Minifier & Formatter

```sh
npm run test:sql                         # or: node test/sql_minifier.mjs
node test/sql_minifier.mjs exact tokens  # one or more named suites
npm i --no-save libpg-query && node test/sql_minifier.mjs pg --corpus=<folder of .sql files>
```

`tools/sql_minifier.html` never asks which database a script is for: its `<script id="core">` may only
change white space and the case of keywords, reads its own result back, and returns the script untouched
if anything else moved. The suites check layouts written out exactly, the operators, parameters, quoting
and comments of nine databases (`tokens`), the table count (`about`), the page in Chromium (`page`) and,
with `libpg-query` installed, that PostgreSQL's own parser sees the same tree before and after (`pg`).

## The Crusher and HTML Minify

```sh
npm run test:minifier                    # or: node test/code_minifier.mjs
node test/code_minifier.mjs css sql      # one or more named suites
node test/code_minifier.mjs css --css=node_modules/bootstrap/dist/css/bootstrap.css
node test/code_minifier.mjs --page=old.html --minify-page=old.html
```

A minifier makes one promise: what it hands back does what it was given. A broken result
looks exactly like a working one, so nothing on either page can show whether the promise was
kept. The version of `tools/code_minifier.html` this replaced minified every language but
JavaScript with regular expressions over raw text: Bootstrap came back without its responsive
headings and its form-validation messages, 45 of this site's own 330 pages drew differently
at desktop width once their stylesheets went through it (51 at phone width) and 70 once the
whole page did (72), three Python standard library modules came back as syntax errors, and SQL
strings lost their double spaces.
`tools/minify.html` had the same stylesheet collapse. Both pages keep their minifiers in a
`<script id="core">` block with no DOM; the suite runs those blocks in Node's `vm` and judges
what they return with things that do not come from the pages. It needs Playwright's Chromium,
no server, and takes about two and a half minutes, nearly all of it the `html` suite. Without
python3 or php those suites run their written-out cases only and say what they skipped; with
terser installed (`npm i --no-save terser@5.16.1`) the `html` suite also checks minify.html's
own JavaScript scanner.

| suite | what it checks |
| --- | --- |
| `css` | every `<style>` block on the site (344), through The Crusher with its defaults and with comments kept, and through minify.html: Chromium parses the result to the same rules in the same order, with the same computed value for every declaration (values that use `var()` or `env()`, and custom properties, compared as written, strings exactly); thirty-one sheets that each hold one trap - spaces around `+` in `calc()`, `.form :valid`, `0%` in a custom property, a zero inside `calc()`, `flex: 0px`, strings and no-break spaces, escapes, unquoted `url()`s, `@supports selector()`, a comment between two words, hex in a custom property, nesting - come out meaning the same and written as expected |
| `html` | every page on the site, drawn with scripts off at 1280 and 390 px as written and through each minifier (The Crusher with unquoted attributes on): the same visible text, the same box for every element, the same attributes; written cases for spaces between inline elements, no-break spaces, `<pre>` and `<textarea>`, an element the page's CSS sets to `pre-wrap` or `inline-block`, text beside a `<script>`, JSON-LD and shader blocks, conditional comments, `<img src="a.png"/>` and SVG; with terser, all ~390 inline scripts on the site through minify.html's scanner print the same syntax tree |
| `python` | eight written cases (a `#` in a string, blank lines in a triple-quoted string, a verbose regex, f-string fields holding quotes, the `#!` and encoding lines, string prefixes, a line continuation); with python3, every module of its standard library, minified with each combination of options, has the same `ast.dump` as the original |
| `sql` | ten scripts written out exactly: string contents, a mysqldump (version comments, backslash escapes, a `#` comment), SQL Server's `GO`, `#temp` and `[names]`, `DELIMITER`, psql's `COPY ... FROM stdin` rows and `\commands`, a `$$` body in PL/Python, PostgreSQL's `#>`, SQL*Plus's lone slash, a comment that opens another; with both options off nothing changes |
| `php` | one file with an attribute, a heredoc and a nowdoc, interpolation holding quotes, output outside `<?php`, a comment ending at `?>` and data after `__halt_compiler()`: all kept, comments gone; with php, each combination of options lints, tokenizes to the same tokens and prints the same when run |

Each judge has been seen failing. The replaced page fails 12 of the thirty-one CSS traps, and its
Python, SQL and PHP paths fail 23 of the 39 checks in those suites; deleting the whitespace
between tags, as its HTML path did, is caught on the two pages the suite plants it in; and
minify.html's JavaScript scanner, before template literals inside `${...}` were walked rather
than searched, printed a different tree for one inline script on the site
(`tools/html_template_generator.html`).

## Family Tree Builder

```sh
npm run test:familytree                   # or: node test/family_tree.mjs
node test/family_tree.mjs layout messy    # one or more named suites
node test/family_tree.mjs --page=old.html
```

The page draws a family as rows of generations: partners side by side, a child under the
middle of its two parents. The version this replaced stored a family as a plain graph and laid
it out breadth-first, so a married-in partner came out on their own children's row and a child
could only be given one parent. Entered through its own form, 21 generated families (729 people)
kept 50% of their parent links and put 0 of 347 couples on one row; trees built up from one
person kept 66% and 45%. Whether the new layout holds
for a real family - in-laws with their own parents, second partners, half-siblings, a tree
started from yourself and built upwards - is not something the sample shows, so the page keeps
its family model and layout in a `<script id="core">` block with no DOM, and the
suite runs that block alone in Node's `vm`; only the suite `page` needs Chromium. All of it takes under ten seconds.

| suite | what it checks |
| --- | --- |
| `layout` | 155 generated families of three kinds - four generations of descendants, the same with in-laws' parents and siblings, and a tree built from one person up both sides of their family - plus own trees entered in shuffled order: every parent exactly one row above their child, every couple side by side, no two cards closer than a partner's width; plain descendant trees drawn with no crossing lines, and children on average within three quarters of a card of the middle of their parents; two small families that can be drawn without a crossing and must be (a father's second partner and their son; a couple with four generations of ancestors on both sides); a 500-person tree laid out in under five seconds (it takes about 0.1). Prints crossings per tree and how far off centre children sit for each kind |
| `messy` | what old saves and imports can hold: an empty tree, strangers, two people each the other's parent, a three-cycle, someone partnered with a grandparent or their own child, three parents, self links, links to nobody, a chain of four partners, five partners, duplicates, cousins who marry, someone whose two partners are a generation apart - everyone placed once, nobody overlapping, and the consistent part of the family still in clean generations |
| `links` | what the Link button refuses: linking someone to themselves, a link that exists, a third parent (asked either way round), a partner as the other's parent, a grandchild as a parent or a grandparent as a child, a partner who is already an ancestor; and what it allows |
| `rows` | the "Generations" figure: none for an empty tree, one for one person, the taller of two separate families, and partners' ancestries counted side by side rather than added |
| `dates` | dates as people type them, from `3/4/1950` in two countries to "about 1890"; what the page shows is read back as the same date; ages by the calendar, and slips such as a child older than a parent |
| `files` | trees saved since 2025 open, without doubles, links to nobody, or photos that are not pictures |
| `gedcom` | a file from another program, our own out and in again, old character sets |
| `page` | the page in Chromium: a birthday in New York, a day that does not exist, reload, undo, keys, two tabs, full storage, photos, every download, print, no request to another host |

Each check has been seen failing, against copies of the page with one thing broken: partners
not grouped, rows counted from the top only, the pull-down that keeps an in-law's parents above
them removed, no gap between groups, no final centring pass, no reordering, only one starting
order or no turning a group round (the half-brother family then crosses), the cycle or
two-parent refusal missing, and the generation count off by one. One refinement is measured but
not asserted, because it only moves an average: starting from a depth-first order, which takes
own trees from 0.5 crossings a tree to 0.4.

## Frame Extractor and Thumbnail Extractor

```sh
npm run test:frames                       # or: node test/frame_step.mjs
node test/frame_step.mjs step vfr         # one or more named suites
node test/frame_step.mjs --only=frame     # one page: frame or thumbnail
node test/frame_step.mjs --frame-page=old.html --thumbnail-page=old2.html
```

`tools/video_frame_extractor.html` and `tools/video_thumbnail_extractor.html` exist to get one
exact frame out of a video, and a step that lands on the wrong frame looks exactly like one that
lands on the right one. Both pages stepped by adding 1/30 s to `currentTime`: every video that is
not 30 fps stepped wrong, and in WebM, whose frame times are rounded to the millisecond, half of
those exact-boundary seeks landed just before the frame they meant. Both now read the start time
of each frame the video presents (`requestVideoFrameCallback`), learn the frame duration from
those when a video loads, and step to the middle of the neighbouring frame - or, where frames
are not on a regular grid, search seek times for where the picture changes, because a browser
seeking through a recording does not always show a frame from its own start time. Such a video
is labelled "variable frame rate", and its frames by their start times only: a number worked
out from the time would be a guess, and for the uneven recording below one counted 110 frames
in a file that holds 71.

The suite drives both real pages in headless Chromium. It needs Playwright's Chromium and an
ffmpeg that writes VP8 WebM (Playwright's own, installed beside its browsers, is found
automatically; `FFMPEG` names another), no server, and takes about nine minutes. Every clip is
made at run time and carries its own number, in blocks, on every frame, so the suite reads which
frame is on screen and which is in each grab from the pixels: eight clips from ffmpeg (24, 25,
29.97, 30, 50, 60 and 120 fps, and 30 fps starting at 0.5 s) and two recordings made with
MediaRecorder the way a screen recorder makes them, one with uneven gaps and held frames and one
steady, both with no duration in the file. What a recording holds is found by brute force on a
plain `<video>`, seeking every 2 ms.

| suite | what it checks |
| --- | --- |
| `step` | the frame count; 30 presses of next frame show frames 1 to 30 and 10 of previous walk back; six quick presses move six frames; previous on the first frame and next on the last stay put, and the last frame is called by the right number; the frame number shown is the frame on screen |
| `grab` | a grab holds the frame on screen, including the same frame twice and a grab clicked straight after next frame, and is labelled with its number and its start time to the millisecond |
| `slider` | the Frame Extractor's slider runs over the real frames, lands on the frame it names, and a fast drag ends on the frame it was let go at |
| `batch` | extracting every 0.5 s (Frame Extractor) or 1 s (Thumbnail Extractor) takes, for each of those times, the frame a plain `<video>` shows there, each frame once - on every clip and both recordings |
| `vfr` | on both recordings, next frame visits every frame once, in order, and stops at the last; previous walks back through every frame; grabs clicked straight after previous frame hold the frames it lands on, though a step here takes a search; any frame number a page shows is the frame's own |

Every judge has been seen failing. Against the pages this replaced, 30 presses of next frame
stayed put 7, 6, 2, 10, 0, 0, 0 and 10 times, and skipped a frame 0, 0, 1, 9, 19, 20, 30 and 9
times, on the 24, 25, 29.97, 30, 50, 60 and 120 fps clips and the one starting at 0.5 s -
the same on both pages - and next frame stepped over frames in both recordings. Their extraction
every N seconds was already right apart from taking one frame twice, and it still seeks by time.

Knowing which frame a seek showed is the hard part, and it went wrong twice, each time on only
the odd load - one or two in a full run. Taking the first frame presented after setting
`currentTime` let a seek finish during the next one (seen with the suite running beside another
run); waiting for both `seeked` and a presented frame still took the wrong one, because Chromium
can present the frame already on screen once more as a new seek begins (seen on a quiet run). The
pages now count a presented frame as the seek's own once the seek has ended, or before that if it
is a different frame, and accept a repeat of the frame already on screen only when nothing newer
follows. A grab waits behind any step still seeking - without that, a grab clicked straight
after a step through a recording took whatever frame the search was passing. The whole suite
passes idle and with three CPU-bound processes running beside it, and 160 loads of ten clips
measure right either way.

## Video Frame Extractor

```sh
npm run test:frameextractor                    # or: node test/video_frame_extractor.mjs
node test/video_frame_extractor.mjs where grid # one or more named suites
node test/video_frame_extractor.mjs --page=old.html
```

`tools/video_frame_extractor.html` keeps its arithmetic in a DOM-free `<script id="core">` block
(`FrameCore`): what a person types in the time box, the frame grid fitted from the start times a
browser reports, the plans for many frames, the scene-change detector, file names and the zip
writer. The suite runs that block in Node's vm (`clock`, `where`, `grid`, `batch`, `cuts`, `names`,
`zip`) and drives the real page in Chromium (`page`, `black`); stepping and grabbing on real clips
stay in `test/frame_step.mjs` above.

| suite | what it checks |
| --- | --- |
| `clock` | times as shown and in file names, rounded to the millisecond before they are split (59.9996 s is 01:00.000), hours, negative and non-finite values |
| `where` | the time box: seconds with either decimal separator and units, m:ss, h:mm:ss, 1h2m3s, frame numbers (f120, frame 120, #120, 120f), SMPTE timecode at 25, 30 and 29.97 fps with drop-frame against published frame counts (00:10:00;00 is frame 17982), full-width and Arabic-Indic digits; refusals for empty, junk, negative, frame 0, past the end, 1:75, and frame numbers on a video without a regular rate |
| `grid` | the grid fitted from millisecond-rounded start times at 12.5 to 120 fps and from a late first frame gives every frame's index, start and seek target; 29.97 snaps to exactly 1001/30000; uneven and jittery recordings are never called exact |
| `batch` | every N seconds (the end included, as the old page did), every N frames, N evenly spread, the 2,000-frame cap with a suggested gap, and the refusals |
| `cuts` | the scene-change detector on difference series, one measured on a slide-deck recording whose slide changes are small but stand clear of still slides; steady motion, a fade and compression flicker are not cuts |
| `names` | file names from awkward video names (paths, reserved characters, accents, 300 characters), padding by frame count, `.jpg` for JPEG |
| `zip` | CRC-32 against its published check values; a zip of several frames, one with a non-ASCII name and one of a megabyte, read back byte for byte by Python's `zipfile` (skipped without python3) |
| `page` | at phone size: the worked example opens on frame 37 and Save frame downloads `example_frame-0037_00m01.200s.png`, the picture on screen at full size; a bad time keeps what was typed and says why next to the box; settings survive a reload; four evenly spread frames land on frames 1, 41, 80 and 120 and the zip holds them intact; a PDF is refused in plain words; no console errors, no request leaves the page's origin |
| `black` | a phone that plays the video but hands every copy of its picture back black (drawImage of the video blanked, `VideoFrame(video)` and WebGL's copy refused): the frame is read from the MP4 itself with mp4box.js and WebCodecs and is still frame 37. Then Firefox on Android, where drawing the video throws and there is no `VideoDecoder`: with WebGL handing back flat #330033 in place of the video (as it did on a phone) the frame comes from ffmpeg.wasm, with WebGL taking it (Firefox 143+) nothing is fetched. Needs jsDelivr, the one host the page may fetch from and only for this; skipped when it cannot be reached. It runs on a `localhost` origin because WebCodecs exists only in a secure context |

The example clip under `tools/video_frame_extractor/` is four seconds in three shots, each frame
with its own number and time burned in, so a person can check a grab by eye; it was drawn with
Pillow and encoded once (H.264 MP4 and VP9 WebM), and is not rebuilt by a script.

## 2048

```sh
npm run test:2048                        # or: node test/2048.mjs
node test/2048.mjs rules plan            # one or more named suites
node test/2048.mjs bots --games=40       # more bot games (default 16)
```

`2048.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` block of
`games/2048.html` in Node. The page draws every move from the plan the core returns - which
cell each tile slid to, and which two met - so a plan that disagrees with the board draws tiles
that are not there, and a merge rule that is almost right looks right on most moves: the page
this replaced merged `2 2 4` into `8`, on about one move in seventy of ordinary play.

| suite | what it checks |
| --- | --- |
| `rules` | hand cases (`2 2 2 2`, `2 2 4`, `4 2 2`, gaps) and every row of 0 to 32 in all four directions against a plainly written reference; `canMove` against trying all four moves; a move that changes nothing is not a move; a 4 spawns one time in ten, evenly over the empty cells; winning happens once; game over is set exactly when nothing can move |
| `plan` | on 40,000 boards, replaying the plan on the old board gives the new one: every tile moves once, toward the edge, never past another, and a cell reached by two tiles is exactly a listed merge |
| `seed` | a seed and a list of moves always give the same game; a game saved to JSON halfway goes on identically; broken saves are refused |
| `bots` | a random player, a corner habit and a two-move look-ahead play whole games: random never reaches 512, the corner habit beats random, and the look-ahead makes 2048 in at least half its games |

The balance is the original's (a 4 one time in ten) and is not tuned here. The bots show that
the rules play like it. `bots` takes about 25 seconds, most of it the look-ahead.

## Monkeytype Clone

```sh
npm run test:monkeytype                  # or: node test/monkeytype.mjs
node test/monkeytype.mjs input bots      # one or more named suites
```

`monkeytype.mjs` runs the DOM-free `<script id="core">` block of `games/monkeytype.html` in Node.
A typing test makes one promise nobody can check from the page: that the number it shows is
true. The page this replaced counted Shift, Tab and Enter as letters, scored every space as a
word whether the word was right or not, and printed "Typed Characters: 104 (Correct: 120)".

The page feeds the core the whole value of a hidden text field after each edit, not keys - that
is what a phone keyboard sends - so the suites do the same.

| suite | what it checks |
| --- | --- |
| `words` | both word lists are clean and unique; a seed always gives the same words, also while typing; never one word twice in a row; punctuation makes sentences of sensible length that start with a capital; numbers are about one word in eight |
| `input` | the clock starts on the first key; space ends a word and does nothing on an empty one; backspace steps back only into a wrong word; extra letters stop at 20; autocorrect replacing a word, two words in one event, newlines, and composed letters; a timed test ends exactly on time and ignores what comes after |
| `scoring` | a steady 60 wpm typist scores 60 at 15, 30 and 60 seconds, with wpm equal to a hand count; a wrong word earns raw but no wpm; consistency orders even and ragged paces |
| `bots` | six players (beginner to fast, a sloppy one who never fixes a slip, a phone) type 18 tests each: the reported wpm, accuracy and keystrokes equal each bot's own tally, faster bots score higher, and leaving slips in costs wpm; mashing keys and walking away do not count |
| `store` | broken saves load clean; personal bests per test type; tests that do not count cannot set one; practice lists hold each missed word three times, never twice in a row |
| `page` | in Chromium: modifier keys do not start a test, typing a whole test shows the result, keys typed just after the end do not skip it, Tab and Escape restart, config and best are saved, the caret stays in the three visible lines for 80 words; on a phone, a tap focuses the field and whole-value edits, autocorrect and backspace on an empty field behave. Skipped without Playwright |

The bots print a table of pace against score. A typist at 90 wpm with 1.5% slips, all fixed,
scores about 87; one at 80 who leaves 5% of letters wrong scores about 62.

## Hands Up

```sh
npm run test:rps                                   # or: node test/rock_paper_scissors_mp.mjs
node test/rock_paper_scissors_mp.mjs protocol --runs=400
```

`rock_paper_scissors_mp.mjs` runs the DOM-free `<script id="core">` block of
`games/rock_paper_scissors_mp.html` in Node. Two phones write to one shared match and each derives
the score from it; nothing in the match is ever a verdict. The old page stored each choice in the
clear, so either player could read the other's throw before choosing, and it kept score by having
one phone add up rounds - which is how the two screens came to disagree.

Each throw is written as sha256(match/round/seat|throw|nonce), set only if the seat has none yet,
and opened after both are in. A player cannot read a throw early, copy the other seat's seal,
or re-seal after seeing the other hand; a phone that lost its secret forfeits the round.

| suite | what it checks |
| --- | --- |
| `core` | sha256 against `node:crypto` on 3009 strings (block edges, astral characters); the win table; a seal is bound to its seat and round |
| `protocol` | 150 sessions of three matches each between two phones behaving exactly as the page does, under a network that interleaves their writes, delivers snapshots late and loses in-flight writes on reload, with some phones losing their secrets: nothing but a seal is in a round until both are in, both phones agree with the server, and every round, match and head-to-head equals a reference computed from the throws made |
| `cheats` | no reveal while the other has not thrown; the document holds no throw or nonce until then; copying the other seal, re-sealing after the reveal, a reveal that does not match, a phone that throws twice, forfeits and double forfeits; matches end at the target; rematches need both; 3000 malformed documents derive without throwing |
| `page` | in Chromium, against an in-memory stand-in for Firebase: start, invite, join, a sealed throw that survives a reload, the result on both screens, a rematch, a third visitor turned away, an old `#id` link, the match listed on the start screen, and no console errors. Skipped without Playwright |

## Peel & Seek

```sh
npm run test:emoji                          # or: node test/emoji_puzzle_mania.mjs
node test/emoji_puzzle_mania.mjs boards     # one or more named suites
```

`emoji_puzzle_mania.mjs` runs the DOM-free `<script id="core">` block of
`games/emoji_puzzle_mania.html` (Peel & Seek) in Node. The game is a visual search - one emoji on
the stamp, its match somewhere on a sheet of lookalikes - and what can go wrong is invisible on
the page: a decoy that is the target, two copies where the stamp promised one, a turned moon that
now reads as another phase, a tape that grows past its end or runs while paused.

| suite | what it checks |
| --- | --- |
| `boards` | 3,000 boards across twenty rounds: exactly the stated number of targets and no stray one; moons and clocks never turned; no tilting or spinning before its round; a 3×3 shows nine different things; the lookalike share is about a third in round 1 and nearly all by round 11; sheets only grow, 3×3 to 6×6; a target never repeats straight away |
| `clock` | the starter sheet costs nothing and does not run the clock; the flip after a find is not taken from the tape and no tap counts during it; a miss tears off exactly its cost; the tape never passes its maximum; a minute paused changes neither tape nor score; the run ends exactly when the tape is empty |
| `score` | a quick find pays more, at most double; the multiplier rises every third find in a row, to ×6; the score is the sum of the finds; five finds make a round; round 4 is a collector sheet whose copies leave empty spots, and its last copy starts round 5 |
| `seed` | the same seed and taps give the same run; today's sheet differs from tomorrow's |
| `runs` | three bots with a person's search speed (slower per sticker, and slower still on lookalikes and turned stickers, sometimes tapping a lookalike first) play 30 runs each: score and round follow skill, a slow player always reaches the collector sheet, runs last a minute or two, and tapping at random scores far less than looking |

`runs` prints each bot's average round, run length and score, which is the place to look after
changing a number in `SHEETS` or the clock.

## Under the Lamp

```sh
npm run test:mystery                  # or: node test/mystery_ai.mjs
node test/mystery_ai.mjs fair play    # one or more named suites
node test/mystery_ai.mjs --cases=5000 # more cases (default 1500)
```

`mystery_ai.mjs` runs the DOM-free `<script id="core">` block of `games/mystery_ai.html` (Under
the Lamp) in Node. Every case is a truth sheet built from a seed - who was where at the stopped
clock, who lies about it and why, what lies in which room - and a language model only voices it.
The one promise the page cannot show is that each of the 9,000 cases is fair, and a change to one
room, role or line can break that for a handful of seeds without anything looking wrong.

| suite | what it checks |
| --- | --- |
| `build` | a seed always builds the same case; four people with distinct first names, motives, hair colours, coats and opening lines; six distinct rooms; the clock stops between 9:20 and 10:55; every object lies in exactly one room; daily case numbers never repeat within a year |
| `fair` | the trait left at the scene belongs to the two liars and nobody else; the honest two share a true alibi; only the murderer was at the scene; exactly one weapon fits the coroner; every card shown to every person breaks a lie only if it contradicts it, and a broken lie does not break twice |
| `play` | a player who asks everything, searches everything and presents everything breaks both lies, finds every card and is left with exactly one suspect; the accusation offers every weapon and motive once found, and exactly one of the 48 combinations is right; the murderer never volunteers a motive; the rank falls with wrong accusations |
| `text` | no broken or unfilled text in any line, card, room or reconstruction; claim marks come in pairs; typed questions find their topic without the model; what the model is told never names the hidden room, places the murderer at the scene, or gives away the motive before the player has uncovered it |

## Vigil (Breakout)

```sh
npm run test:breakout                    # or: node test/breakout.mjs
node test/breakout.mjs windows physics   # one or more named suites
```

`breakout.mjs` runs the DOM-free `<script id="core">` block of `games/breakout.html` (Vigil) in
Node. The page is Breakout in the window of a ruined abbey: twelve windows of stained glass, a
spark, a gilded bar, candles for lives. What can go wrong does not show on a first look: a pane
tucked behind lead that no spark can reach, a spark that slips into a pane at a seam or out
through the arch, a rally that rattles for minutes without touching glass, a save that comes back
with the wrong panes.

| suite | what it checks |
| --- | --- |
| `windows` | twelve named windows; every pane inside the pointed arch and well above the bar; every breakable pane reachable from open air without crossing lead; no pane lidded with lead above and below; every lantern holding a jewel |
| `physics` | 1,500 seeded sparks in every window with a third of the glass knocked out: never inside a standing pane, never through the arch or a jamb, always at the speed the rules give, never flatter than the least climb |
| `rules` | blows per kind of pane; the aim sways to both sides and no further; the bar sends the spark by where it lands; each pane in a rally counts once more, up to twenty; the bar ends a rally; lead never breaks; a lantern drops the jewel it shows and each jewel does what it says, then wears off; nine sparks at most; candles, the bonus and the extra candle for a window; the second night is faster |
| `save` | a snapshot mid-window comes back pane for pane; missing, broken and empty saves give a whole window |
| `bots` | bots that always reach the spark, reach it quickly, or reach it at a stroll play the whole night: every window cleared, no window over ten minutes, no rally over two and a half minutes without glass, and the steady bot never loses a candle |

`bots` prints each bot's night - windows, minutes, candles lost, longest window, longest dry
rally - which is the place to look after changing a window, a speed or the stall assist.

## Peg Fever (Peggle)

```sh
npm run test:peggle                      # or: node test/peggle.mjs
node test/peggle.mjs boards flight       # one or more named suites
```

`peggle.mjs` runs the DOM-free `<script id="core">` block of `games/peggle.html` (Peg Fever) in Node.
The page is a peg shooter on a wall of tile panels: twenty drawn boards, numbered patterns, six powers.
A peg moved by thirty units can close a pocket no ball leaves, a changed bounce makes the aiming dots
lie, a new point value floods the free balls, and none of it shows on a first look.

| suite | what it checks |
| --- | --- |
| `boards` | twenty panels in four rooms and hundreds of patterns: 25 orange pegs, two green, one purple, nothing in the walls or under the launcher (the page writes its words there), no two pegs in each other, moving ones included; a number always gives the same pattern |
| `flight` | 240 shots: never out of the frame, not into a peg, every one ends, the same shot flies the same way, the aiming dots name the first peg that is hit |
| `rules` | points and the steps to x10, sum times pegs, free balls, bowl, trick shots, a shot that hits nothing, the last orange peg, the jars, spare balls |
| `powers` | each of the six does what its line says, and wears off |
| `save` | a round comes back peg for peg and plays on the same; broken saves are refused |
| `bots` | a careful player can win every panel and wins most rounds, a random one loses but comes close, the gold frame at 300,000 takes a good round |

`bots` prints the wins per panel: the place to look after moving a peg or changing a bounce.

## Asteroids: Afterglow

```sh
npm run test:asteroids                   # or: node test/asteroids.mjs
node test/asteroids.mjs rules bosses     # one or more named suites
```

`asteroids.mjs` runs the DOM-free `<script id="core">` block of `games/asteroids.html` in Node. The
page is an Asteroids roguelite: waves of rocks, a draft of upgrades after each, a boss every fifth
wave, three hulls. Its failures are quiet ones, and several happened while it was being built: a
Dreadnought whose open core sat behind a hull that swallowed every shot, a draft with nothing left
to offer that froze the run at wave 28, an enemy-shot loop that crashed when a blast emptied it.

| suite | what it checks |
| --- | --- |
| `rules` | rocks break into two (three with Fragmenter or as crystal) and fly apart; small rocks leave nothing; the combo steps up every few quick kills, caps, runs out; Salvage Rig scales score; armoured rocks take a hit per layer and only appear in deep sectors; shields go before ships; the last ship ends the run; a lost ship comes back protected; extra ships start at 10 000 and each costs more |
| `extras` | gold rocks drop crystals the hull collects; power cells refill a shield or pay 150; Tractor Field reaches further; iron takes a shot per size and Big Bore hits for two; iron, volatile and gold rocks turn up by wave 4 and none of the first two in wave 1; drones arrive from wave 3 and close in; a mine wakes, counts down and goes off; minefields are laid away from the ship; Orbital Blade, Afterburn, Arc Ricochet and Graze Coils each do what their card says |
| `draft` | forty drafts: three distinct offers under their caps, choosing starts the next wave; a boss wave always offers a rare upgrade; a run that has taken everything is offered Bounty; capped and unknown ids are refused |
| `bosses` | a perfect-aim bot kills the Dreadnought (spiral volleys, turrets, then the open core) and the Void Serpent (segments split the chain) in sectors I to V within 150 s |
| `hyper` | a jump lands clear of every rock; a second jump waits for the recharge; Phase Drive shortens it |
| `meta` | the old page's `nd_meta` save is read as it is; reaching wave 5 unlocks Wasp, a boss kill unlocks Bastion; bests only go up |
| `bots` | a seed replays exactly; the bot plays every hull for 400 s without a phase stalling or a position going NaN, clearing six waves or more with a draft after each; idling through the start of wave 1 is usually safe |

## Last Words (Hangman)

```sh
npm run test:hangman                     # or: node test/hangman.mjs
node test/hangman.mjs words fair         # one or more named suites
```

`hangman.mjs` runs the DOM-free `<script id="core">` block of `games/hangman.html` (Last Words) in
Node. The page is Hangman on an execution broadside: a woodcut, a word, a type case. The rules are
small; what can go wrong quietly is in the 800 words and the order they come in: a word nobody can
reach from its clue, a daily sheet that repeats or puts the same clue on two days running, a share
line that gives the word away, a streak that miscounts.

| suite | what it checks |
| --- | --- |
| `words` | every clue has thirty words or more and reads after "His last word -"; every word is 4-11 plain letters and belongs to one clue only |
| `rules` | a hit names every slot it fills; a letter tried twice costs nothing; anything but one letter is refused; five marks stand, the sixth hangs; the last letter pardons even at five marks; nothing is taken after the end; the share line gives nothing of the word away |
| `daily` | sheet numbers follow the local calendar day, through clock changes; a sheet is the same for everyone; every fair word comes round once before any repeats; no clue two days running; every sheet 5-10 letters and neither giveaway nor lottery |
| `fair` | no word can be lost by a player who knows every word in its clue; players who know 80%, 50% and 20% of each clue win what they did when the list was made |
| `docket` | the endless docket never gets easier, never repeats a word in forty cases, lets a player in and wears them down |
| `saves` | a half-played sheet comes back exactly; damaged saves are dropped; the old page's games played and won carry over; streaks count consecutive sheets and each sheet once |

`fair` and `docket` print what the simulated players won, which is the place to look after
changing a list.

## Highlight (Word Search)

```sh
npm run test:wordsearch                  # or: node test/word_search.mjs
node test/word_search.mjs puzzles input  # one or more named suites
```

`word_search.mjs` runs the DOM-free `<script id="core">` block of `games/word_search.html`
(Highlight) in Node. Every puzzle there is built from a seed - a numbered book that grows from
8×8 across-and-down to 10×10 in every direction, and one daily grid that is the same for everyone -
and each makes a promise nobody can check by looking: every listed word is in the grid exactly
once and nowhere by accident, and the cells no word uses spell the theme's hidden message in
reading order. A word list that gains a word hidden inside another, a message that happens to
contain a listed word, or a change to the generator can break that for one seed in a thousand.

| suite | what it checks |
| --- | --- |
| `themes` | every word list and message is plain capitals; no word sits inside another, forwards or backwards; no message holds a listed word; every theme fits some grid size |
| `puzzles` | the first 300 book puzzles, a year of dailies and 25 seeds of every theme at every size it fits: each word straight, in an allowed direction, reading exactly once; the leftover cells are exactly the message; the message takes a fair share of the grid; no grid is mostly one direction; the same seed gives the same grid |
| `book` | grids grow and directions arrive in order, backwards last; no theme returns within twelve puzzles and the book uses them all; neighbouring days never share a theme |
| `input` | drags snap to the eight directions, clip at the edge and hold a direction through a wobble; every angle gives a straight run; tap-tap joins two cells; a word reads from either end, part of a word does not |
| `play` | bots find every word through the calls the page makes: the message is dealt in order, never back, whole at the end; touching strokes never share a pen; a guess at the message reads only when it is exactly the part not yet dealt |
| `save` | junk and old saves come back usable; the book never sits behind a solved puzzle; streaks count consecutive days, across the clock change |
## Tells (Rock Paper Scissors)

```sh
npm run test:tells                            # or: node test/rock_paper_scissors.mjs
node test/rock_paper_scissors.mjs fair tells  # one or more named suites
node test/rock_paper_scissors.mjs --matches=1000
```

`rock_paper_scissors.mjs` runs the DOM-free `<script id="core">` block of
`games/rock_paper_scissors.html` (Tells) in Node. The page is rock paper scissors against six
machines, each with one habit to find, and the last, the Oracle, reads the player. The promises a
player cannot check from the table: the machine never sees the throw it is playing against, the
tell card names the habit the machine really has, and what the Oracle says about you is true.
Players here see only what a person at the table sees - the tape, the score and, against Bluff,
the call.

| suite | what it checks |
| --- | --- |
| `rules` | every pairing of throws; forty matches per machine end at exactly five and keep their books; nothing plays after the end; a throw that is not rock, paper or scissors is refused |
| `fair` | three copies of a match that differ only in the player's throw this round get the same machine hand and the same call - the machine commits before it can see yours |
| `tells` | knowing a machine's tell wins 88%+ of matches and shortens them; throwing at random wins 40-60%; each machine keeps its habit well above chance; the count on the tell card equals the count from the tape |
| `ladder` | a player who reads the tape beats the first three machines easily, Bluff and Grudge less often, and loses to the Oracle more often than not |
| `oracle` | a truly random player gets a fair coin; cycling, sticky, rock-heavy and human-like players are read; with saved memory it wins the opening rounds of a new match more often |
| `lines` | every sentence the Oracle says ("After rock, you went paper 3 of 4.") is recounted from the tape and true, and only said on a round its read won; Echo, Spin and Grudge play back exactly the throw they acted on |
| `memory` | junk in the saved Oracle memory is replaced, never trusted; the memory survives JSON; the same memory and seed play the same match |

`ladder` prints how often a tape-reading bot beats each machine, which is the number to watch after
changing how often a machine keeps its habit.

## Squiggle (Doodling)

```sh
npm run test:doodling                    # or: node test/doodling.mjs
node test/doodling.mjs squiggle dots     # one or more named suites
```

`doodling.mjs` runs the DOM-free `<script id="core">` block of `games/doodling.html` (Squiggle) in
Node. The page is a tear-off sketch pad: every day the same squiggle is printed on everyone's sheet
as a dotted line, pens take in the dots they pass over, and torn-off sheets keep every stroke so
they can draw themselves again. What can go wrong quietly is the promise behind all of that - two
phones that print different squiggles on the same day, dots that come back after a reload, a
drawing that does not survive storage, a link that opens someone else's squiggle, yesterday's sheet
thrown away instead of filed.

| suite | what it checks |
| --- | --- |
| `squiggle` | a seed is the same squiggle everywhere; 3000 squiggles stay inside their box on tall and wide sheets, cross themselves at most twice, turn enough, are big enough and evenly sampled; share codes come back as the same seed and malformed ones are refused |
| `days` | day numbers follow the local calendar for two years, through clock changes, and agree with their dates; ten years of days never repeat a seed |
| `dots` | dots are evenly spaced and never pile up where the line crosses itself; printing dot by dot ends on the dots shown afterwards; a traced squiggle is taken in, a far stroke takes nothing, the eraser rubs dots out; dots taken while drawing equal the dots taken after a reload |
| `pen` | the brush pen thins with speed and widens with stylus pressure; every pen keeps a sensible width; the same hand gives the same stroke; a tap leaves a dot |
| `codec` | 200 random sheets, off-sheet points included, come back from storage exactly at a few bytes a point; damaged data is refused |
| `sheets` | the first visit, the same day, a new day with and without ink, tearing, extra sheets, undo and redo, taking a sheet back out of the sketchbook, removing and restoring, and links to a squiggle |
| `saves` | a packed sheet unpacks to the same sheet without what undo kept |

## Prickle Patch (Whac-a-Hedgehog)

```sh
npm run test:whac                  # or: node test/whac.mjs
node test/whac.mjs rules bots      # one or more named suites
```

`whac.mjs` runs the DOM-free `<script id="core">` block of `games/whac.html` (Prickle Patch) in
Node. Hedgehogs come up out of nine burrows over one sunset; a boop on the nose scores, a wasp
touched burns four seconds of sun, an apple buys two back. What goes wrong here does not show on a
first look: a burrow holding two things at once, a wasp that is safe to tap, a miss that leaves the
streak counting, an evening tuned so that drumming every burrow beats playing.

| suite | what it checks |
| --- | --- |
| `rules` | duds, boops (quick and slow), five pips to a step of multiplier and its cap, a miss and the grace at the end of a tuck, a sting's cost and its floor at zero, a wasp left alone costing nothing, an apple's gift and its ceiling, nothing tappable after nightfall, the ranks |
| `evening` | 200 seeded rounds: one thing per burrow, every arrival warned, wasps one at a time before dusk, never more burrows busy than the cap, the garden never empty for long, every round exactly as long as the sun; the tempo quickening but never past what a person can see; the first round's three hedgehogs and lone wasp; a wasp within 8 s of every later round; a seed always the same evening |
| `bots` | quick, average and slow bots with one finger and a person's reaction time: the quicker scores clearly more and misses less, the slow still boops a dozen, the ranks fall between them; a spammer drumming all nine burrows scores less than half an average player and is stung out of his evening |

`bots` prints each bot's average round - score, boops, misses, stings, rank - which is the place to
look after changing a number in `tempo`, a price or the ranks.

## Blackjack

```sh
npm run test:blackjack                   # or: node test/blackjack.mjs
node test/blackjack.mjs rules money      # one or more named suites
node test/blackjack.mjs bots --rounds=4e6
```

`blackjack.mjs` runs the DOM-free `<script id="core">` block of `games/blackjack.html` in Node:
the shoe, hand values, the round as a state machine that answers every move with events for the
page to animate, settlement, and the book (basic strategy). A table that pays 3:2 on split aces,
lets the dealer hit a soft 17, never peeks under an ace, or loses fifty cents on an insured
natural looks exactly like a correct one on the page.

| suite | what it checks |
| --- | --- |
| `values` | hard and soft totals, several aces, naturals; every two-card total against a count written out by hand |
| `shoe` | six full decks, the cut card between 72% and 80%, a seed always making the same shoe, and a new shoe only ever at the deal after the cut card came out |
| `rules` | stacked shoes, hand by hand: a natural paid 3:2 at once; the dealer peeks under an ace or a ten and takes only the first bet; insurance pays 2:1 and even money pays one bet whatever the hole card; the dealer stands on soft 17 and draws on soft 16; no dealer draw when every hand is bust; double, surrender and their limits; split and resplit to four hands, double after split, split aces with one card each and 21 paid 1:1; nothing offered that the bank cannot pay for; illegal moves and bets refused |
| `money` | 200,000 rounds of random legal moves and bets: every dollar staked is paid back or kept, every payout matches a settlement worked out separately from the final cards, the bank never goes negative, the dealer always stops at 17 and never before |
| `book` | the strategy chart, every cell of hard, soft and pair hands against every upcard, compared with the published chart for these rules, and the fallbacks when a double or surrender is not allowed |
| `bots` | the book plays 800,000 hands and must lose what these rules put the house edge at (about 0.36%); mimicking the dealer loses about 5.5%; standing on every 12 does clearly worse than the book |

The `bots` suite prints each bot's edge with its standard error; it is the place to look after
changing a rule. It takes about half a minute.

## Boogie Woogie (Blockdrop)

```sh
npm run test:blockdrop                   # or: node test/blockdrop.mjs
node test/blockdrop.mjs srs spin         # one or more named suites
node test/blockdrop.mjs bots --games=8   # more Marathon games for the bot (default 4)
```

`blockdrop.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/blockdrop.html` in Node's `vm`: the rules of a modern falling-block game, around which the
page only draws and plays music. Almost everything that can go wrong there still looks right on the
screen - a kick with one sign flipped turns pieces correctly nearly everywhere, a T-spin that counts
as a mini, a back-to-back that never ends - so each rule is checked against something written here
rather than read from the page.

| suite | what it checks |
| --- | --- |
| `srs` | spawn columns, and every turn on 6,000 random boards against a reference that rotates about a true centre and nudges by the guideline's offset tables (not the kick tables the page uses), kick for kick |
| `spin` | the T-spin double and the mini every player learns, a slid-in T scoring as a plain double, and every T locked in random play judged by a plain three-corner rule |
| `score` | every point of hundreds of random and bot games against a scorer written from the guideline table: lines, spins, back-to-back, combos, all clears, soft and hard drops |
| `bag` | each bag of seven holds each piece once, seeds deal the same pieces, the daily seed is fixed by the date, shuffles are fair |
| `timing` | gravity per level, the lock delay and its fifteen resets, a new lowest row restoring them, the clear delay and a turn buffered during it, the daily's two minutes, a block-out |
| `bots` | a bot plays Marathon: every lock adds four cells and every cleared row takes ten, a save made at any moment plays on identically, and it reaches level 15 |
| `auto` | `sink` and `clone`, and the band's own player from Watch (`<script id="auto">`): every key it plans is legal, each plan ends in its one drop and fits in a bar and a half, three 500-piece games never top out, and at least 35% of rows go four at a time (`--pieces=N` for longer games) |

## Last Smile

```sh
npm run test:lastsmile                   # or: node test/last_smile.mjs
node test/last_smile.mjs offers night    # the fast suites (about 15 s)
```

`last_smile.mjs` runs the DOM-free `<script id="core">` block of `games/emoji_horde_survival.html`
in Node, with no browser or server. The page only draws what that block decides, so everything a
player could lose without seeing why lives there.

| suite | what it checks |
| --- | --- |
| `offers` | 18,000 level-ups chosen at random: no duplicate card, no gift past level 5, no fifth gift or charm, no evolved gift offered again; an evolution offered exactly when its gift is at 5 and its partner charm is owned; a finished build gets a cookie; two levels at once give two offers |
| `night` | the same seed and inputs give the same night; every ring, stream and storm arrives when the schedule says, bosses carry names, the horde stays near its cap; lightning warns, then hurts inside its ring and not outside; nothing moves while a card is up; sunrise cheers every face left, nearest first |
| `bots` | whole nights at 60 steps a second (about 90 s): standing still loses, though never inside 15 s, a careful kiter sees the sunrise and evolves a gift, reaches level 10 inside three minutes and its first level inside 20 s; a kiter who picks cards at random still lasts past the first storm |

## Tumbler (Guess the Number)

```sh
npm run test:tumbler                     # or: node test/number_guess.mjs
node test/number_guess.mjs rules bots    # one or more named suites
```

`number_guess.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/number_guess.html` in Node's `vm`. Tumbler is guess-the-number as a heist: each safe hides a
number, every guess spends a lockpick, the safe answers higher or lower, and picks left over carry into
the next, bigger safe. Nothing on the page can show that a safe told the truth, that a pick went missing
between safes, or that the daily is the same on every phone, so those are checked here.

| suite | what it checks |
| --- | --- |
| `rules` | 300 heists of random guesses: every answer against the combination, the window never losing it, one pick per wrong guess, the next safe's picks paid exactly, an empty roll ending the heist with the secret; guesses already ruled out refused for free; saves taken at any moment playing on identically; the share line holding a square per safe and no combination |
| `safes` | every combination inside its safe, fixed by the seed, spread evenly; the first four safes always open for a player who halves, and later ones do not without a spare pick or luck; `certain()` true exactly when halving cannot fail |
| `bots` | 3,000 heists each by a careful player who halves, a sloppy one and a novice: every heist ends, a careful one opens ten to sixteen safes at the median and always gets past the fourth, and better play goes further |

The `bots` suite prints how many safes each player opened; it is the place to look after changing a
safe's size or the picks it brings.

## Six Digits (Color Guessing Game)

```sh
npm run test:sixdigits                   # or: node test/color_guessing_game.mjs
node test/color_guessing_game.mjs colour notes   # one or more named suites
```

`color_guessing_game.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/color_guessing_game.html` in Node's `vm`. Six Digits gives five hex codes a day; the player mixes
each one by eye on three bars (hue, vividness, lightness) and stamps it, and the page says how close
they came and which way each bar was off. Nothing on the page can show that the colour difference is
the real CIEDE2000, that a tick sits where the target is, or that "too dark" was said of a mix that
really was too dark, so those are checked here.

| suite | what it checks |
| --- | --- |
| `colour` | CIEDE2000 against 33 of Sharma, Wu & Dalal's published pairs and both ways round; Lab of white, black and sRGB red; 40,000 colours surviving hex -> HSL -> hex, so the bars can reach every target |
| `score` | ten for an invisible difference, five at dE 10, never rising as the difference grows, one decimal place |
| `sheet` | 1,500 days: the same sheet twice, five distinct hex targets at least 25 degrees of hue apart, a dark-to-light spread, starting mixes 90 degrees or more from their targets, near-greys now and then; day numbers and leap years |
| `notes` | 50,000 mixes: every word under every bar matches the mix's real offset; knobs set on the ticks score 10; a violet mix for a blue target is "too violet" |
| `record` | stamps only in order and only once, five to a day; streaks across days, half-played days and gaps; damaged saves; the habit named on the sheet is what the bars said; the share line gives away no colour |
| `bots` | 600 days each by a perfect, careful, sloppy and random player: 50, about 43, about 25, about 5, in that order |

The `bots` suite prints the median sheet for each player; it is the place to look after changing the
score curve.

## point & line (Dodge the Obstacles)

```sh
npm run test:pointline                   # or: node test/obstacle_dodge.mjs
node test/obstacle_dodge.mjs geometry fair   # one or more named suites
SEEDS=8 node test/obstacle_dodge.mjs bots    # more runs per sheet (default 3)
```

`obstacle_dodge.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/obstacle_dodge.html` in Node's `vm`. point & line is a dodge game on a printed sheet: shapes wait
in the bleed outside the trim as a halftone, then cross it, and the player's pink mark must not touch
them. The page draws exactly the geometry the core judges, so a shape that kills before it was shown,
or a line whose gap the point cannot fit, would look like the player's fault - those are checked here.

| suite | what it checks |
| --- | --- |
| `geometry` | 4,480 distances to rotated squares, triangles and circles against brute force on a half-unit grid; lines are two bars and a clear gap, upright or flat; a triangle's first corner is its tip |
| `fair` | 48 seeded runs on a portrait and a landscape sheet, played through every hit: no waiting shape reaches into the trim, every one waits its full warning, nothing hits before that, every line's gap fits the point with room to spare, every triangle darts along the angle it locked on, circles bounce exactly as often as they were given and then leave, every stage starts on its second |
| `rules` | the shapes that come, and when, are the seed's alone whatever the player does; a run replays exactly; a point flung across a square as fast as it moves is caught; passing close grazes a shape once and touching it ends the run, naming what did it |
| `bots` | per sheet, runs by a player who stands still, one who moves without looking, and planners with a person's reaction time: the first two lose within two stages, both planners outlast them by far and reach the black lines |

The `bots` suite prints the median seconds for each player; it is the place to look after changing a
spawn rate, a speed or a warning.

## Crazy Eights

```sh
npm run test:crazyeights                 # or: node test/crazy_eights.mjs
node test/crazy_eights.mjs rules voids   # one or more named suites
node test/crazy_eights.mjs --matches=4000   # more simulated matches (default 1500)
```

`crazy_eights.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/crazy_eights.html` in Node's `vm`. The page lifts only the cards the rules allow, and marks an opponent
"out of" a suit once they draw instead of following it; a rule that is slightly off, or a mark that outlives the card
that broke it, would look exactly like a right one on the page.

| suite | what it checks |
| --- | --- |
| `deal` | 400 deals: five each from the dealer's left, 52 cards, an eight never the starter, the same seed dealing the same hands, the deal moving round |
| `rules` | stacked hands: suit, rank and eights; an eight's named suit counts, not its own; no drawing while a card fits; a drawn card that fits must be played; the pile reshuffled under its top card; passing when nothing is left |
| `score` | card values, the hand that went out paying nothing, the match ending at 100 with the lowest total winning, ties shared |
| `play` | whole matches by the computer players (and a random player in seat 0): every move legal, all 52 cards somewhere after every move, every match ending, blocked hands rare |
| `voids` | every crossed-out suit on every seat at every moment is true of that seat's hand; the next card drawn clears it |
| `save` | a match saved and loaded at any moment carries on move for move |
| `skill` | the computer players pay less per hand than a random player and beat it at matches |

## Departures (Time Travel Agency)

```sh
npm run test:departures                    # or: node test/time_travel_agency.mjs
node test/time_travel_agency.mjs price away  # one or more named suites
node test/time_travel_agency.mjs pace --report   # each bot's game, five minutes at a time
```

`time_travel_agency.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/time_travel_agency.html` in Node's `vm`. The board only draws what the core says - a coupon's price, a fare,
the "a second" figure, what the away stub pays - so a core that is slightly wrong looks exactly like a right one.

| suite | what it checks |
| --- | --- |
| `price` | a bulk buy costs the sum of the single cars it replaces; MAX buys the most that is affordable and not one more, even with exactly the price in the till |
| `rules` | lines open in order, nothing on credit, guides only on open lines, a busy train cannot be sent twice, the three classes need a guide and each triples the fares, the Big Bang is sold once and arrives on time |
| `tick` | one long frame pays what 60fps frames pay, a manual train pays once, every milestone halves the trip, a guided line earns its "a second" figure |
| `away` | time away pays what the same time on the board pays, capped at a day; nothing is earned without a guide |
| `save` | a game saved at any moment carries on exactly; broken and hostile saves are refused or cleaned |
| `migrate` | the old page's `timeTravelAgency` save opens the lines its player had reached, never the Big Bang |
| `pace` | attentive, steady and casual bots reach the Big Bang inside their windows, each line after the last, the first guide within minutes |
| `fmt` | numbers read the way the flaps print them |

## Moodswing

```sh
npm run test:moodswing                       # or: node test/emoji_match_three.mjs
node test/emoji_match_three.mjs rules events # one or more named suites
node test/emoji_match_three.mjs levels --full   # every level, 24 attempts each (slow)
```

`emoji_match_three.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/emoji_match_three.html` in Node's `vm`. The page draws nothing it decides itself: it plays back the swap,
clear, fall, shuffle and payout events the core returns. A rule that is slightly off, or an event that moves a piece
the core did not, would show as a glitch nobody can reproduce.

| suite | what it checks |
| --- | --- |
| `deal` | every level's opening board for three attempts: no line already made, at least three moves open, holes empty, each cloud where a line can cross it both ways, the cloud goal counting every layer, star marks rising |
| `rules` | stacked boards: three, four across and down, five, L and T and where each special is born; what a striped piece, a burst and a ring clear; every pairing of specials; refused swaps change nothing; goals count specials too |
| `clouds` | one layer off per clear, a storm turning into a white cloud, the goal counting layers |
| `events` | random games replayed from their events alone end on exactly the core's board, after every move and after the payout |
| `play` | thousands of random moves: one move spent each, the board full, no piece in two places, no line left standing, a move always open, the score and goals only moving one way |
| `save` | a game saved as JSON mid-level carries on move for move |
| `finale` | every move left is paid out, and the board is left with no special and no line |
| `levels` | a bot that plays the best move it sees 85% of the time wins each level about as often as the `TABLE` was measured for, and level 1 is won even by mostly random play |

The `TABLE` in the core holds, per level, a variant, the moves and the bot's median score at the win; the star marks
come from that score. After changing a rule or a price, re-measure it before trusting the levels.

## Bedtime (Lights Out)

```sh
npm run test:bedtime                 # or: node test/lights_out.mjs
node test/lights_out.mjs solver      # one or more named suites
```

`lights_out.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` of
`games/lights_out.html` in Node's `vm`. The page's one promise is the par beside each block: a solver that is
almost right gives a par one too high on a few boards, and nobody playing could tell.

| suite | what it checks |
| --- | --- |
| `solver` | the GF(2) solver against brute force over every press subset, on every outline (rect, door, gable, tower, wings, stepped): fewest presses on every reachable board, `null` on every unreachable one; 5x5 solutions always clear the board |
| `levels` | 120 levels: the same twice, clearable, par as designed and equal to the true minimum, no light in a wall, blocks never shrinking; level 1 is one press in the middle |
| `tonight` | 400 nights: the same everywhere, clearable at par, at least four outlines; the next day across clock changes and leap days |
| `record` | three moons at par, two within two, one beyond, a hint capping at two; a streak grows by one a night, counts a night once and restarts after a gap |
## Reversi

```sh
npm run test:reversi                 # or: node test/reversi.mjs
node test/reversi.mjs rules search   # named suites only
node test/reversi.mjs --games=60     # more simulated games
```

`reversi.mjs` runs the DOM-free `<script id="core">` block of `games/reversi.html` in Node: the rules, the record of a game
and the three computer opponents. The page only animates what the core returns, so a flip rule that is slightly off looks
right on screen and plays wrong. The `skill` suite plays whole games and takes about a minute; the others take a second.

| suite | what it checks |
|---|---|
| `rules` | perft 1 to 7 against the published Othello counts (4, 12, 56, 244, 1396, 8200, 55092); 300 random games in which every legal move and every flipped cell matches a finder written the other way round, each animation line runs outward from the stone, a pass keeps the turn with the side that can move, a game ends only when neither can |
| `record` | a game is its list of moves: replaying it, or any prefix of it, gives the board seen at that moment; an illegal move changes nothing |
| `search` | alpha-beta returns exactly what plain minimax does on 40 positions; the endgame solver returns the true final margin (empty squares to the winner) |
| `skill` | no opponent ever plays an illegal move; each beats a random mover; Regular beats Apprentice and Waterman beats Regular |

## Ludo

```sh
npm run test:ludo                 # or: node test/ludo.mjs
node test/ludo.mjs rules play     # named suites only
node test/ludo.mjs --games=3000   # more simulated games
```

`ludo.mjs` runs the DOM-free `<script id="core">` block of `games/ludo.html` in Node. The page only animates the
moves the core returns, so a wrong rule looks exactly like a right one on screen.

| suite | what it checks |
|---|---|
| `board` | 52 distinct track squares a step apart, each lane off the track and entered from the square beside it, the same board seen from every seat |
| `rules` | stacked positions: a six to leave, the exact roll home, captures (two at once too), none on starts or stars, bonus rolls, three sixes, empty seats skipped |
| `play` | whole games with two, three and four seats: legal moves only, every pawn always somewhere, two colours only on safe squares, every game ends |
| `save` | a game copied through JSON at any moment carries on identically |
| `skill` | the computer player beats a player who moves any legal pawn at random |

## Patience (Solitaire)

```sh
npm run test:patience                 # or: node test/solitaire.mjs
node test/solitaire.mjs rules seeds   # named suites only
node test/solitaire.mjs --seeds=all   # re-solve every listed deal, not a sample (slow)
node test/solitaire.mjs --relist=3000 # make the page's lists of winnable deals again
```

`solitaire.mjs` runs the DOM-free `<script id="core">` block of `games/solitaire.html` in Node. The page deals only
seeds its own solver has cleared, stored as one bit mask per draw size; deal number n is the n-th set bit. A change to
the deal or the solver silently breaks that promise, so re-list with `--relist` and paste the two lines into the page.

| suite | what it checks |
|---|---|
| `deal` | columns of one to seven with only the last card up, 24 in the stock, 52 distinct cards, same seed same deal |
| `rules` | stacked positions: alternate colours, kings to empty columns, suits home from the ace, nothing from under a face-down card, draw one and three, recycling |
| `play` | thousands of random games: every offered move legal, apply never touches its input, every card always somewhere |
| `tap` | a tapped card goes home first, else somewhere legal, and is refused only when there is nowhere at all |
| `seeds` | the masks decode in order, and a sample of listed deals is solved and replayed move by move to a win |
| `hint` | every hint legal; a hint marked sure leads on to a win |
| `finish` | a table with nothing hidden always finishes by sending the lowest card home |

## Yacht (Yahtzee)

```sh
npm run test:yahtzee                  # or: node test/yahtzee.mjs
node test/yahtzee.mjs scoring joker   # named suites only
node test/yahtzee.mjs skipper --games=30
```

`yahtzee.mjs` runs the DOM-free `<script id="core">` block of `games/yahtzee.html` in Node. The card is the game:
a box that pays wrong on one roll in a thousand, or an extra Yacht let into the wrong box, looks right on screen.

| suite | what it checks |
|---|---|
| `scoring` | all 13 boxes on all 7776 rolls against rules written the other way round, the textbook pattern counts, the 63 bonus line, the 1575 ceiling |
| `joker` | where an extra Yacht may go and what it pays, the +100 only after a 50, `score()` refusing a forbidden box |
| `dice` | seeded faces equally likely, the same everywhere, and a kept die never changing what the others become |
| `games` | 2000 random games fill thirteen boxes, score what the preview showed and add up |
| `skipper` | the computer rival averages 215 or more and scores the same on the same dice, so a daily result is fair (slow, about 3s a game) |

## Lights On (Missile Command)

```sh
npm run test:missile                  # or: node test/missile_command.mjs
node test/missile_command.mjs rules   # named suites only
```

`missile_command.mjs` runs the DOM-free `<script id="core">` block of `games/missile_command.html` in Node, on the
geometry the page hands it for a desktop and for a phone. A burst that misses what it visibly touches, a chain that
pays the wrong amount or a wave that never ends all look fine on a screenshot.

| suite | what it checks |
|---|---|
| `rules` | a burst catches inside its radius only, chains count 1,2,3,4 and pay n times the n-th, no chain across empty sky, ten shells a bunker with the nearest answering, A/S/D picks a bunker, no burst in the streets, impacts take cities and bunkers, the last city ends the run, the count, a city relit per 10,000, the multiplier table |
| `waves` | forty seeds of twelve waves on both skies: the right number of warheads, each aimed at something standing, no splitters before wave 3, every wave ends; fall time does not depend on angle; same seed and taps, same game |
| `bots` | players with a person's reaction time: one who never fires is gone by wave 3, a careful one outlasts a sloppy one, gets past wave 6 and sees chains of three |

## Low Moon (Space Invaders)

```sh
npm run test:invaders                 # or: node test/space_invaders.mjs (about 10 seconds)
node test/space_invaders.mjs march    # named suites only
```

`space_invaders.mjs` runs the DOM-free `<script id="core">` block of `games/space_invaders.html` in Node, on both racks: the arcade's
11 by 5 and the 9 by 6 of a phone held upright. Its last suite, `page`, needs Playwright's Chromium, no server.

| suite | what it checks |
|---|---|
| `racks` | both are worth 990 points and leave 40 pixels of free floor, which is what makes them play alike |
| `march` | one invader walks per step, whatever their number, nobody leaves the field, they land on the cannon's line |
| `shots` | never two enemy shots of a kind, no shot passes through an invader, one on top of the cannon is silent |
| `score`, `bunkers`, `waves` | points by rank, 300 on shot 23 and every 15th after, one more cannon at 1500; bunkers only lose; how low each wave starts |
| `save` | stored and taken back at any step the game goes on the same, a damaged save is refused |
| `balance` | the same clumsy player scores about the same on both racks: run it with `VERBOSE=1` after changing a speed or a distance |
| `page` | every invader keeps its shape in both poses, keys, finger, a reload in play, giving up, the best score of the old page, sizes on a phone, a phone that is turned |

## Chess

```sh
npm run test:chess                     # or: node test/chess.mjs (about 20 seconds)
node test/chess.mjs rules notation     # named suites only
node test/chess.mjs --games=4          # more games per pairing in the skill suite (default 2 each way)
```

`chess.mjs` runs the DOM-free `<script id="core">` block of `games/chess.html` in Node (no server, no browser). The page only
animates what its core returns, and the Web Worker that does the opponent's thinking is built from the same script text, so a
castling or en-passant rule that is slightly off looks right on screen and plays wrong.

| suite | what it checks |
|---|---|
| `rules` | perft of six published positions (start, Kiwipete, positions 3 to 6) to depth 3-4; FEN round trips; no castling out of, through or into check, b1 attacked does not stop the long castle; en passant only straight after the double step and never when it uncovers the king; make/unmake restores board, hash and rights across 200 random games, and the incremental hash equals a fresh one |
| `notation` | every legal SAN of 120 random games parses back to its own move; disambiguation by file, rank and square; + and #; promotions and under-promotions; PGN of a replayed game; an illegal move stops a replay |
| `end` | checkmate, stalemate, threefold repetition (not twofold), the fifty-move rule and its reset, insufficient material (and two knights, a pawn, a rook or bishops on both colours that are not) |
| `search` | every opponent mates in one; a mate in two is seen; levels 3-5 take a hanging queen; every opponent moves legally from random positions; the worker request reports the evaluation from White's side |
| `skill` | fixed node budgets, no clock: the Club Player beats the Beginner and the Tournament player beats Casual, without a loss |

## Checkers

```sh
npm run test:checkers                    # or: node test/checkers.mjs
node test/checkers.mjs rules search      # named suites only
node test/checkers.mjs --games=20        # more simulated games (default 10)
```

`checkers.mjs` runs the DOM-free `<script id="core">` block of `games/checkers.html` in Node (no server, no browser): the page
only animates the moves its core returns, so a jump rule that is slightly off looks right on screen and plays wrong.

| suite | what it checks |
|---|---|
| `rules` | perft 1-7 from the start (7, 49, 302, 1469, 7361, 36768, 179740); every position of 150 random games gives the same moves as a generator written the other way round; compulsory jumps, whole chains, crowning ends a chain, kings jump backwards and loop, no piece is jumped twice; a blocked side or one with no pieces loses |
| `record` | a game is its list of moves: replaying gives the same board, turn and draw count; an illegal move is refused; the same position three times and forty moves without a jump or a man moving are draws |
| `search` | alpha-beta returns what plain minimax does; every level takes a last piece; the strong level crowns a free man |
| `skill` | every computer move is legal; hard beats easy, medium beats easy, hard does not lose to medium |

## Tesserae (Nonogram)

```sh
npm run test:nonogram                  # or: node test/nonogram.mjs
node test/nonogram.mjs lines pictures  # named suites only
```

`nonogram.mjs` runs the DOM-free `<script id="core">` block of `games/nonogram.html` in Node: the line solver, the pictures, the
rules of laying and marking, hints and saves. A nonogram that needs a guess, or has two answers, looks exactly like a good one,
so the pictures are held to the promise rather than the page. The whole suite takes about a second.

| suite | what it checks |
|---|---|
| `lines` | the one-line solver against listing every way to lay the clue, on thousands of random lines of 1-9 cells with random cells shown, including lines that contradict themselves; and the brute-force counter used below sees two pictures where a 2x2 has two |
| `pictures` | every picture: its own id and name, the size of its set, a glaze for every tile, no clue longer than five numbers (it must fit a phone), finished by line logic alone and on the picture itself, and up to 10x10 the only picture its numbers describe |
| `play` | a wrong tile cracks and becomes a mark, a mark on a tile is refused, both cost a crack; finishing a line reports it once and marks its leftovers; stroke modes and spans; random play can never leave a wrong tile or a mark on a tile, and `solved` is reported exactly when the last tile lands |
| `hints` | every hint is true, a `full` hint really is full, and following hints alone solves every picture with no crack |
| `saves` | a save comes back cell for cell, a forged save keeps only what is true, the daily panel is the same everywhere and prefers unsolved ones, the clock and Roman numerals |

## Shatter Field

```sh
npm run test:shatter                     # or: node test/shatter_field.mjs
node test/shatter_field.mjs hits warn    # named suites only
```

`shatter_field.mjs` runs the DOM-free `<script id="core">` block of `games/asteroids_3d.html` in Node (no server, no browser). Suites: `hits` (swept
bolt against brute force, no tunnelling at 15-240 fps), `split` (two pieces, one size down, parent's momentum kept), `warn` (the threat list against a
brute-force run), `assist` (the aim nudge stays inside its cone), `rules` (score, chain, hull, clearing, wrapping, difficulty), `seed` (same seed, same
night) and `bots` (idle, poor, mid and sharp players are ordered by skill).

## Lanternfall

`node test/lanternfall.mjs` (or `npm run test:lanternfall`) runs the DOM-free `<script id="core">` block of
`games/webcraft.html` in Node. No browser, no server; about half a minute. Suites: `gen`, `mesh`, `ray`, `body`,
`clock`, `mining`, `murk`, `save`.

| suite | what it checks |
| --- | --- |
| `gen` | the same seed gives the same chunk, in any loading order; bedrock under every column; the sea is solid water to its surface; every trunk stands on grass; 15-60% of the world is sea; caves and ember crystals exist; spawn is grass with two cells of air above the sea; the heightmap matches the blocks; an edit comes back when its chunk is generated again |
| `mesh` | the number of opaque and of water/glass faces against a plain reference, every vertex inside its chunk, shade and sky in range, every index valid, sampled faces wind outward from a block into open space, digging and refilling a hole restores the exact mesh, a roofed floor gets less sky than open ground |
| `ray` | thousands of random rays hit the cell a 4 mm brute-force march hits, and the reported face opens into free space; ray against box |
| `body` | thousands of random steps at 30-120 fps never leave a player inside a block or below the world; a 50 block fall at 10 fps lands on the ground; a one-block ledge is hopped and a two-block wall is not; a jump rises 1.15-1.5 blocks; water slows a fall and holding jump swims up |
| `clock` | the day repeats exactly, noon is bright and midnight dark, 50-70% of the cycle is daylight, daylight only falls through the evening, the day number turns at sunrise, the sky glows at sunset only, a new world starts with a while until dusk |
| `mining` | break times follow the table, drops (grass gives dirt, an ember crystal gives three torches), bedrock never breaks, placing refuses the player's own cell, a torch needs solid ground and becomes a light, a flower goes with its ground |
| `murk` | they come on a dark night and never in daylight, appear 15-26 blocks out and never in or beside torchlight, one that keeps coming at a torch is soon gone, a night beside a torch costs no hit while a night in the dark costs the player, sunrise clears the field, two punches settle one, death and rising |
| `save` | seed, hotbar, hearts and time come back; every edited block comes back and nothing else changes; 400 edits fit in a few KB; junk is refused; two loads of one save walk the same road |

## Backgammon

`node test/backgammon.mjs` (or `npm run test:backgammon`) runs the DOM-free `<script id="core">` block of `games/backgammon.html` in Node. No browser, no
server; about ten seconds. Suites: `setup`, `rules`, `ref`, `score`, `undo`, `save`, `ai`.

| suite | what it checks |
| --- | --- |
| `setup` | fifteen checkers each and 167 pips on both sides; the opening roll is the higher die and ties roll again; dice are fair; a seed is the same dice; doubles give four moves |
| `rules` | hits and made points, the bar before anything else and a closed entry, bearing off (only when all are home, a higher die only from the rearmost point), black as the mirror, the duty to play both dice and the larger die when only one fits |
| `ref` | a second generator written the other way round (own-side coordinates, immutable positions, every dice order) agrees with the core on the whole set of final positions of every roll of sixty random games |
| `score` | single, gammon (none borne off) and backgammon (on the bar or in the winner's home) are worth 1, 2 and 3, for both colours; the match is won at its target |
| `undo` | undoing any run of moves, hits included, restores the position exactly; every destination `reach` offers is a legal run of moves, doubles reach four steps along |
| `save` | a save comes back and plays on dice for dice; rubbish, wrong checker counts, impossible dice and unknown phases are refused |
| `ai` | the computer only plays legal moves and uses every die it can; hard beats random almost always, easy still beats random, hard beats easy and is not weaker than medium; it hits and makes a point with 4-4 and enters from the bar first |

## 8-Ball Pool

`node test/8-ball.mjs` (or `npm run test:8ball`) runs the DOM-free `<script id="core">` block of `games/8-ball.html` in Node. No browser, no
server; about a minute, almost all of it the `ai` suite. Suites: `geometry`, `physics`, `guide`, `rules`, `save`, `ai`.

| suite | what it checks |
| --- | --- |
| `geometry` | six pockets, no resting spot on the bed counts as potted, the rack does not overlap, the apex on the foot spot, the eight in the middle, a solid and a stripe in the back corners |
| `physics` | a rolling ball comes to rest and rolls straight; stun, draw and follow; energy never grows from step to step; forty breaks leave nothing overlapping, pot about a ball, rarely scratch and always open the rack (contacts are solved together, so a ball pressed against two others shares its push); full power does not tunnel; right english comes off the rail to the ball's right; ghost-ball aims pot cuts up to 55°; a ball running past a side pocket at a shallow angle stays up |
| `guide` | the aim guide names the ball the cue ball really hits first, and the object ball leaves along the guide line |
| `rules` | scratch, no ball hit, wrong ball first (the eight on an open table too) and no rail are fouls with ball in hand; a fair miss passes the turn; the first pot after the break claims a group; the break never assigns; a break scratch is ball in hand behind the head string; the eight wins only after your group, loses early or with a scratch, and is spotted when it drops on the break; ball in hand refuses overlaps and the kitchen line |
| `save` | a save restores every ball, the turn, groups and ball in hand; junk, forged groups and a game without the eight are refused |
| `ai` | every house game ends; the Shark and the Regular beat the Barfly; the Shark pots more of what it tries; house fouls are printed by cause, and scratches stay under 8 % of shots |

## Two Truths & a Lie

```sh
npm run test:truths                      # or: node test/two_truths.mjs
node test/two_truths.mjs bank deal       # named suites only
```

`two_truths.mjs` runs the DOM-free `<script id="core">` block of `games/two_truths_one_lie.html` in Node, no browser or
server. The page's one promise is that a lie can only be found by knowing, so the suites check what would give it away:

| suite | what it checks |
| --- | --- |
| `bank` | every case is two truths, one lie and a correction; statement lengths, no duplicates, six files of ten, enough cases at each difficulty |
| `deal` | the lie lands on each place equally often, and is not the longest or shortest statement more often than chance allows |
| `runs` | a seed is the same run, a mixed run climbs 1-1-1-2-2-2-2-3-3-3 across files, a file run is all ten cases, seen cases come last, guessers score a third |
| `days` | a date is the same file for everyone, day keys across month and year ends, streak rules |
| `save` | hostile saves are clamped, a run is recorded, a save round-trips, the share line |
| `ai` | what a language model sends back is refused unless it is two truths, one lie and a correction |

Run it after adding a case to `BANK`: every new lie must be about as long as its truths.

## Wick

`node test/deep_miner.mjs` (or `npm run test:wick`) runs the DOM-free `<script id="core">` block of `games/deep_miner.html`
in Node. No browser, no server; a few seconds. It checks that a seed is the same mine everywhere, that all sixteen relics
exist once each and lie in their own zone, that digging takes exactly the time the pick and rock say, that a sale pays what
the pack held, that the light only shrinks as the oil falls and that a dying lamp costs half the pack and nothing more, that
hauling from deep with too little oil fails the same way, that saves come back cell for cell and carry on identically (damaged
ones are healed), and that a bot with a person's pace buys the cheapest upgrade and reaches the Deep Heart on nearly every
seed in about half an hour. `VERBOSE=1` prints its trips and the minute each zone is reached.

## Air Synth

`node test/air_synth.mjs` (or `npm run test:airsynth`) runs the DOM-free `<script id="core">` block of `tools/air_synth.html`
in Node: the functions that turn hand landmarks plus time into notes, the band and the loop. No browser, no server; under a
second. Synthetic hands are built with real finger geometry (open, two fingers, one, fist, pinch), with per-landmark jitter.

- *Time and harmony.* Under slow drifts, fast sweeps, 15 fps with jitter and dropped frames, irregular frame timing, the
  arpeggio and chords changed by pinches, every note is a tone of the chord playing when it starts, every event lies on a
  sixteenth and is scheduled ahead, and no sixteenth gets two. A still hand re-pitches only on a chord change.
- *Dropouts and flutter.* 40, 100 and 140 ms dropouts never cut a note (mid-sweep too); 600 ms releases it. A still hand on a
  note boundary does not flutter under three levels of jitter, and a control with the hysteresis off shows it would.
- *Hands.* Swapped left/right labels or hand order keep the lead hand; when the lead hand leaves, the other one leads; the
  second hand's height is the space and never steals the melody. The filter reaches 90% of a jump within two frames.
- *Poses.* Each pose reads as itself through jitter and only as itself; a hand half open right on the threshold changes pose
  at most once in 5 s; a pose must hold ~90 ms; a dropout keeps it for the hold only. Pinches are built the way a real hand
  makes them - the index bent forward to the thumb, the tips 0.1 to 0.3 palm lengths apart, the other fingers relaxed,
  stretched or curled - and each is exactly one chord change without changing the pose; a slow pinch (fingers relax first,
  then the tips close) is one chord change and is never read as a fist on the way. A fist with the thumb on the curled
  index, an open hand, two fingers and tips 0.6 apart are never a pinch. (The first pinch detector failed most of these:
  it wanted another finger stretched out, and it read a relaxed hand as a fist.)
- *What they do.* A fist rests the melody on the grid; two fingers play an arpeggio in sixteenths (eighths while calm) that
  keeps its rhythm at 10 camera frames a second; the Arp latch turns an open hand (or a mouse) into the arpeggio; a pinch
  moves the chord on at the next beat.
- *The band.* It changes level only on a bar line, one level at a time, and every rise is announced by a fill; a busy
  player takes it to the top within 20 s, a still hand settles it to a pulse, no hand to air. Bass is always the chord's
  root, every pad chord is the chord and no pad voice jumps more than a fourth. A fist starts a one-beat snare fill on the
  next beat, then a crash and no drums. A fist the tracker loses for half a second at a time stays a break. Opening the hand
  starts the build at once - snare on the beats, eighths, then a sixteenth roll - and the drop lands on the next bar line, at
  most a bar and a beat later, at the top level with crash and boom, and holds it for two bars under a still hand; a fist
  again during the build returns to the break.
- *The loop.* It records from the next bar line, plays every note back once per pass at its step and in its sound, a held
  note lasts until the next thing played, pressing again layers a new pass, notes snap to the chord playing now, clear empties it.
- *Different playing, different music.* A drifting hand, a dancing one and a held arpeggio give measurably different pieces
  (notes per second, pitch, band level, filter) - printed, and checked in the direction each should go.

It also prints what the One-Euro filter and the 40 ms prediction buy against a camera that is 70 ms late, and checks that the
filter cuts a still hand's jitter by at least 40% and that the prediction brings a moving hand closer than the filter alone.

`node test/air_synth_browser.mjs [sound] [camera] [export]` (`npm run test:airsynth-browser`) needs Playwright's Chromium.
`sound` renders a scripted 30 s performance (sweeps, jumps, dropouts, a pinch, a loop, an arpeggio, a break and the drop)
through the page's own engine with `OfflineAudioContext`, once per sound in its own scene, and checks that each plays, that
the peak stays under the limiter's -1 dBFS ceiling, that RMS loudness is between -30 and -10 dBFS, that the band went up,
broke and came back, and - measured in the audio, not the rules - that the last beat of the build is at least 3 dB and the
first second of the drop at least 6 dB louder than the break; rendered again with sine waves, the largest second difference anywhere stays under 0.03 (no clicks at
note changes), while a control engine that jumps its envelope on each note is caught by the same measure. `camera` replaces
the webcam with a canvas showing MediaPipe's own photos and checks that the hand model loads, finds the hand on more than 90%
of frames, that the note goes up and down with the hand, that a slow GPU delegate (headless Chromium has only software
WebGL) is swapped for the CPU one, that `right_hands.jpg` (its open hand), `fist.jpg`, `victory.jpg` and `pointing_up.jpg`
read as open, fist, two and one and play melody, rest, arpeggio and melody - and none as a pinch, though in the fist photo
thumb and index tip are only 0.2 palm lengths apart - and that a fist held up breaks the band and
opening it drops it back in. It prints camera frame rate, detection time, picture-to-mapper delay and the grid wait - a
headless machine's numbers, not a laptop's. `export` records a few seconds with Rec and checks that a video file comes out
and that its sound track decodes to more than silence. The camera part needs network access to storage.googleapis.com and
`npm i --no-save @mediapipe/tasks-vision@0.10.14` (or `MEDIAPIPE=<folder of that package>`), served in place of jsDelivr;
it skips without them. `DELEGATE=GPU` or `DELEGATE=CPU` pins the delegate. Two minutes or so.

## Push Mine

`node test/push_mine.mjs` (or `npm run test:pushmine`) runs the DOM-free `<script id="core">` block of `games/push_mine.html`
in Node. No browser, no server; under a second. It feeds the rep detector synthetic push-ups - camera noise, dropped frames,
fast and slow reps, both camera positions and tap mode - and checks that a held plank plus one rep calibrates it and that rep
counts, that every full rep counts exactly once, that half reps are called shallow and never counted, that bouncing at the
bottom without locking out farms nothing, and that the range grows with a player who goes deeper. Around it: rock takes the
hits it says, a seed is the same mine, rhythm heats and a pause cools, a break pays exactly its ore, the daily streak crosses
month ends and breaks on a missed day, damaged saves heal, the first Push Mine's `pushmine2` save carries over, and a player
doing three sets a few days a week reaches a new stratum every week or two. Knee, incline and wall push-ups dig a gently
discounted share but count in full towards the goal; each stratum's guardian falls only to its run of reps in a row and
heals on a pause or a shallow rep; a jittery face box still calibrates a held plank quickly. The history logs every set (reps, best run, depth,
pace, type) and caps its length, daily and Monday-start weekly totals line up, a max test suggests a goal, a 7-day streak
earns a rest pass that a missed day spends, and milestones are earned once. Every relic is hidden exactly once, two per stratum and never
on a guardian, and each one changes the rule it names; chests pay and TNT chains but stops at a guardian; the day's three
contracts are the same for a seed and day, grow with the player and pay once; passing your best set is called once. Magma closes its cracks over a pause and crystal
only gives to deep reps; the twelve journal pages lie in order off the guardians; the Deep Heart at 400 m takes 30 in a
row and descending again keeps what you carry and makes ore 25% richer. And ESLint's `no-undef` over both scripts, when
ESLint is installed, so a stray rename cannot throw only on the screen that uses it.

`node test/push_mine_camera.mjs` (`npm run test:pushmine-camera`) runs the page with the real MediaPipe models on a fake
camera: a canvas showing MediaPipe's own photos (`pose.jpg` for in front, `portrait.jpg` for below you), moved or scaled
as the body goes down. It checks that each tracker finds the body, that a still plank sets the top within a few seconds
although the face detector's box wobbles by several percent on a still face, and that every slow push-up counts once.
It needs Playwright's Chromium, network access to storage.googleapis.com, and `npm i --no-save @mediapipe/tasks-vision@0.10.14`
(or `MEDIAPIPE=<folder of that package>`); it serves that package in place of jsDelivr. It skips without them. A minute or two. `VERBOSE=1` prints the pacing.

## Simon Says

```sh
npm run test:simon                  # or: node test/simon_says.mjs [sequence rules tempo saves bots]
```

`simon_says.mjs` runs the DOM-free `<script id="core">` block of `games/simon_says.html` in Node. The
page only lights and sounds what the core says, so the core carries the promises: the sequence a seed
deals is the same for everyone and is prefix-stable (a longer round only adds to the end), no pad comes up
four times running, every press is judged against the pad that was shown, the tempo tightens but never
below what a person can follow, damaged saves load clean, daily streaks cross month ends, and bots with a
longer memory score higher.

## Color Flood

```sh
npm run test:colorflood          # or: node test/color_flood.mjs [rules deal solver levels hint bots daily save page]
```

`color_flood.mjs` runs the DOM-free `<script id="core">` block of `games/color_flood.html` in Node, and its `page` suite drives the real page in
Chromium (skipped without Playwright).

| suite | what it checks |
| --- | --- |
| `rules` | every move on 600 random boards against a fixpoint reference written the slow way round (cells, territory, size, the rings a swallowed cell joins in), refusals cost nothing, undo restores everything |
| `deal` | a seed is a board; every ink in play appears, none outside; no level starts solved; the corner territory never starts over a tenth of the board |
| `solver` | the region-graph lower bound never exceeds the true optimum; exact search equals breadth-first search over every position; beam search is always a legal finishing sequence, optimal on 85% of small boards and never two over |
| `levels` | forty levels, size and inks never fall; each stored solution replays to a solved board in exactly par moves; par climbs tier on tier from 3 to 25; the limit and the 3/2/1 star lines fall where the card says |
| `hint` | a hint always captures something, following hints alone always finishes the board within par + 3 |
| `bots` | the biggest-bite bot clears the ponds and earns far less later; a random legal ink mostly fails the late levels |
| `daily` | one board per date, Monday smaller than Sunday, the day before across month, leap-year, year and clock changes, shared-board addresses clamped |
| `save` | hostile stored values, stars and bests only improve, streaks, the old page's bests (an Easy best opens the Lakes, nothing becomes free stars), share lines |
| `page` | desktop and phone: boot, the coach tip, press/tap/undo/keys, a whole level to three stars, reduced motion, a lying save, the old page's data, a shared board and the daily board |

The levels' `VARIANT`, `PAR` and `SOL` tables in the core are generated: for each level the first board variant whose solved par lands on a
target curve (3 at level 1, 25 at level 40), solved with the widest beam. If you change `deal`, `CLUSTER`, `TIERS` or the solver, they have to be
generated again (the `levels` suite says so).

## Alphabet Typing Speed

```sh
npm run test:alphabet            # or: node test/alphabet.mjs [rules keys daily ghost ranks share save history bots page]
```

`alphabet.mjs` runs the DOM-free `<script id="core">` block of `games/alphabet.html` in Node, and its `page` suite drives the real page in
Chromium (skipped without Playwright).

| suite | what it checks |
| --- | --- |
| `rules` | the clock runs from the first right key to the last, a wrong key is a slip that costs only its time, nothing before the first key counts, non-letters are ignored, splits add up |
| `keys` | the drawn keyboard holds each letter once, distances are symmetric, `MEAN_TRAVEL` is what random shuffles really cost |
| `daily` | 1,100 dates: one board per date, a permutation, no step runs on to the next letter, finger travel within 7 % of the mean, no repeats, every letter starts some days |
| `ghost` | the best run's marker never goes back, stops on Z and glides without jumping |
| `ranks` | a faster time never ranks lower on any board, each rank starts exactly at its threshold, the gap to the next is what is left |
| `share` | the strip has a bar per step, the slowest is the tallest, a Daily share gives nothing of the board away |
| `save` | hostile stored values, ghosts that do not end at the time, bests only improve, daily bests belong to their day, streaks across month, leap-year and new-year, the old page's bests carry over |
| `history` | every finished run is kept per board with its day and slips, trimmed to the newest 120, cleaned when hostile, the last ten against the ten before only claimed with enough runs, best-so-far only falls, the rolling average looks back no further than its window, the old page's attempts carry over |
| `bots` | typists of four skills finish in order of skill on every board and spread across the ladder, mashing random keys does not finish |
| `page` | desktop and phone: boot, wrong key, a whole run with real keys and with taps, Enter and Escape, no scroll, reduced motion with a lying save, no console errors |

`test/shots/alphabet/` holds the before and after screenshots, the filmstrips the critics saw, and the design notes.

## Fugue (Flappy Bird)

```sh
npm run test:fugue               # or: node test/fugue.mjs [physics hits course fair bots tune score save page]
```

`fugue.mjs` runs the DOM-free `<script id="core">` block of `games/flappy_bird.html` in Node, and its `page` suite drives the real page in
Chromium (skipped without Playwright). The core runs at a fixed 120 Hz whatever the display does; heights of the gaps are rows of a pentatonic scale
so that a course is also a melody.

| suite | what it checks |
| --- | --- |
| `physics` | the same presses at 120, 60 and 30 fps end in the same place; a flap sets the speed rather than adding to it and rises v²/2g; terminal speed, ceiling and floor; an idle bird and a flat-out flapper both die before the first gap; death is final (the world stops, the bird rests once, a flap is refused); no step is long enough to tunnel; `view` lies between two steps |
| `hits` | 1,500 random bird positions around the pipes agree with a reference that samples the disc against the drawn rectangles (body and brass collar); gap centres are clear and pipes solid; the bird fits the gap down to its radius; the first pipe is pushed out on a wide screen |
| `course` | a seed deals the same course asked for forwards or backwards; the first gap is where the bird starts; every eighth gap is the tonic; no step beyond three up or four down; all step sizes occur and most are one or two rows; the melody comes back to the middle; seeds and dates are cleaned; pipes get narrower as they rise |
| `fair` | an exhaustive memoised depth-first search over flap / no flap every four steps finds a way through 40 pipes on 40 seeds, 100 pipes on 10 more, on a wide screen, and with a bird 8 units fatter deciding every 67 ms |
| `bots` | bots with human timing noise are paid in order: steady > average > sloppy ≥ poor; a steady player reaches double figures, an average one a few gaps; perfect timing and a plain rule go a long way |
| `tune` | a higher gap is a higher note; the rows are a pentatonic scale; one voice for eight gaps, then voices at 8, 16 and 24; every later voice repeats the melody late and only pipes already passed; every note is in the scale and in earshot; the page plays exactly what the core names |
| `score` | a point is a pipe passed, reported at the pipes' centre, once and in order |
| `save` | garbage and hostile saves clean up; a best has a ceiling; equalling a best is not beating it; the daily best is kept apart and resets with the day; a shared course keeps no record; a save survives a round trip |
| `page` | in Chromium on a desktop and a phone: the ground band equals itself shifted by a camera step and a glide of the camera has no spikes in the hall behind it; opens ready with a one-line course switch and nothing scrolling; the first tap starts and flaps; the title leaves and does not return; taps hold the bird up; losing focus pauses and a tap resumes; the card shows the score and stays on screen; the run is filed; Enter retries; tapping through your own death does not skip the card; `?seed=` plays that course; Daily and Free; a lying save; blocked storage; reduced motion; no console errors |

## AI Quote Generator (QuotoSaurus)

```sh
npm run test:quotes              # or: node test/quotosaurus.mjs [input request reply share store card page]
```

`quotosaurus.mjs` runs the DOM-free `<script id="core">` block of `tools/quotosaurus.html` in Node, and its `page` suite drives the real
page in Chromium (skipped without Playwright) with the model replaced by canned replies, so nothing needs the network. A language model
writes the quotes; the suite checks everything around it.

| suite | what it checks |
| --- | --- |
| `input` | stray spaces, pasted newlines and control characters; "by Name", "— Name" and quoted names; one comma in a name is fine, a list is refused; 80 characters fit and 81 do not, counted as characters; non-ASCII and decomposed accents; a 100,000-character paste is cut at a word to 300 at once, never inside an emoji; creativity with a percent sign or either decimal separator, clamped; every one of the old page's 20 voices can be picked and Random never repeats the name in the field |
| `request` | the body is only the model call; instructions are a system message, the person's words a user message holding exactly the topic and voice as JSON; text that looks like a message cannot add one or reach the system prompt |
| `reply` | the asked-for shape, chatter and code fences, the old page's `{quote, author}`, bare arrays; quotation marks of every style removed, inner ones kept; a trailing attribution or list number removed; duplicates, refusals, empty strings and run-ons dropped; cut-off, two-object and prose replies fail instead of showing "undefined"; never more than three |
| `share` | a link round-trips quotes and names with any characters, holds the quote and author only, refuses blanks, overlong values and broken escapes; copied text always says imagined |
| `store` | hostile saves become a fresh start, the last result is cleaned like a reply, kept quotes are cleaned, de-duplicated and capped; keep and unkeep; the old page's saves move out of `savedQuotes` (oldest-first there, newest-first here, without the "— "), the Daily Quote Generator's strings stay, broken or foreign values are left alone, migrating twice changes nothing |
| `card` | the square image's layout: the largest size that fits, no line wider than the box, every word in order, a 400-character word broken by characters; file names for accented, non-Latin and hostile names; the worked example passes the same cleaning as a reply |
| `page` | desktop and phone: the example on arrival with the result on the first screen; Enter writes; Balanced by default, one tap on Funny asks for jokes and is remembered; nothing can be copied while writing and the card does not shrink; choose, Copy, Link, Image download, Keep; a reload keeps fields, last quotes, the chosen one and kept; a shared link; Remove and Undo; a list of names refused at the field with nothing sent; an empty voice filled in visibly; no connection, a refusal and Cancel; the old page's saves; broken saves; blocked storage in dark mode with reduced motion; no console errors |

`test/shots/quotosaurus/` holds the before and after screenshots and an exported image.
## Quote of the Day (Daily Quote Generator)

```sh
npm run test:dailyquote                   # or: node test/daily_quote.mjs
node test/daily_quote.mjs daily authors   # one or more named suites
```

`daily_quote.mjs` runs the DOM-free `<script id="core">` block of `tools/daily_quote_generator.html` in Node. The page's
promise is that a quote shown as a quotation is one, and that promise is kept upstream: `util/quotes/verify.py` builds the
bank from Project Gutenberg texts and writes a checksum next to it, which this suite recomputes.

| suite | what it checks |
| --- | --- |
| `bank` | the checksum, unique ids and texts, every quote typeset, cited and in a real topic, a month of quotes per topic, no author above a tenth of the bank |
| `daily` | a date is one quote for everyone, a topic runs through every quote before one repeats, no author two days running over three years (cycle seams included), real calendar dates only, local midnight in eight time zones |
| `another` | random picks stay in the topic and use every quote before any comes back |
| `authors` | full names, surnames, aliases (Lao Tzu, Samuel Clemens, Socrates), accents, typos offered as suggestions, "john" asking which, a writer who is not here never mistaken for one who is, huge and hostile input |
| `params` | `?q=`, `?topic=`, `?d=` accepted only when real |
| `copy` | copied text carries its source and translator; AI lines copy labelled and never credited |
| `ai` | the request asks for an original line and holds nothing but the cleaned topic, style and creativity; answers are parsed as untrusted text (fences, markup, fake attributions, refusals, essays); a real quotation coming back is recognised |
| `state` | saves trust nothing; the old page's `savedQuotes` and `quoteHistory` come across once, marked as written by AI unless the words are a checked quote |

## Index of suites

One line per suite (what `npm run` calls it and what it needs), then a paragraph on what each one promises.
Run a page's suite before and after changing that page.

```sh
npm run test:server         # http-server on :80
npm run test:cypress        # Cypress e2e — its baseUrl is :8080, so point one at the other
npm run test:converter      # Everything Converter suite (needs a server on :8099)
npm run test:qrreader       # QR Code Reader suite (plain Node; `decode` needs npm i --no-save zxing-wasm@3.1.6 qrcode@1.5.4)
npm run test:pingu          # Pingu Throw suite (plain Node, no server or browser)
npm run test:moorhuhn       # Moor Chicken suite (plain Node, no server or browser)
npm run test:flyway         # Flyway (Duck Hunt) suite (plain Node, no server or browser)
npm run test:minesweeper    # Minesweeper suite (plain Node, one part in Chromium, no server)
npm run test:connect4       # Connect Four AI suite (plain Node, no server or browser)
npm run test:readingtime    # Reading Time Estimator suite (plain Node, no server or browser)
npm run test:urlencoder     # URL Encoder / Decoder suite (plain Node, no server or browser)
npm run test:downhill       # Downhill Dreamer suite (the rules in plain Node; the page in Chromium)
npm run test:bubble         # Bubble Break suite (plain Node, no server or browser)
npm run test:towers         # Three Gates suite (plain Node, no server or browser)
npm run test:firefly        # Firefly Jar suite (plain Node, no server or browser)
npm run test:normalizer     # Audio Normalizer suite (plain Node, no server or browser)
npm run test:pitch          # Audio Pitch Shifter suite (plain Node, no server or browser)
npm run test:minifier       # Crusher and HTML Minify suite (Playwright's Chromium, no server)
npm run test:familytree     # Family Tree Builder suite (plain Node, no server or browser)
npm run test:frames         # frame stepping in the two frame extractors (Playwright's Chromium and ffmpeg, no server)
npm run test:2048           # 2048 suite (plain Node, no server or browser)
npm run test:monkeytype     # Monkeytype Clone suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:emoji          # Peel & Seek suite (plain Node, no server or browser)
npm run test:rps            # Hands Up suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:mystery        # Under the Lamp suite (plain Node, no server or browser)
npm run test:breakout       # Vigil (Breakout) suite (plain Node, no server or browser)
npm run test:peggle         # Peg Fever (Peggle) suite (plain Node, no server or browser)
npm run test:hangman        # Last Words (Hangman) suite (plain Node, no server or browser)
npm run test:wordsearch     # Highlight (Word Search) suite (plain Node, no server or browser)
npm run test:tells          # Tells (Rock Paper Scissors) suite (plain Node, no server or browser)
npm run test:doodling       # Squiggle (Doodling) suite (plain Node, no server or browser)
npm run test:whac           # Prickle Patch (Whac-a-Hedgehog) suite (plain Node, no server or browser)
npm run test:blackjack      # Blackjack suite (plain Node, no server or browser)
npm run test:blockdrop      # Boogie Woogie (Blockdrop) suite (plain Node, no server or browser)
npm run test:lastsmile      # Last Smile (Emoji Horde Survival) suite (plain Node, no server or browser)
npm run test:tumbler        # Tumbler (Guess the Number) suite (plain Node, no server or browser)
npm run test:sixdigits      # Six Digits (Color Guessing Game) suite (plain Node, no server or browser)
npm run test:pointline      # point & line (Dodge the Obstacles) suite (plain Node, no server or browser)
npm run test:crazyeights    # Crazy Eights suite (plain Node, no server or browser)
npm run test:departures     # Departures (Time Travel Agency) suite (plain Node, no server or browser)
npm run test:moodswing      # Moodswing (Emoji Match 3) suite (plain Node, no server or browser)
npm run test:bedtime        # Bedtime (Lights Out) suite (plain Node, no server or browser)
npm run test:ludo           # Ludo suite (plain Node, no server or browser)
npm run test:patience       # Patience (Solitaire) suite (plain Node, no server or browser)
npm run test:yahtzee        # Yacht (Yahtzee) suite (plain Node, no server or browser)
npm run test:invaders       # Low Moon (Space Invaders) suite (the last part needs Chromium)
npm run test:missile        # Lights On (Missile Command) suite (plain Node, no server or browser)
npm run test:stack          # Stack Tower suite (plain Node, no server or browser)
npm run test:lanternfall    # Lanternfall (WebCraft) suite (plain Node, no server or browser)
npm run test:reversi        # Reversi suite (plain Node, no server or browser)
npm run test:checkers       # Checkers suite (plain Node, no server or browser)
npm run test:chess          # Chess suite (plain Node, no server or browser)
npm run test:nonogram       # Tesserae (Nonogram) suite (plain Node, no server or browser)
npm run test:shatter        # Shatter Field (3D Asteroids) suite (plain Node, no server or browser)
npm run test:feud           # We Asked 100 (Family Feud) suite (plain Node, no server or browser)
npm run test:hanoi          # Tower of Hanoi suite (plain Node, no server or browser)
npm run test:glowtide       # Glowtide (Chain Reaction) suite (plain Node, no server or browser)
npm run test:catchcircle    # Catch Circle suite (plain Node, no server or browser)
npm run test:voidrunner     # Void Runner suite (plain Node, no server or browser)
npm run test:void           # VOID (black hole) suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:backgammon     # Backgammon suite (plain Node, no server or browser)
npm run test:8ball          # 8-Ball Pool suite (plain Node, no server or browser)
npm run test:radial         # Radial Spectrum Visualizer suite (plain Node; `browser` uses Playwright's Chromium and a server on :8099)
npm run test:truths         # Two Truths & a Lie suite (plain Node, no server or browser)
npm run test:hotseat        # Hot Seat (Who Wants to Be a Millionaire) suite (plain Node, no server or browser)
npm run test:deathbyai      # Death by AI suite (plain Node, no server, browser or network)
npm run test:qix            # QIX suite (plain Node, no server or browser)
npm run test:simon         # Simon Says suite (plain Node, no server or browser)
npm run test:artillery   # Artillery suite (plain Node, no server or browser)
npm run test:wick           # Wick (Deep Miner) suite (plain Node, no server or browser)
npm run test:fling          # Fling suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:wordrain       # Word Rain suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:horde          # Emoji Horde suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:rubik          # Rubik's Cube suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:buddy          # Interactive Buddy suite (plain Node, no server or browser)
npm run test:colorflood     # Color Flood suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:alphabet       # Alphabet Typing Speed suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:tictactoe      # Margins (Tic-Tac-Toe) suite (plain Node, no server or browser)
npm run test:fugue          # Fugue (Flappy Bird) suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:suika          # Suika suite (plain Node, no server or browser)
npm run test:procession     # Procession (deck-builder) suite (plain Node, no server or browser)
npm run test:regatta        # Regatta (Typing Game) suite (plain Node, no server or browser)
npm run test:fathom         # Fathom (typing dive) suite (plain Node, no server or browser)
npm run test:fishing        # Saltline (Fishing Game) suite (plain Node, no server or browser)
npm run test:pong           # Pong (table tennis) suite (plain Node, no server or browser)
npm run test:animals        # Dusk (A Game for Cats) suite (plain Node, no server or browser)
npm run test:animalsize     # Animal Size Comparison suite (own server; Chromium for the last part only, about 8 seconds)
npm run test:planetsize     # Planet & Star Size Comparison suite (own server; Chromium for the last part only, about 25 seconds; parts can be named)
npm run test:kemari         # Kemari (Ball Bouncing) suite (plain Node, no server or browser)
npm run test:frogger        # Frog Crossing (Frogger) suite (plain Node, no server or browser)
npm run test:describing     # Describing Words suite (plain Node, no server or browser)
npm run test:quotes         # AI Quote Generator (QuotoSaurus) suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:dailyquote     # Quote of the Day (Daily Quote Generator) suite (plain Node, no server or browser)
npm run test:grammar        # Grammar Checker suite (plain Node; its harper suite needs harper.js installed)
npm run test:humanizer      # AI Text Humanizer (Naturalizer) suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:casing         # Case Converter suite (plain Node, no server or browser)
npm run test:challenge      # AI Game Challenge Generator suite (plain Node; its page suite uses Playwright's Chromium)
npm run test:opposites      # Opposite Word Finder suite (plain Node, no server or browser)
npm run test:synonyms       # Synonym Finder suite (Node; its browser suite needs Chromium and serves the pages itself)
npm run test:textshadow     # CSS Text Shadow Generator suite (plain Node; its browser suite uses Playwright's Chromium)
npm run test:gradient       # CSS Gradient Generator suite (plain Node; its browser suite uses Playwright's Chromium)
npm run test:keyframes      # CSS Keyframe Editor suite (core in plain Node; `same` and `page` use Playwright's Chromium and serve the page themselves)
npm run test:clippath       # CSS clip-path Generator suite (plain Node; its browser suite uses Playwright's Chromium and serves the page itself)
npm run test:bmi            # BMI Calculator suite (plain Node, no server or browser)
npm run test:repcounter     # Workout Rep Counter suite (plain Node, no server or browser)
npm run test:sleep          # Sleep Cycle Calculator suite (plain Node, no server or browser)
npm run test:pace           # Running Pace Calculator suite (plain Node, no server or browser)
npm run test:tip            # Tip Calculator & Bill Splitter suite (plain Node, no server or browser)
npm run test:animalage      # Animal Age Calculator suite (plain Node, no server or browser)
npm run test:hourlyrate     # Hourly Rate Calculator suite (plain Node, no server or browser)
npm run test:timer          # Online Timer suite (plain Node, no server or browser)
npm run test:invoice        # Invoice Generator suite (plain Node, no server or browser)
npm run test:pomodoro       # Pomodoro Timer suite (plain Node, no server or browser)
npm run test:palette        # Color Palette Generator suite (plain Node, no server or browser)
npm run test:colorpicker    # Color Picker suite (plain Node, no server or browser)
npm run test:scrambler      # Word Scrambler suite (plain Node, no server or browser)
npm run test:hash           # Hash Generator suite (plain Node, no server or browser)
npm run test:life           # Conway's Game of Life suite (plain Node, no server or browser)
npm run test:numberbase     # Number Base Converter suite (plain Node, no server or browser)
npm run test:base64         # Image to Base64 Converter suite (plain Node, no server or browser)
npm run test:colorextractor # Image Color Extractor suite (plain Node, no server or browser)
npm run test:pdfmerger      # PDF Merger suite (plain Node; its inspect and merge suites need pdf-lib installed)
npm run test:pdftoimage     # PDF to Image Converter suite (core in Node; browser suites need Chromium, pdfjs-dist and pdf-lib)
npm run test:pdfsplitter    # PDF Splitter suite (plain Node; its inspect and split suites need pdf-lib installed)
npm run test:pdf_page_rotator # Rotate PDF Pages suite (plain Node; write suites need pdf-lib and pdfjs-dist, poppler and pypdf optional)
npm run test:pdfsign        # Sign PDF suite (core in Node; geometry/write need pdf-lib, pdfjs-dist and poppler; browser needs Chromium)
npm run test:pdfeditor      # PDF Editor suite (needs Chromium, pdfjs-dist, fabric, pdf-lib and qpdf-wasm, poppler and pypdf)
npm run test:cropper        # Image Cropper suite (plain Node, no server or browser)
npm run test:passport       # Passport Photo Maker suite (core in Node; its page suite needs Playwright's Chromium and brings its own server)
npm run test:barcode        # Barcode Generator suite (core in Node; its page suite needs Playwright's Chromium and brings its own server)
npm run test:dicom          # DICOM Viewer suite (core in Node; its page suite needs Playwright's Chromium and brings its own server)
npm run test:bicycle        # Year Round, the bicycle game (rules in Node; its page suite needs Playwright's Chromium and brings its own server)
npm run test:printcal       # Printable Calendar suite (core in Node; its page part needs Playwright's Chromium and brings its own server)
npm run test:wordexplainer  # Word Explainer suite (plain Node, no server or browser)
npm run test:names          # Baby Name Generator suite (plain Node, no server or browser)
npm run test:cmv            # Contents May Vary suite (plain Node; its browser suite needs Playwright's Chromium)
npm run test:aspect         # Aspect Ratio Calculator suite (plain Node; its page suite needs Playwright's Chromium and a server on :8099)
npm run test:gallery        # Virtual Art Gallery suite (plain Node; its page suite needs Playwright's Chromium, a server on :8099 and the network for three.js)
npm run test:datecalc       # Date Calculator suite (plain Node; its page suite needs Playwright's Chromium and a server on :8099)
npm run test:subnet         # Subnet Calculator suite (plain Node; its page suite needs Playwright's Chromium and a server on :8099)
npm run test:bloomplan      # Plant care plan (Bloomplan) suite (plain Node; its page suite needs Playwright's Chromium and brings its own server)
npm run test:enumber        # E Number Converter suite (plain Node; its page suite needs Playwright's Chromium and a server on :8099)
npm run test:roman          # Roman Numeral Converter suite (plain Node; its page suite needs Playwright's Chromium and a server on :8099)
npm run test:maze           # Escape the Maze suite (plain Node, no server or browser)
npm run test:imagecompare   # Image Comparison Slider suite (plain Node; npm i --no-save pixelmatch@5.3.0 adds the pixelmatch cross-check)
npm run test:pixelate       # Pixelate Image suite (plain Node, no server or browser)
npm run test:tts            # Text to Speech suite (plain Node; its page suite needs Playwright's Chromium and a server on :8099)
```

`test/everything_converter.mjs` drives
`tools/everything_converter.html` in headless Chromium and is worth running after any change
to it. Eleven suites — `graph`, `detect`, `edges`, `roundtrip`, `adversarial`, `codecs`, `media`,
`documents`, `odd`, `tours`, `ui` — run together or by name (`node test/everything_converter.mjs graph edges`). Without
network, `--mirror` serves the page's CDN libraries from `node_modules`; the README has the
install line.

`test/pingu_throw.mjs` runs the DOM-free `<script id="core">` block of `games/pingu_throw.html`
and checks every distance against a table recorded before the page was remade, so presentation
work there cannot quietly change the throw. Run it after any change to that page.
`test/moorhuhn.mjs` runs the DOM-free `<script id="core">` block of `games/moorhuhn.html`: what a shell hits and
pays, the loading, the eight secrets, and bots whose scores must stay in their bands. Run it after any change to that page.
`test/duck_hunt.mjs` runs the DOM-free `<script id="core">` block of `games/duck_hunt.html` (Flyway):
the shot, the stop plan, the goose and the perks, bounds on every bird's flight, and bots of three
skills whose reach must stay in its band and agree between a phone and a desktop plate.
`test/minesweeper.mjs` runs the DOM-free `<script id="core">` block of `games/minesweeper.html`
and checks that the no-guess solver is sound and that every board it passes really can be
cleared without a guess — the one promise on that page nobody can see from the page.
`test/connect_four.mjs` runs the computer opponent of `games/connect_four.html` in Node and
checks that its pruned search returns what plain minimax does, that no difficulty ever
misses a win, that only Easy misses a block or hands over a win it could avoid, and that the move it calls decisive after a game
is the one an independent solver finds. Run it after touching the core.
`test/downhill_dreamer.mjs` runs the DOM-free `<script id="core">` block of
`games/downhill_dreamer.html` (terrain, flight, rules): bots of four skill levels play whole
days and must get what each deserves, and the landing guide must show where the bird really
lands. Run it after touching any number in that block; `--record` re-records its golden table.
With Chromium at hand it also plays the page: scores of the first version are carried over, a run left half played waits on return, and the page works without WebGL.
`test/gulp.mjs` runs the DOM-free `<script id="core">` block of `games/gulp.html` (flies, tongues, eighteen techniques, prices) with a bot
that has a person's hands: each technique must raise the catch at least 1.2 times in every pond in which it can be on offer and double it as
a rule, and a day must neither drag nor run away, the four big insects between the places must be a fight and never a wall, and an older save must wake up in the right place. Run it after touching any number in that block (about a minute; `worth --table` prints the factors).
`test/bubble_break.mjs` runs the DOM-free `<script id="core">` block of `games/bubble_break.html`
(sheets, verbs, trees, economy, orders, stickers, special deliveries, lightning): the sheet and lasso geometry
against brute force, every special rule and material, that a machine alone never replaces the player, that chain reactions die out, that
older saves still load, and a human-limited bot playing the whole career, which must reach each of
the five workplaces and the finale inside its time window without a break that never ends. Run it
after touching any number in that block.
`test/tower_defense.mjs` runs the DOM-free core of `games/mini_tower_defense.html` (Three Gates):
the maps keep their roads apart, every wave spawns what its preview card said, and bots play whole
games - a player who builds what the card names must outlast the same player building blind, and
the old page's two-tower build must fall by the mid-teens. Run it after touching any number in the
core; the `planner` suite (a bot that tries every purchase in a copy of the game) is slow and opt-in.
`test/firefly_jar.mjs` runs the DOM-free core of `games/firefly_jar.html`, an incremental: bots with a
person's reaction time play the whole year on a phone-sized and a desktop meadow, and each season
must take its share of the two hours, relight the old lanterns fast, climb as a curve rather than a
jump, and never leave the player saving for long with nothing to buy. The `sky` suite checks that
each kind of weather does what its forecast says and none spoils a night, and that a second year
comes round faster without skipping a season. Run it after touching any price or multiplier;
`pace --report` prints the year night by night.
`test/audio_normalizer.mjs` runs the DOM-free core of `tools/audio_normalizer.html` (loudness
meter, true peak, limiter) against things that are certain: the EBU Tech 3341 signals, the
K-weighting curve from the coefficients BS.1770 prints, analytic true peaks, and a limiter that
must hold -1 dBTP from the first sample to the last while each preset lands on its number. The
page grades its own output with the same meter, so this is the only place a wrong one shows.
It also opens the page and measures what it saves. Run it after touching either.
`test/audio_pitch_shifter.mjs` runs the DOM-free core of `tools/audio_pitch_shifter.html` (the phase
vocoder, the WAV writer, the header sniffer and the shift parser) against pure tones, chords, a
synthetic vowel and hand-built file headers: every partial must land within a cent of 2^(n/12), the
length and onsets must not move, and kept formants must stay on the input's envelope. Run it after
touching the core.
`test/code_minifier.mjs` runs the DOM-free cores of `tools/code_minifier.html` (The Crusher) and
`tools/minify.html` and judges what they return with things that do not come from the pages:
Chromium's own parser and layout for CSS and HTML - every stylesheet and every page on this site
goes through, and must mean and draw the same - Python's `ast` over the local standard library,
PHP's tokenizer, and SQL scripts written out exactly. A minifier that changes what code does
looks exactly like one that does not, so run it after touching either page's core.
`test/javascript_obfuscator.mjs` runs the DOM-free core of `tools/javascript_obfuscator.html` the
same way, and for the same reason: an obfuscator makes exactly a minifier's promise - the wall of
`_0x` hex it hands back must do what the code it was given did - and nothing on the page can show
whether it kept it. It loads the page's `<script id="core">` in Node's `vm` and judges it with
things that do not come from the page: every sample program is run before and after obfuscation,
at all three levels, in a fresh `vm`, and must return the same value, print the same console lines
and throw the same errors; each level's output must carry the transforms it promises (hex names, a
string array, base64/rc4 markers, control flow); a locked seed must give byte-identical output;
and the edges - empty, non-ASCII, huge, syntax errors, JSON, ES modules - must land where they
should. The obfuscation engine is `javascript-obfuscator` (the obfuscator.io engine), not bundled:
`npm i --no-save javascript-obfuscator@5.9.0` and the suite picks it up, otherwise it skips every
engine check and says so (the pure helpers still run). Keep that version in step with the CDN URL
in the page. Run it after touching the core.
`test/family_tree.mjs` runs the DOM-free core of `tools/family_tree_builder.html` (the family
model, its generation layout and the rules for connecting people) against families generated the way people
enter them - descendants, in-laws with their own parents, a tree built up from one person - and against
the contradictions old saves can hold: every parent one row above their child, every couple side
by side, nobody overlapping. It also reads dates as people type them ("about 1890"), files saved since 2025, and
GEDCOM out and in again. Its suite `page` opens the page in Chromium: a birthday stays on its day in New York, nobody
is lost to a full storage or a second tab, and the page asks no other host. Run it after touching the page.
`test/frame_step.mjs` loads clips whose every frame carries its own number into
`tools/video_frame_extractor.html` and `tools/video_thumbnail_extractor.html` and presses their
buttons: at 24 to 120 fps, from a late start, and in recordings with uneven frames and no
duration, each step must move exactly one frame, and each grab - even one clicked before the step
has finished - must hold, and be labelled with, the frame that was on screen. Run it after
touching either page's frame stepping.
`test/video_frame_extractor.mjs` runs the DOM-free core of `tools/video_frame_extractor.html`
(the time box, the frame grid, plans for many frames, scene changes, names, the zip) and drives the
page in Chromium, including a phone that will not hand over the picture. Run it after touching the
page; run `frame_step.mjs` too after touching its stepping.
`test/2048.mjs` runs the DOM-free `<script id="core">` block of `games/2048.html`: every merge
against a plainly written reference, the plan the page animates each move from against the board
it came with, seeded games and saves that carry on identically, and bots that play whole games.
Run it after touching the core.
`test/monkeytype.mjs` runs the DOM-free `<script id="core">` block of `games/monkeytype.html`, a
typing test whose one promise is that its numbers are true: bots type whole tests letter by letter,
with slips they fix and slips they leave, or a word at a time the way a phone's autocorrect sends
them, and the wpm, accuracy and keystrokes the page reports must equal each bot's own count. The
`page` suite presses real keys in Chromium, desktop and phone. Run it after touching the core or the input handling.
`test/emoji_puzzle_mania.mjs` runs the DOM-free `<script id="core">` block of
`games/emoji_puzzle_mania.html` (Peel & Seek), a visual search: every board holds exactly the
targets the stamp promises, moons and clocks are never turned, the tape never runs while paused or
passes its end, and bots with a person's search speed must reach the round their skill deserves.
Run it after touching `SHEETS`, the families or the clock.
`test/rock_paper_scissors_mp.mjs` runs the DOM-free `<script id="core">` block of
`games/rock_paper_scissors_mp.html` (Hands Up), where two phones share one match in Firebase and each
works out the score from it: a throw is sealed as a hash and opened only once both are in. Two
simulated phones play hundreds of matches through a network that reorders, delays and drops
writes, reload mid-round and lose their secrets; nothing but a seal may be in a round before both
have thrown, both phones must agree, and every result must match the throws made. The `cheats`
suite copies, swaps and forges seals. Run it after touching the core or how the page writes.
`test/mystery_ai.mjs` runs the DOM-free `<script id="core">` block of `games/mystery_ai.html`
(Under the Lamp), a detective game built from a seed: thousands of cases must each be fair - the
trait left at the scene belongs to exactly the two liars, each lie breaks on the cards that contradict
it and on nothing else, every card can be reached, and a player who has seen everything is left with
one suspect, one weapon and one motive. It also checks that what the language model is told never
holds a secret the player has not uncovered. Run it after touching the core.
`test/breakout.mjs` runs the DOM-free `<script id="core">` block of `games/breakout.html` (Vigil),
Breakout in an abbey window: every pane of the twelve windows sits inside the arch and can be
reached without passing lead, thousands of seeded sparks never slip into a pane, through the arch
or off their speed, the combo, jewels and candles do what the page shows, a save comes back pane
for pane, and bots of three skills keep the whole night without a rally going dry for long. Run it
after touching `WINDOWS`, the physics or the stall assist.
`test/peggle.mjs` runs the DOM-free `<script id="core">` block of `games/peggle.html` (Peg Fever): its twenty
panels and numbered patterns are fair boards, no ball gets stuck or out, the aiming dots tell the truth, points,
powers and saves hold, and bots win as often as they should. Run it after moving a peg or touching the physics.
`test/hangman.mjs` runs the DOM-free `<script id="core">` block of `games/hangman.html` (Last Words),
Hangman on an execution broadside: every word of the 800 is reachable from its clue by a player who
knows the clue's words, today's sheet is the same for everyone and runs through every fair word before
one repeats or a clue comes round two days running, the share line never gives the word away, a
streak counts the way the verdict says, and the endless docket lets a player in and then wears them
down. Run it after touching the word lists, the daily order or the record.
`test/word_search.mjs` runs the DOM-free `<script id="core">` block of `games/word_search.html`
(Highlight), a word search whose leftover letters spell a hidden message: hundreds of book puzzles,
a year of dailies and every theme at every size must hold each word exactly once and nowhere by
accident, with the unused cells spelling the message in reading order; word lists may not hide one
word inside another, and drags must snap straight at every angle. Run it after touching `THEMES`
or the generator.
`test/rock_paper_scissors.mjs` runs the DOM-free `<script id="core">` block of
`games/rock_paper_scissors.html` (Tells), rock paper scissors against six machines with one habit
each: no machine sees your throw before it commits to its own, each tell card states the habit the
machine really has (a player who knows it wins nearly every match, one who throws at random gets a
fair coin), the count the card shows matches the tape, and every sentence the Oracle says about you
is true of this match. Run it after touching a machine or the Oracle.
`test/doodling.mjs` runs the DOM-free `<script id="core">` block of `games/doodling.html` (Squiggle),
a doodle pad with a squiggle a day: every day's squiggle is the same on every device, stays on its
sheet in both orientations and never knots into a blot, its dots are evenly spaced, the dots a pen
takes in while drawing are the ones still taken after a reload, a sheet round-trips through storage
exactly, and a new day files yesterday's drawing instead of losing it. Run it after touching the
squiggle, the pens, the codec or the pad and sketchbook rules.
`test/whac.mjs` runs the DOM-free `<script id="core">` block of `games/whac.html` (Prickle Patch),
whac-a-mole with hedgehogs: every boop, sting, apple and miss is worth what the rules say, no burrow
ever holds two things or comes up unwarned, the first round meets a lone wasp before it gets busy,
and one-fingered bots with a person's reaction time must score in order of their speed while a
spammer drumming every burrow loses to an average player. Run it after touching the tempo or a price.
`test/blackjack.mjs` runs the DOM-free `<script id="core">` block of `games/blackjack.html`: stacked
shoes check every rule hand by hand (peeks, insurance and even money, splits, split aces, doubles,
surrender, the dealer standing on soft 17), random play over 200,000 rounds must account for every
dollar against a settlement worked out separately, the book must match the published basic
strategy chart cell by cell, and a bot playing it must lose the house edge these rules give. Run it
after touching the core.
`test/blockdrop.mjs` runs the DOM-free `<script id="core">` block of `games/blockdrop.html` (Boogie
Woogie), a falling-block game on modern guideline rules, against references written the other way
round: every turn on thousands of random boards lands where true rotation plus the guideline's
offset tables puts it, every T that locks is judged by a plain three-corner rule, and every point of
thousands of games matches a scorer written in the test (spins, back-to-back, combos, all clears);
bags hold each piece once, gravity and the lock delay's fifteen resets keep time, a save made at any
moment resumes identically, and a careful bot reaches level 15. Its `auto` suite plays the page's own
player (Watch, `<script id="auto">`): every key legal, a short plan per piece, no top-out over hundreds
of pieces, and mostly quads. Run it after touching the core or the player.
`test/last_smile.mjs` runs the DOM-free `<script id="core">` block of `games/emoji_horde_survival.html`
(Last Smile), a horde survival until sunrise: thousands of level-ups chosen at random never offer a
duplicate, a maxed gift or a fifth slot, and offer an evolution exactly when its recipe is complete;
every ring, stream and storm of the night arrives on time, lightning hurts inside its warning ring
only, nothing moves while a card is up, and sunrise cheers every face left. Bots play whole nights:
standing still loses, a careful kiter sees the sunrise, one who picks cards at random still outlasts
the first storm. Run it after touching any number in the core.
`test/number_guess.mjs` runs the DOM-free `<script id="core">` block of `games/number_guess.html`
(Tumbler), guess-the-number as a run of safes paid for in lockpicks: every answer must be true of the
combination, every pick spent and paid exactly, a guess already ruled out refused for free, and a save
carry on identically; the first four safes must always open for a player who halves, certain() must be
true exactly when halving cannot fail, and careful, sloppy and novice bots must reach the stage their
play deserves, in that order. Run it after touching the safe sizes or the picks they bring.
`test/color_guessing_game.mjs` runs the DOM-free `<script id="core">` block of `games/color_guessing_game.html`
(Six Digits), a daily game of mixing hex codes by eye: CIEDE2000 against Sharma's published pairs, every
colour surviving hex to HSL and back, a score that only falls as the difference grows, a daily sheet the
same on every device with five targets spread round the wheel and starts far from them, every word under
every bar true of the mix and every tick where the target sits, stamps that land once and in order, and
careful, sloppy and random bots that score in that order. Run it after touching the core.
`test/obstacle_dodge.mjs` runs the DOM-free `<script id="core">` block of `games/obstacle_dodge.html`
(point & line), a dodge game whose one promise is that you were warned: every distance a hit or a near
miss is judged by against brute force, every shape waiting in the bleed for its full warning without
reaching into the trim, nothing hurting before it has waited, every line keeping a gap the point fits
through, every triangle darting exactly where its line pointed when it locked, a seed being the same
run whatever the player does, and planners with a person's reaction time far outlasting players who
stand still or move without looking. Run it after touching the core.
`test/crazy_eights.mjs` runs the DOM-free `<script id="core">` block of `games/crazy_eights.html`: stacked hands
check every rule (suit, rank, eights naming a suit, drawing only when stuck, a drawn card that fits going straight
down, the pile reshuffled under its top card), the score (eights 50, courts 10, lowest wins past 100), and thousands
of whole matches by the computer players - every move legal, all 52 cards always somewhere, every crossed-out suit on
a portrait true of that hand, a match saved at any moment carrying on move for move, and a random player losing to
them. Run it after touching the core or the players.
`test/time_travel_agency.mjs` runs the DOM-free `<script id="core">` block of `games/time_travel_agency.html`
(Departures), an idle game on a departures board whose every figure comes from that core: a bulk buy costs exactly the
single cars it replaces and MAX never overspends, lines open in order and nothing is sold on credit, one long frame pays
what sixty short ones do, time away pays exactly what the same time on the board would, a save carries on exactly, the
old page's save opens the lines its player reached, and bots with a person's reaction time reach the Big Bang in about
an hour and a quarter with every line arriving in order. Run it after touching any price, fare or trip time.
`test/emoji_match_three.mjs` runs the DOM-free `<script id="core">` block of `games/emoji_match_three.html`
(Moodswing), a match-3 whose page only animates the events its core returns: stacked boards check every match shape
and what it makes, what each special and each pair of specials clears, and how clouds lose their layers; thousands
of random moves keep the board full, every piece in one place and a move always open; every move replayed from its
events alone must end on the core's board, a save carries on move for move, and each level must be about as hard as
the bot-measured `TABLE` in the core says. Run it after touching the core; `levels --full` re-measures every level.
`test/lights_out.mjs` runs the DOM-free `<script id="core">` block of `games/lights_out.html` (Bedtime), Lights Out
on apartment blocks whose one promise is the par it shows: the GF(2) solver must find the fewest presses on every
board brute force can check, in every building outline, and say so when a board cannot be cleared; every level and
a year of nightly blocks must be the same everywhere, clearable, and exactly as long as designed; moons and streaks
count the way the card says. Run it after touching the solver, `spec` or the outlines.
`test/ludo.mjs` runs the DOM-free `<script id="core">` block of `games/ludo.html`, whose page only animates the moves
its core returns: the 52 track squares and four lanes against the drawn board, stacked positions for every rule (a six to
leave the yard, the exact roll home, captures but never on a start or a star, bonus rolls for a six, a capture or a pawn
home, three sixes losing the turn), a thousand whole games in which every pawn is always somewhere legal and two colours
share only safe squares, a save that carries on roll for roll, and a computer player that beats a random mover. Run it
after touching the core.
`test/solitaire.mjs` runs the DOM-free `<script id="core">` block of `games/solitaire.html` (Patience), Klondike whose one
promise is that every deal can be won: the page lists its deals as bit masks of seeds its own solver cleared, and the suite
re-solves a sample and replays each way out move by move. Stacked positions check every rule (alternate colours, kings to
empty columns, suits home from the ace, draw one and three, recycling), thousands of random games keep all 52 cards in
place, a tap is refused only when the card truly has nowhere to go, a hint the page calls sure leads on to a win, and a
table with nothing hidden always finishes itself. Changing the solver or the deal means re-listing the seeds; run it after
touching the core.
`test/yahtzee.mjs` runs the DOM-free `<script id="core">` block of `games/yahtzee.html` (Yacht), Yahtzee on a
yacht's score pad: every box on all 7776 rolls against rules written the other way round, the joker rules for an
extra Yacht, seeded dice that are fair and the same for everyone with kept dice never changing the rest, thousands
of random games that add up, and a Skipper - the rival who plays the same daily dice - that averages over 215 and
always scores the same on the same dice. Run it after touching the core.
`test/missile_command.mjs` runs the DOM-free `<script id="core">` block of `games/missile_command.html` (Lights On),
Missile Command over six harbour cities: a burst catches exactly what is inside its radius and nothing a hair beyond,
a chain links only bursts that touch and pays its n-th catch n times, ten shells a bunker with the nearest answering,
impacts take cities and bunkers, the count at a wave's end pays every shell and standing city and relights one per
10,000; forty seeds of twelve waves send the right number of warheads, each at something still standing, and every
wave ends; and bots with a person's reaction time play on a desktop and a phone sky - one who never fires is gone by
wave 3, a careful one outlasts a sloppy one and gets past wave 6. Run it after touching the core.
`test/stack_tower.mjs` runs the DOM-free `<script id="core">` block of `games/stack_tower.html` (Stack Tower), where
the one promise is that the cut is honest: every drop on thousands of random towers is checked against plain interval
arithmetic (the layer is the overlap, the offcut is the rest of the slab and touches it, nothing spills into the other
axis), a drop within the tolerance snaps exactly and one hair outside it cuts, a run of perfects gives width back and never
past the starting size, a long frame moves the slab as far as sixty short ones, and bots with a person's timing error build
higher in order of their skill. Run it after touching the core or the speed curve.

`test/lanternfall.mjs` runs the DOM-free `<script id="core">` block of `games/webcraft.html` (Lanternfall), a voxel world
whose page only draws what the core returns: a seed makes the same world whatever order chunks load in, the mesh holds
exactly the faces a plain reference counts and every one winds outward from a block into open space, rays land on the
cell a brute-force march finds, bodies never end inside a block at 30 to 120 fps, the day is a bit over half light, the
Murk spawn only in the dark and out of torchlight, burn when they stay in it and never touch a player beside a torch
all night while a player in the dark falls, and a save carries on identically. Run it after touching the core.

`test/reversi.mjs` runs the DOM-free `<script id="core">` block of `games/reversi.html`, whose page only animates the events
its core returns: perft against the published Othello counts, every move and flipped cell against a finder written the other
way round, passes and the end of a game, a record that replays move for move, alpha-beta against plain minimax and the endgame
solver against brute force, and three computer opponents that must be ordered by playing strength and never move illegally.
Run it after touching the core, the evaluation or a level.
`test/nonogram.mjs` runs the DOM-free `<script id="core">` block of `games/nonogram.html` (Tesserae), a nonogram whose one promise is that
every picture can be worked out by logic alone: the line solver against listing every way to lay a clue, every picture finished
by line logic with no guess (and, up to 10x10, found to be the only picture those numbers describe by brute force), a tile where
none belongs cracking while a mark on a tile is refused, strokes, saves that trust nothing, the daily panel, and hints that are
always true and, followed alone, solve every picture with no crack. Run it after touching the core or adding a picture.

`test/shatter_field.mjs` runs the DOM-free `<script id="core">` block of `games/asteroids_3d.html` (Shatter Field), a first-person asteroids game
whose page only draws what the core returns: a bolt touches what its swept path crosses at any frame rate and nothing else, a split sends two pieces
apart carrying the parent's momentum, the red warnings name exactly the rocks that would hit (against a brute-force run), the aim assist never bends a
bolt past its cone, score, chain, hull and field rules, a seed deals the same night to everyone, and bots with a person's reflexes must reach deeper
fields in order of skill while a player who never fires is gone by field 3. Run it after touching the core.

`test/chess.mjs` runs the DOM-free `<script id="core">` block of `games/chess.html`, whose page only animates what its core
returns: perft against published counts, castling and en-passant edge cases, make/unmake and hash consistency over random games,
SAN that parses back to its move, the draw rules, mates found by every opponent, and five opponents that must be ordered by
strength. Run it after touching the core, the evaluation or a level.

`test/checkers.mjs` runs the DOM-free `<script id="core">` block of `games/checkers.html`, whose page only animates the moves
its core returns: perft against the published American-checkers counts, every position of hundreds of random games against a move
generator written the other way round (compulsory jumps, whole chains, a man crowned mid-jump stopping, no piece jumped twice), a record
that replays move for move, the 40-move and threefold-repetition draws, alpha-beta against plain minimax, and three computer opponents
that must be ordered by playing strength and never move illegally. Run it after touching the core, the evaluation or a level.

`test/family_feud.mjs` runs the DOM-free `<script id="core">` block of `games/family_feud.html` (We Asked 100), a survey
game whose promises are that a typed answer is read as a person means it and never as an answer it does not, and that every
survey is fair: every answer and alias in the bank means itself, near-miss spellings and transpositions match while one word of
a two-word answer does not, surveys from the language model are cleaned before they reach a board, the face-off, strikes,
steal and multipliers follow the show's rules on stacked boards, every point of thousands of random matches is accounted for, a
saved match carries on move for move, a day has one board for everyone, and the Hendersons are ordered by skill and beatable.
Run it after touching the bank, the matcher or the rules.

`test/tower_of_hanoi.mjs` runs the DOM-free `<script id="core">` block of `games/tower_of_hanoi.html`, whose two promises nobody can see
from the page: that par is the fewest possible moves (breadth-first search over every position, three to eight discs) and that
Show me, from any position the player has reached, names the first move of a shortest way home. Saves, medals and the
bell for each disc are checked too. Run it after touching the core.

`test/glowtide.mjs` runs the DOM-free `<script id="core">` block of `games/chain_reaction.html` (Glowtide), one tap and a chain of
blooms: a bloom lights exactly what its radius covers (against a reference written the other way round), every ignition is counted
once and in order, every level it deals has a tap that clears the goal while a random tap mostly fails from level 8, a seed deals
the same sea to everyone, lights and stars settle the way the card says, and saves trust nothing (the old page's high score is kept
apart). Run it after touching the spec, the radii or the speeds; `levels` is the one that notices.

`test/catch_circle.mjs` runs the DOM-free `<script id="core">` block of `games/catchcircle.html` (Catch Circle), a tap game whose
promise is that a catch is judged honestly: the disc under the finger wins (against brute force), nothing leaves the field at any frame rate,
an empty ring costs a life while a black disc costs one only if touched, points follow size and the chain multiplier, a seed is the same run,
and bots with a person's pace rank careful above random above idle. Run it after touching the core.

`test/void_runner.mjs` runs the DOM-free `<script id="core">` block of `games/void_runner.html` (Void Runner), an endless
runner whose one promise is that you were given room: every spike, beam, gap and wall the generator deals must be clearable
at the speed it arrives at by a player who acts anywhere inside the window the picture shows - bots acting as early as fair,
as late as fair and at random must all pass 1,800 m on forty seeds - a seed deals the same run to everyone, a press moves the
runner in the frame it is made at any frame rate, points are what the HUD says, and a quick bot outruns a slow one outruns a
button-masher outruns one standing still. Ledges (the high road) must be landable from below, droppable at the far end and never trap
a spike, a full chain earns a shield that smashes exactly one hazard and never saves a fall, and sectors announce once and pay once.
The fairness bots run with the shield off (`noShield`) so a mistake is never forgiven behind the test's back. Run it after touching the
physics, `minStart`, a ledge or a hazard's size.

`test/void.mjs` runs the DOM-free `<script id="core">` block of `games/void.html` (VOID), a black-hole game on one endless plane whose
promises nobody can see from the page: a street is the same street whichever order its cells are asked for, nothing within five sizes of
anything else overlaps (a country, a continent, a glacier or a storm is ground and carries things instead), vehicles stand in the lanes of roads, benches and trees
along footpaths and houses on lots, and the start is clear of every road tier; a thing
falls only if it fits (and never one that does not), the hole grows by exactly the area it ate, the clock pays for big mouthfuls and new
sizes, a bite announces exactly what it has just made swallowable, saves trust nothing; at every size, anywhere, something fits within
reach and something bigger is in sight, and bots with a person's reaction time must be paid in order of their skill (a sloppy one leaves
the first chapter, a casual one reaches the city and the world in three to five minutes, a good one the cosmos, nobody is spared by the clock
for ever). The `page` suite plays the real page in Chromium on a laptop, a phone and with reduced motion, with a real touch drag, and checks that every thing standing
on the screen, up to twelve hole radii, is drawn at every size and wherever the hole is. Run it after
touching a number in the core (`TUNE`), a kind in the catalogue or the page.

`test/backgammon.mjs` runs the DOM-free `<script id="core">` block of `games/backgammon.html`, a board game whose rules have more corners than they look: a second move generator written the other way round (own-side coordinates, every dice order) must agree with the core on every roll of thousands of positions, so the duty to play as many dice as possible, the larger die when only one fits, the bar before anything else and bearing off with a higher die only from the rearmost point are all judged by something that does not share the core's code. Gammons and backgammons score 2 and 3, undo restores a position exactly, a save carries on dice for dice and refuses forged ones, and the computer only ever plays legal moves and is ordered hard, medium, easy, random by playing strength. Run it after touching the core or the evaluation.

`test/8-ball.mjs` runs the DOM-free `<script id="core">` block of `games/8-ball.html`: ball physics, the eight-ball referee and the house players. A rolling ball must come to rest, stun, draw and follow must behave, a collision never makes energy, every break must open the rack, and the aim guide must name the ball the cue ball really meets and send the object ball where it really goes. The referee is checked shot by shot, and the house players are played against each other, ordered by strength, with their fouls counted by cause. Run it after touching the physics constants, the contact solver, the rules or the planner.

`test/two_truths.mjs` runs the DOM-free `<script id="core">` block of `games/two_truths_one_lie.html`, whose one
promise is that a lie can only be found by knowing: the bank of 60 cases is two truths, one lie and a correction each, the lie
lands on each place equally often and is not the longest or shortest statement more often than chance allows, a run climbs
1-1-1-2-2-2-2-3-3-3 and spreads across files, a seed (and a date) is the same run for everyone, cases already seen are dealt last,
saves trust nothing, and what a language model sends back is refused unless it is two truths, one lie and a correction. Run it
after touching `BANK` (every new lie must be about as long as its truths) or the dealing.

`test/fling.mjs` runs the DOM-free `<script id="core">` and `<script id="levels">` blocks of `games/fling.html` (Fling), a slingshot
physics game whose promises are that a level stands until the first bird, that every level can be won, and that the dots show where
the bird goes: stacks stand and sleep, every level is free of overlaps and holds still for six seconds, a throw is the same throw
every time (and a clone carries on move for move), pull, power, abilities, kegs and the score are checked against what the events
paid, the aim dots follow a real flight, and a bot that tries a grid of pulls on a copy of the world must win and earn two stars on
five levels (`bots --all`: all twenty, about three minutes). The `page` suite loads the real page in Chromium on a desktop and a
phone: no console errors through a pointer pull-and-release, and the old page's saved stars carry over. Run it after touching the
physics, a level or a number in the core.

`test/hot_seat.mjs` runs the DOM-free `<script id="core">` block of `games/who_wants_to_be_a_millionaire.html` (Hot Seat), a
fifteen-rung quiz whose promises are money and fairness: a safe rung really is safe and a walk or a miss pays exactly what the ladder
says at every rung, a run holds three questions a tier from easy to hard and repeats nothing while fresh ones remain, a seed is the
same night for everyone, 50:50 never removes the right answer, the room and the friend are right as often as a tier deserves, a
question written by the language model reaches a board only when it is clean and only in a slot not yet reached, a topic the player types is cleaned before the model sees it and a full night about it fills every slot in tier order, and a saved night
carries on move for move. Bots with a person's knowledge must be paid in order of it. Run it after touching the core or the bank.

`test/death_by_ai.mjs` runs the DOM-free `<script id="core">` block of `games/death_by_ai.html`, a theatre of seven deadly
predicaments judged by a language model whose word the page never takes blindly: every scenario's example plan must
survive the offline rules judge (the fallback when no model answers) and every trap word must kill, authored bad plans and a
random-words bot must not get through, a player's text can never act as instructions or write its own ending (injections are
dead whatever the model says), whatever a model returns is cleaned or refused, a day is one evening for everyone and a
streak counts the way the card says. Run it after touching a scenario, the judge or the prompt.

`test/qix.mjs` runs the DOM-free `<script id="core">` block of `games/qix.html` (QIX), where a claim must be honest: every
closing of a stake is checked against a flood fill written separately in the test (what the Qix cannot reach is claimed, and
nothing else), the stake, head, rim, Qix and Sparx stay consistent over thousands of random frames, the line is lost only to a
Qix that really touches it or a fuse that really reaches the player, a stake can be walked back to leave the board exactly as it
was, a seed is the same night for everyone at any frame rate, and bots must be ordered by skill. Run it after touching the core.

`test/simon_says.mjs` runs the DOM-free `<script id="core">` block of `games/simon_says.html` (Simon Says), whose promise is that the sequence is honest: a seed is the same sequence for everyone, a longer one only ever adds to the end of a shorter one, no pad comes up four times running, a press is judged against exactly the pad that was shown, the tempo tightens but never past what a person can follow, saves trust nothing and daily streaks count the way the card says, and bots with a longer memory score higher. Run it after touching the core.

`test/word_rain.mjs` runs the DOM-free `<script id="core">` block of `games/word_rain.html` (Word Rain), a typing incremental: nights of
falling words pay lumen, a constellation of 21 upgrades spends it, helpers type beside the player, and a Dawn lays the upgrades down
for stars. Its promises are that a first letter always picks out one word, that every number on screen is what the rules say, and that
the game cannot be solved by leaving it alone. Every wave on every seed spawns what its spec says and never two live words with the same
first letter; scoring and the multiplier against a separate tally; every lever (wick, rhythm, mercy, bell, gutters, roofs, mend, frost,
blast against brute force, thunder, gilded, charm) moves exactly the number it names; the upgrade tree has real prices, real
requirements and no cycles, and a save that lies is clamped; helpers type at their stated speed, take only what their role says, never
touch frost, blast, thunder, gilded or charm words or the player's own word, and a maxed town with nobody typing still falls before the
first Dawn's depth while a typist beside it goes far beyond, and a fully built town with every ceiling raised still cannot be played for ever; districts, bursts, a seed that deals the same storm at 30 and 120 fps; time
away pays only with helpers, never past the night shift's hours, and a small share of an hour of play; `ladder` plays bots at real typing speeds (the CHI 2018 study of 136 million keystrokes: average 40 to 52 wpm, the fastest 5 % above 80) and wants a 25 wpm night to end in under three and a half minutes in wave 3 to 7, an average typist beaten by wave 7 to 10 inside five minutes, a 100 wpm typist beaten by wave 14, the first wave paying for the first star, and a handful of early stars buying two more waves; and `career` plays the whole game
with a person-paced bot (it buys the cheapest star, starts three waves under its best, ends each night after ten minutes) and wants the
first Dawn at about an hour, later eras no shorter, faster typists sooner but a slow one not shut out. `page` (Playwright's Chromium,
skipped without it) plays a first night with real keys, buys stars, banks a paused night once, greets a Dawn, pays a night away, migrates
the old page's gold and bests, clamps a lying save, erases on Start over, and taps a night out on a phone. Run it after touching the
bank, a wave number, a price, a lever or the page.

`test/emoji_horde.mjs` runs the DOM-free `<script id="core">` block of `games/emoji_horde.html` (Emoji Horde), an incremental in which a
heart beats at the middle of the screen and crowds of bad moods close in. Its promises are that every number is what the rules say and
that the pace is real: a ring hits each face once and in ring order, and a face just inside the reach is hit while one just outside is
not; love gained equals love owed to the dead; a price is paid exactly and refused when short; cards appear at half price; a heartbreak
drops two waves and keeps the love; a Mend (wave 25 and up) adds its seams and takes the rest; time away pays share x rate, capped at
eight hours; saves trust nothing (hostile numbers, a forged cupid count, the old roguelike's progress); a wide screen starts the crowd
further out but it arrives as fast; and bots with a person's habits show that watching goes nowhere, the first boss comes after several
minutes and the first Mend after a quarter to forty minutes of play. The twelve-skill tree (`skills`) is checked for prices, order and
that each skill does what its card says, and `pressure` for the promise that a heart can lose: faces that are hit again and again stop
being shoved, a wave that drags on turns restless, surges, ghosts and a heart that only shoves still falls. `rush` covers calling the next
wave in early: only from wave 6, only with a healthy heart in a live wave and never into or during a boss wave; each face keeps the
strength of its own wave and pays 40% more per wave rushed; a break counts from the wave reached. `wall` plays a rushing, skill-buying bot for an hour: it is past wave 25 in twenty minutes but gains no more than 22 waves in the second half hour and ten in the last quarter, and a bot that mends when stalled gets further. `keeps` covers the ten keepsakes offered after every tantrum: three different ones, one taken, none twice, each doing exactly what its card says (a Spark bursts one kill in eight and never starts another), saves that cannot invent one and a Mend that gives them back. The `page` suite loads the real page in
Chromium on a phone and a desktop (title, Begin, a tap, a purchase, every settings switch and the volume slider remembered, the skill
tree, a swipe through a face, Rush, a reload that says welcome back, reduced motion, a hostile save). Run it after touching a price, a
wave number, a species, a skill or the page.

`test/artillery.mjs` runs the DOM-free `<script id="core">` block of `games/artillery.html` (Artillery), a tank duel whose page only
draws what the core returns: a shell lands where plain ballistics put it at any wind, a blast only lowers ground and hurts by
distance, every hill the generator deals can be shot across with a tank on level ground at either end, a match counts to three and
alternates the shooter, and the computer starts wide, closes in as it walks a shot in and beats a player who aims blindly. Run it
after touching the core or a constant.

`test/rubiks_cube.mjs` runs the DOM-free `<script id="core">` block of `games/rubiks_cube.html`, a cube whose promises are the ones
nobody can see from the page: every turn of faces, slices and half turns against a second simulator that rotates sticker centres with real
cosines (and the published orders, R U = 105 and R U2 D' B D' = 1260), a scramble that is the same for a seed everywhere, never already
solved and, on Easy, never within three turns of solved, a way home (the hint) that really leads home, saves that refuse anything forged,
and the drag geometry: whatever the view, the layer under the finger turns the way the finger moves (against a brute-force search for the
axis). The `page` suite plays a real run in Chromium on a desktop and a phone, a reload mid-run, and the old page's saved bests. Run it after
touching the core or the page's input.

`test/interactive_buddy.mjs` runs the DOM-free `<script id="core">` block of `games/interactive_buddy.html` (Interactive Buddy), a
ragdoll toy with no win state whose promises are the ones nobody can see from the page: thirteen particles that never
stretch, leave the room or hum at rest, a slide that stops, ten tools that do what their pictures say (a bomb pushes away
from itself and not beyond its reach, a rocket burns out, an anvil only hurts what it lands on, the Tesla shakes and never
launches), a best height that is the true peak and ignores a dropped-in buddy or one merely lifted and let go, saves that
trust nothing, and an economy where variety pays, spamming one tool does not, and nothing pays for doing nothing. Bots with
a person's pace buy their first toy inside a minute and all ten inside a sitting. Run it after touching any force, price or payout.

`test/color_flood.mjs` runs the DOM-free `<script id="core">` block of `games/color_flood.html` (Color Flood), a flood-fill puzzle whose
promises are that a move swallows exactly what the rules say and that par is a number someone reached: every move on hundreds of random
boards against a slow fixpoint reference (and its rings against a breadth-first order), undo restoring everything, a seed dealing the same
board with every ink present and never solved at the start, the region-graph lower bound never above the optimum and the exact search
equal to breadth-first search over every position on small boards, the beam search always finishing legally, the forty levels each replaying
their stored solution in exactly par moves (par climbing from 3 to 25, tier on tier), hints that always finish the board, bots (the biggest
bite, a random legal ink) that must be ordered by skill, a daily board that is one board for everyone, saves and the old page's bests that
trust nothing, and share lines that give nothing of the board away. Its `page` suite plays levels on a desktop and a phone in Chromium
(press, tap, undo, keys, reduced motion, a lying save, the old page's data, a shared board and the daily board solved in the worker).
Changing the dealer (`CLUSTER`, `deal`) changes every board: re-generate `VARIANT`, `PAR` and `SOL` in the core. Run it after touching the core.

`test/alphabet.mjs` runs the DOM-free `<script id="core">` block of `games/alphabet.html` (Alphabet Typing Speed), type A to Z against the clock,
whose promises are that the clock is the keys' own and that a board is fair: a run starts on the first right key and stops on the last,
a wrong key costs only the time spent finding the right one and is counted as a slip, splits add up to the time; a Daily board is the same
for everyone on a date, a permutation, never runs on to the next letter of the alphabet and keeps its finger travel on the keyboard the page draws
within a band of the mean (so no day is a lucky one) over three years of dates; the ghost glides at the pace of the best run; every rank
starts exactly where it says on every board and typist bots of four skills land spread across the ladder in order; saves trust nothing (a ghost
that goes backwards or does not end at the time is dropped, a best is replaced only by a faster run, streaks count across month, leap-year and
new-year ends), the history of every finished run (kept newest-last, trimmed, cleaned, with the last ten against the ten before and a best-so-far line that only falls) is what the History view and the results chart draw, and the old page's bests, ghosts, attempts and mute choice carry over. Its `page` suite plays Chromium on a desktop and a phone (real keys,
real taps, Escape, Enter, no scroll, a lying save, no console errors). Run it after touching the core, a threshold or the input handling.

`test/tic_tac_toe.mjs` runs the DOM-free `<script id="core">` block of `games/tic_tac_toe_mp.html` (Margins), where two phones replay one
record string and must agree on the board and the score: the whole classic game tree against a win check written the other way round
(255,168 games, the published counts), the Vanishing rule (three marks each, the oldest goes before the new one is judged), what
`canAppend` lets either phone write on whose turn, and a computer that takes every win in one, blocks every loss in one, never loses a
classic game at full strength and is beaten now and then by a careful player. Run it after touching the core.

`test/fugue.mjs` runs the DOM-free `<script id="core">` block of `games/flappy_bird.html` (Fugue), a Flappy Bird whose one promise is that a death
is the player's own: the same flight at 30, 60 and 120 fps, a hitbox checked against a reference that samples the drawn pipe geometry, and every
course a seed deals flown by an exhaustive search over flap and no flap (so a way through exists on every seed, with slack for a fatter bird and
slower decisions). The course is also a tune - heights are rows of a pentatonic scale, every eighth gap lands on the tonic, later voices repeat the
melody a few pipes late - and the suite checks that the page plays exactly the notes the core names. Bots with human timing noise must be paid in
order of their steadiness. The `page` suite plays the real page in Chromium on a desktop and a phone (tap, pause, the card, retry, shared and daily
courses, a lying save, blocked storage, reduced motion). Run it after touching the core, a constant or the page's input.

`test/suika.mjs` runs the DOM-free `<script id="core">` block of `games/suika.html` (Suika), fruit in a glass jar: a seed drops the
same fruit for everyone, no fruit leaves the jar or sinks into another, a jar left alone comes to rest and a fruit pushed along the
floor stops, crowded drops never launch fruit, every merge makes exactly the next fruit (two watermelons leave) and every point is a
merge, the jar overflows only once a landed fruit has sat over the line for the full countdown, saves trust nothing, each of the old
page's skin bests lands in the jar it became (the five labels share one core), and a careful bot outscores a random one. Run it after touching the physics or a size.

`test/procession.mjs` runs the rules block of `games/procession.html` (between `// == core` and `// == end core ==`), a deck-builder
whose deck is never shuffled. The page's promises are that the line comes back exactly as shown, that the signs and the
hatched part of the health bar are what the enemy really does, that the number printed on a card is the number it deals,
and that a seed or a saved fight always plays the same. `balance` is a coarse guard: a simple player who blocks real blows and
otherwise attacks clears act one in most runs, and standing still loses. After changing a card or an enemy, run it again.

`test/regatta.mjs` runs the DOM-free `<script id="core">` block of `games/typing_game.html` (Regatta), a typing race whose numbers
must be true: a wrong key never moves the boat, wpm, accuracy and place follow exactly from the keys and the clock, every rival rows
at its stated pace and finishes when the result says, a typist at their rating places mid-pack in a close race, the ladder follows a
rower up and down, the log keeps its last 200 races in order with a best-so-far line that never falls and the last ten against the
ten before, the old page's runs are carried in without counting as races, every passage uses only keys every keyboard has, and saves
trust nothing. Run it after touching the core.

`test/fathom.mjs` runs the DOM-free `<script id="core">` block of `games/fathom.html` (Fathom), a typing dive on an engraved chart: live
specimens never share a first letter, a letter goes only to the name it can belong to, every fathom is paid by a finished name at the
chain's rate, hull and flares count the way the HUD shows, a seed is the same dive, every specimen takes the same time to reach the bell
from any bearing on any screen (a desktop, a phone, a phone with its keyboard up), and typist bots from 20 to 95 wpm sink deeper in order
of speed (an average typist reaches the midnight zone but not the hadal). Run it after touching the word list, `tempo`, `reach` or a kind.

`test/fishing.mjs` runs the DOM-free `<script id="core">` block of `games/fishing.html` (Saltline), float fishing in a bay
from dawn to night: every species lives inside the water and turns up at each hour it claims, every hour stocks several depths,
a strike on the plunge hooks while one on a nibble spooks and a late one misses, each bite stays open exactly its species' window,
a careful angler lands the biggest of every species inside a minute while one who reels through every run snaps the strong ones
and one who never reels loses them to slack, a leaping fish held through its leap throws the hook, a person-paced bot gets its first
bite inside half a minute, a seed and the same inputs replay exactly, saves trust nothing and the old page's (PLUMB) log carries
over where its species live here too. The `shop` and `hour` suites cover the quay: tackle bought in order and never on credit, the
line deciding how deep a cast goes and deep fish rising little for a short one, the starter rod unable to hold a tuna, orders that pay
exactly what they say, legends that come only to an angler with the tackle, the bait and some catches of their kin, and a
person-paced bot that buys its first tackle inside four minutes, most of it inside 75 and never goes long without a new species or
new tackle. Run it after touching `SPECIES`, `TUNE`, `GEAR`, `VAL` or the fight.

`test/pong.mjs` runs the DOM-free `<script id="core">` block of `games/pong.html` (Pong), table tennis seen from above against a
ladder of eight club players: a bat waiting where the ball arrives always hits it and one a blade away never does, at 30 to 144 fps
and at full rally speed; where the ball meets the blade sets the angle, each hit speeds the rally up to a ceiling, and only a moving
bat curves the ball; the CPU's prediction lands where the ball really crosses; serve order, two clear and every point of whole
machine matches against references written the other way round; a seed is one match; and bots with a person's reaction time find
the rungs harder in order while an expert can still beat the champion. Run it after touching the core or a rival's numbers.

`test/animals.mjs` runs the DOM-free `<script id="core">` block of `games/animals.html` (Dusk), a game for cats, who cannot report a bug:
prey that are out on the field stay on it at 30 to 144 fps and on four screen shapes and never move faster than their kind can, a paw within
reach (measured to the body, not a point) is a catch and one a pixel beyond is not, a prey in the grass cannot be caught but a paw on the grass
flushes it, a near miss sends it further from the paw even in a corner, prey grow bold when nobody plays and shy again when a paw comes back,
every hunt ends and ends on a catch for a cat still playing, cat bots catch in order of keenness (a lazy one still catches several in three
minutes, random paws far fewer than aimed ones), all three never sends the same prey three times running, and the ledger of nights trusts
nothing it reads. Run it after touching the core.

`test/ball_bouncing.mjs` runs the DOM-free `<script id="core">` block of `games/ball_bouncing.html` (Kemari), keepie-uppie
whose promises are timing and fairness: a free flight is the same at any frame rate, no kick at any tempo on any screen shape sends the
ball above the court or out of it and a low kick always leaves time to kick again, a tap touches the ball exactly within its reach (a
thumb's reaching further, and from below), a ball is kicked only once it is falling and below its kicking height so drumming on it earns
nothing, the side you touch sends it the other way and the middle sends it straight up, seasons turn every 25 kicks and years every 100,
a dropped ball rolls to a stop, the wind of autumn and winter never stops a careful player getting through the year, and players with a
person's reaction time and timing error are paid in order of their care. Saves trust nothing, and the replaced page's paddle score is
kept but never made a best. Run it after touching `TUNE` or the kick.

`test/frogger.mjs` runs the DOM-free `<script id="core">` block of `games/frogger.html` (Frog Crossing), a Frogger whose page
only draws what the core returns: every lane is a pure function of the clock (the same night for everyone, nothing wrapping on
screen, no two things overlapping, every road gap wide enough to stand in), a hit is a real overlap against a check written
separately, a log carries the frog to a millionth of a cell and the edge sweeps it away the moment its centre leaves, a rider
drowns exactly while its copper turtle is under and the bubbles show first, an inlet saves and the bank or a taken pad kills,
the score, clock, lives and nights follow the rules, the same presses give the same game at 30, 60 and 120 fps, and a
breadth-first search over the real core reaches all five inlets on every night from 1 to 12 deciding only five times a second.
Run it after touching a lane, a speed or a rule.

`test/describing_words.mjs` runs the DOM-free `<script id="core">` block of `tools/descriptocraft.html` (Describing Words)
against the word list it loads, `data/describing_words.txt` and `_more.txt`: both files read the same through a second decoder
written from the format notes, what is typed is understood the way a person means it (plurals, phrases whose head is the last noun,
accents, stray punctuation, words that are both noun and adjective), known nouns list the words books really use with them and
known adjectives their synonyms but never their opposites, filters only ever remove words, a typo suggests the word that was meant,
the old page's favourites come across while two other tools' entries under the same key do not, and saves and links cannot be
forged. The list itself is built by `util/describing_words/` (fetch.sh, build.py, inline.mjs) from Google Books' syntactic
n-grams, WordNet, Moby, VADER and wordfreq; run the suite after rebuilding it or touching the core.

`test/quotosaurus.mjs` runs the DOM-free `<script id="core">` block of `tools/quotosaurus.html` (AI Quote Generator), where a
language model writes the quotes and everything around it is promised: only the tidied topic and name are sent, as data the
model is told not to obey; a reply is shown only when it holds real quotes (refusals, JSON debris, a trailing attribution,
duplicates and run-ons are dropped); copied text, the image and a link all say the quote is imagined and a link never carries
the topic; a list of names or an overlong one is refused at the field; saves trust nothing, and the old page's saves move out
of `savedQuotes`, which it shared with the Daily Quote Generator, leaving that page's strings in place. The `page` suite plays
the real page in Chromium on a desktop and a phone against canned replies (no network): example, write, tone, choose, copy, link,
image, keep, undo, reload, a shared link, failure, cancel, migration and blocked storage. The site's proxy only answers pages
served from www.gptgames.dev, so trying the page against the real model locally needs the requests relayed. Run it after
touching the core, the prompt or the page.

`test/daily_quote.mjs` runs the DOM-free `<script id="core">` block of `tools/daily_quote_generator.html` (Quote of the Day),
whose one promise is that a quote it shows as a quotation is one. The bank is written by `util/quotes/verify.py`, which downloads
each source from Project Gutenberg and keeps a remembered quote only when its words are a run of the book's words, replacing memory's
wording with the book's (it dropped "My life has been full of terrible misfortunes" from Montaigne and "I prayed for twenty years" from
Douglass, among others); the suite checks the bank against the checksum the script writes, so a quote edited by hand in the page fails.
It also checks that the quote of the day is the same for everyone on a date, runs through a topic's every quote before one repeats,
never shows one author two days running and turns at local midnight in every time zone; that a typed name finds the author meant
(aliases, accents, typos) and never a different one; that the AI writer is asked for original lines only and what it returns is
cleaned, labelled and never credited to a person; and that saved quotes, including the old page's `savedQuotes` and `quoteHistory`,
cannot be forged. To add quotes, edit `util/quotes/candidates.txt` and run `python util/quotes/verify.py`, then the suite.

`test/grammar_check.mjs` runs the DOM-free `<script id="core">` block of `tools/grammar_check.html` (Grammar Checker). The page
checks text in the browser with Harper (an open-source rule checker, WebAssembly from jsDelivr) and sends text out only when the
person asks for the AI proofread. The suite checks what the page adds around Harper: which marks are shown (names and words with
non-English letters are not misspellings, a few confusions Harper misses are caught), that a fix changes exactly its words and every
other mark stays on its own word in any order, that the AI request carries the text only as JSON data, that an AI reply is shown only
as small located fixes (a rewrite, an answer or an obeyed injection is refused) whose sum is exactly the model's text, and that the
old page's `grammarProText` survives. Its `harper` suite runs the real checker (`npm i --no-save harper.js@2.10.0`). Run it after
touching the core or bumping Harper.

`test/ai_text_naturalizer.mjs` runs the DOM-free `<script id="core">` block of `tools/ai_text_naturalizer.html` (AI Text
Humanizer), where a language model rewrites the text and everything around it is promised: the stock-phrase check marks what
its list names and never part of another word, only the text and the settings are sent, as data the model is told not to obey,
a reply is shown only when it is a rewrite (refusals, an unchanged text, a cut-off reply are refused), the marked changes
rebuild the rewrite exactly, and saves - including the old page's `inputText`, `outputText`, `darkMode` and `preset_<name>`
keys - trust nothing. The `page` suite plays the page in Chromium on a desktop and a phone against canned replies. Run it
after touching the core, the prompt or the page.

`test/verbose_o_matic.mjs` (`npm run test:verbose`) runs the DOM-free `<script id="core">` block of `tools/verbose_o_matic.html`
(Verbose-O-Matic, text overcomplicator), where a language model writes the rewrite and everything around it is promised: empty,
wordless and over-long input is refused in plain words (the limit counts characters as people see them), only the text and the
settings are sent, as JSON data the model is told not to obey, a reply is shown only when it is a rewrite (refusals in English
and German, an unchanged text and a cut-off reply are refused), the before/after word counts and the "N× the words" figure are
right, every example has its ready rewrite, and saves trust nothing. The `page` suite starts its own server and plays the page in
Chromium on a desktop and a phone against canned replies: the worked example on arrival with no request, the new-text, failed,
cancelled and too-long states, versions, reload, undo and getting the person's own text back after an example replaced it. Run it after touching the core, the prompt or the page.

`test/code_case_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/code_case_converter.html` (Case
Converter), whose promise is that it finds the words a person sees: XMLHttpRequest is xml, http, request, IDs and URLs stay
one word, user's is user, accents and decomposed letters survive, and each identifier style joins them its own way and is
stable when converted back; Title Case follows Chicago (small words lower except first, last and after a colon; NASA,
iPhone and user_id kept), Sentence case capitalises after . ! ? and at each line, text styles change letter case and nothing
else, a megabyte converts in well under a second, and the old page's `conversionHistory` is cleaned before it is shown.
Run it after touching the core.

`test/game_challenge.mjs` runs the DOM-free `<script id="core">` block of `tools/ai_game_challenge_generator.html`, where a language
model writes the challenge and everything around it is promised: input is read the way people type it (stray spaces, quotes, a decimal
comma, 0 to 100 clamped), the instant offline draft is the same for the same settings and always a whole challenge with no placeholder
left, only the game name and the settings are sent and as JSON data the model is told not to obey, a reply is shown only when it is a
challenge (refusals, HTML, debris and a cut-off reply are refused) and always as text, old `?challenge=` links still open with their
HTML gone, and the old page's `challengeHistory` is carried over without its stored HTML. The `page` suite plays the page in Chromium on a
desktop and a phone against canned replies. Run it after touching the core, the prompt or the page.

`test/opposite_finder.mjs` runs the DOM-free `<script id="core">` block of `tools/opposite_finder.html` (Opposite Word
Finder) against the data it loads, `data/opposites.json`, which `util/opposites/build.py` makes from Princeton WordNet 3.0
(every synset with an antonym, the satellite adjectives around it, tagged sense counts, the irregular forms, and a Bloom
filter of every WordNet word). Its promises: textbook pairs come out on the headline, a word's rare sense never does (cat
the verb means to vomit), plurals, -er, -ing and irregular forms find their base, a word with no opposite (dog) is told
apart from a typo (hapy, shown as happy), numbers get none, every pair in the data is recorded both ways, the optional AI
request carries the text only as JSON data and its reply is cleaned, and the old page's history survives while markup in
it stays text. Its `languages` suite covers the nine other languages in `data/opposites/<code>.json`, which the same
script makes from the Open Multilingual Wordnet 1.4 (French, Spanish, Italian, Portuguese, Polish, Finnish, Catalan,
Romanian, Japanese; each tied to WordNet 3.0 synsets, loaded only when chosen): textbook pairs in each, no word its own
opposite, and every synset one the English data has. Run it after rebuilding the data or touching the core.

`test/synonym_finder.mjs` runs the DOM-free `<script id="core">` block of `tools/synonym_finder.html` (Synonym Finder) against
the data it loads, `data/synonyms.txt` (the 7,000 commonest headwords) and `data/synonyms_more.txt` (the rest), which
`util/synonyms/` makes: `wiktionary.py`, then `build.py` (Open English WordNet 2024 for the meanings, Wiktionary and the Moby
Thesaurus for more synonyms, word vectors only to sort them), then `seed.mjs`, which puts the example's entry into the page.
Its promises: textbook synonyms under the right meaning, never the word itself, its opposite or a slur; a word found however it
is typed; every synonym in the form the word had (running -> sprinting, children -> kids, gave up -> quit), and a or an and the
capitals set right in the sentence; in a sentence, the part of speech and whether the verb takes an object decide which meaning
leads; the AI request goes out only on Ask and as JSON data. The `browser` suite plays the page on a phone and a desk. Run it
after rebuilding the data or touching the page. The spelling rules live twice, in `rule()` of the core and of `build.py`: change both.

`test/text_shadow.mjs` runs the DOM-free `<script id="core">` block of `tools/text_shadow_generator.html` (CSS Text
Shadow Generator), whose CSS box is both its output and an input for any text-shadow a person pastes: colours against
CSS Color 4 (hex, rgb/hsl in both syntaxes, named), what people paste (a whole rule, comments, !important, pt and em,
colour first or last, none) read and every mistake named by shadow number, everything it prints read back unchanged,
the old page's `textShadowApp*` keys loaded and corrupt ones survived, links that never carry the text, and a `browser`
suite in which Chromium's own computed style must agree with the core on printed and pasted values. Run it after
touching the core.

`test/css_gradient.mjs` runs the DOM-free `<script id="core">` block of `tools/css_gradient_generator.html`, whose promise is
that the CSS it prints draws the gradient on screen and that a pasted gradient is read the way a browser reads it: colours against
CSS Color 4 (hex, rgb/hsl in both syntaxes, hwb, names), Oklab against the spec's values, interpolation premultiplied with missing
hues and the shorter way round, stop positions fixed up as CSS Images 3 says, directions, prefixed `-webkit-` gradients, radial
and conic preludes, errors that name the bad part, the old page's printed CSS read back unchanged in meaning, and an sRGB
fallback that stays within a just-noticeable difference of the real Oklab or OKLCH blend. Its `browser` suite has Chromium draw
what was pasted and what the page prints and wants the same pixels. Run it after touching the core.

`test/css_keyframes.mjs` runs the DOM-free `<script id="core">` block of `tools/css_keyframe_editor.html`, whose document is the CSS text itself:
pasted CSS read as a browser reads it (blocks that add up, a timing function that counts for its own block only, prefixes, `!important`, shorthand
and long form, custom properties), changes that touch only the part that was changed, values between two keyframes, links of the page before.
Its `same` suite is the one that matters: Chromium draws what was pasted and what the page writes from it, as CSS and as JavaScript, at nine moments of
the animation, and both must agree; `--css=file.css` judges every animation of another stylesheet. `page` does what a visitor does. Run it after
touching the page.

`test/tip_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/tip_calculator.html` against figures worked
out by hand in whole cents: a tip that is the percentage rounded half up to the cent (1.005 is 1.01, not 1.00), shares that
differ by one cent at most and add up to the total, the two round-up modes, tip before tax, currencies with no or three
decimals, and what people paste for money (currency signs and codes, decimal commas, thousands separators either way, other
digit scripts, exponents refused). A seeded sweep of 20,000 bills checks the promises hold everywhere. Run it after touching the core.

`test/bmi_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/bmi_calculator.html` against its sources:
WHO's adult cut-offs (and the lower ones WHO 2004 and NICE give for Asian, Black and Middle Eastern backgrounds) at every
boundary, a shown BMI and its category that always agree, a healthy range whose every weight is healthy and is not 0.1 kg too
narrow, and for ages 2 to 19 the percentile curves CDC publishes beside its LMS table reproduced from L, M and S alone. It also
reads what people type (decimal commas, units, feet and inches, stone) and the old page's `bmiData`. Run it after touching the core.

`test/workout_rep_counter.mjs` runs the DOM-free `<script id="core">` block of `tools/workout_rep_counter.html`. It promises a
count nobody has to check: totals derived from the log and never drifting (a lowered count lowers the total, 1,000 sets add up
exactly), the target chime once on the way up, no empty set logged, rest that +30 s really extends, per-exercise set numbers and
the "done" state; the settings parsers on what people type ("12 reps", "12,0", "1:30", "1,5 min", thousands separators, empty,
negative, huge); voice transcripts interim and final (number words to 999, "next set" finishing one set, repeated words each
counting, "to"/"for" read as numbers only when said alone); joint angles against hand-computed geometry and the camera's
hysteresis tracker (no reps while standing half-way, none from frames where the body is lost, none before the start position);
and the copied summary and CSV (quoting, formula injection). Run it after touching the core.

`test/sleep_cycle_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/sleep_cycle_calculator.html` in a fixed
time zone against times worked out by hand from the rule (bedtime = wake-up time minus whole cycles minus the time to fall asleep;
alarm = bedtime plus both): the old page's samples where it was right, a bedtime after midnight read as tonight, the nap that is
still possible when every bedtime has passed, both DST nights in Berlin and New York (real minutes asleep, not wall-clock ones),
what people type for a time ("7am", "19.30", "0730", "noon", other digit scripts), errors that name what was wrong, the old
`sleepCalcPrefs`, links, and a seeded sweep of 20,000 nights. Run it after touching the core.

`test/running_pace_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/running_pace_calculator.html` against
values worked out from the definitions (1 mile = 1609.344 m, marathon 42.195 km, Riegel's T2 = T1 x (D2/D1)^1.06): pace, finish
time and distance both ways, race predictions, training paces, splits that always add up to the finish time (a seeded sweep of
2,000 runs), and what runners type (race names, "21,1", "1h52m07s", "8:45 /mi", "12 km/h", "3:30" for a marathon read as h:mm).
Run it after touching the core.

`test/animal_age_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/animal_age_calculator.html` against the
published charts: every row of the AVMA dog chart for all four sizes (as the AKC prints it) and every row of International Cat Care's
cat chart, kitten months included, with interpolation between rows and the last step carried on past them. Species with no vet chart
must hit their three anchors (maturity = 15, typical lifespan = 80, oldest on record = 122) and refuse ages past the record; every map
must be the exact inverse of "your age as an animal". Dog life stages follow AAHA 2019 (senior for the last quarter of a typical
lifespan for the size: 15, 13, 11, 9 years); cat stages are International Cat Care's. It also reads what people type (decimal commas, units in several languages,
fractions, "7 years old"), the Copy sentence and the link parameters. Run it after touching the core.

`test/hourly_rate_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/hourly_rate_calculator.html`: rate × time
plus a tax or fee in exact decimal arithmetic, checked by hand and against an integer oracle (cents × minutes, half away from zero)
on 5,000 random lines, so subtotal + tax = total always holds and the float traps (1.005, 2.675, 0.115) round up; the currency's
minor unit (JPY 0, KWD 3); working back to the rate or the hours; what people type (decimal commas, thousands separators, symbols
and codes, 8:30, 8h 30m, 90 min, labelled timesheet lists, billing increments rounded up per entry) and what is refused, with the
entry named; the old page's copy text and .txt invoice line for line, and its saved `clients` / `history`. Run it after touching the core.

`test/timer.mjs` runs the DOM-free `<script id="core">` block of `tools/timer.html` (Online Timer): what people type or paste
(`5`, `1,5`, `1:30`, `1h 20m`, `5m30`, `set a timer for 10 minutes`, units in German) becomes the length they meant and
everything else is an error that names the problem; a countdown that shows the full length at the start and 0:00 only at the end;
the "ends" clock across midnight, new year, leap day and both DST changes; links with `?t=`; and the old page's `timerSettings`
read back and written in a shape the old fields still fit. Run it after touching the core.

`test/invoice_generator.mjs` runs the DOM-free `<script id="core">` block of `tools/invoice_generator.html` against figures worked
out by hand from the rules the page prints beside its total: exact decimal money (BigInt minor units), each line rounded to the
currency's minor unit (ISO 4217: JPY 0, KWD 3), a discount taken before tax and shared over the tax rates so the bases add up, tax
rounded once per rate, halves away from zero, tax-inclusive prices split as gross x r / (100 + r), credit lines that stay negative,
and errors (not silent caps) for discounts above the subtotal or negative rates. It reads what people type (decimal commas, symbols,
codes, units, brackets, a letter o for a zero), checks IBANs against the registry examples and the payment QR text against EPC069-12,
re-runs the old page's sample invoices and reads its `invoices`, `savedClients` and `catalogItems` back, and lays out pages: Letter
or A4 by locale, wrapping, pagination with a repeated header, nothing off the paper, and no total printed while a field is wrong.
Run it after touching the core.

`test/word_scrambler.mjs` runs the DOM-free `<script id="core">` block of `tools/online_word_scrambler.html` (Word Scrambler),
whose promises nobody can check by eye on a long text: every word comes out a rearrangement of its own letters with every
space, mark, number and capital position where it was (no emoji or accent torn apart, ß never SS), a word that can change
does, the shuffle is fair (chi-square over every arrangement), a seed is stable while typing so editing one word moves no other,
the old page's four switches still mean what they meant, the worksheet never gives a first letter away, and saves - including
the old `darkMode` key - trust nothing. Run it after touching the core.

`test/game_of_life.mjs` runs the DOM-free `<script id="core">` block of `tools/game_of_life.html` (Conway's Game of Life),
whose promise is that the board shows what the rule says: every generation of soups under ten Life-like rules, on the endless plane
and on a torus, against a dense-grid stepper written in the test; what LifeWiki records (the R-pentomino has 116 cells at 1103, the
acorn 633 at 5206, diehard is gone at 130, the Gosper gun adds a glider every 30); still life, oscillator and spaceship readouts
checked against brute force with the smallest period; rules as LifeWiki and Golly write them (B3/S23, 23/3, names, :T torus); and
RLE, plaintext, Life 1.05 and 1.06 read as those programs read them, written back in 70 columns and round-tripped. Run it after
touching the core.

`test/number_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/number_converter.html` (Number Base Converter),
whose promise is that every row is the same number: whole numbers of any size against BigInt's own parsing and printing in bases 2
to 36, fractions as exact rationals (every repeating block expanded back must equal the input, 0.1 is 0.0(0011) in binary), two's
complement at 8 to 64 bits round-tripped, what people paste (0x, #, 0b, 0o, a trailing h or b, spaces, _, ' and : as grouping, a
decimal comma, fullwidth digits, a Unicode minus), errors that name the wrong character and what the base accepts, the old page's
outputs, and the working shown for homework. Run it after touching the core.

`test/image_base64.mjs` runs the DOM-free `<script id="core">` block of `tools/image_to_base64_converter.html`, whose one promise
is that the string is the file byte for byte and that what it reads back is the file again: the RFC 4648 vectors, every length to
300 and thousands of random buffers against Node's own Buffer, 76-column MIME wrapping, the messy text people paste into the decoder
(data: URIs, quotes, url(), line breaks, base64url, missing padding, %3D) with errors that name the wrong character, the type read
from the bytes rather than the name, pixel sizes read from real headers, percent-encoded SVG URIs that decode back to the SVG, and
the exact strings of every copy format. Run it after touching the core.

`test/pdf_merger.mjs` runs the DOM-free `<script id="core">` block of `tools/pdf_merger.html` (PDF Merger), whose promise is
that the file it hands back holds exactly the pages shown, in that order and turned that way: page ranges read the way people
type them in a print dialog (1-3, 5, 8-, 5-1, en dashes, "last", fullwidth digits) with every bad part named, files are sniffed by
their %PDF- header rather than their type, a password-locked file is refused instead of merged as garbled pages, and merges of
source files whose every page has its own size are read back page by page with pdf-lib (`npm i --no-save pdf-lib@1.17.1`).
Run it after touching the core.

`test/pdf_splitter.mjs` runs the DOM-free `<script id="core">` block of `tools/pdf_splitter.html` (PDF Splitter), whose promise
is that every file it hands back holds exactly the pages the screen showed for it, in that order, copied untouched: the split
grammar (each comma a file, "+" joins pages into one, "every 3 pages", "in 3 parts", "half", "odd, even"), the extract grammar
(the print-dialog ranges of PDF Merger plus odd/even), errors that name each wrong entry and suggest a fix that keeps what was
right, cuts made by tapping a page and undone by tapping it again, file names, and splits of a source whose every page has its
own size and rotation read back page by page with pdf-lib (`npm i --no-save pdf-lib@1.17.1`). Run it after touching the core.

`test/archive_tool.mjs` runs the DOM-free `<script id="core">` block of `tools/archive_tool.html` (Archive Tool), whose promise
is that an archive it makes holds exactly the files that were added, under the names they had, byte for byte, and that other
programs open it. Every archive written is read back by the core's own reader and by an independent one: Python's `zipfile`
and `tarfile`, `pyzipper` for AES-256 (`pip install pyzipper`) and Info-ZIP's `unzip` for the traditional password; a missing
reader skips its checks with a note. Suites: `vectors` (SHA-1 FIPS 180-4 and RFC 3174 examples, HMAC-SHA1 RFC 2202, DOS time of
a leap day), `plan` (cleaned paths, case-blind duplicates numbered, system junk, empty folders, the suggested and the typed
archive name), `zip` (Normal and Store read back, a .jpg stored rather than deflated again, UTF-8 flag, exact UTC time, empty
archive, a comment, 1500 files, Maximum via `npm i --no-save pako@2.1.0`), `crypto` (AES-256 AE-1 and ZipCrypto read back,
wrong passwords refused, one flipped bit caught), `tar` (pax long and UTF-8 names that broke the old page, folder entries,
modes, gzip trailer), `damage` (a file the browser can no longer read is reported and the rest packed; stopping), `names`,
and `reader`, which runs `test/zip_extractor.mjs` against this page's copy of the reading core (the Zip Extractor's, copied as
it is) so the two cannot drift. Run it after touching the core: `npm run test:archive`.

`test/zip_extractor.mjs` runs the DOM-free `<script id="core">` block of `tools/zip_extractor.html` (Zip Extractor), whose promise
is that every name it lists is the name the archive's author typed, that every file it hands back is the packed file byte for
byte (checked against the CRC-32 or the AES code, never called intact when it is not), and that no name can climb out of the
folder it is saved to. It needs no browser, server or dependency. The archives are in `test/zip_extractor.fixtures.json`, made
by Info-ZIP, 7-Zip, Python's zipfile and tarfile and pyzipper, plus two of libarchive's own RAR test files; rebuild it with
`python util/zip_extractor/make_fixtures.py` (its header lists the tools). Expected listings and SHA-256s come from the source
files, not from the reader. Suites: `vectors` (CRC-32 check value, FIPS-197 AES-128/192/256, the JS inflater against zlib),
`names` (code page 437, UTF-8 with and without bit 11, Shift_JIS when chosen, the 0x7075 Unicode Path extra), `paths` (`../`,
absolute, drive letters, backslashes, control characters, names that differ only in case), `list` (folders, empty folders,
UT timestamps, ZIP64, comments, a stub in front with and without adjusted offsets, 2000 entries), `extract` (progress, cancel,
only the entry's own bytes read), `crypto` (ZipCrypto with and without a data descriptor, WinZip AES-128 and AES-256, wrong and
empty passwords), `methods` (Deflate64, BZIP2 refused in words), `damage` (a flipped byte, broken Deflate, a cut-off zip
recovered from its local headers, text, empty), `tar` (GNU and pax long names, .tar.gz, .gz with and without a stored name),
`sniff` (RAR4, RAR5 and 7z handed to the page's libarchive.js), `write` (the zip "Save as .zip" writes, read back) and `format`.
Run it after touching the core: `npm run test:zip`.

`test/pdf_to_image_converter.mjs` checks `tools/pdf_to_image_converter.html` (PDF to Image Converter), whose promise is that
each image has the pixel size its page says (page size in inches x dpi, rounded: A4 at 300 dpi is 2480 x 3508, Letter 2550 x
3300, /Rotate and UserUnit applied, shrunk with its shape kept where Safari's 16.7-megapixel canvas ends), looks like the page,
and is the file it claims to be. The core suites run its DOM-free `<script id="core">` block in Node: what a file that is not a
PDF is, page ranges as people type them, resolutions as people write them ("300 dpi", "1080 px wide", "1,5x", "200%") with
errors that say what is accepted, file names that sort, the CRC-32 check value and a streamed stored ZIP read back by Python's
`zipfile`, and the dpi written into PNG (pHYs) and JPEG (JFIF) read back by PIL. The browser suites drive the real page in
headless Chromium from a local server, with jsDelivr answered from node_modules (`npm i --no-save pdfjs-dist@6.5.438
pdf-lib@1.17.1`): sizes of mixed, rotated and UserUnit pages, pixels within a small mean difference of poppler's `pdftoppm`
at the same size (skipped without it), a single PNG and a ZIP of JPEGs downloaded and opened, quality, custom width,
transparent background, copy to clipboard, the messages for a PNG, an empty file, a text file and a cut-off PDF, a locked PDF
(`test/fixtures/pdf_to_image/locked-secret.pdf`, password `secret`), a 300-page file, settings that survive a reload, the
phone layout, and that no request but pdf.js's own leaves the page. Run it after touching the page.

`test/pdf_sign.mjs` checks `tools/pdf_sign.html` (Sign PDF), whose promise is that a signature lands in the signed file
exactly where the person put it on screen, and that the file is otherwise the same PDF: same pages, sizes and /Rotate, its text
still selectable. The core suites run its DOM-free `<script id="core">` block in Node: what a file that is not a PDF is, signed
file names, the locale's default date format and the six offered ones (leap day), WinAnsi encoding for real Helvetica text (and
which text must go in as a picture), the ink outline (a tap is not a signature, polygons wound one way so nonzero fill unions
them, speed thins and stylus pressure thickens the line), lifting the paper off a photo of a signature, the item matrices for
/Rotate 0/90/180/270, and finding "Signature:"/"Date:" labels to place things on. The geometry suite checks the page formulas
against pdf.js's own viewports; the write suite signs six awkward pages (each /Rotate, an offset MediaBox with a CropBox, a
negative origin, all with content that leaves the graphics state skewed) with pdf-lib and checks with poppler that the ink sits in
the chosen box and `pdftotext` still finds the words. The browser suite (in `test/pdf_sign_browser.mjs`) drives the real page in
headless Chromium with the CDNs answered from node_modules (`npm i --no-save pdf-lib@1.17.1 pdfjs-dist@6.5.438`): wrong files,
drawing, dragging and resizing, text, dates, ticks, undo/redo, a two-page download checked with poppler, a reload that keeps the
work, a remembered signature, password-locked and change-locked files (made with `pypdf`, skipped without it), the phone layout,
and that no request but the libraries' and Google Fonts' leaves the page. Run it after touching the page.

`test/pdf_editor.mjs` drives `tools/pdf_editor.html` (PDF Editor), whose promise is that the saved file is what was on the screen.
It places things on the real page, saves, and measures with poppler where each colour of ink ended up, in points, against the
canvas: words printed in the file, clicked and changed in the file's own font (the end of a column stays where it was, nothing of the old
words is left in any stream, every line of a page taken out and written back leaves the picture as it was), new words over a white cover, pages with /Rotate or an offset CropBox, work on several pages with zooming in between,
turned, stretched and non-Latin text, things moved together. pypdf then reads the file: filled answers are in the form's own
fields, bookmarks survive, a deleted page leaves nothing behind. Locked files, a reload, and scrolling and dragging by finger
follow. Install once with `npm i --no-save --ignore-scripts pdf-lib@1.17.1 pdfjs-dist@3.11.174 fabric@5.3.0
@jspawn/qpdf-wasm@0.0.2` (cdnjs calls the same fabric build 5.3.1), with `@fontsource/arimo@5` for the letters a file's font lacks; `PDF_EDITOR_PAGE` runs the suite on another copy of the page.

`test/pdf_page_rotator.mjs` runs the DOM-free `<script id="core">` block of `tools/pdf_page_rotator.html` (Rotate PDF Pages),
whose promise is that the file it hands back opens with every page turned the way its thumbnail showed and is otherwise the same
file: the turns are appended as an incremental update (ISO 32000-1, 7.5.6), so the original bytes, metadata, signatures and
encryption stay as they were. Suites: `sniff`, `angles` (turns added to the file's own /Rotate, odd values read as 0 the way
pdf.js reads them), `ranges` (print-dialog page lists with every bad part named), `names`, `upright` (which way a page's text runs,
from pdf.js text items), `sample` (the built-in example), `update` (classic xref tables and xref streams with pages inside object
streams, an update on an update, /Rotate inherited from the page tree, no newline or junk after %%EOF, no net turn hands back the
same bytes), `write` (every start angle by every turn, escaped and hex strings in the page dictionary copied byte for byte),
`locked` (AES-256, AES-128 owner-only and RC4 files made with `pypdf` turned without being unlocked and still locked, and the
site's `locked-secret.pdf`), `damaged` (a broken startxref rewritten whole with its metadata kept) and `large` (1000 pages).
Every written file is read back by poppler's `pdfinfo`, pdf.js and pdf-lib (`npm i --no-save pdf-lib@1.17.1
pdfjs-dist@6.5.438`); a missing `pdfinfo` or `pypdf` skips its checks with a note. Run it after touching the core.

`test/image_comparison_slider.mjs` runs the DOM-free `<script id="core">` block of `tools/image_comparison_slider.html` (Image
Comparison Slider), whose promise is that the two images line up the way the page says and that "x % of pixels differ",
"No visible difference" and "Identical" are true: the colour delta against pixelmatch's YIQ formula written out apart, and -
with `npm i --no-save pixelmatch@5.3.0` - the count of differing pixels equal to pixelmatch's own on random, noisy, graded and
half-transparent pairs at all three sensitivities; images whose answer is known (one pixel, an exact block box, noise below the
threshold, transparent pixels hiding different colours, 1x1, 5000x1); outlined spots that split, join and leave a whole-image
change unboxed; a brightness lift read as a tone change with exactly the three retouched spots outlined beyond it, a different
picture never called a tone change, a hard edge moved by one pixel not called a change while one stray pixel is, and an evenly
recoloured button below the threshold outlined as a faint area; percentages that never say 0 % or 100 % for a partial change; fit, stretch and actual-pixel layouts; zoom that
keeps the point under the finger and never loses the image; ARIA slider keys; saved-image sizes and the 8192 px cap; file
names; the file types it explains; saved settings and `?mode=fade&dir=v&pos=30` links. Run it after touching the core.

`test/image_cropper.mjs` runs the DOM-free `<script id="core">` block of `tools/image_cropper.html` (Image Cropper), whose
promise is that the file holds exactly what the frame shows: the draw matrix against crops, quarter turns and flips done the
plain way on numbered pixel grids, thousands of drags, moves, ratio changes and straightens that never leave the photo (no empty
corners), keep a locked ratio and keep the opposite corner still, the largest frame for a ratio against a 0.1 % larger one,
whole-number ratios giving files of exactly that ratio, brightness and contrast by the Filter Effects formulas, the numbers
people type (1 080 px, 12,5, 1,080, 16:9, 4x5), file names and saved settings that trust nothing. Run it after touching the core.

`test/passport_photo.mjs` (`npm run test:passport`) runs the DOM-free `<script id="core">` block of `tools/passport_photo.html` (Passport Photo Maker), whose
promise is a photo an office takes: the numbers of every rule and whether the hair counts, typed a second time from the offices' pages, 6 000 random photos and faces whose cut is held against the
rule and the photo's corners by sums of its own, refusals only where no allowed cut exists, density in the JPEG, print sheets without overlaps, the PDF's cross
references, sizes as people type them, the wall behind the head. Its `page` suite opens photos in Chromium: a face is found (Dürer, 1500), a photo lying on its side is
turned, the lines count as a guess until one is moved; without a face or without `data/facefinder` nothing is saved before both lines are set; the saved file has the
pixels, weight and density of its rule and the head where the lines were. A rule that changed at its office changes in `SPECS` and in `RULE` of the suite.
`data/facefinder` is the face table of github.com/nenadmarkus/pico (MIT licence, beside it), unchanged.

`test/image_splitter.mjs` (`npm run test:splitter`) runs the DOM-free `<script id="core">` block of `tools/image_splitter.html`
(Image Splitter), whose promise is that the tiles hold exactly the picture, cut on whole pixels: cut boundaries against a plain
remainder count for 20 000 sizes (sizes within 1 px, nothing lost, nothing doubled), pixel-size tiles with and without the short
edge tiles, 4:5, 3:4 and square crops that give exactly that ratio and are as large as an exact crop can be, a brute-force check
that every kept pixel lands in exactly one tile, reading and Instagram posting order, file names, CRC-32 against its check values,
the ZIP against Python's `zipfile` (skipped without python3), the numbers people type (3 cols, 1 080 px, 2.5, -3) and saved
settings that trust nothing. Its `browser` suite needs Playwright's Chromium but no server: it serves the page from disk, opens a
picture whose every pixel encodes its own x and y, downloads real ZIPs and decodes every tile to check each pixel came from where
the plan says, then checks reloads, undo, bad files, and that no request leaves the site. Run it after touching the page.

`test/image_color_extractor.mjs` runs the DOM-free `<script id="core">` block of `tools/image_color_extractor.html`,
whose promise is that each swatch is a colour really in the image, its % is the share of the visible image it covers, and its
codes say exactly that colour: OKLab against Ottosson's and CSS Color 4's published values with every 8-bit colour round-tripping,
HSL against CSS Color 4's hslToRgb, WCAG contrast; images whose answer is known (one colour gives one swatch, two at 70/30, three
asked for twelve give three, a noisy four-colour photo gives its four at 25% each, transparency left out, 1x1), every swatch a real
pixel of its image with its marker on a pixel of that colour, shares that add to 100, exports byte for byte and saved settings that
trust nothing. Run it after touching the core.

`test/photo_filter_editor.mjs` (`npm run test:photofilter`) runs the DOM-free `<script id="core">` block of
`tools/photo_filter_editor.html` (Photo Filter Editor), whose promise is that the saved file is the photo on screen at the
photo's own size: "Original" leaves every byte alone, sepia and black & white follow the Filter Effects 1 matrices, exposure
is stops of linear light under the sRGB curve, saturation −100 is a luminance grey, no mix of tone sliders ever reverses an
order of brightness, the eight turn/flip states compose like a rectangle's symmetries and fill the output exactly, grain is
reproducible and looks the same in a preview as in the full file shrunk, sharpening leaves flat areas, borders and alpha
alone, every look visibly differs from Original and from every other look, typed numbers (−20, +35, 12,5, 40 %) are read as
meant, file names and stored state trust nothing. Its `browser` suite (Playwright and `npx http-server -p 8099`) saves real
files and checks them pixel for pixel against the core, plus undo, reload, the JPEG-with-transparency case, a refused PDF and
that no request leaves the site. Run it after touching the core or a look.

`test/word_explainer.mjs` runs the DOM-free `<script id="core">` block of `tools/word_explainer.html` (Word Explainer)
against the dictionary it loads, `data/word_explainer/<two letters>.json`, which `util/word_explainer/build.py` makes from
Princeton WordNet 3.0 (every synset, with its examples, synonyms, opposites and the word it is a kind of, sharded by the
first two letters so a look-up loads one small file). Its promises: all 117,659 synsets and 206,941 word-sense pairs of
WordNet 3.0 are there, the everyday meaning comes first, plurals, -ing, -ed, -er, possessives and irregular forms (went,
mice) find their base for the part of speech they inflect, pasted quotes, footnote marks and odd spaces are cleaned, a typo
suggests the word meant, a sentence is offered as its words, the optional AI request carries the word only as JSON data
and its reply is cleaned, and the old WordSage page's `wordSageHistory` and `wordSageFavorites` survive. Run it after
rebuilding the data or touching the core.

`test/name_generator.mjs` runs the DOM-free `<script id="core">` block of `tools/name_generator.html` (Baby Name
Generator) against the records it loads, `data/names.txt`, which `util/name_generator/build.py` makes from the US Social
Security baby-name files 1880-2017 (every name given to 300+ babies). Its promises: every name shown is in the records with
the count the records give, every filter holds for every name drawn (against a brute-force reading of the same rules), every
theme name is a real name, a seed draws the same list and a link never carries the parents' names, what people type (decimal
commas, accents, reversed lengths, a 200k-character paste) is read or refused next to its field, the old page's
`nameGeneratorFavorites` survives while forged ones do not, and Ask AI sends only the theme and filters, as JSON data, and
shows only cleaned names checked against the records. Run it after rebuilding the data or touching the core.

`test/wordle.mjs` runs the DOM-free `<script id="core">` block of `games/wordle.html` (Proof, the daily five-letter word
puzzle) against `data/wordle_helper/` and the Wordle Helper's own core. Its promises: every guess is marked exactly as the
Helper marks it (repeated letters included, 20,000 random pairs); hard mode refuses a moved in-place letter or a dropped found
letter and nothing else; the page's word lists are exactly the 2,315 answers and 12,972 accepted words; the day number counts
local calendar days from 1 Jan 2024 (No. 1,068 is 4 Dec 2026, as on the old page) and the daily word walks every answer before
repeating; streaks grow on consecutive days only; the old page's `w_stats` / `w_game` survive while forged saves do not; and
the shared grid gives no letters away. No browser needed. Run it after touching the core or the word lists.

`test/wordle_helper.mjs` runs the DOM-free `<script id="core">` block of `tools/wordle_helper.html` (Wordle Helper) - the same
text the page hands its Web Worker - against the data it loads, `data/wordle_helper/` (answers.json, guesses.json,
tree_salet.json), which `util/wordle_helper/build.py` makes from the original Wordle word lists (pinned by SHA-256) by compiling
and running `util/wordle_helper/solve.c`, an exact branch and bound over all 12,972 accepted guesses (needs a C compiler; about
ten minutes on four cores). Its promises: feedback exactly as Wordle colours it, repeated letters included (SPEED on ABIDE, ERASE
on SPEED, three Es); the candidates left are exactly the words that would have given every row; Hard Mode refuses what the NYT
refuses and nothing else; the SALET tree wins all 2,315 games in 7,920 guesses (3.421 on average, at most five, Bertsimas and
Paskov 2025); the SLANT / PRICE / any-fitting-word strategy averages 3.669; the page's live exact search equals the optimal tree on
every SALET group it can solve; SALET, LEMON, FIELD leaves BUGLE and CYCLE; and the explanation only says an information word
beats going for the answer when it does. Its `page` suite drives the real page on a phone in Chromium (needs
`npx http-server -p 8099`) and is skipped without one. Run it after rebuilding the data or touching the core.

`test/color_palette.mjs` runs the DOM-free `<script id="core">` block of `tools/online_color_palette_generator.html`
(Color Palette Generator): OKLab against CSS Color 4's values with every sRGB colour round-tripping through OKLCH and HSL,
WCAG contrast against known ratios and never rounded up into a pass, the Machado 2009 simulations keeping white, black
and grey, what people paste (rgb(), hsl(), names, CSS declarations, short and alpha hex) and errors that name the bad
part, every palette type at every size holding the person's colour exactly, an Accessible palette that really passes,
locks, the old page's CSS export, `?colors=` links and `savedPalettes`. Run it after touching the core.

`test/online_notepad.mjs` runs the DOM-free `<script id="core">` block of `tools/online_notepad.html` (Online Notepad), whose
promise is that what is typed is what comes back: pasted or stored markup is cleaned to bold, italic, underline, strike, lists
and lines and never to a script or an attribute (thousands of random fragments, stable when cleaned twice), the text that is
copied and downloaded is the text on the sheet (Chrome's `<div>` lines, line breaks, nested lists, entities) and survives text to
note and back, Markdown escapes what would change its meaning, words and characters are counted as a person counts them
(graphemes, no line breaks), the old page's `notes` (a blank title stored as "Untitled", a missing title, a script in a title)
load without loss or crash, and a backup imports back whole while adding nothing twice. Run it after touching the core.

`test/online_kanban_board.mjs` runs the DOM-free `<script id="core">` block of `tools/online_kanban_board.html` (Online Kanban
Board) in Node, no browser needed (`npm run test:kanban`). Its promise is that a board kept only in the browser is never lost
or misread: the old page's `kanbanBoard` array (its seed, its untrimmed titles, a `null` or object left by a bad import, duplicate
and string ids) loads into the current `kanbanBoards` state without losing a card or crashing, and a broken or unreadable store
falls back to the example; a file brought in is either a board (the old export, this page's backup, a whole saved state, a Trello
board export with lists, archived cards, checklists, members and its label colours folded onto the six) or a plain-words refusal;
moves never lose or double a card; due dates count calendar days across year ends, leap days and clock changes; search ignores case
and accents; the CSV follows RFC 4180 and defuses formulas; the Markdown escapes what would change its meaning; and a backup
imports back to the same board. Run it after touching the core, and under a few `TZ=` values after touching dates.


`test/paste_to_markdown.mjs` runs the DOM-free `<script id="core">` block of `tools/paste_to_markdown.html` (Paste to
Markdown) on HTML parsed by linkedom (`npm i --no-save linkedom@0.18.5 marked@15.0.4`). Its promise is that the Markdown shows
what was pasted: the output is rendered again with marked and must give back the same text, links, list items and table cells;
literal `*`, `_`, `#`, `1.`, `<tag>`, `&amp;` and friends stay literal without needless escapes; Google Docs (the bold-off
wrapper, styled spans, `aria-level` lists, `google.com/url` links, code-font paragraphs), Word (`mso-list` paragraphs),
GitHub and VS Code code blocks and web pages convert to golden strings; every style option; plain text kept as written; the
HTML shown in the page carries no script, handler or remote load and converts like the paste; and a paste a thousand times
the usual size stays fast. Run it after touching the core.

## Paste to Download

```sh
npm run test:pastedl                       # or: node test/paste_to_download.mjs
node test/paste_to_download.mjs core       # without a browser, half a second
```

The page promises that what is pasted lands in the downloads at once, with the ending a person would expect and unchanged unless the page
says so. `core` runs the `<script id="core">` block: 260 pasted texts in `test/paste_to_download.samples.mjs` with the ending each should
get, of which 169 (`unseen`) were written by somebody who had not seen the detector and are not to be tuned to one by one; line ends that change
nothing; a dozen hostile pastes answered in time; cells turned into CSV and quoted right; names every system takes; `data:` links; and
which part of a clipboard is meant when Excel puts a picture beside its cells or a file manager a name beside its file. `page` (Chromium)
pastes into the real page and reads the files that come out: a letter, cells in an English and a German browser, the same with formatting
and as a picture, JPG and WebP by their bytes, three files at once, the button, a refused clipboard, names typed over, the switch for downloading
at once, the old page's list, and that nothing but the page itself is requested. Run it after any change to the page.

## Box Shadow Generator

```sh
npm run test:boxshadow                   # or: node test/box_shadow.mjs
node test/box_shadow.mjs parse errors    # named suites only
```

`box_shadow.mjs` runs the DOM-free `<script id="core">` of `tools/box_shadow_generator.html` in Node: colour
parsing, lenient number entry (decimal comma, units, unicode minus), how layers print, the box-shadow grammar
(lengths together, colour and `inset` in any order, no negative blur, rem/em read at 16px), the smoothing split,
presets, stored state, the share hash, and size limits. Expected strings are worked out from CSS Backgrounds 3 and
CSS Color 4 by hand. The `browser` suite needs Chromium via Playwright (a global install is found too) and wants
Chromium's computed style of every pasted input to equal that of what the page prints; it is skipped without it.

## CSS Grid Generator

```sh
npm run test:cssgrid                          # or: node test/css_grid_generator.mjs
node test/css_grid_generator.mjs track parse  # named suites only
```

`css_grid_generator.mjs` runs the DOM-free `<script id="core">` of `tools/css_grid_generator.html` in Node: one
`<track-size>` per box read as CSS Grid Layout 1 §7.2 reads it (no negative lengths, fr only as a flexible maximum,
minmax()/fit-content()/calc(), decimal comma, "200 px", a bare number up to 12 as fr and above as px), gaps, area names as
valid `<custom-ident>`s (not auto/span/CSS-wide keywords), drawing, renaming and deleting areas and tracks, the exact CSS and
HTML printed (template rows lined up, line-number placement, stacking below a width, breakpoints, card grids), pasted CSS
read back (repeat(), line names, legacy grid-gap, non-rectangular areas refused) with every preset round-tripping, stored
and linked state sanitised, the old page's sample outputs, and a 24×24 grid. Expected strings are worked out from the spec
by hand. The `browser` suite needs Chromium via Playwright (a global install is found too): every declaration the page
prints must pass `CSS.supports`, placing areas by name and by line number must give identical boxes, and stacking must
give one column below its width and not above; it is skipped without it.

## CSS Cursor Types

```sh
npm run test:csscursor                          # or: node test/css_cursor_playground.mjs
node test/css_cursor_playground.mjs parse fix   # named suites only
```

`css_cursor_playground.mjs` runs the DOM-free `<script id="core">` of `tools/css_cursor_playground.html` in Node: the 36
keywords against the list in CSS Basic User Interface 4 §5.1, how a pasted value is read (declarations, `!important`,
comments, case, quotes and CSS escapes in `url()`, `image-set()`, unit-less hotspots, prefixed and CSS-wide keywords),
the plain-word errors for the mistakes people make (no fallback keyword, no comma, units on the hotspot, a bare string,
an everyday word such as "hand"), the "Fix it" corrections, search by name, use and everyday word, hotspot clamping and
shrinking, the image rule (escaping, read back unchanged), the old page's `darkMode` setting and sample outputs, and huge
or malformed pastes. The `browser` suite needs Chromium via Playwright: Chromium's `CSS.supports` must agree with the core
on every value it accepts or rejects, and on what it prints; it is skipped without it.

## CSS Filter Generator

```sh
npm run test:cssfilter                   # or: node test/css_filter.mjs
node test/css_filter.mjs read errors     # named suites only
```

`css_filter.mjs` runs the DOM-free `<script id="core">` of `tools/css_filter_playground.html` in Node: how a filter prints
(neutral values left out, `none` when nothing is set, two decimals, no `-0`), the filter grammar from Filter Effects 1
(omitted argument = 1, number = ratio, negative invalid, grayscale/invert/opacity/sepia clamp at 100%, deg/rad/grad/turn),
what people paste (`filter:` / `-webkit-filter:`, `!important`, comments, decimal comma, stray commas, open brackets),
drop-shadow() and url() kept verbatim in place, plain-word errors, the number boxes, the presets carried over from the old
page, randomize ranges, stored state, the `#f=` link and huge pastes. The `browser` suite needs Chromium via Playwright
(a global install is found too): Chromium's `CSS.supports` must agree with the core on what is valid, and what the page
prints must render pixel-identical to what was pasted; it is skipped without it.

`test/hash_generator.mjs` runs the DOM-free `<script id="core">` block of `tools/hash_generator.html` (the same source the page
hands its file workers) against the standards rather than the page: FIPS 180-4 and FIPS 202 example vectors, the RFC 1321 MD5
suite, RFC 4231 / RFC 2202 HMAC cases, the CRC-32 check value and Keccak-256 of "" - then Node's crypto over random data at every
block-boundary length, fed in random chunk splits as a file is. It also pins what people paste: text hashed exactly as typed (no
trim; UTF-8, lone surrogates as U+FFFD, line-ending conversion), hex and Base64 input, and every form of expected checksum the
compare box takes (sha256sum and BSD lines, uppercase, groups, 0x, Base64/SRI). The `contract` suite holds the old page's sample
outputs. Run it after touching the core.

## Movie Script Generator

```sh
npm run test:moviescript                       # or: node test/movie_script_generator.mjs
node test/movie_script_generator.mjs fountain  # named suites only
```

`movie_script_generator.mjs` runs the DOM-free `<script id="core">` of `tools/movie_script_generator.html` in Node; no
browser, no server, and the model is never called. The parser is checked against the Fountain syntax reference
(fountain.io/syntax) and the plain-text export against standard screenplay indents; then what gpt-4o-mini really sends
back (blank lines inside dialogue, code fences, markdown bold, END SCENE markers), Fountain export read back unchanged,
the request built from the form, the plain-words errors, and the old page's `saved_settings` and `scriptHistory`.

## Base64 Decode and Encode

```sh
npm run test:base64text                  # or: node test/base64_encoder_decoder.mjs
node test/base64_encoder_decoder.mjs rfc lenient   # named suites only
```

`base64_encoder_decoder.mjs` runs the DOM-free `<script id="core">` of
`tools/base64_encoder_decoder.html` in Node; no browser, no server. It checks the RFC 4648 §10
vectors, round-trips 300 random byte strings against Node's own `Buffer` (standard and base64url),
the forgiving decoder (whitespace, URL-safe alphabet, missing or extra padding, data: URIs,
%-escapes, a copied `"key": "…",` JSON line), errors with their positions, the text encodings
(UTF-8, ISO-8859-1, UTF-16LE), file-type sniffing, the hex dump and the paste-direction guess.
Suites: rfc, roundtrip, lenient, errors, text, sniff, detect.

## URL Encoder / Decoder

```sh
npm run test:urlencoder                  # or: node test/url_encoder.mjs
node test/url_encoder.mjs encode problems   # named suites only
```

`url_encoder.mjs` runs the DOM-free `<script id="core">` of `tools/url_encoder.html` in Node; no browser, no
server. It promises that each encode mode writes exactly what its standard writes - encodeURIComponent,
encodeURI (except that valid %XX already in the text is kept), the WHATWG form serializer (Node's
URLSearchParams) and the RFC 3986 unreserved set - over 2000 random strings and every ASCII character; that
decoding agrees with decodeURIComponent and URLSearchParams wherever they succeed and with TextDecoder on
random bytes; that escapes which are not UTF-8 stay as written (or read as Windows-1252 on request) with the
position of every problem; the encode/decode guess; the link breakdown (userinfo, IPv6, flags, nested links);
and 300k characters in under three seconds with progress reported.
Suites: vectors, encode, decode, problems, detect, breakdown, edges.

## Reading Time Estimator

```sh
npm run test:readingtime                  # or: node test/reading_time_estimator.mjs
node test/reading_time_estimator.mjs words time   # named suites only
```

`reading_time_estimator.mjs` runs the DOM-free `<script id="core">` of `tools/reading_time_estimator.html` in
Node; no browser, no server. It checks what counts as a word (hyphenated once, dashes split, emoji and lone
punctuation not at all, Chinese and Japanese per character, Thai segmented), what Markdown and HTML stripping
leaves (front matter, fenced code, image and link syntax, URLs, entities), sentence and paragraph splitting
(abbreviations, initials, decimals, hard-wrapped lines), the time arithmetic (238/140 wpm defaults, 260/400
characters a minute, Medium's image rule), duration formatting without "1 min 60 s", a 280-word syllable
table, the four readability formulas against hand-computed values, speed-field parsing, grapheme counts, and a
5 MB text. Suites: words, markup, sentences, time, format, syllables, readability, speed, misc, huge.

## Pomodoro Timer

`test/pomodoro_timer.mjs` runs the DOM-free `<script id="core">` block of `tools/pomodoro_timer.html`. Time is never
ticked: every call gets an explicit `now`, so the suite checks the countdown, pause/resume, skip and the auto-started
chain a locked phone sleeps through against plain timestamp arithmetic, and the cycle against Cirillo's method (a long
break after every N sessions; only a session that runs out counts). It also covers what people type into a length
field (decimal commas, units, m:ss, hours), links with lengths in them, and the old page's `pomodoroSettings` and
`tasks`. Suites: `parse`, `format`, `cycle`, `clock`, `links`, `saves`. Run it after touching the core.

## CSV to JSON Converter

```sh
npm run test:csvjson                        # or: node test/csv_json_converter.mjs
node test/csv_json_converter.mjs rfc json   # named suites only
```

`test/csv_json_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/csv_json_converter.html` (the same source
the page hands its worker for large inputs). Expected values come from RFC 4180 and RFC 8259, and the `oracle` suite cross-checks
the CSV reader and writer against Python's `csv` module on random grids full of delimiters, quotes, line breaks and emoji (it is
skipped when `python3` is missing). It pins the typing rule (a column becomes JSON numbers or booleans only if every filled value
in it is one; a number has no leading zero and at most 15 significant digits; decimal comma with semicolon files), delimiter
detection, readable JSON errors with line and column, JSON numbers carried to CSV exactly as written, and in `contract` the old
page's sample outputs, with the intended differences named. Run it after touching the core.

## AI Code Explainer

```sh
npm run test:codeexplainer               # or: node test/ai_code_explainer.mjs [detect|input|prompt|parse|text|history]
```

`test/ai_code_explainer.mjs` runs the DOM-free `<script id="core">` block of `tools/ai_code_explainer.html` in Node. The
explanation comes from a language model and is not tested; everything around it is. It pins that the code reaches the model
with the line numbers its answer refers to (and no code fence the snippet could break), that any reply - clean, fenced,
braces inside strings, trailing commas, prose, truncated, wrong types - becomes steps whose line ranges exist in the code,
the input limits and their messages, language detection, stripping line numbers pasted along with the code, and that history
in the old `savedExplanations` shape still loads, searches, imports and exports without throwing. No browser, no server.

## Web Accessibility Checker

```sh
npm i --no-save linkedom@0.18.13                       # every suite
npm i --no-save playwright-core@1.64.1                 # browser suite; Chromium at /opt/pw-browsers/chromium
npx http-server -p 8099                                # browser suite
npm run test:a11y                                      # or: node test/web_accessibility_checker.mjs [contrast|names|rules|document|locate|edges|output|browser]
```

`test/web_accessibility_checker.mjs` runs the DOM-free `<script id="core">` block of `tools/web_accessibility_checker.html`
in Node, on documents parsed by linkedom. Expected values come from the specifications, not from the page: the WCAG 2.2
contrast formula and thresholds (ratios cross-checked with an independent calculation), large text as 18pt / 14pt bold,
the WAI-ARIA 1.2 roles and required states, the accname 1.2 / HTML-AAM naming steps, and BCP 47 language tags. It also
pins line numbers that ignore tag-like text in comments and scripts, fragments being spared page-level checks, the fixes
it offers (a suggested colour must really pass; a mistyped `<label for>` is named), CSV that cannot smuggle formulas, and a
200 000-element page. The `browser` suite opens the real page and checks that `<style>` contrast is measured in the
rendered copy, that checking makes no request outside the page, that input survives a reload and that nothing is logged
as an error. Run it after touching the core.

## Color Blindness Simulator

```sh
npm run test:colorblind                       # or: node test/color_blindness_simulator.mjs [suite ...]
```

Runs the page's DOM-free `<script id="core">` in Node; no browser or server needed. Simulation is checked
against `color_blindness_simulator.vectors.json`, produced by colorspacious 1.1.2
(`cspace_convert(rgb, {"name": "sRGB1+CVD", "cvd_type": "deuteranomaly", "severity": 60}, "sRGB1")`), which carries
Machado, Oliveira & Fernandes' (2009) published matrices; the page must agree within one 8-bit level. CIEDE2000 is
checked against Sharma, Wu & Dalal's (2005) test pairs. Also: what people paste as colours, links, saved settings,
the pixel path against the single-colour path, and that suggested replacements really stop clashing.
To re-record the vectors, re-run that colorspacious call for the inputs listed in the JSON.
## SEO Meta Tag Generator

```sh
npm run test:metatags                    # or: node test/seo_meta_tag_generator.mjs [parse build fit migrate edges]
```

Runs the DOM-free `<script id="core">` of `tools/seo_meta_tag_generator.html` in Node; no browser, no server.
It checks that pasted values (URLs without a scheme or with spaces, `en_US`, `x.com/handle`, `7 days`, keyword lists
with empty items) become clean values or a plain error that leaves the tag out, that every value is escaped for HTML
text or attributes, the exact tag output, the Google-style pixel truncation (never splitting a character), huge-input
speed, and that settings the old page stored under `seoMetaFormData` still load. Expected values come from the HTML
spec, the Open Graph protocol, X card docs and BCP 47, written by hand.

## Afterglow (music video maker)

```sh
npm run test:afterglow                       # or: node test/music_video_maker.mjs
node test/music_video_maker.mjs beats shots  # one or more named suites
VERBOSE=1 node test/music_video_maker.mjs    # print the measurements
```

`music_video_maker.mjs` drives the real `tools/music_video_maker.html` in headless Chromium (file://, no
server; needs Playwright). The page promises a video cut to the music, which no single frame can show, so it
synthesises songs in the page with WebAudio whose beats, downbeats and drops are known exactly - human timing
jitter, tempo drift, swing, syncopated kicks, intros and breaks with only off-beat hi-hats, sections of 3, 5 and
7 bars, a live band drifting by 4.5 % - and measures what the analysis and the cut plan make of them.

| suite | what it checks |
| --- | --- |
| `beats` | tempo (half tempo counts for drum & bass), beats within 50 ms, downbeats within 70 ms, a cut within 60 ms of every drop, the share of cuts on a true beat |
| `shots` | dissolves run 0 -> 1 into the scene the next shot shows, none ends on a drop; every drop is a hard cut; every cut is on the beat grid; chops between bars do not knock the long shots off the bar |
| `scenes` | each of the twelve scenes compiles and draws a picture, calm and at a drop, that is neither black nor blown out |
| `loop` | seeking while playing leaves one render loop, not one per seek |

The onset weights and the beat tracker's tightness in the page were chosen by a grid search over these five
songs and five more made differently (numpy, other kick and bass sounds). Measured on all ten at the time: 0.91 or
better on nine (beats, downbeats and drops averaged), and 0.56 on one with odd section lengths and a late pickup,
where the grid slides half a beat in places. Tuning further only traded one song for another, so it stopped
there. If you change the analysis, run `beats` and `shots` before and after; the thresholds are the bar it
cleared, not aspirations.

## Leetspeak Converter

```sh
npm run test:leet                # or: node test/leetspeak.mjs [contract intensity style decode settings edges]
```

`leetspeak.mjs` runs the DOM-free `<script id="core">` of `tools/1337.html` in Node; no browser or
server. It holds the basic and advanced alphabets to the outputs the earlier page gave at full
intensity (`contract`), checks that an intensity below 100% swaps exactly that share and the same
letters every time, that decoding reads common leetspeak back to English words while numbers,
decimals, times and emoticons stay as they are, that settings saved by the earlier page migrate, and
that empty, non-ASCII and megabyte input survive. The decoder's word list and letter-pair table are
built by `util/1337/bigrams.py` (needs `pip install wordfreq`); paste its two lines over `LEXICON` and
`BIGRAM` in the core, never edit them by hand.

## Favicon Generator

```sh
npm run test:favicon                      # or: node test/favicon_generator.mjs
node test/favicon_generator.mjs ico zip   # named suites only
```

`favicon_generator.mjs` runs the page's DOM-free `<script id="core">` in Node. The files it writes are
checked with independent readers: the `.ico` (BMP entries, flipped rows, AND mask) is decoded by
Pillow and the `.zip` by Python's `zipfile`, so both suites need `python3` with Pillow. It also holds
the HTML snippet to the files the package actually ships, and covers colour parsing (pasted
`rgb()`, short hex, stray spaces), crop placement, the old Favicon Studio's saved designs and SVGs
without a size. Suites: `crc`, `zip`, `ico`, `color`, `fit`, `text`, `migrate`, `svg`.

## Living RPS

```sh
npm run test:livingrps           # or: node test/living_rps.mjs
```

`living_rps.mjs` runs the DOM-free `<script id="core">` block of `games/living_rps.html` in Node: conversions
only ever follow the rock > scissors > paper > rock cycle, the army total and the walls hold, every board
finishes on phone, square and wide layouts (the late-game heat-up), a seed replays the same board, and the
underdog never pays less than the favourite. No browser, no server.

## Contents May Vary

```sh
npm run test:cmv                                   # or: node test/contents_may_vary.mjs
node test/contents_may_vary.mjs registry budget    # named suites only
node test/contents_may_vary.mjs pacing --world=guests --report
node test/contents_may_vary.mjs browser            # needs Playwright's Chromium; serves the repo itself
npm run test:cmv:perf                              # each box late and full on a phone, against its budget
```

`contents_may_vary.mjs` holds `games/contents_may_vary.html`, an anthology of incremental games, to the
promises in `CONTENTS_MAY_VARY.md`. Every box's rules sit in a DOM-free `<script type="text/x-core">` block,
which the suite runs in Node with the page's own kit.

| suite | what it checks |
| --- | --- |
| `registry` | box ids are unique, the shipped boxes keep their ids and their order (saves depend on both), every box has a core, a title, a handling note, a souvenir, registers with `K.world` and ends with `K.complete`, keeps no storage of its own, and its core never calls `Math.random` |
| `budget` | the shell and kit, and each box (template plus core), against the weights the rulebook allows |
| `contract` | every core runs in Node and has the functions and both bots the shell relies on; a fresh state is not done; a seed gives the same start; an unknown action does nothing |
| `saves` | after 3, 15 and 40 minutes of play the state is plain data under 100 KB, a saved and loaded state carries on identically, and ten minutes away handed over in one step leave a valid state |
| `pacing` | on three seeds the eager bot takes at least 30 minutes and the casual one at most 90 (or the box's own tighter targets), neither waits too long for something new, something can be bought in the first minute, and progress never goes backwards |
| `starter` | box 1's rules: a perfect tap pays and streaks, the apprentice never bakes at the peak, a kitchen left alone earns well under a played one, money alone never opens the Last Loaf and a cellar left alone does not prove at all, a quarter risen she heaves everywhere, a version 1 save keeps its place, and the end cannot be skipped. Since version 3 (November 2026): letting bulges ripen pays (the eager hand that waits for gold finishes at least 5% sooner than `bots.stubborn`, which punches on sight, and `bots.impatient`, which takes every shortcut, is slowest), the eager hand earns the Golden sticker, a loaf nobody scores waits on the bench and then goes in plain, and a version 2 save is paid back its baskets, baker and rolling pins and loses Mother's liveliness. Since version 4: outside a great heave at most `P.heaveCap` bulges stand at once and their ages differ (an ordinary heave pushes her through one place after another), and a version 3 save plays on. The `novice` suite also plays its `bots.novice` |
| `lawn` | box 2's rules: a full grass box cuts nothing and the compost bin pays, a lawn stays cut until it is finished and pays its owner once before growing back, the judges pay straight stripes well over a ragged mow and need a mown lawn, the cutters lift off a show lawn so a turn on the headland cuts nothing, something that gets onto a show lawn keeps the judges away, dodges, and pays when seen off but not when left to wander, and midnight opens only when the string is mown. Since version 4 (November 2026): a lawn the judges turned down stays as it was, to be put right, and calling them again pays only what a better lawn adds; nothing gets onto a show lawn in the middle of a stripe; a version 3 save is paid back its sprinklers, string line and show feed and a save on the National is laid out at its new size; a pass ends square (a deck cuts a strip, not a capsule); chasing an intruder across the stripes does not lay them again; the cup final asks for a chequer (towards the table, then along it), one way alone wins no gold, a pass across short grass keeps the one before beneath, and a version 4 save at the cup final is asked for it; on a show lawn a diagonal pass cuts but lays no stripe and leaves laid stripes alone; the impatient bot (calls the judges the moment they will come) opens the box in under an hour. The `browser` suite holds a pointer still on the County Show at phone size while an intruder comes, and wants the drive target never to jump and the camera to frame nothing of its own accord, and every cell cut while it watched to be in the view's finer mask of where the deck passed, and, with the camera moved under the still finger, the target back at the point under it within three seconds |
| `clew` | box 3's rules (Tilt): a ball dropped from any column of any board, with or without the extra tulips, leaves within a minute; the first game lasts 8 to 30 seconds, chips the Big One, pays for a bulb and spins the reels once for free into a short fever; the thumb pours at its rate and letting go stops it; a tulip pays for what it holds and then closes; a broken block pays when it breaks, the game ends with the tray and the next one refills it while the Big One stays broken; with every bulb lit a game on the mountain still ends; fever rains across the board; a bomb breaks the blocks round it; the board never holds more than its cap (1,000) and, held full near the rail, the overflow becomes mega balls; the Big One opens the next board and its panel, the last one is a box that opens one step at a time; saves from the three earlier versions start afresh, and a version 4 save plays on in version 5 with its bulbs; a minute of pouring with everything bought shakes at most five balls loose as stuck on any board, and a mega ball still gets through with every tulip closed; the reels stop on the symbols the spin was sent off with, and a REACH (two alike) turns longer; the twin stream follows the auto-launcher; FULL HOUSE (every pin glowing at once, the nails of the ways and the tulip posts left out) takes its share off the Big One and darkens the pins, and not in the first two games; overtime opens in the parlour and never runs out |
| `flurry` | box 4's rules (Snow Day): a snowball thrown at a running kid lands on them, one crouched behind cover is safe from a plain ball and not from an ice ball; a run ends when you are too cold, and even with every warmth upgrade and nobody throwing; a kid's resolve stays down between runs, a kid with none left comes over and your side throws by itself; a snowball in the air can be swatted and one that gets through costs warmth; the sledge passes in front of every yard's cover; winning a yard moves the war on and keeps your side, the yeti comes over last and opening his present is the end. Since version 2 (November 2026): a dustbin lid held up stops a plain snowball and lowered to throw stops nothing, ice goes through it; the little one never throws and an ace never misses; only your own snowballs knock a kid flat; every kid left down at once by your hand is “all of them flat” (never with one kid left); five different kids hit in a row make a spread of ×3 and a stream on one kid stays ×1; every gang's first kid holds out for under a fifth of its leader; a version 1 save keeps its yard, coins, tree and side and plays on; walking into each yard after the garden, a juggler with the spammer's thumb wears down a fifth more than nailing one kid down and more than spamming the nearest (summed over the four yards), and the spammer (`bots.spammer`, calibrated against the owner's 28 minutes) still opens the box in 22 to 34 minutes; no leader holds out alone for half their yard, and the tree still has something to buy in the last five minutes |
| `warren` | box 5's rules (Here Be Rabbits): every folio's horde can reach the castle from every entrance; no rabbit is lost or made through waves with engines and the dragon (every rabbit that came in is slain, gone home from the wall, or still on the land); an undefended folio against the strongest wall is still lost, waits to be played again, and starts over at the first wave with a whole wall; once a wave is all in the next can be called early for leaf, and left alone it comes by itself after the pause; neither bot loses a folio more than five times (no farming); since version 2, a rabbit knight rides past an archer to the wall but falls to a trebuchet, a version 1 save gains the knights' fields, knights ride only from the second chapter; a defender dragged from the tray by touch is let go by the button and set down where the finger lifts; the eager bot, which looses the gifts, finishes at least a fifth sooner than `bots.stubborn` (towers alone), and `bots.impatient` (every wave called at once, every gift loosed at once) still takes half an hour; a folio lost is taken up again at the wave that broke it with a whole wall and waits for the horn; from the forest on a molehill heaves on the horde's way with a warning, off bridges and well inside the land, a ferret may be set by it, what comes out of it is conserved, and there are no sappers before the forest; the belfry peals, loses or makes no rabbit and alone keeps the wall longer than nobody; bees do not sting a knight; a skep's swarm stings the crowd that passes; of a pair on the tree, gilding one bars the other; the tree has at most 92 medallions, each with a line that says what it does; a version 2 save keeps what it bought, held to each medallion's last level; every folio is a named place |
| `guests` | box 6's rules (the house's reputation): held over the mantel the whirl tears the candle loose, and the piano only once the organ gives it the grip; what it carries hits whoever it is swept through, who screams and is knocked away; in a panic they go down the stair and out of the front door, and nobody else leaves by it; a man of science scoffs at a teacup and not at a chair; let go, what was carried comes down, crockery breaks and frightens whoever is near; the ring keeps to its floor; dawn and a spent ghost end a night; pipes need the one they grow from, cost their price, the first about a first night's pay, four under two first nights; rumours bring guests and new kinds of them, the house is built from the crypt to the tower, and a panic in the crypt climbs out of the front door; versions 1 to 3 start afresh, a version 4 save keeps its house and is paid back for the pipes that are gone, and the view keeps a save of the core's own version; every walking silhouette swings legs of a leg's width, not a walking stick; letting go pays (the eager hand that lets go over a crowd beats the same hand that never does by 7 % or more), the eager hand empties the house on some nights and not on half or more, and a frenzy comes under 1.8 times a night; the eager bot plays it through, and a revisited box opens again and can be finished again |
| `jetty` | box 7's rules (Still Water): every kind of fish, met with the tackle of its time in the eager bot's game, is lost by someone who only holds the reel and landed by a quick hand that lets go when the line is red and leans against a run; leaning keeps a carp out of the lilies; leaning against a run loads the line less and with it more; a big pike held hard through a jump throws the hook; hold, let go, hold pumps a sulking wels off the bottom; a tench in the lilies is held there and led out by leaning the other way; the first fish lands in 8 to 35 seconds and buys something; the bank rod rings, is played by hand, and a fish left too long gets off; a night without a lantern passes six times as fast; a revisited jetty keeps its book and tackle and the Old One bites again. `util/jetty/naive.mjs` prints the whole measure (four people, every kind, at its meeting and three purchases later) |
| `panes` | box 8's rules (Not Responding): nothing runs down before the first touch; a window held still eats nothing, a moved one eats and its copies cost memory; a read-only file hardly minds a window held over it and minds a thrown one twice as much; the scanner's beam shuts the window in the hand, costs memory and mends the files it passes, and eating the shield ends it; out of memory ends the run and keeps the KB; the last file of a disk leads to the next machine, also when the crash itself takes it; the same thumb without aiming takes at least a tenth longer, a wide screen plays about as long as a tall one, and `revisit` gives a full last machine |
| `offer` | box 9's rules (But Wait, There's More): a cut sorts every sample point into exactly one piece, on its own side of the planes the view cuts with; each piece pays the full price, a whole thing nothing, a first cut down the middle double; a tough thing takes fewer strokes with a sharper knife; the dotted line counts three times, damage stays from show to show, and the show that breaks the demonstration pays its evening again; the microphone costs two seconds; a vase left whole pleases its owner; BUT WAIT needs a full meter, drops seven things one after the other and stops the clock; the replay cuts again; aimed strokes earn more than waving; the tape opens once and a revisit goes back on air with everything bought |
| `china` | box 10's rules (All Breakages Must Be Paid For): a room nobody touches stands still in all five places, and nothing runs down before the cloth is shown; a dresser that is charged goes over, breaks what is on it and takes its neighbour along; lifting the cloth in time makes him furious, everything pays double and he runs faster, and if he gets the cloth the fury and some temper are gone; every run ends; pieces broken in one accident pay a bonus; pillars keep their cracks, the last one brings the house down and opens the next place; he is never stuck for longer than 1.6 seconds in whole games; the tower loses six storeys, then the last walk ends in *tink* and the box opens once; going back sets the tower up again; a hand that aims and lets go in time beats one that is stubborn or blind |
| `novice` | for a box whose core brings `bots.novice` (someone playing for the first time: slow, unsure, often off target): on three seeds something new within two minutes and at least six new things in ten minutes; it runs with `pacing` |
| `perf` | in Chromium, not in the default run: every box in a late and full moment on a phone (390×844 at twice the pixels), measured from outside the box: canvas and WebGL draw calls a frame, and for a 2D box the main thread's work a frame, each against the budget in the suite (what it measured in November 2026 and about a third more); in Unwelcome Guests' crowd, a crowd the rules stack on one spot is drawn standing apart (fewer than four in five of the close pairs left, by 60 units at most) |
| `browser` | in Chromium: a first visit shows the title box, opening it lands in box 1, finishing a box lands in the next, the save remembers both, an old save whose box 2 was put in after it was past finds that box on the shelf (and not the draft it once opened) and goes on into it after playing box 1 again, and every box starts and runs without errors on a phone and a desktop, Keep Off the Grass thins its grass when the blades make frames slow and only then, and moves through every place it has (street, three shows, cup final, midnight) without an error; every box, saved early, in the middle and seconds before its end, comes back from a reload with everything bought and earned (once from a hand-made save, once through the page's own save), Starter's recipe box is put away in its finale, Tilt never loads with a thumb on the board, and a box opened just before the page closed goes on into the next one |

When a box ships, append its id to `SHIPPED` at the top of the suite. A box whose rules can break quietly
gets a suite of its own here, named after its id.

## Image Placeholder Generator

```sh
npm run test:placeholder                               # or: node test/image_placeholder_generator.mjs
node test/image_placeholder_generator.mjs parse links  # named suites only
npx http-server -p 8099                                # the page suite needs it, and is skipped without it
```

`image_placeholder_generator.mjs` runs the DOM-free `<script id="core">` block of `tools/image_placeholder_generator.html`
in Node's `vm`, the same text the page hands its encoding worker. The page promises an image of exactly the size typed,
in the format picked, that looks like its preview, from input as people paste it, and that links written by the old page
still open what they described.

| suite | what it checks |
| --- | --- |
| `parse` | one side as typed: px, spaces, thousands marks in four styles, decimals rounded and said so, other scripts' digits, zero, negative, junk, empty, above 16,384; a pasted pair (`300 x 250px`, `1920,1080`, `1920 by 1080`) split; the side and area limits at 1×, 2× and 3× |
| `color` | hex of every length with and without `#`, CSS names against the CSS Color 4 table, `rgb()`/`rgba()`, alpha, junk; WCAG contrast against published pairs |
| `label` | the size label (`1200 × 630`), blank text, line breaks, the 1,000-character cap, file names, byte sizes |
| `layout` | auto text size with a fake font: lines inside 80 % of the width, the block inside 62 % of the height, the largest such size, words kept whole while they fit, nothing lost; fixed size wraps and reports overflow; 1 × 1 to 16384 × 16384 |
| `svg` | well-formed, sized, escaped, gradients and alpha as SVG understands them, a data URL that decodes back and is safe inside CSS `url()` with either quote |
| `links` | every key the old page wrote (`w h bg1 bg2 txt text fs gt`) and its odd values, new keys (`fmt scale`), new links round-tripping with defaults left out, damaged saved settings |
| `page` | in Chromium at phone size: the example on arrival with Download on the first screen, typing and pasting a pair, errors by their field without a layout jump, presets with Undo and Ctrl+Z, PNG/JPG/WebP/SVG downloaded and decoded at the right size with real magic bytes, SVG and PNG agreeing pixel for pixel away from the text, @2x, transparent JPG on white, an old link, reload, copied link and data URL, dark mode, no console errors, no request leaving the site |

The colour names were read once from Chromium's canvas and spot-checked here against the specification's table; the
layout checks use a fake font so they do not depend on the machine's fonts.

## Aspect Ratio Calculator

```sh
npm run test:aspect                                  # or: node test/aspect_ratio_calculator.mjs
node test/aspect_ratio_calculator.mjs ratio solve    # named suites only
npx http-server -p 8099                              # the page suite needs it, and is skipped without it
```

`aspect_ratio_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/aspect_ratio_calculator.html` in
Node's `vm`, the same text the page hands its Web Worker for pasted lists. The page promises a correct ratio with its
common name, a correct other side, and an honest word whenever a number is rounded or a name is only close. Expected
reductions and resizes come from Python's `fractions` module, an implementation independent of the page's.

| suite | what it checks |
| --- | --- |
| `arith` | exact fractions: reduction agrees with an independent Euclid on 20,000 random sizes; floor, ceil and round on halves and negatives; floats from numbers far beyond 2^53 |
| `parse` | one box as people fill it: units, stray spaces, either decimal separator, thousands in five styles, digits of other scripts, full-width forms, an O for a zero, negative, zero, empty, junk, too long, and that every refusal is a short line saying what would be accepted |
| `pairs` | one string holding a size: `1920x1080` to `3.840 x 2.160 Pixel` (a German shop's 4K) and `1920,1080` from a CSV, labels, named sizes (4K, 1080p, A4, Letter), and how an ambiguous separator is read against the other side |
| `ratio` | reduction of 45 published resolutions; names exact, within 0.5 % (1366 × 768 is ≈ 16 : 9, 0.05 % wider) and never approximately one of the exact-only shapes (2048 × 858 is scope, not an ultrawide monitor); portrait flips; every table entry and every size it lists names itself; decimals in film style |
| `solve` | the other side for 16 resizes; width to height and back on 5,000 random ratios; the exact sizes nearby; rounding to the nearest whole number with the drift it costs |
| `frame` | fit, fill and crop against hand-worked cases, and on 2,000 random frames: fit fits and touches, fill covers and touches, crop keeps the target shape, everything centred |
| `format` | whole numbers, short decimals, small fractions (3413 1⁄3), ≈ and two places for the rest, small values keeping their digits, a decimal comma, plain digits for the clipboard |
| `list` | a pasted column or spreadsheet (tabs, CSV, semicolons, junk lines); a million lines read to the cap in well under a second |
| `page` | in Chromium at phone size: the worked example on arrival, results while typing, the clipboard getting just the number, a pair pasted into one box split across both, errors by their box that clear what depended on them, leaving "1920 : ?" rather than a blank, without moving anything above, presets and swap undone by Ctrl+Z, a reload bringing the last values back, a list paste becoming a table (200,000 lines to the cap), dark mode, no console errors and no request leaving the site |

Each core check was seen failing on purpose: a Euclid that stops at 1, a 1 % tolerance, exact-only shapes matched
approximately, ambiguous separators always read as decimals, rounding half down, fit scaled by the larger factor, the
ratio's terms swapped, typos refused, the CSV pair rule removed, fractions shown as decimals, the wrong nearby step, the
list cap ignored and other scripts' digits left unread.

## Date Calculator

```sh
npm run test:datecalc                                # or: node test/date_calculator.mjs
node test/date_calculator.mjs parse between          # named suites only
npx http-server -p 8099                              # the page suite needs it, and is skipped without it
python util/date_calculator/make_vectors.py          # re-make test/date_calculator.vectors.json (pip install holidays python-dateutil numpy)
```

`date_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/date_calculator.html` in Node's `vm`. The
page promises a day count, calendar breakdown, working-day count and added date a stranger can trust without checking
elsewhere, and that it reads a typed date the way it was meant. Expected values live in `date_calculator.vectors.json`,
built by `util/date_calculator/make_vectors.py` from Python's `datetime`, `dateutil.relativedelta`,
`numpy.busday_count`/`busday_offset` and the `holidays` package, none of which share code with the page. Never edit the
JSON by hand.

| suite | what it checks |
| --- | --- |
| `calendar` | every day of years 1-9999 round-trips through the day number; weekday, day of year and ISO week of 800 random days |
| `between` | 2,000 date pairs (whole range, month ends, leap days): days, and years/months/days with and without the end date, against `relativedelta`; hand cases such as 31 Jan to 1 Mar and 29 Feb to 28 Feb (a year, as 29 Feb + 1 year is 28 Feb); reversed dates negative |
| `add` | 1,500 month and year additions clamped to the month end as `relativedelta` does; days, weeks; out of range; fractions refused |
| `workdays` | 1,500 spans against `busday_count`, four weekend shapes and three holiday tables, with and without the end date; the O(1) count against counting one by one; a holiday on a weekend subtracted once, not twice; 9,999 years in under 50 ms |
| `addwork` | 1,500 working-day additions against `busday_offset` rolled as Excel's WORKDAY (start not counted, result a working day, 0 returns the start), negative too, with holidays; a million working days fast; an all-weekend week an error, not a hang |
| `holidays` | US federal, England & Wales, Scotland, Northern Ireland and Germany 1991-2060, every weekday holiday equal to `holidays` (one documented difference: St Andrew's Day 2006, before its Act); Easter against a published list; a New Year observed in the year before |
| `parse` | ISO, timestamps, `14.03.2026`, `3/14/2026`, `03/04/2026` read by the reader's order and flagged, two-digit years, month names in five languages, weekdays and ordinals, full-width and Arabic-Indic digits, today/tomorrow, 30 February with a plain reason and a fix, empty, junk, too long |
| `amount` | the amount box: `90`, `-30`, `1,000`, `3 months`, `2w`, `10 Werktage`; half days, unknown units and huge numbers refused |
| `format` | the words under the result: 1 day, 0 days, 1 year, thousands separators |
| `page` | in Chromium at phone size with a fixed clock: the worked example on arrival above the fold, live results, the end-date switch, an error by its field without moving the result, the holiday settings folded away and their list, add mode clamping, a typed unit and sign moving to the list and the switch, a reload keeping the inputs, the hero saying what is missing instead of an old result, no console errors and no request leaving the site |

Each core check was seen failing on purpose: no month back-off in the breakdown, weekend holidays subtracted, months
overflowing instead of clamping, the wrong window for the working-day week jump, Juneteenth a year early, a Saturday
US holiday moved to Monday, dotted dates read in the reader's order and the two-digit-year pivot moved.

## Subnet Calculator

```sh
npm run test:subnet                                  # or: node test/subnet_calculator.mjs
node test/subnet_calculator.mjs parse edges          # named suites only
npx http-server -p 8099                              # the page suite needs it, and is skipped without it
python util/subnet_calculator/vectors.py             # re-make test/subnet_calculator.vectors.json (standard library only)
```

`subnet_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/subnet_calculator.html` in Node's `vm`.
The page promises the right network, usable range, host count, mask and wildcard for whatever people paste, IPv6
written the RFC 5952 way, the fewest CIDR blocks for a range, and an honest type for the block. Expected values live in
`subnet_calculator.vectors.json`, built by `util/subnet_calculator/vectors.py` from Python's `ipaddress` module, which
shares no code with the page. Never edit the JSON by hand. The browser checks live in `subnet_calculator.page.mjs`.

| suite | what it checks |
| --- | --- |
| `vectors` | 3,000 IPv4 and 3,000 IPv6 address/prefix pairs (network, last address, mask, wildcard, size), 1,600 ranges against `summarize_address_range`, 3,000 IPv6 texts compressed, expanded and round-tripped |
| `parse` | `/n`, masks, wildcards, `netmask`, labels, full-width digits, odd dashes and slashes, brackets, zone ids, leading zeros, ranges four ways and a short last octet, address and mask picked out of ipconfig / ifconfig / `ip addr` output with the gateway checked against the block; half-typed input is `partial` not an error; every error says what would be accepted; huge pastes refused fast |
| `format` | RFC 5952's own rules one by one (longest run, first of equal runs, no `::` for one group, lowercase), mapped addresses dotted |
| `edges` | /0, /30, /31 (RFC 3021), /32, /127, /128, both ends of both spaces, host bits set, the last of 4,194,304 and of 2^32 subnets by index, every mask round trip |
| `types` | the IANA special-purpose registries: RFC 1918, CGNAT, loopback, link-local, the three TEST-NETs, benchmarking, multicast, reserved, ULA, documentation (both IPv6 prefixes), Teredo; blocks that straddle are "Mixed", not mislabelled |
| `text` | counts with separators and powers of two, short names for huge counts, PTR names (RFC 3596's example), reverse zones and when a block is not on a boundary, the copied report |
| `page` | in Chromium at phone size: the example above the fold, live results, the stepper rewriting the field with undo working, a mask kept a mask, arrow keys, an error by the field without moving the card and the old result marked as old with copy off, partial input red only on blur, IPv6, ranges, a pasted ipconfig block, a 2^32 split paged and jumped, copy all and copy link, the address never in the URL unasked, a reload and a shared link, empty, a huge paste, dark mode, no console errors, no request leaving the site |

## Escape the Maze

```sh
npm run test:maze                         # or: node test/escape_the_maze.mjs
node test/escape_the_maze.mjs maze seed   # named suites only
```

`escape_the_maze.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` block of
`games/escape_the_maze.html` in Node. The page builds its hedges, its parchment map, the daylight it gives you and the
links people share from what that core generates, so a maze with a sealed-off pocket, a second hole in the outer hedge,
or a seed that quietly yields a different maze would break the game in ways one look at one maze would not show.

| suite | what it checks |
| --- | --- |
| `maze` | on 69 mazes (every level size, the daily size, 4 × 4 and 20 × 20): every cell reachable, walls agree from both sides, the outer hedge closed except one gate opening outward from a perimeter cell, the start on the south edge facing an open way, the gate the farthest allowed perimeter cell, `shortest` equal to the BFS distance plus the step out and to the length of `shortestPath` |
| `moves` | `canMove` only through open sides and off the grid only through the gate; `sight` runs straight and stops at hedges |
| `seed` | the same seed gives the same maze, different seeds differ, and golden hashes pin `garden-1`, `garden-7` and a daily seed - a generator change silently changes every level and every shared link, so updating them must be deliberate |
| `walk` | free walking on desktop: random walkers (with lunges) pushed out by `collide` never end up inside a hedge and leave the hedge ring only through the gate; a walker following the shortest way through cell centres at walking speed is never stopped, so every corridor is wide enough |
| `pace` | an explorer bot that walks toward the light with memory, at a human-ish 0.32 s a step, 0.3 s a quarter turn and 0.7 s per junction, finishes every level inside 85 % of daylight on 24 mazes each, daylight is never absurdly generous, and it grows level by level; stars are 3 by sunset, 2 by 1.5 × daylight, 1 after |


## Skyline

```sh
npm run test:skyline               # or: node test/skyline.mjs
node test/skyline.mjs drop pacing  # named suites only
```

`skyline.mjs` runs the DOM-free `<script id="core">` of `games/skyline.html` (SkyCore) in a vm,
with no browser and no dependencies.

| suite | what it checks |
| --- | --- |
| `wave` | the moving slab's triangle-wave swing is continuous with period 4 × RANGE, axes alternate, speed only rises and is capped |
| `drop` | every drop of 3,000 bot towers across plan levels and all three slab types: the placed floor and the sliced-off piece tile the slab in hand exactly, the gliding slab carries its window grid and a placed floor keeps the grid it was seen with (windows never move once set), the placed floor never overhangs the one below, perfects snap only inside the window, auto-align only inside its own window and without changing the floor, growth only on a long chain and never past the lot, a miss only when nothing overlaps, each strut saves exactly one miss, every placed floor pays |
| `systems` | storm calm, build-up and endless escalation, shutters and weathering, wind speeding the slab; the vault fills, pays once and empties; golden slabs at their chance and multiplier; rush hour; the crane's aim tightening with a floor; prerequisites inside their branch; slab types locked behind their plan; overdrive; and that every plan and architect level changes something |
| `city` | plots are unique and each new one is on the frontmost diagonal, so an older tower can never hide the one being built |
| `economy` | plan and architect costs rise and stop at max, levels are clamped, rent per floor, the offline cap and night shift, a clock running backwards pays nothing, blueprints need a tall tower and grow with the city, achievements are earned once |
| `pacing` | bots tapping with a normal timing error (60, 35 and 18 ms), with build time feeding the storm: prints median and p90 height and perfect rate, and fails if a casual tower leaves 6-25 floors, a decent one 15-60, or skill or plans stop paying. Then a whole career per bot - runs, rent between them, buying the cheapest open plan - and fails unless the first plan comes after the first tower and a decent player can found a new district for 5 blueprints within 4-90 minutes |
## Markdown to HTML Converter

```sh
npm i --no-save markdown-it@14.1.0          # once; the same version the page loads from jsDelivr
npm run test:markdown                       # or: node test/markdown_converter.mjs
node test/markdown_converter.mjs spec gfm   # named suites only
```

`markdown_converter.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` block of
`tools/markdown_converter.html` in Node's `vm` with markdown-it, the same text the page hands its Web Worker for
inputs over 200,000 characters, and warns if the page pins a different markdown-it than `node_modules` holds. The page
promises HTML a stranger can paste into a CMS or an e-mail without checking it elsewhere, so the expected values come
from the published specs: `test/fixtures/commonmark-0.31.2.json` is spec.commonmark.org's `spec.json`, and
`test/fixtures/gfm-extensions.json` holds the table, strikethrough, autolink and task-list examples cut from
github/cmark-gfm's `test/spec.txt`.

| suite | what it checks |
| --- | --- |
| `spec` | all 652 CommonMark examples pass with the GFM extensions on; autolinks change exactly the four examples with bare URLs, the safe-HTML default exactly the ones with script, style, handlers or `javascript:`, and nothing dangerous survives in those |
| `gfm` | the GFM extension examples; five autolink edge cases where linkify-it is stricter than cmark-gfm are pinned so a change shows; task items loose, ordered, nested and with markup |
| `safety` | ~45 XSS vectors (entity-encoded and split schemes, svg/math, srcdoc, srcset, CSS expressions, unclosed and nested tags) come out inert, while details, kbd, sub/sup, aligned images, mailto/relative/#links, data:image, styles, comments and video stay byte-identical; removals are counted and named |
| `contract` | the old page's (marked 15 + DOMPurify) output for the inventory's inputs, and the two deliberate differences (`javascript:` links stay text; footnotes are not an extension) |
| `options` | defaults, migration of the old `markpro-settings`, breaks, autolinks without bare domains, smart quotes, GitHub heading slugs and the "auto" rule that adds ids only when the text links to `#something` |
| `hints` | the warning for rows that look like a table but are not one, not inside code or setext headings, at most three, and the one-tap fix that keeps alignment (a missing column takes the last one's) and leaves a real table |
| `indent` | the indented layout (on by default) adds only leading spaces, never inside `<pre>`, on all 652 + 23 spec examples |
| `rich` | the inline styles the e-mail/Docs copy adds to tables, code and quotes, and nothing else |
| `edges` | BOM, CRLF, bare CR, tabs, NUL, null input, astral characters, UTF-8 byte counts, titles and file names, the download wrapper, a 1 MB input, 5,000-deep quotes, 20,000 asterisks and 5,000 unclosed links |
| `editor` | the toolbar's text transforms and the selection each leaves |

## CSS clip-path Generator

```sh
npm run test:clippath                    # or: node test/css_clip_path.mjs
node test/css_clip_path.mjs parse geo    # named suites only
```

`css_clip_path.mjs` runs the DOM-free `<script id="core">` block of `tools/css_clip_path_generator.html` in Node's `vm`.
The page promises that a pasted clip-path is read the way a browser reads it, that the line it writes is the shortest
correct form of what is on screen, and that the outline it draws is exactly the area the browser clips. Expected
numbers are worked by hand from CSS Shapes 1/2, CSS Values 4 `<position>` and CSS Backgrounds 3 radius scaling.

| suite | what it checks |
| --- | --- |
| `parse` | round trips of every shape form; what people paste (a whole rule with a `-webkit-` line, `!important`, newlines, capitals, unitless zeros, exponents, a reference box before or after); `rect()` and `xywh()` rewritten as the `inset()` they draw; mixed units said out loud |
| `position` | one, two and four value positions, keywords in either order, edge offsets in % and px, and the nine invalid forms |
| `errors` | 40 refusals, each naming the bad token and what would be accepted: missing units, other units, `calc()`/`var()`, too few points, doubled commas, a missing or extra `)`, a decimal comma (refused rather than misread), `path()`/`shape()`/`url()` |
| `format` | zero as `0%` / `0`, four decimals at most, float dust, keyword radii, highlight keys, and that a written value parses back to the same model |
| `geo` | circle % of √(w²+h²)/√2, closest/farthest-side (also from outside the box), overlapping insets halved, `round` % against the reference box, radii scaled down together, paths |
| `edits` | drags snapped to the step and clamped to the box, add on any edge including the closing one, never below three points, arrow-key nudges, radius/centre/side/corner handles and where they sit; flips (inset sides and corners swap, twice is identity); unit switches rounded to the snap step; a px shape following a resized element; alignment pull onto other points' lines; the one-tap “Add )” landing inside a pasted rule, not after its `}` |
| `units` | % ⇄ px for every shape (the circle on its diagonal basis), keywords kept, round trip stable |
| `presets` | every preset parses, is written canonically, stays in the box and does not cross itself |
| `huge` | 20,000 points parse and write in well under half a second; half a megabyte of junk fails fast with a short message |
| `fuzz` | 4,000 random strings: never a throw, anything accepted writes back stably and draws without NaN |
| `browser` | Chromium clips a box with every preset and 18 awkward values and a canvas fills the page's outline: they must agree to 4 pixels (they agree exactly). Then the real page at desktop and phone size: worked example and Copy without scrolling, typing updates the preview, an error keeps the text and the last good shape, unfinished text survives a reload, preset, drag, add by dragging a midpoint, undo/redo, arrow keys, Delete, units, a decimal-comma width, a px circle staying centred when the element becomes 120 × 120 (and the height field not moving while the width is typed), 120x120 in one field, a paste mid-line replacing the box, a px polygon from a design tool offering its frame as the element size, a missing ) previewing the fixed line and offering “Add ) and copy”, Add ), flip, 5,000 points shown as text only, no console errors, no request leaving the page |

The `round` percentage basis was found by the `browser` suite: the first core resolved it against the inset rectangle,
as a reading of the spec suggests, and differed from Chromium by 6,713 pixels.

## UUID Generator

```sh
npm run test:uuid                       # or: node test/uuid_generator.mjs
node test/uuid_generator.mjs named rfc  # named suites only
npx http-server -p 8099                 # the page suite needs it, and is skipped without it
```

`uuid_generator.mjs` runs the DOM-free `<script id="core">` block of `tools/uuid_generator.html` in Node's `vm`. The page
promises UUIDs laid out exactly as RFC 9562 says, v3/v5 equal to every other implementation, batches that never repeat
and (v7, v6) sort in creation order, and a checker that reads what people paste. Expected v3/v5 values and v1 fields come
from `test/uuid_generator.vectors.json`, written by Python's `uuid` module; MD5 and SHA-1 are checked against Node's
`crypto`; the rest are RFC 9562 Appendix A.

| suite | what it checks |
| --- | --- |
| `hashes` | MD5 and SHA-1: RFC 1321 / FIPS 180 examples, every input length 0–299 (all padding boundaries) and 1 MiB against Node's `crypto` |
| `rfc` | the Appendix A examples: v3 and v5 of `www.example.com`, v1, v6 and v7 at 2022-02-22 19:22:22Z built and decoded, nil, max, the four namespace IDs |
| `named` | 96 v3/v5 values equal Python's (empty name, non-ASCII, emoji, 1,000 characters, a trailing space, a custom namespace); case and spaces are part of the name |
| `generate` | 20,000 each of v4, v7, v1, v6: version and variant bits, no repeat, v7/v6 sorted as text; every free v4 bit set 50 % ± 2 %; 200,000 v7 in one frozen millisecond still increasing and borrowing at most a few ms; a clock that steps back; v1 node random with the multicast bit; the 48-bit v7 maximum |
| `parse` | what people paste: braces, `urn:uuid:`, quotes, a trailing comma, no hyphens, any case, stray space; refusals naming the bad character, the digit count, misplaced hyphens, a letter O, full-width letters, 100,000 characters of junk |
| `inspect` | nil, max, every version 1–8 and an undefined 9, the four variants, v1 time against Python to the 100 ns, time zero (1582-10-15), the largest v1 and v7 times, a real MAC told from a random node |
| `format` | case, no hyphens, braces, single and double quotes, URN, a custom separator kept literal (`$&`, `<b>`) and out of the case change; every output parses back |
| `exports` | TXT, CSV, JSON, SQL, JavaScript, XML stay valid with quotes and markup in the values; the file name; a million lines in a few seconds |
| `count` | thousands separators of four kinds, too many clamped with a word, zero, negatives, `1e3` and words refused; 100,000 formatted v7 in a few seconds; progress reported |
| `page` | in Chromium at phone size: a v4 and Copy on screen on arrival and Copy putting exactly it on the clipboard, a format change keeping the same UUID, a bad count keeping the last list usable and saying so, a million made in the worker with Cancel over the dimmed last list and a JSON download of a million distinct v4, v5 opening on the RFC example and updating per line as you type, a trailing space pointed out, names surviving a reload, `?v=7&n=3`, the checker, dark mode, no console errors and no request leaving the page |

## Zalgo Text Generator

```sh
npm run test:zalgo               # or: node test/zalgo_text_generator.mjs [marks generate stable fit remove settings edges]
```

`zalgo_text_generator.mjs` runs the DOM-free `<script id="core">` of `tools/zalgo_text_generator.html` in
Node; no browser or server. It holds the three mark sets to the canonical combining classes of U+0300–036F
(written into the suite from Python's `unicodedata`, Unicode 15.1: above = 230/232/216, through = 1,
below = 220/202/240) and checks that no mark changes under NFC, that the typed letters come back intact
under any setting (emoji, ZWJ families and flags never split, nothing on spaces or line breaks, pasted
Zalgo cleaned rather than piled onto), that a setting is the average marks per letter, that the same seed
gives the same text and typing more only adds marks, that "fit to" stays within the limit and thins
rather than empties, that "remove" keeps accents typed as one letter and other scripts' marks, and that
saved settings of any shape load. Also runs the core without `Intl.Segmenter`.

## Character Map

```sh
npm run test:charmap             # or: node test/character_map_explorer.mjs [data names cross notations parse search text storage page]
python util/character_map/build.py   # rebuild data/character_map/unicode.txt (needs the network, or --cache DIR)
```

`character_map_explorer.mjs` runs the DOM-free `<script id="core">` of `tools/character_map_explorer.html` in
Node against the real `data/character_map/unicode.txt`, which `util/character_map/build.py` builds from the
Unicode 17.0 UCD (UnicodeData, NameAliases, Blocks), the WHATWG named character references and CLDR's English
keywords; never edit it by hand. It holds the data to Unicode 17.0's published count of 159,801 graphic and format
characters, checks names and code point labels (`<reserved-0378>`, `<noncharacter-FFFE>`, Hangul names by the
§3.12 algorithm with the standard's PWILH example) and cross-checks every name against Python's `unicodedata`
(skipped without python3). Every notation it hands out is decoded again by something independent of it: Buffer
for UTF-8, `decodeURIComponent`, `JSON.parse`, JavaScript's own parser for `\u…` and `\u{…}`, the entity list.
`parse` covers what people type (U+, 0x, &#…;, &name;, \u, \U, \x, \N{…}, CSS escapes, %-bytes, UTF-8 bytes,
bare digits read both ways, pasted text, typos with a suggestion, codes past U+10FFFF); `search` fixes what must
come first for everyday words; `storage` the migration of the old page's `favorites`/`recentChars` keys. The `page`
suite starts its own static server and drives the page in Chromium at phone size (skipped without Playwright).

## Pixel Art Editor

```sh
npx http-server -p 8099              # only the ui suite needs it
npm run test:pixelart                # or: node test/online_pixel_art_editor.mjs [color dims line shapes fill resize scale import stroke history storage ui]
```

`online_pixel_art_editor.mjs` runs the DOM-free `<script id="core">` of `tools/online_pixel_art_editor.html` in
Node: Bresenham lines against hand-checked vectors (including the old page's own (0,0)–(5,2)), Zingl's ellipse held to
its bounding box, both symmetries, the ideal curve and a closed outline, a 4-connected fill that must not leak through
a diagonal wall and must fill black onto transparent (the old page could not), resizes that add or trim pixels and never
stretch, integer upscales with exact block edges and partial alpha, an import that recognises its own 2×–16× exports and
reduces a photo to fit 256, strokes without gaps, mirror and pixel-perfect corners, history that restores canvas sizes,
and storage that survives a round trip and refuses junk. The `ui` suite (needs the server, Playwright and python3 with
Pillow; skipped without them) draws through the real page, downloads the PNG and decodes it with Pillow, checks that a
second finger takes back the first finger's stroke, that a reload restores the drawing, that the downloaded PNG opens
back pixel for pixel, and that nothing is requested from another host.
## Chord Identifier

```sh
npm run test:chord                         # or: node test/chord_identifier.mjs
node test/chord_identifier.mjs name spell  # named suites only
VERBOSE=1 node test/chord_identifier.mjs hear   # print the hit rate of each synthesized-sound kind
```

`chord_identifier.mjs` runs the DOM-free `<script id="core">` of `tools/chord_identifier.html` in Node's vm.
`parse` and `tab` cover note names and tab as people type them (Unicode accidentals, solfège, German H/Fis/Es,
run-together letters, chord symbols typed by mistake, a megabyte paste). `name` holds the reference table of
lead-sheet names, open guitar shapes and inversions, and checks that note order above the bass and doubled notes
never change a name. `spell` checks root letters and chord-tone spelling; `round` turns every chord symbol the
page knows, at all 12 roots, into notes and names them back. `hear` synthesizes chords (bright, dull, noisy,
out of tune, a phone microphone without its low end) and requires a hit rate for each; it is seeded, so a change
in the numbers means the detector changed. `page` needs Chromium and `npx http-server -p 8099` and is skipped
without them.
## Moonhop

```sh
npm run test:jump                # or: node test/jump.mjs [world rules pacing]
VERBOSE=1 node test/jump.mjs pacing   # print the bot's heights, causes of death and landings by kind
```

`jump.mjs` runs the DOM-free `<script id="core">` of `games/jump.html` in Node; no browser or server. `world`
builds the course for 40 seeds to 4,000 m and holds it to the one promise an endless bouncer makes: the chain of
solid clouds never asks for more than `T.maxGap` (well under a bounce), no puff cloud is load-bearing, and no solid
cloud anywhere is a dead end (from each one the chain is in reach above). It also checks that nothing crowds, the
lane above the start is clear, glooms keep their distance from the chain, and each thing the game teaches (spring,
puff, drifter, wisp, balloons, comet, gloom) first appears by a fixed height. `rules` pokes one bounce at a time:
bounce height, one-way clouds, edges, puffs, wisps, springs, both rides, stomp versus side hit, blasting through
off a spring, shooting, wrap-around, finger drag, the idle roof, falling out, the camera that never goes down,
and coming home: passing `T.homeM` (the moon, where the Beyond band starts) fires `home` exactly once per run.
`pacing` lets an attentive bot (it shoots glooms above it, takes springs and rides) climb 24 seeds and checks the
spread of heights, that it seldom stalls, and that glooms, puffs and drifters each carry a real share of the play.

`test/pixelate.mjs` runs the DOM-free `<script id="core">` block of `tools/pixelate.html` (Pixelate Image), whose promise is
that every block is the opacity-weighted sRGB average of the picture's own pixels under it, on one grid anchored at the
top-left, that only the marked areas change, and that marked areas grow out to whole blocks so none is cut. Block colours are checked against a brute-force reference on random
pictures with partial edge blocks and random opacity, plus hand-worked vectors (checkerboard, half-clear red, 1x1); every
pixel inside and outside random areas (dragged backwards, past the edge, empty, overlapping); greyscale, sepia, inverted,
strength and round dots; "1 pixel per block"; the block sizes people type (12 px, 12,5, 1,000, -3); the slider scale;
pictures shrunk to what a browser can hold; files refused with a reason; safe file names; settings and `?size=` links.

## Text to Sound

```sh
npm run test:textsound                           # or: node test/text_sound_visualizer.mjs
node test/text_sound_visualizer.mjs notes marks  # named suites only
npx http-server -p 8099                          # the page suite needs it, and is skipped without it
```

`text_sound_visualizer.mjs` runs the DOM-free `<script id="core">` block of `tools/text_sound_visualizer.html` in Node,
the same text the page hands its Web Worker to render sound. The page promises that a text always plays the same
melody, by a stated rule (a = C3 up the C-major scale to z = G6, punctuation as low beats), that what the roll draws is
what is heard, and that the WAV it saves is a real WAV of that sound. Letter timings are checked against values
measured on the previous page, which the remake keeps; frequencies against A4 = 440 Hz; the rendered pitch with a
Goertzel filter, independently of the synth code.

| suite | what it checks |
| --- | --- |
| `fold` | which characters sound and as what: a-z either case, accents, ß = ss, ligatures, full-width forms, Kelvin sign, Cyrillic and Greek by their Latin spelling, typographic quotes and … as marks; digits, emoji, CJK, Hebrew and symbols silent |
| `notes` | the letter table as names, MIDI and Hz; timings and loudness of hello, HeLLo hello, a newline and a hyphenated word as measured before; counts; words read in Latin reported |
| `marks` | each mark's note and loudness; a mark sounds where it stands (the old page stacked every repeat on the first one); runs step 0.1 s |
| `speed` | 50 % and 200 % scale every start and length and never the pitch; junk speeds fall back |
| `edge` | empty, spaces, silent-only, one letter, a 1000-letter word capped at 16 letters' length, 112,000 characters stopping at 5:00 on a word boundary, zero-width characters, lone surrogates, null |
| `render` | every sound renders the same samples twice, without NaN, peaking at 0.9, no longer than the melody and its ring-out; a held "a" sounds at C3 and is silent before it starts; tone 0 < 50 < 100 in brightness; speed of a long render |
| `wav` | RIFF header fields byte by byte, 16-bit clipping, volume, an empty WAV |
| `misc` | file names, durations as text, share links round-tripping and clamping bad values |
| `page` | in Chromium at phone size: the example on arrival with Play on screen, counts while typing, the error state and its fix, silent characters named and Привет → privet, Download giving a RIFF/WAVE file named after the text, Play and Stop, text and sound over a reload, a share link opened and then not overriding later edits, Copy link, a 560,000-character paste, no console errors and no request leaving the site |

## Sound Effect Generator

```sh
npm run test:soundeffect                              # or: node test/sound_effect_generator.mjs, about 20 seconds
node test/sound_effect_generator.mjs voice links      # named parts only; all but `page` run without a browser
```

`sound_effect_generator.mjs` runs the DOM-free `<script id="core">` of `tools/sound_effect_generator.html` in Node and then the page in Chromium, over a server of its own.
Nobody who works here hears the page, so everything it promises is held in numbers.

| part | what it checks |
| --- | --- |
| `voice` | 24 sounds of jsfxr, 24 samples of each, to five decimals: the synthesis is that of sfxr |
| `links` | codes, links and JSON of sfxr.me, links of this page, in the middle of a message, damaged, or no sound at all; a sound from its link is the same sample for sample |
| `families` | what each pad's name promises, measured in 40 rolls of each: a coin steps up, a laser falls, a siren repeats; none silent, too deep for a phone's speaker, or beyond hearing; hardly two alike; "Similar" stays near |
| `render` | the same samples every time, noise too; one peak level; no click at the end; pitch and notes measured in the wave; every value at both ends of its range |
| `files` | WAV and ZIP field by field, file names |
| `page` | a phone's first screen, all buttons and keys, names, undo and redo, locks, the kept list, two tabs, damaged and full storage, and the sounds people kept with the page as it was before December 2026: 12 of them against that page's own WAV files |

The golden values are in `sound_effect_generator.json`. `sfxr`: npm's jsfxr 1.4.1 with `Math.random` replaced by the page's `dice(1)`, `sound_vol` .25 and its gain of e^.25 − 1
divided out. `old`: the WAV files of the page at commit 12fec762, `Math.random` replaced the same way before each. They are not to be re-recorded from the present page: they are what it is compared with.

## Temperature Converter

```sh
npm run test:temperature                             # or: node test/temperature_converter.mjs
node test/temperature_converter.mjs vectors input    # named suites only
```

`temperature_converter.mjs` runs the `<script id="core">` block of `tools/temperature_converter.html` in Node's `vm`: the
fixed points of all six scales in every direction, the working shown next to each answer, the ways people write numbers
(`1,5`, `1.234,5`, `350F`, `−40`) and what is refused, numbers that read back as printed, and the slider's mapping. `page`
drives it in Chromium with a server of its own: it opens at the top with the answer on a phone's first screen, picking a
scale keeps the number, a wrong entry leaves no old result standing, Ctrl+C is left alone, and saves of the old page are kept.

## Unix Timestamp Converter

```sh
npm run test:unix                            # or: node test/unix_converter.mjs
node test/unix_converter.mjs vectors refuse  # named suites only
```

`unix_converter.mjs` runs the `<script id="core">` block of `tools/unix_converter.html` in Node's `vm`: numbers in every unit,
ids with a time inside, and dates in the spellings of programs, logs and emails ("12/25/2026 at 5:30 PM, New York time");
dates and times that do not exist are refused with the reason and never rolled over; random moments in six zones written in
ten spellings by Node's own `Date` are read back, hours the clocks skip or repeat included; everything the page prints reads
back as itself. `page` drives it in Chromium with a server of its own: the timestamp is on a phone's first screen, nothing on
the page goes on showing an earlier answer when an input cannot be read, a pasted list gets a table, old links and saved zones work.
When a new spelling is misread, add it to `vectors` (or `refuse`) first.

## Plant care plan (Bloomplan)

```sh
npm run test:bloomplan            # or: node test/bloomplan.mjs, about ten seconds
node test/bloomplan.mjs find days # named suites only
```

`bloomplan.mjs` runs the DOM-free `<script id="core">` block of `tools/bloomplan.html` in Node: the table of 157 plants, the search by name,
the days, the reading of an AI answer, the calendar file and the PDF, which the page writes itself. The suite holds two lists of ids, the
plants of the table that stand on the ASPCA's lists of toxic and of non-toxic plants for cats and dogs (read in December 2026, by genus and
older names). **A plant added to the table goes into one of them after a look at aspca.org, or gets the code `unk` or `bad`**; the language
model's word on pets is never used, it called a philodendron harmless. `days` compares three years of every plant in six settings with the
interval the page prints. `page` starts its own server, plays the AI itself and checks that no request leaves the browser unless AI is asked,
and that it then carries only the name. The days themselves are estimates and are not proven by any test.

## E Number Converter

```sh
npm run test:enumber                          # or: node test/e_number_converter.mjs, about ten seconds
node test/e_number_converter.mjs exact input  # named suites only
npx http-server -p 8099                       # the page suite needs it
```

`e_number_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/e_number_converter.html` in Node's `vm`.
The page promises that a number in E notation, scientific notation, words, a game suffix, aa letters or plain digits comes
out in every other form exact to the last digit, and that it says how it read what games or countries write differently.
Names come from Wikipedia's "Names of large numbers" (short and long scale, Conway-Wechsler above vigintillion), the default
start of aa (10^15) from the FAQs of two publishers, and the digits are checked against BigInt, never against the page's own
code. A spelling that is misread goes into `input` first. `old` holds what the page gave before its remake, when aa began
at 10^6: its `#v=` links still mean that. `huge` guards the time as well: a regular expression over a million pasted
characters once took minutes.

## Roman Numeral Converter

```sh
npm run test:roman                                # or: node test/roman_numeral_converter.mjs
node test/roman_numeral_converter.mjs grammar     # named suites only
npx http-server -p 8099                           # the page suite needs it, and is skipped without it
```

`roman_numeral_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/roman_numeral_converter.html` in
Node's `vm`, the same text the page hands its Web Worker for long pasted lists. The page promises a number written
correctly in Roman numerals, a numeral read correctly or refused with the rule it breaks, and the working for each.
Expected values come from published lists, an independent greedy encoder and the textbook validating regexes, never
from the page's own code.

| suite | what it checks |
| --- | --- |
| `vectors` | 40-odd published values both ways (Wikipedia's examples, Super Bowls, film years) and the vinculum up to 3,999,999 |
| `encode` | every number 1..3,999,999 against a greedy encoder written in the suite; the working adds up and spells the numeral; reading back gives the number without a note |
| `grammar` | all 137,256 strings of one to six letters from IVXLCDM: accepted exactly when the strict or the additive (IIII, VIIII, XXXX, MMMM) regex accepts them, a note exactly on the non-standard ones, and every refusal names its rule |
| `input` | spaces, thousands in five styles, a decimal comma, digits of other scripts, full-width, Unicode numerals (Ⅻ, ↀ, ↁ), dotted letters, overlines and macrons, zero, negative, decimal, exponent, too large, badly grouped, empty |
| `text` | a numeral or number inside a sentence (Louis XIV, Super Bowl LIX, chapter 12), and capitalised words made of numeral letters (Did, Civil) not taken for numerals |
| `dates` | numeric and Roman dates both ways, the separator kept or chosen, lowercase, a zero or malformed part refused, 1.000.000 still a number |
| `list` | a pasted column: one result per line and a blank where unreadable; 120,000 lines capped at 100,000 with the count, and progress reported |
| `page` | in Chromium at phone size: this year as the labelled example, the result above the fold, results while typing, copy, an error in place of the result without moving anything, the suggestion button and undo, case and separator kept over a reload, `?q=` and `#` links, a 40,000-line paste read in the worker, dark mode, no console errors and no request leaving the site |


## Image Background Remover

```sh
npm run test:background                           # or: node test/image_background_remover.mjs
node test/image_background_remover.mjs fg page    # named suites only
npx http-server -p 8099                           # the page suite needs it, and is skipped without it
```

`image_background_remover.mjs` runs the DOM-free `<script id="core">` block of `tools/image_background_remover.html`
in Node's `vm`, the same text the page hands its worker. The model (ORMBG, loaded from Hugging Face) is not under
test; everything the page does with its matte is: tidying it, the Edge control, the touch-up brushes, edge colour
correction and the file that comes out. The page suite runs with `?engine=fake`, a soft ellipse in place of the
model, so it needs no download and no network.

| suite | what it checks |
| --- | --- |
| `size` | photos over 16.7 MP scaled with their shape (10000 × 10000, 48 MP, a 100000 × 10 strip), what the model is fed |
| `resize` | bilinear resize at pixel centres: hand-worked values, identity, constant planes, a ramp stays monotone |
| `matte` | specks and far haze dropped, soft pixels near the subject kept and faded, two subjects kept, an empty matte left alone, speed |
| `edge` | the Edge LUT at every setting: monotone, ends fixed, higher keeps less (the old Detection Precision direction) |
| `compose` | restore and erase, the later stroke winning, restored pixels in the photo's colour, touch-ups surviving the Edge control |
| `stamp` | the soft brush: centre, rim, radius, dirty rectangle, strokes off and across the image edge |
| `blur` | the running-sum box blur against a naive mean on random planes, radius 0 to wider than the image |
| `fg` | blur-fusion foreground estimation against `image_background_remover.vectors.json`, and a true composite whose green rim must at least halve |
| `export` | crop box, coverage, flattening onto a colour, packing the saved masks |
| `text` | colour parsing, download names (paths, dots, non-ASCII, reserved characters, 200 characters), byte labels |
| `sniff` | file kind from its first bytes for twelve formats, an SVG with BOM, prolog or comment, and text that is no picture |
| `page` | in Chromium: the example on arrival, a chosen and a pasted photo cut out, PNG with alpha, JPG on a colour, crop to subject, erase with undo and redo, Edge, the job back after a reload, a text file and an unreadable HEIC refused on the picture, start over, the old `theme` key, phone buttons in the first screen, no console errors and no request leaving the site |

`image_background_remover.vectors.json` holds four small pictures and the foreground colours that Forte & Pitié's
reference code (`FB_blur_fusion_foreground_estimator_2`) gives for them, with `cv2.blur` replaced by an in-bounds mean
over a (2r+1)-wide window, the box the page uses. To re-record it, run that code with numpy and
opencv-python-headless on the `rgba` and `alpha` arrays in the file, with the radii `max(4, round(45·s))` and
`max(1, round(3·s))` where `s` is the long side / 1024, and keep solid and empty pixels at the photo's own colour.


## Radial Spectrum Visualizer

```sh
npm run test:radial                                   # or: node test/radial_spectrum_visualizer.mjs
node test/radial_spectrum_visualizer.mjs bands wav    # named suites only
npx http-server -p 8099                               # then: node test/radial_spectrum_visualizer.mjs browser
```

The page draws a spectrum, and nobody can tell from a picture whether the bar at 1 kHz is 1 kHz. Its
arithmetic lives in the `<script id="core">` block of `tools/radial_spectrum_visualizer.html`, which the
suite runs in Node's `vm` against references that do not come from the page.

| suite | what it checks |
| --- | --- |
| `fft` | the radix-2 FFT against a direct DFT, Parseval, a size that is not a power of two refused |
| `spectrum` | the AnalyserNode definition in the Web Audio spec: Blackman (alpha 0.16) end and centre values, a bin-centred full-scale sine at 20·log10(0.21) dB, its neighbour at 20·log10(a1/4), side lobes, 6.02 dB per halving, silence |
| `bands` | log band edges 30 Hz–16 kHz, tones at 60 Hz–12 kHz peaking in their own band at their own level, interpolated (not stepped) bass bands, 44.1 kHz, -Infinity and NaN bins, the dB window, bass boost and treble lift curves |
| `motion` | the old per-frame smoothing turned into a time constant: same decay per 60 fps frame, same fall at 30 and 144 fps |
| `settings` | the old page's defaults, clamping, decimal comma, units, typographic minus, colours, an empty or inverted dB window (which crashed the old page), long and non-ASCII titles, prototype keys |
| `helpers` | time display (hours, Infinity, NaN), which files count as audio (missing MIME types, video, PDFs, images), safe download names, MP4-before-WebM recorder choice, frame layouts, mirrored band angles |
| `wav` | the RIFF/WAVE header field by field, interleaving, clipping, NaN |
| `webm` | Duration written into a live-stream WebM's Info as MediaRecorder leaves it: in ms or the file's TimecodeScale, Info and a sized Segment resized, clusters untouched, a second pass in place, non-WebM bytes left alone |
| `demo` | the seeded demo score: deterministic, in time, kicks on the beat, the break, the bass range |
| `browser` | in Chromium (needs the server): the core spectrum against Chromium's own AnalyserNode within 0.5 dB on the same three-tone signal, a 1 kHz tone played through the page lighting the 1 kHz bar and nothing six bands away, a real Chromium WebM taking the Duration and ffprobe reading it back, no request leaving the origin, no console errors |

## HTML Link Extractor

```sh
npm run test:linkextractor                       # or: node test/html_link_extractor.mjs
node test/html_link_extractor.mjs decode resolve # named suites only
```

`html_link_extractor.mjs` runs the page's DOM-free `<script id="core">` (LinkCore) in Node. The core carries
its own HTML tokenizer, so it can run in a Worker on big pages and report the source line of every link. What
it promises is that it finds the links a browser finds, with the same `href` and anchor text. The `browser`
suite checks that against Chromium's DOMParser on about 40 hand-picked awkward documents plus 300 seeded fuzz
documents, so nothing in it is a hand-written expectation. It needs Playwright's Chromium and is skipped
without it. Two rules in that comparison are deliberate. The parse is prefixed with a comment, because
Blink's DOMParser fast path decodes `&copy=1` inside attributes against the spec, while the full parser that
page loads use follows it. And a browser's clones of an open `<a>` (from `<a href=x>one<p>two</a>`) count as
the one link they are in the source.

| suite | what it checks |
| --- | --- |
| `copied` | what becomes of a page copied from the browser (`fromCopy`): every link, its text and `rel`, images, addresses that are no links; source code from an editor or view-source stays source; the guess which site it was |
| `paste` | in Chromium with its real clipboard: copy a page, paste it by key and by button, a second page takes the first one's place, Ctrl+Z, and what is said when no relay answers |
| `decode` | character references: the WHATWG table, legacy names without `;`, the attribute rule, numeric edge cases |
| `tokenize` | attributes, comments, raw-text and RCDATA elements, stray `<`, tags cut off at the end |
| `contract` | the old page's sample inputs, and each place the new one deliberately differs from it |
| `resolve` | `<base href>`, the page address, the canonical/og:url guess, protocol-relative and whitespace hrefs |
| `classify` | internal/external/same page/schemes, anchor-text fallbacks, `<area>`, SVG, srcset, source lines |
| `text` | bare URLs in plain text: trailing punctuation, parentheses, Markdown |
| `export` | CSV (the old columns first, formula guard), TSV, Markdown, JSON, display decoding |
| `big` | a 1.6 MB page under a time limit, very long hrefs, pathological input |
| `browser` | agreement with Chromium's parser, as above |

## Getting Up Here

```sh
npm run test:gettingup                       # or: node test/getting_up_here.mjs (about a minute)
node test/getting_up_here.mjs physics route  # named suites only
node test/getting_up_here.mjs --record       # find the route again after changing the course (slow: tens of minutes)
```

`getting_up_here.mjs` runs the DOM-free `<script id="core">` block of `games/getting_up_here.html` (the course and the
physics of the tub, the sailor and the boat hook) in Node, on the Planck.js build the page ships in its `<script id="planck">`
block. No browser, no server. What breaks quietly here is
physical: a tweak to friction or arm strength that makes one ledge impossible, a new beam that lets the tub tunnel,
a slope it can no longer rest on. None of that shows on a screenshot.

| suite | what it checks |
| --- | --- |
| `physics` | same input same climb to the bit (snapshots rebuild the Planck world identically), the tub rests on flat ground and on a slope without creeping, a shove along the shingle comes to rest, a pogo off flat ground rises 1.2–4.5 m, a planted hook holds the tub up without bobbing, the sea floats it |
| `solid` | flailing the hook for six seconds on every leg of the course never buries the tub or the hook in rock |
| `course` | sections climb in order, standing on the gallery is the summit and is announced once, a 12 m drop is one fall |
| `route` | replays `getting_up_here.route.json`, a hand's keyframes per leg (points in the world, reached along eased paths, held in between) found by a cross-entropy search, from the shingle to the lamp, and wants the tub at rest in each leg's region |
| `softlock` | slow, only when named (`node test/getting_up_here.mjs softlock`, about an hour): lets the tub come to rest on every free spot of a 0.6 × 0.8 m grid, gives a hand random moves from each rest, and wants every rest to reach the bot's route or the sea by some chain of such moves. A rest that cannot is a pocket a player would be stuck in for good |

The route is the proof that the course can be climbed by a hand moving the hook, leg by leg. Change the course or
the physics and the replay fails at the first leg that no longer works; `--record --resume` keeps the legs that still
replay and searches on from there, and a leg the search cannot climb is a leg to redesign, not to tune around.

## Image to ASCII Converter

```sh
npm run test:ascii                               # or: node test/image_to_ascii_converter.mjs
node test/image_to_ascii_converter.mjs braille   # named suites only
```

`image_to_ascii_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/image_to_ascii_converter.html`
in Node. Its promise is that each character stands for how light that patch of the picture looks, in a shape
that keeps the picture's proportions in a monospace font, and that what is copied is what is shown. No Chromium
or server needed.

| suite | what it checks |
| --- | --- |
| `srgb` | sRGB decoding (IEC 61966-2-1) and CIE L* against published values, every 8-bit value round-tripping |
| `filter` | the box filter's weights against brute-force overlaps, means preserved, averaging in linear light |
| `grid` | rows for a width, square braille dots, the 1,000-line cap, 1-pixel-high and 1x1 images |
| `mapping` | lightness to ramp on dark and light backgrounds, transparency always blank, monotone gradients |
| `adjust` | auto levels, brightness, contrast, invert, and the "faint logo" hint |
| `braille` | dot bits against the Unicode chart, U+2800 for blank cells, Floyd-Steinberg keeping a grey's tone |
| `ramps` | Paul Bourke's ramps quoted exactly, custom ramps read by code point (emoji stay whole) |
| `colour` | cell colours averaged in linear light, grey mode, transparent pixels not bleeding colour |
| `widths` | the widths people type (`80 cols`, `72,6`, `1,000`, `9000`) and the errors for the rest |
| `output` | code-block fences, HTML export escaped and showing exactly the copied text, file names |
| `settings` | saved settings that trust nothing |
## Image to Sketch Converter

```sh
npm run test:sketch                                # or: node test/image_to_sketch_converter.mjs
node test/image_to_sketch_converter.mjs blur pencil  # named suites only
```

`image_to_sketch_converter.mjs` runs the page's DOM-free `<script id="core">` (Sketch) in Node; no browser or server
needed. Expected values come from outside the page: BT.601 luma weights, the W3C Compositing and Blending Level 1
color-dodge definition, XDoG as Winnemöller, Kyprianidis & Olsen (2012) publish it, and a Gaussian convolved directly
in the test, which every blur path of the page (exact kernel, four fractional box passes, the shrunk copy for wide
blurs) must match. The whole pencil pipeline is rebuilt in the test from those pieces and compared pixel by pixel.

| suite | what it checks |
| --- | --- |
| `luma` | BT.601 weights; transparent pixels land on white paper, not black |
| `dodge` | the W3C color-dodge cases, including backdrop 0 against source 1 |
| `blur` | box variance equals σ², impulse responses and whole images against a true Gaussian, flat images, 0×0 and 1×1 |
| `pencil` | dodge(gray, gauss(255 − gray))^γ × contours, rebuilt independently; flat areas paper, flat black black; sliders only darken |
| `render` | every style at odd sizes is opaque and the right size, deterministic, transparent input is paper, garbage options act as defaults, paper colours, progress |
| `styles` | ink outline inks edges and leaves flats blank, charcoal edges dark, hatching is lines (also bottom-left of tall images), colour pencil keeps hue |
| `scale` | a full-size render shrunk matches the preview render (settings are fractions of the long edge) |
| `fit` | download size caps: never upscale, keep the aspect, area limit for iOS |
| `names` | download file names from camera, non-ASCII, reserved-character and empty names |
| `saves` | saved settings: broken JSON, clamping, partial saves, round trip |
| `links` | `?style=` and `#style=` links, old and alternative style names |

## Metadata Cleaner

```sh
npm i --no-save pdf-lib@1.17.1           # for the pdf suite; the same version the page loads
npm run test:metadata                    # or: node test/metadata_cleaner.mjs
node test/metadata_cleaner.mjs formats pdf   # named suites only
```

`metadata_cleaner.mjs` needs no browser and no server. It runs the page's `<script id="core">` in Node
and holds it to the three promises the page cannot show: what it lists is really in the file (GPS read
to the right decimal), the clean copy has none of it left (searched as raw bytes, not just as fields),
and the picture or sound is untouched (same bytes, no re-encoding).

| suite | what it checks |
| --- | --- |
| `exif` | Exif/TIFF reading against published conversions: DMS to decimal, hemispheres, byte orders, loops, 0,0 placeholders |
| `formats` | real files made by Pillow, exiftool and ffmpeg (`metadata_cleaner.fixtures.json`, which says how): what is listed, what is left, data identical |
| `built` | structures built here from the specs: every PNG text chunk, APNG, JPEG trailers and APP segments, WebP flags, stacked MP3 tags (ID3v2 twice, APE, Lyrics3, ID3v1), a 70 KB Ogg comment that forces re-pagination, FLAC last-block flag, an iPhone-style HEIF, the zip |
| `oracle` | exiftool must find no privacy tag in any clean fixture, ffmpeg must decode it to the same md5 (skipped, not passed, when they are not installed) |
| `pdf` | a PDF with info, custom keys, XMP, a GPS-tagged photo inside, a comment author and an incremental update: nothing of it left in the bytes; encrypted and signed PDFs |
| `broken` | empty, foreign, renamed, cut-off and bit-flipped files, and a 40 MB JPEG against the clock |
| `page` | the markup: no third-party hosts beyond the CDNs, no network in the core, the pinned pdf-lib |

The fixtures are small real files kept as base64. To change one, regenerate it with the tool named in the
file's `_how` and re-run `formats` and `oracle`.
## Physics Simulator

```sh
npm run test:physics                               # or: node test/physics_simulator.mjs
node test/physics_simulator.mjs motion contact     # named suites only
```

`physics_simulator.mjs` runs the page's DOM-free `<script id="core">` (the 2D rigid-body engine, its presets, scene
links and number parsing) in Node; no browser or server needed. The page promises motion a student can check with a
calculator, so expected values come from textbook formulas, never from the engine: free fall √(2h/g), projectile range
2·vx·vy/g, a slide to rest after v²/(2μg), the incline threshold tan θ = μ and g(sin θ − μ cos θ) beyond it, a disc
rolling at g(sin θ − c cos θ)/1.5, rebound height e²·h, the pendulum period 2π√(L/g)(1+θ²/16), and the one-dimensional
collision formulas. A full run takes a few seconds.

| suite | what it checks |
| --- | --- |
| `motion` | free fall on Earth and the Moon, projectile range, pendulum period and amplitude, energy kept by elastic bouncing, every readout term (½mv², ½Iω², mgh, mass from 100 kg/m²) |
| `contact` | bounce heights for circles and boxes, bounce 0, sliding distance and keeping flat, frictionless sliding, incline hold and slide, rolling without slipping, momentum and restitution in equal and unequal collisions, a rolling ball stopping, fixed shapes staying put |
| `stacks` | columns of 5, 10 and 14 boxes standing for 10 s, the Tower preset untouched, the starter's frame standing alone and falling when the ball arrives |
| `cradle` | the first impact leaves four balls at rest and sends the last off at √(2gL(1−cos 45°)); 10 to 20 s later the middle still hangs still; energy within 1% |
| `presets` | every preset built in full, finite and inside the 8 × 5 m box after 10 s; gravity per preset; dominoes all fall; the slingshot's band lets go |
| `parse` | the gravity people type (`9,81`, `9.81 m/s²`, `.5`) and the refusals, with an example in the message |
| `scenes` | save/load round trip, strings and the slingshot band surviving, hostile scene data (bad shapes, 5000 bodies, script in labels, bad joints), clamped settings, scenes from a wider box scaled, `#preset=`/`#g=`/`#s=` links |
| `edges` | shapes refused (zero, negative, too thin, 2 or 99 sides, infinite), convex hull, a shape made inside a ramp eased out rather than fired out, tapped shapes lifted clear, the 400-shape limit and its speed, pin and release, erasing a cradle ball, zero g under the ceiling, no tunnelling at g = 50, fixed steps whatever the frame time, picking with a finger's slack |

## ASCII Camera

```sh
npm run test:asciicamera                 # or: node test/ascii_camera.mjs [suite ...]
```

`test/ascii_camera.mjs` runs the DOM-free `<script id="core">` block of `tools/ascii_camera.html` in Node; no browser or
server. The page promises that each character stands for the average brightness of its patch, that the art keeps the
picture's shape in 1:2 monospace cells, and that what is copied is what the screen shows. Checked: Rec. 709 luma and the
sRGB transfer function; the box average against brute force on random pictures, including grids finer than the picture;
transparency as empty paper; rows per width; auto levels ignoring outliers and leaving flat pictures alone; brightness and
contrast by the CSS Filter Effects formulas; the unsharp mask; ink-measured character choice against a brute-force nearest search;
the ordered dither between neighbouring characters keeping the average ink and giving the same text for the same frame; braille's
dot numbering and the ordered dither's grey levels; mirror and flip; text that keeps leading spaces, drops trailing ones
and never splits an emoji; colour modes; typed widths (` 120 cols`, `64,0`), custom sets and hostile saved settings.
The `INK` table in the core was measured from JetBrains Mono Regular in Chromium, drawn the way the page draws a glyph
(cell 1 × 2, glyph centred, alpha summed); re-measure it the same way if the font or the glyph placement changes.
## Mind Meter

```sh
npm run test:mindmeter                  # or: node test/mind_meter.mjs
node test/mind_meter.mjs scale gens     # named suites only
```

`mind_meter.mjs` runs the DOM-free `<script id="core">` of `games/mind_meter.html` in Node; no browser,
no server. Eighteen tests share one 0-100 scale, one save and one profile, so a change in one corner
moves another without anything on the page looking wrong.

| suite | what it checks |
| --- | --- |
| `scale` | every test's scale runs the right way (a slower Trail never reads higher), spans 0-100, names its typical raw score; the verdict words match the meter's 40-60 band |
| `save` | bests kept with each test's own direction, history trimmed without losing the best, junk in localStorage dropped, and the old page's `humanBenchmarkScores` / `humanBenchmarkHistory` migrated with unit conversions, idempotently |
| `profile` | domain and index averages, and which test "Next up" offers |
| `gens` | every trial generator over hundreds of seeds: one right tile per matrix and every rule holding, chiral shapes in Rotation, real counts in Count, right sums, unsolved scrambles, distinct options everywhere, and seed determinism |
## QR Code Reader

```sh
npm i --no-save zxing-wasm@3.1.6 qrcode@1.5.4   # only for the decode suite; skipped without them
npm run test:qrreader                             # or: node test/online_qr_code_reader.mjs
node test/online_qr_code_reader.mjs url wifi      # named suites only
```

`online_qr_code_reader.mjs` runs the DOM-free `<script id="core">` of `tools/online_qr_code_reader.html` in Node:
what a decoded string means and whether it is safe to act on. Expected values come from each format's own definition
and examples, and from independent implementations (Node's `url.domainToUnicode`, BigInt MOD 97), never from the page.
The `decode` suite draws codes with the `qrcode` package and reads them with the same zxing-wasm build the page loads
from jsDelivr (it fails if the installed version differs from the page's pin), using the page's own `READER_OPTIONS`.

| suite | what it checks |
| --- | --- |
| `url` | where a link really goes: subdomain split, two-level suffixes, http, IP, ports, the `user@host` decoy, Cyrillic look-alikes shown encoded, honest IDNs shown in Unicode, short links, bare hosts, `javascript:`/`data:` never openable |
| `puny` | the RFC 3492 sample strings and agreement with Node's IDNA |
| `wifi` | `WIFI:` escapes, field order, quotes, open/WEP/WPA3/enterprise networks |
| `contact` | vCard 2.1 (quoted-printable), 3.0, 4.0 and MECARD, folding and escapes, the .vcf saved |
| `mail` `phone` `geo` `event` `otp` | RFC 6068, 3966/5724, 5870 and 5545 examples, MATMSG/SMSTO forms, the Google Authenticator key URI |
| `pay` | IBAN check digits (ECBS examples, BigInt cross-check), EPC069-12 GiroCode, Swiss QR-bill, BIP 21 |
| `text` | empty, blank, non-ASCII, a 200 000 character payload, product barcodes |
| `history` | the `scanHistory` key: the old page's `{text, timestamp}` entries load as they are, corrupt JSON and wrong types never break the page, 2FA secrets never stored, cap of 50 |
| `summary` | the one-line history rows never show a password or account number and keep a fake link's verdict |
| `decode` | pixels to text and back: non-ASCII, 1500 characters, inverted codes, two codes in one image, a blank image |


## Dice Roller

```sh
npm run test:dice                         # or: node test/dice_roller.mjs
node test/dice_roller.mjs odds table      # named suites only
npx http-server -p 8099                   # the page suite needs it, and is skipped without it
```

`dice_roller.mjs` runs `<script id="core">` (notation, rolling, odds) and `<script id="solids">` (the solids and the throw) of
`tools/online_dice_roller.html` in Node's `vm`. The page draws the numbers first and then turns each die within its own symmetry, so that a
simulated throw ends on them: the suite reads every die back off its final pose. It takes about fifteen seconds.

| suite | what it checks |
| --- | --- |
| `read` | what people type, `2W6`, `4D6 drop the lowest`, `d20 adv + 5`, `6x 4d6dl1`, and that the canonical text reads back to the same roll; what is refused, and in which words |
| `roll` | dice given by hand: keep, drop, explode, reroll, successes, precedence, rounding down |
| `odds` | 45 rolls against every outcome counted one by one; published averages (advantage 13.825, 4d6 drop lowest 12.2446); a thousand dice stay fast |
| `fair` | bits that would favour low numbers are drawn again; chi-squared over 600,000 dice |
| `table` | opposite sides add up; 3,000 throws: the side on top is the number drawn, upright and not mirrored, no snap at the end, all dice on the table and apart |
| `page` | (Chromium) first screen on five window sizes, a tap, advantage, mixing, typing, errors, saved rolls, two tabs, reload, damaged saves, links, a table of no size |


## Decision Wheel

```sh
npm run test:decisionwheel                  # or: node test/decision_wheel.mjs
node test/decision_wheel.mjs wheel parse    # named suites only
npx http-server -p 8099                     # the page suite needs it, and is skipped without it
```

`decision_wheel.mjs` runs the DOM-free `<script id="core">` of `tools/decision_wheel.html` in Node's `vm`. The page
promises a fair pick: every line has the same chance, the name it announces is the one under the pointer, and the list
a person typed is never lost. Uniformity is checked with chi-squared tests from a seeded generator (the page itself
draws from `crypto.getRandomValues`), and the absence of modulo bias with a generator crafted to hit the rejected range.

| suite | what it checks |
| --- | --- |
| `random` | rejection sampling rejects exactly the biased top values; chi-squared for n = 2, 3, 7, 10, 37 and over whole planned spins |
| `wheel` | 40,000 planned spins of 1 to 500 segments: the planned winner is the segment under the pointer, the pointer stops at least a fifth of a segment from any line, turns are whole and clockwise; easing is monotone; removing a winner closes the gap under the pointer |
| `sound` | every tick is a peg on the rim reaching the pointer: 400 random spins run forward through the eased motion land on a peg at each tick time; ticks never closer than 60 ms, none after the stop, exactly one per peg without the gap rule; the synthesized tick decays about 12 dB in 16 ms and has the energy per band of a recorded prize-wheel tick (within 4 points); spins turn 3–5, 5–8 or 8–12 times with cubic ease-out |
| `parse` | one entry per line: CRLF, CR, U+2028, no-break and zero-width spaces, emoji, duplicates kept and reported, the 1,000-entry cap, the offer to split a one-line `a, b, c` or a spreadsheet row, a million lines in under a second |
| `colors` | no two neighbouring segments share a colour, the wrap-around included, n = 1 to 400 |
| `text` | label cutting never splits an emoji or flag; natural, accent-insensitive sort; shuffle keeps every entry |
| `share` | `#entries=` links round-trip `&`, `#`, `%`, `+` and unicode; broken links are ignored |
| `state` | the `decisionWheel` key round-trips; the old page's `wheelSegments`, `wheelHistory`, `spinDuration`, `soundEnabled`, `confettiEnabled` migrate; corrupt JSON and a throwing `localStorage` fall back to the example |
| `page` | (Chromium) the real page at phone size: a real 2 s spin with seeded random numbers plays a tick within 30 ms of each peg passing the pointer in the spin the suite plans for the same seed, picks the entry it planned, and plays none with sound off; example on arrival, Spin above the fold, six spins whose winner tops Results and whose colour is the pixel under the pointer, remove and undo, the split offer, reload, a shared link, the old page's saved list, no console errors, no outside request |

## Flashcard Maker

```sh
npm run test:flashcards                     # or: node test/flashcard_creator.mjs
node test/flashcard_creator.mjs parse sched # named suites only
npx http-server -p 8099                     # the page suite needs it, and is skipped without it
```

`flashcard_creator.mjs` runs the DOM-free `<script id="core">` of `tools/flashcard_creator.html` in Node's `vm`. The
page promises that a pasted list becomes exactly the cards a person meant, that every export reads back to the same
cards, and that the schedule is Anki's SM-2 variant counted in local calendar days. Scheduling values were worked out by
hand from Anki's published rules (start ease 2.5, floor 1.3, Hard ×1.2, Easy ×1.3, half the lateness credited on Good).

| suite | what it checks |
| --- | --- |
| `parse` | separator guessed from the whole text (tab, dash family, `=`, `:`, `;`, `|`, `,`, blank-line paragraphs), a line without it falling back to another one, `# ` headings as categories, hyphenated words, CRLF/CR/U+2028, BOM, no-break and zero-width spaces, emoji, RTL, HTML kept as text, unsplittable lines reported by line number |
| `quoting` | spreadsheet quoting: cells with tabs, commas, newlines and `""`, unclosed quotes left as text |
| `files` | the old page's JSON (junk entries, numeric fronts, garbage due dates, Leitner boxes), CSV with a header row, German `;` CSV, TSV, Anki text exports with headers, HTML and tags; empty and malformed files refused without touching the deck |
| `export` | CSV (RFC 4180, BOM, CRLF), Anki file headers and quoting, Quizlet paste format, JSON in the old page's shape plus SM-2 fields |
| `roundtrip` | 400 random awkward decks through editor text, Anki, CSV and JSON and back; progress follows an edited card |
| `dates` | leap days, year ends, DST weeks, relative wording |
| `sched` | new/review/lapse/relearn intervals, ease bounds, lateness, the 100-year cap, practice of cards not yet due changing nothing, button previews, an unbiased shuffle |
| `stats` | reviews per day and a streak that breaks after a missed day |
| `share` | `#d=` links (deflate + base64url) round-trip unicode and long decks; damaged links throw |
| `huge` | 100,000 lines, 30,000 unclosed quotes and a 400 kB line in bounded time |
| `page` | (Chromium) the real page at phone size: example above the fold, typing over it, undo, a study round with Again/undo/finish, keys dead on the finish screen, reload, a shared link with Undo, a damaged link, the old page's storage (with stored HTML) migrating, corrupt storage, no console errors, no outside request |
| `page` | (Chromium) the real page at phone size: a real 2 s spin schedules its clicks on the original rhythm (within 40 ms) up to the stop, and none with sound off; example on arrival, Spin above the fold, six spins whose winner tops Results and whose colour is the pixel under the pointer, remove and undo, the split offer, reload, a shared link, the old page's saved list, no console errors, no outside request |


## Pixel Art Animator

```sh
npm run test:pixelanimator                    # or: node test/pixel_art_animator.mjs
node test/pixel_art_animator.mjs gif project  # named suites only
npx http-server -p 8099                       # the page suite needs it, and is skipped without it
```

`pixel_art_animator.mjs` runs the DOM-free `<script id="core">` of `tools/pixel_art_animator.html` in Node's `vm`. The
page promises that the GIF and sprite sheet it downloads are the drawing its preview plays: same pixels, same
transparency, same timing. Its GIF encoder is hand-written (no CDN), so every GIF is decoded by Pillow and by
ImageMagick and compared cell by cell; ImageMagick is the strict reader (Pillow forgives an LZW code-size slip that
ImageMagick and ffmpeg reject). Needs python3 with Pillow; ImageMagick is used when installed.

| suite | what it checks |
| --- | --- |
| `color` | hex in 3/4/6/8 digits, with or without `#`, `rgb()`/`rgba()`, spaces and capitals; names and malformed values refused |
| `draw` | Bresenham lines (ends included, no gaps or repeats, same both ways), rectangles, ellipses symmetric in both axes, clipping, mirror |
| `fill` | 4-connected (a diagonal gap is a wall), closed rings, same-colour no-op, a 256 × 256 fill without stack overflow |
| `transform` | flips, wrap-around shift, resize at every anchor (crop and extend, never stretch), alpha threshold on import, upscaling |
| `timing` | GIF delays in whole centiseconds with a floor of 2 (8 fps is 13 cs), holds multiply the rounded length, fps from text and decimal comma |
| `sheet` | sheet size and positions with columns, scale and gap; Aseprite-format JSON; slicing an imported sheet |
| `gif` | one pixel, three frames at ×8 with transparency, disposal (no frame shows through the next), flattening, LZW past 4096 codes, over 256 colours reduced and flagged, exactly 256 lossless, 1 × 1, all-transparent, per-frame delays, progress |
| `project` | save and reopen exactly (pixels, palette, fps, holds), run-length size, hostile files refused, short data padded |
| `history` | undo, redo, the cap, a new action dropping the redo branch |
| `page` | (Chromium) the real page: example on arrival, gap-free strokes, undo/redo, a rectangle, the downloaded GIF equal to the frames pixel for pixel at 256 px, sheet + JSON, reload restores, undo across a resize, a selection moved by exactly 3, an asset-pack strip cut into frames, a non-image refused, no console error, no outside request, the phone layout without scrolling |

## HTML Tag Stripper

```sh
npm run test:tagstripper                  # or: node test/html_tag_stripper.mjs
node test/html_tag_stripper.mjs entities layout   # named suites only
node test/html_tag_stripper.mjs --record          # re-record the innerText vectors (needs Playwright + Chromium)
```

`html_tag_stripper.mjs` runs the DOM-free `<script id="core">` of `tools/html_tag_stripper.html` in Node; no browser,
no server. The core is a reduced HTML Standard tokenizer and tree builder with the full 2,231-name entity table, and a
renderer that follows the Standard's `innerText` algorithm. Its `innertext` profile is checked against Chromium's own
`element.innerText`, recorded in `fixtures/html_tag_stripper.innertext.json` (two documented differences: Chromium turns
`&#x;` into U+FFFD where the Standard leaves it as written). Re-record after a deliberate change with `--record`, which
prints every case where core and browser disagree.

| suite | what it checks |
| --- | --- |
| `entities` | named references from the spec table (multi-code-point ones too), legacy names without `;` and the longest-match rule, the attribute-value exception, numeric references (Windows-1252 for 0x80–0x9F, U+FFFD for 0, surrogates and > 0x10FFFF) |
| `parse` | `a < b` stays text, comments and bogus comments, quoted `>` in attributes, EOF inside a tag, raw text (`script`, `style`, `xmp`, `plaintext`) and RCDATA (`textarea`, `title`), implied end tags (`p`, `li`, `dd`, cells and rows), foster parenting, misnested formatting, SVG/MathML |
| `layout` | the readable profile: blank lines for paragraphs, headings, lists and tables, bullets and numbering (`start`, `reversed`, `value`, `type`), nested indentation, tabs between cells, `pre`, white-space collapsing, hidden content |
| `innertext` | the `innertext` profile against Chromium's recorded `innerText` |
| `options` | link URLs, image alt text, struck-out text (drop, keep, mark), one line, escaped-HTML and JSON-string input, removed counts |
| `sniff` | the guess that pasted text is escaped HTML or a JSON string, and that HTML talking about tags is not |
| `contract` | the previous page's outputs for its own sample inputs, with each deliberate difference named |
| `hostile` | null, 20,000 nested divs, 100,000 `<`, endless attributes, a 60,000-row table and a 5 MB page in seconds, progress reports, BOM, emoji, RTL |
## CSS Unit Converter

```sh
npm run test:cssunits                        # or: node test/css_unit_converter.mjs
node test/css_unit_converter.mjs units text  # named suites only
npx http-server -p 8099                      # the page suite needs it, and is skipped without it
```

`css_unit_converter.mjs` runs the DOM-free `<script id="core">` block of `tools/css_unit_converter.html` in Node's `vm`,
the same text the page hands its Web Worker for large stylesheets. The page promises a correct length in every CSS unit
for the root size, parent size and viewport it states, figures rounded honestly (≈ when digits were dropped), and
stylesheets in which only the property values in the chosen unit change. Expected absolute conversions come from exact
fractions of an inch worked out in the suite with BigInt, not from the page's constants.

| suite | what it checks |
| --- | --- |
| `units` | the CSS Values 4 definitions both ways (1in = 96px = 2.54cm = 25.4mm = 101.6Q = 72pt = 6pc, 12pt = 16px exactly); every pair of absolute units on 3,000 random values against exact fractions rounded half away from zero; rem, em, %, vw, vh, vmin and vmax against hand-worked cases, odd roots, a portrait phone and % of a container; 0 and negatives; round trips through every unit |
| `parse` | one box as people fill it: units in any case and in words, stray and non-breaking spaces, decimal comma, thousands in three styles, a pasted declaration with `!important`, full-width digits, a Unicode minus, exponents, dvh and friends; refusals for empty, junk, `1.2.3`, ch and ex (font-bound), fr, angles, container units, an unknown unit, two values, far too long, beyond a double |
| `format` | rounding on decimal digits (1.005, ±0.03125, 9.99995), float noise not counted as rounding, trailing zeros, tiny values keeping their digits, an exponent past 1e15, -0, the ≈ flag, the working line under the result and the basis line of each unit |
| `context` | settings that cannot work (0, negative, empty, absurd) are named per field in plain words |
| `text` | lists (bare numbers take the chosen unit, other units convert from their own and are counted, % lines and junk are left and reported by line number, values already in the target unit are neither counted nor marked) and stylesheets: selectors, names ending in a length (`var(--space-8px)`), comments, strings, `url()`, `@import`, `@media` conditions (left alone unless asked, and counted), 1px hairlines (kept unless asked), signed values, `calc()`, custom properties, Q and REM in any case, unterminated strings and comments; a 5 MB stylesheet with progress reported |
| `page` | in Chromium at phone size: the worked example on arrival and not stored until touched, the result with its unit, a phone viewport on a phone, the result and its working without scrolling, a tap into the box replacing the example, live results, a typed unit lasting only while typed, errors under their field with every copy disabled and nothing below moving, a setting of 0 named by its field while units that do not need it still convert, presets and reset, a row and Copy putting the value with its unit on the clipboard, swap undone by Ctrl+Z, a copied link and a link opening on its value and settings, the old `conversionHistory` and `darkMode` keys read (a broken history no longer breaks the page), state over a reload, an 8 MB stylesheet in the worker with Cancel, no console errors and no request leaving the site |

Each core check was seen failing on purpose: a cm constant of 37.795 (the old page's), rounding half down, unit matching
made case-sensitive, vmin taken from the width, a lookbehind that lets `-` start a length inside a name, @media conditions
converted by default and the comma-before-three-digits rule removed.
## Text to Speech

```sh
npm run test:tts                          # or: node test/text_to_speech.mjs
node test/text_to_speech.mjs chunks page  # named suites only
npx http-server -p 8099                   # the page suite needs it, and is skipped without it
```

`text_to_speech.mjs` runs the DOM-free `<script id="core">` of `tools/text_to_speech.html` in Node's `vm`. The page promises
that every word of a pasted text is read once, in order, by a voice for its language that runs on the device unless the
person opts into online voices, with the highlight on the word being spoken. Headless Chromium has no voices on Linux, so the
page suite injects `test/text_to_speech_voices.js`, a stand-in `speechSynthesis` that behaves like Chrome's (voices arrive
late with `voiceschanged`, word boundaries with `charLength`, `cancel()` ends with `interrupted`) and records every
utterance in `window.__tts`.

| suite | what it checks |
| --- | --- |
| `chunks` | sentence splits with abbreviations, initials, links, numbers, CJK, Arabic and Devanagari stops; lines as hard breaks; over-long sentences cut at clauses, then spaces, never inside a word, a surrogate pair or a letter and its marks; 400 random texts keep every invariant; 1 MB splits in under 3 s |
| `spoken` | the text given to the voice is as long as the text shown (word positions map 1:1); links read as "link", markdown marks silent, `raw` changes nothing |
| `detect` | 30 texts in 25 languages and scripts; too little text gives no guess |
| `voices` | the local voice for the language, the reader's region, Enhanced/Natural first, novelty and eSpeak last, online voices only when allowed |
| `numbers` | listening time, clocks and "about" phrases at their edges, character and word counts, settings clamped from stored or typed values |
| `page` | (Chromium) example on arrival, every sentence once in order, highlight on the spoken word, pause/resume at the word, click to jump, speed and voice changes mid-sentence, the language warning, online voices hidden until chosen, Esc, reload keeping text, speed and place, clear and undo, paste over the example, .txt/.srt/.html and a refused image, empty and symbols-only text, only-online/no-voices/no-speech browsers, a 1 MB text, the phone layout, no console error, no outside request but fonts |
## Sober Time Tracker

```sh
npm run test:sober                           # or: node test/sober_time_tracker.mjs
node test/sober_time_tracker.mjs count zones # named suites only
npx http-server -p 8099                      # the page suite needs it, and is skipped without it
```

`sober_time_tracker.mjs` runs the DOM-free `<script id="core">` of `tools/sober_time_tracker.html` in Node's `vm`, and again
in child processes with `TZ` set, because the core reads the local wall clock. The page promises the day count a recovery
group would give: the sobriety date is day 0 and each new calendar date adds a day, whatever the time zone, daylight saving
or time of day. Expected counts and year/month/day breakdowns come from Python's `datetime` and `dateutil.relativedelta`,
milestone dates from relativedelta's rule that a missing day becomes the month's last (29 Feb + 1 year = 28 Feb).

| suite | what it checks |
| --- | --- |
| `count` | days and y/m/d against Python for nine starts (1990, a leap day, the 31st, yesterday, today), day 0 until midnight, a time of day that never takes a day away but starts the clock, a start later today or ahead as a countdown, weeks, breakdown text |
| `zones` | noon on day 0 is 12 hours in seven zones from UTC−11 to UTC+14 (the old page started at UTC midnight), the spring gap and autumn repeat in New York, Lord Howe's half hour, milestone dates equal in every zone |
| `milestones` | day and calendar milestones from 29 Feb against Python, last and next, months forward and back, reached from the start of the date, every year chip without a gap, date order, progress between chips, nothing reached before the start |
| `parse` | dates as typed (ISO, compact, day or month first, two-digit years, month names, ordinals, full-width digits), impossible dates named ("February 2025 has 28 days."), junk and 5,000 characters; times with am/pm, `h`, dots, noon, and their refusals |
| `money` | amounts with symbols, spaces and either separator; whole months at the monthly figure and leftover days at a day rounded to cents (so the line on screen can be checked by hand), a week, the old page's 15 a day, nothing before the start |
| `ics` | the calendar file: CRLF, one all-day event per milestone ahead, RFC 5545 escaping, DTSTAMP in UTC |
| `page` | (Chromium, phone size) the example on arrival, not stored, date field on screen; live results for a typed leap day, time and decimal-comma cost; storage in the old `soberTrackers` key and shape; errors held until typing pauses, then next to the field, with the last good count kept, dimmed and labelled, and the saved date untouched; bad input over a reload; Copy; a second tracker that asks for a name and picks a typed list name, remove and undo; support links that fit what was stopped; a milestone day named and the bar from day 0; the old page's saved trackers and earned milestones; a celebration once; six kinds of broken storage (none breaks the page, unreadable data kept aside, names never HTML); links that open on their date without saving; Kiritimati and German date order; no console errors and no request leaving the site |

Checks seen failing on purpose: month addition without clamping to the month's last day, days counted as elapsed 24-hour
periods.

## Memory Match (Neural Overload)

```sh
npm run test:memory                       # or: node test/memory_match.mjs
node test/memory_match.mjs rules pacing   # named suites only
VERBOSE=1 node test/memory_match.mjs pacing   # the bot's progress table and clears by cause
```

`memory_match.mjs` runs the DOM-free `<script id="core">` of `games/memory_match.html` in Node's `vm`. The page is an
incremental memory game whose 35 skills reach into every corner of a round, so a change to one skill can quietly break
the rules of another: a wild card that leaves an orphan nobody can match, a regrowth that never lets a round end.

| suite | what it checks |
| --- | --- |
| `rules` | three pairs on round 1, one shape per set on small boards, a miss, the clock starting on the first flip, a tap turning a shown miss back at once, pairs, the chain, the clear, banking and advancing; triplets waiting for their third card; wild cards completing any set and a board with wilds always clearable; Second Wind then a timeout, a lost round repeating with its pair points kept; Late Start, Glimpse, Drift keeping sets whole, an Overloaded Burst, bounded Regrowth |
| `economy` | costs, requirements (Singularity needs all six capstones), every skill's text, costs that never drop, at least 34 skills, the board cap |
| `save` | damaged saves of six kinds, clamped levels, unknown skills dropped, a JSON round trip |
| `migrate` | the first version's `neural-overload-v1` save: nothing, broken JSON, and a run whose skills are refunded at that version's costs with round, best round, earnings and sound kept |
| `pacing` | a bot that forgets a quarter of what it sees plays 45 minutes of game time buying the cheapest skill: past round 15, fewer than half the rounds lost, shockwave and chain-reaction clears under a quarter of flips, a wide tree; a sharper memory earns more than a poor one |

Checks seen failing on purpose: wild cards that replaced a member of a set (an orphan left with no wild to match it), a
regrowth cap counted from the grown pair total.

## Audio Pitch Shifter

```sh
npm run test:pitch                          # or: node test/audio_pitch_shifter.mjs
node test/audio_pitch_shifter.mjs pitch     # one or more named suites
node test/audio_pitch_shifter.mjs --page=old.html
```

The page promises that the pitch moves by exactly the semitones and cents it shows, that nothing
else moves (length, timing, level), and that the WAV it writes is what the player played. None of
that can be heard reliably - the version this replaced came out 20 to 200 cents off and nobody
noticed. The engine (a peak-locked phase vocoder after Laroche & Dolson, 1999, on a zero-padded
spectrum, with a cepstral envelope for formants), the WAV writer, the Ogg Opus muxer, the sample-rate sniffer and the
shift parser live in a `<script id="core">` block with no DOM; the page's player, its preview worker
and its export workers all run that same block. The suite loads it in Node's `vm`. Signals are
synthesised (tones, chords, a vibrato, bursts, a click, a pulse-train vowel through three
resonators); no recordings are committed. It takes about 14 seconds.

| suite | what it checks |
| --- | --- |
| `fft` | the complex FFT against a direct DFT; the real FFT against the complex one; the inverse round trip |
| `identity` | 0 semitones renders the input bit for bit; both the file shifter and the live one rebuild their input exactly at ratio 1; frame sizes per sample rate |
| `pitch` | 110, 440 and 2500 Hz shifted by -24 to +24 st at 44.1 and 48 kHz, and odd cases at 8, 22.05 and 96 kHz, land within 1 cent, stay clean (SNR 30 dB, 24 below 60 Hz) and keep their level within 1 dB; 440 Hz by -31.77 cents is 432 Hz; seven chords, close bass voicings included, keep every partial within 3 cents; a vibrato keeps its centre and level |
| `timing` | 0, 1, 100, 4097 and 44101 samples come back as many; a tone burst starts and stops within 12 ms of where it did, with silence before it; a click keeps its energy near itself; silence stays silence; block size does not change the output |
| `formants` | a pulse-train vowel shifted -5, +5 and +9 st with formants kept stays on the original envelope (harmonic by harmonic, RMS under 7 dB and well under the error without), while its pitch moves |
| `render` | the original/shifted blend, the volume gain, the reported peak, cancelling from the progress callback, progress that rises to 1 |
| `wav` | 16 and 24-bit headers field by field, values that round-trip, channel interleave, clamping past full scale, the gain argument, dither within one step |
| `ogg` | the Opus download's container: the Ogg CRC against its check value, every page's CRC and sequence, OpusHead (pre-skip, input rate, mapping 0) and OpusTags, packets reassembled from lacing (one over 255 bytes), granules counting pre-skip from 0 and the last one trimming the encoder's padding, end-of-stream on the last page only |
| `sniff` | the sample rate from WAV (with an odd LIST chunk before fmt), AIFF's 80-bit float, FLAC STREAMINFO, Ogg Vorbis, Opus, MP3 MPEG-1 and MPEG-2 frames behind an ID3 tag, and an M4A sample entry; text, tiny input and an implausible rate give 0 |
| `parse` | what people type (+3, −2 with a real minus, 2,5, 3st, 3 semitones, 2 Halbtöne, 50 cents, +15¢, -1 octave, -3 st +15c), tunings (432 Hz, A=432, 440 -> 432) and what is refused with a reason; splitting a total into semitones and cents; labels, the interval words and the file name |

Each check group has been seen failing by planting a bug into a copy of the page: rounding moved
peaks to whole bins without the padded spectrum (26 checks), a latency one sample short (3), moving
a peak by its bin instead of its measured frequency (2), the decimal comma (1), twice the dither (1),
and formants that are never applied (6).


## Aye or Nay

```sh
npm run test:ayeornay                     # or: node test/aye_or_nay.mjs
node test/aye_or_nay.mjs rules quote      # named suites only
```

`aye_or_nay.mjs` runs the DOM-free `<script id="core">` of `games/aye_or_nay.html` in Node's `vm`; no browser,
server or network. The game's promise is that the language model only reads which claims a speech makes and
every vote moves by public arithmetic, so that arithmetic is what it checks: weights, half-then-nothing on
repeats, -2 for a contradiction, the captain cut off, two claims at most, and the quote check that strikes a
claim the speech never made. `bots` is a balance gate: a naive policy must not win, an exhaustive one-speech
greedy must win sometimes, and a beam search clearly more often. Re-tune the deal if it fails.


## Topple

```sh
npm run test:topple                 # or: node test/topple.mjs
node test/topple.mjs physics rules  # named suites only; ROUNDS=100 shortens the bots suite
```

`topple.mjs` runs the DOM-free `<script id="core">` of `games/topple.html` in Node's `vm`; no browser, server or network.
`physics`: a sliding top comes to rest by itself, a hold stops the arrow and drives along it, a hit hands the struck
top the striker's speed and is credited once, tops leaning on each other are not hits, and the rim's lip catches a top
that slid there itself but not one that was knocked there. `rules`: falls, points to the tops still on the tray, the
shrinking tray (a round nobody plays still ends), the match rule. `bots` plays hundreds of rounds and prints the table
it judges: every round ends, a six-top round lasts 8-30 s, pushes cause the falls (the count by cause found two faults
during tuning: a hit's credit ran out while the top was still sliding, and resting contact counted as hits), no seat is
favoured, and timing matters - a bot that waits for its arrow beats five random pressers far above its fair share.

## Eyes Down (Bingo)

```sh
npm run test:bingo                       # or: node test/bingo.mjs
```

`bingo.mjs` needs no browser and no server. It runs the page's `<script id="core">` in Node's `vm` and
checks that every card is a legal 75-ball card, that a seed always deals the same cards and balls (the
daily game is the same for everyone), that the first ball lands on the top card, that only called
numbers can be dabbed, that a line pays once, and that a perfect dabber over 500 seeds averages a few
bingos in 50 balls with almost no blank games (40 balls left a quarter of games without one).

## Plink (Bubble Shooter)

```sh
npm run test:bubble_shooter              # or: node test/bubble_shooter.mjs [rules|pacing]
```

`bubble_shooter.mjs` needs no browser and no server. It runs the page's `<script id="core">` in Node's `vm`.
`rules` checks that a seed deals the same board and plays the same game for the same shots (the daily board is
the same for everyone), that rows keep alternating long and short as they push in, that every shot snaps to an
empty cell that hangs from something, that three of a colour pop and two do not, that cutting an anchor drops what
hung from it and nothing is ever left floating, that only colours still on the board are dealt, that a run of misses
brings exactly one row (6 misses, one fewer every 4 rows, never fewer than 1), and that clearing the case pays the
bonus and refills it. `pacing` plays bots: a random shooter has to lose in roughly 12 to 45 shots, a careful bot
(a quarter of the angles, a little aim error) has to last at least three times as long, and a drop has to be a
regular event without being the rule. Measured when tuned (the default run): random 22, careful 100, exhaustive 130 shots (medians);
about a fifth of a careful bot's shots drop a cluster.

## Loose Chippings

Called Blind Crest until the end of 2026; the file, the save keys and this suite keep that name.

```sh
npm run test:blindcrest                  # or: node test/blind_crest.mjs [notes|car|hands|clock|sight|start|medals|ghosts|daily]
npm run test:blindshadows                # or: node test/blind_crest_shadows.mjs [b5|q3|...], Chromium, 40 s: light and shade
npm run test:blindsound                  # or: node test/blind_crest_sound.mjs [a1|n5|...], Chromium, 10 s: how loud it is
node test/blind_crest.mjs --times        # prints `const TIMES = ...` for the page, after a change to a road or to the car
```

`blind_crest.mjs` runs the page's `<script id="core">` in Node, no browser, spread over the cores; about a minute.
It promises that the notes a road is written in are read the same way for ever (shared links hold them); that nobody
steers but the player: with the gas held and the wheel let go the car leaves every one of the 25 roads at its first
bend; that a slide turns tighter than grip and costs speed, ice and gravel hold less than tar, a loop needs speed
and lets a car that goes in straight come out straight, a long jump set down on the wheels is no crash;
that the same input gives the same time to the millisecond and a skipped gate does not count and is reported; that nothing in view is left undrawn on any shape of screen; that the medal times
baked into the page are what its bots drive today, and that somebody with keys and slow eyes gets round every road;
that a ghost's tape follows the drive to the finish; that sixty roads of the day never run into themselves;
and that whoever reverses from the start stays on tar and is stopped by the barrier.
Any change to a road or a tyre moves the medals: run `--times` and put its line into the page.

`blind_crest_shadows.mjs` serves the page with a paint that shows only light and shade, drives along in steps of 3 m and
follows points on the ground: none may change between light and shade because the car has moved, and what lies behind a hill,
seen from the sun, must be dark. Run it after a change to `shade`, `beam`, `hills`, `farShadow` or the shadow maps.

`blind_crest_sound.mjs` lets a bot drive while the page plays into an OfflineAudioContext, and measures: how loud the drive is, that
a turbo pad adds little and is over a second later, that little lies above 2 kHz, and how many sounds start in a second (once
it was 240, one turbo per step of the physics). Run it after a change to `Snd`. Whether it sounds good it cannot tell.

## Snake (Serpentine)

```sh
npm run test:snake                       # or: node test/snake.mjs
```

Runs the DOM-free `<script id="core">` of `games/snake.html` in Node: movement and growth, the turn buffer, walls and self-bites per mode (classic ends, zen wraps and trims), arcade lives and the turn-away after a hit, burrowing, combos, level-up picks, seeded determinism, and a bot per mode. No browser, no server.

## Time Lapse Creator

```sh
npx http-server -p 8099                  # only for the page suite
npm run test:timelapse                   # or: node test/time_lapse_creator.mjs [parse|order|frame|codec|flicker|mp4|page]
```

`time_lapse_creator.mjs` runs the page's DOM-free `<script id="core">` in Node: typed speeds, frame rates,
intervals and trim times (units, decimal comma, m:ss, junk, limits); natural name order and EXIF capture time
read from hand-built JPEG headers in both byte orders, across a counter roll-over; output sizes, fit and fill,
the video sampling plan and 90 kHz frame timing; H.264 levels against Table A-1; deflicker gains that flatten
jitter but keep a sunset; and the MP4 box layout. The `page` suite needs Chromium, the server and ffmpeg (it
skips without them): it makes real MP4s in the page and decodes them with ffmpeg to check that each frame is the
right photo in the right order, that a video is sampled at the right times, that flicker is gone from the file,
and it drives the webcam path with Chromium's fake camera, including frames kept over a reload.
`test/calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/calculator.html` in Node, no browser needed: exact
decimal arithmetic (0.1 + 0.2 = 0.3, 2^64 in full), precedence (-2^2 = -4, right-associative ^), percent as calculators use it
(200 + 10% = 220), trig exact at standard angles in degrees and radians, logs, roots and Γ for fractional factorials checked
against hand or BigInt arithmetic, what people paste (decimal commas, thousands separators, x, ÷, $, a trailing =), errors with
the position of the bad part, and inputs that break tools (empty, 20 000 terms, 1000 nested brackets). Run it after touching the core.

## Image Compressor

```sh
npm run test:compressor                  # or: node test/image_compressor.mjs [sizes|types|names|resize|keep|settings|crc|quantize|png|zip|fit]
```

`image_compressor.mjs` runs the DOM-free `<script id="core">` of `tools/image_compressor.html` in Node, no browser
needed: sizes people type (200 KB, 1,5 MB, 500k, 2 MiB) read in SI units and shown back the same way; file types
from MIME, extension and the first bytes (a JPEG with no extension); output types, download names and the rule that
keeps the original when re-encoding gains nothing; max width that never enlarges and keeps the ratio; colour
reduction that is exact for few colours, keeps transparency and stays close to a photo; the palette and truecolour
PNG writers read back by a separate decoder in the suite (CRC, inflate, all five filters, 1/2/4/8-bit packing) and by
Pillow when installed; ZIPs read back entry by entry and by Python's zipfile; and "fit under a size" against a model
encoder: the best quality that fits, a smaller picture only when quality 40 is not enough, cancel, bounded tries.
## Percentage Calculator

```sh
npm run test:percentage                         # or: node test/percentage_calculator.mjs
node test/percentage_calculator.mjs parse solve # named suites only
npx http-server -p 8099                         # the page suite needs it, and is skipped without it
```

`percentage_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/percentage_calculator.html` in
Node's vm. The core keeps every number as an exact BigInt fraction, so no answer drifts the way 0.1 + 0.2 does.
`parse` checks numbers as people paste them: either decimal mark, thousands in four styles, currency, %, minus forms,
other-script digits and junk. `solve` checks each of the six questions against hand-worked values and the zero cases,
with the field to blame. `exact` checks 1,000 random cases per question against cross-multiplied fractions. `format`
checks half-away-from-zero rounding, the ≈ flag, no −0 and grouping. `page` (Chromium plus the server) checks the
worked examples, live typing, errors, swap, copy, state kept over a reload, and that no request leaves the site.

## Keyboard Tester

`npm run test:keyboardtester` (or `node test/keyboard_tester.mjs [layout legends session settings]`) runs the
DOM-free `<script id="core">` of `tools/keyboard_tester.html` in Node. It promises that the drawn boards are real
(ANSI 104 / ISO 105 keys full size, 87/88 without numpad, 74/75 main block; no code twice, no overlap, W3C
`KeyboardEvent.code` names, 15u rows), the four legend sets, that auto-repeat is not a press, that a lone keyup
(Print Screen on Windows) proves a key, that two presses inside 80 ms are chatter and a 130 ms double tap is not,
that rollover and blur behave, and that saved/URL settings parse. No browser, no server.

## Letter Frequency Counter

`npm run test:letterfrequency` (or `node test/letter_frequency_counter.mjs [letters unicode case fold ngrams chars ic
percent reference shift export huge]`) runs the DOM-free `<script id="core">` of `tools/letter_frequency_counter.html` in
Node; no browser, no server. It promises that a letter is whatever Unicode calls a letter in any alphabet (accented
letters, ß, Cyrillic, Greek with final ς on its own row, CJK; digits, punctuation, emoji and lone surrogates are not),
that capitals and small letters merge unless asked and never share a label, that folding accents turns é into e and ß
into ss, that pairs and triples overlap and stop at spaces unless asked, that characters are graphemes (a family emoji,
a flag, e + accent count once; LF, CRLF and CR are one line break), the index of coincidence against hand-worked values,
two-place percentages that add up to 100 and never print 100.00 for less than all, the reference tables as Wikipedia
prints them (English after Lewand 2000, ten languages, folded tables re-based to 100), that a Caesar shift is claimed
for English at any shift but not for German, Vigenère, random or too-short text, CSV/TSV escaping and formula guarding,
and that 5 MB counts exactly within seconds.
## JavaScript Snippet Runner

```sh
npm run test:jsrunner                                  # or: node test/javascript_snippet_runner.mjs
node test/javascript_snippet_runner.mjs inspect format # named suites only
```

`javascript_snippet_runner.mjs` holds the DOM-free `<script id="core">` of `tools/javascript_snippet_runner.html` -
a port of Node's `util.inspect`, `util.format` and `console.table` - against Node itself: every expected value is
computed by `util.inspect`, `util.format` or a `Console` at test time. `inspect` covers each value kind Node
formats (circular references, holes, getters, boxed primitives, typed arrays, errors, classes, null prototypes),
`fuzz` compares 3,000 random nested values, `format` the `%s %d %i %f %j %O %c` specifiers, `table` the box text.
`tokens` checks the tokenizer the highlighter shares (regex versus division, nested templates), `lastexpr` that the
last line's value is returned only when the statement boundary is certain, `brackets` the syntax messages that would
otherwise blame the runner's wrapper, `indent` Fix indentation, `stack` the mapping of Chrome and Firefox frames
to the person's lines. `page` needs Chromium (no server: it starts its own) and drives the real page: live runs,
async logs, top-level await, promise states, errors on the right line, unfinished code while typing, the endless
loop watchdog, the output cap, saved code from the old page, share links, and that no request leaves the page.


## Text Case Converter

```sh
npm run test:textcase        # or: node test/online_text_case_converter.mjs [suite...]
```

`test/online_text_case_converter.mjs` runs the DOM-free `<script id="core">` block of
`tools/online_text_case_converter.html` in Node (no server, no browser). It promises that title case
follows each style guide's minor-word rule (Chicago, AP, APA, every word), that shouted text becomes
readable sentence and title case while deliberate capitals (NASA, iPhone, Q3) survive, that code cases
split humps and acronyms, keep non-ASCII letters and convert each line on its own, that the clean-up
options and the counts are right, and that empty, whitespace, caseless scripts and 1 MB of input do not
break it. Expected values are written by hand from the style rules. Suites: text, title, sentence, code,
clean, stats, edges.


## Business Card Maker

```sh
npm run test:businesscard                              # or: node test/online_business_card_maker.mjs [suite...]
npx http-server -p 8099 & node test/online_business_card_maker.mjs browser   # the real page; needs npm i --no-save jsqr pngjs pdf-lib
```

`test/online_business_card_maker.mjs` runs the DOM-free `<script id="core">` block of
`tools/online_business_card_maker.html` in Node. It promises a file a print shop accepts and a QR code that
saves the right contact: trim sizes and bleeds as printers publish them (3.5 x 2 in + 1/8 in; 85 x 55, 90 x 55,
91 x 55, 90 x 54 mm + 3 mm), vCard 3.0 with RFC 6350 escaping and 75-octet folding that never splits a UTF-8
character, WCAG contrast, the Avery 8371 sheet grid with mirrored backs for a long-edge flip, and, over 1,296
layouts (every size, layout, back, logo shape and an example, overlong, CJK and empty card), that text stays
inside the safe margin, never drops below its minimum size or overlaps, backgrounds reach the bleed and logos
are never stretched. Suites: sizes, fields, names, vcard, colour, fit, layout, sheet, design. `browser` (only
when named) needs Chromium, the server and the CDN: it lays out with the real fonts, checks the PDF's page,
TrimBox and BleedBox, and decodes the QR code on the rendered back to the exact vCard the page offers.

## Mastermind

```sh
npm run test:mastermind                  # or: node test/mastermind.mjs - no browser, no server
```

`mastermind.mjs` evaluates the `<script id="core">` block of `games/mastermind.html` and checks the rules the
page stands on: black/white key-peg scoring with repeated colours, the size of the code pool for each setting,
that the end-of-game analysis narrows to exactly the codes a brute-force filter finds, and that the daily code
is the same for everyone on a date.

## Pulseforge

```sh
npm run test:pulseforge                  # or: node test/pulseforge.mjs - plain Node, no browser, no server
```

`pulseforge.mjs` runs the DOM-free block between `PF_CORE_BEGIN` and `PF_CORE_END` in
`games/pulseforge.html` (composer, chart builder, judging, scoring) as it ships. It promises that a
seed is a song (same seed and style, same song and chart), that the four difficulties get strictly
denser and use all four lanes, that every chart is playable (no note in a held lane, no same-lane
repeat faster than 110 ms, holds end after they start), that every chart note is a melody note (or an
insane chord partner) so a hit always plays the song, that every style composes inside its tempo
range and length, and that judging windows and the 1,000,000-point score behave at their edges.

## password_generator.mjs

```sh
npm run test:pwgenerator                  # or: node test/password_generator.mjs
node test/password_generator.mjs parse    # named suites only
```

Runs the DOM-free `<script id="core">` of `tools/password_generator.html` in Node: the random source draws without bias, the
number of possible passwords and PINs (which the strength line is computed from) matches brute force on small cases, no
allowed password is favoured when every kind must appear, the word list is EFF's published one byte for byte and no word begins
another, pasted symbol lists ("!, @ and #") and lengths ("8-16") are read as meant, and saved settings are checked field by
field. The `page` suite drives the page in Chromium (skipped without `playwright`; it starts its own server): the copy is exact,
the slider never moves, a bad entry keeps the last password, nothing is stored or requested, and its policy blocks connections.

## password_strength_checker.mjs

```sh
npm run test:pwstrength                  # or: node test/password_strength_checker.mjs
```

Runs the DOM-free `<script id="core">` of `tools/password_strength_checker.html` against `tools/zxcvbn-4.4.2.js`,
the self-hosted, unmodified zxcvbn dist file the page loads (with `npm i --no-save zxcvbn@4.4.2` it also checks
that copy byte for byte against the published package). Checks agreement with
zxcvbn's scores, that 2020-2039 count as years, duration and guess wording at every unit boundary, Unicode-aware
site rules, that 10,000-character input is cut to 100 and answers in under two seconds, and that the generator
uses every chosen set, stays in bounds and refuses an empty choice. No browser, no server.

## Lumenwright

```sh
npm run test:lumenwright                  # or: node test/lumenwright.mjs
node test/lumenwright.mjs optics par      # named suites only
```

`lumenwright.mjs` runs the DOM-free `<script id="core">` of `games/lumenwright.html` in Node - no
browser, no server. The page draws whatever the core's trace says, shows the par its solver proves,
and builds every journey, daily and free board with its generator, so a slip there still draws pretty
light while the game quietly lies. Four suites:

| suite | what it checks |
| --- | --- |
| `optics` | every optic against a hand-written table (mirror, splitter, dichroic, prism, filter), additive merging into a detector, exactness (a stray primary spoils a reading), absorption, loops settling |
| `par` | the solver's par against a brute force over every orientation on 40+ boards small enough to enumerate, and that its solution solves at exactly that cost |
| `gen` | journey 1-80, 30 dailies and every free size: builds, starts unsolved, its solution solves, every detector wants a colour, par inside the level's bounds, the level's new piece lit in the par solution, determinism, and the slowest build time |
| `rotate` | the quarter turn the page applies to fit a board to the screen: sides swap, the start reads the same, the turned solution solves, the solver finds the same par, four turns are the identity |

## Palindrome Checker

```sh
npm run test:palindrome                  # or: node test/palindrome_checker.mjs - plain Node, no browser, no server
```

`palindrome_checker.mjs` runs the DOM-free `<script id="core">` of `tools/palindrome_checker.html`. It promises
that accented letters fold to their base letter instead of vanishing, that Greek final sigma and Hebrew final
letters equal their plain forms, that Hangul, Devanagari, kana and Chinese are compared one character (grapheme)
at a time and emoji are never split, that empty, whitespace-only and symbol-only input is never a palindrome,
that the first break, the off-by-one removal and the longest palindrome inside agree with brute force, that the
strip of pairs never hides the first break and its hidden counts add up, that a pasted list loses its numbering
and bullets, and that cutting long text into pieces before `Intl.Segmenter` (which is quadratic on one long
string in V8) gives the same clusters as segmenting it whole. The `segment` suite walks 196,000 code points.

## File Type Identifier

`npm run test:filetype` runs the detector from `tools/file_type_identifier.html` in Node without a network.
It checks the renamed example, text and binary signatures, uncertain verdicts, a missing or stalled library,
a reader that throws and a more specific result from the library. It does not test the CDN or browser UI.

## Batch File Renamer

```sh
npm run test:renamer                     # or: node test/file_renamer.mjs - plain Node, no browser, no server
```

`file_renamer.mjs` runs the DOM-free `<script id="core">` of `tools/file_renamer.html`. It promises that the name the
preview shows is the name the file gets, that no two files in one folder end up with one name (case ignored, as on
Windows and macOS), that every new name is one Windows, macOS and Linux all accept, and that what the tool hands over
does exactly what the preview says. The `script` suite writes real files into a temp folder and runs the generated
shell script on them (swaps, chains onto names being freed, case-only changes, hostile quotes and `$(...)`, subfolders);
the `zip` suite opens the generated ZIP with Python's `zipfile` and `unzip -t` (skipped, and said so, without them) and
reads the ZIP64 records a 5 GiB entry gets; the `exif` suite reads dates taken from Exif blocks written byte by byte from
the TIFF 6.0 / Exif 2.32 layout, in both byte orders, and cuts a JPEG at every length to be sure nothing throws. Suites:
`names`, `rules`, `numbers`, `dates`, `safety`, `plan`, `script`, `zip`, `exif`. It runs with `TZ=UTC`.

## Random Number Generator

```sh
npm run test:rng                                    # or: node test/random_number_generator.mjs
node test/random_number_generator.mjs parse fair    # named suites only
npx http-server -p 8099                             # for the `page` suite (Chromium); skipped without a server
```

`random_number_generator.mjs` runs the DOM-free `<script id="core">` of `tools/random_number_generator.html` in Node's
`vm`. It promises that every number the page can give was equally likely, that a typed range is read the way it was
meant (1,000 and 1,5 and 10^100 and −5), and that "no repeats" never repeats. Fairness is checked exactly, by feeding
the samplers chosen 32-bit words and checking that precisely the words above the largest multiple of the range are
thrown away (n = 3, 6, 10, 2^32+1, 2^53, 2^64+1), and statistically, by chi-square tests over Node's own
`crypto.getRandomValues` at a significance of one in a million (a modulo-biased sampler fails the 3·2^31 test with a
statistic about a thousand times the bound). Suites: `parse`, `grid`, `plan`, `list`, `reject`, `nth`, `fair`,
`unique`, `huge`, `format`, `page`. The `page` suite needs Playwright's Chromium and a server on port 8099.

## Font Pixel Preview

`npm run test:font_pixel_preview` checks the inline size parser, adjacent sizes, Unicode samples and font signatures in Node. Run `node test/font_pixel_preview.mjs browser` with Playwright Chromium installed to check exact pixel replication, reload, errors and downloads at two viewport sizes.

## Redshift

Run `npm run test:redshift` in Node. The suite extracts the inline racing core, checks seeded layouts and gate thresholds, then drives 100 tracks with four reaction delays to check reachability, penalties, steering bounds and the finish state. Another 100 runs take all five violet gates and check clearance, overdrive, lateral and vertical slopes, and single scoring at a fork.

## Precision Clock

Run `npm run test:clock` with Node alone. The inline core is tested against fixed
calendar and UTC values, including leap day, New York DST gaps and folds,
Kathmandu's fractional offset, alarm recurrence and both time services' formats.

## Sports Plan Generator

Run `npm run test:sportsplan` in Node (no browser, no network). The suite extracts the page's `<script id="core">` and
checks what a visitor is promised: every chosen day gets a session and every other day rests; sessions fit the chosen
length; across a grid of about 58,000 plans (goal × level × equipment × day sets × activity sets × limitations), nothing is
prescribed that loads a body part marked "go easy on" or needs kit the person lacks; hard days are capped (one for
beginners) and kept apart when the days allow it; the WHO 2020 check counts hard minutes double against 150 and wants 2
strength days; weeks 2-3 add about 10% and week 4 backs off. It also checks that the old AI page's `sportsPlanPrefs` and
`sportsPlanHistory` still load, that links round-trip without the notes, and that the `.ics` export is valid RFC 5545
(CRLF, folded lines, escaped commas, all-day events across New Year). The `browser` suite (needs Playwright's Chromium, no server) loads the real page and checks that old saved settings reach the controls, an old AI plan renders as text, swap and Ctrl+Z work, a change is saved, nothing is requested from another host and the console stays clean.

## Glyphgate

Run `npm run test:glyphgate` with Node alone. It checks row enumeration, equivalent
laws, shortest counterexamples, all four connectives and the par solver on a
reproducible puzzle from each of the thirteen gates.

## PDF Compressor

`npm run test:pdf_compressor` (about 6 s; `-- core` for the part that needs Node alone). Its header says what each of
the three parts promises. The other two need `npm i --no-save pdf-lib@1.17.1 pdfjs-dist@4.9.155`, the last one
Playwright's Chromium too, and they say so when they are skipped. The rule of the page: whatever is not a picture comes
out as it went in, and a copy that does not look like the original is never offered. After a change to the engine also run a few
real files through the page and hold them against the originals with another reader (`pdftotext`, `pdftoppm`): JPEG 2000,
print colours (CMYK), a photo with an EXIF turn, a file locked against changes, one with a broken index.

## Sprocket

Run `npm run test:sprocket` with Node alone (a few seconds). It extracts the platformer's inline rules (`// BEGIN CORE`
to `// END CORE` in `games/sprocket.html`) and the `LEVELS` table, and checks the jump the player relies on (held
against tapped height, coyote time, jump buffer, the head-corner nudge, run and stop times), the dangers (lava gap,
push-pins, a mouse from the side against a stomp, the higher bounce with jump held, a mouse that turns at the edge
of its box), springs, paper planes that wait at their dock, carry Sprocket, let him step off and glide home, and
checkpoints that keep collected gears. Then it replays one recorded winning run per level from
`test/sprocket.runs.json` through the current rules, so a change to the physics or a map that makes a level
impossible fails. After an intended change, re-record the runs with `node test/sprocket.mjs record` (a beam search
in `test/sprocket_search.mjs`; it can take a quarter of an hour).

## PDF Password Unlocker

Run `npm run test:pdf_password_unlocker` for file names, byte/time formatting,
image dimensions and output verification. For a real AES-256 round trip with
the embedded PyMuPDF example, install `npm i --no-save @jspawn/qpdf-wasm@0.0.2`
and run `npm run test:pdf_password_unlocker -- --engine`. This also checks a
wrong password, unprotected output and malformed input. No browser required.

## Selfsame (time loop puzzle)

```sh
npm run test:selfsame                    # or: node test/selfsame.mjs
node test/selfsame.mjs rules rooms       # named suites only
```

`selfsame.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` block of
`games/selfsame.html` (the rules and the 24 rooms) in Node. The page draws what the core decides, and
every room card states a par, so both have to hold.

| suite | what it checks |
| --- | --- |
| `rules` | a closed shutter refuses a step without using a turn; a self on a plate powers its channel; an echo parked on a plate holds the door for the next hour; powering an iris shut in front of an echo is a paradox, refused, and leaves you stuck until you undo; the older self takes a tile both step to; the hour ends after H turns and undo crosses back into it |
| `rooms` | 24 rooms with unique names (saves are keyed by name) that parse, every channel drives a door, each room's stored solution wins in exactly par hours, and no hour is longer than H |
| `par` | an exhaustive search over all hours at once (self i must do the same in every world it lives in) finds no way out in par - 1 hours; for par-2 rooms it also checks the same search does find par |

## Image Converter

```sh
npm run test:image_converter             # or: node test/image_converter.mjs
node test/image_converter.mjs core       # no browser
```

`image_converter.mjs` checks the DOM-free core of `tools/image_converter.html` (file types by their bytes, sizes as people
write them, names, the search under a limit, SVG sizes, the ZIP read back by Python's `zipfile`) and then the page in
Playwright's Chromium with its own server. Its main promise: a saved file is the format its name says. Safari's
`canvas.toBlob` answers a request for WEBP with a PNG, so the page fetches libwebp there; the suite plays Safari by patching
`toBlob`. libwebp comes from jsDelivr, or offline after `npm i --no-save @jsquash/webp@1.4.0`. Real Safari is not tested.

## Image Resizer

```sh
npm run test:resizer                     # or: node test/image_resizer.mjs
node test/image_resizer.mjs plan zip     # named suites only
```

`image_resizer.mjs` needs no browser and no server. It runs the DOM-free `<script id="core">` block of
`tools/image_resizer.html` in Node's `vm`: the size plan, the turns, the Lanczos-3 resampler, the byte-limit
search, the ZIP writer and the reading of what people type. The page promises a file of exactly the size it
names, from the right part of the photo, under the limit when one is set, so those are checked against
numbers that do not come from the page. With Python and Pillow installed the resampler is also compared with
`Image.resize(LANCZOS)` and the ZIP is read back by `zipfile`; without them those checks say "skipped".

| suite | what it checks |
| --- | --- |
| `numbers` | `1 080 px`, `1,080`, `1.200` (thousands), `12,5`, `12OO`, full-width digits, `2mb`, `1,5 MB` read as meant; `-50`, `0`, `1e3` and sizes past 16,384 px are refused with a sentence |
| `plan` | every mode and fit against hand-worked sizes, plus thousands of random photos: proportions kept to the pixel, crops inside the photo and at the chosen side, nothing enlarged where "don't enlarge" holds |
| `transform` | quarter turns and flips against turns done the plain way on numbered pixels |
| `resample`, `pillow` | a direct 2-D Lanczos-3 reference; flat colours stay flat; no dark fringe from a transparent border; sRGB averaging as in Pillow (black/white lands on 128; 188 with the linear-light option); the opaque fast path within 1 level of the general one; bands of rows done by separate workers join to exactly the bytes of one pass; within 1 level of Pillow on opaque images |
| `compose` | bars and backgrounds; "over" onto a colour with its own opacity |
| `names`, `zip` | `<name>-WxH.ext`, duplicates get ` (2)`; the stored ZIP with UTF-8 names and CRC-32's check value |
| `bytes`, `fit` | `KB` is 1,000 bytes; the quality search finds the highest that fits on monotone and bumpy encoders and says when nothing fits |
| `presets`, `settings` | preset sizes; saved settings survive junk in storage; an invalid limit makes the settings invalid; which modes "don't enlarge" applies to |

Three of these caught real bugs while the page was rebuilt: alpha clamped before un-premultiplying (a
coloured fringe next to transparency), "1.200" read as 1.2 px, and crops that sampled only inside the box.

## Escapement (pinball)

Run `npm run test:escapement` with Node alone (a few minutes, most of it the bots). It runs the DOM-free
`<script id="core">` of `games/escapement.html` and checks the table (every lane a ball must pass is wider than a
ball, the gap between the flippers drains, both ramps end on an inlane), the physics (thousands of seeded balls end
nowhere but a held flipper, the plunger or the scoop, none inside a wall), the shots (from the flippers every orbit,
ramp, the scoop and the drops can be reached, and a soft ramp shot rolls back), the rules (the five missions install
their parts, skill shot, ball save, tilt, extra ball, bonus, Strike Twelve and midnight, exactly N balls a game) and
seeded bots playing whole games. `node test/escapement.mjs rules` runs one suite.

## Video Compressor

```sh
npm run test:video_compressor              # or: node test/video_compressor.mjs
node test/video_compressor.mjs pure aac    # named suites only; they may run side by side
```

`video_compressor.mjs` runs the `<script id="core">` block of `tools/video_compressor.html`. `pure` needs only Node, `aac` needs ffmpeg, `files` and `page`
need Chromium and a server on :8099 too, `ffmpeg` also FFmpeg's WebAssembly core: from the CDN, or `FFMPEG_CORE=<dist/umd of @ffmpeg/core@0.12.10>`.
The promise it guards is the size limit: for every plan in Node (no plan above its limit, none larger than the original), and for real files read back by ffmpeg.
One of them is so grainy that the encoder ignores the rate it is given, which only a smaller picture cures. Beeps in every clip tell whether the sound moved.
`tools/mediabunny.js` is shared with the Video Cutter: run both suites after building it anew.

## Nine Holes (mini golf)

```sh
npm run test:nineholes                   # or: node test/nine_holes.mjs
node test/nine_holes.mjs physics seed    # named suites only
```

`nine_holes.mjs` needs no browser and no server (about 25 s). It runs the DOM-free `<script id="core">` of
`games/nine_holes.html` in Node; the page draws what the core decides. The physics uses only arithmetic, square roots
and its own sine, so a course code is the same nine holes in every browser, and the suite holds it to that.

| suite | what it checks |
| --- | --- |
| `seed` | a course code gives the same hole twice and another code another hole; codes are cleaned to words and dashes; today's code is dated; random codes read as two words and a number; the page's own sine and cosine match `Math` to 1e-9; a hole survives a trip through JSON (the cache and the workers) |
| `physics` | every power comes to rest and harder rolls further; a full putt carries 40 to 70 cells on flat carpet; a hard putt meets the end rail and stays on the carpet; a life ring throws the ball back faster than it came; a gentle putt at an open cup drops and a hard one lips out; a ball rolling into the pool is wet; a slope carries a resting ball off its low side, and a ball pinned against a rail by a slope is declared at rest |
| `holes` | on several courses every hole has a par from 2 to 5 and a hole-in-one that really drops when replayed, along a path that stays on the course; aiming straight at the cup is not the ace, and an open line to the cup never is; sixty random putts all end on the course; the first three holes are no harder than the last three |
| `outline` | the green has an outer outline, and the traced outlines enclose exactly the playable cells (banks count half), so what is drawn is what the ball meets |
## Everywhere

`npm run test:everywhere` uses Node alone to check the inline robot interpreter, wall hits, loops, skipped rules, all eight campaign banks and a cycle of verified Deep challenges.

## Virtual Art Gallery

```sh
npm run test:gallery                          # or: node test/virtual_art_gallery.mjs
node test/virtual_art_gallery.mjs size layout # named suites only
npx http-server -p 8099                       # the page suite needs it, and is skipped without it
```

`virtual_art_gallery.mjs` runs the DOM-free `<script id="core">` block of `tools/virtual_art_gallery.html` in Node's
`vm`. The page promises that the pictures someone adds hang whole, at their own proportions and at the size they give,
in a room built around them and in the order they chose, and that nothing they add leaves the browser. Lengths are
checked against the definitions of the units (an inch is 25.4 mm) and the ISO 216 paper sizes.

| suite | what it checks |
| --- | --- |
| `size` | a size as people type it: mm, cm, m, in, `"`, ″, ft, `'`; x, ×, *, by, a comma or a space between the sides; decimal commas and a thousands comma; labels (`h 80 x w 60`, `height: 80 cm, width: 60 cm`, `ca.`); full-width digits; A0 to A5, Letter, Legal, Tabloid; one number; and that junk, zero, negatives, words for numbers and sizes over 30 m are refused with a line saying what would be accepted |
| `dims` | the picture's proportions are kept and the longest side given is its longest side, whichever order the sides were written in; a note when the shape given is more than 3 % off; defaults that keep any shape, from 50:1 to 1:50, under 2.2 m; nonsense ratios still give a usable size |
| `format` | width × height in the unit the person used, whole centimetres from 10 up; a wall label's size in the order and unit it was given |
| `crop` | the whole picture by default, every crop shape exact, zoom capped at 1 to 4, pan from edge to edge, and on 5,000 random crops the window inside the picture and of the shape it reports |
| `layout` | 252 random shows of 0 to 150 works: one place per work, clockwise round three walls in order, at least 70 cm apart, clear of the corners and the doorway, hung at 1.5 m centre or 45 cm off the floor, the room tall enough, the moulding never thicker than a slim work; small shows on the end wall; a panorama widens the room |
| `view` | where you stand for each work in 50 rooms on three screen shapes: inside the room, facing the work, level, at least 2.9 m back where the room allows and far enough to see it whole; walking stops at the walls |
| `files` | which files are taken as pictures, plain reasons naming the file for the rest (PDF, audio, over 200 MB, HEIC a browser cannot read), titles from file names (camera and screenshot names give none) |
| `migrate` | the old page's `artGallery_v2` localStorage: every hung picture in walking order with its title, frame colour, frame shape as crop, zoom and pan; empty frames, broken JSON and bad data ignored |
| `bundle` | a gallery written into the page's `gallery-bundle` slot and read back unchanged, with `</script>` in a title; saving a saved page replaces its gallery; a page without the slot refused; the published page carries none; the three.js engine written into a saved page in place of its import map, unable to end its script early, kept once however often the page is saved again |
| `page` | in Chromium at phone size: the example on arrival storing nothing; three pictures and two bad files added in one pick, hung in order at their own sizes, the bad ones named with reasons; edits shown on the card as typed; an invalid size marked by its field without resizing the work; take down and undo; all kept over a reload; the gallery saved as an `.html` file with its pictures, opened again through the page, and opened from disk on its own with every network request refused; the old localStorage gallery moved in once and left in place; no console errors and no request leaving the site but three.js |

Each core check was seen failing on purpose: inches read as feet (`″` normalises to two primes), "inches" read as
"in" plus junk, the longest side matched to the width, a crop pan not clamped, works on one wall overlapping, the
moulding left at full width on a strip, a viewpoint that pitched down, the old frames sorted back to front, a 10 %
shape tolerance, and a bundle written without escaping `<`.

## Scatter

Run `npm run test:scatter` with Node alone. The tests read the inline rules from
`games/scatter.html` and check connectivity, tunnel reversal, ghost targets,
power timing, collisions, the extra life, queued turns and level transitions.

## Hummingbird

`npm run test:hummingbird` checks the inline music core in Node. It covers pitch detection, seeded rhythms, vocal range, guide and solo sections, and scoring across frame rates. No server or dependencies required.

### StructuredIpsum

Run `npm run test:lorem_ipsum` with Node alone. Checks every layout size in
each writing style, word count against the HTML text, dates, validation and
literal keyword handling. No snapshots or browser setup required.

## AI Translator (GPTranslator)

`npm run test:translator` (`node test/gptranslator.mjs [suite…]`) runs the DOM-free `<script id="core">` of
`tools/gptranslator.html` in Node. The translation itself comes from a language model, so the suite checks
everything around it:

- The text goes to the model as JSON data it is told not to obey.
- A reply is shown only when it is a whole translation. Cut-off, filtered, prose and empty replies are refused.
- Every number of two digits or more is looked for in the translation, whatever the separators or digit script.
- Morse code follows ITU-R M.1677-1 and Braille follows Unified English Braille grade 1. Both are made locally and
  checked against the published tables.
- Long text splits into parts that rebuild it exactly.
- The language picker finds a language by English name, own name, code or common other name ("Farsi"). A name not
  in the list is offered as a target of its own.
- Links, e-mail addresses, @handles, #tags, placeholders (`{x}`, `%s`, `${x}`), code spans, markup tags, glossary terms
  and line counts are checked like numbers. Only the glossary terms the text uses are sent.
- The choices a translation had to make (du or Sie, Arzt or Ärztin) are shown only when the original has the words
  they are about. A choice the writer pinned goes with the request and is part of its cache key.
- The history keeps translations, not every half-typed step on the way.
- Saved state, including the old page's `latest_input`, `latest_translation` and the shared `favorites` key, is
  sanitized. The page leaves other tools' entries in `favorites` untouched.

The `page` suite drives the real page in Playwright's Chromium with the model replaced by canned replies. It needs
`npx http-server -p 8099` and is skipped without one. The live translation proxy only answers the
`www.gptgames.dev` origin, so a browser test that wants real translations has to serve the page under that origin
(for example with `context.route`).

## Strata

Run `npm run test:strata` with Node alone to check seeded terrain, discoveries, undo, particle conservation and reaction chains including burial and melting.

### Word & Character Counter

Run `npm run test:word_counter` with Node 20+ (no browser or server). The suite
extracts the inline core and checks ten reference texts, UTF-16 counts, X weights,
SMS boundaries, timing, custom limits, comparison and editing operations.
## Graphing Calculator

```sh
npm run test:graphing                          # or: node test/graphing_calculator.mjs
node test/graphing_calculator.mjs points area  # named suites only
```

`graphing_calculator.mjs` runs the DOM-free `<script id="core">` block of `tools/graphing_calculator.html` in Node; no
browser or server. Expected values are worked by hand from the equations (x² − 4x + 3 = (x − 1)(x − 3), crossings of
x² − 4 and 2x + 1 at 1 ± √6, ∫₀^π sin x = 2, ∫ e^(−x²) = √π), compared at the 4 decimals the page shows.

| suite | what it checks |
| --- | --- |
| `parse` | implicit multiplication (2x, x(x+1), (x+1)(x−1), xx), `-x^2 = −(x²)`, `2^3^2 = 512`, `sin 2x = sin(2x)`, `sin x cos x`, `sin^2 x`, `sin^-1`, log base 10 and ln natural, `log_2`, `log(x, b)`, nested `|…|`, factorial and Γ, mod with negatives |
| `classify` | which lines are y = f(x), x = g(y) (so `x = 3` is vertical), inequalities, implicit curves, polar, parametric, points, sliders, constants, functions defined on one line and used on another; missing letters offered as sliders; cycles and duplicates refused |
| `values` | gaps outside the domain, real odd roots of negative numbers (`(−8)^(1/3) = −2`), undefined even roots |
| `deg` | degree mode for trig and inverse trig, `tan 90°` undefined, `°` and `deg` in either mode |
| `points` | zeros, maxima, minima and y-intercepts: touching roots, double roots, corners, domain edges reached, no zeros at poles or asymptotes, no zero list for a flat run |
| `cross` | intersections including a tangent line, none for parallel lines or a pole |
| `area` | adaptive Simpson split at jumps, refused across a pole or outside the domain, reversed limits |
| `slope` | central differences with Richardson extrapolation; a corner has none |
| `format` | 4-decimal display, −0, scientific form, ascii copies, grid steps and tick labels |
| `link` | the `#e=…&v=…&deg=1` hash written by the Link button reads back unchanged; broken hashes do not throw |
| `edges` | pasted ² ³ − × ÷ √ π θ ≤, LaTeX from other graphers, decimal comma, a trailing `=`; plain error messages; huge and deeply nested input refused fast; tan sampled as separate pieces, floor without risers, sqrt reaching x = 0; contour of a circle on the circle and of xy = 1 not joined across its asymptotes |

## Sensitive Data Redactor

```sh
npm run test:redactor                        # or: node test/sensitive_data_redactor.mjs
```

Runs the DOM-free `<script id="core">` block of `tools/sensitive_data_redactor.html` in Node. `HIDE` lists texts with what
must no longer be readable in them, `LEAVE` texts that must come back unchanged, `EXACT` where a finding has to end. The
page's own samples are run too: the old page left the password in its "Leaky JSON" sample. It also holds the page to what
stands in for the data (nothing derived from it: no hash, no length) and to not hanging on 300,000 characters of anything.
With Chromium and `npx http-server -p 8099` it copies right after typing and searches a two-page PDF; without them that
part is skipped. OCR is not covered. When something slips through, add it to `HIDE` first; a miss is worse than a wrong hit.

## Mojibake Fixer

```sh
npm run test:mojibake                        # or: node test/mojibake_fixer.mjs
node test/mojibake_fixer.mjs bridge double   # named suites only
```

`mojibake_fixer.mjs` runs the DOM-free `<script id="core">` block of `tools/mojibake_fixer.html` in Node. Only the
`page` suite needs Chromium and `npx http-server -p 8099`, and it is skipped without them. The vectors in
`mojibake_fixer.vectors.json` are made with CPython's own codecs by `util/mojibake_fixer/make_vectors.py`, never by
hand; the `ftfy` part is copied from ftfy's `tests/test_cases.json` (Apache-2.0), so re-making the file needs that file's
path as a second argument. Vectors the tool misses on purpose, and ftfy cases where it reads differently, are frozen
in the suite: a change that fixes one fails until it is taken off the list, so the list stays true.

| suite | what it checks |
| --- | --- |
| `tables` | the eleven code pages byte for byte against the WHATWG decoders in `TextDecoder`; cp437 against IBM's chart |
| `legit` | 85 texts that must come back unchanged, among them NESTLÉ®, 5×£35, √π, box drawing, ¿Qué?, capitals with accents |
| `bridge` | 583 texts saved as UTF-8 and opened in one of 11 code pages |
| `double` | 159 texts garbled twice |
| `remap` | 41 texts written in one 8-bit code page and read in another (Ïðèâåò), and 6 with C1 controls |
| `ftfy` | 161 of ftfy's test cases, 145 in agreement and the rest frozen with this tool's answer |
| `segs` | the pieces the page draws join to the input and the output exactly, on every vector |
| `lossy` | guessed ” from a lost byte, a gap with its candidate letters, letters lost before the text arrived counted |
| `bytes` | files: BOMs, UTF-16, strict UTF-8, cp1252/cp1251/KOI8-R files, PDF, ZIP and binary refused |
| `edge` | empty, whitespace, CRLF, astral, lone surrogates, NUL, a megabyte in under 5 s, progress, a forced reading |
| `page` | the real page on a phone: example on arrival, live typing, a gap filled and copied, another reading, reload, Clear + undo, files, PDF refused, worker with cancel, no console errors, no off-site request |

## Window Sunlight Calculator

```sh
npm run test:window-sunlight               # or: node test/window_sunlight.mjs
node test/window_sunlight.mjs sun window   # named suites only
```

`window_sunlight.mjs` runs the DOM-free `<script id="core">` block of `tools/window_sunlight_calculator.html` in Node.
Only the `page` suite needs Chromium and `npx http-server -p 8099`, and it is skipped without them. The numbers in
`window_sunlight.vectors.json` come from NREL's Solar Position Algorithm (through `pvlib`), the World Magnetic Model (through `pygeomag`) and the US Naval
Observatory's API, never from the page; `util/window_sunlight/make_vectors.py` makes them again. The place list
`data/window_sunlight/cities.txt` is built from GeoNames by `util/window_sunlight/make_cities.py`, never edited by hand;
the same script writes the small start table inlined in the page (one city per time zone).

| suite | what it checks |
| --- | --- |
| `sun` | 1,500 positions 1950-2100 within 0.012 degrees of SPA; the worked example of the SPA report; 48 USNO sunrises and sunsets, 65 S to 70 N, within a minute |
| `window` | what gets past wall and overhang, and where it lands on floor and walls, against 160 windows' worth of rays counted one by one; cases done by hand; the skyline; the reason given for no sun |
| `clock` | days of 23, 24, 24.5 and 25 hours, seven awkward zones through a leap year, polar night, midnight sun |
| `year` | the year view against the day view at five places; the sentences on best, least and dark seasons, over New Year too |
| `place` | towns as people type them, typos, coordinates and map links in 20 notations, what is refused, a huge paste; the compass correction against the World Magnetic Model 2025 at 300 places |
| `text` | directions, durations, am/pm, times that add up to the total shown |
| `page` | the real page on a phone: the example fits the first screen, errors without a layout jump, reload, skyline with undo and by keyboard, link, copy, US units, no WebGL, no place list, no request that carries the place |

## Alibi

```sh
npm run test:alibi                       # or: node test/alibi.mjs - no browser, no server
```

`alibi.mjs` evaluates the `<script id="core">` block of `games/alibi.html`: a case is fixed by its seed, fifteen
questions in three scenes with no place offered twice, both suspects get the same four answers in (mostly) different
orders, an answer's price equals its itemised breakdown and climbs each time a wanted trait goes on file, a
contradiction costs 2 and files the worse answer, follow-up questions ask about the place on file, and the statement
has a line per question with every crack marked. It also runs bots through 600 cases: a pair that agrees 85% of the
time must mostly be released and a pair that guesses mostly held or charged, so a content or price change that
flattens the verdicts fails here.

## Stopwatch

```sh
npm run test:stopwatch                   # or: node test/stopwatch.mjs - needs Chromium, no server
node test/stopwatch.mjs core             # the logic alone, without a browser
```

`stopwatch.mjs` evaluates the `<script id="core">` block of `tools/stopwatch.html` and then drives the page. It promises
that a time runs from press to press, survives sleep, a reload, a day with the tab closed and a changed computer clock,
that figures are cut to 0.01 s (20 000 of them against ISO time of day), that the printed laps add up to the printed
total on 500 random runs, that the same presses read as laps or as finishing times, that every press can be undone, and that the copied text, the copied table and the CSV (also
where decimals take a comma) carry what is on screen.

## Fresh Oil (Bowling)

```sh
npm run test:fresh_oil                   # or: node test/fresh_oil.mjs - no browser, no server, about 50 s
node test/fresh_oil.mjs lane             # score|lane|pins|pacing: one part alone
```

`fresh_oil.mjs` evaluates the `<script id="core">` block of `games/fresh_oil.html`: ten-pin scoring with the tenth frame and
its marks, rivals who bowl legal games and average what their night says, a ball that turns where the oil ends and wears it
off its own track only, controls that move the ball steadily and without jumps, a pocket that strikes far more often than a
light or a high hit, pins that are never flung or sunk, and bots that show what following the lane is worth over standing
still. `games/fresh_oil.html#dev` exposes `window.K` (`K.manual = true`, then `K.tick(dt)`) to step the page for filmstrips.

## Bonspiel (Curling)

```sh
npm run test:curling                     # or: node test/curling.mjs - no browser, no server, about 50 s
node test/curling.mjs rules              # rules|daily|pacing: one part alone
```

`curling.mjs` evaluates the `<script id="core">` block of `games/curling.html`: a throw is a pure function of its numbers
and uses no `Math` function that browsers may round differently, an aimed stone stops where it was called with either
curl and anywhere across the sheet, sweeping carries it on and straightens it, stones neither overlap at rest nor gain
energy in a knock, nobody can knock a stone out before the fourth throw, and the scoring, the last stone and extra ends
follow the rules. Twelve daily boards must be led by yellow, reach their stated best and not be solved by most shots.
Bots then play the ladder: the first rink has to be welcoming, the last hard but beatable, and throwing every stone at
the button must not climb it. `window.bonspiel` steps the page itself by hand for filmstrips.

## Oche (Darts)

```sh
npm run test:darts                       # or: node test/darts.mjs - about 15 s, only `page` needs Chromium, no server
node test/darts.mjs rules routes         # named suites: board|rules|routes|hand|ladder|daily|page
node test/darts.mjs ladder --table       # win rates of five hands against the five rivals
```

`darts.mjs` evaluates the part of `games/darts.html` between `/* core:` and `/* /core */`. A wrong wire or a wrong way out
does not crash, it only gives a wrong score or bad advice, so it promises that every bed is where a real board has it, that
a leg ends on exactly zero with a double or the bull, that a way out is offered for exactly the scores that have one
(checked against a search of its own), and that the advice on where a hand should aim agrees with the published result
("A statistician plays darts", Tibshirani, Price and Taylor, 2011). The five rivals must get harder in order, the first
one beatable by a beginner. `page` flicks real darts at three window shapes, plays by keyboard, reloads in the middle of a
visit and feeds the page damaged saves. `window.oche` steps the page by hand for filmstrips.

## Expense Splitter

```sh
npx http-server -p 8099                  # only the `page` suite needs it, and Chromium
npm run test:expense-splitter            # or: node test/expense_splitter.mjs
node test/expense_splitter.mjs settle paste   # named suites only
```

`expense_splitter.mjs` evaluates the `<script id="core">` block of `tools/expense_splitter.html`. It promises that shares
always add up to the total and nobody is a whole cent off (4,000 random lists against a second, naive calculation), that the
payments settle everybody and cannot be fewer (3,000 balance sets against an exhaustive search over groupings), that amounts
are read with either decimal separator, that a pasted chat or table is read right or listed as left out, never guessed at
silently, and that a link survives the round trip and hostile content. `page` drives the real page at phone size.

## Loan and Mortgage Calculator

```sh
npx http-server -p 8099                  # only the `page` suite needs it, and Chromium
npm run test:loan                        # or: node test/loan_calculator.mjs
node test/loan_calculator.mjs known typed     # named suites only
```

`loan_calculator.mjs` evaluates the `<script id="core">` block of `tools/loan_calculator.html`. It promises that payments
agree with published figures (a US Closing Disclosure sample, a Canadian mortgage table, the usual textbook loans) and, for 1,500 random
loans, with exact fractions to the cent; that every line of 4,000 random schedules adds up and nothing is owed at the end, with and
without extra payments; that rate, time and amount each lead back to the payment; and that amounts, rates and times are
read with either decimal separator or refused, never misread silently. `page` drives the real page at phone size in American, German and Japanese browsers.

## Online Video Editor

```sh
npx http-server -p 8099                  # only `export` and `page` need it, and Chromium
npm run test:online_video_editor         # or: node test/online_video_editor.mjs
node test/online_video_editor.mjs time sound   # named suites only
```

`online_video_editor.mjs` evaluates the `<script id="core">` block of `tools/online_video_editor.html`; all suites but `time`
and `sound` need `ffmpeg`, which makes the clips. It promises that every picture and sound of an exported MP4 is where the
timeline shows it: numbered clips with beeps at known times go through the page, and ffmpeg reads the frame numbers and beeps
of the result (rotated and variable-rate phone video, no sound, WebM, speed, crossfade, 29.97 fps). `aac` holds the page's own
AAC encoder to ffmpeg's decoder, `files` holds its container readers to ffprobe, and `page` covers undo, reload, refused files
and how many decoded pictures are held while scrubbing. Suites whose tools are missing are skipped, and say so.

## Binary to Text Converter

```sh
npm run test:binary                      # or: node test/binary_to_text_converter.mjs
node test/binary_to_text_converter.mjs decode faults   # named suites only
```

`binary_to_text_converter.mjs` evaluates the `<script id="core">` block of `tools/binary_to_text_converter.html`. It promises that
text becomes exactly the bytes its character set has (RFC 3629's and 2781's examples, Node's Buffer), that pasted bits are read
without spaces, in 7 bits, with leading zeros lost, wrapped or with O and l in them, that an unreadable group is named and never
shifts the rest, and that invalid UTF-8 is replaced exactly as TextDecoder does. Its `page` suite needs Chromium and
`npx http-server -p 8099`; the others need nothing.

## Morse Code Translator

```sh
npx http-server -p 8099                  # only the `page` suite needs it, and Chromium
npm run test:morse                       # or: node test/morse_code_translator.mjs
node test/morse_code_translator.mjs table decode   # named suites only
```

`morse_code_translator.mjs` evaluates the `<script id="core">` block of `tools/morse_code_translator.html`. It promises
that every sign is the one printed in Recommendation ITU-R M.1677-1 (typed into the test, not read from the page), that
Morse pasted with other dots, dashes and separators is read, that whatever cannot be sent or read is named and never
dropped silently, that PARIS is 50 units and the slower gaps follow the ARRL's Farnsworth formula, that the WAV has a tone
exactly where a sign is, and that a million characters or a hostile paste stay quick. `page` drives the real page at phone
size. The page's seven-glyph font for dots and dashes is built by `util/morse_font.py`.

## One Evening

```sh
npm run test:one_evening                 # all parts at once, about a minute; the `page` part needs Chromium
node test/one_evening.mjs rules 100      # one part: rules [from], words, bot, page, known [from] [to]
```

`one_evening.mjs` evaluates the `<script id="core">` block of `games/one_evening.html`. `rules` promises, over 300
evenings, that a seed is an evening, that every place and heading is a function of the minute alone and moves without a
jump (so the dial can run both ways), that nobody walks through a wall, and that a checker which asks only what a player
could see or overhear finds exactly one explanation, the true one. It prints how far each single kind of clue gets a
guesser. `words` prints how much of what is said over 20 consecutive evenings was said before and fails above a limit.
`bot` plays 70 evenings at a person's pace, once as a perfect strategist and once checking everything. `page` starts its own
server and solves a case through the interface at phone size. `known` prints the head-start
table `KNOWN` (two digits an evening, the attempt that is fair) after a change to the simulation; `rules` fails when it is stale.

## Watershed

```sh
npm run test:watershed                   # or: node test/watershed.mjs - needs Chromium with WebGL 2, no server
node test/watershed.mjs balance rest     # named parts only
```

`watershed.mjs` runs the shaders `games/watershed.html` ships, cut from between `BEGIN CORE` and `END CORE`; software
rendering will do. It promises that water and ground stay what they were but for rain, springs, the rim, evaporation and the
hand (a ledger texture the page itself does not carry counts all of that), that no blow makes the water infinite, negative
or faster than its limit, that an untouched sea lies still, that an earth wall holds until it is overtopped and then lets go
within seconds, that a spring on a mountain stays a waterfall, that what is drawn on the water travels with the current, that a seed is one land, and that the notebook's finds are read from the state of the water. `page` drives
the real page: address, press, turn, springs, reload, and the message without WebGL 2. About a minute in all.

## Brain Training (Hanamaru)

```sh
npm run test:brain_training              # or: node test/brain_training.mjs - Playwright Chromium, starts its own server
node test/brain_training.mjs rules       # the rules and the reading only, no browser, a few seconds
```

`brain_training.mjs` runs `Core`, the DOM-free first script of `games/brain_training.html`, and the page's own weights. Over 500 seeds
it promises that every printed sum has the answer it is marked by, that exactly one sign fits each gap, that nobody walks out of an empty
school, that the two hands of a clock can be told apart, and that two days in a row bring all six sheets; that a slower or worse sheet
never makes younger; that the workbook's pages hold to all this over 30 grades; and that the reader knows 3,000 drawn digits it was not trained on, pairs and the four signs, without taking more
than 1.5% of wrong digits for right ones. The digits come from `util/brain_training/variants.mjs`. The browser part writes one whole
day with the mouse, slips on purpose, and checks the marks, the stamp and the save, then finishes a grade of the workbook and goes on to the next. The reader's weights are made by
`util/brain_training/` (its headers give the steps; MNIST itself is not in the repo).

## Online Metronome

```sh
npm run test:metronome
npm run test:metronome -- page    # Playwright Chromium, starts its own server
```

`metronome.mjs` runs the inline clock and audio processor without a browser. It checks all six meters and four
subdivisions, the tap window, beat and gap muting, step and ramp boundaries, saved settings and invalid edits.
At 44.1 and 48 kHz it renders a minute at 137 BPM and checks the sound and display timestamps against the
nearest sample. The optional phone test exercises the actual worklet during a main-thread stall, playback,
pause, corrections, presets, accents, reload, keyboard shortcuts and both trainers. Set `CHROMIUM` to use
a local Chromium binary.

## Shopfloor (Factory Game)

`npm run test:shopfloor` runs the rules out of `games/shopfloor.html` in Node, then plays the page in Chromium (it starts
its own server; about half a minute). `node test/shopfloor.mjs flow draw` runs suites by name; only `page` needs the browser.

| suite | promise |
| --- | --- |
| `flow` | machine rates, bridges, splitters, merges, flush machines, jams and sweeping; goods on a belt never overlap |
| `draw` | what a stroke of the belt tool builds and takes back, and that money is always the budget less what stands there |
| `floors` | a floor number always gives the same floor with its doors free; an old `?seed=` link leads to one floor |
| `save` | a floor comes back as it was, goods on the belts included; a damaged save does no harm |
| `bot` | factories built at random with the player's own stroke ship all six orders inside the budget, on five floors |
| `page` | the first line by hand on a phone, a small phone, a phone on its side and a desktop; undo, reload, the last card, next floor |

Medal times (`GOLD`, `SILVER` in the page) come from the bot's runs: one plain line per order takes about 7:06 in all, its best layouts
about 4:30. After changing a rate, an order or a price, look at the seconds the `bot` suite prints.

## JSON Formatter

```sh
npm run test:json_formatter
node test/json_formatter.mjs valid lines   # named suites; only `page` needs Chromium (own server)
```

`json_formatter.mjs` runs the inline core of `tools/json_formatter.html` in Node. `JSON.parse` is the judge of what may be called valid, over
the known hard cases and 30,000 texts broken at random; numbers, key order, repeated keys and escapes come back as written; every repair
is named with its line and gives valid JSON; errors point at the place; each line's path leads to the value it shows. The `page` suite pastes,
folds, finds and copies at phone and desktop size, opens a 2 MB file, and watches that what is pasted is neither sent nor stored.

## JWT Decoder

```sh
npm run test:jwt_decoder
node test/jwt_decoder.mjs find verify   # named suites; only `page` needs Chromium (own server)
```

`jwt_decoder.mjs` runs the inline core of `tools/jwt_decoder.html` in Node. It finds one token in twenty kinds of pasted text (curl, log,
JSON, wrapped lines), shows JSON exactly as it was written, draws the line at `exp` and `nbf` to the second, and checks signatures of every
algorithm against Node's own crypto and the vectors in `jwt_decoder.vectors.json`: the worked examples of RFC 7515, 7520 and 8037, public
keys only, and a certificate made with openssl. `contract` holds what the page before the remake could do. The `page` suite goes through it at
phone size and watches that no token reaches a server, the address or, unasked, localStorage.

## Image to Text Converter

```sh
npm run test:imagetotext
node test/image_to_text_converter.mjs core   # plain Node; `read` and `page` need Chromium and the engine from cdn.jsdelivr.net
```

`image_to_text_converter.mjs` tests what `tools/image_to_text_converter.html` puts around Tesseract. `core`: shadows evened out, tilt and
sideways pages found, long screenshots cut only between lines, prose columns told from receipts and bank statements, no word dropped
silently, marks that follow every edit, the language of a text. `read` draws eight awkward pictures and wants 95 to 98% of the signs
right; it also reads the page's built-in example again, so the example never promises more than the page does. `page` goes through
checking a word, a language noticed by itself, framing a part, a missing engine and a broken file. The example is a picture and the words read
in it, both inline. After a change to the reading that alters it, take the new words from `optical.page().lines`.

## Compost Mortem (Worms)

`npm run test:worms` reads the rules of `games/worms.html` out of the page (between its two `// ====` lines), runs them in Node, then
opens the page in Chromium on its own server; about a minute. Its header lists what it holds: nothing moves the aim between pressing
and letting go of Fire, the first tap starts the sound and it goes on, the ground is never copied while playing, fuses, wind, climbing,
twine and air strike do what they say, a seed always grows the same garden, a match survives a reload with a shell in the air (also
one saved by the page of September 2026, `test/fixtures/worms_first_save.json`), and matches between computers end, seldom hurt
the shooter's own side, and hard beats easy. After changing a weapon or the computer, look at the table `node test/worms.mjs --bots` prints.

## QR Code Generator

```sh
npm i --no-save zxing-wasm@3.1.6    # `page` is skipped without it; add qrcode@1.4.4 jsqr@1.4.0 to run offline
npm run test:qr_generator           # or: node test/qr_generator.mjs core
```

`qr_generator.mjs` checks what goes into a code (`core`, plain Node: every printable character in a Wi-Fi name and password, links,
numbers, vCards, mail) with the parser of the QR Code Reader page, and the PNG and SVG the page saves (`page`, Chromium, own server)
with ZXing. It holds the badge to that: it may say "scannable" only where ZXing reads the same text. A test logo must not contain a QR
code itself, as a screenshot of this page does: the reader finds that one instead.
## Liquid War

`npm run test:liquidwar` runs the rules out of `games/liquid_war.html` in Node, then plays the page in Chromium (it starts its own
server; about half a minute). `node test/liquid_war.mjs rules` needs no browser, `page` only that. The rules part holds what makes a
battle end: more mass wins, attacking beats sitting still, an army hit from all sides falls several times as fast as from the front.
It broke once with every other test green, because two fronts traded fighters for ever. The page part keeps old ladder counts, old
links, the daily result in the format `daily.js` reads, and a battle through a reload.

## Video Cutter

```sh
npm run test:videocutter                   # or: node test/video_cutter.mjs
node test/video_cutter.mjs pure copy       # named suites only
```

`video_cutter.mjs` evaluates the `<script id="core">` block of `tools/video_cutter.html` together with `tools/mediabunny.js`. `pure`
needs only Node, `copy` needs ffmpeg, `exact` and `page` need Chromium and a server on :8099 too. `FFMPEG_CORE=<dist/umd of @ffmpeg/core@0.12.10>`
adds the exact cut in a browser without WebCodecs. The clips carry their frame number in
the picture and a beep in every second, so a cut is judged by what ffmpeg reads out of the saved file: which frames, how far apart,
where the sound sits. `tools/mediabunny.js` is a build of the library's parts the page uses; `util/video_cutter/entry.js` says how to make it.

## Text Compare & Code Diff Tool

```sh
npm run test:code_diff
node test/code_diff.mjs fuzz cases   # named suites; `patch` needs git, `page` Chromium (own server)
```

`code_diff.mjs` runs the inline core of `tools/code_diff.html` in Node. For 5,000 random pairs under every option the rows must add up to
both texts, and "no differences" must be said exactly when it is true; the patch must make git turn the old text into the new one. `cases`
holds how a difference reads (which line stands beside which, whole numbers, look-alike letters, text wrapped elsewhere), `files` Word
files and encodings, `speed` 100,000 lines. `page` goes through it in Chromium and watches that no text reaches a request, the address or
localStorage (both texts are kept in sessionStorage, for a reload).

## ToDo List

```sh
npm run test:todo
node test/todo_list.mjs core tabs   # named suites; `core` runs in Node, the rest in Chromium (own server)
```

`todo_list.mjs` holds the page to three promises. A task is never lost: two tabs add to one list, a tab that slept reads before it
writes, a damaged save is put aside, a file that is no backup changes nothing. Every change can be undone, field by field, so that undoing
leaves alone what another tab did since. The order somebody drags is the order that stays, by mouse, finger and arrow keys. The timer is
tested against a clock the suite moves, with the page's own ticks held back as in a hidden tab, over a reload and with two tabs open.

## Sudoku

```sh
npm run test:sudoku
node test/sudoku.mjs core keep   # named suites; all but `core` need Chromium (own server)
```

`sudoku.mjs` guards `games/sudoku.html`: a begun puzzle survives every reload whatever its seed (half of them used to be lost on the second),
old links open the puzzles they always did (golden table, made with the page as it was before; a changed generator breaks links, so do not
re-record it), New game, a link and the daily keep what was begun, and a hint's steps are true, enough and in the words of the Sudoku Solver,
whose methods the page holds as a copy: change them there first, then copy them over.

## Sudoku Solver

```sh
npm run test:sudoku_solver
node test/sudoku_solver.mjs steps wrong   # named suites; `page` needs Chromium (own server), the rest only Node
```

`sudoku_solver.mjs` runs the inline core of `tools/sudoku_solver.html`. The page promises more than a filled grid: that the solution is the
only one, that every step follows from what is there, that the wrong digit is among the marked ones, and that what it fills in while a clue is
missing is common to all solutions. Counts are held against a second solver in the suite that shares no code with the page; steps, marks and
common digits against some 200 puzzles made from a seed and the hardest ones published. The grids that take a plain solver minutes are held to
a number of tried positions, not to a time. `page` types, solves, steps, undoes, pastes, links and reloads on a phone.

## Image EXIF Data Viewer

```sh
npm run test:exifviewer
node test/exif_viewer.mjs core   # Node only; `page` needs Chromium (no server)
```

`exif_viewer.mjs` holds the page to one promise above all: "no metadata" is said only of a file that was searched to its end. The page used
to say it of every iPhone photo, because it could not read HEIC. `core` runs `<script id="core">` on small files made by Pillow and libheif
(`exif_viewer.fixtures.json` says what is in them), on the same files cut off at 64 places and on 2,000 damaged ones. The part of that block between the
two "shared" lines is the code of `tools/metadata_cleaner.html`; the suite fails when the two differ, so a change is made there and copied. `page` reads what
the visitor is told, saves clean copies, a photo of several MB among them, and checks that they stand the way the original did.

## Invisible Character Inspector

```sh
npm run test:invisible
node test/invisible_character_inspector.mjs cases   # named suites; `page` needs Chromium (own server), the rest only Node
```

`invisible_character_inspector.mjs` holds the page to a promise with two sides: "Clean" harms no text, and nothing hidden gets away. The page used to judge
every character by its number alone, which took families of emoji apart, broke Persian and Hindi words and wrote Russian half in Latin letters. Now each is judged
where it stands. `languages` runs the names of all countries and languages in 58 languages, from Node's locale data, through the clean-up and wants them back
unchanged; `emoji` does so with the emoji of the Emoji Search page. `cases` holds the other side: fake domains, Trojan Source, fillers in names, messages in tag characters, selectors
and zero-width bits. A new exception for some language needs a case there that shows what it must not let through. `page` checks files in old encodings, undo and "Copied".

## Strike Anywhere (Icy Tower)

```sh
npm run test:icytower
node test/icy_tower.mjs pacing   # named suites: world, rules, pacing; plain Node, a second
```

`icy_tower.mjs` runs the DOM-free core of `games/icy_tower.html`. The `world` suite checks repeatable towers and reach from a standing jump.
The `rules` suite checks the hop, running leap and spin, wall turns, chain scoring, the single spare spark, brittle ice and rising water.
It covers old saves and resuming mid-turn, mid-spin and during a rescue. In `pacing`, bots with different reaction times climb the same
60 towers. Practice has to pay and every climb has to end. `VERBOSE=1` prints the table.

## PNG to SVG Converter

```sh
npm run test:svg
node test/image_to_svg_converter.mjs shapes ends   # named suites; `browser` needs Chromium and a server on 8099, the rest only Node
```

`image_to_svg_converter.mjs` draws shapes whose outline it knows (circles, rings, squares, stars, gradients, letters), turns them into pixels as a paint program or a
JPEG would, and measures how far the curves found by `const Vectorize` stray from the truth, in fractions of a pixel, and how many points they take. `letters` and `ends` hold small type
together: a thin leg keeps its colour, serifs end square, pen strokes round. `knots` wants no outline to cross itself, as a cutter would follow it. `files` reads the SVG, PDF, EPS and DXF back and compares sizes; `odd` holds the inputs that break
tracers: one pixel, noise, nothing but transparency. `browser` opens files of every kind, changes, undoes, cancels and reloads, and wants a download asked for in the middle of a
change to contain that change. A change to the tracing that passes here can still look worse: compare a few real logos by eye before and after.

## Achtung, die Kurve! (Kurve)

```sh
npm run test:kurve
node test/kurve.mjs --core   # or --bots, --page (Chromium, own server); VERBOSE=1 prints every check
```

`kurve.mjs` reads the rules of `games/kurve.html` out of the page, between its two `// =====` lines. `core`: solid lines end a round and holes let a cart
through from any angle, the boards are alike on all sides, points, ten per rival and two clear, what each road sign does and that it wears off, one seed
one round. `bots`: every round ends within a minute, a Driver beats a Learner and a Racer beats a Driver; the lines `--bots` prints are the
place to look after touching speed, holes, field sizes or the bots. `page`: joining by key, browser shortcuts left alone, pads for one and for two, a match kept over
a reload (also under the `?seed=` addresses the page of 2026-09 wrote), damaged saves, the cards. All of it takes about 25 seconds.

## Learn Piano

```sh
npm run test:piano
node test/learn_piano.mjs music judge   # named suites: music, judge, hint, hands, cards, save, hear, page; only `page` needs Chromium (own server)
```

`learn_piano.mjs` holds the page to three promises: the music is written correctly, a right key is told from a wrong one whatever it is played on, and
progress stays. `music` adds up every bar of the 15 songs and all exercises, keeps the hands off each other's keys and compares the melodies note by note.
`hands` checks where the five finger rings lie in every piece, the octave in words and the one rule for going on by itself: what was passed goes on, what
needs another try stays. `judge`, `hint` and `cards` cover playing in time, the sentence after a wrong key and which notes the reading trainer asks again. `save` merges two tabs and
keeps erased things erased. `hear` runs the microphone's ear over synthesized notes with noise and echo; it only catches what is plainly broken, so after a
change to `Ear` measure on the recordings its header names. `page` plays in Chromium by touch, computer keys, a stand-in MIDI keyboard and a sound file as the microphone.

## Tilt Maze

```sh
npm run test:tiltmaze
node test/tilt_maze.mjs rules   # without a browser, about 5 seconds
```

`tilt_maze.mjs` reads the rules of `games/tilt_maze.html` out of its `<script id="core">`. `rules`: every seed gives five sound boards (the line crosses no
hole and no wall, every return place lies on it) that a hand not much steadier than a person's can finish; the boards of a few seeds and the long board are pinned by a
checksum, because a seed in a link and a time kept for it stand for those very boards; the ball rolls no further than physics lets it, passes through no wall at any
speed, comes to rest on a level board and falls only where a hole is. `page`: in Chromium, that a phone's own way of being held is level and each side of it rolls the
ball the right way in all four screen turns, that a phone without a sensor is steered by dragging, mouse and keys, a fall, a course finished and kept, a round carried on after a reload.
If a pinned checksum changes, old links and records point to other boards: change the store's keys with it, or do not change the boards.

## Reaction time and attention test (The Gap)

```sh
npm run test:the_gap
node test/the_gap.mjs core   # without a browser, under a second
```

`the_gap.mjs` reads the rules of `tools/the_gap.html` out of its `<script id="core">`. `core`: which presses count (too early, a guess, in time, a lapse, missed), the figures by
hand, that what the verdict says follows from the presses listed, that people who do not change are rarely told they slowed down, and the comparison curve against a numerical
convolution. `page`: in Chromium, a stand-in person with a fixed delay is measured at that delay, the press counts and not letting go, a held key is one press, nobody there or a hidden tab
pauses the run, decoys, runs stored by the page of 2026-06, damaged saves, two tabs. How late a real screen or touchscreen is cannot be tested here; the page says so.

## Water sort (Glass Act)

```sh
npm run test:watersort
node test/water_sort.mjs rules   # without a browser, about a second
```

`water_sort.mjs` reads the rules of `games/water_sort.html` out of its `<script id="core">`. `rules`: pours by hand with hidden layers, padlocks, tumblers and tinted bottles, 200 random games that lose no drop,
all 100 deals can be sorted without the spare bottle, grow harder and have a par that can be reached, every tune has full bars and a chord for each. The deals are pinned, since a saved game is a list of pours. `page`: in Chromium,
deals of the day, a round kept over a reload, undo, dead end and Rewind, a whole song by taps up to the next one, hints, the setlist, every house drawn, saves of the first tour (36 songs) and the second (80), and damaged ones.

## Image Noise Reducer

```sh
npm run test:noisereducer
node test/image_noise_reducer.mjs core   # without a browser, about ten seconds
```

`image_noise_reducer.mjs` measures what the page does to a picture. `core`, the `<script id="core">` in Node: the noise found is the noise put in, also behind a JPEG's rounding and not where texture only looks like it; cleaning gains so many dB, less of it leaves more
grain; a clean picture stays as it is; tiles without a seam; specks go, corners and thin lines stay; transparency, tiny sizes, EXIF. `page`, in Chromium: the example against the same scene at ISO 100 (`test/image_noise_reducer/iso100.jpg`), a file, a paste, no picture, Save pressed early, formats, names, sliders, keyboard.
The constants of the core were set on 16 pairs of the Natural Image Noise Dataset (a scene at ISO 2500 to 25600 against ISO 100, CC0 and CC BY, on Wikimedia Commons as `NIND_<scene>_ISO<n>`), as they are and as JPEG at quality 82, and judged after a gain and offset per colour, because the exposures differ a little.
The pairs are too large to keep here. Whoever changes a constant fetches some again: one scene says little.

## Barcode Generator

```sh
npm run test:barcode
node test/barcode_generator.mjs bars read list labels files   # without a browser, two seconds
python util/barcode_generator/judge.py                        # 2,000 random codes read by zxing-cpp; pip install zxing-cpp pymupdf pillow
```

`barcode_generator.mjs` runs the `<script id="core">` of `tools/barcode_generator.html` in Node and the page in Chromium; its header says what each part promises. The bars are held to
`barcode_generator.vectors.json`, 330 codes of eleven kinds that zxing-cpp read out of a PDF drawn by the page. After a change to an encoder run `judge.py`, and with `--write` only once it finds nothing.
The outlines of the digits come from `util/barcode_generator/glyphs.py`, which writes them into the page from CTAN's free OCR-B.

## DICOM Viewer

```sh
npm run test:dicom
node test/dicom_viewer.mjs pictures files sides zip           # without a browser, two seconds
python util/dicom_viewer/make_fixtures.py --many 9            # 500 random pictures by other encoders; its head says what to install
DICOM_MANY=/tmp/dicom_many_9 node test/dicom_viewer.mjs pictures
```

`dicom_viewer.mjs` runs the `<script id="core">` of `tools/dicom_viewer.html` in Node and the page in Chromium; its header says what each part promises. `dicom_viewer.fixtures.json` holds pictures packed by CharLS, libjpeg-turbo and OpenJPEG and files written by
pydicom, each with the samples it must give; `util/dicom_viewer/make_fixtures.py` makes it. A wrong side or a wrong value looks as good as a right one: after a change to a decoder run it on 500 random pictures too. Node is more forgiving than browsers with deflated data, so that part is tried on the page.

## Bicycle game (Year Round)

```sh
npm run test:bicycle
node test/bicycle_ride.mjs rules   # without a browser, about fifteen seconds
```

`bicycle_ride.mjs` runs the land (`makeCore`) and the ride (`makeRide`) of `games/bicycle_ride.html` in Node and the page in Chromium; its header says what each part promises. Hands off the bars, the bicycle has to go from
the pass to the house by the sea by itself, dry and on the road, so whoever moves the road, the river or a rock runs `rules` first. A caption may claim no more than the picture shows. It cannot see whether the land is beautiful:
after a change to shaders, plants or colours, look at stills of all twelve months. `YR` in the console goes anywhere: `YR.jump(3990)` is September (480 m of road are a month), `YR.sim(60)` rides on without waiting.

## Printable Calendar

```sh
npm run test:printcal
node test/printable_calendar.mjs days holidays clocks read files sheets pdf   # without a browser, ten seconds
python util/printable_calendar/make_vectors.py                                # holidays, ISO weeks and Easter again; pip install holidays
```

`printable_calendar.mjs` runs the `<script id="core">` of `tools/printable_calendar.html` in Node and the page in Chromium; its header says what each part promises. The holidays of 29 countries and their regions are held to
`printable_calendar.vectors.json`, written by the `holidays` package for 2026 to 2036; where the page is right to differ, `EXPLAINED` in the suite says why, and a reason that is no longer needed fails too. When a country changes its law, or a new
year's official list (gov.uk, opm.gov) differs, change the rule in the core first, then the vectors. The clock changes are checked against the time zones of the Node that runs the suite, so an old Node may be the one that is wrong.

## Drawing for Kids

```sh
npm run test:drawingforkids
node test/drawing_for_kids.mjs core pages hands sheet keep sticker paper     # any of them, half a minute together
```

`core` runs the `<script id="core">` of `tools/drawing_for_kids.html` in Node: the bucket on lines with gaps, soft edges, crayon grain and a colouring page's areas. The rest is in Chromium, `hands` with real touches: two fingers, the side of a hand,
staying inside the lines, the mirror, every tool and the eraser after it. `sheet` turns the phone, undoes and redoes across a change of page; `keep` holds the page to what a child made: a reload, "My pictures", a link to a page, a save of the older version, a damaged one. `sticker` lifts and
moves stickers over paint and lines, and does what lost a picture in a tester's hands: the bin tapped twice, a page changed after Undo had emptied it. `pages` draws all colouring pages and counts their areas; whether they look right is for the eye.
