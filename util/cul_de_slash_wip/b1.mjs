import {open,S} from './shot.mjs';const {b,p}=await open('http://localhost:8098/bare_out.html?l='+(process.argv[2]||1));await p.waitForFunction('window.K',{timeout:20000});
await p.evaluate(()=>{window.HOLD=1;const {G,V,frame}=K;for(let i=0;i<30;i++)frame(1/60)});
const snap=async n=>{const d=await p.evaluate(()=>{K.draw();return document.querySelector('#gl').toDataURL('image/jpeg',.85)});(await import('fs')).writeFileSync(`${S}/b_${n}.jpg`,Buffer.from(d.split(',')[1],'base64'))};
await snap(0);await p.evaluate(()=>{const {G}=K;G.foes.length=0;G.add('bin',-1.6,2.6,{yaw:3});G.add('hose',1.2,1.6,{yaw:3});G.add('mower',-.2,-2,{yaw:2.4});for(let i=0;i<4;i++)K.frame(1/60)});await snap(1);
for(let k=0;k<6;k++){await p.evaluate(k=>{const {G}=K;if(k===0){G.foes.forEach(f=>f.cool=9);K.press('strike','L')}for(let i=0;i<4;i++)K.frame(1/60)},k);await snap(2+k)}
await b.close();
