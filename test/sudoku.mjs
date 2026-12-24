// Test suite for games/sudoku.html.
//   node test/sudoku.mjs                   # everything, about half a minute
//   node test/sudoku.mjs core              # named suites only: core, keep, hint, daily, fit
//
// Half of all puzzles used to lose every digit on the second reload: a seed above 2^31 was read back as a negative number,
// the address no longer named the saved puzzle, and a new one took its place. One reload showed nothing. So here:
//   core    a seed gives the puzzle it always gave (links are out there); one solution each; a hint's digit is the solution's, a
//           candidate it strikes out is not, on every square of 60 puzzles; the methods are word for word the Sudoku Solver's;
//           two years of daily puzzles are made well inside the generator's time limit, so they are the same for everyone
//   keep    a puzzle survives three reloads whatever its seed, also one saved by the old page; a shared link opens the same
//           puzzle; New game, a link and the daily keep what was begun; a solved or damaged save does not come back
//   hint    steps lead to a digit, a wrong digit is said first; with "Highlight mistakes" off nothing gives a mistake away
//           until the board is full, and then it is said; a win can neither be undone nor counted twice
//   daily   the day's puzzle, its result for daily.js, a solved day stays solved, an unfinished one goes on tomorrow
//   fit     board and digits on one screen on a phone, held sideways too, and on a laptop; no sideways scrolling
// Needs Playwright's Chromium (all but core), no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const picked = process.argv.slice(2), on = s => !picked.length || picked.includes(s);
let passed = 0, failed = 0;
const check = (ok, what, detail = '') => { if (ok) passed++; else { failed++; console.log(`FAIL ${what} ${detail}`); } };
const eq = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), what, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

