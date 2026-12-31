cd "$(dirname "$0")"; python3 - <<'P'
open('core_all.js','w').write(open('core.js').read().replace('/*DATA*/',open('data.js').read()+open('map.js').read()))
P
