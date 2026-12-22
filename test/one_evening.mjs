// One Evening (games/one_evening.html): the DOM-free rules in its <script id="core">, and the page itself.
// Promises, part "rules": an evening is fixed by its seed; every figure's place and heading is a function of the
// minute alone and moves without a jump, so the dial can run both ways; nobody walks through a wall or stands in one;
// every case has exactly one explanation (who, why) for a checker that asks only what a player can see or overhear,
// and it is the true one; no single kind of clue gives the culprit away; every line has its words filled in.
// "words": how much of what is said over 20 consecutive evenings was said before. "bot": a person-paced bot that
// follows the victim, listens, checks who was unseen and follows the tool; it must solve and take about 5 to 20 minutes.
// "page" (Chromium): the page starts, the dial turns time, a case can be solved through the interface on a phone, a
// wrong answer is met with something visible, and the daily result is kept in `oneEvening.v1`.
// Run: npm run test:one_evening (all parts at once, under a minute), or node test/one_evening.mjs rules|words|bot|page|known
import {readFileSync} from 'node:fs';import {fork} from 'node:child_process';import {fileURLToPath} from 'node:url';import {createServer} from 'node:http';import {createRequire} from 'node:module';
const PARTS=['rules','rules 100','rules 200','words','bot','page'],part=process.argv[2];
if(!part){const r=await Promise.all(PARTS.map(p=>new Promise(d=>fork(fileURLToPath(import.meta.url),p.split(' ')).on('exit',c=>d(c)))));const bad=r.some(Boolean);console.log(bad?'one_evening: FAILED':'one_evening: all parts passed');process.exit(bad?1:0)}
const file=new URL('../games/one_evening.html',import.meta.url),html=readFileSync(file,'utf8');
const KNOWN=/const KNOWN='([0-9a-z]+)'/.exec(html)[1].length/2; // evenings in the table; later ones search for themselves
const C=new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]+';return CORE')();
let fail=0,n=0;const ok=(c,m)=>{n++;if(!c){fail++;if(fail<25)console.log('FAIL',part,m)}};
const {CAST,T,TK,TOOLS,B,BK,hyp}=C,name=i=>CAST[i].name,q=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.floor(p*(a.length-1))];

if(part==='rules'){
  const CASES=100,FROM=+process.argv[3]||0,tally={},H={},t0=Date.now();
  const sig=W=>JSON.stringify([W.deed.t,W.deed.by,W.deed.tool,W.target,W.talks.map(k=>k.lines.map(l=>l.text||l.icon))]);
  ok(sig(C.make(5))===sig(C.make(5)),'a seed is an evening');ok(sig(C.make(5))!==sig(C.make(6)),'another seed is another');
  for(let s=FROM+1;s<=FROM+CASES;s++){const W=C.make(s);ok(W,'evening '+s+' has a case');if(!W)continue;if(s<=KNOWN)ok(W.tries-1===C.hint(s),s+': the table KNOWN is up to date (see part known)');const d=W.deed,r=C.solve(W);
    ok(r.fits.length===1&&r.fits[0].by===d.by&&r.fits[0].cause===d.cause,s+': one explanation, the true one '+JSON.stringify(r.fits));
    for(const k of['absent','motive','print','tool'])ok(r[k].includes(d.by),s+': the culprit passes '+k);
    ok(r.absent.length>=3,s+': several unseen');ok(r.motive.length>=2,s+': several with a reason');
    for(let t=d.t-1;t<=d.t+1;t+=.5)ok(!C.seen(W,d.by,t),s+': unseen in the act');
    const p=a=>a.includes(d.by)?1/a.length:0,I=(...k)=>r[k[0]].filter(x=>k.every(j=>r[j].includes(x)));
    const back=r.absent.map(i=>[i,C.sight(W,i,d.t,1)]).sort((a,b)=>a[1]-b[1]);
    for(const[k,v]of Object.entries({motive:p(r.motive),unseen:p(r.absent),prints:p(r.print),tool:p(r.tool),'motive + unseen':p(I('motive','absent')),'first to reappear':back[0][0]===d.by?1:0}))H[k]=(H[k]||0)+v/CASES;
    for(const k of W.talks)for(const l of k.lines)if(l.text)ok(!/[{}]|undefined|NaN|null/.test(l.text)&&l.text.length<=90,s+': '+l.text);
    tally[d.target]=(tally[d.target]||0)+1;tally[d.cause]=(tally[d.cause]||0)+1;
    if(s<=FROM+4){ // motion: continuous, the same whichever way one comes, and outside the walls
      for(const c of CAST){let o=null;for(let t=0;t<=360;t+=.05){const a=C.at(W,c.id,t);if(o){const g=hyp(a.x-o.x,a.z-o.z);if(g>c.v*1.2*.05*1.6+.02)ok(false,`${s} ${c.name} jumps ${g.toFixed(2)} at ${C.clock(t)}`);let f=Math.abs(a.f-o.f);f=Math.min(f,6.2832-f);if(f>1.1)ok(false,`${s} ${c.name} snaps round ${f.toFixed(2)} at ${C.clock(t)} (${t.toFixed(2)})`);if(Math.abs(a.dist-o.dist)>.6)ok(false,'stride')}o=a;
          if(!a.room)for(const k of BK){const b=B[k];if(Math.abs(a.x-b.x)<b.w/2-.35&&Math.abs(a.z-b.z)<b.d/2-.35)ok(false,s+' in a wall')}}}
      const x=C.at(W,4,200);C.at(W,4,20);ok(JSON.stringify(x)===JSON.stringify(C.at(W,4,200)),'at() keeps nothing');n+=5000}}
  console.log(`rules: cases ${FROM+1} to ${FROM+CASES}, one explanation each, ${((Date.now()-t0)/CASES).toFixed(0)} ms a case. Guessing from one clue: `+Object.entries(H).map(([k,v])=>`${k} ${(v*100).toFixed(0)}%`).join(', '));
  ok(H.motive<.5&&H.unseen<.4&&H.prints<.4&&H.tool<.7&&H['motive + unseen']<.65&&H['first to reappear']<.35,'no cheap way to the culprit');
  for(const k of Object.keys(T))ok(tally[k],'every treasure gets its turn: '+k);for(const k of Object.keys(C.CAUSENAME))ok(tally[k],'every reason gets its turn: '+k)}

