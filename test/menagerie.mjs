/* Menagerie (games/menagerie.html): the rules it stands on, from the page's own <script id="core">, without a browser.
   npm run test:menagerie   (about 25 s, no dependencies; the slow part runs in worker threads)

   What it promises
   - the same seed breeds the same herd, and one life always ends at the same metre (a skipped generation is judged in a
     worker and a crossing is then replayed live, so the two must agree);
   - herds stay at eighty, in five species, one body plan each, with every gene in range; the best animal of a species is never lost;
     the species in front get the biggest broods;
   - bodies hold together: no NaN, no stretched bones, nobody under the ground or through a roof, and a limp body comes to rest;
   - the land matters: webbed feet swim better than hooves, claws hold ice better, belly-dragging shortens the day;
   - selection works: on every campaign the first land is crossed, and generation 1 never crosses it. */
import fs from 'fs';import assert from 'assert';import {Worker,isMainThread,workerData,parentPort} from 'worker_threads';
const html=fs.readFileSync(new URL('../games/menagerie.html',import.meta.url),'utf8');
const src=html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];const M=new Function(src+';return MEN')();
const judge=(p,w)=>p.isles.map(i=>i.herd.map(g=>M.trial(g,w).score));
if(!isMainThread){const w=M.landOf('flats');let p=M.found(workerData),won=0,first=0,g=0;while(g<45&&!won){g++;const s=judge(p,w),top=Math.max(...s.flat());if(g===1)first=top;if(top>=1000)won=g;p=M.breed(p,s)}parentPort.postMessage({seed:workerData,won,first})}
else{let n=0;const ok=(name,f)=>{f();n++;console.log('ok  '+name)};
 const crews=[11,22,33].map(s=>new Promise((r,j)=>{const w=new Worker(new URL(import.meta.url),{workerData:s});w.on('message',r);w.on('error',j)}));
 const flat=M.landOf('flats');
 ok('a seed is a herd, and a life is repeatable',()=>{assert.deepEqual(M.found(5),M.found(5));assert.notDeepEqual(M.found(5).isles,M.found(6).isles);const g=M.found(5).isles[2].herd[0];assert.deepEqual(M.trial(g,flat),M.trial(g,flat));
  const b=new M.Beast(g,flat);while(!b.done)b.step(flat);assert.equal(b.score,M.trial(JSON.parse(JSON.stringify(g)),flat).score)});
 const inRange=g=>{for(const[k,a,b]of M.BOD.concat(M.LOOK))assert(g[k]>=a-1e-9&&g[k]<=b+1e-9,k+' '+g[k]);for(const l of g.legs)for(const[k,a,b]of M.LEG)assert(l[k]>=a-1e-9&&l[k]<=b+1e-9,k+' '+l[k]);assert(g.S>=1&&g.S<=4&&g.legs.length>=1&&g.legs.length<=4&&[0,1,2].includes(g.foot))};
 ok('eighty animals, five species, genes in range, the best kept, broods by rank',()=>{let p=M.found(3);const r=M.rng(9);let births=0;for(let g=0;g<150;g++){const s=p.isles.map((i,k)=>i.herd.map(()=>r()*(k+1)));const tops=s.map(q=>Math.max(...q)),order=[0,1,2,3,4].sort((a,b)=>tops[b]-tops[a]),old=p;p=M.breed(p,s);births+=p.news.length;
   if(!p.news.length){order.forEach((i,rank)=>{if(g)assert.equal(p.isles[i].herd.length,M.BROOD[rank]);const best=old.isles[i].herd[s[i].indexOf(tops[i])];assert.deepEqual(p.isles[i].herd[0],best)});assert.equal(p.isles.reduce((a,i)=>a+i.herd.length,0),80)}
   assert.equal(new Set(p.isles.map(i=>i.hue)).size,5);for(const i of p.isles){assert.equal(new Set(i.herd.map(M.planOf)).size,1);i.herd.forEach(inRange)}}assert(births>0,'no species ever died out')});
 ok('a released animal takes the weakest place, unchanged at the front',()=>{let p=M.found(3);p=M.breed(p,judge(p,flat));const g=p.isles[0].herd[0],weak=p.isles.map(i=>i.top),q=M.release(p,g);assert.equal(q.slot,weak.indexOf(Math.min(...weak)));const{hue,...a}=q.isles[q.slot].herd[0],{hue:_,...b}=g;assert.deepEqual(a,b);assert.equal(new Set(q.isles.map(i=>i.hue)).size,5)});
 ok('bodies hold together on every land',()=>{const r=M.rng(77);for(const L of M.LANDS){const w=M.landOf(L.id);for(let k=0;k<14;k++){const g=M.randGenome(r,M.randPlan(r),0),b=new M.Beast(g,w);let t=0;while(!b.done){b.step(w);if(++t%40)continue;for(let i=0;i<b.n;i++){assert(isFinite(b.x[i]+b.y[i]),L.id+' NaN');assert(b.y[i]>M.hAt(w,b.x[i])-.12,L.id+' below ground '+(M.hAt(w,b.x[i])-b.y[i]))}
   for(let j=0;j<g.S;j++)assert(Math.abs(Math.hypot(b.x[j+1]-b.x[j],b.y[j+1]-b.y[j])-g.L)<.12,'spine');for(const q of b.legs)assert(Math.abs(Math.hypot(b.x[q.f]-b.x[q.k],b.y[q.f]-b.y[q.k])-q.l.l)<.12,'shank')}}}});
 ok('nobody passes a shut roof',()=>{const w=M.blank(20);for(let i=0;i<M.N;i++){const x=M.X0+i*M.DX;if(x>2&&x<3)w.c[i]=.2}const r=M.rng(4);for(let k=0;k<40;k++)assert(M.trial(M.randGenome(r,M.randPlan(r),0),w).best<2.6)});
 ok('a limp body comes to rest',()=>{const r=M.rng(8);for(let k=0;k<12;k++){const b=new M.Beast(M.randGenome(r,M.randPlan(r),0),flat);b.tau=0;for(let i=0;i<900;i++)b.step(flat);const x=b.cx;for(let i=0;i<160;i++)b.step(flat);assert(Math.abs(b.cx-x)<.06,'still sliding '+(b.cx-x))}});
 ok('feet suit their ground',()=>{const r=M.rng(21),sea=M.landOf('sea'),ice=M.blank(20);ice.ice.fill(1);for(let i=0;i<M.N;i++)ice.h[i]=.05*(M.X0+i*M.DX);const got=[[[],[],[]],[[],[],[]]],deep={...sea,h:sea.h.map(()=>-1.7)};for(let k=0;k<160;k++){const g=M.randGenome(r,{S:2,pairs:2,foot:0},0);for(const l of g.legs){l.ha*=1.8;l.ka*=1.8}for(let f=0;f<3;f++){g.foot=f;got[0][f].push(M.trial(g,deep).best);got[1][f].push(M.trial(g,ice).best)}}
   /* selection only sees the best, so the best tenth is what counts */
   const sum=got.map(a=>a.map(v=>v.sort((a,b)=>b-a).slice(0,16).reduce((a,b)=>a+b)/16));assert(sum[0][2]>sum[0][0]*1.1,'swim '+sum[0]);assert(sum[1][1]>sum[1][0]*1.05,'ice '+sum[1])});
 ok('dragging a belly shortens the day',()=>{const g=M.randGenome(M.rng(2),{S:2,pairs:1,foot:0},0);const b=new M.Beast(g,flat);b.tau=0;for(let i=0;i<400;i++)b.step(flat);assert(b.tired>b.t*1.8,b.tired+' '+b.t)});
 ok('eleven lands, each with a clear start and a flag inside the world',()=>{assert.equal(M.LANDS.length,11);for(const L of M.LANDS){const w=M.landOf(L.id);assert(w.goal<28.1);assert(Math.abs(M.hAt(w,0))<.1&&M.cAt(w,0)===M.NONE&&w.water<0)}});
 const res=await Promise.all(crews);ok('selection crosses the first land: '+res.map(r=>'#'+r.seed+' in '+r.won).join(', '),()=>{for(const r of res){assert(r.won>1,'seed '+r.seed+' never crossed');assert(r.first<12)}});
 console.log(n+' checks passed')}
