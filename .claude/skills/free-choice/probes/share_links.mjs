// Does a copied link bring back what the page showed when it was copied?
//   node .claude/skills/free-choice/probes/share_links.mjs [id ...] [--tools]     Chromium only, no server, a good minute a kind.
// Changes up to ten fields (umlauts, "&", "%" and "+" in the texts), presses the button that copies or shares a link, or takes the
// address where it changed by itself, opens the link in a profile that has never seen the page and compares fields and words.
// Reported: what is missing there. A list to look through by hand: clocks, a random example and settings that are the visitor's own
// differ rightly. A game whose link appears only when a round is over is counted as "no link".
import {pages, each} from './site.mjs';
const out = [], none = [], list = pages(undefined, /location\.(hash|search|href)|URLSearchParams/);
const clipboard = () => {
    window.copied = [];
    const keep = t => { window.copied.push(String(t)); return Promise.resolve(); };
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: keep, write: () => Promise.resolve(), readText: () => Promise.resolve('')}});
    Object.defineProperty(navigator, 'share', {value: undefined});
};
const state = page => page.evaluate(() => ({
    fields: [...document.querySelectorAll('input,select,textarea')].filter(e => e.checkVisibility() && !/file|hidden|button/.test(e.type)).map(e => `${e.id || e.name || e.className || e.tagName}=${/checkbox|radio/.test(e.type) ? e.checked : e.value}`),
    text: document.body.innerText.slice(0, 6000).split('\n').map(s => s.trim()).filter(Boolean)
}));
const change = () => {
    const kinds = {SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement, INPUT: HTMLInputElement};
    for (const e of [...document.querySelectorAll('input,select,textarea')].filter(e => e.checkVisibility() && !e.disabled && !e.readOnly).slice(0, 10)) try {
        const set = v => { Object.getOwnPropertyDescriptor(kinds[e.tagName].prototype, 'value').set.call(e, v); for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, {bubbles: true})); };
        if (e.tagName === 'SELECT') set(e.options[(e.selectedIndex + 1) % e.options.length].value);
        else if (e.type === 'checkbox') e.click();
        else if (e.type === 'range') set(String(Math.round((+e.min || 0) + ((+(e.max || 100)) - (+e.min || 0)) * .37)));
        else if (e.type === 'number' || /numeric|decimal/.test(e.inputMode) || e.type === 'text' && /^-?[\d.,]+$/.test(e.value)) set(String((parseFloat(e.value) || 10) + 3));
        else if (e.type === 'color') set('#3c7a19');
        else if ((e.type === 'text' || e.tagName === 'TEXTAREA') && e.value && e.value.length < 400 && !/[#({<]/.test(e.value)) set(e.value + ' Zoë & 50% +1');
    } catch {}
};
await each(list, async (page, id, open) => {
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.addInitScript(clipboard); await open(); await page.waitForTimeout(500);
    await page.evaluate(change); await page.waitForTimeout(700);
    await page.evaluate(() => {
        const words = e => `${e.innerText} ${e.title} ${e.ariaLabel || ''}`, all = [...document.querySelectorAll('button,a,[role=button]')].filter(e => e.checkVisibility() && !e.disabled && /\b(link|share)\b/i.test(words(e)) && !/http/.test(e.getAttribute('href') || ''));
        (all.find(e => /link/i.test(words(e))) || all[0])?.click();
    });
    await page.waitForTimeout(700);
    const was = await state(page), link = (await page.evaluate(() => window.copied)).map(t => t.match(/https?:\/\/\S+/)?.[0]).find(Boolean) || (/[?#]./.test(page.url()) ? page.url() : '');
    if (!link) return none.push(id);
    const fresh = await page.context().browser().newContext({viewport: {width: 1280, height: 800}});
    try {
        await fresh.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
        const there = await fresh.newPage(); await there.goto(link.replace(/^https?:\/\/(www\.)?gptgames\.dev/, new URL(page.url()).origin), {timeout: 15000}); await there.waitForTimeout(1200);
        const is = await state(there), gone = [...was.fields.filter(f => !is.fields.includes(f)), ...was.text.filter(t => !is.text.includes(t) && !/\bcop(y|ied)\b/i.test(t))];
        if (gone.length) out.push(`${id}: ${gone.slice(0, 6).join(' | ').slice(0, 300)}`);
    } finally { await fresh.close(); }
});
console.log(`${list.length} pages, ${none.length} without a link: ${none.sort().join(' ')}\n${out.length} where something differs\n${out.sort().join('\n')}`);
