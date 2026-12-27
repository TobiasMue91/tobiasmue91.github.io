// Can somebody who uses the keyboard see where they are? Tabs through the first nine stops of a page and names those that look exactly the same with the focus as without
// (outline, border, shadow, colours of the element, its parent and its neighbour, ::before and ::after included).
//   node .claude/skills/free-choice/probes/focus_seen.mjs --tools            about two minutes for all tools: run it in the background
//   node .claude/skills/free-choice/probes/focus_seen.mjs drawing_for_kids
// A named stop needs a look by hand: a text field may show only its cursor, which is hidden here, and a mark may be drawn further away than the neighbour.
// `<related-pages>` is left out: its marks are in a shadow root and are there.
import {pages, each} from './site.mjs';

const out = [];
await each(pages(), async (page, id) => {
    await page.addStyleTag({content: '*{transition:none!important;caret-color:transparent!important}'});
    const bad = new Set();
    for (let i = 0; i < 9; i++) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => {
            const e = document.activeElement; if (!e || e === document.body) return null;
            const P = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'borderTopColor', 'borderBottomColor', 'backgroundColor', 'color', 'textDecorationLine', 'transform', 'filter', 'backgroundImage', 'opacity'];
            const near = [e, e.parentElement, e.nextElementSibling].filter(Boolean), look = () => JSON.stringify(near.map(x => ['', '::before', '::after'].map(q => { const s = getComputedStyle(x, q || null); return P.map(k => s[k]); })));
            const name = e.localName + (e.id ? '#' + e.id : '') + ' ' + (e.innerText || e.getAttribute('aria-label') || e.type || '').trim().slice(0, 18), on = look();
            e.blur(); const off = look(); e.focus({focusVisible: true});
            return {name, same: on === off};
        });
        if (!stop) break;
        if (stop.same && !stop.name.startsWith('related-pages')) bad.add(stop.name);
    }
    if (bad.size) out.push([bad.size, id, [...bad].join(' | ')]);
});
for (const [n, id, what] of out.sort((a, b) => b[0] - a[0])) console.log(n, id, what);
console.log(`${out.length} pages with a stop that shows nothing`);
