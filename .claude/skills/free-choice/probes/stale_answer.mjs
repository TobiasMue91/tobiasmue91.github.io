// Which tools go on showing the last answer when the next input cannot be read?
//   node .claude/skills/free-choice/probes/stale_answer.mjs [--tools] [id ...]
// Every visible text or number field in turn: something valid, then nonsense (or nothing), and the text of the page before and after.
// Prints the pages whose text did not change at all. A page with a button to press, or that has no answer, is listed as well: look by hand.
import {pages, each} from './site.mjs';

const said = page => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ') + [...document.querySelectorAll('output,input[readonly],textarea[readonly]')].map(e => e.value).join('|'));
const out = {};
await each(pages('tools'), async (page, id, open) => {
    const count = await page.locator('input[type=text]:visible,input[type=number]:visible,input:not([type]):visible,textarea:visible').count();
    for (let i = 0; i < Math.min(count, 5); i++) {
        if (i) await open();
        const f = page.locator('input[type=text]:visible,input[type=number]:visible,input:not([type]):visible,textarea:visible').nth(i);
        if (!await f.isEditable({timeout: 500}).catch(() => false)) continue;
        const number = await f.getAttribute('type') === 'number' || /num|dec/.test(await f.getAttribute('inputmode') || '');
        const start = await said(page);
        await f.fill('37', {timeout: 1500}); await page.waitForTimeout(350);
        const a = await said(page);
        if (a === start) continue;                       // nothing answers on its own
        await f.fill(number && await f.getAttribute('type') === 'number' ? '' : 'qwx!?', {timeout: 1500}); await page.waitForTimeout(450);
        const b = await said(page);
        const invalid = await f.evaluate(e => e.getAttribute('aria-invalid') === 'true' || /err|bad|inval/i.test(e.className + e.parentElement.className));
        if (a === b) (out[id] ||= []).push(`${await f.evaluate(e => e.id || e.name || e.getAttribute('aria-label') || e.placeholder)}${invalid ? ' (marked)' : ''}`);
    }
});
for (const [id, l] of Object.entries(out)) console.log(id + ': ' + l.join(', '));
