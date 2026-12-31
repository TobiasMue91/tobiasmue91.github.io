cd "$(dirname "$0")"; python3 - <<'P'
s=open('bare.html').read();src='\n'.join(open(f).read() for f in ['core0.js','gfx.js','arms.js','beasts.js','sound.js','view.js'])
open('/tmp/claude-0/s/838674362925/scratchpad/bare_out.html','w').write(s.replace('/*SRC*/',src))
P
