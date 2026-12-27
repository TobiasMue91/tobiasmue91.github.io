// What comes out of the printer: Sudoku, Word Search, Nonogram and the Flashcard Maker.
//   node test/paper.mjs                  # everything, about 15 seconds
//   node test/paper.mjs sudoku logo      # named parts only: sudoku, others, logo
//
// Sudoku printed an empty box: its thick lines are a background laid over the board, and browsers leave backgrounds out on paper and
// put white in their place. The Nonogram lost its grid the same way, the Flashcard Maker printed a blank page on Ctrl+P, and the
// floating logo lay on the last figure of a loan schedule. So here:
//   sudoku   every printed puzzle has one solution, its answers are that solution, the pages asked for are the pages printed on A4 and
//            on Letter; the puzzle on the board prints with and without what was filled in; the game waits meanwhile and goes on after
//   others   Ctrl+P gives the puzzle or the cards alone, on one page, right to the letter; outside a puzzle the page prints as it is
//   logo     the floating logo is not printed
// Not promised: how Safari and Firefox lay out the paper. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const picked = process.argv.slice(2);
let passed = 0, failed = 0;
const check = (ok, what, detail = '') => { if (ok) passed++; else { failed++; console.log(`FAIL ${what} ${detail}`); } };
const eq = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), what, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const SITE = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch(), jobs = [];
const job = (part, page, run, options = {}) => { if (!picked.length || picked.includes(part)) jobs.push([page, run, options]); };

const sheets = async (p, format = 'A4') => (await p.pdf({format, printBackground: false, preferCSSPageSize: true})).toString('latin1').match(/\/Type\s*\/Page\b/g).length;
// What is in sight on paper, by the page's own print styles
const onPaper = async (p, look) => { await p.emulateMedia({media: 'print'}); const r = await p.evaluate(look); await p.emulateMedia({media: null}); return r; };
const alone = p => onPaper(p, () => { const seen = [...document.body.children].filter(e => e.checkVisibility()).map(e => e.id || e.tagName); return seen.join(); });

// The grids on the drawn pages, read back from the drawing: [printed digits, digits by hand] of each, by where the numbers stand
const readGrids = () => [...document.querySelectorAll('#paper svg')].flatMap(svg => {
    const frames = [...svg.querySelectorAll('path[stroke="#000"]')].map(e => { const m = e.getAttribute('d').match(/^M([\d.]+) ([\d.]+)v([\d.]+)/); return m.slice(1).map(Number); });
    const texts = [...svg.querySelectorAll('text[text-anchor=middle]')].map(t => [+t.getAttribute('x'), +t.getAttribute('y'), t.textContent, t.hasAttribute('font-weight'), +t.getAttribute('font-size')]);
    return frames.map(([x, y, side]) => {
        const c = side / 9, print = Array(81).fill(0), hand = Array(81).fill(0); let notes = 0;
        for (const [tx, ty, t, bold, size] of texts) {
            const col = Math.floor((tx - x) / c), row = Math.floor((ty - y) / c); if (col < 0 || col > 8 || row < 0 || row > 8) continue;
            if (size < c * .4) notes++; else (bold ? print : hand)[row * 9 + col] = +t;
        }
        return {print, hand, notes};
    });
});
const ready = p => p.waitForFunction(() => !document.querySelector('#print-go').disabled && document.querySelector('#print-look svg'));

