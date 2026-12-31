import {open} from './shot.mjs';globalThis.KEEP=1;const ph=process.argv[2]==='phone';
const {b,p}=await open('http://localhost:8099/games/cul_de_slash.html',ph?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:960,height:540}});const er=[];p.on('pageerror',e=>er.push(e.message));
await p.waitForTimeout(1500);if(ph)await p.tap('#go');else await p.click('#go');await p.waitForTimeout(800);
const st=()=>p.evaluate(()=>{const G=K.G,f=G.foes.find(f=>f.k==='garage');return JSON.stringify({scr:K.V.scr,x:+G.p.x.toFixed(1),z:+G.p.z.toFixed(1),c:G.S.courage,im:G.S.im,garage:f&&f.hp})});
await p.evaluate(()=>{const G=K.G;G.S.im=2;G.S.courage=7;G.p.x=-40;G.p.z=24;const f=G.foes.find(f=>f.k==='garage');f.hp=200});await p.waitForTimeout(700);console.log(ph?'phone':'desk','before',await st());
await p.evaluate(()=>dispatchEvent(new Event('pagehide')));await p.reload();await p.waitForTimeout(1500);console.log('after ',await st(),await p.textContent('#go'));if(ph)await p.tap('#go');else await p.click('#go');await p.waitForTimeout(700);console.log('on    ',await st(),'errors',er.length,er[0]||'');await b.close();
