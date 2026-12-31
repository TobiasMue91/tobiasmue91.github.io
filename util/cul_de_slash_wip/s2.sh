D=/tmp/claude-0/s/838674362925/scratchpad; O=$1; mkdir -p $D/$O
f(){ timeout 118 node film.mjs "$@" 2>&1 | grep -v "404\|ReadPix"; }
SOLO="for(const s of G.stands)if(!/great|giant/.test(s.id))G.S.done[s.id]=1;for(const f of G.foes)if(!/garage|train|digger|frame|giant/.test(f.k)){f.gone=1;f.st='down'}"
far(){ echo "const f=G.foes.find(f=>f.k==='$1');G.p.x=f.x+$2;G.p.z=f.z+$3;K.V.yaw=G.p.yaw=K.yawTo(f.x-G.p.x,f.z-G.p.z);"; }
POST="$(far digger 0 8)" f dig 4 great:digger good 12 .6 d "$SOLO;G.S.own.umb=1;G.S.w=['umb','sword'];G.S.off='torch'" & 
POST="G.p.top=1;G.p.climb=0;G.p.x=0;G.p.z=K.HILL.z-3;K.V.yaw=Math.PI" f top 5 giant good 9 .5 d "$SOLO;const f=G.foes.find(f=>f.k==='giant');f.ph=2;f.hp=80;for(const w of ['wing0','wing1','wing2'])f.lost[w]=1;f.awake=true;" & 
wait
