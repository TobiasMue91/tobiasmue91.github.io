// npm run test:redshift — Node only. Exercise the exact inline course and steering model.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../games/redshift.html',import.meta.url),'utf8');
const core=html.split('// BEGIN RACE CORE')[1].split('// END RACE CORE')[0];
const {race,tick,course}=Function(core+';return {race,tick,course}')();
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
   assert.ok(s.time<100&&Math.abs(s.x)<=5.1&&s.speed<=36);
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
