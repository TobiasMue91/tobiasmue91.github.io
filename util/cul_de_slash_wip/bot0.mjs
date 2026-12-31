import fs from 'fs';import vm from 'vm';
const c={Math,console};vm.createContext(c);vm.runInContext(fs.readFileSync(new URL('core0.js',import.meta.url),'utf8')+';this.X={Game,KIND,yawTo,wrap,hyp}',c);const {Game,KIND,yawTo,wrap,hyp}=c.X;
// a person: reacts late, answers rightly with some chance, turns at a finite speed. `know`: aims the direction and gets behind
const WHO={masher:{},newcomer:{re:.34,ans:.5,know:.35,tap:.52},normal:{re:.27,ans:.72,know:.7,tap:.45},good:{re:.2,ans:.93,know:.95,tap:.41}};
function run(who,group,seed){const g=new Game(seed),B=WHO[who],r=g.rnd;g.bounds=[-8,8,-9,9];g.p.z=5;group.forEach((k,i)=>g.add(k,-3+i*3,-3));let plan=null,seen=new Map(),tap=0,downs=0;const dt=1/60;let hearts=0;
 while(g.t<240){const p=g.p,i={yaw:p.yaw,mx:0,my:0};const L=g.foes.filter(f=>f.st!=='down');if(!L.length)return{t:g.t,downs,c:g.count};
  if(p.hp<=0){downs++;p.hp=6;p.x=0;p.z=7;g.t+=12;g.foes.forEach(f=>{if(f.st!=='down')f.st='idle'})}
  L.sort((a,b)=>(g.dist(a)-(a.st==='stun'?3:0))-(g.dist(b)-(b.st==='stun'?3:0)));let f=L[0];const w=L.find(f=>f.st==='wind'||f.st==='act');
  if(who!=='masher'&&w&&g.dist(w)<KIND[w.k].reach+1)f=w;
  i.yaw=p.yaw+Math.max(-7*dt,Math.min(7*dt,wrap(yawTo(f.x-p.x,f.z-p.z)-p.yaw)));const d=g.dist(f);
  if(who==='masher'){i.my=d>1.6?1:0;if(!p.sw&&d<2.6){i.strike=p.flip=p.flip==='L'?'R':'L'}g.step(dt,i);g.ev.length=0;continue}
  if(w&&!seen.has(w.id+':'+w.cyc)){} 
  if(w&&w.st==='wind'&&w.plan===undefined){w.plan=r()<B.ans?(w.k==='mower'?'step':r()<.6||w.k==='hose'?'parry':'step'):'none';w.when=w.dur+(w.k==='hose'?.06:w.k==='mower'?.25:.1)-.11+(r()-.5)*(B.re-.12)}
  for(const o of g.foes)if(o.st!=='wind'&&o.st!=='act')o.plan=undefined;
  let busy=false;if(w&&w.plan&&w.plan!=='none'&&w.plan!=='done'){const tt=(w.st==='act'?w.dur:0)+w.t;if(w.t>B.re||w.st==='act')busy=tt>w.when-.3;const hit=w.k==='mower'?w.st==='act'&&g.dist(w)<2.6:tt>=w.when;if(hit){if(w.plan==='parry')i.parry=1;else{i.step=1;i.mx=r()<.5?1:-1}w.plan='done'}}
  if(!busy){let my=d>1.75?1:0,mx=0;if(f.k==='mower'&&f.st!=='stun'&&r.call,Math.abs(g.off(f))<1.2&&f.k==='mower'&&B.know>.5){mx=.8}if(f.k==='bin'&&0)mx=1;i.my=my;i.mx=mx;
   if(d<2.4&&g.t>tap&&!p.sw){const kn=r()<B.know;let dir=r()<.5?'L':'R';if(kn){if(f.k==='bin'&&!f.lost.lid)dir='D';else if(f.guard)dir=f.guard==='L'?'R':'L'}i.strike=dir;tap=g.t+B.tap*(.85+r()*.4)}}
  g.step(dt,i);g.ev.length=0}
 return{t:240,downs,c:g.count}}
const G=[['bin'],['hose'],['mower'],['bin','bin'],['bin','hose'],['hose','mower'],['bin','bin','hose','mower']];
for(const q of G){let s=q.join('+').padEnd(26);for(const who in WHO){let t=0,d=0,n=60;for(let k=0;k<n;k++){const r=run(who,q,k*77+5);t+=r.t;d+=r.downs}s+=who+' '+(t/n).toFixed(1).padStart(6)+'s '+(d/n).toFixed(2)+'x | '}console.log(s)}
const r=run('normal',G[6],9);console.log(JSON.stringify(r.c));
