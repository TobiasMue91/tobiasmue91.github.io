#!/usr/bin/env node
// Saves that travel: saves.js, data/saves.json (util/saves.mjs), saves/ with its QR code, and the app's first start on an iPhone (homescreen.js).
//
//   node test/saves.mjs                 # everything, about 20 seconds: the parts run side by side
//   node test/saves.mjs rules           # one part: rules (no browser), box, page, app
//   node test/saves.mjs games           # not among them: every game plays a second, travels and opens elsewhere; two minutes. `games snake` for some
//
// Promises: (rules) every game has a line in data/saves.json that still fits its source, no key belongs to two pages. (box) what is packed comes out the
// same, wrapped, quoted or as the digits of the QR code; a text that was cut is refused; undo puts back every key, also after a full storage; the App
// Creator's key to a paid account and this browser's own lists never leave; dailies are joined; a game with markup in its save is left out, and an
// address brings no tools. (page) out by file, text and QR code, in by file, paste and address, nothing changes before the button, what was opened and the way back outlast a look at another page; of a game on both
// sides the older one is proposed and the choice is kept. (app) an iPhone's app asks once, takes the save, and the running game does not write over it; who starts afresh
// can still bring it in later.
// The QR code is read back with jsqr (`npm i --no-save jsqr`; skipped without it). Not checked: a real iPhone, a real camera.
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {NOTHING, WORK} from '../util/saves.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), need = createRequire(import.meta.url), args = process.argv.slice(2), PARTS = ['rules', 'box', 'page', 'app'];
const run = p => args.length ? args.includes(p) : PARTS.includes(p), read = f => readFileSync(join(ROOT, f), 'utf8'), list = JSON.parse(read('data/saves.json'));
let passed = 0, failed = 0;
const ok = (yes, what, more = '') => { if (yes) passed++; else { failed++; console.log('FAIL ' + what + (more ? '\n     ' + more : '')); } };

function rules() {
    const games = JSON.parse(read('data/games.json')).map(e => e.url.slice(0, -5)), tools = JSON.parse(read('data/tools.json')), owner = {};
    for (const g of games) ok(list[g] || NOTHING.includes(g), `${g} has no line in data/saves.json: node util/saves.mjs ${g.slice(6)}`);
    for (const t of WORK) ok(tools.some(e => e.id === t), `WORK in util/saves.mjs names ${t}, which is no tool`);
    for (const [page, keys] of Object.entries(list)) {
        if (!existsSync(join(ROOT, page + '.html'))) { ok(false, `data/saves.json: ${page} is gone`); continue; }
        const source = read(page + '.html');
        for (const k of keys) {
            const word = k.startsWith('kept.') ? k.slice(5) : k.replace(/\*$/, '');
            ok(source.includes(word), `${page} no longer mentions ${k}: node util/saves.mjs ${page.split('/').pop()}`);
            ok(!owner[k], `${k} belongs to ${owner[k]} and ${page}`);
            owner[k] = page;
        }
    }
    ok(!JSON.stringify(list).includes('api_config'), 'the App Creator’s key is listed as something to take along');
}

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    let f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (f.endsWith('/')) f += 'index.html';
    if (q.url === '/blank') return r.writeHead(200, {'content-type': 'text/html'}).end('<!doctype html><title>x</title>');
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
let B, chromium;
const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write']};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
async function profile(b, more = {}, app = false) {
    const c = await b.newContext({...PHONE, ...more});
    await c.route(u => !u.href.startsWith(B), r => r.abort());
    if (app) await c.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
    return c;
}
const until = async (f, what) => { for (let i = 0; i < 60; i++) { if (await f().catch(() => false)) return true; await new Promise(r => setTimeout(r, 100)); } ok(false, what); return false; };

