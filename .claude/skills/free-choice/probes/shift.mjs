// What jumps on a phone while a page opens? Every script and JSON file of the site arrives 350 ms late, as on a phone line, and the browser's own count of layout shift is read (Google calls up to 0.1 good).
//   node .claude/skills/free-choice/probes/shift.mjs [--tools]               games or tools, about two minutes: run it in the background
//   node .claude/skills/free-choice/probes/shift.mjs emoji_search            with the elements that moved, "from>to" in px from the top
// Web fonts and other hosts are blocked, so what a late font moves is not seen.
import {pages, each} from './site.mjs';

const out = [];
await each(pages(), async (page, id, open) => {
    await page.setViewportSize({width: 390, height: 664});
    await page.route(u => u.hostname === '127.0.0.1' && /\.(js|json)$/.test(u.pathname), async r => { await new Promise(go => setTimeout(go, 350)); r.continue().catch(() => {}); });
    await page.addInitScript(() => {
        window.__moved = [];
        const name = n => { const e = n?.nodeType === 1 ? n : n?.parentElement; return e ? e.localName + (e.id ? '#' + e.id : e.classList.length ? '.' + e.classList[0] : '') : '?'; };
        new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) __moved.push([e.value, e.sources.slice(0, 3).map(s => `${name(s.node)} ${Math.round(s.previousRect.top)}>${Math.round(s.currentRect.top)}`).join(', ')]); }).observe({type: 'layout-shift', buffered: true});
    });
    await open(); await page.waitForTimeout(1200);
    const moved = await page.evaluate(() => __moved);
    out.push([moved.reduce((a, m) => a + m[0], 0), id, moved.sort((a, b) => b[0] - a[0]).slice(0, 2).map(m => m[1]).join(' / ')]);
});
for (const [v, id, what] of out.sort((a, b) => b[0] - a[0])) if (v > .05 || out.length < 9) console.log(v.toFixed(3), id, what);
console.log(`${out.length} pages, ${out.filter(o => o[0] > .1).length} over 0.1`);
