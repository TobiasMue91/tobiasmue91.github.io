// npm run test:sprocket - Node only. Extracts the inline rules of games/sprocket.html (between
// "// BEGIN CORE" and "// END CORE", plus the LEVELS table) and checks what the player relies on:
// the forgiving jump (coyote time, jump buffer, variable height, head-corner nudge), stomp against
// side hit, push-pins, the lava, springs, paper planes that wait and come home, checkpoints, gears
// counted once, and that every level can still be finished. The last check replays a recorded run
// per level (test/sprocket.runs.json, found by a search over held inputs) through the current rules,
// so a tweak to jump height, gravity or a level map that makes a level impossible fails here.
// Re-record the runs after an intended change with: node test/sprocket.mjs record
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../games/sprocket.html',import.meta.url),'utf8');
const core=html.split('// BEGIN CORE')[1].split('// END CORE')[0];
const levels=html.match(/const LEVELS=\[[\s\S]*?\n\];/)[0];
const {parseLevel,makeRun,step,K,LEVELS,tile}=Function(core+levels+';return {parseLevel,makeRun,step,K,LEVELS,tile}')();
const RUNS=new URL('./sprocket.runs.json',import.meta.url);
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++};

// a flat test room: floor at row 10 from x=0..9, a gap 10..13, floor again 14..29
function room(rows){return parseLevel({name:'t',map:rows})}
const flat=room([
 '..............................',
 '..............................',
 '..............................',
 '..............................',
 '..............................',
 '..............................',
 '..............................',
 '..............................',
 '..............................',
 '.P............................',
 '##########....################',
 '##########....################',
 '##########....################',
 '##########....################']);
const go=(s,inp,secs)=>{for(let i=0;i<Math.round(secs/K.DT);i++)step(s,inp)};
function peak(hold){const s=makeRun(flat);step(s,{j:1});let top=s.y,t=0;while(t<2){step(s,{j:hold&&t<.6?1:0});t+=K.DT;top=Math.min(top,s.y)}return 10-top}

// --- the jump
{const full=peak(1),tap=peak(0);ok(full>3.2&&full<3.9,'a held jump clears three tiles: '+full);ok(tap<1.6,'a tapped jump is short: '+tap);ok(full/tap>2.2,'holding matters')}
{// coyote time: a jump pressed just after running off a ledge still counts, a late one does not
 for(const[late,want]of[[.06,1],[.16,0]]){const s=makeRun(flat);s.x=9.5;s.vx=K.RUN;
  while(s.ground)step(s,{r:1});go(s,{r:1},late);const vy=s.vy;step(s,{r:1,j:1});ok((s.vy<-K.JUMP*.9)==!!want,`jump ${late}s after the ledge ${want?'counts':'is too late'} (vy ${vy.toFixed(1)} -> ${s.vy.toFixed(1)})`)}}
{// jump buffer: pressed shortly before landing, it fires on landing
 for(const[early,want]of[[.1,1],[.25,0]]){const s=makeRun(flat);s.y=5;s.ground=0;let landedAt=null;
  const sim=makeRun(flat);sim.y=5;sim.ground=0;let t=0;while(!sim.ground){step(sim,{});t+=K.DT}
  go(s,{},t-early);step(s,{j:1});let jumped=0;for(let i=0;i<60;i++){step(s,{j:1});if(s.vy<-K.JUMP*.9)jumped=1}
  ok(jumped==want,`jump pressed ${early}s before landing ${want?'is buffered':'is dropped'}`)}}
{// a head that clips a ceiling corner slides past it instead of stopping dead
 const L=room(['..........','..........','..........','..........','..........','.....#....','..........','..........','.P........','##########']);
 const s=makeRun(L);s.x=4.75;step(s,{j:1});let top=9;for(let i=0;i<90;i++){step(s,{j:1});top=Math.min(top,s.y)}ok(top-K.PH<5.6&&s.x+K.HW<=5,'corner nudge lets the head past the box edge: head='+(top-K.PH).toFixed(2))}
{// ground run speed is reached and released quickly
 const s=makeRun(flat);go(s,{r:1},.2);ok(Math.abs(s.vx-K.RUN)<.01,'top speed within 0.2 s');go(s,{},.12);ok(s.vx==0,'stops within 0.12 s')}

