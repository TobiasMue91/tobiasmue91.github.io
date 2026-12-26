// Card and board games that can be played from start to end without a mouse or a finger.
//   node test/keys_only.mjs                      # every game below (about half a minute)
//   node test/keys_only.mjs solitaire checkers   # named games only
//
// Promises: a whole deal of Solitaire and of FreeCell is won, and a game of Checkers played against a friend and against
// the computer, and two games of Connect Four, with nothing but key presses; every step is spoken in the page's live region; the ring that shows where
// the keys are is there with the keyboard and never with the mouse; a button that has the focus keeps its own Enter and
// Space; an open sheet holds the focus, and closing it gives the focus back. Face-down cards are not named to anybody.
// The way to win comes from each page's own solver, so a rule that changes there needs nothing here. The same keys in
// Spider and Mahjong Solitaire are looked after by their own suites. Needs Playwright's Chromium and no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url)), names = process.argv.slice(2);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/games/`;

let passed = 0, failed = 0;
const focus = p => p.evaluate(() => { const e = document.activeElement; return e.id || e.dataset.act || e.dataset.a || e.tagName; });
const rings = p => p.evaluate(() => [...document.querySelectorAll('.cur')].filter(e => !e.hidden).length);
const press = async (p, ...keys) => { for (const k of keys) await p.keyboard.press(k); };
const heard = async (p, re) => { await p.waitForFunction(s => new RegExp(s, 'i').test(document.getElementById('live').textContent), re.source, {timeout: 2500}).catch(() => {}); return re.test(await p.textContent('#live')) || re.source; };
const times = (n, k) => Array(Math.max(0, n)).fill(k);
// From where the cursor is to column or place `to` in the same row, the short way round.
const along = (from, to, n) => { const d = (to - from + n) % n; return d <= n / 2 ? times(d, 'ArrowRight') : times(n - d, 'ArrowLeft'); };

