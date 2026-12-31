// the whole first summer inside the page: a bot walks and fights by the rules, and every event goes through the eyes, ears and signs of the real game
import {open,S} from './shot.mjs';import {readFileSync} from 'fs';globalThis.KEEP=1;
const [,,who='normal',build='fencer',seed='3']=process.argv;const rd=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const {b,p}=await open('http://localhost:8098/game_out.html',{viewport:{width:480,height:270}});
let bot=rd('bot.mjs').replaceAll('export ',''),run=rd('run.mjs').replace(/^import.*$/gm,'').replaceAll('export ','').split("if(process.argv")[0];
// the import lines carry declarations too
run=run.replace(/^/,'const {KIND,NODES,ARTS,WEAPONS,GEAR,BUILDS,HILL,yawTo,wrap,hyp}=X;');
const src=bot+'\n'+run+'\nreturn play';const t0=Date.now();
const out=await p.evaluate(({src,who,build,seed})=>{window.HOLD=1;K.play();K.V.auto=1;let n=0,errs={},ev={};class G2{constructor(){const g=K.G,o=g.step.bind(g);g.step=(dt,i)=>{o(dt,i);const L=g.ev.slice();for(const e of L){ev[e.k]=(ev[e.k]||0)+1;if(!K.ON[e.k])errs['none '+e.k]=1;else try{K.ON[e.k](e)}catch(x){errs[e.k+' '+x.message]=(x.stack||'').split('\n')[1]}}if(++n%8===0){K.V.yaw=g.p.yaw;try{K.frame(8/60)}catch(x){errs['F '+x.message]=(x.stack||'').split('\n')[1]}}if(n%9000===0)K.draw()};return g}}
 const X=Object.assign({},K,{Game:G2});const play=new Function('X','Game',src)(X,G2);const R=play(who,+seed,build,{cpu:170000});return JSON.stringify({end:!!R.end,min:R.min,n,errs,ev,geo:K.gl.info.memory.geometries,views:K.V.views.size})},{src,who,build,seed}).catch(e=>'EV '+e.message.slice(0,900));
console.log(build,((Date.now()-t0)/1000|0)+'s',out);await p.evaluate(()=>{K.draw()});await p.screenshot({path:`${S}/whole_${build}.png`});await b.close();