async function box(b) {
    const c = await profile(b), p = await c.newPage();
    await p.goto(B + 'blank');
    await p.addScriptTag({url: B + 'saves.js'});
    const r = await p.evaluate(async () => {
        const out = {}, fill = o => { localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); }, all = () => Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage[k]])), J = JSON.stringify;
        const why = async (t, o) => { try { await Saves.read(t, o); return 'read'; } catch (e) { return e.code || String(e); } };
        const A = {'serpentine-v1': J({best: 12, name: 'Zoë 🐍 – "q" \\ '}), g2048: J({best: 4096}), 'liquidwar.daily.2026-12-28': '7', todo_v2_tasks: J([{text: 'Milk <b>now</b>'}]), theme: 'dark', 'daily.v1': J({v: 1, log: {'2026-12-26': {wordle: '2026-12-26'}, '2026-12-27': {wordle: '2026-12-27'}}}),
            'homescreen.v1': J({'games/snake': '2026-11-01', 'games/2048': 0, crosses: 1}), 'home.recent.v1': '[1]', 'tab.suika.v2': 'x', 'scribbleInn.rooms': J([{token:'secret-seat'}]), gptgames_app_creator_api_config: J({key: 'sk-secret'})};
        fill(A);
        const pack = await Saves.pack(), text = Saves.letter(pack.code, 'Everything');
        out.units = pack.units.sort().join();
        out.secret = JSON.stringify([...(await Saves.read(text)).units.values()]).match(/secret|recent|tab\.|homescreen/);
        const flat = p => J([...p.units].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([u, v]) => [u, Object.entries(v).sort()])), one = flat(await Saves.read(text));
        out.wrapped = one === flat(await Saves.read('> ' + text.replace(/(.{70})/g, '$1\r\n> ').replace(/> /g, ' ') + '\n\nSent from my iPhone'));
        out.digits = one === flat(await Saves.read(pack.short + pack.digits)) && /^\d+$/.test(pack.digits);
        out.cut = [await why(text.trim().slice(0, -1)), await why(text.trim().slice(0, -40)), await why(pack.code.replace(/.(?=.{30}$)/, x => x === 'A' ? 'B' : 'A')), await why(pack.short + pack.digits.slice(0, -4)), await why('hello'), await why(' '), await why(pack.code.replace('gptgames1', 'gptgames9'))].join();
        out.link = [...(await Saves.read(pack.code, {gamesOnly: true})).units.keys()].sort().join();
        // the other browser: another snake with a key the new one lacks, a day of its own, a tab that is open
        const Z = {'serpentine-v1': '{"best":1}', 'neon-serpent-save-v2': 'old', 'daily.v1': J({v: 1, log: {'2026-12-27': {sudoku: '2026-12-27'}, '2026-12-28': {snake: '2026-12-28'}}}), 'tab.g2048': 'me', kemari: '5', 'homescreen.v1': J({'games/snake': '2026-12-28'})};
        fill(Z);
        const before = J(all()), parcel = await Saves.read(text), undo = await Saves.bring(parcel, ['games/snake', 'games/2048', 'daily']);
        const now = all(), log = JSON.parse(now['daily.v1']).log;
        out.brought = now['serpentine-v1'] === A['serpentine-v1'] && !('neon-serpent-save-v2' in now) && now.g2048 === A.g2048 && now.kemari === '5' && !now.todo_v2_tasks && !now.theme;
        out.joined = J([Object.keys(log).sort(), Object.keys(log['2026-12-27']).sort()]);
        out.tab = now['tab.g2048']; out.since = JSON.parse(now['homescreen.v1'])['games/snake'];
        undo();
        out.undone = J(all()) === before;
        // no room: nothing changes
        fill(Z); try { for (let n = 1 << 20; n; n >>= 1) for (let i = 0; i < 12; i++) localStorage.setItem('fill' + n + i, 'x'.repeat(n)); } catch (e) { for (let n = 1 << 19; n; n >>= 1) try { localStorage.setItem('f' + n, 'x'.repeat(n)); } catch (e) { /* full */ } }
        const full = J(all()).length;
        parcel.units.set('games/2048', {g2048: 'y'.repeat(2e5)});
        try { await Saves.bring(parcel, ['games/snake', 'games/2048']); out.room = 'fitted?'; } catch (e) { out.room = e.code; }
        out.kept = J(all()).length === full && localStorage['serpentine-v1'] === Z['serpentine-v1'];
        // from a stranger
        fill({'serpentine-v1': '{"best":"<img src=x onerror=alert(1)>"}', 'neon-serpent-save-v2': 'fine', g2048: '{"a":"1 < 2 <3"}'});
        const odd = await Saves.read((await Saves.pack()).code);
        out.stranger = [...odd.units.keys()].join() + ' without ' + odd.refused.join();
        out.tricks = [];
        for (const v of [String.raw`{"n":"\u003cimg src=x>"}`, String.raw`{"a":"{\"n\":\"\\u003Csvg/onload=1>\"}"}`, '%3Cscript%3E', String.raw`{"n":"x\" onerror = alert(1) "}`, '{"u":"JavaScript:alert(1)"}']) {
            fill({g2048: v, kemari: '5'});
            const p = await Saves.read((await Saves.pack()).code);
            if (p.units.has('games/2048') || !p.units.has('games/ball_bouncing')) out.tricks.push(v);
        }
        fill({'eyesdown-daily-<img src=x>': '1'});
        try { await Saves.read((await Saves.pack()).code); out.tricks.push('a key'); } catch (e) { /* nothing left to bring */ }
        // a megabyte
        fill({notes: Array.from({length: 1e5}, (_, i) => (i * 7919 % 104729).toString(36)).join(' ')});
        const big = await Saves.pack(), much = localStorage.notes;
        out.big = (await Saves.read(big.code)).units.get('tools/online_notepad').notes === much;
        return out;
    });
    ok(r.units === 'daily,games/2048,games/liquid_war,games/snake,rest,tools/todo_list', 'the keys go to their pages', r.units);
    ok(!r.secret, 'a key that has to stay went along', String(r.secret));
    ok(r.wrapped, 'a text wrapped and quoted by a mail program is read');
    ok(r.digits, 'the digits of the QR code hold the same');
    ok(r.cut === 'cut,cut,cut,cut,none,empty,new', 'damaged texts are told apart', r.cut);
    ok(r.link === 'daily,games/2048,games/liquid_war,games/snake', 'an address brings games only', r.link);
    ok(r.brought, 'a save replaces the whole of the old one and nothing else');
    ok(r.joined === '[["2026-12-26","2026-12-27","2026-12-28"],["sudoku","wordle"]]', 'the finished dailies of both are joined', r.joined);
    ok(r.tab === 'moved' && r.since === '2026-11-01', 'an open tab lets go of its save, and the first day travels', r.tab + ' ' + r.since);
    ok(r.undone, 'undo puts everything back');
    ok(r.room === 'room' && r.kept, 'without room nothing changes', r.room + ' ' + r.kept);
    ok(r.stranger === 'games/2048 without games/snake', 'a game with a tag in its save is left out as a whole, one with "<3" is not', r.stranger);
    ok(!r.tricks.length, 'markup is found in its disguises, too', r.tricks.join(' | '));
    ok(r.big, 'a large text comes through');
    await c.close();
}