const GAMES = {
    async solitaire(p, check) {
        const st = () => p.evaluate(() => ({cur: __patience.cur, busy: __patience.busy, moves: __patience.S.moves, up: __patience.S.tab.map(t => t.up.length), won: __patience.K.won(__patience.S), stock: __patience.S.stock.length}));
        const ready = () => p.waitForFunction(() => !__patience.busy);
        await p.goto(base + 'solitaire.html'); await ready();
        check(await p.evaluate(() => { const s = __patience.S; return s.tab[6].down.every(c => document.querySelector(`.card[data-c="${c}"]`).getAttribute('aria-label') === 'Face-down card'); }), 'a face-down card does not tell its name');
        // buttons keep their keys
        await p.focus('#hint'); await press(p, 'Space');
        check((await st()).moves === 0, 'Space on the Hint button does not draw a card'); check(await heard(p, /^Hint: /) === true, 'the hint is spoken', await p.textContent('#live'));
        // the mouse shows no ring
        await p.mouse.click(5, 300); check(await rings(p) === 0, 'no ring for the mouse');
        await press(p, 'ArrowRight'); check(await focus(p) === 'board' && await rings(p) > 0, 'an arrow key brings the ring', await focus(p));
        await p.locator('.card.up').first().click({force: true, position: {x: 5, y: 5}}); check(await rings(p) === 0, 'a click takes it away');
        // a whole deal
        const go = async (r, i, n) => {
            let c = (await st()).cur; if (!c) { await press(p, 'ArrowRight'); c = (await st()).cur; }
            if (c.r !== r) { await press(p, ...(c.r === 'tab' ? times((await st()).up[c.i] ? (await st()).up[c.i] - c.n + 1 : 1, 'ArrowUp') : ['ArrowDown'])); c = (await st()).cur; }
            await press(p, ...along(c.i, i, r === 'tab' ? 7 : 6)); if (r === 'tab') { c = (await st()).cur; await press(p, ...times(n - c.n, 'ArrowUp'), ...times(c.n - n, 'ArrowDown')); }
            c = (await st()).cur; if (c.r !== r || c.i !== i || r === 'tab' && c.n !== n) throw new Error(`cursor at ${JSON.stringify(c)}, wanted ${r} ${i} ${n}`);
        };
        const way = await p.evaluate(() => { const X = __patience, way = X.K.solve(X.S, 200000); return way && (way.moves || way); });
        check(Array.isArray(way), 'the deal has a way out'); let silent = 0, wrong = 0;
        for (const m of way) {
            const was = await st(); if (was.won || was.busy) break;
            if (m.t) await press(p, 'Space'); else { await go(m.from === 't' ? 'tab' : 'top', m.from === 't' ? m.i : m.from === 'w' ? 1 : m.i + 2, m.n || 1); await press(p, m.to === 'f' ? 'Enter' : String(m.j + 1)); }
            if ((await st()).moves !== was.moves + 1) { wrong++; break; }
            if (await heard(p, m.t ? / (left in|in) the stock/ : / to (its home|column \d)/) !== true) silent++;
        }
        check(!wrong, 'every move of the way out can be made'); check(!silent, 'and every one is spoken', `${silent} were not`);
        await p.waitForSelector('.veil.on'); check((await st()).won, 'the deal is won by keys alone');
        check(await focus(p) === 'next', 'the end of the deal has the focus', await focus(p));
        await press(p, 'Tab', 'Tab', 'Tab'); check(await p.evaluate(() => !document.activeElement.closest('#game')), 'Tab does not get behind the sheet');
        await p.focus('#sheet [data-act=next]'); await press(p, 'Enter'); await ready();
        check((await st()).stock === 24 && await focus(p) === 'board', 'Enter deals again and the table has the keys', await focus(p));
        await p.focus('#menuBtn'); await press(p, 'Enter'); check(await focus(p) === 'close', 'the menu takes the focus', await focus(p));
        await press(p, 'Escape'); check(await focus(p) === 'menuBtn', 'and gives it back', await focus(p));
    },

    async freecell(p, check) {
        const st = () => p.evaluate(() => ({cur: __fc.cur, n: __fc.G.mv.length, won: __fc.G.won, len: __fc.G.state.cols.map(c => c.length)}));
        await p.goto(base + 'freecell.html?deal=1'); await p.waitForTimeout(1500);
        await p.mouse.click(5, 300); check(await rings(p) === 0, 'no ring for the mouse');
        await press(p, 'ArrowRight'); check(await focus(p) === 'stage' && await rings(p) > 0, 'an arrow key brings the ring', await focus(p));
        await press(p, 'Enter'); check(await heard(p, /free cell. Enter puts it there/) === true, 'Enter offers a free cell'); await press(p, 'Escape'); check((await st()).n === 0, 'Escape takes it back');
        await press(p, 'ArrowUp', 'Enter'); check(await heard(p, /is held down/) === true && (await st()).n === 0, 'a card under others says so', await p.textContent('#live')); await press(p, 'ArrowDown');
        const go = async (r, i, k) => {
            let c = (await st()).cur; const len = (await st()).len;
            if (c.r !== r) { await press(p, ...(c.r === 'col' ? times(Math.max(1, len[c.i] - c.k), 'ArrowDown') : ['ArrowDown'])); c = (await st()).cur; }
            await press(p, ...along(c.i, i, 8)); if (r === 'col') { c = (await st()).cur; await press(p, ...times(c.k - k, 'ArrowUp'), ...times(k - c.k, 'ArrowDown')); }
            c = (await st()).cur; if (c.r !== r || c.i !== i || r === 'col' && c.k !== k) throw new Error(`cursor at ${JSON.stringify(c)}, wanted ${r} ${i} ${k}`);
        };
        // the solver's list holds the safe cards the page sends home by itself as well: only the player's own moves are pressed
        const way = await p.evaluate(() => { const F = __fc.FC, all = F.solve(__fc.G.state); let s = __fc.G.state; const own = [];
            for (let i = 0; all && i < all.length;) { const a = F.autoChain(F.apply(s, all[i])); own.push(all[i]); i += 1 + a.chain.length; s = a.state; } return all && own; });
        let silent = 0, wrong = 0;
        check(Array.isArray(way), 'the deal has a way out');
        for (const m of way) {
            const was = await st(); if (was.won) break;
            await go(m.from.t === 'col' ? 'col' : 'top', m.from.i, m.from.t === 'col' ? was.len[m.from.i] - m.n : 0);
            await press(p, m.to.t === 'found' ? 'Enter' : m.to.t === 'cell' ? 'c' : String(m.to.i + 1));
            if ((await st()).n !== was.n + 1) { wrong++; break; }
            if (await heard(p, / to (its home|a free cell|(empty )?column \d)/) !== true) silent++;
        }
        check(!wrong, 'every move of the way out can be made'); check(!silent, 'and every one is spoken', `${silent} were not`);
        check((await st()).won, 'the deal is won by keys alone');
        await p.waitForSelector('#veil.show', {timeout: 15000}); await p.waitForFunction(() => document.activeElement.dataset.a === 'next');
        await press(p, 'Tab', 'Tab', 'Tab', 'Tab'); check(await p.evaluate(() => !document.activeElement.closest('#app')), 'Tab does not get behind the sheet');
        await p.focus('#sheet [data-a=next]'); await press(p, 'Enter'); check(await focus(p) === 'stage' && (await st()).n === 0, 'Enter deals again and the table has the keys', await focus(p));
        await p.focus('#bMenu'); await press(p, 'Enter'); await p.waitForFunction(() => document.activeElement.closest('#sheet')); await press(p, 'Escape'); check(await focus(p) === 'bMenu', 'the menu gives the focus back', await focus(p));
    },

    async connect_four(p, check) {
        const n = () => p.evaluate(() => G.moves.length), on = () => p.evaluate(() => [...document.querySelectorAll('#cols button')].indexOf(document.activeElement));
        const at = async c => { for (let k = 0; k < 8 && await on() !== c; k++) await press(p, await on() < c ? 'ArrowRight' : 'ArrowLeft'); return await on() === c; };
        await p.goto(base + 'connect_four.html');
        await press(p, 'ArrowRight'); check(await on() === 4, 'an arrow key takes the hand to the next column');
        for (let k = 0; k < 12 && await p.evaluate(() => document.activeElement.dataset.v !== 'medium'); k++) await press(p, 'Tab');
        await press(p, 'ArrowRight', 'ArrowRight'); check(await p.evaluate(() => my.level) === 'human' && await n() === 0, 'the arrows choose the opponent there and drop nothing');
        await press(p, 'Space'); check(await n() === 0, 'and Space on it drops nothing');
        await p.focus('#cols [tabindex="0"]');
        for (const c of [0, 1, 0, 1, 0, 1]) { check(await at(c), `column ${c + 1} is reached`); await press(p, 'Enter'); check(await heard(p, new RegExp(`(Red|Yellow): column ${c + 1}\\.`)) === true, 'the disc is spoken', await p.textContent('#live')); }
        check(await p.evaluate(() => /Column 2, 3 discs, yellow on top/.test(document.querySelectorAll('#cols button')[1].getAttribute('aria-label'))), 'a column says what lies in it');
        await press(p, '1'); check(await heard(p, /^Red wins!/) === true, 'the end is spoken', await p.textContent('#live'));
        await p.waitForSelector('#end.on'); for (let k = 0; k < 14 && await focus(p) !== 'again'; k++) await press(p, 'Tab');
        await press(p, 'Enter'); check(await n() === 0 && await p.evaluate(() => !G.over), 'a new game by keyboard');
        // against the computer: every one of its moves is spoken
        await p.evaluate(() => { level('easy'); newGame(1); });
        for (let k = 0; k < 21 && !await p.evaluate(() => G.over); k++) {
            const c = await p.evaluate(() => [3, 2, 4, 1, 5, 0, 6].find(c => heightOf(c) < 6)); await press(p, String(c + 1));
            await p.waitForFunction(() => G.over || turn() === 1, null, {timeout: 8000}).catch(() => {});
            if (!await p.evaluate(() => G.over)) check(await heard(p, /^Computer: column \d\. Your turn/) === true, 'its move is spoken', await p.textContent('#live'));
        }
        check(await p.evaluate(() => G.over), 'the game comes to its end');
    },

    async checkers(p, check) {
        const st = () => p.evaluate(() => ({cur: __checkers.cur, phase: __checkers.phase, log: __checkers.game.log.length, step: __checkers.step, turn: __checkers.game.turn}));
        const human = () => p.waitForFunction(() => __checkers.phase === 'human' || __checkers.phase === 'over', null, {timeout: 12000});
        const go = async sq => {
            const c = (await st()).cur, up = (c >> 3) - (sq >> 3);
            await press(p, ...times(Math.abs(up), up > 0 ? 'ArrowUp' : 'ArrowDown'));
            const d = ((sq & 7) - ((await st()).cur & 7)) / 2; await press(p, ...times(Math.abs(d), d > 0 ? 'ArrowRight' : 'ArrowLeft'));
            if ((await st()).cur !== sq) throw new Error(`cursor at ${(await st()).cur}, wanted ${sq}`);
        };
        const legal = () => p.evaluate(() => __checkers.C.legal(__checkers.game).map(m => ({from: m.from, path: m.path, caps: m.caps.length, str: __checkers.C.moveStr(m)})));
        const move = async pick => {
            const all = await legal(), m = pick(all), was = await st(); await go(m.from); await press(p, 'Enter');
            for (let i = 0; i < m.path.length; i++) { await go(m.path[i]); await press(p, 'Enter'); await human(); if ((await st()).log > was.log) break; }
            const log = await p.evaluate(n => __checkers.game.log[n], was.log); return log === m.str || `${log}, wanted ${m.str}`;
        };
        await p.goto(base + 'checkers.html'); await press(p, 'Tab', 'Tab', 'Tab', 'Tab', 'Enter', 'Tab', 'Enter'); await human();
        check(await focus(p) === 'board', 'Play gives the board the keys', await focus(p));
        await press(p, 'ArrowRight'); check(await rings(p) === 1 && await heard(p, /^[a-h][1-8], /) === true, 'an arrow key brings the ring and names the square');
        let s = 5, taken = 0; const bad = [];
        for (let i = 0; i < 16 && (await st()).phase === 'human'; i++) { const r = await move(all => { s = (s * 1103515245 + 12345) % 2147483648; const m = all[s % all.length]; taken += m.caps; return m; }); if (r !== true) bad.push(r); else if (await heard(p, /^(Red|Bone): .* to .*\./) !== true) bad.push('not spoken: ' + await p.textContent('#live')); }
        check(!bad.length && taken > 0, `sixteen moves between friends, ${taken} pieces taken`, bad.join('; '));
        const n = (await st()).log; await press(p, 'u'); await human(); check((await st()).log === n - 1, 'U takes one back');
        // against the computer
        await p.focus('#new'); await press(p, 'Enter'); check(await focus(p) === 'play', 'New game takes the focus', await focus(p));
        await press(p, 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Enter'); await p.focus('#play'); await press(p, 'Enter'); await human();
        await press(p, 'ArrowRight'); check(await move(all => all[0]) === true, 'a move against the computer'); check(await heard(p, /^You: .*Pip: .*Your move/) === true, 'its answer is spoken with yours', await p.textContent('#live'));
        await press(p, 'Alt+ArrowLeft'); await p.mouse.click(300, 300); check(await rings(p) === 0, 'no ring for the mouse');
    }
};

const browser = await chromium.launch();
await Promise.all(Object.keys(GAMES).filter(g => !names.length || names.includes(g)).map(async g => {
    const check = (ok, what, detail = '') => { if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${g}: ${what}`); } else { failed++; console.error(`FAIL ${g}: ${what} ${detail}`); } };
    const context = await browser.newContext({viewport: {width: 1100, height: 760}, reducedMotion: 'reduce'}), p = await context.newPage();
    p.setDefaultTimeout(6000); p.on('pageerror', e => check(false, 'no errors', e.message));
    await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    try { await GAMES[g](p, check); } catch (e) { check(false, 'ran to the end', e.message.split('\n')[0]); }
}));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
