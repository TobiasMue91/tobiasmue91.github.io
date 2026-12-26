# GPTGames

Some 130 browser games and over 220 browser tools, almost all of them written by language models.
Plain HTML, CSS and JS — every page is a single self-contained file, no framework, no build step.

**Play it here:** https://www.gptgames.dev/

[![Lanternwind](screenshots/screenshot_354.webp)](https://www.gptgames.dev/games/lanternwind.html)
[![Watershed](screenshots/screenshot_374.webp)](https://www.gptgames.dev/games/watershed.html)
[![Boogie Woogie](screenshots/screenshot_44.webp)](https://www.gptgames.dev/games/blockdrop.html)

## Where to start

- [Lanternwind](https://www.gptgames.dev/games/lanternwind.html) - glide across an archipelago at sunset and light eight beacons.
- [Timberbound](https://www.gptgames.dev/games/timberbound.html) - a first-person voxel incremental about impossible trees.
- [Watershed](https://www.gptgames.dev/games/watershed.html) - pour water over a 3D landscape and watch rivers cut valleys.
- [Push Mine](https://www.gptgames.dev/games/push_mine.html) - a mining game played with real push-ups, counted by your camera.
- [Under the Lamp](https://www.gptgames.dev/games/mystery_ai.html) - question four suspects, each voiced by an AI.
- [Afterglow](https://www.gptgames.dev/tools/music_video_maker.html) - turns a song into a music video that hits on the beat.
- [Everything Converter](https://www.gptgames.dev/tools/everything_converter.html) - converts 85+ file formats without uploading them.

There are also [daily games](https://www.gptgames.dev/daily/) and a list of [games you play with an AI](https://www.gptgames.dev/ai-games/).

---

**Disclaimer:**

~99.3% of the code has been written and improved by AI — first [ChatGPT](https://chatgpt.com/),
today mostly [Claude](https://claude.ai/). Other models are tested as they appear.
(0.7% were debugging and minor styling tweaks done by me)

Some games contain assets (mainly background images). The images have been generated with the help of MidJourney and some sounds have been taken from pixabay.

## Data

There is no analytics and no tracking, and the site sets no cookies of its own. Almost everything runs in the
browser, and settings, scores and saved games stay there. The exceptions:

- **Firebase:** online Tic-Tac-Toe and Rock-Paper-Scissors keep their matches there, and the Household Planner
  its plans. Family Feud only reads boards that were shared by link from its older version.
- **AI pages:** about two dozen games and tools send what you type to a language model, through a Cloudflare
  Worker proxy, so no API key ever sits in a page.
- **Fonts and libraries:** many pages fetch their fonts from Google and some a library from a public CDN (jsDelivr, cdnjs, unpkg).
  Those hosts see the request, as any web server does, but not what you do on the page.
- **Feedback:** a note sent from `feedback/` goes through a Cloudflare Worker (`util/feedback/`) into a private
  GitHub repository. Nothing is sent before Send is pressed, and the Worker keeps no log and no IP address.

## Workflow

The early entries were copy-pasted out of a chat window. These days most work runs through
[Claude Code](https://claude.com/claude-code), usually from the web app against this repository:

- `CLAUDE.md` tells the agent how a page is built and what has to be touched when one is added.
- `IDEAS.md` is the backlog; new entries are pitched from there.
- A session develops on its own branch and opens a pull request; merging to `main` publishes,
  since GitHub Pages serves the repository as-is.

Registering a finished page takes seven edits (`games/` or `tools/`, the JSON catalogue,
`sidebar.html`, `sitemap.xml`, a screenshot, the generated lists, the suggested pages) — `util/new_entry.py` does most of
them interactively, `util/hub_pages.py` rewrites the lists, `util/related.mjs` the suggestions, `util/update.py` refreshes dates and stale
screenshots, and `util/check_site.py` says whether everything still fits together.

## Running it locally

```sh
npx http-server -p 8099
```

Then open http://localhost:8099. Pages need http, not `file://`. Some pages have their own tests;
[`test/README.md`](test/README.md) says what they check and how to run them.

## Documentation

- [Ideas for Future Projects](https://www.gptgames.dev/IDEAS) - Explore potential future additions to the collection.

From the early ChatGPT days, kept as an archive:

- [Prompt Examples](https://www.gptgames.dev/PROMPTS) - See examples of prompts used to create the games and tools.
- [Prompt Engineering Tips](https://www.gptgames.dev/TIPS) - Discover tips and tricks for effective prompt engineering.
- [Instructions for Custom GPTs](https://www.gptgames.dev/GPTS) - Instructions for GPTs that have been created by me.

## Attribution

GPTGames is released under the MIT License, meaning you're free to use, modify, and distribute this project however you like. If you found this project helpful or are using it as the foundation for your own work, I'd appreciate (though don't require) the following:

- A simple mention that your project is based on GPTGames.dev
- A link back to the original repository
