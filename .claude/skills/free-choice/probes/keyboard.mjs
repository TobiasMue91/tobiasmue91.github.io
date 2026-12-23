// Can a board or card game be played without a mouse? Tabs through the first screen, then tries the arrows, Enter and
// Space, and says what took the focus and whether the picture changed. A game that lists no board part and changes
// nothing needs a look by hand: some wait behind a start button, which --press=<css> clicks first.
//   node .claude/skills/free-choice/probes/keyboard.mjs [--press=#start] id ...
import {pages, each} from './site.mjs';

const press = (process.argv.find(a => a.startsWith('--press=')) || '').slice(8);
const out = [];
await each(pages(), async (page, id) => {
    page.setDefaultTimeout(2500);
    if (press) await page.click(press).catch(() => {});
    await page.waitForTimeout(600);
    const seen = [];
    for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Tab');
        const at = await page.evaluate(() => { const e = document.activeElement; return !e || e === document.body ? '' : (e.getAttribute('aria-label') || e.innerText || e.id || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 24); });
        if (at && !seen.includes(at)) seen.push(at); else if (!at && seen.length) break;
    }
    await page.evaluate(() => document.activeElement?.blur());
    const shot = async () => (await page.screenshot({animations: 'disabled'})).toString('base64');
    const a = await shot(), still = a === await shot(), hits = [];
    let was = a;
    for (const k of ['ArrowRight', 'ArrowDown', 'Enter', ' ']) { await page.keyboard.press(k); await page.waitForTimeout(250); const now = await shot(); if (now !== was) hits.push(k === ' ' ? 'Space' : k); was = now; }
    out.push(`${id}: Tab -> ${seen.join(' | ') || 'nothing'}\n    keys that change the picture: ${still ? hits.join(', ') || 'none' : 'cannot tell, it moves by itself'}`);
});
console.log(out.sort().join('\n'));
