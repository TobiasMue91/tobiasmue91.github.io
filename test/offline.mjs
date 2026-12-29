// What was opened opens again without a connection (sw.js, offline.js), and offline/ saves the games for a trip.
//   node test/offline.mjs            # everything, about a minute
//   node test/offline.mjs worker     # one part: worker, page, games
//   node test/offline.mjs games snake lanternwind   # only these games
//   node test/offline.mjs games --online            # with fonts and libraries from their real hosts, and the size of it all
//
// The worker lives on https only, so this serves the repository as https://www.gptgames.dev to a Chromium that is told where that
// is, with a certificate made for the occasion (needs `openssl`). Without --online the hosts of fonts and libraries are played by the
// same server: a stylesheet with a Latin and a Greek font, and nothing else, so games built on three.js or an outside word list are left to --online (LATER).
// Promises: (worker) a page seen once opens offline, also with a query or without its ending; whoever is online sees what the site
// holds now, never a copy; a server that fails or hangs is stood in for by the copy; a page never seen leads to offline/, which names it;
// AI calls, video, no-store requests and 404s are not kept; the old translator worker takes itself away. (page) one tap saves every
// game, a tick saves or removes one, "renew" fetches what has changed, without storage the page says so. (games) after that tap every game
// of the list opens with the server gone: no script error, no request that finds nothing.
// Not checked: a round played to its end (a file asked for only late in a game would be missed), Safari and Firefox.
import {createServer} from 'node:https';
import {execFileSync} from 'node:child_process';
import {readFileSync, existsSync, statSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {gzipSync} from 'node:zlib';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url)), SITE = 'https://www.gptgames.dev/';
const args = process.argv.slice(2), online = args.includes('--online'), PARTS = ['worker', 'page', 'games'];
const parts = args.filter(a => PARTS.includes(a)), only = args.filter(a => a[0] !== '-' && !PARTS.includes(a));
const LATER = ['bicycle_ride', 'bottom_of_the_sea', 'fresh_oil', 'lanternwind', 'mushy_peas', 'rack', 'timberbound'];
let failed = 0;
const ok = (yes, what) => { if (!yes) { failed++; console.log('FAIL ' + what); } };
const nap = ms => new Promise(go => setTimeout(go, ms));

