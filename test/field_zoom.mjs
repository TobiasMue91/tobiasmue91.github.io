// Text fields on phones: tapping one must not throw the page about.
//   node test/field_zoom.mjs                 # every page of the catalogue that has a field
//   node test/field_zoom.mjs strata sleeve   # named pages only
//
// When a field gets focus on an iPhone, WebKit scales the page by 16 / font size, held between the viewport tag's own
// minimum and maximum (WKWebViewIOS.mm, _zoomToFocusRect; "IgnoringAlwaysScalable": Safari lets fingers pinch past
// that maximum, but its own zoom respects it). Leaving the field does not scale back. Current WebKit lets changes under
// 10% be (15px); older iPhones do not, so 16px is the line here. Chromium does no such thing, so this
// suite works out that scale from each page's fields and viewport tag.
// Promises: with an iPhone's user agent no field of any page would zoom it, hidden fields and lists included; with an
// Android phone's the viewport tag is exactly the one in the file, because maximum-scale stops pinching there.
// A page whose fields are only made in
// play cannot be measured, so it has to have the limit unless it is listed in LARGE. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const names = process.argv.slice(2);
const read = f => readFileSync(join(ROOT, f), 'utf8');
const pages = ['games', 'tools'].flatMap(k => JSON.parse(read(`data/${k}.json`))).filter(e => !names.length || names.includes(e.id)).map(e => e.url)
    .filter(u => /<(input|textarea|select)\b|contenteditable|\b(el|h|createElement)\(['"`](input|textarea|select)/i.test(read(u)));

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;

const PHONES = {
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
};
const look = () => {
    const tag = (document.querySelector('meta[name=viewport]') || {}).content || '';
    const set = Object.fromEntries(tag.split(/[,;]/).map(s => s.split('=').map(x => x.trim().toLowerCase())));
    const fixed = /^(no|0)$/.test(set['user-scalable'] || ''), max = parseFloat(set['maximum-scale']) || 5;
    const fields = [...document.querySelectorAll('input,textarea,select,[contenteditable]')]
        .filter(e => !/^(range|checkbox|radio|color|file|hidden|button|submit|reset|image)$/.test(e.type) && !e.readOnly && e.contentEditable !== 'false')
        .map(e => ({name: e.id || e.name || e.className || e.tagName, px: parseFloat(getComputedStyle(e).fontSize)}));
    const small = fields.filter(f => f.px < 16);
    return {tag, capped: fixed || max === 1, fields: fields.length, small: small.length, zooms: fixed ? [] : small.filter(f => Math.min(16 / f.px, max) > 1).map(f => `${f.name} ${f.px}px`)};
};

// A text field or list written in the source, as markup or in a script; a read-only one opens no keyboard
const LATER = /<(textarea|select)\b|<input\b(?![^>]*(type=["']?(range|checkbox|radio|color|file|hidden|button|submit)|readonly))|\b(?:el|h|createElement)\(['"`](textarea|select)['"`]/i;
// el('input') without a type nearby is a text field, too
const MADE = /\b(?:el|h|createElement)\(['"`]input['"`]\)(?![\s\S]{0,120}(range|checkbox|radio|color|file))/i;
// Made in play and looked at by hand: 16px and more
const LARGE = ['games/hummingbird.html', 'games/procession.html', 'games/word_search.html'];
let failed = 0, withField = 0, withSmall = 0, next = 0;
const fail = s => { failed++; console.error('FAIL ' + s); };
const browser = await chromium.launch();
await Promise.all(Array.from({length: 4}, async () => {
    while (next < pages.length) {
        const url = pages[next++];
        for (const [phone, userAgent] of Object.entries(PHONES)) {
            const ctx = await browser.newContext({userAgent, viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true,
                serviceWorkers: 'block'}); // video_cutter reloads itself once it has one
            await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
            try {
                const p = await ctx.newPage();
                await p.goto(base + url, {waitUntil: 'domcontentloaded', timeout: 30000});
                await p.waitForTimeout(100);
                const seen = await p.evaluate(look);
                if (phone === 'iphone') {
                    withField += seen.fields > 0; withSmall += seen.small > 0;
                    if (seen.zooms.length) fail(`${url}: an iPhone zooms in on ${seen.zooms.slice(0, 3).join(', ')} (${seen.zooms.length} in all)`);
                    else if (!seen.fields && !LARGE.includes(url) && (LATER.test(read(url)) || MADE.test(read(url))) && !seen.capped) fail(`${url}: makes a text field later and has no limit for iPhones`);
                } else {
                    const own = (read(url).match(/<meta\s+name=["']?viewport["']?\s+content="([^"]*)"/) || [])[1];
                    if (own !== undefined && seen.tag !== own) fail(`${url}: the viewport tag changes on Android: ${seen.tag}`);
                }
            } catch (e) { fail(`${url} (${phone}): ${e.message.split('\n')[0]}`); }
            await ctx.close();
        }
    }
}));
await browser.close();
server.close();
console.log(`${withField} pages with a text field or list, ${withSmall} of them under 16px, ${failed} failed`);
process.exit(failed ? 1 : 0);
