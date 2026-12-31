// every weapon through one swing: node sw.mjs <d|phone> dirs
import {open,S} from './shot.mjs';import {execFileSync} from 'child_process';globalThis.KEEP=1;const ph=process.argv[2]==='phone';
const {b,p}=await open('http://localhost:8098/game_out.html',ph?{viewport:{width:195,height:422}}:{viewport:{width:480,height:270}});await p.waitForTimeout(900);let n=0;
for(const [w,o,d] of [['sword','lid','D'],['pin','torch','L'],['umb','glove','T'],['broom','','D'],['beater','lid','R'],['sign','lid','D']]){await p.evaluate(([w,o])=>{window.HOLD=1;const G=K.G;G.fresh=false;G.S.im=3;G.S.own[w]=1;if(o)G.S.own[o]=1;G.S.w=[w,''];G.S.cur=0;G.S.off=o;G.refit();if(K.V.scr==='title')K.play();K.gearUp();G.p.x=0;G.p.z=20;for(let i=0;i<60;i++)K.frame(1/60)},[w,o]);
for(let k=0;k<6;k++){await p.evaluate(([k,d])=>{if(k===1)K.press('strike',d);if(k===5){for(let i=0;i<50;i++)K.frame(1/60);K.press('parry')}for(let i=0;i<(k?6:1);i++)K.frame(1/60);K.draw()},[k,d]);await p.screenshot({path:`${S}/sw_${n++}.png`})}}
await b.close();execFileSync('ffmpeg',['-loglevel','error','-y','-i',`${S}/sw_%d.png`,'-vf',ph?'tile=12x3':'scale=310:-1,tile=6x6','-frames:v','1',`${S}/sw_${process.argv[2]}.jpg`]);
