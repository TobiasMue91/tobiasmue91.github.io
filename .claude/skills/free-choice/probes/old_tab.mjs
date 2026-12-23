// Which pages write over what another tab has stored since, although nobody touches them any more?
//   node .claude/skills/free-choice/probes/old_tab.mjs [--tools] [id ...]
// Opens the page, clicks and presses about in it, then "puts it in the background" (headless Chromium hides no tab, so
// document.hidden is stubbed and nothing is drawn any more) and, as another tab would, stores a marked value under every
// key the page has written. Then everything the page repeats every two seconds or more is run once, and the page is closed.
// A mark that is gone was written over by the forgotten tab. A page that only saves on a click is not listed: there it
// takes a return to the old tab. About a minute and a half for each kind.
import {pages, each} from './site.mjs';

const out = {timer: [], close: []};
// Only pages that do something by themselves when they are left, or again and again, can do it. The mark is set without
// onetab.js, so pages that load it would be listed wrongly: test/onetab.mjs looks after them.
const DOES = /(pagehide|visibilitychange|beforeunload|setInterval)/;
await each(pages(undefined, {test: s => s.includes('localStorage') && DOES.test(s) && !s.includes('onetab.js')}), async (page, id, open) => {
    await page.addInitScript(() => {
        let hidden = false;
        Object.defineProperty(document, 'hidden', {get: () => hidden});
        Object.defineProperty(document, 'visibilityState', {get: () => hidden ? 'hidden' : 'visible'});
        const slow = new Set(), every = window.setInterval, raf = window.requestAnimationFrame;
        window.setInterval = (f, ms, ...a) => { if (ms >= 2000 && typeof f === 'function') slow.add(() => f(...a)); return every(f, ms, ...a); };
        window.requestAnimationFrame = f => hidden ? 0 : raf(f);
        window.__later = () => { for (const f of slow) try { f(); } catch {} };
        window.__hide = () => { hidden = true; document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); };
    });
    await open();
    // A tab of the same browser that runs nothing of the page: the 404 answer of the same server.
    const other = await page.context().newPage();
    await other.goto(new URL('/none', page.url()).href);
    await page.bringToFront();
    await page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].filter(b => b.offsetParent && /play|start|begin|new|go|deal|continue/i.test(b.textContent))[0];
        if (b) b.click();
    });
    await page.waitForTimeout(500);
    for (const [x, y] of [[640, 400], [500, 300], [760, 480], [640, 620]]) { await page.mouse.click(x, y); await page.waitForTimeout(120); }
    for (const k of ['ArrowRight', 'Space', 'ArrowUp', 'Enter']) await page.keyboard.press(k);
    await page.waitForTimeout(700);
    if (!page.url().startsWith('http')) return;
    await page.evaluate(() => window.__hide && __hide());
    await page.waitForTimeout(300);
    const marked = await other.evaluate(() => {
        const m = {};
        for (const k of Object.keys(localStorage)) {
            const v = localStorage.getItem(k);
            if (!/^\s*[{[]/.test(v)) continue;       // a save; not a best score or a switch
            m[k] = v + ' ';                          // white space after JSON changes nothing for a page that reads it
            localStorage.setItem(k, m[k]);
        }
        return m;
    });
    if (!Object.keys(marked).length) return;
    const gone = () => other.evaluate(m => Object.keys(m).filter(k => localStorage.getItem(k) !== m[k]), marked);
    await page.evaluate(() => __later());
    await page.waitForTimeout(700);
    const t = await gone();
    if (t.length) out.timer.push(`${id} (${t})`);
    await page.goto('about:blank');
    await other.waitForTimeout(200);
    const c = (await gone()).filter(k => !t.includes(k));
    if (c.length) out.close.push(`${id} (${c})`);
});
console.log(`written over while in the background: ${out.timer.length}\n  ${out.timer.sort().join('\n  ')}`);
console.log(`written over when the old tab is closed: ${out.close.length}\n  ${out.close.sort().join('\n  ')}`);
