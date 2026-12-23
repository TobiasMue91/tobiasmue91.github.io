// Which pages throw or stay empty when the browser refuses localStorage ("block all cookies", some embedded views)?
//   node .claude/skills/free-choice/probes/no_storage.mjs [--tools] [id ...]     Chromium only, no server, under a minute for each kind.
// Compares each page with itself: errors and visible text with storage, and with every access to it throwing.
import {pages, each} from './site.mjs';
const bad = [], list = pages();
await each(list, async (page, id, open) => {
    const errors = new Set(); page.on('pageerror', e => errors.add(e.message.split('\n')[0].slice(0, 100)));
    const text = () => page.evaluate(() => document.body.innerText.length);
    await open(); const was = new Set(errors), full = await text(); errors.clear();
    await page.addInitScript(() => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, {get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); }}); });
    await open(); const less = await text(), fresh = [...errors].filter(e => !was.has(e));
    if (fresh.length || less < full * .7) bad.push(`${id}: text ${full} -> ${less}  ${fresh.join(' | ')}`);
});
console.log(`${bad.length} of ${list.length}\n${bad.sort().join('\n')}`);