const dir = mkdtempSync(join(tmpdir(), 'offline-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=www.gptgames.dev', '-addext', 'subjectAltName=DNS:www.gptgames.dev',
    '-keyout', join(dir, 'key'), '-out', join(dir, 'cert')], {stdio: 'ignore'});
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.mp4': 'video/mp4', '.txt': 'text/plain'};
// The server: `now` replaces files, `mood` is what it does with a request; every request is counted.
function serve() {
    const s = {now: {}, mood: 'up', asked: [], deployed: new Date().toUTCString()};
    const server = createServer({key: readFileSync(join(dir, 'key')), cert: readFileSync(join(dir, 'cert'))}, (q, r) => {
        const host = q.headers.host.replace(/:\d+$/, ''), u = new URL(q.url, 'https://' + host);
        s.asked.push(u.href);
        if (s.mood === 'down') return q.socket.destroy();
        if (s.mood === 'hang') return;
        if (s.mood === 'broken') return r.writeHead(503).end('busy');
        const head = {'access-control-allow-origin': '*', 'last-modified': s.deployed, 'cache-control': s.age || 'max-age=600'};
        if (host === 'fonts.googleapis.com') return r.writeHead(200, {...head, 'content-type': 'text/css', vary: 'Sec-Fetch-Dest, Sec-Fetch-Mode'}).end(
            [['U+0370-03FF', 'greek'], ['U+0000-00FF, U+0131', 'latin']].map(([range, n]) => `@font-face{font-family:X;src:url(https://fonts.gstatic.com/s/${n}.woff2) format('woff2');unicode-range:${range}}`).join('\n'));
        if (host === 'fonts.gstatic.com') return r.writeHead(200, {...head, 'content-type': 'font/woff2'}).end('no font');
        if (s.now[u.href]) return r.writeHead(200, {...head, 'content-type': 'text/javascript'}).end(s.now[u.href]);
        if (host !== 'www.gptgames.dev') return r.writeHead(s.gone ? 404 : 200, head).end(host.includes('workers.dev') ? '{}' : '');
        let path = decodeURIComponent(u.pathname);
        if (path.endsWith('/')) path += 'index.html';
        if (!extname(path) && existsSync(join(ROOT, path + '.html'))) path += '.html';   // as GitHub Pages does
        const f = join(ROOT, path), body = s.now[path] ?? (f.startsWith(ROOT) && existsSync(f) && statSync(f).isFile() ? readFileSync(f) : null);
        if (body === null) return r.writeHead(404, head).end('not here');
        const type = TYPES[extname(path)] || 'application/octet-stream';
        if (/text|json|svg/.test(type)) { const z = gzipSync(body); return r.writeHead(200, {...head, 'content-type': type, 'content-encoding': 'gzip', 'content-length': z.length}).end(z); }
        r.writeHead(200, {...head, 'content-type': type, 'content-length': body.length}).end(body);
    });
    return new Promise(go => server.listen(0, '127.0.0.1', () => go(Object.assign(s, {port: server.address().port, close: () => { server.closeAllConnections(); server.close(); }}))));
}
async function start() {
    // A proxy named by the environment would take the requests away from the server here: only --online uses it, and not for the site.
    const s = await serve(), proxy = online && (process.env.HTTPS_PROXY || process.env.https_proxy);
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(https?|all)_proxy$/i.test(k)));
    const browser = await chromium.launch({env, args: ['--ignore-certificate-errors', `--host-resolver-rules=MAP ${online ? 'www.gptgames.dev' : '*'} 127.0.0.1:${s.port}`],
        ...(proxy ? {proxy: {server: proxy, bypass: 'www.gptgames.dev'}} : {})});
    return {s, browser, end: async () => { await browser.close(); s.close(); }};
}
// waits until the worker is there and has copied what the first page had loaded
const settled = async p => {
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 15000});
    await p.waitForFunction(async () => (await caches.match(location.origin + location.pathname, {ignoreVary: true})) && (await caches.match('/offline/')), null, {timeout: 15000, polling: 100});
    await nap(300);
};
const names = p => p.evaluate(async () => { const all = {}; for (const c of await caches.keys()) all[c] = (await (await caches.open(c)).keys()).map(q => q.url); return all; });

