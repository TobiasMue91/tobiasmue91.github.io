---
name: free-choice
description: Decide freely what gptgames.dev needs most right now and ship it - a new or remade page, UX, the homepage, search, speed, accessibility, maintenance, tests, a new skill, anything - survey, shortlist, claim, build, check, PR.
argument-hint: "[optional: a hint or limit, e.g. 'something small' or 'not a game']"
disable-model-invocation: true
---
Decide what would do gptgames.dev the most good right now, and do it. The choice is yours, and so is
every decision after it: do not stop to ask me. Explain the important ones in the PR.

Hint or limit (may be empty): $ARGUMENTS

WHAT YOU MAY DO
Anything in this repository. For example:

* a new game or tool, a remake, or one well-aimed improvement to a page that is already good
* the homepage, the catalogue's search and filters, the daily page, the 404 page, the way from one
  page to the next
* something that runs across many pages: phone layout, accessibility, speed, dark mode, sharing,
  offline use, search titles and descriptions
* repairs: broken pages, console errors, dead links or APIs, stale data, failing tests
* the workshop itself: scripts, tests, CLAUDE.md, IDEAS.md, a new skill or a better old one, this
  one included
* taking something away that makes the site worse

The list is there to widen your view, not to choose from. Something that is not on it is welcome.

1. SEE WHAT IS ALREADY MOVING. Many sessions work here at once.
   * `git fetch origin main`, start from it, and read the last 40 or so commits.
   * Open and recent PRs, with what earlier free choices picked and left for later:
     `gh api 'repos/TobiasMue91/tobiasmue91.github.io/pulls?state=all&per_page=50' --jq '.[] | "#\(.number) \(.state) \(.title)", ((.body // "") | split("\n")[] | select(startswith("Free choice:") or startswith("Left for later:")))'`
   * The files each open PR changes: `gh api 'repos/TobiasMue91/tobiasmue91.github.io/pulls/<n>/files?per_page=100' --jq '.[].filename'`.
   * `python util/claim.py --topic --list`, and for pages `python util/claim.py --list | grep 'claimed '`,
     then the same with `--tools`.
   * `FINDINGS.md` beside this file: what earlier free choices saw, how they know it, and what is *Due*.
     Its scripts are in `probes/`.
   Whatever an open PR or a live claim covers is not available.
2. LOOK AT THE SITE, NOT ONLY AT THE REPO. Serve it and use it in headless Chromium as a stranger, at
   phone and desktop size: arrive on the homepage and look for something; land straight on two or
   three pages picked at random (by a script, not by you), as a search visitor does; finish something
   and see where it leads. Note every moment you hesitate, wait, or would leave. First screens
   here mostly look good, so a round of screenshots finds little: play a round to its end, bring
   your own awkward input, come back a second time.
   Half the visitors are not in Chromium: `probes/engines.mjs` opens pages in Safari's engine and in
   Firefox and presses buttons there. A feature Safari lacks is mostly missing without an error.
   Then the state of things: `python util/check_site.py`, `python util/hub_pages.py --check`, a few
   test suites, the last deploys (`gh api 'repos/TobiasMue91/tobiasmue91.github.io/actions/runs?per_page=5'`),
   `python util/seo_report.py exports/` if exports are at hand, and IDEAS.md from **Read this first**
   to the gap lists, plus **Tried and rejected**. Consider the date too: a season or an event is
   a reason only if the work is still worth having afterwards.
   A fault counts once you have seen it twice and know it is the site's. A suite that fails while
   others run beside it, or is cut off by a time limit, proves nothing: run it again alone. A font or
   an API that does not load may only be this container's network. And look in the open PRs
   whether it is mended already.
   What FINDINGS.md holds is already known: do not search for it or measure it again now, spend the
   time on what nobody has looked at. This is a look around, not an audit. Stop once you have enough
   to choose from.
3. MAKE A SHORTLIST of five to eight candidates from at least four different kinds of work, at least
   one of which you did not have in mind before step 2. For each, one line on who is better off and
   how they would notice, what you saw that says so, and what could go wrong. Without exports nobody
   knows how many visitors a page has: call a guess a guess. Everything *Due* in FINDINGS.md that is
   available is on the list too, on top of the five to eight. Write the list down now, before you
   choose; the PR shows it as it was.
