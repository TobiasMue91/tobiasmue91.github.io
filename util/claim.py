"""
Claim a game before working on it, so two sessions never rework the same one.

A claim is a branch on GitHub, claim/<id>/<sha>, where <sha> is the last commit on main
that changed games/<id>.html. Pushing it is create-only, so of two sessions claiming the
same game at the same moment exactly one succeeds. Claims are never deleted (a session
cannot delete a remote branch): once the rework is merged, the game's last commit changes,
and with it the name any new claim would take, so the old claim simply stops counting. A
claim older than STALE_DAYS whose game never changed is treated as abandoned.

The queue: pages worked on on main in the last COOLDOWN_DAYS (a small fix included; a site-wide sweep
over more than SWEEP pages does not count) wait at the back, so a page someone just worked on is not reworked again. The rest go oldest big change first,
or, with --seo, most search impressions first (ties: oldest big change), so the pages people actually
find get the work. --seo reads the same Search Console / Bing exports as util/seo_report.py.

Usage:
    python util/claim.py                    # claim the game whose last big change is oldest
    python util/claim.py --seo exports/     # claim the most-seen game (Search Console / Bing exports)
    python util/claim.py games/2048.html    # claim this one, or fail if it is taken
    python util/claim.py --list             # show the queue and the claims, claim nothing
    python util/claim.py --tools            # the same for tools: claim the oldest tool
    python util/claim.py tools/qr.html      # claim this tool, or fail if it is taken
    python util/claim.py --tools --list     # the tools' queue
    python util/claim.py --seo exports/ --list   # the queue as --seo orders it

    python util/claim.py --topic homepage-search  # claim work that is not one existing page
    python util/claim.py --topic --list     # the topics claimed in the last STALE_DAYS

A tool's claim is claim/tools/<id>/<sha>, so a tool and a game can never share a claim name.

A topic is anything without a page of its own to claim: the homepage, a site-wide sweep, a skill, a
page that does not exist yet (new-game-zatacka). Its claim is claim/topic/<slug>/<n> and holds for
STALE_DAYS, merged or not. Two sessions can word one topic differently, so read the list first.

Prints the claimed page's path on success; exits 1 if the named game is taken or nothing
is left to claim.
"""

import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAIN = "origin/main"
STALE_DAYS = 7
BIG_CHANGE = 150  # lines added plus removed that make a commit a real rework
COOLDOWN_DAYS = 60  # a page touched on main more recently than this waits at the back of the queue


def git(*args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=ROOT, check=check, capture_output=True, text=True)


def fetch() -> None:
    # A shallow clone cuts main's history off, and git then reports every older page as
    # written whole at the cut - so fetch it all, or the queue cannot tell 2024 from last week.
    if git("rev-parse", "--is-shallow-repository").stdout.strip() == "true":
        git("fetch", "--quiet", "--unshallow", "origin", "main")
    git("fetch", "--quiet", "origin", "main")
    git("fetch", "--quiet", "--prune", "origin", "+refs/heads/claim/*:refs/remotes/origin/claim/*")


def games(kind: str = "games") -> list[str]:
    return [g["url"] for g in json.loads(git("show", f"{MAIN}:data/{kind}.json").stdout)]


@lru_cache(maxsize=None)
def last_commit(path: str) -> str:
    return git("log", "-1", "--format=%H", MAIN, "--", path).stdout.strip()[:12]


@lru_cache(maxsize=None)
def last_big_change(path: str) -> int:
    """When (Unix time) the newest commit on main changed the page by BIG_CHANGE lines or more.

    A timestamp, not the ISO date: those carry each committer's UTC offset, and compared as
    text a rework at 17:18+00:00 sorts before an older commit at 18:38+02:00."""
    log = git("log", "--no-merges", "--numstat", "--format=@%ct", MAIN, "--", path).stdout
    when = 0
    for line in log.splitlines():
        if line.startswith("@"):
            when = int(line[1:])
        elif line.strip():
            added, removed, _ = line.split("\t", 2)
            if added != "-" and int(added) + int(removed) >= BIG_CHANGE:
                return when
    return 0


SWEEP = 10  # a commit that changes more pages than this is a site-wide sweep, not work on one page


@lru_cache(maxsize=None)
def page_commits() -> dict[str, int]:
    """For every page, when (Unix time) the newest commit on main that was not a sweep changed it."""
    log = git("log", "--no-merges", "--name-only", "--format=@%ct", MAIN, "--", "games", "tools").stdout
    newest: dict[str, int] = {}
    for block in log.split("@")[1:]:
        lines = block.split("\n")
        when = int(lines[0])
        pages = [l for l in lines[1:] if re.fullmatch(r"(games|tools)/[^/]+\.html", l.strip())]
        if len(pages) > SWEEP:
            continue
        for page in pages:
            newest.setdefault(page.strip(), when)
    return newest


def last_touch(path: str) -> int:
    """When the newest commit on main that worked on this page (a fix included, a sweep not) changed it."""
    return page_commits().get(path, 0)


def cooling(path: str) -> bool:
    return last_touch(path) > datetime.now(timezone.utc).timestamp() - COOLDOWN_DAYS * 86400


def impressions(folder: str | None) -> dict[str, float]:
    """Search impressions by page path ('games/2048.html'), from the Pages exports in folder."""
    if not folder:
        return {}
    sys.path.insert(0, str(ROOT / "util"))
    import seo_report  # noqa: E402  (same parser, so both tools read an export the same way)
    sets = []
    for f in sorted(Path(folder).glob("*.csv")):
        kind, _, rows = seo_report.read_export(f)
        if kind == "pages":
            sets.append(rows)
    if not sets:
        sys.exit(f"no Pages export (Pages.csv / Seiten.csv) in {folder}")
    return {seo_report.page_key(r["key"]) + ".html": r["impressions"] for r in seo_report.merge(sets)}