job('sudoku', 'games/sudoku.html?print', async p => {
    await ready(p);
    for (const [level, per, pages, extra] of [['medium', 4, 1, 1], ['mixed', 6, 3, 2], ['expert', 1, 2, 1], ['easy', 2, 5, 1]]) {
        await p.selectOption('#print-level', level); await p.selectOption('#print-per', String(per)); await p.selectOption('#print-pages', String(pages)); await ready(p);
        for (const f of ['A4', 'Letter']) eq(await sheets(p, f), pages + extra, `${level}, ${per} a page, ${pages} pages on ${f}`);
        const g = await p.evaluate(readGrids), n = per * pages;
        eq(g.length, 2 * n, 'every puzzle and every answer is drawn');
        const bad = await p.evaluate(g => g.slice(0, g.length / 2).filter((q, i) => { const a = g[g.length / 2 + i], full = a.print.map((v, k) => v || a.hand[k]);
            return core.countSolutions(Int8Array.from(q.print), 2) !== 1 || q.hand.some(Boolean) || q.print.some((v, k) => v !== a.print[k]) || full.includes(0) || core.UNITS.some(u => new Set(u.map(k => full[k])).size !== 9); }).length, g);
        eq(bad, 0, 'each has one solution, and its answer is that solution');
        eq(new Set(g.slice(0, n).map(q => q.print.join(''))).size, n, 'no puzzle comes twice');
    }
    eq(await alone(p), 'paper', 'nothing else is printed');
    const first = () => p.evaluate(() => document.querySelector('#print-look').innerHTML), was = await first();
    await p.click('label:has(#print-answers)'); await ready(p); eq(await sheets(p), 5, 'without answers'); check((await first()).length === was.length, 'the puzzles stay the same when a setting changes');
    await p.click('#print-other'); await ready(p); check(await first() !== was, 'Different puzzles makes others');
    await p.reload(); await p.goto(SITE + 'games/sudoku.html?print'); await ready(p); eq(await p.inputValue('#print-per'), '2', 'the settings are kept');
});
job('sudoku', 'games/sudoku.html?d=hard&seed=11', async p => {
    await p.waitForFunction(() => S.solution[0] && !generating);
    await p.evaluate(() => { window.print = () => window.printed = document.querySelectorAll('#paper svg').length; const e = [...Array(81).keys()].filter(i => !S.grid[i]); select(e[0]); placeDigit(S.solution[e[0]]); S.notesMode = true; select(e[1]); placeDigit(1); placeDigit(2); });
    eq(await sheets(p), 1, 'Ctrl+P prints one page');
    const [g] = await p.evaluate(readGrids), s = await p.evaluate(() => ({given: S.grid.reduce((a, v, i) => a + (S.given[i] ? v : 0), ''), hand: S.grid.reduce((a, v, i) => a + (S.given[i] ? 0 : v), '')}));
    eq([g.print.join(''), g.hand.join(''), g.notes], [s.given, s.hand, 2], 'the board\'s digits, the player\'s digit and notes'); eq(await alone(p), 'paper', 'and nothing else');
    await p.click('#print-btn'); check(await p.evaluate(() => S.paused), 'the clock waits while printing'); eq(await p.evaluate(() => [printer.mode, document.querySelector('#print-close').textContent]), ['this', 'Back to the game'], 'a game under way is what the print window opens on');
    await p.click('label:has(#print-mine)'); await p.click('label:has(#print-answers)'); await p.click('#print-go'); eq(await p.evaluate(() => window.printed), 2, 'this puzzle and its answer');
    const [q, a] = await p.evaluate(readGrids), sol = await p.evaluate(() => [...S.solution].join(''));
    eq([q.hand.filter(Boolean).length, q.notes, a.print.map((v, i) => v || a.hand[i]).join('')], [0, 0, sol], 'clean when asked, and the right answer');
    await p.click('#print-close'); check(await p.waitForFunction(() => !S.paused && S.running, null, {timeout: 5000}).then(() => true, () => false), 'and the game goes on'); eq(await p.evaluate(() => [S.grid.filter((v, i) => v && !S.given[i]).length, S.seed]), [1, 11], 'with everything in place');
    await p.click('#pause-btn'); await p.evaluate(() => openPrint()); await p.click('#print-close'); check(await p.evaluate(() => S.paused), 'a paused game stays paused');
});
for (const key of ['book:1', 'book:40', 'day:2026-12-25']) job('others', 'games/word_search.html#' + key, async p => {
    await p.waitForSelector('#letters span'); for (const f of ['A4', 'Letter']) eq(await sheets(p, f), 1, `word search ${key} on ${f}`);
    const m = await p.evaluate(() => { const t = [...document.querySelectorAll('#paper svg > text')].map(e => e.textContent), P = location.hash.startsWith('#day') ? SeekCore.dailyPuzzle(location.hash.slice(5)) : SeekCore.bookPuzzle(+location.hash.slice(6));
        return {grid: t.filter(x => x.length === 1).join('') === [...P.grid].join(''), words: P.words.filter(w => !t.includes(w.word)).length, blanks: document.querySelectorAll('#paper svg > path').length - P.messageCells.length, answer: document.querySelector('#paper g').textContent.includes(P.message)}; });
    check(m.grid, 'every letter'); eq([m.words, m.blanks, m.answer], [0, 0, true], 'every word, a line for each letter of the message, the answer'); eq(await alone(p), 'paper', 'and nothing else');
    const over = await p.evaluate(() => { document.querySelector('#paper').style.cssText = 'display:block;position:absolute;left:0;top:0;width:744px'; const s = document.querySelector('#paper svg'), v = s.getBoundingClientRect(), g = s.querySelector('g').getBoundingClientRect(); const out = [...s.children].filter(e => e.tagName !== 'g').map(e => e.getBoundingClientRect()).filter(b => b.left < v.left - 1 || b.right > v.right + 1 || b.bottom > g.top && b.left > v.left + v.width / 2).length; document.querySelector('#paper').style.cssText = ''; return out; });
    eq(over, 0, 'nothing leaves the page or runs into the answers');
});
job('others', 'games/nonogram.html', async p => {
    const ids = await p.evaluate(() => TESS.PUZZLES.map(q => q.id));
    for (const id of ids) {
        await p.goto(SITE + 'games/nonogram.html?' + id + '#' + id); await p.waitForSelector('#board *', {state: 'attached'}); await p.evaluate(() => dispatchEvent(new Event('beforeprint')));
        const m = await p.evaluate(id => { const P = TESS.PUZZLES.find(q => q.id === id), t = [...document.querySelectorAll('#paper text[text-anchor=middle]')].map(e => +e.textContent), want = [...P.rows, ...P.cols].flatMap(q => q.length ? q : [0]); document.querySelector('#paper').style.display = 'block';
            const s = document.querySelector('#paper svg'), v = s.getBoundingClientRect(), out = [...s.children].filter(e => { const b = e.getBoundingClientRect(); return b.left < v.left - 1 || b.right > v.right + 1 || b.bottom > v.bottom + 1; }).length; return [String(t) === String(want), out, s.textContent.toLowerCase().includes(P.name.toLowerCase())]; }, id);
        eq(m, [true, 0, false], `nonogram ${id}: its numbers, all on the page, and not what it shows`);
    }
    for (const f of ['A4', 'Letter']) eq(await sheets(p, f), 1, 'nonogram on ' + f); await p.click('#back'); await p.waitForTimeout(500);
    await sheets(p); check(await onPaper(p, () => document.querySelector('#wall').checkVisibility()), 'the wall prints as it is');
});
job('others', 'tools/flashcard_creator.html', async p => {
    await p.waitForSelector('#printBtn'); await sheets(p); check(await onPaper(p, () => document.querySelectorAll('#print .pc').length >= 8 && document.querySelector('#print').checkVisibility()), 'Ctrl+P prints the flashcards');
    eq(await p.evaluate(() => { window.print = () => window.printed = 1; document.querySelector('#printBtn').click(); return [window.printed, document.querySelectorAll('#print .sheet').length]; }), [1, 2], 'and so does the button, once');
});
job('logo', 'tools/loan_calculator.html', async p => {
    await p.waitForSelector('a.logo'); eq([await p.isVisible('a.logo'), await onPaper(p, () => document.querySelector('a.logo').checkVisibility())], [true, false], 'the logo is on the screen and not on paper');
});

await Promise.all([0, 1, 2, 3].map(async () => {
    for (let j; j = jobs.shift();) {
        const context = await browser.newContext({viewport: {width: 1280, height: 800}, ...j[2]}), p = await context.newPage(), errors = [];
        p.on('pageerror', e => errors.push(e.message)); await context.route(u => u.hostname !== '127.0.0.1' && /^https?:$/.test(u.protocol), r => r.abort());
        try { await p.goto(SITE + j[0]); await j[1](p); } catch (e) { check(false, j[0], e.message.split('\n')[0]); }
        eq(errors, [], j[0] + ': no errors'); await context.close();
    }
}));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
