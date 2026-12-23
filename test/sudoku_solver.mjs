#!/usr/bin/env node
// Test suite for tools/sudoku_solver.html (Sudoku Solver).
//
// The page says three things nobody can check at a glance: that a solution is the only one, that a step follows from
// what is on the grid, and which digits may be the wrong one. The old page called any filled grid "Solved", also when a
// forgotten clue left dozens of answers. So here:
//   parse     what people paste: 81 digits, dots, links, drawn grids, spreadsheet cells, blanks as spaces; what is refused
//   solve     counts against a second solver that shares no code; published puzzles; the grids that take naive solvers
//             minutes (17 clues, Norvig's impossible one) stay within a budget of nodes, not of time
//   steps     every step on some 200 made puzzles and the famous hard ones: a digit it places is the solution's, a
//             candidate it strikes out is not; the path reaches the end; each method turns up; the words fit the move
//   wrong     one digit of a proper puzzle changed: when no solution is left, the marked digits hold the changed one
//   common    what is filled in when there are several solutions is the same in all of them, and nothing is left out
//   page      in Chromium, on a phone: typing, solving, stepping, undo, paste, link, reload, keys (needs Playwright)
//
//   node test/sudoku_solver.mjs                 # everything, about 10 seconds
//   node test/sudoku_solver.mjs steps wrong     # named suites only
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const picked = process.argv.slice(2), on = s => !picked.length || picked.includes(s);
let passes = 0, failures = 0;
const check = (ok, what, detail = '') => { if (ok) passes++; else { failures++; console.log(`FAIL  ${what} ${detail}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const src = readFileSync(join(ROOT, 'tools/sudoku_solver.html'), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const box = {module: {exports: {}}}; vm.runInNewContext(src, box);
const S = box.module.exports;
const grid = t => [...t].map(c => c === '.' ? 0 : +c), text = v => Array.from(v).join('');

const NEWS = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const NEWS_DONE = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
const HARD = {
    inkala: ['800000000003600000070090200050007000000045700000100030001000068008500010090000400', '812753649943682175675491283154237896369845721287169534521974368438526917796318452'],
    escargot: ['100007090030020008009600500005300900010080002600004000300000010040000007007000300', '162857493534129678789643521475312986913586742628794135356478219241935867897261354'],
    golden: ['000000039000001005003050800008090006070002000100400000009080050020000600400700000', '']
};
const PUZZLE_WITH_CUTS = '000600400700003600000091080000000000050180003000306045040200060903000000020000100';
const SEVENTEEN = '000000000000003085001020000000507000004000100090000000500000073002010000000040009';
const IMPOSSIBLE = '.....5.8....6.1.43..........1.5........1.6...3.......553.....61........4.........';

// A second solver, as plain as can be: exact cover by sets of 324 conditions, no code or idea shared with the page's.
function count(v, cap, found = []) {
    const rows = [], cols = new Map();
    for (let i = 0; i < 81; i++) for (let d = 1; d < 10; d++) if (!v[i] || v[i] === d) {
        const r = i / 9 | 0, c = i % 9, b = (r / 3 | 0) * 3 + (c / 3 | 0);
        rows.push([i, d, [i, 81 + r * 9 + d - 1, 162 + c * 9 + d - 1, 243 + b * 9 + d - 1]]);
    }
    for (let k = 0; k < 324; k++) cols.set(k, new Set());
    rows.forEach((r, n) => r[2].forEach(k => cols.get(k).add(n)));
    const out = Array(81).fill(0);
    const go = () => {
        let best = null; for (const [k, s] of cols) if (!best || s.size < best[1].size) best = [k, s];
        if (!best) { found.push(out.slice()); return found.length >= cap; }
        for (const n of [...best[1]]) {
            const removed = [], [i, d, ks] = rows[n]; out[i] = d;
            for (const k of ks) { const s = cols.get(k); for (const m of s) for (const j of rows[m][2]) if (j !== k && cols.has(j)) cols.get(j).delete(m); cols.delete(k); removed.push([k, s]); }
            const stop = go();
            for (const [k, s] of removed.reverse()) { cols.set(k, s); for (const m of s) for (const j of rows[m][2]) if (j !== k && cols.has(j)) cols.get(j).add(m); }
            if (stop) return true;
        }
        return false;
    };
    go(); return found;
}

let seed = 20261223;
const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// A proper puzzle: a filled grid from a scrambled known one, then clues taken away while one solution is left.
function make(least) {
    const map = mix([1, 2, 3, 4, 5, 6, 7, 8, 9]), lines = () => mix([0, 1, 2]).flatMap(b => mix([0, 1, 2]).map(k => b * 3 + k)), rs = lines(), cs = lines();
    const full = Array.from({length: 81}, (_, i) => map[+NEWS_DONE[rs[i / 9 | 0] * 9 + cs[i % 9]] - 1]), v = full.slice();
    let left = 81;
    for (const i of mix([...Array(81).keys()])) { if (left <= least) break; const d = v[i]; v[i] = 0; if (S.solve(v, 2).n === 1) left--; else v[i] = d; }
    return {v, full};
}
const PUZZLES = on('steps') || on('wrong') || on('common') || on('solve') ? Array.from({length: 200}, (_, n) => make(n % 3 ? 20 : 30)) : [];

if (on('parse')) {
    const good = (t, what, want = NEWS) => { const r = S.parse(t); check(r.v && text(r.v) === want, 'parse: ' + what, JSON.stringify(r.error || (r.v && text(r.v)))); };
    const lines = NEWS.match(/.{9}/g);
    good(NEWS, '81 digits');
    good('  ' + NEWS.replace(/0/g, '.') + '\n', 'dots, spaces around it');
    good('https://www.sudokuwiki.org/sudoku.htm?bd=' + NEWS, 'inside a link');
    good(lines.join('\n'), 'nine lines'); good(lines.join('\r\n') + '\r\n', 'Windows line ends');
    good(lines.map(l => [...l].join(' ')).join('\n'), 'digits with spaces between them');
    good(lines.map(l => l.replace(/0/g, ' ')).join('\n'), 'blanks as spaces');
    good(lines.map(l => l.replace(/0/g, ' ').trimEnd()).join('\n'), 'blanks as spaces, cut off at the end');
    good(lines.map(l => [...l].map(c => c === '0' ? '' : c).join('\t')).join('\n'), 'cells of a spreadsheet');
    good(lines.map(l => [...l].map(c => c === '0' ? '' : c).join(',')).join('\n'), 'comma separated');
    good(lines.map(l => [...l].map(c => c === '0' ? '' : c).join(';')).join('\n') + '\n', 'semicolons');
    good(lines.map((l, i) => (i % 3 ? '' : '+-------+-------+-------+\n') + '| ' + l.match(/.../g).map(t => [...t].join(' ')).join(' | ') + ' |').join('\n').replace(/0/g, '.') + '\n+-------+-------+-------+', 'a drawn grid');
    good(lines.map((l, i) => l.match(/.../g).join('|') + (i === 2 || i === 5 ? '\n---+---+---' : '')).join('\n').replace(/0/g, '_'), 'bars and underscores');
    good('*-----------*\n' + lines.map((l, i) => '|' + l.match(/.../g).join('|') + '|' + (i === 2 || i === 5 ? '\n|---+---+---|' : '')).join('\n').replace(/0/g, '.') + '\n*-----------*', 'a forum grid with starred corners');
    good(lines.map((l, i) => l.match(/.../g).join('|') + (i === 2 || i === 5 ? '\n---|---|---' : '')).join('\n').replace(/0/g, '.'), 'ruled lines of nine hyphens');
    good(JSON.stringify(lines.map(l => [...l].map(Number))), 'a nested list');
    good(lines.map(l => l.replace(/0/g, '-')).join('\n'), 'hyphens for blanks');
    good(NEWS.replace(/0/g, '*'), 'stars'); good([...NEWS].map(c => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join(''), 'full-width digits');
    const first = '.........' + NEWS.slice(9); good(first.match(/.{9}/g).join('\n').replace(/\./g, '-'), 'an empty first row in hyphens', first.replace(/\./g, '0'));
    for (const [t, want] of [['', 'no Sudoku'], ['hello', 'no Sudoku'], [NEWS.slice(1), '80 squares'], [NEWS + '1', '82 squares']]) check((S.parse(t).error || '').includes(want), `parse: refuses ${t.length} characters`, JSON.stringify(S.parse(t)));
}

if (on('solve')) {
    eq(text(S.solve(grid(NEWS)).first), NEWS_DONE, 'solve: the puzzle of the Wikipedia article');
    for (const k in HARD) { const s = S.solve(grid(HARD[k][0])); eq(s.n, 1, `solve: ${k} has one solution`); if (HARD[k][1]) eq(text(s.first), HARD[k][1], `solve: ${k}`); else eq(text(s.first), text(count(grid(HARD[k][0]), 2)[0]), `solve: ${k}`); }
    for (const [k, v, n] of [['17 clues', SEVENTEEN, 1], ['Norvig\'s impossible one', IMPOSSIBLE, 0]]) { const s = S.solve(grid(v)); eq(s.n, n, 'solve: ' + k); check(s.nodes < 5000 && !s.open, `solve: ${k} within budget`, String(s.nodes)); }
    eq(S.solve(Array(81).fill(0), 100).n, 100, 'solve: an empty grid stops at the cap');
    eq(S.solve(grid('55' + '0'.repeat(79))).n, 0, 'solve: a clash has no solution'); eq(Array.from(S.clashes(grid('55' + '0'.repeat(79)))), [0, 1], 'solve: both clashing squares are named');
    eq(S.solve(grid(NEWS_DONE)).n, 1, 'solve: a finished grid');
    let differ = 0, nodes = 0;
    for (let n = 0; n < 120; n++) {
        const v = PUZZLES[n].v.slice(); for (let k = n % 5; k > 0; k--) { const at = v.map((d, i) => d ? i : -1).filter(i => i >= 0); v[at[rnd() * at.length | 0]] = 0; }
        if (n % 4 === 0) { const i = v.indexOf(0); v[i] = 1 + (rnd() * 9 | 0); }
        const s = S.solve(v, 30); nodes = Math.max(nodes, s.nodes); if (s.open || s.n !== count(v, 30).length) differ++;
    }
    eq(differ, 0, 'solve: as many solutions as the second solver finds, on 120 grids with 0, 1 or more'); check(nodes < 2000, 'solve: node budget', String(nodes));
}

if (on('steps')) {
    const kinds = {}; let wrong = [], unfinished = 0, silent = 0, fallback = 0;
    const all = [...PUZZLES.map(p => p.v), ...Object.values(HARD).map(h => grid(h[0])), grid(SEVENTEEN), grid(NEWS)];
    for (const v of all) {
        const sol = Array.from(S.solve(v, 2).first), p = S.path(v, sol);
        for (const s of p.steps) {
            kinds[s.kind] = (kinds[s.kind] || 0) + 1;
            if (s.place && sol[s.place[0]] !== s.place[1]) wrong.push([s.kind, text(v)]);
            for (const [i, d] of s.cut) if (sol[i] === d) wrong.push([s.kind, text(v)]);
            if (!s.place && !s.cut.length) silent++;
            if (s.by && !s.by.every(i => i !== s.place[0])) wrong.push(['circled', s.kind]);
            // a trial shows its proof: the supposed digit, what it forces, and why the red squares are left with nothing
            if (s.kind === 'Trial') { const g = S.after(v, p.steps, p.steps.indexOf(s)).g, all = [s.cut[0], ...s.chain]; for (const [i, d] of all) { if (g[i]) wrong.push(['trial fills a square twice', text(v)]); g[i] = d; }
                if (s.fail.length === 1) { const left = S.digits(S.candidates(g)[s.fail[0]]), told = s.lost.map(x => x[1]); if (String(left) !== String(told)) wrong.push(['trial leaves digits unexplained', left, told]); if (told.length && !/helped by|earlier steps/.test(s.text)) wrong.push(['trial without its methods', s.text]); } }
            if (/undefined|NaN/.test(s.text) || !s.text.endsWith('.')) wrong.push(['words', s.text]);
            if (s.unit !== undefined && !s.hot.every(i => S.UNITS[s.unit].includes(i))) wrong.push(['marked squares outside the row, column or box', s.kind]);
        }
        fallback += p.steps.filter(s => s.kind === 'From the solution').length;
        if (text(S.after(v, p.steps, p.steps.length).g) !== text(sol)) unfinished++;
    }
    eq(wrong.slice(0, 3), [], `steps: none of them wrong on ${all.length} puzzles`); eq(unfinished, 0, 'steps: every path reaches the solution'); eq(silent, 0, 'steps: every step does something');
    for (const k of ['Last square', 'Hidden single', 'Naked single', 'Pointing', 'Claiming', 'Naked pair', 'Hidden pair', 'Naked triple', 'Hidden triple', 'X-Wing', 'XY-Wing', 'XYZ-Wing', 'Swordfish', 'Trial']) check(kinds[k], 'steps: turned up: ' + k, JSON.stringify(kinds));
    check(fallback <= 5, 'steps: a digit is taken from the solution only on the hardest puzzles known', String(fallback));
    eq(S.path(grid(NEWS), grid(NEWS_DONE)).label, 'Easy', 'steps: an easy puzzle is called easy');
    const page = readFileSync(join(ROOT, 'tools/sudoku_solver.html'), 'utf8'), listed = k => [...page.match(new RegExp(`const ${k} = \\[(.*?)\\]`))[1].matchAll(/'(.*?)'/g)].map(m => m[1]);
    eq(listed('EXAMPLES').map(t => S.path(grid(t), S.solve(grid(t)).first).label), listed('NAMES'), 'steps: the examples are as hard as their buttons say');
    // Without a solution to go by, steps must hold for every solution
    let broke = 0;
    for (const {v, full} of PUZZLES.slice(0, 60)) { const w = v.slice(); for (let k = 0; k < 2; k++) w[w.findIndex(Boolean)] = 0; for (const s of S.path(w, null).steps) if (s.place ? full[s.place[0]] !== s.place[1] : s.cut.some(([i, d]) => full[i] === d)) broke++; }
    eq(broke, 0, 'steps: with a clue missing they still hold');
    if (process.env.VERBOSE) console.log(kinds);
}

if (on('wrong')) {
    let none = 0, missed = 0, marks = 0;
    for (const {v} of PUZZLES) {
        const at = v.map((d, i) => d ? i : -1).filter(i => i >= 0), i = at[rnd() * at.length | 0], w = v.slice(); w[i] = 1 + (w[i] + (rnd() * 8 | 0)) % 9;
        if (w[i] === v[i] || S.solve(w, 1).n) continue;
        none++; const s = Array.from(S.suspects(w)); marks += s.length; if (!s.includes(i)) missed++;
    }
    check(none > 100, 'wrong: enough cases', String(none)); eq(missed, 0, 'wrong: the changed digit is always among the marked ones');
    if (process.env.VERBOSE) console.log(`marked on average: ${(marks / none).toFixed(1)} in ${none} cases`);
}

if (on('common')) {
    let off = 0, seen = 0;
    for (const {v} of PUZZLES.slice(0, 80)) {
        const w = v.slice(); w[w.findIndex(Boolean)] = 0; const all = count(w, 400); if (all.length < 2 || all.length >= 400) continue; seen++;
        const want = w.map((_, i) => all.every(s => s[i] === all[0][i]) ? all[0][i] : 0); if (text(S.common(w)) !== text(want)) off++;
    }
    check(seen > 30, 'common: enough cases', String(seen)); eq(off, 0, 'common: exactly what all solutions share');
}

if (on('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, new URL(q.url, 'http://x').pathname); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/sudoku_solver.html`, browser = await chromium.launch();
    const open = async (hash = '') => {
        const context = await browser.newContext({viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write']});
        await context.route(u => u.hostname !== '127.0.0.1', r => r.abort());
        const p = await context.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => check(false, 'page: error', e.message));
        await p.goto(url + hash); return p;
    };
    const digits = p => p.evaluate(() => [...document.querySelectorAll('.c')].map(e => !e.matches('.ghost') && e.querySelector('b')?.textContent || '0').join(''));
    const says = p => p.textContent('#say'), pens = p => p.locator('.c.pen').count(), key = (p, t) => p.click(`#pad button:text-is("${t}")`);
    const enter = async (p, t) => { await p.locator('.c').first().tap(); for (const c of t) await key(p, c === '0' ? '→' : c); };
    // one digit of the newspaper puzzle changed so that nothing clashes and yet nothing fits
    const [WRONG, WRONG_AT] = (() => { for (let i = 0; i < 81; i++) if (NEWS[i] !== '0') for (let d = 1; d < 10; d++) { const w = grid(NEWS); w[i] = d; if (!S.clashes(w).length && !S.solve(w, 1).n) return [text(w), i]; } })();
    const cases = {
        async 'typed on the pad, solved, told apart'() {
            const p = await open(); await enter(p, NEWS); eq(await digits(p), NEWS, 'page: pad types the puzzle over the example'); check((await says(p)).includes('30 clues, exactly one solution'), 'page: verdict while typing', await says(p));
            await p.click('#solve'); eq(await digits(p), NEWS_DONE, 'page: solved'); eq(await pens(p), 51, 'page: found digits look different from typed ones'); check((await says(p)).includes('only solution'), 'page: says it is the only one');
            await p.click('#solve'); eq(await digits(p), NEWS, 'page: solution hidden again');
        },
        async 'a clue missing, a clue wrong'() {
            const p = await open('#' + NEWS.slice(0, 20) + '0' + NEWS.slice(21)); check((await says(p)).includes('More than one'), 'page: a missing clue is noticed', await says(p));
            await p.click('#solve'); check((await says(p)).includes('solutions, so a clue is missing') && (await digits(p)).includes('0'), 'page: does not call it solved', await says(p));
            await p.click('#next'); check(!(await digits(p)).includes('0') && (await says(p)).startsWith('One of several'), 'page: one of them on request');
            const q = await open('#' + WRONG); check((await says(q)).startsWith('No solution'), 'page: a wrong digit is noticed', await says(q)); check((await q.locator('.c.doubt').count()) > 0 && await q.locator('.c').nth(WRONG_AT).evaluate(e => e.classList.contains('doubt')), 'page: it is marked'); check(await q.isDisabled('#solve'), 'page: nothing to solve');
        },
        async 'steps, back, undo'() {
            const p = await open('#' + PUZZLE_WITH_CUTS); let cuts = 0;
            for (let n = 0; n < 400 && !await p.isDisabled('#next'); n++) { await p.evaluate(() => document.getElementById('next').click()); cuts += await p.locator('.cut').count() ? 1 : 0; if (!(await digits(p)).includes('0')) break; }
            eq(await digits(p), text(S.solve(grid(PUZZLE_WITH_CUTS)).first), 'page: step by step to the solution'); check(cuts > 0, 'page: struck out candidates are shown');
            await p.click('#back'); check((await digits(p)).includes('0'), 'page: one step back'); await p.click('#clear'); eq(await digits(p), '0'.repeat(81), 'page: clear'); await p.click('#undo'); check((await digits(p)).split('0').length < 4, 'page: undo brings the steps back');
            await p.click('#how summary'); await p.click('#list li:nth-child(3) button'); eq(await p.locator('#list [aria-current=step]').count(), 1, 'page: a step can be picked from the list');
        },
        async 'filling in by oneself keeps the steps'() {
            const p = await open('#' + NEWS); await p.click('#next'); await p.click('#next'); eq(await pens(p), 2, 'page: two steps'); const now = await digits(p), i = [...now].indexOf('0');
            await p.locator('.c').nth(i).tap(); await key(p, NEWS_DONE[i]); eq(await pens(p), 2, 'page: a right digit leaves them'); await p.locator('.c').nth(0).tap(); await key(p, '4'); eq(await pens(p), 0, 'page: a changed clue takes them away'); await p.click('#undo'); eq(await pens(p), 2, 'page: undo');
        },
        async 'reload, paste, link'() {
            const p = await open(); await p.evaluate(t => { const d = new DataTransfer(); d.setData('text', t); document.dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); }, NEWS); eq(await digits(p), NEWS, 'page: Ctrl+V anywhere');
            await p.click('#next'); await p.waitForTimeout(700); const was = await digits(p); await p.reload(); eq(await digits(p), was, 'page: the puzzle and its step survive a reload');
            await p.click('#link'); await p.waitForTimeout(100); const link = await p.evaluate(() => navigator.clipboard.readText()); eq(link.split('#')[1], NEWS, 'page: the link holds the clues'); const q = await open('#' + link.split('#')[1]); eq(await digits(q), NEWS, 'page: the link opens the puzzle');
            await p.click('#pasteBtn'); await p.fill('#text', '123'); check((await p.textContent('#pasteErr')).includes('3 squares'), 'page: a refused paste says why'); eq(await digits(p), was, 'page: and changes nothing'); await p.fill('#text', HARD.inkala[0]); eq(await digits(p), HARD.inkala[0], 'page: a good one closes the field');
        },
        async 'keyboard'() {
            const p = await open(); await p.keyboard.type(NEWS.replace(/0/g, ' ')); eq(await digits(p), NEWS, 'page: typed on a keyboard with spaces');
            await p.locator('.c').nth(80).tap(); await p.keyboard.press('ArrowUp'); eq(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Row 8, column 9, 5', 'page: arrows move, and the square says what it holds');
            await p.keyboard.press('Backspace'); eq((await digits(p))[71], '0', 'page: Backspace'); await p.keyboard.press('Control+z'); eq(await digits(p), NEWS, 'page: Ctrl+Z'); await p.keyboard.press('Control+y'); eq((await digits(p))[71], '0', 'page: Ctrl+Y');
        }
    };
    await Promise.all(Object.entries(cases).map(([name, run]) => run().catch(e => check(false, 'page: ' + name, e.message.split('\n')[0]))));
    await browser.close(); server.close();
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
