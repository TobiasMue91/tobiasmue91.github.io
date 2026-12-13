// npm run test:redshift — Node only. Exercise the exact inline course and steering model.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../games/redshift.html',import.meta.url),'utf8');
const core=html.split('// BEGIN RACE CORE')[1].split('// END RACE CORE')[0];
const {race,tick,course,profile,split,shortcut}=Function(core+';return {race,tick,course,profile,split,shortcut}')();
assert.deepEqual(course('42'),course('42'));
assert.notDeepEqual(course('42'),course('43'));
for(const [x,hits,perfect] of [[0,1,1],[.42,1,1],[.43,1,0],[1.25,1,0],[1.251,0,0]]){
 const s=race('edge');
 s.gates[0]=[0,13];s.target=s.x=x;
 while(!s.index)tick(s,0);
 assert.deepEqual([s.hits,s.perfect,s.penalty],[hits,perfect,1-hits]);
}
for(const delay of [0,.28,.46,Infinity]){
 let hits=0,perfect=0,seconds=0;
 for(let i=0;i<100;i++){
  const s=race(String(i));
  let last=0;
  while(s.index<30){
   const delta=s.gates[s.index][0]-s.target;
   const axis=s.time-last>=delay&&Math.abs(delta)>.06?Math.sign(delta):0;
   if(tick(s,axis))last=s.time;
   assert.ok(s.time<100&&Math.abs(s.x)<=5.1&&s.speed<=42);
  }
  assert.equal(s.hits+s.penalty,30);
  assert.equal(s.z,s.gates.at(-1)[1]);
  if(delay===0)assert.equal(s.perfect,30);
  if(delay===Infinity)assert.ok(s.hits<10);
  const end={...s};
  tick(s,1);
  assert.deepEqual(s,end);
  hits+=s.hits;perfect+=s.perfect;seconds+=s.time+s.penalty;
 }
 console.log({delay,hits,perfect,misses:3000-hits,average:seconds/100});
}

// Both choices must remain physically separated, on the deck and reachable
// with keyboard steering. An alternate gate scores once at the same station.
for(let seed=0;seed<100;seed++){
 const s=race(String(seed));
 let overdrives=0,gradeMin=0,gradeMax=0,left=0,right=0;
 for(let z=0;z<s.gates.at(-1)[1];z+=3){
  const p=profile(z,s.phase),next=profile(z+.001,s.phase);
  assert.ok(Math.abs((next.height-p.height)*1000-p.grade)<.00001);
  assert.ok(Math.abs((next.centre-p.centre)*1000-p.slope)<.00001);
  gradeMin=Math.min(gradeMin,p.grade);
  gradeMax=Math.max(gradeMax,p.grade);
  left=Math.min(left,p.slope);
  right=Math.max(right,p.slope);
 }
 assert.ok(gradeMin<-.2&&gradeMax>.2&&left<-.4&&right>.4);
 while(s.index<30){
  const [x]=s.gates[s.index],fork=split(s.index);
  if(fork)assert.ok(Math.abs(x-shortcut(x))>4.1);
  const delta=(fork?shortcut(x):x)-s.target;
  const event=tick(s,Math.abs(delta)>.06?Math.sign(delta):0);
  if(event?.overdrive){
   assert.equal(s.speed,42);
   overdrives++;
  }
 }
 assert.equal(overdrives,5);
 assert.equal(s.hits,30);
}
for(const [offset,expected] of [[.67,true],[.69,false]]){
 const s=race('rift');
 s.index=10;s.z=s.gates[10][1]-.01;
 s.x=s.target=shortcut(s.gates[10][0])+offset;
 assert.equal(tick(s,0).overdrive,expected);
 assert.equal(s.penalty,expected?0:1);
 assert.equal(s.index,11);
}