4. CHOOSE ONE. Settle at least one *Due* finding: it is your choice, or it goes to *Dropped* with the
   reason in one line. "Something else was better today" is not a reason; "nobody would notice" or
   "too much work for what it brings" is. If your choice comes from FINDINGS.md, check that it is
   still so.
   Take the one whose benefit is largest for the people it reaches and best supported by
   what you saw, at a size you can finish properly in this session. Before you settle, check
   yourself:
   * A new page and a big remake are what comes to mind first, and they have skills of their own.
     Choose one because it won, not because it is the familiar shape of work here.
   * If recent work all went the same way, that is a reason to look harder at the rest, not a
     rule against it.
   * Small is fine. One repaired thing that most visitors touch beats a large thing nobody
     asked for. Several small repairs count as one choice if one sentence covers them all.
   * Maintenance has to change something for a visitor or for the next session. Tidying that
     nobody would notice is not a choice.
   * A new skill, script or rule has to answer a need that has come up more than once; name the
     times it did.
5. CLAIM IT before you build. An existing page: `python util/claim.py games/<id>.html` (or
   `tools/<id>.html`). Everything else, a page that does not exist yet included:
   `python util/claim.py --topic <name>`, with a plain name another session would recognise
   (`homepage-search`, `new-game-zatacka`). If it is taken, go to the next candidate on your
   shortlist. The claim branch is the only extra branch you may push.
6. DO IT, to the standard of its kind.
   * A new page or a remake: read `.claude/skills/new-game`, `new-tool`, `improve-game`,
     `improve-tool` or `next-box` (each a `SKILL.md`; the Skill tool cannot start them) and follow it
     from there. Your choice stands in for the one it asks for, and step 5 is its claim: do not claim
     twice.
   * Anything visitors see: record how it is before you touch it, in screenshots or numbers, and
     compare afterwards at phone and desktop size. Show both to a critic, a subagent that has
     not seen your reasoning, and ask what got worse. For a flow, have a fresh subagent try to get
     something done with it from screenshots and clicks alone.
   * Something that runs across many pages: the pages look nothing like each other, so try it on five
     very different ones first, then check every page you changed by script and a sample by eye.
   * A skill, script or rule: use it once for real, or as near to it as you can get without side
     effects, and mend what that shows.
   If the work turns out not to be worth shipping, say so and take the next candidate; do not
   polish it into a PR.
7. FINISH as CLAUDE.md describes. Bring FINDINGS.md up to date in the same PR (its head says how): your
   PR number at what you passed over (push that once the PR is open), new finds with their evidence,
   mended ones out, a script worth keeping into `probes/`. Then run the suites that
   cover what you changed and the checks from step 2 again, `touch.py` for changed pages, and update whatever text now says something untrue.
   Commit, push and open a PR. Its description contains these two lines, each on one line, spelled
   exactly so and without the backticks, because the next session finds them by how they start:

   `Free choice: <kind of work> - <what it is, in a sentence>`
   `Left for later: <the best two or three candidates you did not take, with the reason for each>`

   Above them: what is different for whom, why this and why now, what you saw that led to it, before
   and after, and a section `## Shortlist` with the list from step 3: a table with the candidate, its
   kind of work, what you saw, and why it was or was not taken. Name there as well what of step 2 you
   did not do. A list made up afterwards is worse than none: then say that there was none.
   Then tell me the same in a few sentences, with what you are least sure of.

LIMITS
These hold even though the choice is free:

* Standing decisions stay decided: those in CLAUDE.md and IDEAS.md, such as no new page on a hosted
  service, and the rejected list. If you think one is wrong, make the case to me instead of
  building against it.
* What visitors have stays theirs: addresses keep working (a page that goes leaves a redirect), and
  saved games, scores and settings survive.
* Nothing that collects data about visitors, costs money or needs an account or a key. Propose it
  to me instead.
* I merge. Do not merge your own PR, and do not change or close another session's.

One choice per session, finished.
