// A round left half-played is still there on the next visit. Phones drop pages they no longer show, and a reload is
// what the player gets when they come back.
//   node test/half_played.mjs                       # every game below
//   node test/half_played.mjs minesweeper           # named games only
//   node test/half_played.mjs --site=/path/to/copy  # against another copy of the site
//
// Promises, for each game: a round under way comes back exactly as it was left (board, clock, settings, whose turn) and
// can be played on; a round that is over, or that the player gave up for a new one, does not come back; a damaged or
// foreign save starts a fresh round and throws nothing; without storage the game still plays. Extra per game: Connect
// Four's computer still answers when the page went while it was thinking; Mastermind's daily code and free game do not
// disturb each other; Color Flood keeps to the board an address asks for, and drops yesterday's daily board; Shopfloor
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
        const look = () => p.evaluate(() => ({cells: [...document.querySelectorAll('#minesweeper td')].map(t => t.className + t.textContent).join(), left: document.getElementById('mines-left').textContent, preset: document.getElementById('preset').value, noGuess: document.getElementById('noguess').checked}));
        const clock = () => p.evaluate(() => +document.getElementById('timer').textContent);
        const cell = i => p.locator(`td[data-i="${i}"]`);
        await open();
        await p.selectOption('#preset', 'intermediate'); await p.check('#noguess'); await p.click('text=New Game');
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
        const look = () => p.evaluate(() => ({cells: [...document.querySelectorAll('.cell')].map(c => c.classList.contains('red') ? 'r' : c.classList.contains('yellow') ? 'y' : '.').join(''), turn: document.getElementById('game-status').textContent, score: [...document.querySelectorAll('.player-score')].map(e => e.textContent), opp: document.getElementById('opponent').value, diff: document.getElementById('difficulty').value}));
        const drop = c => p.locator('.column').nth(c).click();
        const human = await (await open(), p.evaluate(() => [...document.getElementById('opponent').options].map(o => o.value).find(v => v !== 'ai')));
        await p.selectOption('#opponent', human);
        for (const c of [0, 1, 0, 1, 0, 1, 0]) await drop(c);          // red wins
        await p.click('#new-game');
        for (const c of [3, 3, 4]) await drop(c);
        const was = await look();
        check(same(was.score, ['1', '0']), 'one game won before', JSON.stringify(was));
        await reload();
        check(same(await look(), was), 'the board, the turn and the score come back', JSON.stringify(await look()));
        await p.click('#undo');
        check((await look()).cells.replace(/\./g, '').length === 2, 'the last move can still be taken back');
        await p.selectOption('#opponent', 'ai'); await p.selectOption('#difficulty', 'hard');
        await drop(3);
        await reload();                                                 // while the computer is thinking
        check((await look()).cells.includes('r') && (await look()).diff === 'hard', 'the move just made is there');
        await p.waitForFunction(() => document.querySelectorAll('.cell.yellow').length === 1, null, {timeout: 5000}).catch(() => {});
        check((await look()).cells.replace(/\./g, '').length === 2, 'the computer answers after the reload, once');
        await p.click('#reset'); await reload();
        check(!/[ry]/.test((await look()).cells), 'a game given up does not come back');
        await p.selectOption('#opponent', human);
        for (const c of [0, 1, 0, 1, 0, 1, 0]) await drop(c);
        await reload();
        check(!/[ry]/.test((await look()).cells), 'nor does a finished one');
        await damaged('connectFour.game', ['{"moves":[9],"opponent":"ai","difficulty":"easy"}', `{"moves":[0,1,0,1,0,1,0],"opponent":"${human}","difficulty":"easy"}`, '{"moves":[1],"opponent":"x"}', '5'], async () => !/[ry]/.test((await look()).cells));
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

    async shopfloor(p, {check, open, reload, damaged}) {
        const look = () => p.evaluate(() => { const {F} = __sf; return {seed: F.seed, cash: F.cash, spent: F.spent, ship: F.ship, ix: F.orderIx, t: F.t, grid: [...F.grid], machines: F.machines.map(m => ({...m, why: undefined}))}; });
        await open();
        check(await p.locator('#carry').count() === 0, 'nothing to carry on at first');
        await p.fill('#seed', 'abc'); await p.click('#start');
        await p.evaluate(() => { const s = __sf, F = s.F; for (let y = 0; y < 8 && !F.machines.length; y++) { const row = [...Array(14).keys()].map(i => i + 1); if (row.some(x => F.blocked.has(y * s.W + x)) || F.blocked.has((y + 1) * s.W + 6) || F.blocked.has((y + 1) * s.W + 7)) continue; s.addMachine(F, 6, y, 'furnace', 'E'); for (const x of row) if (x !== 6 && x !== 7) s.addPart(F, x, y, 'belt', 'E'); } });
        await p.click('#run'); await p.waitForFunction(() => (__sf.F.ship.ingot || 0) >= 2, null, {timeout: 20000});
        await p.click('#run');
        const was = await look();
        await reload();
        check(/order 1 of/.test(await p.textContent('#app')), 'the first page offers to carry on');
        await p.click('#carry');
        check(same(await look(), was), 'floor, goods on the belts, budget and clock come back');
        check(await p.evaluate(() => __sf.F.paused), 'with the clock stopped');
        await p.click('#run'); await p.waitForFunction(n => __sf.F.ship.ingot > n, was.ship.ingot, {timeout: 20000});
        check(true, 'and the factory runs on');
        await p.click('#giveup');
        check(await p.locator('#carry').count() === 1, 'Restart by mistake can be taken back');
        await p.click('#start'); await reload();
        check(await p.locator('#carry').count() === 1, 'an empty floor does not replace a built one');
        await p.click('#carry');
        await p.evaluate(() => { __sf.F.orderIx = __sf.ORDERS.length; __sf.F.done = true; }); await reload();
        check(await p.locator('#carry').count() === 0, 'a finished shift does not come back');
        await damaged('shopfloor.shift', ['{"seed":"abc"}', '{"seed":"abc","grid":[{"x":99,"y":1,"kind":"belt","dir":"E","lanes":{}}],"machines":[],"ship":{},"t":1,"orderIx":0,"cash":1,"spent":1,"speed":1,"splits":[]}', 'x'], async () => await p.locator('#carry').count() === 0 && await p.locator('#start').count() === 1);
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
            check, open: (q = '') => p.goto(url + q, {waitUntil: 'load'}), reload: () => p.reload({waitUntil: 'load'}),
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
        await q.evaluate(g => ({minesweeper: () => primary(3), mastermind: () => { [0, 1, 2, 3].forEach(pick); check(); }, connect_four: () => makeMove(3), color_flood: () => 0, shopfloor: () => { document.getElementById('start').click(); __sf.addPart(__sf.F, 1, 1, 'belt', 'E'); keepShift(); }})[g](), game);
        check(await q.evaluate(g => ({minesweeper: () => game.opened > 0, mastermind: () => G.rows.length === 1, connect_four: () => game.moveHistory.length === 1, color_flood: () => !!__colorFlood.game(), shopfloor: () => __sf.F.grid.size === 1})[g](), game), 'plays without storage');
    } catch (e) { check(false, 'ran to the end', e.message.split('\n')[0]); }
}));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