if(part==='words'){const run=heard=>{const X=new Set,S=new Set,F=new Set,o=[];for(let e=0;e<20;e++){const W=C.make(300+e),l=W.talks.filter(k=>!k.small&&(!heard||heard(W,k))).flatMap(k=>k.lines).filter(l=>l.text);const a=l.filter(x=>X.has(x.text)).length,b=l.filter(x=>S.has(x.sk)).length;l.forEach(x=>{X.add(x.text);S.add(x.sk)});o.push([l.length,a/l.length*100,b/l.length*100])}return o};
  const all=run(),own=run((W,k)=>k.a===T[W.target].owner||k.b===T[W.target].owner||k.a===W.deed.by||k.b===W.deed.by);
  for(const[k,o]of[['everything said',all],['what the victim and the culprit say and hear',own]])console.log(`words, ${k}: lines ${o.map(x=>x[0]).join(' ')}\n  said before, word for word, %: ${o.map(x=>x[1].toFixed(0)).join(' ')}\n  same mould before, %:          ${o.map(x=>x[2].toFixed(0)).join(' ')}`);
  ok(all.slice(10).reduce((a,x)=>a+x[1],0)/10<16,'word-for-word repeats stay low after ten evenings')}

if(part==='bot'){ // seconds a person needs for each thing; both bots know only what a player can see
  // quick: knows exactly what to look for and stops at the first person who fits. thorough: hears the victim's whole evening, follows
  // everyone who turns out to have a reason through theirs (was it made up?), looks into every house at the minute it happened
  const N=70;for(const mode of['quick','thorough']){const secs=[],listened=[];let solved=0;const all=mode==='thorough';
  for(let s=1;s<=N;s++){const W=C.make(s),d=W.deed,o=T[d.target].owner,sol=C.solve(W);let t=8+14+9+12,heard=new Set;const listen=k=>{if(heard.has(k.id))return;heard.add(k.id);t+=3+(k.t1-k.t0)/.5+1.5};
    const talks=i=>W.talks.filter(k=>!k.small&&k.t1<d.t&&(k.a===i||k.b===i)&&C.talkSeen(W,k));
    const reasons=()=>{const m=new Map;for(const k of W.talks)if(heard.has(k.id))for(const g of k.tags)if(g.q===o){if(g.k==='grudge')m.set(g.p+g.cause,g);if(g.k==='peace')m.delete(g.p+g.cause)}return[...m.values()]};
    t+=8+(all?10:4)*W.tools[d.tool].log.length;const checked=new Set;if(all)t+=BK.filter(k=>C.litRoom(W,k,d.t)>.3).length*4;
    const fits=p=>{if(!checked.has(p)){checked.add(p);t+=9}return sol.absent.includes(p)&&sol.print.includes(p)&&sol.tool.includes(p)};
    let who=null;const look=()=>{for(const g of reasons())if(fits(g.p))return g.p;return null};
    for(const k of talks(o)){listen(k);if(!all&&(who=look())!==null)break}
    if(all)for(const g of reasons())for(const k of talks(g.p))listen(k);if(who===null)who=look();
    if(who===null)for(const c of CAST.filter(c=>c.id!==o&&sol.absent.includes(c.id)&&(all||sol.print.includes(c.id)))){t+=8;for(const k of talks(c.id)){listen(k);if(!all&&(who=look())!==null)break}if(who===null)who=look();if(who!==null)break}
    t+=30;if(who===d.by)solved++;secs.push(t/60);listened.push(heard.size)}
  console.log(`bot, ${mode}: solved ${solved}/${N}; minutes 10% ${q(secs,.1).toFixed(1)}, median ${q(secs,.5).toFixed(1)}, 90% ${q(secs,.9).toFixed(1)}; talks heard ${q(listened,.5)}`);ok(solved>=N*.97,'the bot can solve them');if(all)ok(q(secs,.5)>7&&q(secs,.5)<16,'a case lasts about as long as promised')}}