const SNAKE = {'serpentine-v1': '{"best":77}', g2048: '{"best":4096}', todo_v2_tasks: '[{"id":"a","text":"Milk"}]', 'homescreen.v1': '{"games/snake":"2026-11-01","games/2048":"2026-12-27"}'};
const seed = (p, o) => p.evaluate(o => { for (const k in o) localStorage.setItem(k, o[k]); }, o);
async function page(b) {
    const from = await profile(b), p = await from.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(B + 'blank'); await seed(p, SNAKE); await p.goto(B + 'saves/');
    await until(() => p.evaluate(() => document.querySelectorAll('#mine .slot').length === 3), 'saves/ shows the three pages that hold something');
    ok(await p.textContent('#count') === '2 games, 1 tool', 'it counts them', await p.textContent('#count'));
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#file')]), text = readFileSync(await file.path(), 'utf8');
    ok(/^gptgames-saves-\d{4}-\d\d-\d\d\.txt$/.test(file.suggestedFilename()) && /gptgames1z\./.test(text), 'the file has a name and holds the saves', file.suggestedFilename());
    await p.click('#copy'); await until(async () => /gptgames1z\./.test(await p.evaluate(() => navigator.clipboard.readText())), 'the text is on the clipboard');
    await p.click('#code'); await until(() => p.isVisible('#qrPic'), 'the QR code is there');
    let link = null;
    const dots = await p.evaluate(() => { const c = document.getElementById('qrPic'); return {n: c.width, d: [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data]}; });
    try { const j = need('jsqr'), g = (j.default || j)(Uint8ClampedArray.from(dots.d), dots.n, dots.n); link = g && g.data; ok(/^https:\/\/www\.gptgames\.dev\/saves\/#gptgames1n\.\d+$/.test(link), 'the QR code reads as an address', String(link).slice(0, 80)); }
    catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; console.log('     jsqr is not here: the QR code was drawn but not read (npm i --no-save jsqr)'); }
    if (!link) link = 'x#' + await p.evaluate(async () => { const x = await Saves.pack(['games/snake', 'games/2048']); return x.short + x.digits; });
    await p.click('#all'); ok(await p.isDisabled('#file') && /0 of 3/.test(await p.textContent('#count')), 'with nothing ticked there is nothing to save');

    // in: the address of the QR code, on a phone where Snake was opened yesterday and 2048 is new
    const to = await profile(b), q = await to.newPage();
    q.on('pageerror', e => errors.push(e.message));
    await q.goto(B + 'saves/'); await until(async () => await q.textContent('#count') === 'Empty' && q.isVisible('#none'), 'an empty browser says so');
    ok(await q.evaluate(() => document.getElementById('in').getBoundingClientRect().top < document.getElementById('out').getBoundingClientRect().top), 'on an empty phone the way in stands first');
    await seed(q, {'serpentine-v1': '{"best":3}', 'homescreen.v1': '{"games/snake":"2026-12-27"}'});
    await q.goto(B + 'blank'); await q.goto(B + 'saves/#' + link.split('#')[1]);
    await until(() => q.isVisible('#bring'), 'the address shows what it brings');
    ok(await q.evaluate(() => localStorage['serpentine-v1']) === '{"best":3}', 'nothing changes before the tap');
    ok(await q.isChecked('.pair input >> nth=1') && /Bring in 2 saves/.test(await q.textContent('#bring')), 'of a game on both sides the older one is proposed', await q.textContent('#bring'));
    await q.click('.pair label >> nth=0'); await q.click('#bring');
    await until(() => q.isVisible('#undo'), 'it is brought in');
    ok(await q.evaluate(() => localStorage['serpentine-v1'] + localStorage.g2048 + localStorage.todo_v2_tasks) === '{"best":3}{"best":4096}undefined', 'the choice is kept and a tool does not come by an address');
    ok(!(await q.evaluate(() => location.hash)), 'the address is empty again');
    // the file, everything, and back
    await q.click('#away');
    await q.setInputFiles('#pick', {name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(text)});
    await until(() => q.isVisible('#bring'), 'the file is opened');
    await q.goto(B + 'blank'); await q.goto(B + 'saves/'); await until(() => q.isVisible('#bring'), 'who leaves to compare finds the file still open');
    await q.click('.pair label >> nth=1'); await q.click('#bring');
    await until(async () => await q.evaluate(() => localStorage['serpentine-v1'] + localStorage.todo_v2_tasks) === '{"best":77}[{"id":"a","text":"Milk"}]', 'the file brings the tool, too');
    await q.goto(B + 'blank'); await q.goto(B + 'saves/'); await until(() => q.isVisible('#undo'), 'who leaves to look at the game can still undo');
    await q.click('#undo'); await until(async () => await q.evaluate(() => localStorage['serpentine-v1'] + localStorage.todo_v2_tasks) === '{"best":3}undefined', 'undo on the page');
    await q.click('#away'); await q.evaluate(t => navigator.clipboard.writeText(t), text.slice(0, -30)); await q.click('#paste');
    await until(async () => /cut off/.test(await q.textContent('#inSay')), 'a text that was cut is named as such');
    ok(!errors.length, 'saves/ runs without an error', errors.join(' | '));
    await from.close(); await to.close();
}

const dialog = (p, press) => p.evaluate(s => { const h = [...document.body.children].filter(x => x.shadowRoot && x.shadowRoot.querySelector('dialog')).at(-1); if (h && s) h.shadowRoot.querySelector(s).click(); return h ? h.shadowRoot.querySelector('dialog').innerText : null; }, press);
async function app(b) {
    // two with onetab.js and a save as they go, one without, one tool
    const cases = [['games/time_travel_agency', 'departures:v1', {coins: 7777}], ['games/interactive_buddy', 'gptgames.interactive_buddy.v2', {cash: 4711}], ['games/2048', 'g2048', {best: 4321}], ['tools/todo_list', 'todo_v2_tasks', null]];
    for (const [g, key, mark] of cases) {
        const c = await profile(b, {userAgent: IPHONE}), p = await c.newPage(), name = g.split('/')[1];
        await p.goto(B + g + '.html', {waitUntil: 'domcontentloaded'}); await p.waitForTimeout(400); await p.goto(B + 'saves/');
        await p.waitForFunction(() => window.Saves);
        const code = await p.evaluate(async ([k, m]) => { localStorage.setItem(k, JSON.stringify(m ? {...JSON.parse(localStorage[k] || '{}'), ...m} : [{id: 'a1', text: 'Milk', done: false}])); return (await Saves.pack()).code; }, [key, mark]);
        await c.close();
        const a = await profile(b, {userAgent: IPHONE}, true), r = await a.newPage(), errors = [];
        r.on('pageerror', e => errors.push(e.message));
        await r.goto(B + g + '.html');
        if (!await until(async () => /in Safari before/.test(await dialog(r)), name + ': the app asks at its first start')) { await a.close(); continue; }
        await r.evaluate(() => navigator.clipboard.writeText('hello')); await dialog(r, '.ok');
        await until(async () => /no save to paste/.test(await dialog(r)), name + ': another text on the clipboard is named');
        // some games write once more on leaving, and a new one has nothing but an empty game to write
        await r.evaluate(k => addEventListener('pagehide', () => { localStorage.setItem(k, '{"best":0}'); localStorage.removeItem('homescreen.v1'); }), key);
        await r.evaluate(t => navigator.clipboard.writeText(t), code); await dialog(r, '.ok');
        await until(async () => await dialog(r) === null && await r.evaluate(() => 'homescreen.v1' in localStorage), name + ': the save is taken');
        await r.waitForTimeout(500); await r.goto(B + 'blank');
        const got = await r.evaluate(k => localStorage[k], key);
        ok(mark ? JSON.parse(got || '{}')[Object.keys(mark)[0]] >= Object.values(mark)[0] : /Milk|a1/.test(got), name + ': the running page did not write over it', String(got).slice(0, 120));
        await r.goto(B + g + '.html'); await r.waitForTimeout(500);
        ok(await dialog(r) === null, name + ': it asks once');
        ok(!errors.length, name + ' runs without an error', errors.join(' | '));
        await a.close();
    }
    // the steps on the iPhone begin with the copy; who starts the app without it finds a row for it later
    {
        const g = 'tools/todo_list', list = '[{"id":"a1","text":"Milk","done":false}]', c = await profile(b, {userAgent: IPHONE}), p = await c.newPage(), a = await profile(b, {userAgent: IPHONE}, true), r = await a.newPage();
        const row = (q, press) => q.evaluate(go => { const h = [...document.querySelectorAll('*')].flatMap(e => [e, ...(e.shadowRoot ? e.shadowRoot.querySelectorAll('*') : [])]).find(e => e.localName === 'home-screen' && !e.hidden && e.shadowRoot); if (h && go) h.shadowRoot.querySelector('.add').click(); return h ? h.shadowRoot.querySelector('.row').innerText + '|' + [...h.shadowRoot.querySelectorAll('dialog li')].map(x => x.innerText).join('|') : ''; }, press);
        await p.goto(B + 'blank'); await seed(p, {todo_v2_tasks: list, 'homescreen.v1': '{"tools/todo_list":"2026-01-02"}'}); await p.goto(B + g + '.html');
        await until(() => row(p, true), 'the offer stands on the to-do list'); await until(async () => /^[^|]*\|Take what you have here along/.test(await row(p)), 'the first step on an iPhone is to copy the save');
        await p.evaluate(() => { for (const e of [...document.querySelectorAll('*')].flatMap(e => [e, ...(e.shadowRoot ? e.shadowRoot.querySelectorAll('*') : [])])) if (e.localName === 'home-screen' && e.shadowRoot && e.shadowRoot.querySelector('li .plain')) e.shadowRoot.querySelector('li .plain').click(); });
        let code = ''; await until(async () => /gptgames1z/.test(code = await p.evaluate(() => navigator.clipboard.readText())), 'the step copies it');
        await r.goto(B + g + '.html'); await until(() => dialog(r), 'the app asks'); await dialog(r, '.plain');
        await until(async () => /Bring in .*Safari/.test(await row(r)), 'who starts fresh finds the way to bring it later');
        await r.evaluate(t => navigator.clipboard.writeText(t), code); await row(r, true); await until(async () => /replaces what is/.test(await dialog(r)), 'and is told what it replaces'); await dialog(r, '.ok');
        await until(() => r.evaluate(l => localStorage.todo_v2_tasks === l || /Milk/.test(localStorage.todo_v2_tasks), list), 'it comes in later, too');
        // what was in the app comes back by "Undo", and the way in stands there again
        await until(async () => /unless you undo/.test(await dialog(r)), 'the app says that something is gone'); await dialog(r, '.plain');
        await until(async () => !/Milk/.test(await r.evaluate(() => localStorage.todo_v2_tasks || '')) && /Bring in .*Safari/.test(await row(r)), 'undo in the app');
        await row(r, true); await until(async () => /replaces what is/.test(await dialog(r)), 'it can be brought once more'); await dialog(r, '.ok');
        await until(async () => /unless you undo/.test(await dialog(r)), 'and is in again'); await dialog(r, '.ok');
        await r.goto(B + g + '.html'); await r.waitForTimeout(700); ok(!await row(r) && await dialog(r) === null && /Milk/.test(await r.evaluate(() => localStorage.todo_v2_tasks)), 'after that nothing is offered any more', await row(r));
        await c.close(); await a.close();
    }
    // nobody else is asked: an Android app, Safari itself, the app of the whole site
    for (const [what, more, standalone, store] of [['Android', {}, true, {}], ['Safari', {userAgent: IPHONE}, false, {}], ['the app of the whole site', {userAgent: IPHONE}, true, {'home.recent.v1': '[]'}]]) {
        const c = await profile(b, more, standalone), p = await c.newPage();
        await p.goto(B + 'blank'); await seed(p, store); await p.goto(B + 'games/2048.html'); await p.waitForTimeout(700);
        ok(await dialog(p) === null, what + ' is not asked');
        await c.close();
    }
}

// every game once: a second of taps, packed, opened in an empty browser
async function games(names) {
    const todo = Object.keys(list).filter(p => p.startsWith('games/') && (!names.length || names.includes(p.slice(6)))), quiet = [];
    await Promise.all([0, 1, 2, 3].map(async i => {
        const b = await chromium.launch();
        const box = async c => { const s = await c.newPage(); await s.goto(B + 'blank'); await s.addScriptTag({url: B + 'saves.js'}); return s; };
        for (let g; g = todo.shift();) try {
            const c = await profile(b), p = await c.newPage();
            p.on('dialog', d => d.dismiss().catch(() => {}));
            await p.goto(B + g + '.html', {waitUntil: 'domcontentloaded', timeout: 15000}); await p.waitForTimeout(300);
            await p.evaluate(() => { for (const x of [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled).slice(0, 3)) try { x.click(); } catch (e) { /* its own affair */ } }).catch(() => {});
            for (const [x, y] of [[195, 430], [120, 300], [260, 350], [195, 560]]) await p.touchscreen.tap(x, y).catch(() => {});
            await p.waitForTimeout(300);
            const s = await (await p.goto(B + 'blank'), box(c)), r = await s.evaluate(async () => { const h = await Saves.here(); return {code: (await Saves.pack()).code, units: [...h.units.keys()], stray: Object.keys(h.units.get('rest') || {})}; });
            await c.close();
            ok(!r.stray.length, `${g}: keys nobody claims: node util/saves.mjs ${g.slice(6)}`, r.stray.join(' '));
            if (!r.units.includes(g)) { quiet.push(g.slice(6)); continue; }
            const d = await profile(b), t = await box(d), errors = [];
            ok(await t.evaluate(async ([code, g]) => { const p = await Saves.read(code); await Saves.bring(p, [...p.units.keys()]); return Saves.same((await Saves.here()).units.get(g) || {}, p.units.get(g) || {}); }, [r.code, g]), g + ' arrives as it left');
            const o = await d.newPage();
            o.on('pageerror', e => errors.push(e.message));
            await o.goto(B + g + '.html', {waitUntil: 'domcontentloaded', timeout: 15000}); await o.waitForTimeout(400);
            ok(!errors.filter(e => !/is not defined/.test(e)).length, g + ' opens with the save it was brought', errors.join(' | '));
            await d.close();
        } catch (e) { ok(false, g, e.message.slice(0, 160)); }
        await b.close();
    }));
    if (quiet.length) console.log('nothing saved after a second of play: ' + quiet.sort().join(', '));
}

if (run('rules')) rules();
if (args[0] === 'games' || PARTS.slice(1).some(run)) {
    ({chromium} = need('playwright'));
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    B = `http://127.0.0.1:${server.address().port}/`;
    // a browser each, because the clipboard is the browser's
    await Promise.all([['box', box], ['page', page], ['app', app]].filter(([n]) => run(n)).map(async ([n, f]) => { const b = await chromium.launch(); try { await f(b); } catch (e) { ok(false, n + ' stopped', e.stack.slice(0, 500)); } await b.close(); }));
    if (args[0] === 'games') await games(args.slice(1));
    server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
