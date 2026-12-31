// A person at the controls: sees late, aims roughly, knows some of the rules, turns at a finite speed. WHO sets how good they are.
export const WHO={masher:{mash:1},newcomer:{re:.36,ans:.42,know:.35,tap:.56},normal:{re:.28,ans:.68,know:.72,tap:.46},good:{re:.2,ans:.92,know:.96,tap:.41}};
export function brain(X,g,who,B=WHO[who]){const {KIND,yawTo,wrap,hyp,WEAPONS,NODES,HILL}=X,r=g.rnd,M={tap:0,plan:null,hold:0,sw:0,side:1,kn:{}};const OPP={L:'R',R:'L'};
 return (dt,goal)=>{const p=g.p,i={yaw:p.yaw,mx:0,my:0},has=k=>g.has(k),turn=(a,v=7)=>{i.yaw=p.yaw+Math.max(-v*dt,Math.min(v*dt,wrap(a-p.yaw)))};
  const move=(x,z,b=0)=>{const a=yawTo(x-p.x,z-p.z)-i.yaw+b;i.mx=-Math.sin(a);i.my=Math.cos(a)};
  const L=g.foes.filter(f=>g.up(f)&&f.awake&&!f.real&&!KIND[f.k].straw&&g.dist(f)<18);if(!L.length){M.f=null;return null}
  const w=f=>g.dist(f)-(f.st==='stun'?3:0)-(f.k==='alarm'&&B.know>.5?6:0)+(f.k==='sprinkler'?1:0);L.sort((a,b)=>w(a)-w(b));let f=L[0];if(M.f&&g.up(M.f)&&w(M.f)<w(f)+1.2)f=M.f;M.f=f;const K=KIND[f.k];
  let tx=f.x,tz=f.z;const sp=K.spots?K.spots(f):null;if(sp&&sp.length){let b=null,bd=99;for(const s of sp){const q=hyp(s.x-p.x,s.z-p.z)-(B.mash?0:(s.tip||s.face||s.belly?5:0)+(f.k==='train'&&s.car===K.cars(f)-1?6:0)+(f.k==='frame'&&s.leg===f.leg?4:0));if(q<bd){bd=q;b=s}}tx=b.x;tz=b.z}
  const d=hyp(tx-p.x,tz-p.z)-(sp?.6:0),R=g.W.reach;
  if(B.mash){turn(yawTo(tx-p.x,tz-p.z));i.my=d>R*.75?1:0;if(!p.sw&&d<R+.5){i.strike=p.flip=OPP[p.flip]}return i}
  // an answer to whoever is about to strike
  const T=L.filter(o=>(o.st==='wind'||o.st==='act')&&o.k!=='sprinkler').sort((a,b)=>g.dist(a)-g.dist(b))[0];
  for(const o of L)if(o.st!=='wind'&&o.st!=='act')o.plan=undefined;
  let face=yawTo(tx-p.x,tz-p.z),busy=false;
  if(T&&T.plan===undefined&&T.st==='wind'){const near=g.dist(T)<KIND[T.k].reach+1.2;const q=r();T.plan=!near?'done':q<B.ans?(T.k==='mower'?(r()<.45?'parry':'step'):T.k==='hoover'?'flee':T.k==='garage'?'garage':T.k==='mixer'?'walk':T.k==='vending'?'bat':T.k==='giant'?(T.move==='clock'||T.move==='gust'||T.move==='breath'?'step':'parry'):T.k==='digger'&&T.move!=='dig'?'parry':(has('towel')||has('past')&&!has('counter')||has('shade.a')||has('ghost')||has('gust'))&&r()<.6||has('helmet')&&r()<.5?'step':r()<.65?'parry':'step'):'none';T.err=(r()-.5)*(B.re-.12)*.9}
  const lead=.1;
  if(T&&T.plan&&T.plan!=='none'&&T.plan!=='done'&&T.st!=='idle'){const hitAt=T.k==='hose'?T.dur+.05:T.k==='bin'?T.dur+.08:T.k==='parcel'?T.dur+.12:T.k==='digger'||T.k==='giant'?T.dur+.13:T.k==='frame'?T.dur:T.dur+.1;const tt=(T.st==='act'?(T.k==='giant'||T.k==='digger'?T.dur:KIND[T.k].wind)+T.t:T.t);let now=tt>=hitAt-lead+T.err;busy=T.t>B.re||T.st==='act';
   if(T.k==='mower')now=T.st==='act'&&g.dist(T)<2.3+T.err*6;if(T.k==='train')now=T.st==='act'&&g.dist(T)<2.3+T.err*6;
   if(T.plan==='parry'||T.plan==='step'){if(busy)face=yawTo(T.x-p.x,T.z-p.z);if(T.k==='giant'&&T.move==='clock'){const at=yawTo(p.x-HILL.x,p.z-HILL.z);now=T.st==='act'&&Math.abs(wrap(at-(T.a0+T.t*2.5)))<.45+T.err;face=yawTo(HILL.x-p.x,HILL.z-p.z)}if(T.k==='digger'&&T.move!=='dig'&&T.st==='act'){const at=yawTo(p.x-T.x,p.z-T.z);const q=wrap(at-(T.arm??T.yaw+3)),v=T.move==='turn'?6.6:3.2;now=T.arm!==undefined&&q>-.3&&q<.35+v*(.1-T.err*.6)}
    if(now){if(T.plan==='parry')i.parry=1;else{i.step=1;const into=has('helmet')&&T.k!=='mower'||has('cloth')&&T.k!=='mower'||T.k==='giant'&&T.move==='breath';i.mx=into?0:M.side;i.my=into?1:.2;M.side=-M.side}T.plan='done'}else if(busy&&T.k!=='mower'){}}
   if(T.plan==='flee'&&T.t>B.re){turn(yawTo(T.x-p.x,T.z-p.z));const q=has('kick')&&g.props.find(q=>!q.gone&&hyp(q.x-p.x,q.z-p.z)<4);if(g.dist(T)<8&&!q){i.my=-1;i.mx=.5}else if(q){move(q.x,q.z);if(hyp(q.x-p.x,q.z-p.z)<1.4)i.step=1}if(g.t>M.tap&&g.dist(T)<R+KIND.hoover.r&&r()<.7){}else return i}
   if(T.plan==='walk'&&T.st==='act'){i.mx=M.side}
   if(T.plan==='garage'){if(T.st==='act'&&T.t>3.02+T.err){i.parry=1;T.plan='done'}else if(T.st==='act'&&T.t<2.7&&p.x>T.x+4.2+(r()<.1?1:0)){}}
  }
  if(has('wall')&&T&&T.k!=='mower'&&g.dist(T)<KIND[T.k].reach+1&&T.t>B.re){i.hold2=1;if(g.t-p.parT>1.1&&T.st==='wind')i.parry=1}
  // things in the air
  const s=g.shots.find(s=>!s.own&&s.k==='can'&&hyp(s.x-p.x,s.z-p.z)<4.2);if(s){const sd=hyp(s.x-p.x,s.z-p.z);s.pl??=r()<B.ans?(has('back')||has('glove')?'parry':'bat'):'no';s.er??=(r()-.5)*(B.re)*8;if(s.pl!=='no'){face=yawTo(s.x-p.x,s.z-p.z);if(s.pl==='bat'&&!p.sw&&sd<g.W.t*g.W.at*8.5+1.4+s.er){i.strike=g.W.thrust?'T':'L';s.pl='no'}if(s.pl==='parry'&&sd<1.5+s.er*.4){i.parry=1;s.pl='no'}}}
  const mud=g.shots.find(s=>s.k==='mud'&&!s.dead);if(mud&&hyp(mud.x1-p.x,mud.z1-p.z)<1.3&&B.know>r()*1.2){i.mx=M.side;i.my=0}
  const jet=L.find(o=>o.k==='sprinkler'&&g.dist(o)<5&&o.duck<.5);if(jet){const at=yawTo(p.x-jet.x,p.z-jet.z);for(let k=0;k<3;k++){const q=wrap(at-(jet.a+k*2.094))*jet.sp;if(q>0&&q<.42&&jet.pl!==k){jet.pl=k;if(r()<B.ans){if(r()<.6)i.parry=1;else i.step=1,i.mx=1}}}}
  turn(face);
  const an=Math.abs(wrap(face-p.yaw));
  // where to stand
  if(!i.step&&!i.mx){let gx=tx,gz=tz,b=0;const kn=B.know>.5;if(f.k==='mower'&&f.st!=='stun'&&f.st!=='wind'&&kn&&Math.abs(g.off(f))<1.3&&d<4)b=.95*M.side;if(f.k==='vending'&&!f.lost.glass&&kn&&d<3&&Math.abs(g.off(f))<1.3)b=1.2;if(f.k==='digger'&&kn&&f.st==='idle'&&Math.abs(g.off(f))<2)b=1.1;
   if(f.k==='garage'){if(f.st==='act'&&f.t<2.4){if(p.x>f.x+3.6)move(gx,gz);else if(p.x<f.x+3.1)i.my=-1}else if(f.st==='stun'||f.st==='rec'){if(d>R*.7)move(gx,gz)}else if(p.x<f.x+4)i.my=-.8}
   else if(f.k==='giant'&&f.ph===0&&!f.tip){const D=hyp(p.x-HILL.x,p.z-HILL.z);if(D>9)move(HILL.x,HILL.z);else if(D<6)move(HILL.x,HILL.z,Math.PI)}
   else if(f.k==='giant'&&f.ph===1&&!p.climb){move(HILL.x,HILL.z)}
   else if(f.k==='giant'&&f.ph===1){const a=yawTo(HILL.x-p.x,HILL.z-p.z);turn(a);i.mx=1;i.my=.2;if(f.st==='wind'&&f.t>.8+(f.err||0)&&Math.abs(wrap(p.ang-f.dir))<1.2&&!f.did){f.did=1;if(r()<B.ans)i.step=1}if(f.st!=='wind')f.did=0;return i}
   else if(d>R*.78||b)move(gx,gz,b);else if(d<.5)i.my=-.5}
  if(has('shade')&&M.wait===undefined&&r()<.012*B.know)M.wait=g.t+.8;if(M.wait){if(g.t<M.wait&&!T){i.mx=i.my=0;return i}M.wait=undefined}
  // the strike
  const G=g.S;if(G.w[1]&&(has('change')||has('sock'))&&g.t>M.sw&&d<R+1&&!p.sw){i.swap=1;M.sw=g.t+(has('sock')?1.3:3.2)}
  if(d<R+.1&&an<.7&&g.t-p.parT>.24&&g.t>M.tap&&!p.sw&&!i.strike&&!busyNow(T,p,g)){const kn=r()<B.know;let dir=M.last==='L'?'R':'L';if(has('sign.b')&&M.last)dir=M.last;if(!kn)dir=r()<.5?'L':'R';else{if(f.k==='bin'&&!f.lost.lid&&f.st!=='stun')dir=Math.abs(g.off(f))<1.2?'D':dir;else if(f.k==='mixer'||f.k==='giant'&&f.ph===2)dir=f.last?'D':f.st==='stun'?dir:f.spin;else if(f.guard&&f.st!=='stun')dir=OPP[f.guard];else if(has('flow')&&p.seq.length&&p.seq[p.seq.length-1]===dir)dir='D';if(f.k==='sprinkler'&&f.duck>.4)dir=null;if((has('split')&&L.filter(o=>o!==f&&hyp(o.x-f.x,o.z-f.z)<2.6).length)&&r()<.5)dir='D';if(f.k==='garage'&&!['act','stun','rec'].includes(f.st))dir=null;if(f.k==='frame'&&f.st!=='stun'&&f.st!=='rec'&&!f.lost.leg2)dir=null}
   if(dir){const near=L.filter(o=>g.dist(o)<R+1).length;if((has('whirl')&&near>1&&r()<.5)){i.release=1}else i.strike=M.last=dir;M.tap=g.t+B.tap*(.8+r()*.45)*Math.max(.75,g.W.t/.4)*(has('storm')?1-.06*Math.min(6,p.stormN||0):1)}}
  else if(has('lunge')&&d>R&&d<R+2.4&&!p.sw&&g.t>M.tap&&an<.4&&f.guard!=='T'&&!(f.k==='bin'&&!f.lost.lid)){i.strike='T';M.tap=g.t+B.tap}
  else if(d>R+1&&d<12&&!p.sw&&g.t>M.tap&&an<.4){if(has('leap')&&d<5.6){i.release=1;M.tap=g.t+1}else if(has('throw')&&!T){i.strike='T';M.tap=g.t+1.1}else if(has('kick')&&!T){const q=g.props.find(q=>!q.gone&&!q.own&&hyp(q.x-p.x,q.z-p.z)<1.5);if(q&&r()<.03){i.step=1;i.mx=0;i.my=1}}}
  if(has('lid.b')&&!T&&!p.lidOut&&r()<.02)i.parry=1;if(has('torch.a')&&!(p.flash>g.t-7)&&d<5&&r()<.05)i.parry=1;
  if((has('helmet')||has('cloth'))&&!T&&d>.8&&d<2.4&&f.st==='idle'&&!KIND[f.k].great&&g.t-p.step>1.3&&r()<.03*B.know*3){i.step=1;i.mx=0;i.my=1}
  return i}}
const busyNow=(T,p,g)=>T&&T.plan&&T.plan!=='none'&&T.plan!=='done'&&T.plan!=='walk'&&T.plan!=='flee'&&T.plan!=='garage'&&T.t>(T.st==='act'?0:T.dur-.32);
