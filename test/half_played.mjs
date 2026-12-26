// A round left half-played is still there on the next visit. Phones drop pages they no longer show, and a reload is
// what the player gets when they come back.
//   node test/half_played.mjs                       # every game below
//   node test/half_played.mjs minesweeper           # named games only
//   node test/half_played.mjs --site=/path/to/copy  # against another copy of the site
//
// Promises, for each game: a round under way comes back, from two reloads in a row, exactly as it was left (board, clock, settings, whose turn) and
// can be played on; a round that is over, or that the player gave up for a new one, does not come back; a damaged or
// foreign save starts a fresh round and throws nothing; without storage the game still plays. Extra per game: Connect
// Four's computer still answers when the page went while it was thinking; Mastermind's daily code and free game do not
// disturb each other; Peg Fever
// also brings back the tiles already fired; Color Flood keeps to the board an address asks for, and drops yesterday's daily board; Shopfloor
// comes back with its clock stopped.
// The other board and card games keep their rounds too; their own suites or pages look after that.
// Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site='));
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const names = args.filter(a => !a.startsWith('--'));
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/games/`;

let passed = 0, failed = 0;
const checker = game => (ok, what, detail = '') => {
    if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${game}: ${what}`); }
    else { failed++; console.error(`FAIL ${game}: ${what} ${detail}`); }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const GAMES = {
    async minesweeper(p, {check, open, reload, damaged}) {
        const look = () => p.evaluate(() => ({cells: [...document.querySelectorAll('#minesweeper td')].map(t => t.className + t.textContent).join(), left: document.getElementById('mines-left').textContent, preset: document.querySelector('#levels [aria-pressed=true]').dataset.level, noGuess: document.getElementById('noguess').checked}));
        const clock = () => p.evaluate(() => +document.getElementById('timer').textContent);
        const cell = i => p.locator(`td[data-i="${i}"]`);
        await open();
        await p.click('[data-level=intermediate]'); await p.check('#noguess'); await p.click('text=New Game');
        await cell(120).click();
        const mines = await p.evaluate(() => [...game.mine].map((m, i) => m ? i : -1).filter(i => i >= 0));
        await cell(mines[0]).click({button: 'right'}); await cell(mines[1]).click({button: 'right'});
        await p.click('#flag-mode');
        await p.waitForFunction(() => +document.getElementById('timer').textContent >= 2);
        const was = await look(), t = await clock();
        await reload();
        check(same(await look(), was), 'the board, its flags and settings come back');
        check(await p.getAttribute('#flag-mode', 'aria-pressed') === 'true', 'flag mode is still on, so no tap meant as a flag opens a mine');
        await p.click('#flag-mode');
        check(await clock() >= t && await clock() <= t + 2, 'the clock goes on from where it was', `${t} -> ${await clock()}`);
        check(same(await p.evaluate(() => [...game.mine].map((m, i) => m ? i : -1).filter(i => i >= 0)), mines), 'the mines are where they were');
        await p.waitForFunction(t => +document.getElementById('timer').textContent > t + 1, t);
        check(true, 'the clock runs');
        await p.evaluate(() => { for (let i = 0; i < game.N; i++) if (!game.mine[i] && game.state[i] === 0) primary(i); });
        check(await p.evaluate(() => game.status) === 'won', 'it can be played to its end');
        await reload();
        check(await p.evaluate(() => game.status) === 'ready', 'a finished board does not come back');
        await cell(5).click();
        const tab = await p.context().newPage(); await tab.goto(p.url());
        await tab.evaluate(() => primary([...game.mine].indexOf(1)));
        check(await tab.evaluate(() => game.status) === 'lost', 'the same game is lost in a second tab'); await tab.close();
        await reload();
        check(await p.evaluate(() => game.status) === 'ready', 'and the first tab does not bring it back');
        await cell(5).click(); await p.click('text=New Game'); await reload();
        check(await p.evaluate(() => game.status) === 'ready', 'nor does one given up');
        check((await look()).preset === 'intermediate', 'the settings stay');
        await damaged('minesweeper', ['{"rows":9,"cols":9,"mines":10,"game":{"W":9,"H":9,"M":10,"mine":"01","state":"2"}}', '{"rows":9,"cols":9,"mines":10,"game":7}'], () => p.evaluate(() => game.status === 'ready' && document.querySelectorAll('td').length === 81));
    },

    async mastermind(p, {check, open, reload, damaged}) {
        const look = () => p.evaluate(() => ({mode: G.mode, code: G.code, rows: G.rows, cur: G.cur, slots: G.slots, colors: G.colors, over: G.over, pegs: [...document.querySelectorAll('#rows .peg')].length, keys: document.querySelectorAll('.kp').length}));
        const guess = async g => { for (const c of g) await p.keyboard.press(String(c + 1)); await p.keyboard.press('Enter'); await p.waitForFunction(() => !G.busy); };
        // a row that is not the code, not a repeat and good for n different rows
        const wrong = n => p.evaluate(n => { const c = G.code.slice(); c[0] = (c[0] + n) % G.colors; return c; }, n);
        await open();
        await guess(await wrong(1));
        const daily = await look();
        await p.evaluate(() => { settings.colors = 8; });
        await p.click('#mFree');
        await guess(await wrong(1)); await guess(await wrong(2));
        await p.keyboard.press('3'); await p.keyboard.press('4');
        const was = await look();
        check(was.mode === 'free' && was.rows.length === 2 && was.cur.length === 2, 'two rows and a half in free play', JSON.stringify(was));
        await reload();
        check(same(await look(), was), 'free play comes back, the row being set included', JSON.stringify(await look()));
        await p.evaluate(() => localStorage.setItem('mm.free', JSON.stringify({...JSON.parse(localStorage.getItem('mm.free')), on: '2020-01-01'})));
        await reload();
        check((await look()).mode === 'daily', 'a new day opens on its daily code');
        await p.click('#mFree');
        check(same(await look(), was), 'with yesterday’s free game behind it');
        await p.click('#mDaily');
        check(same(await look(), daily), 'the daily code is as it was');
        await reload();
        check((await look()).mode === 'daily', 'the daily code left on screen opens again');
        await p.click('#mFree');
        check(same(await look(), was), 'and free play is still there behind it');
        await p.click('#bSet'); await p.click('#bNew');
        check(await p.evaluate(() => G.mode === 'free' && !G.rows.length && !openSheet), 'New code in the settings starts over');
        await reload();
        check(!(await look()).rows.some(r => same(r, was.rows[1])), 'the one given up is gone');
        await p.click('#mFree');
        await guess(await wrong(1)); await guess(await p.evaluate(() => G.code));
        check(await p.evaluate(() => G.won), 'a free game is won');
        await reload();
        check((await look()).mode === 'daily', 'and does not come back');
        await damaged('mm.free', ['{"slots":4,"colors":6,"code":[0,1,2],"rows":[],"cur":[],"on":true}', '{"slots":4,"colors":6,"code":[0,1,2,9],"rows":[[1,1,1,1]],"cur":[],"on":true}', '[]'], () => p.evaluate(() => G.mode === 'daily'));
    },

    async connect_four(p, {check, open, reload, damaged}) {
        const look = () => p.evaluate(() => ({board: boardOf().flat().map(v => v ? v[0] : '.').join(''), first: G.first, turn: document.querySelector('.side.on b').textContent, tally: [...document.querySelectorAll('.side s')].map(e => e.textContent), level: document.querySelector('#lv [aria-checked=true]').dataset.v}));
        const discs = async () => (await look()).board.replace(/\./g, '').length;
        const drop = c => p.locator('#cols button').nth(c).click();
        const level = v => p.click(`#lv [data-v=${v}]`);
        await open(); await level('human');
        for (const c of [0, 1, 0, 1, 0, 1, 0]) await drop(c);          // red wins
        await p.waitForSelector('#end.on'); await p.click('#again');
        for (const c of [3, 3, 4]) await drop(c);
        const was = await look();
        check(same(was.tally, ['1', '0']) && was.first === 2, 'one game won before, and yellow began this one', JSON.stringify(was));
        await reload();
        check(same(await look(), was), 'the board, the turn, who began and the score come back', JSON.stringify(await look()));
        await p.click('#undo');
        check(await discs() === 2, 'the last move can still be taken back');
        await p.click('#new'); await level('hard'); if (await p.evaluate(() => G.first === 2)) await p.click('#undo');
        await drop(3);
        await reload();                                                 // while the computer is thinking
        check((await look()).board.includes('r') && (await look()).level === 'hard', 'the move just made is there');
        await p.waitForFunction(() => G.moves.length === 2, null, {timeout: 8000}).catch(() => {});
        await p.waitForTimeout(1500);
        check(await discs() === 2, 'the computer answers after the reload, once');
        await p.click('#new'); await reload();
        check(!await discs(), 'a game given up does not come back');
        await level('human');
        for (const c of [0, 1, 0, 1, 0, 1, 0]) await drop(c);
        await reload();
        check(!await discs(), 'nor does a finished one');
        check(same((await look()).tally, ['1', '1']), 'which counted all the same, for yellow, who began', JSON.stringify(await look()));
        // a game the page before the remake had kept: no word on who began, the score in the same place
        const old = async s => { await p.goto(base + 'none'); await p.evaluate(s => { localStorage.clear(); localStorage.setItem('connectFour.game', s); }, s); await open(); return look(); };
        const from = await old('{"moves":[3,3,4,2],"scores":{"red":2,"yellow":5},"opponent":"ai","difficulty":"easy"}');
        check(from.board.replace(/\./g, '').length === 4 && same(from.tally, ['2', '5']) && from.level === 'easy' && from.turn === 'You', 'a game kept by the old page goes on, with its score', JSON.stringify(from));
        await damaged('connectFour.game', ['{"moves":[9],"opponent":"ai","difficulty":"easy"}', '{"moves":[0,1,0,1,0,1,0],"opponent":"human","difficulty":"easy"}', '{"moves":[1],"opponent":"x"}', '{"moves":[1,1,1,1,1,1,1],"opponent":"human"}', '5'], async () => !await discs());
    },

    async color_flood(p, {check, open, reload, damaged}) {
        const ready = () => p.waitForFunction(() => { const g = __colorFlood.game(); return g && g.ready; });
        const look = () => p.evaluate(() => { const g = __colorFlood.game(); return {name: g.spec.name, seed: g.spec.seed, cells: [...g.st.cells], moves: g.st.moves, hinted: g.hinted, over: g.over, count: document.querySelector('.meter .stat').textContent, undo: document.getElementById('undo').disabled}; });
        const move = () => p.evaluate(() => { const g = __colorFlood.game(), F = __colorFlood.core; for (let c = g.spec.k; c--;) if (F.peekCount(g.st, c)) return c; }).then(c => p.keyboard.press(String(c + 1))).then(() => p.waitForTimeout(700));
        const cur = async (q) => { await open(q); await ready(); };
        await cur('?level=24');
        await move(); await p.keyboard.press('h'); await p.waitForFunction(() => __colorFlood.game().hinted); await move();
        const was = await look();
        check(was.moves.length === 2 && !was.over, 'two moves on level 24');
        await reload(); await ready();
        check(same(await look(), was), 'the board comes back, the hint counted', JSON.stringify(await look()));
        await cur('');
        check(same(await look(), was), 'also without the address that led there');
        await p.keyboard.press('u'); await p.waitForTimeout(700);
        check((await look()).moves.length === 1, 'its moves can be taken back');
        await cur('?level=3');
        check((await look()).moves.length === 0, 'another address opens another board');
        await cur('?daily'); await move();
        const day = await look();
        await cur('');
        check(same(await look(), day), 'the daily board comes back');
        await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('colorFlood.round')); if (r) { r.seed = 'daily-2020-01-01'; localStorage.setItem('colorFlood.round', JSON.stringify(r)); } });
        await reload(); await ready();
        check((await look()).name !== 'Today', 'yesterday’s does not');
        await cur('?level=1');
        for (let i = 0; i < 40 && !(await look()).over; i++) await move();
        const end = await look();
        await cur('?level=1');
        check(end.over && (await look()).moves.length === (await p.evaluate(() => __colorFlood.game().lost) ? end.moves.length : 0), 'a board that is won starts over, one out of moves offers the last move back');
        await damaged('colorFlood.round', ['{"kind":"level","level":5,"seed":"x","n":4,"k":3,"moves":[1]}', '{"moves":3}', '{"kind":"shared","moves":[77,"a"]}', 'null'], async () => { await ready(); return (await look()).moves.length === 0; });
    },

    async peggle(p, {check, open, reload, damaged}) {
        const ready = () => p.waitForFunction(() => window.PegFever && PegFever.G), look = () => p.evaluate(() => { const {G} = PegFever; return {o: PegCore.save(G.s), id: G.id, tiles: G.tiles.join('')}; });
        const shot = async a => { await p.evaluate(() => PegFever.G.s.phase); await p.waitForFunction(() => PegFever.ready); await p.evaluate(a => { PegFever.aim(a); PegFever.shoot(); PegFever.skip(); }, a); await p.waitForFunction(() => PegFever.ready || PegFever.G.over); };
        const still = async () => { const l = await look(); delete l.o.t; return l; }; // the bowl sways on
        await open(); await ready(); await shot(.3); await shot(-.4);
        const was = await still();
        await reload(); await ready();
        check(was.o.shots === 2 && was.o.score > 0 && same(await still(), was), 'pegs, balls, score and the tiles already fired come back', JSON.stringify(await still()));
        await shot(.1);
        check((await look()).o.shots === 3, 'and the round goes on');
        await open('?pattern=77'); await ready();
        check((await look()).id === 77 && (await look()).o.shots === 0, 'an address opens its pattern');
        await shot(.2); await reload(); await ready();
        check((await look()).id === 77 && (await look()).o.shots === 1, 'which comes back as well');
        await p.evaluate(() => { PegFever.G.s.balls = 1; }); while (!await p.evaluate(() => PegFever.G.over)) { await p.waitForFunction(() => PegFever.ready); await p.evaluate(() => { PegFever.G.s.balls = 1; }); await shot(1.45); }
        await reload(); await ready();
        check((await look()).o.shots === 0, 'a lost round does not');
        await damaged('pegfever.v2', ['{"game":{"mode":"panel","id":"sun","s":{"gone":"01"}}}', '{"game":7,"prog":[],"days":3}', '{"game":{"mode":"book","id":"x","s":null},"run":{"no":"a"}}', 'null', '[]', '{'], async () => { await ready(); return (await look()).o.shots === 0 && (await look()).id === 'sun'; });
    },

    async shopfloor(p, {check, open, reload, damaged}) {
        const ready = () => p.waitForFunction(() => window.shop), look = () => p.evaluate(() => shop.Core.save(shop.g));
        const pieces = () => p.evaluate(() => shop.Core.pieces(shop.g).length);
        await open(); await ready();
        check(await pieces() === 0, 'an empty floor at first');
        await p.evaluate(() => { const {Core, g} = shop; Core.put(g, 'furnace', 3, 3, 0); for (const x of [0, 1, 2, 5, 6, 7, 8, 9, 10, 11]) Core.put(g, 'belt', x, 3, 0); });
        await p.click('#go'); await p.waitForFunction(() => (shop.g.done.ingot || 0) >= 2, null, {timeout: 20000});
        await p.click('#go');
        const was = await look();
        await reload(); await ready();
        check(was.layout.some(r => r[0] === 'belt' && r[4][0][0].length) && same(await look(), was), 'floor, goods on the belts, order and clock come back');
        check(await p.evaluate(() => !shop.running), 'with the clock stopped');
        await p.click('#go'); await p.waitForFunction(n => shop.g.done.ingot > n, was.done.ingot, {timeout: 20000});
        check(true, 'and the factory runs on');
        await p.click('#go'); await p.evaluate(() => shop.openFloor(2)); await reload(); await ready();
        check(await p.evaluate(() => shop.g.floor) === 2 && await pieces() === 0, 'another floor is another round');
        await p.evaluate(() => shop.openFloor(1));
        check(await pieces() === 11, 'and an empty one does not replace a built one');
        await p.evaluate(() => shop.openFloor(1, true)); await reload(); await ready();
        check(await pieces() === 0, 'a floor that was cleared does not come back');
        const fresh = async () => { await ready(); return await pieces() === 0 && await p.evaluate(() => shop.g.order === 0 && shop.g.clock === 0); };
        await damaged('shopfloor.v2', ['{"at":1,"floors":{"1":{"floor":1}}}', '{"at":"x","floors":7}', '{"at":1,"floors":{"1":{"floor":1,"order":0,"clock":0,"splits":[],"layout":[["belt",99,1,0]]}}}', 'null', 'x'], fresh);
        await damaged('shopfloor.shift', ['{"seed":"abc","grid":[],"machines":[]}'], async () => await fresh() && await p.evaluate(() => localStorage.getItem('shopfloor.shift') === null));
    }
};

