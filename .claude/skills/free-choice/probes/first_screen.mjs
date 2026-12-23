// Which pages show next to nothing on a phone's first screen, and where is a block of text squeezed into a strip?
// Found the EPUB Reader blank up to 980px (2026-12-23). Prints the 25 emptiest pages (share of the screen that is text, picture or
// control; board games drawn with plain boxes score low and are fine) and every squeezed block. All pages, about 75 seconds.
// Run: node .claude/skills/free-choice/probes/first_screen.mjs [id ...]
import {pages, each} from './site.mjs';
const seen=()=>{let n=0,sq=[];for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
 const own=[...e.childNodes].some(c=>c.nodeType==3&&c.data.trim());const thing=own||/^(CANVAS|IMG|BUTTON|INPUT|SELECT|TEXTAREA|VIDEO)$/.test(e.tagName);
 const w=Math.min(r.right,innerWidth)-Math.max(r.left,0),h=Math.min(r.bottom,innerHeight)-Math.max(r.top,0);if(thing&&w>4&&h>4)n+=w*h;
 if((r.width<60&&e.innerText?.trim().length>60&&r.height>200))sq.push(e.id||e.className||e.tagName)}
 return {n:Math.round(n/innerWidth/innerHeight*100),sq:sq.slice(0,2)}};
const kinds=process.argv[2]?pages():[...pages('games'),...pages('tools')];const out=[];
await each(kinds,async(page,id)=>{await page.setViewportSize({width:390,height:844});await page.waitForTimeout(500);const p=await page.evaluate(seen);out.push([p.n,id,p.sq.join(',')])});
out.sort((a,b)=>a[0]-b[0]);console.log(out.slice(0,25).map(x=>x.join(' ')).join('\n'));console.log('squeezed:',out.filter(x=>x[2]).map(x=>x[1]+' '+x[2]).join(' | '));