// --- dangers
{const s=makeRun(flat);go(s,{r:1},2);ok(s.dead||s.deaths==1,'walking into the gap ends in the lava');go(s,{},1);ok(!s.dead&&s.x<2,'and Sprocket is back at the start')}
{const L=room(['..........','..........','..........','..........','.P....^...','##########']);const s=makeRun(L);go(s,{r:1},1.2);ok(s.deaths==1,'push-pins hurt')}
{// stomp from above bounces, walking into a mouse hurts
 const L=room(['..........','..........','..........','..........','..........','.P......m.','##########']);
 let s=makeRun(L);go(s,{r:1},2);ok(s.deaths==1,'walking into a mouse hurts');
 s=makeRun(L);s.x=s.mice[0].x-.3;s.y=3.5;s.ground=0;let st=0;for(let i=0;i<200;i++){step(s,{j:1});for(const e of s.ev)if(e.t=='stomp')st++;s.ev.length=0}
 ok(st==1&&s.deaths==0,'landing on a mouse stomps it');ok(!s.mice[0].alive,'the stomped mouse is gone');
 s=makeRun(L);s.x=s.mice[0].x-.3;s.y=3.5;s.ground=0;let tall=10;for(let i=0;i<240;i++){step(s,{j:1});if(!s.mice[0].alive)tall=Math.min(tall,s.y)}
 const s2=makeRun(L);s2.x=s2.mice[0].x-.3;s2.y=3.5;s2.ground=0;let low=10;for(let i=0;i<240;i++){step(s2,{});if(!s2.mice[0].alive)low=Math.min(low,s2.y)}
 ok(tall<low-1,`holding jump on a stomp bounces higher (${tall.toFixed(2)} vs ${low.toFixed(2)})`)}
{// a mouse turns at a ledge and never walks into the lava
 const L=room(['..........','..........','..........','...m......','..####....','..........']);const s=makeRun({...L,start:{x:8,y:0}});
 const L2=parseLevel({name:'t',map:['P.........','..........','..........','...m......','..####....']});const r=makeRun(L2);let minX=9,maxX=0;
 for(let i=0;i<120*8;i++){step(r,{});minX=Math.min(minX,r.mice[0].x);maxX=Math.max(maxX,r.mice[0].x)}ok(minX>2&&maxX<6,`mouse patrols its box (${minX.toFixed(2)}..${maxX.toFixed(2)})`)}
{// springs throw higher than any jump
 const L=room(['..........','..........','..........','..........','..........','..........','..........','..........','..........','.P...S....','##########']);
 const s=makeRun(L);let top=10;for(let i=0;i<300;i++){step(s,{r:s.x<5.5?1:0});top=Math.min(top,s.y)}ok(10-top>6,'a spring lifts more than six tiles: '+(10-top).toFixed(2))}

// --- paper planes
{const L=room(['..........................','..........................','..........................','..........................','.P........................','####p~~~~~~~~~~~####......']);
 const s=makeRun(L);const p=L.planes[0];go(s,{},3);ok(s.pl[0].x==p.x0,'an empty plane waits at its dock');
 go(s,{r:1},.4);while(s.x<p.x0+1.3)step(s,{r:1});go(s,{},.1);ok(s.ride==0,'stepping on boards it');
 const x0=s.x;go(s,{},7);ok(Math.abs(s.pl[0].x-p.x1)<1e-9&&s.x-x0>p.x1-p.x0-.5,'it carries Sprocket to the far end');
 go(s,{r:1},.5);ok(s.ride<0&&s.ground,'and he steps off onto the box');go(s,{},8);ok(s.pl[0].x==p.x0,'the plane glides home once he has left')}

// --- checkpoints, gears
{const L=room(['..........','..........','..........','..........','.P.o.K....','######....']);const s=makeRun(L);go(s,{r:1},.6);ok(s.check==0&&s.gears==1,'flag and gear taken');
 while(!s.dead)step(s,{r:1});ok(s.deaths==1,'fell');go(s,{},1);ok(Math.abs(s.x-5.5)<1e-9,'respawn at the flag');ok(s.gears==1&&s.got[0]==1,'gears already collected stay collected');
 go(s,{l:1},1);ok(s.gears==1,'a gear counts once')}

// --- every level: parses, has a start and a toy box, and can be finished
const play=(li,codes)=>{const L=parseLevel(LEVELS[li]),s=makeRun(L);for(const c of codes){step(s,{l:c&1,r:c>>1&1,j:c>>2&1});if(s.done)break}return s};
for(const d of LEVELS){const L=parseLevel(d);ok(L.start&&L.goal,d.name+' has a start and a toy box');ok(L.H==14,d.name+' is 14 rows');
 ok(tile(L,Math.floor(L.start.x),L.start.y)==1,d.name+' starts on solid ground');ok(L.gears.length>=14,d.name+' has gears to find')}
// a spring is entered by simply running across it: that plain run, without holding jump, must never end in
// the lava. A spring placed too far from what it serves (Boing had one) can then only be crossed with an
// input a search finds and no player would.
for(let li=0;li<LEVELS.length;li++){const L=parseLevel(LEVELS[li]);L.springs.forEach((p,si)=>{
 let sx=p.x-2.5;const clear=x=>[x-K.HW,x+K.HW].every(e=>tile(L,Math.floor(e),p.y)==1&&tile(L,Math.floor(e),p.y-1)!=3);
 while(!clear(sx)&&sx<p.x-.8)sx+=.25;
 const s=makeRun(L);s.x=sx;s.y=p.y;s.mice=[];s.birds=[];let up=0;
 for(let i=0;i<400&&!s.dead;i++){step(s,{r:1});if(s.vy<-K.JUMP)up=1;else if(up&&s.ground)break}
 ok(!s.dead,`${LEVELS[li].name}: running across spring ${si} (x ${p.x}) does not end in the lava (x ${s.x.toFixed(1)})`)})}
const expand=rle=>rle.flatMap(([c,k])=>Array(k).fill(c));
if(process.argv[2]=='record'){const {search}=await import('./sprocket_search.mjs');const out={};
 for(let i=0;i<LEVELS.length;i++){const codes=search(i,{parseLevel,makeRun,step,K,LEVELS});assert.ok(codes,'no run found for level '+(i+1));
  const rle=[];for(const c of codes){if(rle.length&&rle.at(-1)[0]==c)rle.at(-1)[1]++;else rle.push([c,1])}out[i]=rle;console.log('recorded',LEVELS[i].name,codes.length,'steps')}
 writeFileSync(RUNS,JSON.stringify(out))}
const runs=JSON.parse(readFileSync(RUNS,'utf8'));
for(let i=0;i<LEVELS.length;i++){const s=play(i,expand(runs[i]));ok(s.done&&s.deaths==0,`${LEVELS[i].name} is finished by its recorded run (${s.time.toFixed(1)} s, ${s.gears}/${s.L.gears.length} gears)`)}
console.log(n+' checks passed')
