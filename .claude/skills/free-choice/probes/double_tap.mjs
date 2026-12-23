// Which games have buttons on their first phone screen that leave a double tap to the browser (touch-action: auto)? An iPhone may zoom then.
//   node .claude/skills/free-choice/probes/double_tap.mjs [--tools] [id ...]
// First screens only, about 35 seconds. Whether a phone really zooms cannot be seen here. Chromium only, no server.
import {pages, each} from './site.mjs';

const hit = [];
await each(pages(), async (page, id) => {
    await page.setViewportSize({width: 390, height: 780});
    const [free, all] = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('button, [role=button]')].filter(b => b.getBoundingClientRect().width > 5);
        const free = b => { for (let e = b; e; e = e.parentElement) if (getComputedStyle(e).touchAction !== 'auto') return false; return true; };
        return [buttons.filter(free).length, buttons.length];
    });
    if (free) hit.push(`${id} ${free}/${all}`);
});
console.log(`${hit.length} pages: ${hit.sort().join(', ')}`);
