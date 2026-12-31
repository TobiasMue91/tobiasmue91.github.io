cd "$(dirname "$0")"; bash pack.sh; python3 - <<'P'
src='\n'.join(open(f).read() for f in ['core_all.js','gfx.js','arms.js','beasts.js','sound.js','view.js','world.js'])
for a,b in (('bare.html','bare_out.html'),('foes.html','foes_out.html'),('world.html','world_out.html')): open('../'+b,'w').write(open(a).read().replace('/*SRC*/',src))
P

sed -n '/<script type=module>/,/<\/script>/p' ../world_out.html | sed '1s/.*<script type=module>//; $d' > ../chk.mjs; node --check ../chk.mjs
python3 - <<'P'
import re
older=[l for l in open('/home/user/tobiasmue91.github.io/games/mushy_peas.html') if 'data-older="modules"' in l][0].rstrip('\n')
src='\n'.join(open(f).read() for f in ['gfx.js','arms.js','beasts.js','sound.js','view.js','world.js','sheet.js','game.js'])
p=open('page.html').read().replace('<!--OLDER-->',older).replace('/*CORE*/','/* CORE */\n'+open('core_all.js').read()+'\n/* /CORE */').replace('/*SRC*/',src)
open('../game_out.html','w').write(p)
import os,shutil
d='/tmp/claude-0/s/838674362925/scratchpad/'
j=re.search(r'<script type="module">(.*)</script>\n</body>',p,re.S).group(1); open(d+'chk2.mjs','w').write(j)
P
node --check ../chk2.mjs
