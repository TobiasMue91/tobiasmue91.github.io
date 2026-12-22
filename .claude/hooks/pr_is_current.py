"""Before a pull request is opened: does its branch hold everything that is on main, and is it pushed?

Claude Code runs this before every Bash call and before the GitHub tool that opens a pull request (.claude/settings.json).
Exit 2 stops the call and shows Claude the text on stderr; exit 0 lets it through. Many sessions work here at once, and main
moves while one of them builds. It cannot see what is merged after the pull request was opened (#672 went in six minutes
after #674 was opened, and they clashed); CLAUDE.md, "Opening a pull request", has the rule for that.
Without a network it lets the call through: GitHub could not be reached either way.
Try it: echo '{"tool_name":"Bash","tool_input":{"command":"gh pr create"}}' | python .claude/hooks/pr_is_current.py; echo $?
"""
import json
import os
import re
import subprocess
import sys


def opens_pr(call):
    if call.get('tool_name') != 'Bash':
        return True  # the matcher only lets the pull request tool through besides Bash
    command = (call.get('tool_input') or {}).get('command', '')
    if re.search(r'\bgh\s+pr\s+(create|new)\b', command):
        return True
    # `gh api repos/<owner>/<repo>/pulls` reads the list unless it is given fields or told to POST
    return bool(re.search(r'\bgh\s+api\b.*?repos/[^/\s]+/[^/\s]+/pulls(?=["\'\s]|$)', command, re.S)
                and re.search(r'(^|\s)(-f|-F|--field|--raw-field|--input|(-X|--method)[\s=]*POST)', command))


def main():
    call = json.load(sys.stdin)
    if not opens_pr(call):
        return 0
    here = call.get('cwd') or os.environ.get('CLAUDE_PROJECT_DIR') or '.'

    def git(*args):
        return subprocess.run(['git', *args], cwd=here, capture_output=True, text=True, timeout=60)

    if git('fetch', '--quiet', 'origin', '+main:refs/remotes/origin/main').returncode:
        return 0
    if git('merge-base', '--is-ancestor', 'origin/main', 'HEAD').returncode:
        new = git('log', '--oneline', '--no-merges', '-15', 'HEAD..origin/main').stdout
        print('The pull request was not opened: main has moved and this branch does not hold its newest commits.\n' + new +
              'Run `git merge origin/main`. Where both sides changed the same page, read what the other one was for and keep '
              'both repairs. Run the suites of the pages the merge touched again, push, then open the pull request in a '
              'command of its own.', file=sys.stderr)
        return 2
    unpushed = git('rev-list', '--count', '@{upstream}..HEAD')
    if unpushed.returncode == 0 and unpushed.stdout.strip() != '0':
        print(f'The pull request was not opened: {unpushed.stdout.strip()} commit(s) of this branch are not pushed yet. '
              'Push first, then open it in a command of its own.', file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
