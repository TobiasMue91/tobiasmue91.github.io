// Buttons, fields and headings of which a part is cut off by the box they stand in, on a phone: at the edge of a card with `overflow:hidden`, or of the page.
//   node .claude/skills/free-choice/probes/clipped.mjs [--tools] [--size=390x664] [id ...]
// Looks at the first screen and again after a press on Start / Play. `npm run test:reach` asks whether a control can be reached at all; this one whether all of it is seen.
// A row that scrolls sideways is meant to be cut and is left out. Fonts come from other hosts, which are blocked: look at a find with the real font before mending it.
import {each, pages} from './site.mjs';

const [width, height] = (process.argv.find(a => a.startsWith('--size='))?.slice(7) || '390x664').split('x').map(Number);
const found = p => p.evaluate(() => {
    const out = [];
    for (const e of document.querySelectorAll('button,a[href],input:not([type=file]):not([type=hidden]),select,textarea,label,h1,h2,h3,[role=button]')) {
        if (!e.checkVisibility({opacityProperty: true, visibilityProperty: true})) continue;
        const range = document.createRange(); range.selectNodeContents(e);
        const own = e.getBoundingClientRect(), text = /^(H\d|LABEL|A)$/.test(e.tagName) && e.textContent.trim() ? range.getBoundingClientRect() : own;
        const r = {left: Math.min(own.left, text.left), right: Math.max(own.right, text.right), top: own.top, bottom: own.bottom};
        if (own.width < 12 || own.height < 8) continue;           // for screen readers only
        let left = -Infinity, right = Infinity, by = '', scrolls = false, clip = e;
        for (let a = e; a && a !== document.documentElement; a = a.parentElement) {
            const s = getComputedStyle(a);
            if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1) { scrolls = true; break; }
            if (/hidden|clip/.test(s.overflowX) && a !== document.body && s.textOverflow !== 'ellipsis') {
                const b = a.getBoundingClientRect();
                if (b.left > left) { left = b.left; clip = a; }
                if (b.right < right) { right = b.right; clip = a; }
            }
            if (s.position === 'fixed') break;
        }
        if (scrolls) continue;
        left = Math.max(left, 0); right = Math.min(right, innerWidth);
        const cut = Math.max(left - r.left, r.right - right);
        if (cut < 4 || r.right <= -40 || r.left >= innerWidth + 40) continue;
        by = clip === e ? 'itself/page' : clip.id ? '#' + clip.id : clip.tagName.toLowerCase() + '.' + String(clip.className).split(' ')[0];
        out.push(`${(e.getAttribute('aria-label') || e.textContent.trim() || e.id || e.type || '').replace(/\s+/g, ' ').slice(0, 26)} (${Math.round(cut)} of ${Math.round(r.right - r.left)} px, ${by})`);
    }
    return out;
});
let n = 0;
await each(pages(), async (p, id, open) => {
    await p.setViewportSize({width, height}); await open(); await p.waitForTimeout(500);
    const before = await found(p);
    const start = p.locator('button:visible, a[role=button]:visible, [role=button]:visible').filter({hasText: /^\W*(start|play|new game|begin|go)\b/i}).first();
    let after = [];
    if (await start.count()) { await start.click({timeout: 1200}).catch(() => {}); await p.waitForTimeout(900); after = (await found(p)).filter(x => !before.includes(x)); }
    if (before.length + after.length) { n++; console.log(`${id}\n    ${before.slice(0, 6).join('\n    ')}${after.length ? '\n    after start: ' + after.slice(0, 6).join('\n                 ') : ''}`); }
});
console.log(`${n} pages`);
