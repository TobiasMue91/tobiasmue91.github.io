// What a page puts away with `hidden` is gone from the screen.
//   node test/hidden.mjs                    # every page of the catalogue (under a minute)
//   node test/hidden.mjs sudoku sleeve      # named pages only
//   node test/hidden.mjs --online           # with the style sheets some pages load from other hosts
//   SITE=/path/to/another/checkout node test/hidden.mjs
//
// The browser's own rule, [hidden] { display: none }, loses to any `display` in the page's CSS: a .chip { display: inline-flex }
// stays in sight with hidden set. The Voice Recorder kept "Press record" printed over the running recording that way, with its red REC lit all day.
// The cure is one rule in the page:  [hidden] { display: none !important; }
// An <svg> has no `hidden` at all: el.hidden = true does nothing there, use el.toggleAttribute('hidden', true) with the same rule.
//
// Collects what a page hides (the attribute in its markup, the elements its scripts set it on while it opens and while the buttons
// of the first screen are pressed, and the ids and selectors its source sets .hidden on), sets hidden on each one and wants it out
// of sight: no display, or, for things that keep their place or fade, visibility: hidden or opacity 0 that no pointer meets.
// Not seen: elements a script makes further in and keeps in a variable. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.SITE || fileURLToPath(new URL('..', import.meta.url));
const online = process.argv.includes('--online'), names = process.argv.slice(2).filter(a => !a.startsWith('--'));
const source = u => readFileSync(join(ROOT, u), 'utf8');
const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')))
    .filter(e => !names.length || names.includes(e.id)).map(e => e.url.split('?')[0]).filter(u => existsSync(join(ROOT, u)) && /\bhidden\b(?!["']?\s*[;:}])/.test(source(u)));

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;

// Remembers every element a script sets or takes `hidden` on.
const setup = () => {
    const seen = window.__hid = new Set(), own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidden');
    Object.defineProperty(HTMLElement.prototype, 'hidden', {...own, set(v) { seen.add(this); own.set.call(this, v); }});
    for (const m of ['setAttribute', 'removeAttribute', 'toggleAttribute']) {
        const was = Element.prototype[m];
        Element.prototype[m] = function (n, ...a) { if (n === 'hidden') seen.add(this); return was.call(this, n, ...a); };
    }
};
// The selectors behind `x.hidden =`: $('id').hidden, $('#id').hidden, el.id.hidden, and const x = $('id') … x.hidden.
function selectors(src) {
    const out = new Set(), sel = s => out.add(/^[\w-]+$/.test(s) ? '#' + s : s);
    for (const m of src.matchAll(/\(\s*(['"`])([^'"`]+)\1\s*\)\s*\.(?:hidden\s*=[^=]|(?:toggle|set)Attribute\(['"]hidden)/g)) sel(m[2]);
    for (const [, x] of src.matchAll(/([\w$]+)\.(?:hidden\s*=[^=]|(?:toggle|set)Attribute\(['"]hidden)/g)) {
        sel(x);
        const name = `(?<![\\w$.])${x.replace(/\$/g, '\\$')}\\s*`;
        if ([...src.matchAll(new RegExp(name + '=(?![=>])', 'g'))].length > 1) continue;      // b, el, box: another thing in every function
        for (const m of src.matchAll(new RegExp(`${name}[=:]\\s*[\\w$.]*\\(\\s*(['"\`])([^'"\`]+)\\1\\s*\\)`, 'g'))) sel(m[2]);
    }
    return [...out];
}
const look = sels => {
    const all = new Set([...window.__hid, ...document.querySelectorAll('body [hidden]')]), bad = [];
    for (const s of sels) try { document.querySelectorAll(s).forEach(e => all.add(e)); } catch {}
    const still = document.createElement('style');
    still.textContent = '*, ::before, ::after { transition: none !important; animation: none !important }';
    document.head.append(still);
    for (const e of all) {
        if (!e.isConnected || !document.body.contains(e) || /^(SCRIPT|STYLE|TEMPLATE|OPTION|BODY)$/.test(e.tagName)) continue;
        if (e.getAttribute('hidden') === 'until-found') continue;
        const was = e.getAttribute('hidden');
        if (e instanceof SVGElement) e.setAttribute('hidden', ''); else e.hidden = true;
        const s = getComputedStyle(e);          // asking makes a focused field lose the focus, and a page's blur handler may show it again
        if (e.hasAttribute('hidden') && s.display !== 'none' && s.visibility !== 'hidden' && !(+s.opacity === 0 && s.pointerEvents === 'none'))
            bad.push(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${[...e.classList].map(c => '.' + c).join('')} "${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`);
        if (was === null) e.removeAttribute('hidden'); else e.setAttribute('hidden', was);
    }
    still.remove();
    return {bad, n: all.size};
};

let failed = 0, things = 0;
const browser = await chromium.launch(), todo = [...pages];
await Promise.all(Array.from({length: 8}, async () => {
    for (let url; (url = todo.shift());) {
        const c = await browser.newContext({viewport: {width: 1280, height: 800}});
        if (!online) await c.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
        await c.addInitScript(setup);
        const g = await c.newPage(), found = new Set(), sels = selectors(source(url));
        g.setDefaultTimeout(20000);
        g.on('dialog', d => d.dismiss().catch(() => {}));
        try {
            await g.goto(base + url, {waitUntil: 'domcontentloaded'});
            await g.waitForTimeout(online ? 1500 : 300);
            const check = async () => { const r = await g.evaluate(look, sels); r.bad.forEach(b => found.add(b)); return r.n; };
            await check();
            for (let i = 0; i < 10; i++) {
                const more = await g.evaluate(i => {
                    const b = [...document.querySelectorAll('button')].filter(e => { const r = e.getBoundingClientRect(); return !e.disabled && r.width && r.top < innerHeight && r.bottom > 0; })[i];
                    if (b) b.click();
                    return !!b;
                }, i).catch(() => false);
                if (!more) break;
                await g.waitForTimeout(40);
            }
            things += await check().catch(() => 0);          // a button may have led to another page
        } catch (e) { found.add('could not be looked at: ' + e.message.split('\n')[0]); }
        await c.close();
        if (found.size) { failed++; console.error(`FAIL ${url}\n     ${[...found].join('\n     ')}`); }
    }
}));
await browser.close();
server.close();
if (failed) { console.error(`\n${failed} of ${pages.length} pages show what they have hidden: give them [hidden] { display: none !important; }`); process.exit(1); }
console.log(`ok  ${pages.length} pages, ${things} things that can be hidden, and all of them go`);
