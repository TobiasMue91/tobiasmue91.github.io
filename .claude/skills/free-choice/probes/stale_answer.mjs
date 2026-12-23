// Which tools go on showing the last answer when the next input cannot be read?
//   node .claude/skills/free-choice/probes/stale_answer.mjs [id ...]     Chromium only, no server, about a minute.
// Types a plain value into each text field in sight, notes the words that appear, then types nonsense, then nothing.
// Reported: words of the first answer still there after the nonsense while no word about an error appeared. A list to look
// through by hand: a tool that takes any text (a counter, a converter of letters) answers the nonsense rightly.
import {pages, each} from './site.mjs';
const out = [], list = pages('tools', /<input|<textarea/);
await each(list, async (page, id) => {
    const fields = await page.$$('input:not([type]),input[type=text],input[type=number],input[type=tel],input[type=date],input[type=time],textarea');
    const text = () => page.evaluate(() => [...new Set(document.body.innerText.split(/\s+/).filter(w => /\d/.test(w)))]);
    let n = 0;
    for (const f of fields) {
        if (n >= 4 || !await f.isVisible().catch(() => false) || !await f.isEditable().catch(() => false)) continue;
        n++;
        const type = await f.getAttribute('type'), was = await f.inputValue(), name = await f.evaluate(e => e.id || e.name || e.placeholder);
        const put = async v => { await f.evaluate((e, v) => { e.focus(); Object.getOwnPropertyDescriptor(e.constructor.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); }, v); await page.waitForTimeout(350); };
        const before = await text(), good = {date: '1987-05-17', time: '07:43'}[type] || '73';
        await put(good); const answer = (await text()).filter(w => !before.includes(w));
        if (answer.length) for (const bad of ['date', 'time', 'number'].includes(type) ? [''] : ['abc?', '']) {
            await put(bad); const now = await text(), left = answer.filter(w => now.includes(w));
            const says = await page.evaluate(() => /invalid|not a |can.?t|cannot|enter|error|empty|nothing|needs? /i.test(document.body.innerText));
            if (left.length) out.push(`${id} #${name}: "${good}" then "${bad}": still ${left.slice(0, 5).join(' ')}${says ? '   (some word like an error on the page)' : ''}`);
        }
        await put(was);
    }
});
console.log(`${out.length} fields on ${list.length} pages\n${out.sort().join('\n')}`);
