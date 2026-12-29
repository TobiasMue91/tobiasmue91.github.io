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
* `probes/hands.mjs` gives a tester phones to look at and tap, one browser each, with a chat and a mailbox between them: a tester who sees no source finds what no script does.
* "Not tried on Firefox and Safari" below is from before `probes/engines.mjs`, which starts both engines here (a real phone it is not).

## Due

* **Some 27 tools are dead on an iPhone older than iOS 16.4** (March 2023): a regular expression with a lookbehind, `(?<=` or `(?<!`, is a syntax error there, and one stops the page's whole script. `grep -lE '\(\?<[=!]' tools/*.html games/*.html` names 29 (in the Regex Tester it is only text), the Tip Calculator, Word Counter, Invoice Generator, Expense Splitter and Printable Calendar among them; no game.
  Checked with a parser set to the older language, 2026-12-28; never run, as Safari's engine here is newer. How many still have such a phone is a guess (one or two in a hundred). Most are one line each: capture the character and put it back, or `split` with a capture.
  `related.js` itself calls `seen.at(-1)`, which Safari has since 15.4: before that the related pages stay empty on every page (read in the code). New in #799. Passed over: #801, #804, #805.
* **Subnet Calculator: two networks at once break it.** `192.168.1.0/24, 192.168.2.0/24` (with or without the space) throws "Cannot convert undefined to a BigInt" (`countText`, called by `renderCidr` in `tools/subnet_calculator.html`), and the page goes on showing the network before.
  Seen three times by script, 2026-12-27. One message, or a table of both. New in #790. Passed over: #796, #801, #805.

## Open

* **What the SVG Path Editor was not tried on**: a real phone, and SVGs straight from Illustrator, Figma or Inkscape. 1,300 icons of five sets came out as they went in; WebKit and Firefox export the same as Chromium (52 files). A tester with simulated touches set the stroke width by swiping over its slider: whether a real phone does that was not seen. It says so and leaves out text, pictures, masks, clip paths and filters; a gradient becomes one colour. "Combine shapes" still traces a raster. 2026-12-29. New in #805.
* **File Type Identifier says nothing when its engine does not load.** Its one script is a module from cdn.jsdelivr.net; with that host blocked, nine files were opened and the page stayed as it was, without a word. Seen twice by script, 2026-12-29; how often anybody's network blocks that host is a guess. `probes/no_cdn.mjs` does not name it. New in #805.
* **Voice Recorder: the warning that it was too loud stays under a finished recording**, and the microphone stays open after it. Seen with Chromium's pretend microphone, which is loud by itself, 2026-12-29. New in #804.
* **What the remade DICOM Viewer was not tried on**: a real hospital CD (its files were pydicom's 78 samples and some 1,500 made by the encoders of other people), a real phone (in Chromium here a ZIP of 400 made-up compressed CT pictures showed the first one after a second), a radiologist. It does not read High-Throughput JPEG 2000, video, segmented palettes or
  files with a password, says so for each, and does not draw overlays or saved marks. The three big decoders are slow on films of 8 megapixels (JPEG 2000 5 s in this container, JPEG-LS 1.7 s). 2026-12-29. New in #804.
* **Pages at a larger text size.** With text at 135 %, as Chrome on Android sets it for who asks for larger letters, 39 of 364 pages change on a phone 390 px wide: 30 slide sideways by 10 to 79 px (Font Pixel Preview, Printable Calendar, UUID Generator, LaTeX Editor, Physics Simulator, Sensitive Data Redactor, Clock, Family Tree Builder most),
  the others have a button cut or past the edge (Connect Four's "2 players", Nine Holes' "NEXT HOLE", Curling). `probes/large_text.mjs [--tools]`, 2026-12-29; an iPhone enlarges in another way. In the pages looked at by eye nothing became impossible. How many visitors enlarge text is not known here. New in #801.
* **Homepage search: "typing" lists Text to Handwriting and CSS Cursor Types first**, the Typing Speed Test only seventh, and "moon phase" finds nothing (there is no such page). Typed on a phone, 2026-12-29. New in #801. Passed over: #804, #805.
* **What the remade Sound Effect Generator was not tried on**: an ear, and a real phone. Its voice equals jsfxr's to 13 decimals and the original C++ closely, and each pad's promise (a coin steps up, a laser falls) is measured, but whether a "Whoosh" pleases nobody has judged. sfxr.me could not be opened from here: its links were made with its own library.
  Its Pitch slider does not stop on notes (they can be written under "Notes"), and by Tab it is some 45 stops from the top of the page. Firefox plays the distorted sounds of the page's earlier version 4 ms earlier than Chrome, as before. 2026-12-29. New in #801.
* **What the Animal Size Comparison was not tried on**: a real phone, a real screen reader, a biologist. Every outline is scaled by one published measurement (`util/animal_size/animals.txt`, read in Wikipedia 2026-12-28), and what follows from the outline was checked against published ranges; the gorilla's height on all fours is worked out from the length of its limbs. Since 2026-12-29 it holds 397 animals; still missing because no free outline of the species itself was found: goliath frog (only photos), Patagotitan (only a picture under BY-SA). `util/animal_size/nearest.txt` says what is offered instead of some 400 others.
  Patagotitan, Supersaurus and Mamenchisaurus are missing: PhyloPic has no free outline of the first two. New in #799.
* **What `saves/` was not tried on** (scores and saves taken to another browser, by file, text or QR code; an iPhone's app that asks for them): a real iPhone, the share sheet, a real camera at the QR code. Safari's engine and Firefox ran the whole way here, 2026-12-28; the QR codes of all 40 sizes were read by zxing-cpp (jsQR fails from size 23 on: its gap).
  WebKit says that an app on the home screen has a storage of its own by design (bug 181849) and that Safari deletes what a site has kept after seven days of use without a visit (its blog of March 2020, bug 209501); whether an app is spared is told both ways, so no page claims it. Files a tool keeps in IndexedDB (photos, songs, recordings) do not travel.
  Where a game was played on both sides the page can only say since when, not how far: each game counts in its own way, and a line per game ("best 20,480") would have to be read out of 135 kinds of save; `daily.js` does it for fifty. How many people change device is a guess. New in #796.
* **A full storage loses progress without a word.** All pages share some 5 MB. With it filled, one of 134 games throws (Bingo), and CSS Flexbox Generator, PHP Minifier, Fractal Viewer and LegalFinder on a mere theme key; all others play on and keep nothing, and none says so. By script, 2026-12-28. That anybody fills 5 MB is a guess: pictures in Drawing for Kids or the App Creator's versions could. New in #796.
* **Downloads whose address is taken back at once: nothing to do.** Ten pages call `revokeObjectURL` in the same breath as the click, 26 within a second; every file still arrived whole in Safari's engine and in Firefox, 2026-12-28. New in #796.
* **Expense Splitter shows its example in € while "USD $" is chosen.** Seen once, 2026-12-28, small. The Unit Converter and the Number Base Converter read awkward input right: nothing to do. New in #796.
* **Sound that stays dead after a call, a lock or another app on an iPhone: mended by `resound.js`, never seen on an iPhone.** 115 of the 127 pages a bot got to sound never called `resume()` in the state "interrupted" (MDN, WebKit bugs 263627, 276016, 281955, all open on 2026-12-28); none is left. The interruption is a stand-in;
  in WebKitGTK the hook works as in Chromium. Not mended: bug 273511 (a context that is "interrupted" from its first moment and refuses `resume()`) and 283419 (silent while state and clock both say it runs). New in #795.
* **No game is slow by its own code**: nothing to do. The main thread's time per frame in play, all 135 games on a phone's screen, by script and by a profile of the eight highest, 2026-12-28: under 2 ms of the page's own JavaScript everywhere but Timberbound (11 ms, three.js's matrices). The rest is drawing, which this container does without a graphics card, so
  high numbers here (Escapement's `drawImage`, 11 ms) say nothing about a phone. New in #795.
* **`test/code_minifier.mjs` fails now and then on Hummingbird** ("layout use 73,88 -> use 74,88"): the bird's wing beats by a CSS animation, and the suite compares two pictures of it. The same file loaded 120 times gave 73 in 12 and 74 in 105, 2026-12-28. Nothing is wrong with the page or the
  minifiers; the suite should stop animations before it measures. New in #795.
* **"Clear" with no way back.** On 23 of 118 text tools one tap empties what was typed. Ctrl+Z brings it back on 17 of them, not on 1337, HTML Entity Converter, JavaScript Obfuscator, PHP Minifier, Cribwork and Sensitive Data Redactor, and a phone has no Ctrl+Z; none asks or offers an undo. The buttons mostly stand beside Copy.
  Typed and pressed by script, 2026-12-28. That people hit it by mistake is a guess. New in #795. Passed over: #801, #804.
* **Right-to-left text in text tools**: about 90 of 106 tools with a text area have no `dir="auto"`, so Arabic and Hebrew stand on the left with the full stop on the wrong side. By grep, 2026-12-28; not for fields that hold code. New in #795.
* **File Type Identifier** is a bare box on an empty first screen, with no example and no suite; its answers were right in #715. One screenshot, 2026-12-28. New in #795. Passed over: #804.
* **Games for somebody who cannot tell red from green, what is done and what was not looked at.** 127 of 135 games photographed at the first screen and behind a start button as a deuteranope sees them (`probes/redgreen.mjs --shots`), 2026-12-28. Mended in #794: Rubik's Cube, Topple, Ludo, Scatter, Mind Meter
  (Stroop, Count) and Lumenwright, held by `test/redgreen.mjs`. Fine, as a shape, letter or badge says the same: Kurve, Mastermind, Water Sort, Bubble Shooter, Moodswing, Color Flood, Wordle, Worms, Shopfloor, Crazy Eights, Peggle, Glyphgate; Liquid War by its shades. Not looked at: later levels and menus, tools,
  the enemies of Mini Tower Defense (close colours, perhaps not close shapes), Webcraft, Timberbound, Escape the Maze, Mushy Peas, Push Mine, Hummingbird, Lanternwind, Bottom of the Sea, eyes that miss blue, and no colour-blind person has played any of it. New in #794.
* **Rubik's Cube on a phone held sideways**: the cube is some 85 px wide on a screen 350 px high, between a clock that takes a third of the height and the buttons; a sticker is 10 px, too small for a finger. Beside each other they would fit. Screenshot, 2026-12-28; it was so before. New in #794. Passed over: #796.
* **What the HTML Table Generator was not tried on**: a real phone (does the cell stay in sight above an iPhone's keyboard?), and real e-mail programs: its inline styles were only compared with its CSS, pixel by pixel in Chromium, never sent. Outlook on Windows draws with Word and knows no rounded corners. A copy from a real Excel or
  Google Sheets was imitated from their known HTML. 2026-12-27. New in #792.
* **Homepage search: "make a table" shows the Interactive Periodic Table first**, then the Markdown and the HTML Table Generator. Typed on a phone, 2026-12-27. New in #793.
* **What `test/covered.mjs` does not see** (parts of a page lying on each other; 17 pages mended in #793): what is placed absolutely (Memory Match's hint over its Skills button was found by eye), what is drawn on a canvas, screens after the first round, and overlaps under 14 px (Ludo's rings, by eye). Every game was looked at once by eye after its
  start button, upright and sideways, 2026-12-27; menus, end cards and tools only by script. No real phone was tried. New in #793.
* **Sound switched off stays off after a reload: nothing to do**, but for Sunset Hoops, where nothing in the page saves it. 78 games by script, ten more by reading their code, 39 have no switch on the first screen and were not looked at. 2026-12-27. New in #793.
* **Memory Match on a phone held sideways**: the cards of the first plate are 55 px wide, a third of the height goes to score, clock and the Skills button. Screenshot, 2026-12-27; it was so before. New in #793.
* **What lies under a phone browser's own bar was measured with an imitated bar** (`test/reach.mjs` makes every `vh` as long as on a phone with its bars showing, 82 px upright and 44 sideways): 15 of 362 pages had something there, all mended in #789. It sees first screens, the game behind a start button, and closed
  dialogs that scroll in themselves; not a dialog without `overflow` (the PDF Editor's signature dialog was found by eye), and nothing that comes up later. No real phone was tried. 2026-12-27. New in #789.
* **What the Photo Editor's strip under the picture was not tried on**: a real phone, above all whether the text field in it stays above an iPhone's keyboard. A text still cannot be changed once it stands (undo, and again); two fingers do not zoom the picture; a drag with Move shifts the photo itself where no text was added, as before. That one click with Move wiped out the whole photo, on a desktop too, was found only because a tester tapped where nothing was asked of them (mended in #789): let testers wander. 2026-12-27. New in #789.
* **Signing in the PDF Editor on a phone**: the signature lands on the text in the middle of the page, the properties box then covers half of it where it is dragged to the lower third, and its handles lie so close together that one tester turned it upside down. One tester, screenshots, 2026-12-27. New in #789.
* **`test/reach.mjs` needs `games/webcraft.html` run twice to be sure**: its missing buttons on a long phone held sideways (mended in #789) were reported in some runs and not in others, with 3D drawn in software. 2026-12-27. New in #789.
* **Turning the phone in the middle of a game: nothing to do** in every third game (45 of 135; upright, sideways, back; errors and squashed canvases, by script). **Blurred canvases on a phone with three pixels to the point: nothing to do**: only Worms (on slow devices) and the Fractal Viewer draw coarser, both on purpose. **The Subnet Calculator reads awkward input right**
  (`/33`, a wildcard mask, leading zeros, a pasted address with `http://`, a zone index); two networks at once it does not, see below). Listed so that nobody repeats it. 2026-12-27. New in #789.
* **Focus that cannot be seen.** 27 of 228 tools have a stop that looks the same with the keyboard's focus as without, among the first nine: Drawing for Kids 8, Argumentator 4 (tabs and sliders), Pixelate 3, the others one or two, about ten of them text fields that at least show their cursor. `probes/focus_seen.mjs --tools` names them, 2026-12-27. Games not looked at.
  New in #790.
* **What the Barcode Generator was not tried on**: a real scanner, a real printer with a sheet of labels, a phone. All files were read by zxing-cpp from the PDF's own picture, 2,000 random codes and seven sheets, also at 203 dpi. The label sizes agree with gLabels' templates to 0.3 mm, but for L7163, whose pitch
  is 101.6 mm here and 103 mm there. Not in it: QR and Data Matrix (the QR Code Generator is a page of its own), a layout of one's own on the label, GS1 DataBar. Its last critic gave 7 for first impression and clarity and 6 for the phone: with a long list and an error in it, "Download PDF" lies a screen below. That anybody looks for it here is still a guess: the next search export will tell. 2026-12-27. New in #790.
* **What jumps while a page opens: next to nothing.** 362 pages on a phone with the site's scripts 350 ms late: only Emoji Search (0.11) and Household Planner (0.10, 0.22 on a second visit) pass a layout shift of 0.1. `probes/shift.mjs`, 2026-12-27. New in #790.
* **Controls on an iPad: nothing to do.** 135 games opened at the size of a tablet with touch: none lacks the buttons it shows on a phone. By script, 2026-12-27, without playing them. New in #790.
* **Puzzles on paper, what is missing or was not tried**: a printer, an iPhone and Safari (WebKitGTK cannot print here; Chromium and Firefox did); the Nonogram has no print button on a phone, where its head is full (the browser's own Print works); Word Search and Nonogram print one puzzle at a time, Sudoku up to ten pages.
  Of 227 tools' first screens printed without backgrounds only the Flashcard Maker came out blank (mended); the other games were not printed. 2026-12-27. New in #787.
* **Copied links bring back what they promise**: nothing to do. About 185 pages with something in their address, fields changed, link copied and opened in a fresh profile by `probes/share_links.mjs`; what differs is the visitor's own setting, a clock or a text the page says is not in the link. About 8 games not reached. 2026-12-27. New in #787.
* **Seven daily games change at midnight UTC, the other forty at the visitor's own**: Glyphgate, Five Rungs, Basketball, Flappy Bird, Marble Slalom, Liquid War, and Mini Tower Defense, which stands in no daily list. At six in the evening in Los Angeles they already give tomorrow's round, under tomorrow's date.
  By script with the clock and time zone set, 2026-12-27. `daily/index.html` says so in its small print and `daily.js` copes (`utc: true`), so little is lost; mending it means both the game's day and that flag, and one day on which a round comes twice. New in #791.
* **What the remade Blobby Volley was not tried on**: a real phone (the feel of the pads, vibration), its sounds by ear, and a person: how hard the five opponents are was set with a bot that sees late and misses by a good deal (23, 10, 7, 1 and 0 matches won of 24). On an upright phone the blobs are 32 px wide, because the
  court has to be as wide as the screen. WebKitGTK and Firefox play it without an error. 2026-12-27. New in #791.
* **Alarms in a tab that is not in front: nothing to do** for the Timer and the Pomodoro Timer. Chrome wakes a hidden tab's repeating timers once a minute after five minutes; the Timer puts its alarm on the audio clock when it starts, the Pomodoro and the To-Do List wait with a single timeout. From the code, 2026-12-27. New in #791.
* **77 of 243 tool pages have no dark colours** (`prefers-color-scheme`), some of them because they are dark anyway. By grep, not gone through; as many designs as pages. 2026-12-27. New in #791.
* **What the remade Audio Normalizer was not tried on**: a real phone (one hour of stereo took 2.6 GB of memory and three minutes here, beside other work; an iPhone may drop the page), real voices (its talkers are synthesised; "Even out" has 24 dB of lift, which raises a room's hum with a whisper), and
  the MP3 encoder in Safari and Firefox, which could not load it here; both play, compute and save WAV. It writes no M4A or OGG, takes over only an MP3's title and cover, and of a video gives the sound, not the film. New in #786, 2026-12-27.
* **What pasting a file (`drop.js`) was not tried on**: a real Mac and Windows. In Chromium and Firefox a picture and a file came from this container's own clipboard; WebKitGTK hands a page nothing from it, so there the paste was a made-up event. What Finder and Explorer put beside a file (nothing, or its name) is from
  their documented behaviour. Pictures cannot be pasted into a page on most phones. 2026-12-27. New in #785.
* **The same file chosen a second time does nothing** on the Color Picker and the CSS Border Radius Generator: their file field is never emptied, and a browser reports no change for the same file. By grep, not tried, 2026-12-27. New in #785.
* **A large text pasted into a tool: nothing to do.** 400 KB into the first text area of about 95 tools: the worst stands still for 1.6 s (Text Shadow Generator), 1.2 s (Regex Tester) and 0.8 s (Invoice Generator, Zalgo), the others half a second or less. `probes/big_text.mjs`, 2026-12-27. New in #785.
* **What the remade Image Noise Reducer does not do**: one photo at a time, no RAW files (their grain is far easier to take out than a JPEG's), and strong colour noise in dark red leaves a few dark specks. Never run on a real phone: 18 megapixels take 23 s with three workers in this container, the part in sight 4 s,
  and what an iPhone does with the memory of a photo of 48 megapixels is unknown. 2026-12-27. New in #782.
* **No tool burns the processor while nobody touches it**, but for two of 227: the 3D Fractal Viewer (98 % of a core, it renders on) and the Time Lapse Creator (22 %, its camera). Nothing to do, listed so that nobody measures again. By script, 2026-12-27. New in #782.
* **What the CSS Keyframe Editor was not tried on**: a real phone, above all dragging a keyframe with a finger, and Safari's "Paste" bubble behind "Paste CSS". WebKitGTK and Firefox open it, move the picked keyframe and write the same code. Not in it: scroll-driven animations (`animation-timeline` is kept but not played), a rule for each
  vendor prefix, and pictures of other hosts in the preview, on purpose. 2026-12-27. New in #781.
* **Mouse Accuracy Test, Focus Noise and Glowtide (`chain_reaction`) were played or run on a phone, the Dice Roller was given 29 expressions**: nothing to do, listed so that nobody repeats it. The Dice Roller refuses `2d20k1`, `4d6!`, `4dF` and brackets and says what it cannot read. 2026-12-27. #781.
* **How good the homepage search is, measured blind**: of 178 queries by a helper who knew neither the search nor the catalogue, 135 had a right page first before #780 and 150 after, 145 and 166 among the first five. The suite had said 98 in 100, because its queries were the
  ones it was tuned to: `test/catalogue_blind.tsv` is there now for that. **Tried and useless there: indexing the words of the pages themselves** (buttons, labels, headings, strings in the scripts, 130 to 420 KB): it changed nothing in 177 queries, people use words that stand nowhere on the page.
  Left as it is: what the site lacks still finds something loosely related for about one query in five ("pdf to word"), as before. 2026-12-27. New in #780.
* **The phone's Back button leaves the page from inside a game.** In Five Rungs, Back from a puzzle goes to the page before and not to the list of five; only Hands Up, the Age Calculator, the App Creator and the Synonym Finder know `popstate`. Rounds are mostly saved, so little is lost. Seen once,
  the rest by grep, 2026-12-27. `CloseWatcher` in Chrome on Android would do it for menus without touching the history; a gesture cannot be tried here. New in #780.
* **Copying a picture after a wait**: the Photo Editor, the Signature Maker, the Image Cropper (JPG and WebP) and the Everything Converter ask for the clipboard only once the PNG is made, which older Safari refused; 14 other pages hand over a promise. WebKitGTK takes both, so whether Safari today still
  minds needs a Mac or an iPhone. By grep and one try, 2026-12-27. New in #780.
* **What clicking the printed words in the PDF Editor was not tried on**: a real phone, above all whether an iPhone keeps its keyboard open while the page zooms in to the tapped line (a stand-in field holds the focus for it); Adobe Acrobat and Apple's Preview as readers of the result; a
  file straight from a present-day Microsoft Word. Tried: about 20 real files (Chrome, LibreOffice, Google Docs, LaTeX, NIST, two forms of the IRS); every line taken out and written back leaves their text the same and the picture all but the same. Limits by design: one line at a time, no flow into the next one;
  writing from right to left, letters without a known meaning and drawn letters are refused with the reason; scans need Whiteout; a letter no font at hand has turns its line into a picture. It leans on insides of pdf.js 3.11.174 (`_intentStates`): `npm run test:pdfeditor` before any newer one. 2026-12-27. New in #779.
* **PDF Editor, small things a critic and four testers named**: the page previews on the left never show what was changed, only a blue dot; pulling a line shows no guide; a signature typed by keyboard looks rough when enlarged; nothing closes the gap a deleted line leaves, one pulls the next ones up. 2026-12-27. New in #779.
* **Online Webcam Filters opens on a black screen** with "CATHODE" and "TUNE IN" and shows nothing of what it does before it asks for the camera. Seen on phone and desktop, 2026-12-27. That people leave there is a guess. New in #779. Passed over: #789.
* **Video Thumbnail Extractor and Video Frame Extractor** look like two pages for one job. Both opened once, not compared; an address that ranks would be given up. 2026-12-27. New in #779.
* **What the remade Connect Four was not tried on**: a real phone, and its sounds by ear. The sentence after a game (which disc decided it) is exact, but the first six or so discs of a game cannot be solved while somebody waits;
  there it says how the trap at the end was made, not where the game was lost. The Hard computer still plays by the old search; it could play the last twenty discs perfectly with `judge`, which is in the page. 2026-12-26. New in #777.
* **What `pdfpages.js` was not tried on**: Adobe Acrobat and Apple's Preview, and a form with sums that a visitor fills in after merging. Results were read by MuPDF, PDFium, Poppler, qpdf and Chrome's own viewer; 345 real PDFs look the same before and after. Not carried over, as before: tags for
  screen readers, page labels, attached files (the XML of an e-invoice, too), scripts of the whole document. Two limits by design, neither said on the pages: a second form with the same field names keeps its sums as numbers but no longer adds up, and a page whose drawing commands are damaged keeps the whole
  list of pictures it shares with others. 2026-12-26. New in #776.
* **A file that opens without a password but forbids copying**, as many banks send them, is refused by the PDF Merger as "Locked with a password", with the advice to print it as a new PDF; the Splitter names the reason and links to the PDF Password Unlocker. The PDF Editor opens such files by itself with qpdf. Tried with a file made here, 2026-12-26. New in #776.
* **Beware of PDFium without a form**: `pypdfium2` leaves form fields blank where Chrome shows them, so a merged form looked empty that was not. Chrome's own viewer can be photographed here: headed Chromium under `Xvfb`, then ImageMagick's `import -window root`. 2026-12-26. New in #776.
* **What the Video Compressor was not tried on**: a real phone or a computer with a video chip, where its encoder is another one; here it was Chromium's OpenH264 in software, and Firefox's. How near a phone's encoder keeps to a rate decides how often a second try is needed. WebKitGTK writes no H.264, so Safari's MP4 was not
  seen at all; HDR from an iPhone (HEVC) was only imitated with VP9. One film at a time: a queue for several is missing. The AAC encoder it brings for Firefox is about 5 dB behind FFmpeg's on a test tone with hiss. 2026-12-26. New in #772.
* **Twelve video and audio tools do their work in Safari's engine and in Firefox**: a small MP4 or MP3 opened, and cut, turned into a GIF or a still where that takes one press; exports that need a library from another host could not be tried. Nothing to do. 2026-12-26. New in #772.
* **The Grammar Checker loads 7.2 MB as soon as it is opened**, 15 s at 9 Mbit/s until the first mark (it was twice that until #769). It cannot be less with this checker; whether it should wait for the first tap is open, because the example's marks show what the page does. `sw.js` keeps nothing above 6 MB, so
  the page probably checks nothing offline (from the code). Measured, 2026-12-26. New in #769.
* **What `util/fonts.py` was not tried on**: a real phone. All its pages open in WebKit and Firefox without a new error and both read the rules (`probes/engines.mjs`), but no font could be fetched there; the first picture was measured in Chromium over a slowed line (`probes/slow_line.mjs`). That Google keeps the addresses of its font files is what eight outdated addresses showed (Roboto v15 and Open Sans v13 of about 2015 among them), all still there on 2026-12-26; Google promises it nowhere. Should they go,
  the pages fall back to a system font and `python util/fonts.py --renew` mends all of them. New in #769.
* **All 362 pages open in Safari's engine (WebKitGTK 2.52) and in Firefox 162 without an error of their own**: nothing to do, listed so that nobody sweeps again soon. `probes/engines.mjs`, 2026-12-26. What failed asked for a library from another host, which is
  blocked there, or was too much for a container without a graphics card (Escape the Maze runs once it draws 64 x 48 px). **Not looked at: what happens after the first screen.** The only fault found, six dead sliders in the Photo Editor, came from
  reading for a feature Safari lacks and then trying it. Where to go on: the tools listed here as "not tried on Firefox and Safari" (LaTeX Editor, Regex Tester, Text to Handwriting, Music Player, Passport Photo Maker), recording and video. New in #768.
* **What `canvasfilter.js` was not tried on**: a real iPhone or Mac. In WebKitGTK its pictures match Chromium's own filter; Apple's Safari draws a canvas shadow, which stands in for the blur of a single colour, with a library of its own, so a soft shadow may be a little softer or
  harder there. A 12-megapixel photo was exported from the Photo Editor in 1.2 s, a slider took a quarter of a second. Older iPhones with little memory were not tried. 2026-12-26. New in #768.
* **LegalFinder on a phone**: the field to describe the problem starts at 979 px of 664, under a headline, a paragraph and a list of three. Measured, 2026-12-26; seen again, 2026-12-28. New in #768. Passed over: #772, #794.
* **DOS Player on a desktop**: below the dark page the window is white, because only `body` has the colour. One line of CSS. Screenshot, 2026-12-26. New in #768. Passed over: #772.
* **What the LaTeX Editor was not tried on**: a real phone (its keyboard covers half the screen, the page is told so by `visualViewport`), Firefox and Safari, and Safari's way to a PDF. Its judge is pdfLaTeX, but 1,535 `.tex` files from TeX Live's documentation and eight papers
  from arXiv were only read for false alarms, not compared line by line. Known gaps stand in `LOOSE` in `test/latex_editor.mjs`. Three critics who use Overleaf missed most: real pages in the preview (footnotes at the foot, page numbers in the contents), simple TikZ pictures (a box now), Beamer themes, find and replace,
  an outline. 2026-12-26. New in #767.
* **Two pages for one job**: RegExpress (`regexpress`) and Regex Tester, HTML Minifier (`minify`) and Code Minifier. Whether the weaker ones should lead to the better was not decided: each was opened once, none compared, and an address that ranks would be given up. 2026-12-25. New in #767. Passed over: #781.
* **Pictures and videos saved on an iPhone land in the Files app, not in Photos**, when a page only has a download link; about 45 to 52 pages with a picture or a video to save have no share button, 24 have one. By grep and from WebKit's bug reports, 2026-12-25; it cannot be seen here, and a newer iOS
  may offer Photos by itself: needs a look at a real iPhone first. New in #766.
* **What the Passport Photo Maker was not tried on**: a real phone, Firefox and Safari, a real printer, and no photo of it was handed in at an office. The face finder (`data/facefinder`) found the face in seven of eight portraits, all at the right way up; its lines were off by about a tenth of the head at worst, which is why the page calls them a guess. Three-quarter views and hats are the visitor's to place.
  Whether the head is measured with the hair (US, Indian visa and OCI, New Zealand) or to the skull (Schengen, Canada, Australia, Singapore) decides the cut; the pages of China, Japan and Passport Seva do not say, and the skull is taken there.
  The rules of the US, Australia, New Zealand (passport), Canada (visa), Ireland, Germany and Japan were read in excerpts a search engine shows of the official pages, because those sites refused this container; the others on the pages themselves. All 2026-12-25; they change, a look once a year is due. New in #766.
* **Fractal Viewer on a phone**: the live Julia window and the read-out cover about two thirds of a picture 240 px high. Two screenshots, 2026-12-25. New in #760. Passed over: #791.
* **What the Regex Tester was not tried on**: a real phone, Firefox and Safari. Its marks lie behind the text field and have to break lines where the field does; an iPhone's text area has 3 px more of its own, allowed for from other pages' experience.
  The code it writes was run by Python 3.13, PHP 8.3, Java 21 and Go 1.27; C# and Ruby are missing, C# because no .NET was there to test it. The code finds whole matches only, not their groups. The answer to a tap on a line stands below the text, where a real phone's keyboard may cover it. 2026-12-25. New in #760.

* **Household Planner asks for a plan name or a "plan ID" before it shows anything**, and explains itself in seven points below. Seen once on a phone and read in the code, 2026-12-24. The plans are other people's, live in Firebase: their
  links have to go on working. New in #751. Passed over: #772.
* **Everything Converter on a phone**: the box for a file starts at about 490 px of 664, under six badges, three counters and a search field, and its button is off the first screen. Seen once, 2026-12-24. New in #751.
* **Emoji Search knows English only**: "lachen" and "corazon" find nothing. Typed, 2026-12-23; the page promises no other language, and the names would be a large file. New in #724.
* **Number to Words refuses "$5", "1/2" and Arabic digits** with "Please enter a valid number", and ".5" and "21st" as well; for 1234.50 it says "≈ 10⁵" (it is about 10³) and "6 digits". Typed, 2026-12-23 and 2026-12-28. New in #724. Passed over: #794.
* **HTML Template Generator: the button in the preview's header** is hard to read, dark on purple. Seen once,
  2026-12-23. Passed over: #689.
* **Solitaire: the hint never says that a deal is stuck.** With no useful move left it goes on suggesting a draw, then turning the stock
  over, for ever. Seen by a tester who played by keyboard, 2026-12-23; it was so before the keyboard came. New in #707.
* **HTML Entity Converter converts only on a button**, "Convert in real-time" is off, and on a phone the result lies at the lower edge of the first screen. Typed by hand, 2026-12-23. Its answers are right (`&notit;`, `&#128;`, `&copy` without a semicolon, emoji), 2026-12-25. New in #720. Passed over: #756, #782, #792.
* **Files a page asks for by a field it makes on the click** cannot be found by `drop.js`: Timberbound and Bottom of the Sea
  open a saved game (`.txt`) that way, so one dropped on them opens in a new tab. From the code, 2026-12-23. New in #704.
* **`test/epub_reader.mjs` fails now and then**, each time at another place (three runs in three, on plain main as well): it reads the book
  before the chapter's text is there. In a container with 4 cores, 2026-12-23. New in #708.
* **E-Number Converter answers `1,5e3` with dashes** and does not say why. Typed by hand, 2026-12-23. Passed over: #708.
* **"Copied" although nothing was copied, on about 20 tools.** With the clipboard refused (stubbed, `execCommand` too) 23 of 106 tools
  that reacted still say so, Hash Generator, Tip Calculator and Date Calculator among them. A browser rarely refuses after a click, so few people meet it.
  By script, 2026-12-23. Passed over: #709.
* **What's My Screen on a phone** opens with the viewport in CSS pixels; the resolution people search for is a screen further down.
  Seen twice at 390 x 664, 2026-12-23. Passed over: #709, #718.
* **Paste Table splits a Markdown cell at an escaped pipe**: `1\|2` becomes two cells. Pasted by script, 2026-12-24. New in #745.
* **What answers a mouse but not a finger: nothing left on any first screen.** `probes/dead_tap.mjs [--tools]` tapped up to seven controls on each of 358 pages; the Reaction Time Trainer was the only one dead (mended in #745),
  Solitaire's "Hint" is a false alarm (switched off while the deal runs). Not looked at: what comes after the first screen, and canvases that take the tap but draw nothing. 2026-12-24. New in #745.
* **About 24 tools and 2 games have no suite of their own.** Of the few whose code was read, the Sudoku Solver called any filled grid "Solved" (remade in
  #710), the EXIF Viewer called iPhone photos with a GPS position clean (#714), the Markdown Table Generator tore cells apart (#715), and the Subtitle Timing Shifter lost the first lines
  on -5 s, +5 s (#716), the Invisible Character Inspector broke the texts it cleaned in 26 of 58 languages (#724), the Unix Timestamp Converter read 30 February as 1 March and dropped "5:00 PM" (#719), the Family Tree Builder stopped saving after the second photo and showed birthdays a day early in America (it had a suite, but only for its layout, #721), the Reaction Time Trainer ignored every tap on a phone and timed clicks until the button was let go (#745), Sudoku lost every digit on the second reload for half of all puzzles (#748), the Regex Tester counted 3 matches where there are 2 and explained `[^a]` as the start of the text (#760), the CSS Keyframe Editor painted every element purple and turned `-100%` into `-100px` (#781), the DICOM Viewer wrote left where right was, on every scan (#804): doing a step and then its opposite, or the same thing twice, is a quick way to look. A likely place for quiet faults, by a search of `test/` for each file name, 2026-12-23. New in #710. Passed over: #712, #715. The File Type Identifier named 22 of
  24 made-up files right (the two misses were stubs), #715.
* **The Sudoku Solver cannot read a photo** of a printed puzzle; it has to be typed or pasted. The Document Scanner straightens a page already, a reader for
  printed digits is missing. Demand is a guess, 2026-12-23. New in #710.

* **Games that write their old best score when a round ends in an old tab.** `onetab.js` is on the 35 games that save by themselves or hold a long game; the others read
  their save once at the start and write it whole after a round, so a round finished in an old tab takes back a record or a streak made in another since (Wordle and Snake among them, by
  their code, not tried). Reloading on return, as `onetab.js` does, would cost them a round that is not saved: they need a merge of their own. 2026-12-23. New in #722.
* **Tools that save when they are left write over a second tab**: Flashcard Creator, Invoice Generator, Decision Wheel, Pixel Art Animator, Recipe Converter, Translator, Physics Simulator and four more:
  `probes/old_tab.mjs --tools`, 2026-12-23. `onetab.js` is wrong there, because two tabs may hold two documents. New in #722.
* **Rack opens on a wall of rules on a phone**: at 390 x 664 "How to play" fills the first screen and its button lies below. Seen twice, 2026-12-27; since #789 the card at least ends above the browser's bar. New in #722.
* **Tools that go on showing the last answer when the field is emptied or cannot be read.** `probes/stale_answer.mjs` lists the fields (its header
  says what it cannot tell apart). Most hold the last good number on purpose (colours, CSS sliders); File Size Converter, Unit Converter, Recipe Converter and Running Pace keep a whole
  result under an empty field. None was used by hand, 2026-12-23. New in #719, measured in #721. Date Calculator, CSV to JSON and Sober Time Tracker were tried in #722: they say so or grey the old answer out.
* **The Word Counter counts a sentence in Chinese, Japanese or Thai as one word**, because it splits at spaces, and says so. Read from its code and its suite (`猫!` is one
  word), 2026-12-23. `Intl.Segmenter` with `granularity: 'word'` would count them; it changes what the suite promises, and a word limit then means something else. New in #723.
* **Age Calculator: born on 29 February**, the next birthday is given as 28 February without a word on why; many keep 1 March. One tester, 2026-12-23. New in #723.
* **Paste (Files) to Text takes copied files since #785, but still no copied text**, although it is named after it; adding a file throws away what was edited in the result; a second file of the same name from another
  folder is left out with "Files already added"; the order can only be changed by a mouse drag. Tried by script, 2026-12-23. A remake; how many look for it is a guess. New in #726. Passed over: #749, #769, #799.
* **Text files `anytext.js` still reads wrong**: DOS files other than Russian (browsers have no such code page), a lone word in Chinese or on an old Mac, and a few Polish, Hungarian or Russian DOS lines in an English browser
  (39 of 40 unseen samples right there, 40 of 40 in the file's own language, 2026-12-23). A choice of alphabet on the page, as the Subtitle Timing Shifter has it, would settle those. New in #726.
* **A decimal comma is read by every calculator** that was typed into (about 50 fields on 45 tools, `2.5` against `2,5`, German browser, 2026-12-23): nothing to do, listed so that nobody measures it again. #726.
* **A family tree too large for one sheet prints small.** The Family Tree Builder fits everybody on one page; from about 40 people on the dates are
  hard to read on A4. A print over several sheets is missing. Seen in the PDF, 2026-12-23. New in #721.
* **The AI pages answer for a proxy that is busy, silent or broken.** All 26 calls to the Worker have a time limit, say what went wrong and keep the text (from their code, 2026-12-23): nothing to do,
  listed so that nobody looks again. And every page opened with the clock on New Year's Day: no new error, no "NaN". #727.
* **What the browser's translator still spoils.** The marks of #727 were set from first screens in German, with a look at four card games in Spanish, French, Russian and Japanese; text that comes up later in a game or tool was
  marked only where its container was known. Arabic and Persian, which may change digits, were not tried. `probes/translated.mjs --to=ar id ...`. New in #727.

* **Capital letters and curly quotes in code fields on an iPhone.** About 60 tools have a text area without `autocapitalize="off"`, by grep; which of them hold code (Regex Tester, Code Minifier, CSS Keyframe Editor,
  SVG Path Editor are likely) was not gone through, and whether a page can stop the curly quotes needs an iPhone. 2026-12-24. New in #728. Passed over: #748.
* **Enter while a Japanese or Chinese word is still being composed** may send it half done: 164 pages ask for Enter, 6 of them for `isComposing`. By grep, none tried, most are games. 2026-12-24. New in #728.
* **Number pads that may lack a key in smaller places**: `probes/keypad.mjs [--tools]` lists what fields take beyond their pad. Left out of #728 on purpose, because buttons beside the field do the same: units on the Image
  Compressor's size and the Date Calculator's amount, the refund box of the Expense Splitter. The App Creator tells its model to use `inputmode="decimal"` for every number, so an app it
  makes cannot take a minus on an iPhone; a changed prompt has to be measured. 2026-12-24. New in #728.

* **Games on a 120 or 144 Hz screen: nothing to do.** Every loop in `games/` was gone through for steps that count frames instead of time: the rules of all of them run by the clock or in fixed ticks; what is left are sparks and confetti that settle
  sooner. By grep and by reading each hit, 2026-12-24. New in #749.
* **Photos over 16.7 megapixels on an older iPhone.** Safari up to about iOS 17 leaves a canvas above 4096 x 4096 px blank, and newer iPhones take 24 MP photos. 23 tools name a limit in their code, about 20 other pages with a photo field do not;
  none was looked at one by one, it cannot be seen in Chromium, and by one blog's measurements iOS 18 allows 67 MP, so fewer people meet it every year. By grep and a web search, 2026-12-24. New in #748.
* **Enter and thousands separators in tools: nothing to do**, listed so that nobody measures it again. Enter starts what the button starts on every tool but the Dice Roller's modifier; `1,234` typed or pasted is taken for 1.234 only
  where no such number belongs (blur, angles, BMI, loan rate). By script on the first two or three fields of each tool, 2026-12-24. #748.
* **Sudoku Solver and Sudoku: "one of the two marked squares. They are all in column 1"** ought to say "both". One tester, 2026-12-24. The sentence is in `locked()` of both pages, which `test/sudoku.mjs` holds to the same words. New in #748.
* **The homepage search knows no other language**: "pdf komprimieren" finds nothing, though many visitors read the site through a translator. Typed, 2026-12-24; nor does "kreuzworträtsel", 2026-12-25; how often it happens is unknown. New in #750. Passed over: #756.
* **What the PDF Compressor still leaves alone**: fonts that carry letters nobody uses (they are what is left of many small files), black and white scans in the old fax formats, and pictures with one see-through colour. A subset of a font
  would need a font library. Seen with 30 files from PDF.js's own tests, 2026-12-24. New in #750.
* **The Calculator reads awkward input right** (`200+10%`, `2^3^2`, `-2^2`, `5!/0`, `sin(180)`): nothing to do, listed so that nobody types it again. 2026-12-24. #750.
* **Beware on the homepage**: the first visible search field by script is `#srchMobile`, which stands off screen; the one people use is `#srch`. Typed into the wrong one, the list under the field looks broken. 2026-12-24. #750.

* **Sensitive Data Redactor on a phone**: at 390 px its name runs under the button "Image / PDF", and the text field starts at about 500 px of 664, under a headline and a paragraph. One look, 2026-12-24. New in #752.
* **The Webcam & Mic Test was never tried with a real device**: its limits for "quiet", "noisy" and "light behind you" come from made-up signals and Chromium's pretend devices, and the menu paths it prints from the vendors' help pages (December 2026), which change. New in #752.

* **The CSS Flexbox Generator on a phone** shows its preview first; the controls start at about 900 px of 3,886. One screenshot, 2026-12-24. New in #754.
* **What `sw.js` and `offline/` were not tried on**: a real iPhone or Android phone, Firefox and Safari. A round played to its end offline was not either; no game's source asks for a file late, by a search for such calls, 2026-12-24. Video of the homepage's showcase is not kept,
  so offline it shows stills. New in #754.
* **"calendar" on the homepage finds the Plant Care Planner first.** Typed once, 2026-12-25. New in #756. "voice to text" finds Text to Speech and the Invoice Generator; the site has no page that writes down speech. Typed, 2026-12-25. New in #758.
* **The WCAG Contrast Checker reads what it is given** (`rgba(0,0,0,.5)`, `oklch(60% .15 250)`, `hsl(200deg 50% 50%)`, `2f5bd3`, `#fff8`): nothing to do, listed so that nobody types it again. 2026-12-25. #756.
* **What Text to Handwriting was not tried on**: a real phone, Firefox and Safari. Its hands come from Google Fonts; its Hebrew and Cyrillic look bolder than the rest of a page, and a paragraph may leave one line alone on the next. 2026-12-25. New in #756.
* **The Recipe Converter scales only the first of two amounts**: "200ml/7fl oz double cream" doubled reads "400 ml /7fl oz double cream", "250g/9oz plain flour" the same. British recipes often give both. "100 g (3½ oz) butter"
  comes out right. "Für 4 Personen" is not read as a servings line, though EL and Prise are. Typed twice, 2026-12-25. One parser, with a suite. New in #758. Passed over: #762, #767.
* **What the Music Player was not tried on**: a real phone, Firefox and Safari. Whether an iPhone plays on when locked (it should: a plain `<audio>` element unless the equalizer is on, and one element for all songs there), whether the next song
  starts then, and how a folder of FLAC files does. It cannot open ALAC in Chrome, WMA or AIFF, and says so for the last two. Lyrics, loudness matching and export of playlists (.m3u) are missing.
  Three critics missed a way to mark a part to repeat on the waveform itself, with two edges to drag: on a phone it takes the Sound sheet, which covers the waveform. 2026-12-25. New in #758.
* **What `awake.js` was not tried on**: a real phone. The lock is a stand-in in `npm run test:awake`; Safari's rule (one touch first, then remembered) was read in WebKit's own source, not seen. Where the
  screen may still go dark: games played with a gamepad or a real keyboard on a tablet (Blind Crest, Asteroids), a MIDI piano after ten minutes without a touch, and the Clock's alarms, which ask for "your device awake" and do not see to
  it (a lit screen for a whole night did not seem right). In Sudoku, Chess and the like it goes dark while somebody thinks; nothing is lost there. From the code, 2026-12-25. New in #762.
* **Microphones that stay open**: Pocket keeps its microphone after a take, Hummingbird on its pause and end cards, and the "mic live" of the Webcam Filters until the page is left. The phone's orange dot stays on. From the code, 2026-12-25. New in #762.
* **Letter keys that listen for one letter only**: Duck Hunt, Curling, Snake, Suika, Bubble Shooter and about 20 more games compare `e.key` with a Latin letter, some in one case only, so Caps Lock or a Russian keyboard makes them deaf to it. By grep,
  none tried; most have the arrows or a button beside it. 2026-12-25. New in #762. Passed over: #786.

## For Tobias

* **Two minutes with a CD from a hospital, if you have one, for the DICOM Viewer**: the whole folder on a computer, and as a ZIP on a phone. Do all pictures open, in the right order, and do R and L stand where the CD's own viewer puts them? #804.
* **One minute with your ears for the Sound Effect Generator**: tap all 16 pads on a phone, each twice. Does every one sound like its name, and is any unpleasant? The families are lines of numbers in `FAMILY` (`tools/sound_effect_generator.html`) and quickly changed. #801.
* **Two minutes with an iPhone for the saves**: play 2048 in Safari, come back the next day (or open the ToDo List, where the offer stands under the tool), tap "Add to your home screen", "Copy my save", add it, open the icon and paste. Is the save there, and does iOS ask before it lets the page paste? Then gptgames.dev/saves on a computer, "Show QR code", and the phone's camera at it. #796.
* **One minute with an iPhone for the sound that comes back**: open Snake and Breakout, play until you hear something, lock the phone or go to another app, wait ten seconds, return and tap. Sound again, in both? Then let somebody call you in the middle of a game. #795.
* **One minute with a real phone for the HTML Table Generator**: tap a cell and type; does it stay in sight above the keyboard? Then "Copy for Word or Gmail" and paste into a mail to yourself. #792.
* **Two minutes with a real phone for Blobby Volley**: play Custard upright to 7, then turn the phone. Do thumbs find the arrows without looking, and is the first opponent beatable but not a gift? #791.
* **One minute with a real phone for the PDF Editor and the Photo Editor**: open a PDF while the browser's bars show; the two rows of tools should stand above them. Then a photo, the T tool, type a word below the picture, tap the picture. #789.
* **Two minutes with a printer and a barcode scanner (a phone's camera will do) for the Barcode Generator**: print a sheet on plain paper at 100 %, hold it behind your labels against the light, and scan one. Do the labels lie where they should, and is the number right? #790.
* **Two minutes with an iPhone and a printer for Sudoku**: tap Print under the board, four easy ones with answers, print (or look at the preview). Two pages, nothing cut off, all digits there? #787.
* **Two minutes with a real phone for the Video Compressor**: film a minute, choose "Under 18 MB", see how long it takes, whether it needs a second try ("Once more at 720p"), and whether "Share or save to Photos" puts it there. #772.
* **Should the site serve its fonts itself?** The README says that nothing tracks a visitor, but about 150 pages still fetch their font files from Google, which sees the visitor's IP address (a German court found that unlawful without consent in 2022, LG München I, 3 O 17493/20). `util/fonts.py` could store the files as well:
  about 11 MB for Latin letters, 209 + 187 files measured on 2026-12-26, more for other alphabets, all under free licences. It would also save the wait for a second host. What stands against it is the size of the repository. #769.
* **One minute with a real iPhone for the Photo Editor**: open a photo, tap the sliders at the top, move Exposure and Blur. The picture should follow, and the exported one look the same. Before #768 nothing moved. #768.
* **Two minutes with a real phone for the Passport Photo Maker**: open a portrait from the camera, see whether the two lines land on skull and chin, save it, and find it again (on an iPhone "Share or save to Photos" should put it into Photos). If you have a printer: the 4×6 sheet at 100%, and a ruler on its 50 mm line. #766.
* **Two minutes with a real phone for the screen that stays on**: set the phone to lock after 30 seconds, compress a video of a minute with the Video Compressor and put the phone down; then open Overtone, start the microphone and wait
  a minute. The screen should stay on both times, and go dark by itself once the work is done or the microphone off. #762.

* **Two minutes with a real iPhone for the Music Player**: add three songs, lock the phone, wait for the second to begin; then the same with the equalizer on "Bass". #758.
* **Two minutes with a real phone for `offline/`**: save all games, switch to flight mode, close the browser, open it again, go to gptgames.dev and play one; then the same from the Home Screen icon on an iPhone. #754.
* **Should tools that only convert keep pasted text?** 20 tools came up as losing it, a few of them wrongly (the probe's
  header says why): `node .claude/skills/free-choice/probes/typed_text.mjs`, 2026-12-23. It would help on a reload and
  would show the text to the next person on a shared computer. The Signature Maker raises the same question. #695.
* **Larger pictures for link previews.** Nearly all pages share a 260x260 picture and 103 ask for the large card, which
  needs at least 300x157. About 350 new pictures would make the repository bigger. Measured in #696.

* **Beeps and chimes on an iPhone in silent mode.** Pomodoro, To-Do List and Workout Rep Counter stay mute there on purpose (`QUIET` in
  `test/loud.mjs`): to be heard they would have to end the music people work or train to, and it does not come back by itself.
  Somebody with an iPhone could also confirm that the tools with `loud.js` are now heard. #708.
* **The homepage's pictures are lossless WebP**: 907 KB of them for a phone's first screen, 28 KB each on average; at quality 90 a sample of 40 took a third. Measured, 2026-12-24. CLAUDE.md asks for
  lossless, and 355 changed pictures would add some 3.5 MB to the repository. #728.
* **One thing only a real iPhone can show**: that its number pad stays up while the added keys of `keys.js` are tapped (BMI Calculator, "ft · lb", tap Height, type 5, tap `ft`, type 11). If it closes, the key still
  types, and the field has to be tapped again. #728.

* **Two minutes with a real phone for the Webcam & Mic Test**: is "Hear yourself" loud enough on an iPhone while its microphone is open (iOS may turn sound down then), and does "Try again" work after a refusal without a reload in Safari? #752.

## Dropped

* **PHP Minifier breaks code where a number stands beside a dot**: `$n + 1 . " left"` becomes `$n+1." left"`, a syntax error; `1 . 2` becomes `1.2`, and `5 . "x"` and `7 . PHP_EOL` no longer parse (`collapseCode` in `tools/php_code_minifier.html`, 2026-12-27). Hardly anybody would notice: PHP runs from a compiled cache on the server,
  so few minify it at all, and who does gets a syntax error at once and not a quiet fault. The digit's space belongs into the page's next remake, together with its Tailwind from another host (below). New in #793. #794, #796, #799, #801, dropped in #804.
* **Word Search lays other puzzles in Firefox than in Chrome and Safari**, the daily one too: `order.sort` in `generate()` draws a random number inside the comparison, and engines compare in their own order. Nobody would notice: it shows only when two people lay the same day side by side, one of them in Firefox, and mending it means writing out V8's sort in the page
  or changing every puzzle for everybody else. Belongs into the next change of its generator. Mini Tower Defense, Lanternwind and Bottom of the Sea sort with a seeded `r()` as well (grep). New in #787. #793, #794, #796, dropped in #799.
* **No countdown to a date.** The homepage search finds nothing for "new year countdown" or "christmas"; Online Timer counts minutes, Date Calculator days. It is a page the site lacks and not a fault of one it has, that anybody looks for it here is a guess, and New Year and Christmas
  are over before a search engine knows a new page: too much work for what it is known to bring. Comes back with search data, or as somebody's choice of a new tool in autumn. New in #754. #756, #762, #785, #792, #793, dropped in #794 and, unaware of it, in #795.
* **Argumentator and PHP Minifier wait for another host before they show anything** (Vue writes the one, Tailwind from a CDN dresses the other; `LATER` in `test/first_paint.mjs`). Their whole look hangs on the library, so shown earlier they would be bare text, and the cure is a remake of each: too much work for the
  half second it brings. It belongs into the next remake, as with the HTML Table Generator, the third of them, in #792. #769, #779, #782, #785, #789, #793, dropped in #792.
* **13 pages wider than a phone of 360 px** (from #769). All 13 looked at by eye, 2026-12-27: nothing is out of reach, the page slides sideways by 5 to 27 px. Three have a button cut at the edge that a swipe brings in (Export in the Video Editor, "Print & save" in the Family Tree Builder,
  the menu of the Physics Simulator). Few phones are that narrow, and hardly anybody would notice.
* **No tool for lists** (sort lines, take out duplicates, shuffle, number, compare two lists, change the separator). The homepage finds nothing for "alphabetize list", "remove duplicate lines" or "shuffle names", and the Font Inspector for "sort lines"; no
  page does it (searched in all of `tools/`, 2026-12-26; the Decision Wheel shuffles and sorts its own entries). Too much work for what it is known to bring: it is a page the site does not have and not a fault of one it has, a good one is six tools in one,
  and that anybody looks for it here is a guess, as with the other missing pages below. It is still the first of them to pick for whoever wants to make a new tool. New in #760. #762, #766, #767, dropped in #768.
* **The homepage finds nothing for "whiteboard", "secret santa" or "darts"**, which the site lacks (40 everyday queries, 2026-12-23; the others led somewhere sensible). Forty more on 2026-12-24: nor for "currency converter", "meme", "screen recorder", "flip a coin", "sticky notes", "teleprompter", "collage" or "calorie calculator" ("webcam test" and "speaker test" have a page since #752). Thirty-five more on the same day: nor for "gamepad tester", "hearing test", "crossword maker", "team generator", "coin flip" or "resume builder"; "bingo card generator" and "word search maker" lead to the games.
  That people look for them here is a guess. Thirty-four more on 2026-12-25: nor for "remove duplicates", "alphabetical order", "sort lines", "compare lists", "average calculator", "grade calculator" or "gpa calculator". Again on 2026-12-25: nor for "multiplication table", "christmas", "blank page", "battleship", "roulette", "gin rummy" or
  "screen ruler"; "random team picker" finds the Decision Wheel, "mp3 to text" the Webcam & Mic Test. And on that day again: nor for "photo collage", "meme generator" or "slow motion".
  Nothing here is broken: it is a list of pages the site does not have, each one a tool or game of its own, and none is asked for more than another, so as one finding it can never be done. The words stay here to pick from: the Passport Photo Maker (#766) came from typing such words.
  Whoever proposes one of them puts it on the shortlist as a new page. Comes back with search data. #723, #726, #749, #758 (whiteboard), #760, #762, dropped in #766.

* **14 pages stand in `games/` and `tools/` and in no list** (`util/check_site.py` names them). All were opened once on a desktop and a phone, none was used, 2026-12-24. `spotify_music_quiz_cards` and `spotify_test` show nothing but Spotify's login; `spotify_qr_scanner`
  and `spotify_qr` belong to them, the scanner is blank and throws without a camera; `prompt_generator` offers "Jailbreaks" and ChatGPT prompts of 2023; `code_editor`, `label_editor` (9 mm labels), `random_word_generator`, `prompt_token_optimizer` and `twitch_multiwatch` are bare forms of 2023 to 2025; `agario` is a circle
  that eats dots. Finished work in the site's own style: `minecraft_skin_editor`, `punbot` ("The Groan Machine", an AI page) and `idle_factory`. A likely cut: look at those three as new entries, redirect the rest to the nearest page. The fifteenth, `webcam_test`, became the Webcam & Mic Test in #752.
  Nobody meets them: no list, no sitemap and no page leads there, their old addresses work, and they are 14 decisions of their own, too much work for what that brings. The three finished ones come back as an entry each when
  somebody wants them in the catalogue. #749 to #760, dropped in #762.

* **Five pages do not work without a script from another host**: Argumentator, Code Minifier, PDF Editor, PHP Minifier and Timberbound (`probes/no_cdn.mjs [--tools]`). Since #754 `sw.js` keeps such a script
  after the first visit, so a host that is down for a day no longer matters to somebody who comes back; what is left is a firewall that blocks it always, and nobody knows of one. A copy of each library in the repository, hundreds of KB for some, is too much
  for that. It belongs into the next remake of each page. #712, #716, #721, #727, #754, #756, #758, dropped in #760.

* **18 pages throw while they open when the browser refuses localStorage** (all cookies blocked): Regex Tester, Tip Calculator, Graphing Calculator, Code Case Converter, Icy Tower, Moorhuhn and Living RPS among them. Hardly anybody would notice: who blocks all of it
  finds half the web broken and knows why. The cure, a `try` around each access, belongs into the next work on each page; `probes/no_storage.mjs [--tools]` lists them. #715, #718, #719, #727, #745, #754, dropped in #756.
* **A CV or resume builder**, which the catalogue lacks. A good one is a layout engine with a PDF writer and several designs, against strong free ones, and nothing but a guess says that people look for it here: too much work for what it
  is known to bring. Comes back with search data. #724, #727, #728, #745, #748, dropped in #752.
* **Emoji Finder finds nothing for "usa", "uae", "holland", "britain", ":joy:" or "1f600"**, nor for "chrismas". Typed again, 2026-12-24: "united states", "america", "england", "netherlands", "joy", "lol" and "tears of joy" all find
  the right emoji first or among the first few, so what misses is a nickname or a code, and the next word a visitor tries works: hardly anybody would notice. The cure stays cheap (a few words more in its occasions list) for whoever works on the page next. #723, #726, #727, #748, #749, dropped in #750.
* **A double tap may zoom the page on an iPhone in 35 games** without `touch-action`. WebKit's own post on it (webkit.org/blog/5610, "More Responsive Tapping on iOS") says that a page with
  `width=device-width`, as all of them are, has double-tap zoom switched off while it stands at its initial scale; what is left is a page somebody has already zoomed by hand. The post is from 2015 and no
  iPhone was at hand, so a report from a real phone brings it back: `probes/double_tap.mjs` lists the pages. #708, #714, #726, dropped in #727. The cheap way,
  should it come back: a first `<style>` in `related.js` with `:where(button,[role=button]){touch-action:manipulation}` settles 26 of the 35 (tried in #728 and taken out again).
* **The Voice Recorder saves no MP3.** It saves WAV, which every device plays, and the Audio Cutter, the first page suggested under it, makes an MP3 of a take: an encoder from another host in a second page brings too little.
  Its export buttons lie low on a phone's first screen, but there is nothing to export before a recording. #705, #719, #720, dropped in #726.
* **Bubble Shooter tells a phone "Aim with the mouse".** It does not: the page asks `(pointer: coarse)` and says "Drag to aim · let go to shoot". Headless Chromium sends
  a mouse move at (0, 0) of its own when a page opens, which flips it back; a real phone has no mouse to do so. Beware of that with every page that listens to `pointermove`. #706, #712, #716, dropped in #720.
* **Dice Roller on a phone: "Roll Dice" shows its result off screen**, above the button. The chips above (d6, d20) roll in sight,
  and no other of 136 tools had the fault: nobody would notice much. #707, #709, #712, dropped in #719.
* **End cards without a way on: none left.** The owner asked for all of them; the last 35 games got theirs together with the homepage's showcase. Where a round has an end the links
  are on its card or beside the board (Simon Says, Scatter, Hangman, Rubik's Cube, where the cube keeps its size in play). Games without an end have them in the pause menu, the
  settings, the notebook or the sketchbook (Timberbound, Lanternwind, Bubble Break, Emoji Horde, Strata, Doodling), Dusk on its start screen after a hunt, out of reach of paws.
  `npm run test:related` opens every one of them. 2026-12-23.
* **Text too faint to read (under 3:1).** The probe's list, gone through entry by entry on 2026-12-23: what is left are small hints and footers, buttons that are switched off, colour samples, and a few
  labels beside a number that is itself easy to read (2048's "Score", the Keyboard Tester's field names). Next to nobody would notice, and it is dozens of small edits in as many designs: it belongs
  into the next work on each page. `probes/names.mjs` finds them. #703, #710, #714, dropped in #715.
* **The homepage forgets the place in a filtered list on a reload** and goes to the top of the results. Cards open in a new tab, so nobody has to
  come back to the list by a reload, and the top of the results is where a shared link has to land: nobody would notice. Seen in #698, passed
  over by five, dropped in #712.
* **A catalogue search without a hit ends in "GAME OVER".** The list under the field already says that nothing matches and links to all games
  and all tools, and all 18 of 71 everyday queries that ended there ask for things the site lacks: nobody would notice a kinder card further
  down. Comes back with search data that shows a query for something the site has. #702 and seven more, dropped in #710.
* **Board games without a keyboard: Backgammon, Chess and Nonogram are left.** Tab reaches only their buttons and no key makes a move
  (`probes/keyboard.mjs` and the code, 2026-12-23). Too much work, page by page, for the few who play them that way: it belongs into the
  next remake of each. Copy the cursor and live region of Solitaire, FreeCell and Checkers (`npm run test:keysonly` plays them) or
  the roving `tabIndex` of Minesweeper (#703). #705, after eight passes.
* **Pull-to-refresh on games.** About 50 games leave a downward swipe to the browser (a script that watched for `pointercancel`,
  2026-12-23), but most are played by taps, long rounds are saved, and whether the page really reloads cannot be seen in
  headless Chromium. Comes back with a report from a real phone. #702.
* **Buttons and fields without a name for screen readers, site-wide.** Passed over eight times (#660 to #703) while the count fell
  from 53 pages to 20 controls on 10 pages. Seven were the HTML Table Generator's (named since its remake in #792), about six
  are buttons nobody meets before they have a text; the seven or so left are one here and one there, to be named when their page
  is next worked on. `probes/names.mjs` finds them. Comes back if it grows again. #704.
