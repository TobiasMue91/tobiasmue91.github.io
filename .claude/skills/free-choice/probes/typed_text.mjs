// Is text typed into a tool's first text field still there on the next visit?
//   node .claude/skills/free-choice/probes/typed_text.mjs                 # every tool with a text field, about a minute
//   node .claude/skills/free-choice/probes/typed_text.mjs json_formatter  # named pages
// "Lost" is not always a fault: keep.js says what should not be kept. A page whose field shows up only after a click, or
// whose field is a stand-in for an editor, ends up under "not tried" or wrongly under "lost". Chromium only, no server.
import {pages, each} from './site.mjs';

const kept = [], lost = [], not = [];
await each(pages('tools', /<textarea|contenteditable/), async (page, id, open) => {
    const field = page.locator('textarea:visible,[contenteditable=true]:visible').first();
    if (!await field.count()) return not.push(id);
    try { await field.fill('My own zebra text, typed for a while.', {timeout: 1500}); } catch { return not.push(id); }
    await page.waitForTimeout(900);
    await page.goto('about:blank');
    await open();
    (await page.evaluate(() => [...document.querySelectorAll('textarea,[contenteditable],input')].some(e => /zebra/.test(e.value || e.innerText))) ? kept : lost).push(id);
});
for (const [name, ids] of Object.entries({kept, lost, 'not tried': not})) console.log(`${name} ${ids.length}: ${ids.sort().join(' ')}`);
