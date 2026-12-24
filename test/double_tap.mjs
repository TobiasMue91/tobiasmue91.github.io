// Two quick taps on a button do not zoom the page on an iPhone.
//   node test/double_tap.mjs [--tools] [id ...]        about 30 seconds; needs Playwright's Chromium, no server
//
// WebKit takes a double tap for zoom wherever touch-action allows it. related.js forbids it for buttons (a rule without weight, first in the head),
// the games without that file have the line in their own CSS. Promise: no button on the first screen of a game leaves a double tap to the browser;
// where a page resets its buttons (all: unset) it has to say touch-action: manipulation itself. Not promised: tools (--tools lists them and never fails), buttons a
// game shows later, and what a real phone does, which cannot be seen here.
import {pages, each} from '../.claude/skills/free-choice/probes/site.mjs';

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
console.log(hit.length ? `${hit.length} pages leave a double tap on a button to the browser: ${hit.sort().join(', ')}` : 'ok');
process.exit(hit.length && !process.argv.includes('--tools') ? 1 : 0);
