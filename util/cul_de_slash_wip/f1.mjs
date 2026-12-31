import {open,S} from './shot.mjs';import fs from 'fs';const l=process.argv[2]||3;const {b,p}=await open('http://localhost:8098/foes_out.html?l='+l,{viewport:{width:900,height:500}});await p.waitForFunction('window.K',{timeout:20000});
const sh=async(n,...a)=>{const d=await p.evaluate(a=>K.shot(...a),a);fs.writeFileSync(`${S}/f_${l}_${n}.jpg`,Buffer.from(d.split(',')[1],'base64'))};
await sh(0,[['sprinkler',-3,0],['vending',-1.2,0],['parcel',.6,.4],['gnome',1.6,.5],['hoover',2.8,0],['mixer',4.4,0]],.7,1.7,5.2,.7,.7,0);
await sh(1,[['garage',0,0]],1.5,2.2,9,0,1.8,0);await sh(2,[['train',0,0,{yaw:2.4,tail:Array.from({length:60},(_,k)=>[-.2*k*.8,-k*.24])}]],3,2.4,5,-.6,.6,-1.5);await sh(3,[['digger',0,0]],5,3.4,8.5,0,1.6,1.5);await sh(4,[['frame',0,0]],2.5,2.2,7.5,0,1.7,0);
await sh(5,[['garage',0,0,{st:'act',t:1,dur:9}]],-1.5,1.7,7,0,1.8,0);await b.close();
