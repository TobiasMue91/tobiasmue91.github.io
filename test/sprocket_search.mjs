// Used by `node test/sprocket.mjs record`: finds one winning run per Sprocket level.
// A beam search over held inputs (left/right/none x jump/no jump, each held for 1/20 s) through the
// page's own rules, deduplicating states by rounded position, speed, nearby foes and plane positions,
// and keeping the states that are furthest along (a rider is credited with the rest of its plane's trip). It proves a level can be finished; it plays nothing
// like a person (it is a shortest path, not a nice one). Returns the per-step input codes, l=1 r=2 j=4.
const ACT=[];for(const l of[0,1])for(const r of[0,1])if(!(l&&r))for(const j of[0,1])ACT.push({l,r,j});
const HOLD=6;
function clone(s){return{...s,path:s.path,mice:s.mice.map(m=>({...m})),birds:s.birds.map(b=>({...b})),got:s.got.slice(),pl:s.pl.map(q=>({...q})),springT:s.springT.slice(),ev:[]}}
function near(a,x){let best=null,d=6;for(const m of a)if(m.alive&&Math.abs(m.x-x)<d){d=Math.abs(m.x-x);best=m}return best?Math.round(best.x/1.5)*best.dir:''}
export function search(li,{parseLevel,makeRun,step,LEVELS},beam=5000,info={}){
 const L=parseLevel(LEVELS[li]);let front=[makeRun(L)];const seen=new Set();
 for(let depth=0;depth<3000&&front.length;depth++){const next=[];
  for(const s of front)for(let ai=0;ai<ACT.length;ai++){const t=clone(s);t.path=[s.path,ai];let dead=0;
   for(let i=0;i<HOLD;i++){step(t,ACT[ai]);if(t.dead){dead=1;break}if(t.done)break}
   if(dead)continue;
   if(t.done){const seq=[];for(let p=t.path;p;p=p[0])seq.push(p[1]);seq.reverse();const a=ACT;return seq.flatMap(i=>Array(HOLD).fill(a[i].l+a[i].r*2+a[i].j*4))}
   const key=[Math.round(t.x*3),Math.round(t.y*3),Math.round(t.vy/3),t.ground,t.ride,t.held,t.check,Math.round(t.vx/3),near(t.mice,t.x),near(t.birds,t.x),t.pl.map(q=>Math.round(q.x*2)+'.'+q.st).join('/')].join();
   if(seen.has(key))continue;seen.add(key);next.push(t)}
  if(next.length>beam){const sc=t=>t.x-.15*t.y+(t.ride>=0?t.L.planes[t.ride].x1-t.pl[t.ride].x:0);next.sort((a,b)=>sc(b)-sc(a));
   // no more than a few dozen states per tile column, standing and airborne apart, so a beam of fast
   // fliers cannot crowd out the slower state that waits for a plane or a mouse
   const cap=Math.max(8,beam/40|0),per=new Map(),keep=[];
   for(const t of next){const k=Math.floor(t.x)*3+(t.ride>=0?2:t.ground);const c=per.get(k)||0;if(c<cap&&keep.length<beam){per.set(k,c+1);keep.push(t)}}
   next.length=0;next.push(...keep)}
  for(const t of next)if(!info.best||t.x>info.best.x)info.best=t;
  front=next}
 return null}
