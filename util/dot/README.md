# One dot

A 28-second trailer about gptgames.dev, 1920×1080 at 60 fps. A single dot is served, putted, sunk, shot, merged, raced
and popped through thirteen real pages. At every cut it stays where it is and as big as it is; only the world around it
changes. At the end it is the dot in gptgames.dev. (The longer trailer about the site's history is in `util/trailer/`.)

Nothing in it is staged footage: small bots play the pages as they are in the repo, with the page's clock held still and
moved on 1/60 s at a time, so the pictures are smooth however slow the machine is, and the ball's exact place is known
in every one of them.

```sh
npm i --no-save playwright        # and ffmpeg, python with numpy and scipy
node util/dot/film.mjs            # 1. play and photograph the games  -> build/shots, build/stills
python util/dot/music.py          # 2. synthesise the soundtrack      -> build/soundtrack.wav
node util/dot/render.mjs          # 3. draw and join                  -> build/trailer.mp4
```

| File | What it is |
|---|---|
| `plan.json` | The cut: order, lengths in seconds (120 beats a minute, so 0.5 is a beat), words. Film and music both read it |
| `shots.mjs` | Per game: how to start it, the bot, where its ball is. `film.mjs --check pong` draws the found circle into a contact sheet |
| `clock.js` | The clock that can be held, loaded into every page before its own scripts |
| `trailer.html` | Draws any moment: serve the repo and open it with `?t=6.5`, or `?play` |

The numbers of games and tools and their pictures come from `data/*.json`, so a new render is up to date by itself.
The tune follows the cut: every time the dot is hit it plays the next note.
