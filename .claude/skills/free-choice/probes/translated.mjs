// What does the browser's translator do to a page? Runs Google's own (the script Chrome puts into a page) and lists each text it changed.
//   node .claude/skills/free-choice/probes/translated.mjs [--tools] [--to=ru] [--all] id ...
// Without --all only what looks literal: code, single letters, words with _ { } < > # or a capital inside, amounts of money. First screens only.
// Needs the network, and the page's text goes to Google: fine for the public site, not for anything else. About 3 s a page, five at
// a time (every game and every tool: 5 minutes each). "not translated" is mostly the service being busy: ask again for those pages.
// Afterwards the marks belong into test/translated.mjs, which needs no network.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {extname, join} from 'node:path';
import {pages} from './site.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../../../..', import.meta.url)), all = process.argv.includes('--all');
const to = (process.argv.find(a => a.startsWith('--to=')) || '--to=de').slice(5);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    try { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT)) throw 0; const body = readFileSync(f); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(body); }
    catch (e) { r.writeHead(404).end(); }
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const proxy = process.env.HTTPS_PROXY && {server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1'};
const browser = await chromium.launch(proxy ? {proxy} : {}), todo = pages(), idle = [];
const literal = t => t.length === 1 || /[_{}=<>\\#[\]@$€£;]|[a-z][A-Z]|:\/\/|^[a-z]+(-[a-z]+)+$/.test(t);

await Promise.all(Array.from({length: 5}, async () => {
    for (let e; e = todo.shift();) {
        const context = await browser.newContext({viewport: {width: 1000, height: 800}}), page = await context.newPage();
        await context.route(u => /workers\.dev|firebase|spotify/.test(u.hostname), r => r.abort());
        try {
            await page.goto(`http://127.0.0.1:${server.address().port}/${e.path}`, {waitUntil: 'domcontentloaded', timeout: 20000});
            await page.waitForTimeout(1200);
            await page.evaluate(to => {
                window.__was = [];
                const walk = document.createTreeWalker(document.body, 4);
                for (let n; n = walk.nextNode();) {
                    const p = n.parentElement;
                    if (!n.data.trim() || /^(SCRIPT|STYLE|TEXTAREA|OPTION|NOSCRIPT)$/.test(p.tagName) || !p.getClientRects().length) continue;
                    const path = []; for (let x = p; x && x !== document.body && path.length < 3; x = x.parentElement) path.unshift(x.tagName.toLowerCase() + (x.id ? '#' + x.id : x.classList[0] ? '.' + x.classList[0] : ''));
                    __was.push([p, p.textContent.trim(), path.join(' > '), !!p.closest('pre,[contenteditable]')]);
                }
                document.cookie = `googtrans=/en/${to};path=/`;
                const box = document.createElement('div'); box.id = 'gtbox'; box.style.cssText = 'position:fixed;left:-999px'; document.body.append(box);
                window.gtready = () => new google.translate.TranslateElement({pageLanguage: 'en', includedLanguages: to, autoDisplay: false}, 'gtbox');
                const s = document.createElement('script'); s.src = 'https://translate.googleapis.com/translate_a/element.js?cb=gtready'; document.head.append(s);
            }, to);
            await page.waitForFunction(() => /translated/.test(document.documentElement.className) && document.querySelectorAll('font').length > 1, null, {timeout: 15000}).catch(() => idle.push(e.id));
            await page.waitForTimeout(1500);
            const changed = await page.evaluate(() => {
                const bare = t => t.replace(/[\u200b\s]/g, '');
                return [...new Set(__was.filter(w => w[0].isConnected && bare(w[0].textContent) !== bare(w[1])).map(w => JSON.stringify([w[2], w[1].slice(0, 60), w[0].textContent.replace(/\u200b/g, '').trim().slice(0, 60), w[3]])))].map(x => JSON.parse(x));
            });
            const rows = changed.filter(c => all || c[3] || literal(c[1]));
            if (rows.length) console.log(e.id + '\n' + rows.slice(0, all ? 999 : 12).map(c => `  ${c[0]}: ${c[1]}  ->  ${c[2]}`.replace(/\n/g, ' ')).join('\n'));
        } catch (x) { idle.push(`${e.id} (${x.message.split('\n')[0].slice(0, 60)})`); }
        await context.close().catch(() => {});
    }
}));
await browser.close(); server.close();
if (idle.length) console.log('not translated: ' + idle.join(', '));
