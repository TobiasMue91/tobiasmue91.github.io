// Rewrites the crawlable "About / all animals" section of tools/animal_size_comparison.html
// from the page's own animals array. Run after changing the data: node util/animal_size/about.mjs
import fs from 'fs';
const p='tools/animal_size_comparison.html'; let s=fs.readFileSync(p,'utf8');
const a0=s.indexOf('const animals = ['), a1=s.indexOf('animals.forEach(function(a){');
const animals=new Function(s.slice(a0,a1)+';return [animals,speciesOf]')();
const [list,sp]=animals;
const real=list.filter(a=>a.status!=='mythical');
const m=v=>v>=1?v.toFixed(v>=10?0:1)+' m':(v*100>=1?(v*100).toFixed(v*100>=10?0:1)+' cm':(v*1000).toFixed(1)+' mm');
const kg=w=>w>=1000?(w/1000).toFixed(w>=10000?0:1)+' t':w>=1?w.toFixed(w>=10?0:1)+' kg':w>=0.001?(w*1000).toFixed(w>=0.01?0:1)+' g':(w*1e6).toFixed(1)+' mg';
const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const byLen=[...real].sort((x,y)=>Math.max(y.height,y.length)-Math.max(x.height,x.length));
const human=list.find(a=>a.name==='Human');
const whale=list.find(a=>a.name==='Blue Whale'), ele=list.find(a=>a.name==='African Elephant'), gir=list.find(a=>a.name==='Giraffe');
const rows=byLen.map(a=>`<tr><td>${a.emoji} ${esc(a.name)}${sp[a.name]?` <i>(${esc(sp[a.name])})</i>`:''}${a.status==='extinct'?' — extinct':''}</td><td>${m(a.height)}</td><td>${m(a.length)}</td><td>${kg(a.weight)}</td></tr>`).join('\n');
const html=`    <section class="about" aria-labelledby="aboutTitle">
        <h2 id="aboutTitle">How big are animals really? The true size of animals compared to a human</h2>
        <p>This animal size comparison tool draws every animal you pick on one shared ruler, at true scale, next to a ${m(human.height)} human for reference. Pick up to four animals from ${list.length} species, switch between height and length, metric and imperial, and copy the link to share exactly that comparison. The size game above turns the same data into a quiz.</p>
        <h3>How are the sizes measured?</h3>
        <p>Height (↕) is shoulder height for most four-legged animals and full standing height for people, apes, birds standing upright and long-necked animals like the giraffe. Length (↔) is body length, usually without the tail. Figures are typical adults; individuals vary a lot. Extinct animals use published estimates; the mythical creatures are invented and kept out of the game.</p>
        <h3>How big is a blue whale compared to a human?</h3>
        <p>A blue whale is about ${m(whale.length)} long and weighs around ${kg(whale.weight)} — roughly ${Math.round(whale.length/human.height)} people lying head to toe, and as heavy as about ${Math.round(whale.weight/ele.weight)} African elephants.</p>
        <h3>What is the tallest animal?</h3>
        <p>The giraffe, at up to ${m(gir.height)}, is the tallest living animal — about ${(gir.height/human.height).toFixed(1)} times a human. The African elephant (${m(ele.height)} at the shoulder, ${kg(ele.weight)}) is the largest land animal.</p>
        <h3>All ${real.length} animals by size</h3>
        <div class="tbl"><table><thead><tr><th>Animal</th><th>Height</th><th>Length</th><th>Weight</th></tr></thead><tbody>
${rows}
        </tbody></table></div>
    </section>`;
s=s.replace(/<!--ABOUT-->|    <section class="about"[\s\S]*?<\/section>/, () => html);
if(!s.includes('<!--about-gen')) s=s.replace('    <section class="about"','    <!--about-gen: util/animal_size/about.mjs-->\n    <section class="about"');
fs.writeFileSync(p,s);