if (on('core')) {
    const page = readFileSync(join(ROOT, 'games/sudoku.html'), 'utf8'), solver = readFileSync(join(ROOT, 'tools/sudoku_solver.html'), 'utf8');
    const between = (a, b) => page.slice(page.indexOf(a), page.indexOf(b, page.indexOf(a)));
    const core = vm.runInNewContext(between('function SudokuCore()', '/* steps:begin') + ';SudokuCore()');
    const Steps = vm.runInNewContext(between('/* steps:begin', '/* steps:end') + ';Steps');

    const GOLD = {
        'easy 11': '.3.418.......391.4.4157.9.37.3.9...8498...2151...5.3.73.5.2746.6.734.......685.3.',
        'medium 77': '..9..2.68...9.6.....23..97.6.81..4.2.9.5.3.8.2.3..47.9.26..83.....6.5...93.2..8..',
        'hard 3000000001': '.4.7..81...5.8..67.....34...3.1.5.....26.81.....9.4.3...63.....25..1.9...14..7.8.',
        'expert 5': '..6..3...12...93....326...958...7.9.............1...529....41.7...8...35...7..2..',
        'master 4294967295': '7...9...61......8...3.2..5......69...8.53..2...67......5..6.8.......1..59...4...2'
    };
    for (const [k, want] of Object.entries(GOLD)) { const [d, s] = k.split(' '); eq(core.generate(+s, d, 5000).puzzle.join('').replace(/0/g, '.'), want, 'the puzzle of an old link, ' + k); }

    const own = between('/* steps:begin', '/* From a grid without').split('\n').slice(3).filter(l => l.trim());
    const theirs = new Set(solver.split('\n'));
    eq(own.filter(l => !theirs.has(l)), [], 'the methods are the Sudoku Solver\'s, line by line');

    let stuck = {}, kinds = new Set();
    for (const d of ['easy', 'medium', 'hard', 'expert', 'master']) for (let s = 1; s <= 12; s++) {
        const p = core.generate(s * 7919, d, 5000), v = p.puzzle.slice();
        check(core.countSolutions(p.puzzle, 2) === 1, `${d} ${s} has one solution`);
        while (v.includes(0)) {
            const steps = Steps.chain(v);
            if (!steps) { stuck[d] = (stuck[d] || 0) + 1; const i = v.indexOf(0); v[i] = p.solution[i]; continue; }
            const [i, digit] = steps.at(-1).place; steps.forEach(x => kinds.add(x.kind));
            check(!v[i] && p.solution[i] === digit, `${d} ${s}: the hint's digit is right`, `square ${i}, ${digit}`);
            check(steps.slice(0, -1).every(x => !x.place && x.cut.length && x.cut.every(([j, e]) => p.solution[j] !== e && x.cands[j] & Steps.bit(e))), `${d} ${s}: what a step strikes out was there and is wrong`);
            check(steps.every(x => x.text.length < 330 && !/undefined|NaN/.test(x.text) && (x.place || x.digits)), `${d} ${s}: every step has its words`);
            // The steps shown are enough by themselves: with only their eliminations the digit is forced
            const c = Steps.candidates(v); for (const x of steps) for (const [j, e] of x.cut || []) c[j] &= ~Steps.bit(e);
            const forced = Steps.digits(c[i]).length === 1 || Steps.UNITS.some(u => u.includes(i) && u.filter(j => c[j] & Steps.bit(digit)).length === 1);
            check(forced, `${d} ${s}: nothing is missing between the steps and the digit`, steps.map(x => x.kind).join());
            v[i] = digit;
        }
    }
    eq(Object.keys(stuck).filter(d => d !== 'master'), [], 'only Master puzzles ever need trial and error');
    check(kinds.size >= 8, 'hints of many kinds came up', [...kinds].join());

    let slowest = 0; const WEEK = ['hard', 'easy', 'easy', 'medium', 'medium', 'hard', 'expert'];
    for (let n = 0; n < 730; n++) { const d = new Date(Date.UTC(2026, 11, 24 + n)), t = performance.now(); core.generate(+d.toISOString().slice(0, 10).replace(/-/g, ''), WEEK[d.getUTCDay()], 5000); slowest = Math.max(slowest, performance.now() - t); }
    check(slowest < 1500, 'daily puzzles stay far from the time limit', slowest);
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
const jobs = [];
const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true};
// Every job has a browser profile of its own. go(): opens an address and waits for the puzzle.
const job = (suite, name, run, view = PHONE) => { if (on(suite)) jobs.push({name, run, view}); };
const S = p => p.evaluate(() => ({grid: S.grid.join(''), given: [...S.grid].map((v, i) => S.given[i] ? v : '.').join(''), seed: S.seed, level: S.difficulty, day: S.day, time: S.time, solved: S.solved, hints: S.hints, mistakes: S.mistakes}));
const fill = (p, n) => p.evaluate(n => { for (let i = 0; i < 81 && n; i++) if (!S.grid[i]) { select(i); placeDigit(S.solution[i]); n--; } }, n);
const store = p => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
const shown = (p, q) => p.evaluate(q => { const e = document.querySelector(q); return e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' ? e.textContent.trim() : ''; }, q);

for (const [seed, level] of [[5, 'easy'], [3000000001, 'hard'], [4294967295, 'medium']]) job('keep', `seed ${seed}`, async (p, go) => {
    await go(`?d=${level}&seed=${seed}`); await fill(p, 7);
    await p.evaluate(() => { S.notesMode = true; select(S.grid.indexOf(0)); placeDigit(4); placeDigit(6); });
    const was = await S(p), notes = await p.evaluate(() => S.notes.join());
    for (const n of [1, 2, 3]) {
        await go(null); const is = await S(p);
        eq([is.grid, is.given, is.seed, is.level], [was.grid, was.given, seed, level], `reload ${n} keeps the puzzle`);
        eq(await p.evaluate(() => S.notes.join()), notes, `reload ${n} keeps the pencil marks`);
        eq(await p.evaluate(() => S.undo.length), 9, `reload ${n} keeps what can be undone`);
    }
    const link = await p.evaluate(() => new Promise(done => { navigator.share = async o => done(o.url); document.querySelector('#share-btn').click(); }));
    await p.evaluate(() => localStorage.clear()); await go(new URL(link).search);
    eq((await S(p)).given, was.given, 'a link shared after a reload opens the same puzzle');
});
job('keep', 'old save', async (p, go) => {
    await go('?d=hard&seed=3000000001'); await fill(p, 5); const was = await S(p);
    const old = await p.evaluate(() => { const o = snapshot(); delete o.day; o.seed |= 0; return JSON.stringify(o); });
    for (const q of ['?d=hard&seed=3000000001', '']) {
        await p.addInitScript(([k, v]) => { if (!sessionStorage.once) { localStorage.clear(); localStorage[k] = v; sessionStorage.once = 1; } }, ['sudoku.v2.save', old]);
        await p.evaluate(() => sessionStorage.clear()); await go(q);
        eq([(await S(p)).grid, (await S(p)).seed], [was.grid, 3000000001], `a puzzle saved by the old page goes on (${q || 'plain visit'})`);
    }
});
job('keep', 'unfinished puzzles', async (p, go) => {
    await go('?d=hard&seed=7'); await fill(p, 6); const was = await S(p);
    await p.click('#new-btn'); await p.waitForFunction(() => S.seed !== 7 && !generating);
    eq(await shown(p, '#kept-btn'), '1 unfinished', 'New game keeps the puzzle that was begun');
    await p.click('#new-btn'); await p.waitForTimeout(400);
    eq(await shown(p, '#kept-btn'), '1 unfinished', 'one that was not begun is not kept');
    await fill(p, 2); await go('?d=easy&seed=99');
    eq([await shown(p, '#kept-btn'), (await S(p)).seed], ['2 unfinished', 99], 'a link opens its puzzle and keeps the one on screen');
    await p.click('#kept-btn'); await p.locator('#kept-list li').filter({hasText: 'Hard'}).last().locator('text=Continue').click(); await p.waitForTimeout(200);
    eq([(await S(p)).seed, (await S(p)).grid], [7, was.grid], 'and it goes on where it was');
    await go(null); eq((await S(p)).grid, was.grid, 'also after a reload');
    await p.click('#kept-btn'); await p.locator('#kept-list [aria-label^="Give up"]').first().click(); eq(await p.evaluate(() => kept().length), 1, 'one slip gives nothing up'); await p.locator('#kept-list .drop').click(); await p.waitForTimeout(100);
    eq([await shown(p, '#kept-btn'), await p.evaluate(() => !!document.querySelector('dialog[open]'))], ['', false], 'one can be given up');
    await p.evaluate(() => { for (let s = 1; s < 15; s++) { S.seed = 1000 + s; keep(snapshot()); } });
    check(await p.evaluate(() => kept().length) === 8, 'the list has an end');
});
job('keep', 'solved, damaged, level', async (p, go) => {
    await go('?d=expert&seed=3'); await p.evaluate(() => { opts.level = 'expert'; writeJSON(OPTS_KEY, opts); }); await fill(p, 81);
    check((await S(p)).solved && await shown(p, '#win-title') === 'New best time!', 'the last digit wins');
    await p.click('#win-close'); await p.keyboard.press('Control+z');
    check((await S(p)).solved, 'a win cannot be undone');
    await go(null); const next = await S(p);
    check(next.seed !== 3 && next.level === 'expert', 'a solved puzzle does not come back, the next one has the level last chosen', JSON.stringify([next.seed, next.level]));
    for (const bad of ['{', 'null', '{"v":2,"grid":[1]}', JSON.stringify({v: 2, grid: new Array(81).fill(0), given: new Array(81).fill(0), solution: new Array(81).fill(0)})]) {
        await p.evaluate(() => { window.save = () => {}; S.solved = true; }); await p.evaluate(b => { localStorage['sudoku.v2.save'] = b; localStorage['sudoku.v2.kept'] = b; localStorage['sudoku.v2.days'] = b; }, bad);
        await go(''); check(/[1-9]/.test((await S(p)).given), 'a damaged save starts afresh', bad.slice(0, 20));
    }
});

job('hint', 'steps', async (p, go) => {
    await go('?d=expert&seed=5'); let chains = 0;
    for (let n = 0; n < 60 && !(await S(p)).solved; n++) {
        const before = (await S(p)).grid;
        await p.evaluate(() => document.querySelector('#hint-btn').click());
        const steps = await p.evaluate(() => coach.steps && coach.steps.length); chains += steps > 1;
        check(await shown(p, '#coach-text') && (await S(p)).grid === before, 'a hint says something and fills in nothing');
        const bent = await p.evaluate(() => { const h = cells.map(c => c.el.getBoundingClientRect()), a = k => h.map(r => r[k]); return Math.max(...a('height')) - Math.min(...a('height')) + Math.max(...a('width')) - Math.min(...a('width')); });
        check(bent < 2.5, 'a hint does not bend the board', bent);
        for (let k = 0; k < steps; k++) await p.evaluate(() => document.querySelector('#coach-go').click());
        const after = (await S(p)).grid; check([...after].filter((c, i) => c !== before[i]).length === 1, 'its last button fills in one digit');
    }
    const s = await S(p); check(s.solved && s.mistakes === 0 && s.hints > 40 && chains > 0, 'hints alone lead to the end', JSON.stringify([s.solved, s.hints, chains]));
    check(!(await store(p))['sudoku.v2.best'], 'and set no record');
});
job('hint', 'mistakes', async (p, go) => {
    await go('?d=easy&seed=5');
    const wrong = await p.evaluate(() => { const i = S.grid.indexOf(0); select(i); return S.solution[i] % 9 + 1; });
    await p.locator('.digit').nth(wrong - 1).tap();
    check(/bad/.test(await p.evaluate(() => cells[S.sel].el.className)) && await shown(p, '#mistake-chip') === 'Mistakes: 1', 'a mistake is marked');
    await p.click('#hint-btn'); eq(await shown(p, '#coach-kind'), 'A wrong digit', 'a hint names the wrong digit first');
    await p.keyboard.press('Escape'); eq(await shown(p, '#coach-kind'), '', 'Escape closes it');
    await p.click('#hint-btn'); await p.click('#coach-go'); check(await p.evaluate(() => wrongCells().length) === 0, 'and takes it away');
    await p.click('#settings-btn'); await p.click('label:has(#opt-mistakes)'); await p.click('#settings-btn'); await p.waitForTimeout(700);     // the first shake is over
    // a digit nobody can see to be wrong: no twin in its row, column or box
    const quiet = await p.evaluate(() => { for (let i = 0; i < 81; i++) if (!S.grid[i]) for (let d = 1; d < 10; d++) if (d !== S.solution[i] && !core.PEERS[i].some(j => S.grid[j] === d)) { select(i); return d; } });
    await p.locator('.digit').nth(quiet - 1).tap();
    check(!/bad|shake/.test(await p.evaluate(() => cells[S.sel].el.className)) && !await shown(p, '#mistake-chip'), 'with the marks off a wrong digit is taken without a word');
    await fill(p, 81); check(!(await S(p)).solved, 'a full board with a wrong digit is not solved');
    eq([await shown(p, '#coach-text'), await shown(p, '#coach-go')], ['The board is full, but one digit is wrong.', 'Show me'], 'and that is said');
    await p.click('#coach-go'); check(await p.evaluate(() => cells.some(c => /bad/.test(c.el.className))), 'the wrong one is shown on request');
}, {viewport: {width: 1280, height: 800}, hasTouch: true});
job('hint', 'stuck', async (p, go) => {
    await go('?d=easy&seed=1');
    const seed = await p.evaluate(() => { for (let s = 1; s < 60; s++) { const m = core.generate(s, 'master', 5000), v = m.puzzle.slice(); while (v.includes(0)) { const c = Steps.chain(v); if (!c) return s; const [i, d] = c.at(-1).place; v[i] = d; } } });
    await go('?d=master&seed=' + seed);
    const stuck = await p.evaluate(() => { while (S.grid.includes(0)) { const s = Steps.chain([...S.grid]); if (!s) return true; const [i, d] = s.at(-1).place; select(i); placeDigit(d); } });
    check(stuck, 'this Master puzzle needs trial and error'); if (!stuck) return;
    const before = (await S(p)).grid; await p.evaluate(() => { S.sel = -1; }); await p.click('#hint-btn');
    eq(await shown(p, '#coach-kind'), 'Trial and error', 'a hint says so');
    check(await p.evaluate(() => coach.stuck.mask & Steps.bit(S.solution[coach.stuck.cell]) && Steps.digits(coach.stuck.mask).length > 1), 'and between which digits'); await p.click('#coach-go');
    const now = await S(p); check([...now.grid].filter((c, i) => c !== before[i]).length === 1 && now.mistakes === 0, 'and offers a right digit');
});

const local = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
job('daily', 'today', async (p, go) => {
    await go('?d=hard&seed=7'); await fill(p, 3);
    await p.click('#daily-btn'); await p.waitForFunction(() => S.day && !generating); const T = local(), s = await S(p);
    eq([s.day, s.seed], [T, +T.replace(/-/g, '')], 'the Daily button opens the day\'s puzzle'); eq(await shown(p, '#kept-btn'), '1 unfinished', 'and keeps the other');
    await fill(p, 4); await go('?daily'); eq((await S(p)).grid.replace(/0/g, '').length, s.given.replace(/\./g, '').length + 4, 'coming back by the plain daily link goes on with it');
    await go(null); check(p.url().endsWith('?daily=' + T), 'the address names the day');
    await p.evaluate(() => { S.time = 372; }); await fill(p, 81);
    const days = JSON.parse((await store(p))['sudoku.v2.days']); check(days[T] >= 372 && days[T] < 376, 'the time is kept for the daily page', JSON.stringify(days));
    eq(await shown(p, '#win-title'), 'Today’s puzzle is solved!', 'the win card says so');
    await go('?daily'); const again = await S(p); check(again.solved && !again.grid.includes('0') && !(await store(p))['sudoku.v2.save'], 'a solved day shows its solved board');
    await p.click('#new-btn'); await p.waitForFunction(() => !S.solved); eq([(await S(p)).day, await shown(p, '#kept-btn')], ['', '1 unfinished'], 'New game goes on without the day');
});
job('daily', 'yesterday', async (p, go) => {
    const y = await (async () => { await go('?daily=2026-12-20'); return S(p); })();
    eq([y.day, y.level], ['2026-12-20', 'hard'], 'a past day can be opened'); await fill(p, 2);
    await go('?daily'); eq([(await S(p)).day, await shown(p, '#kept-btn')], [local(), '1 unfinished'], 'yesterday\'s begun puzzle waits, today\'s is open');
    for (const q of ['?daily=2999-01-01', '?daily=2026-02-31', '?daily=x']) { await go(q); eq((await S(p)).day, local(), `${q} is today`); }
});

for (const [width, height] of [[390, 664], [360, 640], [844, 390], [750, 342], [667, 331], [568, 320], [768, 1024], [1280, 720], [1920, 1080]]) job('fit', `${width} x ${height}`, async (p, go) => {
    await go('?d=hard&seed=7'); await fill(p, 2);
    const m = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return {board: r('#board'), pad: r('#pad'), hint: r('#hint-btn'), neu: r('#new-btn'), wide: document.documentElement.scrollWidth - innerWidth, h: innerHeight}; });
    check(m.board.top >= 0 && m.board.bottom <= m.h && m.pad.bottom <= m.h && m.hint.bottom <= m.h, 'board, digits and hint are on the first screen', JSON.stringify([m.board.bottom, m.pad.bottom, m.hint.bottom, m.h]));
    if (height > 560 && width > 380 || width > 600) check(m.neu.bottom <= m.h, 'so is New game', m.neu.bottom);
    check(m.board.width > Math.min(width, height) * .82 || m.board.width >= 530, 'the board is large', m.board.width); check(m.wide <= 0, 'nothing sticks out sideways', m.wide);
    const y = await p.evaluate(() => { const a = document.querySelector('#pad').getBoundingClientRect().top + scrollY; hint(); const c = document.querySelector('#coach').getBoundingClientRect(); return [a, document.querySelector('#pad').getBoundingClientRect().top + scrollY, c.width, c.height]; });
    check(y[0] === y[1] && y[2] > 200 && y[3] > 60, 'the hint opens without moving anything', JSON.stringify(y));
}, {viewport: {width, height}, hasTouch: width < 900, isMobile: width < 900});

if (jobs.length) {
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const {chromium} = createRequire(import.meta.url)('playwright'), url = `http://127.0.0.1:${server.address().port}/games/sudoku.html`;
    const browser = await chromium.launch();
    await Promise.all([0, 1, 2, 3].map(async () => {
        for (let j; j = jobs.shift();) {
            const before = failed, context = await browser.newContext(j.view), p = await context.newPage(); p.setDefaultTimeout(10000);
            p.on('pageerror', e => check(false, 'no error on the page', e.message)); p.on('dialog', d => { check(false, 'no dialog of the browser', d.message()); d.accept(); });
            const go = async q => { await (q === null ? p.reload() : p.goto(url + q)); await p.waitForFunction(() => !generating && S.solution[0] && !document.querySelector('#veil-loading.show')); };
            try { await j.run(p, go); } catch (e) { check(false, 'ran to its end', e.message.split('\n')[0]); }
            if (failed > before) console.log(`     ^ ${j.name}`);
            await context.close();
        }
    }));
    await browser.close(); server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
