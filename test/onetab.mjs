// The same page open in two tabs: neither loses what was done in the other.
//   node test/onetab.mjs                 # onetab.js itself, every game that loads it, the Hourly Rate Calculator
//   node test/onetab.mjs suika worms     # named pages only
//   node test/onetab.mjs --site=/path    # against another copy of the site
//
// Promises. onetab.js: the tab looked at last owns the save; what a tab in the background writes or removes is dropped,
// a tab opened in the background owns nothing yet, a tab come back to reloads once if the save has changed and not at all
// if it has not, other keys are left alone, and a full or refused localStorage stops nobody from playing.
// Each game: an address that names a game does not deal it again over a newer one; the keys in `data-save` are the ones it saves under; an old tab, left and later closed, does not write over
// what a second tab has stored since; coming back to the old tab takes the newer save without an error.
// The Hourly Rate Calculator: entries and clients added in two tabs are all there, and undo touches only its own.
// Headless Chromium hides no tab, so document.hidden is stubbed. Needs Playwright's Chromium, no server. About 90 seconds.
// Timberbound and Bottom of the Sea fetch three.js from its host; without a network they are the two that fail.
import {createServer} from 'node:http';
import {readFileSync, readdirSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site='));
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const names = args.filter(a => !a.startsWith('--')), wanted = n => !names.length || names.includes(n);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg'};
const BARE = '<!doctype html><script src="/onetab.js" data-save="one two.*"></script><script>window.first = localStorage.getItem("one")</script>';
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(ROOT, path);
    if (path === '/bare') return r.writeHead(200, {'content-type': 'text/html'}).end(BARE);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();

let passed = 0, failed = 0;
const check = (page, ok, what, detail = '') => {
    if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${page}: ${what}`); }
    else { failed++; console.error(`FAIL ${page}: ${what} ${detail}`); }
};

// A browser profile whose tabs can be put in the background and brought back.
async function profile(name, net) {
    const context = await browser.newContext({viewport: net ? {width: 480, height: 320} : {width: 1100, height: 800}});
    if (!net) await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    await context.addInitScript(() => {
        let hidden = /[?&]hidden/.test(location.search) && performance.getEntriesByType('navigation')[0].type !== 'reload', raf = window.requestAnimationFrame;
        const slow = new Set(), every = window.setInterval;
        Object.defineProperty(document, 'hidden', {get: () => hidden});
        Object.defineProperty(document, 'visibilityState', {get: () => hidden ? 'hidden' : 'visible'});
        window.setInterval = (f, ms, ...a) => { if (ms >= 2000 && typeof f === 'function') slow.add(() => f(...a)); return every(f, ms, ...a); };
        window.requestAnimationFrame = f => hidden ? 0 : raf(f);
        window.t_show = on => { hidden = !on; document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); };
        window.t_later = () => { for (const f of slow) try { f(); } catch {} };
    });
    // Drawing a 3D world in software takes minutes and says nothing about its save.
    if (net) await context.addInitScript(() => { for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear', 'texImage2D', 'texSubImage2D', 'generateMipmap']) WebGL2RenderingContext.prototype[n] = () => {}; });
    const tab = async path => {
        const p = await context.newPage();
        p.loads = 0; p.on('load', () => p.loads++);
        p.on('pageerror', e => check(name, false, 'no error on the page', e.message));
        await p.goto(base + path, {waitUntil: 'load', timeout: 30000});
        return p;
    };
    return {context, tab};
}
const show = (p, on) => p.evaluate(on => t_show(on), on);
const put = (p, k, v) => p.evaluate(([k, v]) => localStorage.setItem(k, v), [k, v]);
const get = (p, k) => p.evaluate(k => localStorage.getItem(k), k);

async function script() {
    const name = 'onetab.js', {context, tab} = await profile(name);
    const a = await tab('bare'); await put(a, 'one', '1'); await put(a, 'two.x', 'x');
    check(name, await get(a, 'one') === '1', 'a tab alone saves');
    await show(a, false); await put(a, 'one', '2');
    check(name, await get(a, 'one') === '2', 'also in the background, as long as no other is open');
    const c = await tab('bare?hidden'); await put(c, 'one', 'c');
    check(name, await get(a, 'one') === '2', 'a tab opened in the background does not own the save');
    await put(a, 'one', '3');
    await show(c, true); await c.waitForTimeout(700);
    check(name, c.loads === 2 && await c.evaluate(() => first) === '3', 'looked at, it takes the save as it is by then', c.loads);
    await put(c, 'one', '4'); await put(a, 'one', 'old'); await a.evaluate(() => { localStorage.removeItem('one'); localStorage.removeItem('two.x'); });
    check(name, await get(c, 'one') === '4' && await get(c, 'two.x') === 'x', 'what the tab left behind writes or removes is dropped');
    await put(a, 'theme', 'dark'); await a.evaluate(() => sessionStorage.setItem('one', 's'));
    check(name, await get(c, 'theme') === 'dark' && await a.evaluate(() => sessionStorage.getItem('one')) === 's', 'other keys and sessionStorage are left alone');
    await show(c, false); await put(c, 'one', '5'); await show(a, true); await put(c, 'one', '6'); await a.waitForTimeout(700);
    check(name, a.loads === 2 && await a.evaluate(() => first) === '6', 'come back to, it reloads with what the other tab saved on leaving', a.loads);
    await show(a, false); await show(c, true); await c.waitForTimeout(700);
    check(name, c.loads === 2, 'nothing changed, nothing reloads', c.loads);
    await put(c, 'one', '7');
    check(name, await get(a, 'one') === '7', 'and the save is its own again');
    await show(a, true); await a.waitForTimeout(700); const loads = c.loads; await put(c, 'one', '8'); await c.waitForTimeout(700);
    check(name, c.loads === loads && await get(c, 'one') === '8', 'side by side, a tab that saves while it has the focus takes over, and that save is not lost', await get(c, 'one'));
    await put(a, 'one', '9'); await a.waitForTimeout(700);
    check(name, a.loads === 4 && await a.evaluate(() => first) === '8', 'unless the other one has changed it', a.loads);
    await show(a, false); await show(c, false); await show(c, true); await c.waitForTimeout(700); a.loads = 2;
    await a.evaluate(() => dispatchEvent(new Event('focus'))); await a.waitForTimeout(700);
    check(name, a.loads === 2, 'a tab that is not shown does not take it');
    await context.close();

    const full = await profile(name), d = await full.tab('bare'); await put(d, 'one', '1'); await show(d, false);
    const e = await full.context.newPage();
    await e.addInitScript(() => { const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith('tab.')) throw new DOMException('full', 'QuotaExceededError'); return s.call(this, k, v); }; });
    await e.goto(base + 'bare'); await put(e, 'one', '2');
    check(name, await get(e, 'one') === '2', 'with no room for its own note it still lets the game save');
    const g = await full.context.newPage(); let threw = 0; g.on('pageerror', x => { if (!/first/.test(x.message)) threw++; });
    await g.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('denied', 'SecurityError'); }}));
    await g.goto(base + 'bare');
    check(name, await g.evaluate(() => { sessionStorage.setItem('k', 'v'); return sessionStorage.getItem('k'); }) === 'v', 'refused localStorage: the script steps aside');
    await full.context.close();
}

// What it takes, beyond a few clicks and keys, until these have something to save.
const PLAY = {
    scribble_inn: p => p.evaluate(() => partyStart(GAMES.get('fake-artist'), ['Ada', 'Sam', 'Bo'])),
    firefly_jar: p => p.evaluate(() => save()),
    icy_tower: async p => {
        // always tower 7: in one of a few others no floor hangs where this blind climb jumps
        if (await p.evaluate(() => strikeAnywhere.state === 'title')) await p.click('#startBtn');
        await p.evaluate(() => { if (!strikeAnywhere.S.top) strikeAnywhere.begin(7); });
        await p.keyboard.down('ArrowRight'); await p.keyboard.down('Space');
        await p.waitForFunction(() => strikeAnywhere.S.top > 0); await p.keyboard.up('Space'); await p.keyboard.up('ArrowRight');
    },
    worms: async p => { await p.click('#startBtn'); await p.waitForFunction(() => S && ui.screen === 'play'); await p.waitForTimeout(500); },
    jigsaw: async p => { await p.click('#go'); await p.waitForFunction(() => { dispatchEvent(new Event('pagehide')); return Object.keys(localStorage).some(k => k.startsWith('lastpiece.save.')); }, null, {polling: 300}); },
    contents_may_vary: async p => { await p.locator('#tGo').click({timeout: 1500}).catch(() => {}); await p.waitForTimeout(2500); },
    bicycle_ride: p => p.waitForFunction(() => { if (!window.YR?.loaded) return false; if (YR.mode === 'cover') document.getElementById('go').click(); dispatchEvent(new Event('pagehide')); return localStorage.getItem('bicycle_ride.v1'); }, null, {polling: 300, timeout: 45000}),
    timberbound: p => p.waitForFunction(() => { dispatchEvent(new Event('beforeunload')); return localStorage.getItem('timberbound_r1_first_cut'); }, null, {polling: 500, timeout: 45000}),
    bottom_of_the_sea: p => p.waitForTimeout(2500),
    cul_de_slash: p => p.waitForFunction(() => { if (!window.K || !K.G || !document.getElementById('go').checkVisibility() && K.V.scr === 'title') return false; if (K.V.scr === 'title') document.getElementById('go').click(); K.save(); return localStorage.getItem('cul_de_slash'); }, null, {timeout: 60000}),
    mushy_peas: p => p.waitForFunction(() => { if (!window.PEASVIEW?.ready) return false; if (PEASVIEW.V.mode === 'title') { PEASVIEW.V.noLock = true; document.getElementById('play').click(); } dispatchEvent(new Event('pagehide')); return localStorage.getItem('mushy_peas.v1'); }, null, {polling: 300, timeout: 45000})
};
const LIBRARY = ['cul_de_slash', 'timberbound', 'bottom_of_the_sea', 'mushy_peas', 'bicycle_ride'];    // nothing runs in the first three without three.js, so other hosts are let in; none of them draws

async function game(name, keys) {
    const {context, tab} = await profile(name, LIBRARY.includes(name)), a = await tab(`games/${name}.html`);
    a.setDefaultTimeout(20000);
    await a.waitForTimeout(400);
    await a.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.offsetParent && /play|start|begin|new|go|deal|continue/i.test(b.textContent)); if (b) b.click(); });
    await a.waitForTimeout(400);
    for (const [x, y] of [[550, 400], [450, 300], [650, 480], [550, 620]]) { await a.mouse.click(x, y); await a.waitForTimeout(100); }
    for (const k of ['ArrowRight', 'Space', 'ArrowUp', 'Enter']) await a.keyboard.press(k);
    await a.waitForTimeout(400);
    await PLAY[name]?.(a);
    await show(a, false); await a.evaluate(() => t_later());
    // The second tab is one of the page's own, held at the point where the game has not run: only onetab.js has.
    await context.route(u => u.pathname === '/second', r => r.fulfill({contentType: 'text/html', body: `<!doctype html><script src="/onetab.js" data-save="${keys}"></script>`}));
    const b = await tab('second');
    const ours = keys.split(' ').map(k => k.replace(/\*$/, ''));
    const marks = await b.evaluate(ours => {
        const m = {};
        for (const k of Object.keys(localStorage)) if (ours.some(o => k.startsWith(o)) && /^\s*[{[]/.test(localStorage.getItem(k))) localStorage.setItem(k, m[k] = localStorage.getItem(k) + ' ');
        return m;
    }, ours);
    const kept = async p => (await p.evaluate(m => Object.keys(m).filter(k => localStorage.getItem(k) !== m[k]), marks)).join();
    check(name, Object.keys(marks).length, 'the game has saved under a key named in data-save');
    await a.evaluate(() => t_later()); await a.waitForTimeout(200);
    check(name, !await kept(b), 'the old tab in the background writes nothing over the newer save', await kept(b));
    if (Object.keys(marks).length) {
        await show(b, false); await show(a, true);
        for (let i = 0; i < 80 && a.loads < 2; i++) await a.waitForTimeout(250);
        await a.waitForTimeout(600);
        check(name, a.loads === 2, 'come back to, it takes the newer save, once', `${a.loads - 1} reloads`);
        await show(a, false); await b.evaluate(() => t_show(true)); await b.waitForTimeout(600);
        await b.evaluate(m => { for (const k in m) { localStorage.setItem(k, m[k]); } }, marks);
    }
    await a.goto('about:blank'); await b.waitForTimeout(150);
    check(name, !await kept(b), 'nor when it is closed', await kept(b));
    await context.close();
}

// An address that names a game must not deal that one again over the game played since in another tab.
const NAMED = {
    sudoku: ['?d=easy&seed=11', '?d=easy&seed=22', 'sudoku.v2.save', o => [o.seed, o.difficulty]],
    rubiks_cube: ['?level=easy&seed=11', '?level=easy&seed=22', 'rubik.v2', o => [o.run?.level, o.run?.seed]],
    freecell: ['?deal=617', '?deal=777', 'gptgames.freecell.v2', o => [o.cur?.n]],
    peggle: ['?pattern=11', '?pattern=22', 'pegfever.v2', o => [o.game?.id]],
    suika: ['?seed=11', '?seed=22', 'suika.v2', o => [o.jars.fruit.game?.seed]],
    webcraft: ['?seed=411110', '?seed=51659', 'lanternfall.last', o => [o]]
};
async function named(name, [one, two, key, which]) {
    const {context, tab} = await profile(name), stored = async p => { const v = await get(p, key); return v ? which(JSON.parse(v)).join() : ''; };
    const play = async p => { await p.waitForTimeout(1200); for (const [x, y] of [[640, 400], [500, 300], [760, 480]]) { await p.mouse.click(x, y); await p.keyboard.press('5'); await p.waitForTimeout(150); } await p.waitForTimeout(300); await show(p, false); };
    const a = await tab(`games/${name}.html${one}`); await play(a); const first = await stored(a);
    const b = await tab(`games/${name}.html${two}`); await play(b); const second = await stored(b);
    check(name, first && second && first !== second, 'two addresses, two games', `${first} / ${second}`);
    await show(a, true); for (let i = 0; i < 40 && a.loads < 2; i++) await a.waitForTimeout(250);
    await a.waitForTimeout(1200); await show(a, false); await a.goto('about:blank');
    check(name, await stored(b) === second, 'the first tab goes on with the game of the second, not with its address', `${await stored(b)} for ${second}`);
    await context.close();
}

async function hourly() {
    const name = 'hourly_rate_calculator', {context, tab} = await profile(name), url = `tools/${name}.html?rate=50&hours=2&cur=USD`;
    const a = await tab(url), b = await tab(url);
    const log = async p => (await p.evaluate(() => JSON.parse(localStorage.getItem('hourlyRate:log') || '[]').map(e => e.notes))).join();
    const save = async (p, note) => { await p.evaluate(() => { document.getElementById('extra').open = true; }); await p.fill('#note', note); await p.click('#save'); await p.waitForTimeout(150); };
    await save(a, 'one'); await save(b, 'two'); await save(a, 'three');
    check(name, await log(a) === 'three,two,one', 'entries saved in two tabs are all in the log', await log(a));
    const listed = p => p.locator('ul.entries li').count();
    check(name, await listed(a) === 3 && await listed(b) === 3, 'and both tabs show them', `${await listed(a)} ${await listed(b)}`);
    await a.locator('ul.entries li').nth(1).getByText('Delete', {exact: true}).click(); await save(b, 'four');
    check(name, await log(a) === 'four,three,one', 'one is deleted, one added', await log(a));
    await a.click('#toastAct'); await a.waitForTimeout(150);
    check(name, (await log(a)).split(',').sort().join() === 'four,one,three,two', 'undo brings back the one and keeps the other', await log(a));
    const client = async (p, n) => { await p.selectOption('#client', '+'); await p.fill('#newName', n); await p.fill('#newRate', '60'); await p.click('#newAdd'); await p.waitForTimeout(150); };
    await client(a, 'Acme'); await client(b, 'Birch');
    check(name, await a.evaluate(() => JSON.parse(localStorage.getItem('hourlyRate:clients')).map(c => c.name).join()) === 'Acme,Birch', 'so are clients');
    check(name, await a.locator('#client').inputValue() !== '' && await a.locator('#client option').count() === 4, 'and the one chosen in a tab stays chosen');
    await a.getByText('Clear log').click(); await a.getByText('Delete all').click(); await save(b, 'five'); await a.click('#toastAct'); await a.waitForTimeout(150);
    check(name, (await log(a)).split(',').length === 5, 'undoing "Clear log" keeps what came after it', await log(a));
    await context.close();
}

const todo = [];
if (wanted('onetab.js')) todo.push(['onetab.js', script]);
if (wanted('hourly_rate_calculator')) todo.push(['hourly_rate_calculator', hourly]);
for (const f of readdirSync(join(ROOT, 'games')).filter(f => f.endsWith('.html'))) {
    const n = f.slice(0, -5), html = readFileSync(join(ROOT, 'games', f), 'utf8'), tag = html.match(/<script src="\.\.\/onetab\.js" data-save="([^"]+)"><\/script>/);
    if (!tag || !wanted(n)) continue;
    check(n, html.indexOf(tag[0]) < html.search(/<script(?! src="\.\.\/| data-iphone| data-older| type="application)/), 'onetab.js comes before the page’s own scripts');
    todo.push([n, () => game(n, tag[1])]);
    if (NAMED[n]) todo.push([n, () => named(n, NAMED[n])]);
}
await Promise.all(Array.from({length: 4}, async () => { for (let t; t = todo.shift();) await t[1]().catch(e => check(t[0], false, 'ran to the end', e.message.split('\n')[0])); }));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
