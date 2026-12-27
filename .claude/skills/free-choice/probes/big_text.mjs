// Puts 400 KB of text (JSON, CSV, HTML, CSS or prose, by the page's name) into the first text area of every tool and prints the longest time the page stood still, in ms, worst first.
//   node .claude/skills/free-choice/probes/big_text.mjs [id ...]          under a minute
import {each, pages} from './site.mjs';
const out=[];
await each(pages('tools', /<textarea/), async (p,id)=>{
  const kind=/json/.test(id)?'json':/csv|table/.test(id)?'csv':/html/.test(id)?'html':/css/.test(id)?'css':'text';
  const run=p.evaluate(async kind=>{
    const t=[...document.querySelectorAll('textarea')].find(e=>e.checkVisibility()&&!e.readOnly); if(!t) return null;
    const N=400000, line={json:i=>`{"id":${i},"name":"Row ${i}","tags":["a","b"],"ok":true}`,csv:i=>`${i},Name ${i},"a, b",${i*1.5}`,html:i=>`<p class="c${i}">Row <b>${i}</b></p>`,css:i=>`.c${i}{color:#abc;margin:0 ${i}px}`,text:i=>`The quick brown fox no ${i} jumps over the lazy dog, again.`}[kind];
    const a=[];let n=0;for(let i=0;n<N;i++){const l=line(i);a.push(l);n+=l.length+1}
    const s=kind=='json'?'['+a.join(',\n')+']':a.join('\n');
    let worst=0,last=performance.now();const iv=setInterval(()=>{const q=performance.now();worst=Math.max(worst,q-last);last=q},20);
    t.focus();const t0=performance.now();t.value=s;t.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));t.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(r=>setTimeout(r,1500));clearInterval(iv);return [Math.round(worst),t.value.length,t.maxLength];
  },kind);
  const r=await Promise.race([run.catch(e=>['err '+e.message.slice(0,60)]),new Promise(r=>setTimeout(()=>r(['over 9000']),9000))]);
  out.push([id,kind,...(r||['no field'])]);
});
out.sort((a,b)=>(parseInt(String(b[2]).replace(/\D/g,''))||0)-(parseInt(String(a[2]).replace(/\D/g,''))||0));
console.log(out.map(o=>o.join(' ')).join('\n'));
