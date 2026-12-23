// Buttons, links and fields that a screen reader can only call "button" or "edit text": no text, label, title or
// placeholder, or nothing but a symbol. Looks at the first screen of every page, dialogs that are closed included.
//   node .claude/skills/free-choice/probes/names.mjs [--tools] [id ...]
import {pages, each} from './site.mjs';

const found = [];
await each(pages(), async (page, id) => {
    const bad = await page.evaluate(() => {
        const text = e => (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => i && document.getElementById(i)?.textContent || '').join(' ').trim()
            || e.getAttribute('aria-label') || [...(e.labels || [])].map(l => l.textContent).join(' ').trim() || e.getAttribute('title') || e.getAttribute('placeholder') || '';
        const inner = e => [...e.childNodes].map(n => n.nodeType === 3 ? n.data : n.nodeType !== 1 || n.getAttribute('aria-hidden') === 'true' ? '' : n.getAttribute('aria-label') || n.getAttribute('alt') || (n.tagName === 'svg' ? n.querySelector('title')?.textContent || '' : inner(n))).join('');
        const word = /[\p{L}\p{N}]/u, out = [];
        for (const e of document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=slider],[contenteditable=true]')) {
            if (e.closest('[aria-hidden=true],[inert],.logo') || e.hidden || e.type === 'file' && getComputedStyle(e).display === 'none') continue;
            const field = /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && !/^(button|submit|reset)$/.test(e.type);
            const name = text(e) || (field ? '' : e.value || inner(e));
            if (!word.test(name)) out.push(`${e.tagName.toLowerCase()}${e.type ? ':' + e.type : ''}${e.id ? '#' + e.id : e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''} ${JSON.stringify(name.trim().slice(0, 8))}`);
        }
        return out;
    });
    if (bad.length) found.push([id, bad]);
});
found.sort((a, b) => b[1].length - a[1].length);
for (const [id, bad] of found) console.log(`${id} (${bad.length}): ${bad.slice(0, 40).join(', ').slice(0, 900)}`);
console.log(`${found.length} pages, ${found.reduce((n, f) => n + f[1].length, 0)} controls`);
