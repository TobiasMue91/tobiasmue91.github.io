// Run npm run test:hummingbird. Node only. Check pitch, range, replay,
// orchestration and one flower per held note at different frame rates.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../games/hummingbird.html',import.meta.url),'utf8');
const {song,credit,pitch}=Function(html.split('<script id="core">')[1].split('</script>')[0]+';return Music')();
for(const rate of [44100,48000,96000]){
  const buf=new Float32Array(rate>64000?4096:2048);
  assert.equal(pitch(buf,rate),null);
  for(const f of [75,100,147,220,440,880,1450]){
    for(let i=0;i<buf.length;i++){
      const t=2*Math.PI*f*i/rate;
      buf[i]=.18*Math.sin(t)+.09*Math.sin(2*t+.2)+.04*Math.sin(3*t);
    }
    assert.ok(Math.abs(pitch(buf,rate)-(69+12*Math.log2(f/440)))<.05);
  }
}
let hits=0, misses=0;
for(let level=0;level<7;level++){
  const tunes=new Set();
  for(let seed=1;seed<=200;seed++){
    const span=[2,3.8,7,9,14][seed%5];
    const notes=song(seed,level,45,45+span);
    assert.deepEqual(notes,song(seed,level,45,45+span));
    assert.equal(notes.length,16);
    assert.equal(notes.filter(n=>n.solo).length,Math.max(0,level-3)*2);
    assert.equal(notes.filter(n=>n.guide).length,level<2?16:level<4?8:0);
    tunes.add(JSON.stringify(notes));
    for(const n of notes){
      assert.ok(n.pitch>=45 && n.pitch<=45+span);
      for(const fps of [20,60]){
        for(const error of [0,2,Infinity]){
          const run={flowers:0,streak:0,longest:0};
          const note={held:0};
          for(let t=0;t<n.length*(1.85-level*.085)*.8;t+=1/fps)
            credit(run,note,1/fps,error,1);
          assert.equal(run.flowers,error===0?1:0);
          hits+=run.flowers;
          misses+=1-run.flowers;
        }
      }
    }
  }
  console.log(level+1,tunes.size,'distinct arrangements');
}
console.log(hits,'in tune,',misses,'off pitch or silent');
