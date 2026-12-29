// Pages for somebody who has set a larger text on the phone: enlarges all text as Chrome on Android does (text-size-adjust, 135 % or --size=170) on a phone 390 px wide
// and prints the pages that now slide sideways (px wider than before) and the buttons whose words are cut or that stand past the edge.
//   node .claude/skills/free-choice/probes/large_text.mjs [--tools] [--size=170] [id ...]          about two minutes for the games, three for the tools
// Safari on an iPhone enlarges text only by its aA menu, where the whole page is laid out anew; nothing here says anything about that.
import {each, pages} from './site.mjs';
const size = (process.argv.find(a => a.startsWith('--size=')) || '=135').split('=')[1], out = [];
const look = () => {
    const bad = new Set();
    for (const e of document.querySelectorAll('button, a, input, select, [role=button]')) {
        const r = e.getBoundingClientRect();
        if (!r.width || !e.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
        let slides = false;
        for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).overflowX !== 'visible') slides = true;
        const words = (e.innerText || e.id || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 20);
        if (!slides && r.right > innerWidth + 4 && r.left < innerWidth + 200) bad.add('past the edge: ' + words);
        if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 6 && getComputedStyle(e).overflow !== 'visible') bad.add('cut: ' + words);
    }
    return {wide: document.documentElement.scrollWidth, bad: [...bad]};
};
await each(pages(), async (p, id) => {
    const before = await p.evaluate(look);
    await p.addStyleTag({content: `html, body, * { -webkit-text-size-adjust: ${size}% !important; text-size-adjust: ${size}% !important }`});
    await p.waitForTimeout(300);
    const after = await p.evaluate(look), bad = after.bad.filter(x => !before.bad.includes(x)), wider = after.wide - before.wide;
    if (wider > 8 || bad.length) out.push([wider, id, bad.slice(0, 4).join(', ')]);
}, {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
for (const [wider, id, bad] of out.sort((a, b) => b[0] - a[0])) console.log(`+${Math.max(0, wider)} px  ${id}  ${bad}`);
console.log(out.length + ' pages change');
