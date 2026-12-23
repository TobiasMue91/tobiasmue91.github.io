# AI made this

A 32-second trailer about gptgames.dev for a feed, 1920×1080 at 60 fps: what the pages look like, that they are all one
website, how it began, what else it does, and how much of it there is. It is cut to 150 beats a minute (a beat is 24
frames) and can be followed without sound. (The calmer ones are in `util/trailer/`, `util/dot/` and `util/quick/`.)

Every picture is a page of the repo, played by a small bot while its clock is held still and moved on 1/60 s at a time;
the old Breakouts are the page as it was at two earlier commits. Only the captions, the wall and the last card are drawn.
The music is made by `music.py`; the pops of the planet are the page's own.

    node util/quick/film.mjs dig cat file timber planet   # five shots it borrows from util/quick (planet brings sound)
    node util/reddit/film.mjs                             # step 1: its own shots, about ten minutes
    python util/reddit/music.py                           # step 2: build/soundtrack.wav (numpy, scipy)
    node util/reddit/render.mjs                           # step 3: build/ai_made_this.mp4

`plan.json` is the film: the cuts and captions, counted in beats, with the first frame of the shot to use, a crop
(`zoom`, `x`, `y`) and `hit` for a cut that flashes and shakes (below 1 it only shakes). `film.mjs --check <shot>` photographs eight moments of a
shot, `render.mjs --stills 0.5,4.2` a few moments of the film.

- The first frame carries its caption already: it is the picture a feed shows.
- The numbers on screen are rounded down on purpose. `render.mjs` stops if the catalogue has fallen below them or left
  them behind by ten.
- No game twice; `render.mjs` refuses. (Breakout is the exception that makes the point: three versions of one page.)
- Cuts and captions sit on whole beats, the big ones on the first or third of a bar, and where the picture cuts faster
  (`fill`) `music.py` strikes every cut. On an even count from the wrong beat it feels late although it is not.
- Never put more than three bright flashes into a second; the half-beat cuts are ordered dark to dark for that reason.
- The boxes of Contents May Vary run on in real time while they open (`settle`), so a new take of `moon` or `cata` differs
  a little from the last: look at it with `--check` before keeping it.
- `build/` is ignored by git.
