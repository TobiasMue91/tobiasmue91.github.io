set -e
cd /tmp/claude-0/s/838674362925/scratchpad/src; bash mk.sh; R=/home/user/tobiasmue91.github.io
cp ../game_out.html $R/games/cul_de_slash.html; for f in *.js *.mjs *.sh page.html; do cp $f $R/util/cul_de_slash_wip/; done
cd $R; git add games/cul_de_slash.html util/cul_de_slash_wip; git commit -qm "Cul-de-Slash: $1

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01PtGPtY3P5uUUVcfKACkTub"; git push -qu origin claude/cool-knuth-xlh0qq; git log --oneline -1
