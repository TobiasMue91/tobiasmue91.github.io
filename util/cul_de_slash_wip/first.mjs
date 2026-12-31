// the first half minute as a hand does it, not a bot
import {open,S} from './shot.mjs';globalThis.KEEP=1;const ph=process.argv[2]==='phone',tag=ph?'fp':'fd';
const {b,p}=await open('http://localhost:8098/game_out.html',ph?{viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1}:{viewport:{width:960,height:540}});
await p.waitForTimeout(1200);let n=0;const shot=async()=>{await p.screenshot({path:`${S}/${tag}_${n++}.png`})};await shot();
if(ph)await p.tap('#go');else await p.click('#go');await p.evaluate(()=>{window.HOLD=1});
const run=async(s,f)=>{await p.evaluate(([s,f])=>{if(f)new Function('K','V','G',f)(K,K.V,K.G);for(let k=0;k<Math.round(s*60);k++)K.frame(1/60);K.draw()},[s,f]);await p.waitForTimeout(700);await shot()};
await run(1.2);await run(2.2);await run(2.6,"V.keys.KeyW=1");await run(.35);await run(.7,"V.keys.KeyW=0");
await run(.25,"K.press('strike','L')");await run(.6,"");await run(.35,"K.press('strike','R')");await run(.9);
await run(.12,"const f=G.foes.find(f=>f.awake);window.w=0;for(let i=0;i<400&&f.st!=='wind';i++)K.frame(1/60);for(let i=0;i<60&&f.t<f.dur-.1;i++)K.frame(1/60);");await run(.2,"const f=G.foes.find(f=>f.awake);K.press('parry')");
await run(.3,"K.press('strike','D')");await run(.55,"K.press('strike','D')");await run(.1,"window.fin=()=>{const f=G.foes.find(f=>f.stand==='s1'&&G.up(f));if(!f)return;for(let i=0;i<900&&G.up(f);i++){if(!G.p.sw&&f.st!=='wind')K.press('strike','D');if(f.st==='wind'&&f.dur-f.t<.1)K.press('parry');K.frame(1/60)}};fin()");await run(.2);await run(.2);await run(.3);await run(.9);await run(2);
console.log(n,await p.evaluate(()=>JSON.stringify({done:K.G.S.done,c:K.G.S.courage,hp:K.G.p.hp,f:K.G.foes[0].hp})));await b.close();
import {execFileSync} from 'child_process';const c=ph?6:3;execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','1','-i',`${S}/${tag}_%d.png`,'-vf',`scale=${ph?300:620}:-1,tile=${c}x${Math.ceil(n/c)}`,'-frames:v','1',`${S}/first_${tag}.jpg`]);