def queue(kind: str, seen: dict[str, float]) -> list[str]:
    """Pages in the order they should be reworked."""
    return sorted(games(kind), key=lambda p: (cooling(p), -seen.get(p, 0.0), last_big_change(p)))


def day(stamp: int) -> str:
    return datetime.fromtimestamp(stamp, timezone.utc).strftime("%Y-%m-%d") if stamp else "never     "


def claims() -> dict[str, list[tuple[str, datetime]]]:
    """claim/<id>/<sha>[-n] on the remote, by "<id>/<sha>", with when each was made."""
    out = git("for-each-ref", "--format=%(refname:strip=4) %(committerdate:iso-strict)",
              "refs/remotes/origin/claim").stdout
    found = {}
    for line in out.splitlines():
        name, stamp = line.split(" ", 1)
        m = re.fullmatch(r"(.+/[0-9a-f]{12})(?:-\d+)?", name)
        if m:
            found.setdefault(m.group(1), []).append((name, datetime.fromisoformat(stamp)))
    return found


def game_id(path: str) -> str:
    return path.removesuffix(".html") if path.startswith("tools/") else Path(path).stem


def status(path: str, taken: dict) -> tuple[str, str]:
    """('free' | 'claimed' | 'abandoned', the claim name a new claim would take)."""
    key = f"{game_id(path)}/{last_commit(path)}"
    held = taken.get(key, [])
    if not held:
        return "free", key
    now = datetime.now(timezone.utc)
    if any((now - when).days < STALE_DAYS for _, when in held):
        return "claimed", key
    return "abandoned", f"{key}-{len(held) + 1}"


def claim(path: str, name: str) -> bool:
    """Create claim/<name> on the remote, only if it does not exist yet."""
    branch = git("branch", "--show-current").stdout.strip() or "a detached checkout"
    commit = git("commit-tree", f"{MAIN}^{{tree}}", "-p", MAIN,
                 "-m", f"claim {path}\n\nWorked on in {branch}.").stdout.strip()
    ref = f"refs/heads/claim/{name}"
    return git("push", "--quiet", f"--force-with-lease={ref}:", "origin", f"{commit}:{ref}", check=False).returncode == 0


def topics() -> dict[str, list[datetime]]:
    """When each topic was claimed, by slug."""
    out = git("for-each-ref", "--format=%(refname:strip=5) %(committerdate:iso-strict)",
              "refs/remotes/origin/claim/topic").stdout
    found = {}
    for line in out.splitlines():
        name, stamp = line.split(" ", 1)
        found.setdefault(name.rsplit("/", 1)[0], []).append(datetime.fromisoformat(stamp))
    return found


def topic(args: list[str]) -> None:
    if len(args) != 1 or (args[0] != "--list" and not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", args[0])):
        sys.exit("--topic needs --list or one name in lower case with hyphens, like homepage-search")
    fetch()
    now = datetime.now(timezone.utc)
    held = topics()
    active = {slug: max(when) for slug, when in held.items() if (now - max(when)).days < STALE_DAYS}
    slug = args[0]
    if slug == "--list":
        for name, when in sorted(active.items(), key=lambda t: t[1], reverse=True):
            print(f"{when:%Y-%m-%d}  {name}")
        return
    if slug in active:
        sys.exit(f"{slug} is already claimed by another session ({active[slug]:%Y-%m-%d})")
    if not claim(slug, f"topic/{slug}/{len(held.get(slug, [])) + 1}"):
        sys.exit(f"could not claim {slug}: another session was faster, or the push failed")
    print(slug)


def main() -> None:
    args = sys.argv[1:]
    if args and args[0] == "--topic":
        topic(args[1:])
        return
    seo = None
    if "--seo" in args:
        i = args.index("--seo")
        if i + 1 >= len(args):
            sys.exit("--seo needs the folder that holds the exports")
        seo = args[i + 1]
        del args[i:i + 2]
    seen = impressions(seo)
    kind = "games"
    if "--tools" in args or (args and args[0].startswith("tools/")):
        kind = "tools"
        args = [a for a in args if a != "--tools"]
    fetch()
    taken = claims()

    if args and args[0] == "--list":
        try:
            for path in queue(kind, seen):
                state, name = status(path, taken)
                note = f"  touched {day(last_touch(path))}, waits" if cooling(path) else ""
                hits = f"{seen.get(path, 0):>8.0f} impr  " if seo else ""
                print(f"{day(last_big_change(path))}  {hits}{state:9}  {path}{note}", flush=True)
        except BrokenPipeError:  # piped into head
            sys.stderr.close()
        return

    if args:
        path = args[0] if args[0].startswith(f"{kind}/") else f"{kind}/{args[0].removesuffix('.html')}.html"
        if path not in games(kind):
            sys.exit(f"{path} is not in data/{kind}.json")
        state, name = status(path, taken)
        if state == "claimed" or not claim(path, name):
            sys.exit(f"{path} is already claimed by another session (claim/{name})")
        print(path)
        return

    for path in queue(kind, seen):
        state, name = status(path, taken)
        if state == "claimed":
            continue
        if claim(path, name):
            print(path)
            return
        # Another session claimed it a moment ago; look again and move on.
        fetch()
        taken = claims()
    sys.exit(f"every {kind[:-1]} is claimed")


if __name__ == "__main__":
    main()
