// What answers a mouse but not a finger: on a phone, a `touchend` or `touchstart` that calls preventDefault() cancels the click, so a control
// that listens only for `click` is dead there while every test with a mouse passes (the Reaction Time Trainer was, for months).
// Taps what can be pressed on the first screen of a phone, and where a tap changes nothing and brings no click, clicks it with a mouse.
//   node .claude/skills/free-choice/probes/dead_tap.mjs [--tools] [id ...]
// It sees changes in the page only, not in a canvas: a canvas is named when it swallows the tap and listens for neither touch nor pointer.
import {pages, each} from './site.mjs';

const found = [];
await each(pages(), async (page, id, open) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', {width: 390, height: 664, deviceScaleFactor: 1, mobile: true});
    await cdp.send('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5});
    await page.addInitScript(() => {
        const add = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (type, ...rest) { if (/^(touchstart|touchend|pointerdown|pointerup|mousedown|click)$/.test(type)) (this.__on ??= new Set()).add(type); return add.call(this, type, ...rest); };
        window.__seen = {click: 0, change: 0};
        add.call(window, 'click', () => window.__seen.click++, true);
        new MutationObserver(m => window.__seen.change += m.length).observe(document, {subtree: true, childList: true, attributes: true, characterData: true});
    });
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await open();
    const spots = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('*')) {
            if (el.closest('a[href]') || /^(INPUT|SELECT|TEXTAREA|HTML|BODY)$/.test(el.tagName)) continue;
            if (!(el.__on || el.onclick || /^(BUTTON|CANVAS)$/.test(el.tagName) || el.getAttribute('role') === 'button')) continue;
            const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
            if (r.width < 8 || r.height < 8 || x < 0 || y < 0 || x > 390 || y > 664) continue;
            const top = document.elementFromPoint(x, y);
            if (!top || !(el === top || el.contains(top))) continue;
            out.push({x, y, name: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' "' + (el.innerText || el.ariaLabel || '').trim().slice(0, 24).replace(/\s+/g, ' ') + '"', canvas: el.tagName === 'CANVAS', on: [...(el.__on || [])].join()});
        }
        return out.slice(0, 7);
    });
    const press = async how => {
        const idle = await page.evaluate(() => { window.__seen.click = window.__seen.change = 0; return new Promise(r => setTimeout(() => r(window.__seen.change), 90)); });
        await page.evaluate(() => { window.__seen.click = window.__seen.change = 0; });
        await how(); await page.waitForTimeout(90);
        const s = await page.evaluate(() => window.__seen);
        return {click: s.click, change: s.change > idle * 2 + 1};
    };
    for (const {x, y, name, canvas, on} of spots) {
        const t = await press(async () => {
            await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
            await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        });
        if (t.click || t.change) continue;
        if (canvas) { if (/click|mousedown/.test(on) && !/touchstart|pointerdown/.test(on)) found.push(`${id}: ${name} listens for ${on}, the tap brings no click`); continue; }
        const m = await press(() => page.mouse.click(x, y));
        if (m.change) found.push(`${id}: ${name} answers the mouse, not a tap`);
    }
});
console.log(found.length ? found.sort().join('\n') : 'nothing found');
