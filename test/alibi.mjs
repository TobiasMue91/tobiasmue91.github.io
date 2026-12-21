// Alibi (games/alibi.html): the DOM-free rules in its <script id="core">.
// Promises: a case is fixed by its seed (crime, places, questions, option orders); every case has 15 questions in
// three scenes with no place offered twice; both suspects see the same four answers, mostly in different orders;
// the price of an answer equals its itemised breakdown and rises each time a wanted trait goes on file; a
// contradiction costs 2 and files the worse answer, and later questions ask about the place on file; the
// statement has a line per question with every crack marked; and the verdict bands still separate a pair that
// agrees from one that guesses (bot pacing). No browser needed.
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../games/alibi.html',import.meta.url),'utf8');
const src=html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module={};new Function('module','window',src)(module,undefined);const A=module.exports;
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m)}};const eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m+' '+JSON.stringify(a)+' != '+JSON.stringify(b));

// content sanity: every option parses, traits are known, each pool can fill four slots
const T=Object.keys(A.TRAITS);
A.PLACES.forEach(p=>{['had','wrong','who','leave'].forEach(k=>{ok(p[k].length>=4,p.id+'.'+k+' has 4');p[k].forEach(s=>A.opt(s).tr.forEach(t=>ok(T.includes(t),p.id+' trait '+t)))});p.tr.split('').forEach(t=>ok(T.includes(t),p.id+' place trait'))});
ok(A.PLACES.length>=12,'enough places for three scenes of four');eq(new Set(A.PLACES.map(p=>p.id)).size,A.PLACES.length,'place ids unique');
A.CRIMES.forEach(c=>{eq(c.hot.length,2,c.id+' wants two');c.hot.forEach(t=>ok(A.HOT.includes(t),c.id+' wants a hot trait'))});

// cost: rules and breakdown agree
const hot=['c','l'];
eq(A.cost(['l','w'],hot,{}),0,'late + witness is free');
eq(A.cost(['c'],hot,{c:1}),2,'second vehicle costs 2');
eq(A.cost(['u'],hot,{}),1,'unchecked costs 1');
eq(A.cost(['w'],hot,{}),0,'never below zero');
eq(A.cost(['c','l','m'],hot,{c:2}),4,'stacking: vehicle third time + late');
for(let i=0;i<300;i++){const r=A.rng('b'+i);const tr=T.filter(()=>r()<.35);const used={c:Math.floor(r()*3),g:Math.floor(r()*2)};const h=[['c','g'],['l','m'],['m','g']][i%3];
 eq(Math.max(0,A.breakdown(tr,h,used).reduce((s,p)=>s+p.n,0)),A.cost(tr,h,used),'breakdown sums to cost '+tr.join(''))}

// determinism and structure
eq(A.makeCase('abc'),A.makeCase('abc'),'same seed same case');
let diffOrder=0,qTotal=0;
for(let i=0;i<300;i++){
 const cs=A.makeCase('s'+i);const qs=A.questions(cs);eq(qs.length,15,'15 questions');
 const offered=cs.scenes.flatMap(s=>s.offer);eq(new Set(offered).size,12,'no place offered twice');
 eq(qs.filter(q=>q.k==='where').length,3,'three where');eq(qs.filter(q=>q.k==='which').length,2,'two which');
 let st=A.start('s'+i,['Ada','Bo']);const r=A.rng('p'+i);
 while(!A.done(st)){
  const o0=A.options(st,0),o1=A.options(st,1);
  eq(o0.map(o=>o.i).sort(),o1.map(o=>o.i).sort(),'same answers both suspects');
  eq(o0,A.options(st,0),'options stable');
  const q=A.current(st);if(q.k!=='which'){qTotal++;if(o0.map(o=>o.i).join()!==o1.map(o=>o.i).join())diffOrder++;eq(o0.length,4,'four options');ok(new Set(o0.map(o=>o.t)).size===4,'four different answers')}
  const a=o0[Math.floor(r()*o0.length)].i,b=r()<.5?a:o1[Math.floor(r()*o1.length)].i;
  const before=st;const {state,rec}=A.answer(st,a,b);
  if(a===b){eq(rec.split,0,'match no split');ok(rec.match,'match flagged')}
  else{eq(rec.split,2,'split costs 2');
   if(q.k!=='which'){const ca=o0.find(o=>o.i===a).cost,cb=o0.find(o=>o.i===b).cost;eq(rec.cost,Math.max(ca,cb),'worse goes on file');ok(rec.keptI===(cb>ca?b:a),'kept index, ties keep the first')}}
  eq(state.sus,before.sus+rec.add,'suspicion adds up');
  if(q.k==='where'){eq(state.places[q.scene],rec.place,'place on file')}
  st=state;
 }
 // follow-ups name the place on file
 st.log.filter(l=>['how','had','wrong','who','leave'].includes(l.k)).forEach(l=>ok(l.prompt.includes(A.placeById(st.places[l.scene]).at),'follow-up asks about the place on file'));
 const S=A.statement(st);eq(S.flat().length,15,'a line per question');eq(S.flat().filter(l=>l.crack).length,st.log.filter(l=>!l.match).length,'cracks marked');
}
ok(diffOrder/qTotal>.85,'suspects see different orders most of the time ('+(diffOrder/qTotal).toFixed(2)+')');

// verdict bands
eq(A.verdict(0).rank,0,'0 released');eq(A.verdict(7).rank,0,'7 released');eq(A.verdict(8).rank,1,'8 pending');eq(A.verdict(99).rank,4,'99 charged');

// pacing: what the core verb achieves. A pair that agrees 85% of the time is mostly released; a pair that guesses is mostly held or charged.
function bot(p,seed){let st=A.start(seed);const r=A.rng('bot'+seed);
 while(!A.done(st)){const o=A.options(st,0);const m=Math.min(...o.map(x=>x.cost));const cheap=o.filter(x=>x.cost===m).sort((x,y)=>x.i-y.i)[0].i;
  const ch=()=>r()<p?cheap:o[Math.floor(r()*o.length)].i;st=A.answer(st,ch(),ch()).state}return A.verdict(st.sus).rank}
const share=(p,pred)=>{let n=0;for(let i=0;i<600;i++)if(pred(bot(p,'pace'+i)))n++;return n/600};
const good=share(.85,r=>r<=1),bad=share(0,r=>r>=3),perfect=share(1,r=>r===0);
ok(good>.7,'agreeing pair mostly released ('+good.toFixed(2)+')');ok(bad>.85,'guessing pair mostly held ('+bad.toFixed(2)+')');ok(perfect>.95,'perfect pair released ('+perfect.toFixed(2)+')');
console.log(fail?`${fail} failed`:'alibi: all passed');process.exit(fail?1:0);