// ---------- the worker ----------
async function worker() {
    const {s, browser, end} = await start(), c = await browser.newContext(), p = await c.newPage(), wrong = [];
    p.on('pageerror', e => wrong.push(e.message));
    s.age = 'max-age=0';
    const go = u => p.goto(SITE + u, {waitUntil: 'load', timeout: 15000}), title = () => p.title();

    // the old translator worker stands before every page in tools/ and has to go
    await go('robots.txt');
    await p.evaluate(async () => { await navigator.serviceWorker.register('/tools/service-worker.js', {scope: '/tools/'}); });
    await nap(500);
    ok(await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length) === 0, 'the old worker of tools/ takes itself away');

    await go('games/sudoku.html');
    const name = await title();
    await settled(p);
    s.mood = 'down'; await c.setOffline(true);
    const failures = [];
    p.on('requestfailed', q => failures.push(q.url()));
    await p.reload(); ok(await title() === name, 'a page seen once opens offline');
    await nap(400);
    ok(!failures.length, 'and lacks nothing: ' + failures);
    await go('games/sudoku.html?seed=7#x'); ok(await title() === name, 'with a query');
    await go('games/sudoku'); ok(await title() === name, 'without its ending');
    await go('tools/calculator.html');
    ok(p.url() === SITE + 'offline/?for=%2Ftools%2Fcalculator.html' && await p.isVisible('#missing') && await p.textContent('#h1') === 'You are offline', 'a page never seen leads to offline/: ' + p.url());
    ok(await p.locator('#list li:visible').count() === 1, 'which lists the one game that is there');
    s.mood = 'up'; await c.setOffline(false);
    await p.click('#missing a'); await p.waitForURL('**/tools/calculator.html');
    ok(/calc/i.test(await title()), '"Try again" goes there once there is a connection');

    // online: always what the site holds now
    const page = t => `<!DOCTYPE html><title>${t}</title><script src="../related.js" defer></script><script src="../mine.js"></script>`;
    Object.assign(s.now, {'/games/fresh.html': page('one'), '/mine.js': 'self.mine = 1'});
    await go('games/fresh.html'); await nap(200);
    Object.assign(s.now, {'/games/fresh.html': page('two'), '/mine.js': 'self.mine = 2'});
    await go('games/fresh.html');
    ok(await title() === 'two' && await p.evaluate(() => mine) === 2, 'a new version is there at once: ' + await title());
    await nap(200);
    s.mood = 'broken'; await go('games/fresh.html'); ok(await title() === 'two', 'a server with a fault of its own is stood in for');
    s.mood = 'hang'; let t = Date.now(); await go('games/fresh.html'); t = Date.now() - t;
    ok(await title() === 'two' && t > 3500 && t < 11000, `a connection that hangs: the copy after ${t} ms`);
    s.mood = 'up';

    // what is not kept
    await p.evaluate(async () => {
        const quiet = f => f.catch(() => {});
        await quiet(fetch('/games/nowhere.html')); await quiet(fetch('/data/names.txt', {cache: 'no-store'}));
        await quiet(fetch('https://chatgpt.tobiasmue91.workers.dev/')); await quiet(fetch('/img/showcase/snake.mp4'));
        await quiet(fetch('https://cdn.jsdelivr.net/gh/a/b/c.js')); await quiet(fetch('https://fonts.googleapis.com/css2?family=X'));
    });
    await nap(300);
    const kept = Object.values(await names(p)).flat();
    ok(kept.includes('https://fonts.googleapis.com/css2?family=X'), 'fonts are kept');
    ok(!kept.some(u => /nowhere|names\.txt|workers\.dev|mp4|\/gh\/|sw\.js/.test(u)), 'nor AI, video, 404 or no-store: ' + kept.filter(u => /nowhere|names|workers|mp4|\/gh\/|sw\.js/.test(u)));
    ok(kept.filter(u => /sudoku/.test(u) && /games/.test(u)).length === 1, 'one copy of a page, whatever its query');
    ok(!wrong.length, 'script errors: ' + wrong);

    // pages without related.js, and the homepage
    await c.close();
    const c2 = await browser.newContext(), h = await c2.newPage();
    await h.goto(SITE); await settled(h);
    s.mood = 'down'; await c2.setOffline(true); await h.reload();
    await h.waitForSelector('#cards article, #cards a', {timeout: 8000}).catch(() => {});
    ok(await h.locator('#cards a').count() > 100, 'the homepage opens offline with its catalogue');
    await h.fill('#srch', 'no wifi games');
    ok(await h.getAttribute('#hits a', 'href') === 'offline/', 'and its search leads to offline/');
    ok(await h.isVisible('#offNote') && await h.textContent('#topNet') === 'OFFLINE' && /No game/.test(await h.textContent('#offNote')), 'and says that it is offline');
    s.mood = 'up'; await c2.setOffline(false); await nap(200);
    ok(await h.isHidden('#offNote'), 'until it is online again');
    // saved from offline/ without a look at the homepage: no dead ends there afterwards
    await c2.close();
    const c3 = await browser.newContext(), o = await c3.newPage();
    await o.goto(SITE + 'offline/'); await settled(o); await o.waitForSelector('#all:enabled');
    for (const k of ['snake', '2048']) { await o.click(`li[data-k="games/${k}"] .tick`); await o.waitForFunction(k => document.querySelector(`li[data-k="games/${k}"]`).classList.contains('here') && document.getElementById('bar').hidden, k); }
    s.mood = 'down'; await c3.setOffline(true);
    for (const [u, t] of [['games/', /browser games/i], ['tools/', /online tools/i], ['daily/', /daily/i], ['', /free/i]]) { await o.goto(SITE + u); ok(t.test(await o.textContent('h1')), `${u || 'the homepage'} is there after saving`); }
    await o.waitForSelector('#cards a'); await nap(500);
    ok(/2 games open/.test(await o.textContent('#offNote')), await o.textContent('#offNote'));
    ok(await o.evaluate(() => [...document.images].filter(i => i.complete && i.getAttribute('src') && !i.naturalWidth && i.checkVisibility({visibilityProperty: true})).length) === 0, 'no broken picture on the homepage');
    // opening a page makes Chromium forget here that this one is offline, so it is told again
    for (let i = 0; i < 6; i++) { await c3.setOffline(false); await c3.setOffline(true); await nap(150); const [n] = await Promise.all([c3.waitForEvent('page'), o.click('#luckyBtn')]); await n.waitForLoadState('domcontentloaded'); ok(/\/(snake|2048)\.html/.test(n.url()), 'Random opens what is there: ' + n.url()); await n.close(); }
    await c3.setOffline(false); s.mood = 'up'; await o.goto(SITE + 'offline/'); await o.waitForSelector('#all:enabled'); await o.click('#all');
    await o.waitForFunction(() => /All saved/.test(document.getElementById('say').textContent), null, {timeout: 40000});
    // The showcase changes with the calendar. A game that needs a server cannot be saved, so it alone may lack its picture: looked at today and on the next day such a game stands there.
    const saved = await o.evaluate(() => [...document.querySelectorAll('li[data-k]')].map(l => l.dataset.k));
    s.mood = 'down'; await c3.setOffline(true);
    let odd = 0;
    for (let d = 0; d < 30 && !odd; d++) {
        const day = new Date(Date.now() + d * 864e5);
        await o.clock.setFixedTime(day); await o.goto(SITE); await o.waitForSelector('#cards a');
        const six = () => o.evaluate(() => [...document.querySelectorAll('.show a:has(img)')].map(a => { const i = a.querySelector('img'); return [new URL(a.href).pathname.slice(1).replace('.html', ''), !!i.naturalWidth && i.checkVisibility({visibilityProperty: true})]; }));
        odd = (await six()).filter(([k]) => !saved.includes(k)).length;
        if (d && !odd) continue;
        await nap(500); const now = await six(), name = day.toISOString().slice(0, 10);
        ok(now.length === 6 && now.every(([k, there]) => there === saved.includes(k)), `with all saved, the games of the showcase have a picture on ${name}, except what needs a server: ${JSON.stringify(now)}`);
        if (process.env.SHOT && odd) await o.screenshot({path: process.env.SHOT});
    }
    await end();
}

