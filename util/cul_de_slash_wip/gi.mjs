import {X} from './load.mjs';import {brain,WHO} from './bot.mjs';import {play} from './run.mjs';
// replays seed 6 then watches the giant
const O=X.Game.prototype.step;let c={},on=0,last=0;X.Game.prototype.step=function(dt,i){const f=this.foes.find(f=>f.k==='giant');O.call(this,dt,i);if(this.p.top&&f&&f.ph===2){if(this.t>last+4){last=this.t;console.log(this.t.toFixed(0),'hp',f.hp.toFixed(1),f.st,f.move,'last',f.last,'me',this.p.hp.toFixed(1),(this.p.x).toFixed(1),(this.p.z-X.HILL.z).toFixed(1),JSON.stringify(c));c={}}for(const e of this.ev)if(['hit','clank','guard','hurt','swing','parry','step'].includes(e.k))c[e.k+(e.f?'':'')+(e.h?e.h.dir:'')]=(c[e.k+(e.h?e.h.dir:'')]||0)+1}};
play('newcomer',6,'acrobat',{limit:52*60});
