# One quick thing

A 74-second trailer about gptgames.dev, 1920×1080 at 60 fps. Somebody comes at 21:04 to convert one file, which takes a
minute. Then there is a tab about when the sun reaches their window, and one that argues for another game before bed, and
at three in the morning they are popping the bubble wrap off the Earth. The strip behind the tabs is the sky outside.
(The trailers about the site's history and about one dot are in `util/trailer/` and `util/dot/`.)

Nothing in it is mocked up. Every picture is a page of the repo being used by a small hand while its clock is held still
and moved on 1/60 s at a time; every sound is what the page's own Web Audio made in that same 1/60 s; the music is Bubble
Break's, which makes it up bar by bar; the two AI pages got their answers from the real service (`replies.json` keeps
them). Only the browser window, the clock and the subtitles are drawn.

```sh
npm i --no-save playwright          # and ffmpeg, python with numpy and scipy, the Inter font
node util/quick/film.mjs            # 1. use and photograph the pages  -> build/shots         (about ten minutes)
node util/quick/music.mjs           # 2. let Bubble Break play         -> build/night.wav, build/morning.wav
python util/quick/mix.py            # 3. music, pages and clicks       -> build/soundtrack.wav
node util/quick/render.mjs          # 4. draw and join                 -> build/one_quick_thing.mp4
```

| File | What it is |
|---|---|
| `plan.json` | The cut: which page when and for how long, the clock, the subtitles, the bars of music. All steps read it |
| `shots.mjs` | Per picture: the page, what the hand does in it. `film.mjs --check cat` makes a contact sheet and a sound file |
| `hand.js` | The hand that pops the planet, so that the last bubble goes with the last bar |
| `audio.js` | Makes a page's Web Audio run on the held clock; the clock itself is `util/dot/clock.js` |
| `trailer.html` | Draws any moment: serve the repo and open it with `?t=60.6` |
| `holiday.png` | The one file |

The cuts lie on the bars of the music (`build/night.json` has the times): 72 beats a minute in the evening, 78 before
midnight, 96 in the fast part, 60 for the planet. The names and pictures on the tabs come from `data/*.json`.
A changed page may need its shot looked at again; a question to an AI page that is not in `replies.json` is asked for real.

## The cut for Reddit

`reddit.json` is a second film from the same parts: 45 seconds, told by the one who made the site. Breakout as ChatGPT
first wrote it in February 2023, as Claude 3.7 left it in 2025 ("I got lost in playing it myself", says that day's commit message) and as it is
now; then what else came of it, with six of the games inside Contents May Vary, and the Earth again. The corner shows the
month and not the time, and the subtitles are large enough for a phone and carry the story without sound.

```sh
git fetch --depth=1 origin 9902f2ca4d44a23ca1e0cdb3cdc92409ecd999eb f89c14eb1e3f3ad05007bf4143dddd742f7918ba   # in a shallow clone only
node util/quick/film.mjs            # 1. as above; it films what both cuts need
node util/quick/music.mjs --plan reddit
python util/quick/mix.py reddit
node util/quick/render.mjs --plan reddit    # -> build/reddit.mp4
```

In `shots.mjs`, `rev` films a page as it was at a commit, and `box` a game inside Contents May Vary. In a plan, `date` puts a
month in the corner, `host` another address in the bar, `{games}` and `{tools}` at the end are rounded down to tens, `from` starts a shot later than its first frame.
