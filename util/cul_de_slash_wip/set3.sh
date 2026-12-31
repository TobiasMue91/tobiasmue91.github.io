D=/tmp/claude-0/s/838674362925/scratchpad; O=$1; mkdir -p $D/$O
f(){ timeout 118 node film.mjs "$@" 2>&1 | grep -v "404\|ReadPix"; }
SOLO="for(const s of G.stands)if(!/great|giant/.test(s.id))G.S.done[s.id]=1;for(const f of G.foes)if(!/garage|train|digger|frame|giant/.test(f.k)){f.gone=1;f.st='down'}"
far(){ echo "const f=G.foes.find(f=>f.k==='$1');G.p.x=f.x+$2;G.p.z=f.z+$3;K.V.yaw=G.p.yaw=K.yawTo(f.x-G.p.x,f.z-G.p.z);"; }
POST="$(far garage 6 1)" f gar 2 great:garage good 12 .55 d "$SOLO" & POST="$(far digger 0 8)" f dig 4 great:digger good 12 .6 d "$SOLO;G.S.own.umb=1;G.S.w=['umb','sword'];G.S.off='torch'" & f train 3 great:train good 12 .6 phone "$SOLO" & wait
f p2 3 p3 good 12 .3 phone & f back 4 g2 good 12 .35 d "G.S.own.broom=1;G.S.w=['broom','sword']" & POST="G.p.top=1;G.p.climb=0;G.p.x=0;G.p.z=K.HILL.z-3;K.V.yaw=Math.PI;document.querySelector('#place').hidden=true" f top 5 giant good 9 .5 d "$SOLO;const f=G.foes.find(f=>f.k==='giant');f.ph=2;f.spin='L';f.hp=80;for(const w of ['wing0','wing1','wing2'])f.lost[w]=1;f.awake=true;" & wait
timeout 110 node first.mjs phone >/dev/null 2>&1 & timeout 110 node first.mjs >/dev/null 2>&1 & timeout 110 node scenes.mjs d b >/dev/null 2>&1 & wait
timeout 90 node still.mjs d >/dev/null 2>&1 & timeout 90 node still.mjs phone >/dev/null 2>&1 & POST="G.S.im=2;K.ON.dream({im:2,x:0,z:14,s:{}})" f dream 1 0,20,0 none 12 .5 d "G.foes.forEach(f=>{f.gone=1;f.st='down'})" & wait