// after a change to the simulation or to fair(): node test/one_evening.mjs known 1 500 prints the digits of KNOWN for evenings 1 to 500
if(part==='known'){let s='';for(let i=+process.argv[3]||1;i<=(+process.argv[4]||2000);i++){let k=0;while(C.attempt(i,k).fail)k++;s+=k.toString(36).padStart(2,'0')}console.log(s);process.exit(0)}

if(part==='page'){let pw;try{pw=createRequire(import.meta.url)('playwright')}catch{try{pw=createRequire('/opt/node22/lib/node_modules/')('playwright')}catch{}}
  if(!pw){console.log('page: skipped, Playwright is not installed');process.exit(0)}
  const root=new URL('../',import.meta.url),srv=createServer((q,r)=>{try{const p=decodeURIComponent(q.url.split('?')[0]).slice(1);r.setHeader('content-type',{html:'text/html',js:'text/javascript',json:'application/json',webp:'image/webp'}[p.split('.').pop()]||'text/plain');r.end(readFileSync(new URL(p,root)))}catch{r.statusCode=404;r.end()}}).listen(0),url=`http://localhost:${srv.address().port}/games/one_evening.html`;
  const b=await pw.chromium.launch({args:['--enable-unsafe-swiftshader']}),c=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/404/.test(m.text()))errs.push(m.text())});
  await p.goto(url+'?debug');await p.waitForFunction('window.OE&&OE.get().lastP',null,{timeout:30000});const no=+(await p.textContent('#no')).match(/\d+/)[0],W=C.make(no),d=W.deed;
  const box=await p.locator('#dial').boundingBox(),y=box.y+30;const before=await p.evaluate('OE.get().goal');await p.mouse.move(120,y);await p.mouse.down();for(let i=1;i<=8;i++)await p.mouse.move(120+i*20,y);await p.waitForTimeout(150);await p.mouse.up();ok(await p.evaluate('OE.get().goal')<before-15,'the dial turns the evening back');
  ok(await p.evaluate('document.body.classList.contains("begun")'),'and the headline makes room');
  const g=W.talks.find(k=>k.t1<=d.t&&C.talkSeen(W,k)&&k.tags.some(x=>x.k==='grudge'&&x.p===d.by&&x.q===d.q&&x.cause===d.cause));
  await p.evaluate(([i,t])=>{OE.setFocus({k:'p',id:i});OE.set(t);OE.play(1)},[d.by,g.t0+.2]);await p.waitForFunction(i=>OE.get().heardSet.has(i),g.id,{timeout:20000}).catch(()=>ok(false,'talk is heard when followed'));
  await p.evaluate(t=>OE.set(t),Math.round(d.t));await p.waitForTimeout(200);await p.click('#accuse');const plain=CAST.findIndex(c=>C.seen(W,c.id,d.t)),other=TK.find(k=>k!==d.tool);
  await p.click(`[data-who="${d.by}"]`);await p.click(`[data-what="${other}"]`);await p.click(`[data-why="${g.id}"]`);await p.click('#sayit');ok(/not the mark/.test(await p.textContent('.no')),'the wrong tool is met with the mark');
  if(plain>=0){ok(await p.evaluate(([a])=>!OE.get().over,[plain]),'one may go on after a wrong answer')}
  await p.click(`[data-what="${d.tool}"]`);await p.click(`[data-why="${g.id}"]`);await p.click('#sayit');await p.waitForTimeout(300);ok(await p.evaluate('OE.get().over'),'the right answer ends the case');await p.click('#skip');await p.waitForTimeout(300);ok((await p.textContent('#card h2')).includes(name(d.by)),'and names the culprit');
  const save=await p.evaluate('JSON.parse(localStorage["oneEvening.v1"])'),day=Object.values(save.days)[0];ok(day&&day.won&&day.tries===2,'the daily result is kept '+JSON.stringify(save.days));ok(!errs.length,'no errors: '+errs.join(' | '));
  const wide=await p.evaluate('document.documentElement.scrollWidth>innerWidth');ok(!wide,'nothing sticks out sideways');await b.close();srv.close()}
console.log(`${part}: ${n-fail}/${n} ok`);process.exit(fail?1:0);
