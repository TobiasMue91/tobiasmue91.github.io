// What a page is like on a slow line: when it shows something, when its web fonts are there, and what it loads from whom.
//   node .claude/skills/free-choice/probes/slow_line.mjs snake regex_tester            a round trip of 120 ms, as on 4G
//   node .claude/skills/free-choice/probes/slow_line.mjs --rtt=300 snake               another one
// A proxy of its own holds everything back: two round trips for a new connection, half of one for each packet either way; the real hosts answer behind it (needs the
// container's HTTPS_PROXY). Bandwidth is not limited. Pages are looked at one after the other, for the times mean something only on an idle machine. Of 362 pages 150
// waited for Google's stylesheet when this was first run (#NNN; `npm run test:firstpaint` holds that now); the kilobytes led to the Grammar Checker, which loaded its checker twice.
// The kilobytes count what comes out of the browser's cache as well: a file asked for twice looks twice as heavy.
import {pages} from './site.mjs';
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import net from 'node:net';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../../../..', import.meta.url)), RTT = +(process.argv.find(a => a.startsWith('--rtt=')) || '=120').split('=')[1], up = new URL(process.env.HTTPS_PROXY);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'};
const site = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => site.listen(0, '127.0.0.1', go));

const late = (from, to, change = x => x) => {
    from.on('data', d => setTimeout(() => to.destroyed || to.write(change(d)), RTT / 2));
    from.on('close', () => setTimeout(() => to.destroy(), RTT));
    from.on('error', () => to.destroy());
};
const proxy = net.createServer(c => c.on('error', () => {}).once('data', d => {
    const [method, target] = d.toString('latin1').split(' ', 2);
    c.pause();
    setTimeout(() => {
        if (method === 'CONNECT') {
            const o = net.connect(+up.port, up.hostname, () => { o.write(d); o.once('data', h => { c.write(h); late(c, o); late(o, c); c.resume(); }); }).on('error', () => c.destroy());
        } else {
            const u = new URL(target), plain = x => Buffer.from(x.toString('latin1').replace(/^(\w+) http:\/\/[^/]+/, '$1 '), 'latin1');
            const o = net.connect(+u.port || 80, u.hostname, () => { setTimeout(() => o.write(plain(d)), RTT / 2); late(c, o, plain); late(o, c); c.resume(); }).on('error', () => c.destroy());
        }
    }, 2 * RTT);
}));
await new Promise(go => proxy.listen(0, '127.0.0.1', go));

if (!process.argv.slice(2).some(a => !a.startsWith('--'))) { console.log('name some pages'); process.exit(1); }
for (const {id, path} of pages()) {
    const browser = await chromium.launch({args: ['--proxy-bypass-list=<-loopback>'], proxy: {server: 'http://127.0.0.1:' + proxy.address().port}});
    const context = await browser.newContext({viewport: {width: 390, height: 664}, ignoreHTTPSErrors: true}), page = await context.newPage(), kb = {};
    page.on('requestfinished', async r => { try { const h = new URL(r.url()).hostname.replace('127.0.0.1', 'here'); kb[h] = (kb[h] || 0) + (await r.sizes()).responseBodySize / 1024; } catch (e) { /* closed */ } });
    await context.addInitScript(() => {
        window.__fonts = [];
        const look = () => { for (const f of document.fonts) if (f.status === 'loaded' && !f.seen) { f.seen = 1; window.__fonts.push(performance.now()); } requestAnimationFrame(look); };
        requestAnimationFrame(look);
    });
    try {
        await page.goto(`http://127.0.0.1:${site.address().port}/${path}`, {waitUntil: 'commit'});
        await page.waitForTimeout(4000 + 10 * RTT);
        const [first, fonts] = await page.evaluate(() => [performance.getEntriesByName('first-contentful-paint')[0]?.startTime, window.__fonts]);
        console.log(`${id}: first picture ${first ? Math.round(first) + ' ms' : 'none yet'}, fonts ${fonts.length ? Math.round(fonts[0]) + ' to ' + Math.round(fonts.at(-1)) + ' ms' : 'none'}, KB ${Object.entries(kb).map(([h, n]) => h + ' ' + Math.round(n)).join(', ')}`);
    } catch (e) { console.log(`${id}: ${e.message.split('\n')[0]}`); }
    await browser.close();
}
process.exit();