const browser = await chromium.launch();
await Promise.all(Object.keys(GAMES).filter(g => !names.length || names.includes(g)).map(async game => {
    const check = checker(game), url = base + game + '.html';
    const start = async () => {
        const context = await browser.newContext({viewport: {width: 1000, height: 900}, reducedMotion: 'reduce'}), p = await context.newPage();
        await context.route(u => u.hostname !== '127.0.0.1', r => r.abort());
        p.setDefaultTimeout(8000);
        p.on('pageerror', e => check(false, 'no error on the page', e.message));
        return p;
    };
    try {
        const p = await start();
        await GAMES[game](p, {
            check, open: (q = '') => p.goto(url + q, {waitUntil: 'load'}), // twice: Sudoku came back from the first reload with a save that the second one no longer knew
            async reload() { for (let n = 0; n < 2; n++) await p.reload({waitUntil: 'load'}); },
            async damaged(key, values, fresh) {
                for (const v of values) {
                    // written from the 404 page, so that no game is there to save over it on the way out
                    await p.goto(base + 'none'); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [key, v]);
                    await p.goto(url, {waitUntil: 'load'});
                    check(await fresh(), 'a damaged save starts a fresh round', v);
                }
            }
        });
        const q = await start();
        await q.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('denied', 'SecurityError'); }}));
        await q.goto(url, {waitUntil: 'load'});
        await q.evaluate(g => ({minesweeper: () => primary(3), mastermind: () => { [0, 1, 2, 3].forEach(pick); check(); }, connect_four: () => drop(3), color_flood: () => 0, peggle: () => 0, shopfloor: () => { shop.Core.put(shop.g, 'belt', 1, 1, 0); dispatchEvent(new Event('pagehide')); }})[g](), game);
        check(await q.evaluate(g => ({minesweeper: () => game.opened > 0, mastermind: () => G.rows.length === 1, connect_four: () => G.moves.length >= 1, color_flood: () => !!__colorFlood.game(), peggle: () => PegFever.G.s.balls === 10, shopfloor: () => shop.Core.pieces(shop.g).length === 1})[g](), game), 'plays without storage');
    } catch (e) { check(false, 'ran to the end', e.message.split('\n')[0]); }
}));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
