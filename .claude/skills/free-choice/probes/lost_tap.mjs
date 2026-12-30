// Buttons that a first tap may miss: somebody types into a field and taps a button at once. The tap takes the focus from the field, `change` and
// `blur` fire, and what the page does then can take the button (or what is written in it) out of the document or push it away under the finger.
// No `click` comes, nothing happens, and the second tap works. Types into up to six fields of each page, leaves the field, and looks which buttons
// were replaced or moved at that moment; then does it again with a real press of 70 ms and says whether the click arrived.
//   node probes/lost_tap.mjs [--tools] [--part=1/2] [id ...]
// "LOST" is certain; "only moved" was hit all the same. A page that acts on pointerdown may be called LOST wrongly: look.
import {each, pages} from './site.mjs';

const [part, of] = (process.argv.find(a => a.startsWith('--part='))?.slice(7) || '1/1').split('/').map(Number);
const list = pages(undefined, /<input|<textarea|<select/).filter((_, i) => i % of === part - 1);
const FIELDS = 'input:not([type]),input[type=text],input[type=number],input[type=search],input[type=url],input[type=email],input[type=tel],textarea';
const mark = () => {
    const seen = e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8 && getComputedStyle(e).visibility !== 'hidden'; };
    window.__buttons = [...document.querySelectorAll('button,[role=button],input[type=button],input[type=submit],label.btn,a.btn')].filter(seen).map(e => {
        const r = e.getBoundingClientRect();
        return {e, in: [...e.querySelectorAll('*')], x: r.x, y: r.y, h: r.height, w: r.width, name: (e.innerText || e.value || e.getAttribute('aria-label') || e.id || '').trim().replace(/\s+/g, ' ').slice(0, 24)};
    });
};
const changed = () => window.__buttons.map((b, i) => {
    if (!b.e.isConnected) return {i, name: b.name, how: 'replaced'};
    if (b.in.some(c => !c.isConnected)) return {i, name: b.name, how: 'inside replaced'};
    const r = b.e.getBoundingClientRect();
    return r.width && (Math.abs(r.y - b.y) > b.h / 2 || Math.abs(r.x - b.x) > b.w / 2) ? {i, name: b.name, how: `moved ${Math.round(r.x - b.x)},${Math.round(r.y - b.y)}`} : null;
}).filter(Boolean);

let looked = 0, fields = 0;
await each(list, async (page, id, open) => {
    page.on('dialog', d => d.dismiss().catch(() => {}));
    const usable = async () => {
        const out = [];
        for (const f of await page.locator(FIELDS).all()) if (out.length < 6 && await f.isVisible() && await f.isEditable()) out.push(f);
        return out;
    };
    const type = async f => {
        await f.click({timeout: 1500}); await page.keyboard.press('End');
        const number = await f.evaluate(e => e.type === 'number' || /numeric|decimal/.test(e.inputMode) || /^[\d.,\s]+$/.test(e.value));
        if (number) await page.keyboard.press('Backspace');
        await page.keyboard.type(number ? '7' : ' ab'); await page.waitForTimeout(220);
    };
    const n = (await usable()).length, found = [];
    looked++; fields += n;
    for (let k = 0; k < n; k++) {
        const f = (await usable())[k];
        if (!f) break;
        try {
            await type(f); await page.evaluate(mark);
            await page.evaluate(() => document.activeElement?.blur()); await page.waitForTimeout(60);
            const hit = await page.evaluate(changed);
            if (hit.length) found.push({k, field: await f.evaluate(e => e.id || e.name || e.placeholder || e.className).catch(() => '?'), hit});
        } catch {}
    }
    for (const {k, field, hit} of found.slice(0, 4)) {
        const said = [];
        for (const h of hit.slice(0, 3)) {
            await open();
            try {
                const f = (await usable())[k]; await type(f); await page.evaluate(mark);
                const at = await page.evaluate(i => {
                    const b = window.__buttons[i]; window.__click = window.__down = null;
                    b.e.scrollIntoView({block: 'nearest'});
                    const r = (b.in.find(c => c.getBoundingClientRect().width > 4) || b.e).getBoundingClientRect(), p = {x: r.x + r.width / 2, y: r.y + r.height / 2};
                    const of = t => t.closest?.('button,[role=button],input,label,a');
                    addEventListener('mousedown', e => window.__down = of(e.target)?.innerText ?? '-', {capture: true, once: true});
                    addEventListener('click', e => window.__click = of(e.target) ? 'button' : 'beside', {capture: true, once: true});
                    return {...p, name: b.name};
                }, h.i);
                await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.waitForTimeout(70); await page.mouse.up(); await page.waitForTimeout(60);
                const [down, click] = await page.evaluate(() => [window.__down, window.__click]);
                said.push(`"${at.name}" ${h.how}: ${down === null || down === '-' ? 'covered, not pressed' : click === 'button' ? 'only moved' : 'LOST'}`);
            } catch (x) { said.push(`"${h.name}" ${h.how}: not tried (${x.message.split('\n')[0].slice(0, 50)})`); }
        }
        console.log(`${id}  after "${field}" (${hit.length}): ${said.join('; ')}`);
    }
}, {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true});
console.log(`${looked} pages, ${fields} fields`);