// ---------- offline/ ----------
async function offlinePage() {
    const {s, browser, end} = await start(), c = await browser.newContext(), p = await c.newPage(), wrong = [];
    p.on('pageerror', e => wrong.push(e.message));
    p.on('dialog', d => d.accept());
    const count = () => p.textContent('#count').then(Number), tick = k => p.locator(`li[data-k="games/${k}"] .tick`), has = k => tick(k).getAttribute('aria-checked').then(v => v === 'true');
    s.deployed = 'Mon, 01 Jan 2024 00:00:00 GMT';   // an old deploy: everything in the catalogue has changed since
    await p.goto(SITE + 'offline/'); await p.waitForSelector('#all:enabled');
    ok(await count() === 0 && await p.isHidden('#drop') && await p.isHidden('#renew'), 'nothing is saved at first');
    await tick('snake').click(); await p.waitForFunction(() => document.getElementById('count').textContent === '1' && document.getElementById('bar').hidden);
    ok(await has('snake'), 'a tick saves a game');
    await p.reload(); await p.waitForSelector('#renew:visible');
    ok(await has('snake') && /^1 saved game has changed/.test(await p.textContent('#renew')), 'it is there after a reload, and has changed since: ' + await p.textContent('#renew'));
    s.deployed = new Date(Date.now() + 864e5).toUTCString(); s.now['/games/snake.html'] = '<title>new snake</title>';
    await p.click('#renew'); await p.waitForFunction(() => document.getElementById('bar').hidden);
    ok(await p.evaluate(async () => (await (await caches.match(location.origin + '/games/snake.html')).text()).includes('new snake')), '"Renew" fetches the new one');
    await p.reload(); await p.waitForSelector('#all:enabled'); await nap(500);
    ok(await p.isHidden('#renew'), 'then there is nothing to renew');
    await tick('snake').click(); await p.waitForFunction(() => document.getElementById('count').textContent === '0');
    ok(!(await names(p)).kept.some(u => u.includes('/games/snake')), 'without its tick it is gone');
    // a game of modules from another host that import each other in a ring, by names from its import map
    const CDN = 'https://cdn.jsdelivr.net/npm/ring@1/';
    Object.assign(s.now, {'/games/snake.html': `<title>ring</title><script type="importmap">{"imports":{"ring":"${CDN}a.js","ring/":"${CDN}more/"}}</script><script type="module">import {a} from 'ring'; import 'ring/c.js'; document.title = 'ring ' + a;</script>`,
        [CDN + 'a.js']: "import {b} from './b.js'; export const a = 1; export const c = () => b;", [CDN + 'b.js']: "import {a} from './a.js'; export const b = 2; export const d = () => a;", [CDN + 'more/c.js']: "import '../b.js';"});
    await tick('snake').click(); await p.waitForFunction(() => document.getElementById('count').textContent === '1' && document.getElementById('bar').hidden, null, {timeout: 10000}).catch(() => {});
    const ring = (await names(p)).kept.filter(u => u.startsWith(CDN));
    ok(await has('snake') && ring.length === 3, 'modules that import each other in a ring are all fetched: ' + ring);
    delete s.now['/games/snake.html'];
    await tick('snake').click(); await p.waitForFunction(() => document.getElementById('count').textContent === '0');
    // a library that cannot be had: no tick for the game that needs it
    s.gone = true;
    await tick('fresh_oil').click(); await p.waitForFunction(() => document.getElementById('say').textContent && document.getElementById('bar').hidden);
    ok(!await has('fresh_oil') && /Not everything/.test(await p.textContent('#say')), 'a game without its library is not called saved: ' + await p.textContent('#say'));
    s.gone = false;
    // stopped half way, then the connection fails, then the rest
    const total = await p.locator('.tick').count();
    await p.click('#all'); await p.waitForFunction(() => +document.getElementById('count').textContent > 5); await p.click('#all');
    await p.waitForFunction(() => document.getElementById('bar').hidden);
    const half = await count();
    ok(half > 5 && half < total && /Stopped/.test(await p.textContent('#say')) && (await p.textContent('#all')).startsWith(`Save the other ${total - half}, about `), `stopped at ${half}: ${await p.textContent('#all')}`);
    s.mood = 'down'; await p.click('#all'); await p.waitForFunction(() => document.getElementById('bar').hidden);
    ok(/Not everything/.test(await p.textContent('#say')) && await count() === half, 'a failed connection is said, and nothing is ticked that is not there');
    s.mood = 'up'; await p.click('#all'); await p.waitForFunction(n => +document.getElementById('count').textContent === n, total, {timeout: 60000});
    await p.waitForFunction(() => document.getElementById('bar').hidden);
    ok(await p.isHidden('#all') && /All saved/.test(await p.textContent('#say')), 'all are saved');
    await p.click('#drop'); await p.waitForFunction(() => document.getElementById('count').textContent === '0');
    ok(await p.isVisible('#all'), 'and can be taken off again');
    // no storage
    const q = await (await browser.newContext()).newPage();
    await q.addInitScript(() => { CacheStorage.prototype.open = () => Promise.reject(new DOMException('no', 'SecurityError')); });
    await q.goto(SITE + 'offline/'); await q.waitForSelector('.no-keep');
    ok(await q.isHidden('#all') && /cannot store/.test(await q.textContent('#say')), 'a browser that stores nothing is told so');
    for (const width of [320, 390, 820, 1280]) { await p.setViewportSize({width, height: 700}); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}`); }
    ok(!wrong.length, 'script errors: ' + wrong);
    await end();
}

// ---------- every game of the list, with the server gone ----------
async function games() {
    const {s, browser, end} = await start(), c = await browser.newContext({viewport: {width: 900, height: 700}}), p = await c.newPage();
    await p.goto(SITE + 'offline/'); await p.waitForSelector('#all:enabled');
    let keys = await p.$$eval('#list li[data-k]', l => l.map(li => li.dataset.k.slice(6)));
    if (only.length) keys = keys.filter(k => only.includes(k)); else if (!online) keys = keys.filter(k => !LATER.includes(k));
    const t = Date.now();
    if (only.length) for (const k of keys) { await p.click(`li[data-k="games/${k}"] .tick`); await p.waitForFunction(() => document.getElementById('bar').hidden, null, {timeout: 120000}); } else await p.click('#all');
    await p.waitForFunction(() => document.getElementById('bar').hidden, null, {timeout: 240000});
    ok(!/fail|room/.test(await p.textContent('#say')), 'saving: ' + await p.textContent('#say'));
    // what the visitor downloads: zipped as the servers send it
    const size = await p.evaluate(async () => { let n = 0; const c = await caches.open('kept'); for (const q of await c.keys()) { const r = await c.match(q, {ignoreVary: true}); n += +r.headers.get('content-length') || (await r.arrayBuffer()).byteLength / 4; } return n; });
    console.log(`games: ${keys.length} saved in ${((Date.now() - t) / 1000).toFixed(0)} s, ${(size / 1e6).toFixed(1)} MB`);
    const said = +(await p.getAttribute('meta[name=description]', 'content')).match(/about (\d+) MB/)[1];
    if (online && !only.length) ok(Math.abs(size / 1e6 - said) < said / 4, `the page says ${said} MB`);
    // only what was saved on purpose may help
    await p.evaluate(async () => { await caches.delete('opened'); await caches.delete('pictures'); });
    s.mood = 'down'; await c.setOffline(true);
    const todo = [...keys];
    await Promise.all(Array.from({length: 5}, async () => {
        for (let k; (k = todo.shift());) {
            const g = await c.newPage(), bad = [];
            g.on('pageerror', e => bad.push(e.message.slice(0, 100)));
            g.on('requestfailed', q => bad.push('no ' + q.url().slice(0, 110)));
            g.on('dialog', d => d.dismiss().catch(() => {}));
            try {
                await g.goto(`${SITE}games/${k}.html`, {waitUntil: 'domcontentloaded', timeout: 20000});
                if (g.url().includes('/offline/')) bad.push('is not there');
                await nap(500); await g.mouse.click(450, 350); await g.keyboard.press('Enter'); await nap(400);
            } catch (e) { bad.push(e.message.split('\n')[0]); }
            ok(!bad.length, `${k}: ${[...new Set(bad)].slice(0, 4).join(' | ')}`);
            await g.close().catch(() => {});
        }
    }));
    await end();
}

const run = {worker, page: offlinePage, games};
for (const k of parts.length ? parts : PARTS) try { await run[k](); } catch (e) { ok(false, `${k}: ${e.message.split('\n').slice(0, 2).join(' ')}`); }
rmSync(dir, {recursive: true});
console.log(failed ? `${failed} failed` : 'offline: all passed');
process.exit(failed ? 1 : 0);
