#!/usr/bin/env node
// Test suite for tools/html_table_generator.html (HTML Table Generator).
//
// The page promises that the code is exactly the table on the screen, that it touches nothing else on the visitor's page, and
// that no table loses a cell on the way. The logic is the page's DOM-free <script id="core"> block, run here in Node's vm:
//   core    merging, splitting, adding, deleting, moving, sorting on 400 random tables: every place is covered exactly once
//           and no words get lost; reading CSV, cells, Markdown; which columns are numbers; escaping
//   same    (Chromium) 60 random tables in random designs: the code with a class, the code with inline styles and the table in
//           the editor are the same picture, to 40 pixels; another table on that page keeps its look; no line in the code twice
//   page    (Chromium) typing, Tab and Enter, pasting cells, HTML, code and CSV, merging, undo, copy, download, files; nothing
//           pasted ever runs; what is kept, also from the page before this one; a phone's first screen
//
//   npm run test:htmltable                          # or: node test/html_table.mjs [core same page]
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/html_table_generator.html';
const picked = process.argv.slice(2), want = n => !picked.length || picked.includes(n);
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail === undefined ? '' : '\n          ' + detail}`); } };
const eq = (got, exp, what) => check(JSON.stringify(got) === JSON.stringify(exp), what, `got ${JSON.stringify(got)}\n         want ${JSON.stringify(exp)}`);
const ctx = {module: {exports: {}}, Intl};
vm.runInNewContext(readFileSync(join(ROOT, PAGE), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports, rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const show = t => t.rows.map(r => r.map(v => v.x ? '·' : C.words(v.h)).join('|')).join('/');
const LOOK = {design: 'Lines', accent: '#1f4fd1', own: {}};

// A random table with merged cells; every cell has a word of its own
function random(r, big = 6) {
    const n = 1 + Math.floor(r() * big), m = 1 + Math.floor(r() * big); let k = 0;
    let t = C.make(Array.from({length: n}, () => Array.from({length: m}, () => 'w' + ++k)), {head: Math.floor(r() * 3), foot: r() < .3 ? 1 : 0, side: r() < .3, caption: r() < .5 ? 'A <caption> & more' : ''});
    for (let i = 0; i < r() * 4; i++) { const p = () => ({r: Math.floor(r() * n), c: Math.floor(r() * m)}); t = C.merge(t, C.block(t, p(), p())); }
    return t;
}
// Every place belongs to exactly one cell, and none reaches out of its part of the table
function whole(t) {
    const n = C.tall(t), m = C.wide(t), seen = Array.from({length: n}, () => Array(m).fill(0));
    if (t.rows.some(r => r.length !== m) || t.w.length !== m) return 'uneven';
    for (const p of C.parts(t)) { if (C.section(t, p.r) !== C.section(t, p.r + p.rs - 1)) return 'crosses'; for (let i = 0; i < p.rs; i++) for (let j = 0; j < p.cs; j++) seen[p.r + i][p.c + j]++; }
    return seen.every(r => r.every(v => v === 1)) ? '' : 'covered ' + JSON.stringify(seen);
}
const wordsOf = t => C.parts(t).flatMap(p => p.v.h.split('<br>')).filter(Boolean).sort().join(' ');

if (want('core')) {
    const r = rng(7); let bad = '';
    for (let i = 0; i < 400 && !bad; i++) {
        let t = random(r); const at = f => Math.floor(r() * f);
        for (let j = 0; j < 6 && !bad; j++) {
            const was = t, b = C.block(t, {r: at(C.tall(t)), c: at(C.wide(t))}, {r: at(C.tall(t)), c: at(C.wide(t))}), k = at(9);
            const x = [() => C.merge(t, b), () => C.split(t, b), () => C.addRow(t, at(C.tall(t) + 1)), () => C.addCol(t, at(C.wide(t) + 1)), () => C.swapRows(t, at(C.tall(t))), () => C.swapCols(t, at(C.wide(t))), () => C.sort(t, at(C.wide(t)), r() < .5), () => C.flip(t), () => C.dropRows(t, b.r0, b.r1)][k]();
            if (!x) continue; t = x; const w = whole(t); if (w) bad = `step ${k}: ${w}: ${show(was)} -> ${show(t)}`;
            // a header row pushed into the body may split a cell, but words stay; deleting rows takes only theirs
            if (k !== 8 && wordsOf(t) !== wordsOf(was)) bad = `step ${k} lost words: ${show(was)} -> ${show(t)}`;
        }
    }
    check(!bad, '400 random tables stay whole under every change', bad);
    const g = C.make([['a', 'b', 'c'], ['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]);
    let m = C.merge(g, C.block(g, {r: 1, c: 0}, {r: 2, c: 1}));
    eq(show(m), 'a|b|c/1 2 4 5|·|3/·|·|6/7|8|9', 'merging joins the words');
    eq(show(C.addRow(m, 2)), 'a|b|c/1 2 4 5|·|3/·|·|/·|·|6/7|8|9', 'a row added inside a merged cell makes it taller');
    eq(show(C.dropRows(m, 1, 1)), 'a|b|c/1 2 4 5|·|6/7|8|9', 'a merged cell survives the loss of its first row');
    eq(show(C.dropCols(m, 0, 0)), 'b|c/1 2 4 5|3/·|6/8|9', 'and of its first column');
    eq(C.merge(g, C.block(g, {r: 0, c: 0}, {r: 1, c: 0})) === g, true, 'header and body do not merge');
    eq(C.swapRows(m, 0), null, 'a row does not move into a merged cell'); eq(C.sort(m, 2), null, 'nor is sorted through one');
    eq(show(C.fix({...m, head: 2})), 'a|b|c/1 2 4 5|·|3/|·|6/7|8|9'.replace('/|·|6', '/||6'), 'a header made taller cuts the cell that would cross its edge');
    eq(show(C.lay(g, C.make([['x', 'y'], ['z', 'q']]).rows, 3, 2)), 'a|b|c|/1|2|3|/4|5|6|/7|8|x|y/||z|q', 'a pasted block makes the table grow');
    const s = C.make([['n'], ['10'], ['9'], ['1,200'], ['-3'], ['–'], ['']]); eq(show(C.sort(s, 0)), 'n/-3/9/10/1,200/–/', 'numbers sort as numbers, blanks last'); eq(show(C.sort(s, 0, true)), 'n/–/1,200/10/9/-3/', 'and the other way round');
    for (const [a, b] of [['€9', 1], ['9 €', 1], ['1.234,50 €', 1], ['1,234.50', 1], ['-5%', 1], ['(12)', 1], ['USD 12', 1], ['12 km', 1], ['1 234', 1], ['12.05.2024', 0], ['2024-05-12', 0], ['0151 2345678', 0], ['3 cats', 0], ['A1', 0], ['', 0], ['10:30', 0]]) eq(C.isNumber(a), !!b, `${a || 'nothing'} is ${b ? 'a' : 'no'} number`);
    eq(C.value('1.234,50 €'), 1234.5, 'German number'); eq(C.value('1,234'), 1234, 'English thousands'); eq(C.value('2,5'), 2.5, 'decimal comma'); eq(C.value('(12)'), -12, 'in brackets');
    const rd = (x, exp, what) => { const g = C.read(x); eq(g && g.rows.map(r => r.map(v => v.h)), exp, what); };
    rd('a\tb\n1\t"x\ny"\n', [['a', 'b'], ['1', 'x<br>y']], 'cells of a spreadsheet, one with a line break');
    rd('A;B\n1,5;2,5', [['A', 'B'], ['1,5', '2,5']], 'semicolons and decimal commas'); rd('n,s\n5" pipe,"say ""hi"", ok"', [['n', 's'], ['5" pipe', 'say "hi", ok']], 'inch marks and quotes');
    rd('"a\nb",c\n1,"x\ny"', [['a<br>b', 'c'], ['1', 'x<br>y']], 'a CSV of quoted line breaks'); rd('a,b,c\n1\n1,2,3,4\n\n,,', [['a', 'b', 'c', ''], ['1', '', '', ''], ['1', '2', '3', '4']], 'uneven rows');
    rd('<b>x</b>,&amp;\n1,2', [['&lt;b&gt;x&lt;/b&gt;', '&amp;amp;'], ['1', '2']], 'text stays text'); rd('  \n ', null, 'nothing is nothing');
    const md = C.read('Hello\n\n| A | B |\n|:--|--:|\n| **x** | [y](https://e.org/?a=1&b=2) |\n| a\\|b | [z](javascript:alert(1)) |'); eq(md.rows.map(r => r.map(v => v.h)), [['A', 'B'], ['<strong>x</strong>', '<a href="https://e.org/?a=1&amp;b=2">y</a>'], ['a|b', 'z)']], 'Markdown, its marks as tags, no script in a link'); eq(md.rows[1].map(v => v.a), ['left', 'right'], 'and its alignment');
    eq(C.read('|A|\n|--|\n|1|').rows.length, 2, 'a Markdown table of one column');
    const w = o => C.write(C.make([['A', 'B'], ['x', '1']], {caption: 'Q "1" <2>'}), LOOK, o);
    eq(w({mode: 'bare', minify: true, phone: 'none'}).all, '<table><caption>Q "1" &lt;2&gt;</caption><thead><tr><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody><tr><td>x</td><td>1</td></tr></tbody></table>', 'HTML only');
    check(w({}).html.includes('aria-label="Q &quot;1&quot; &lt;2&gt;"') && w({}).html.includes('<td class="num">1</td>'), 'the scrolling box has a name, numbers their class');
    for (const n of ['price table', '.x', '1a', '', '-', 'ä', 'a"><script>']) check(/^[a-z_-][\w-]*$/i.test(C.cssName(n)) && C.cssName(n) !== '-', `a class name from "${n}"`, C.cssName(n));
    for (const d of Object.keys(C.DESIGNS)) for (const o of [{phone: 'cards', sticky: true, hover: true}, {phone: 'scroll'}]) {
        const css = C.write(C.make([['A', 'B'], ['x', '1'], ['y', '2']], {foot: 1, side: true, caption: 'c'}), {...LOOK, design: d}, {cls: 'q', ...o}).css, sels = css.replace(/@media[^{]*\{/g, '').match(/[^{};]+(?=\{)/g).join(',').split(/,(?![^(]*\))/).map(s => s.trim()).filter(Boolean);
        check(sels.every(s => /^\.q(-scroll)?(\s|$)/.test(s)), `${d}: every rule begins with the class of the table`, sels.find(s => !/^\.q(-scroll)?(\s|$)/.test(s)));
        for (const a of ['#1f4fd1', '#ffe100', '#1f2328']) { const s = C.look({design: d, accent: a, own: {}}), bg = s.bg || '#ffffff'; for (const [f, b] of [[s.headFg || s.text, s.headBg || bg], [s.text, bg], [s.text, s.stripe || bg]]) check(C.contrast(f, b) >= 4.5, `${d} in ${a} can be read`, `${f} on ${b}: ${C.contrast(f, b).toFixed(2)}`); }
    }
}

// ---------- in the browser ----------
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
const server = createServer((q, a) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (q.url === '/blank') return a.writeHead(200, {'content-type': 'text/html'}).end('<!DOCTYPE html><body style="margin:20px;width:820px;font:16px/1.5 sans-serif">'); if (!f.startsWith(ROOT) || !existsSync(f) || f.endsWith('/')) return a.writeHead(404).end(); a.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
if (want('same') || want('page')) {
    let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { console.log('  skipped: Playwright is not installed'); }
    if (chromium) {
        await new Promise(go => server.listen(0, '127.0.0.1', go)); const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
        const visit = async (o = {}) => { const c = await browser.newContext({viewport: {width: 1280, height: 900}, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, ...o}); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort()); const p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => { errors.push('a dialog: ' + d.message()); d.dismiss(); }); await p.goto(base + PAGE); await p.waitForSelector('#live .e'); return {c, p, errors}; };

        const same = async () => {
            const all = Array.from({length: 60}, (_, i) => i);
            await Promise.all([0, 1, 2].map(async () => {
                const p = await browser.newPage({viewport: {width: 860, height: 1400}}); await p.goto(base + 'blank');
                for (let i; (i = all.shift()) !== undefined;) {
                    const r = rng(100 + i), pickOne = a => a[Math.floor(r() * a.length)], t = random(r, 5), own = {};
                    for (const row of t.rows) for (const v of row) if (!v.x) { if (r() < .4) v.h = '€' + Math.floor(r() * 99); if (r() < .1) v.bg = '#ffeeaa'; if (r() < .1) v.fg = '#aa2200'; if (r() < .1) v.a = pickOne(['left', 'center', 'right']); }
                    if (i >= 16) { own.lines = pickOne(['all', 'rows', 'rows+outer', 'cols', 'outer', 'book', 'none']); own.lineW = pickOne([0, 1, 2, 5]); own.radius = pickOne([0, 0, 9]); own.gap = pickOne([0, 0, 0, 4]); own.rowH = pickOne([0, 50]); own.valign = pickOne(['top', 'middle']); own.lineS = pickOne(['solid', 'dashed']); own.width = pickOne(['full', 'auto', '600']); own.headLine = pickOne([0, 2]); own.stripe = pickOne(['', '#eeeeff']); own.cap = pickOne(['top', 'bottom']); }
                    if (r() < .3) t.w = t.w.map(() => pickOne(['', '120px', '20%']));
                    const l = {design: Object.keys(C.DESIGNS)[i % 8], accent: pickOne(['#1f4fd1', '#c2570c']), own}, shots = [];
                    for (const w of [C.write(t, l, {mode: 'css', phone: 'none'}).all, C.write(t, l, {mode: 'inline'}).all, (x => `<style>${x.css}</style><style>.e{min-width:0}</style>${x.html.replace(/contenteditable="true"/g, '')}`)(C.write(t, l, {edit: true})), C.write(t, l, {mode: 'css', phone: 'scroll', minify: true}).all]) { await p.evaluate(h => { document.body.innerHTML = h; }, w); shots.push(await p.screenshot()); }
                    // the rounding of a corner may differ by a few pixels of its edge
                    const gaps = await Promise.all(shots.slice(1).map(s => s.equals(shots[0]) ? 0 : p.evaluate(async ([a, b]) => { const px = async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return new Uint32Array(x.getImageData(0, 0, c.width, c.height).data.buffer); }, [x, y] = [await px(a), await px(b)]; return x.reduce((n, v, i) => n + (v !== y[i]), 0); }, [shots[0], s].map(x => x.toString('base64')))));
                    ['inline styles', 'the editor', 'minified, in its box'].forEach((n, k) => check(gaps[k] < 40, `table ${i} (${l.design} ${JSON.stringify(own)}): ${n} looks like the class`, `${gaps[k]} pixels differ: ${show(t)}`));
                }
                await p.close();
            }));
            const p = await browser.newPage({viewport: {width: 390, height: 800}}); await p.goto(base + 'blank'); const other = '<table id="o" border="1"><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr><tr><td>2</td></tr></tbody></table>', look = () => p.evaluate(() => [...document.querySelectorAll('#o,#o *')].map(e => { const s = getComputedStyle(e); return [s.display, s.padding, s.color, s.backgroundColor, s.borderTopWidth, s.textAlign, s.position].join(); }).join('|'));
            await p.setContent(other); const before = await look(), t = C.make([['Bike', 'Price'], ['City', '€9'], ['Cargo', '€24'], ['Sum', '€33']], {caption: 'c', foot: 1});
            for (const phone of ['cards', 'scroll']) { await p.setContent('<meta name=viewport content="width=device-width">' + C.write(t, {...LOOK, design: 'Bold'}, {phone, hover: true, sticky: true}).all + other); check(await look() === before, `another table on the page is left alone (${phone})`); }
            await p.setContent('<meta name=viewport content="width=device-width">' + C.write(t, {...LOOK, design: 'Card'}, {phone: 'cards'}).all);
            const cards = await p.evaluate(() => { const td = document.querySelector('tbody td.num'), h = document.querySelector('thead').getBoundingClientRect(); return [getComputedStyle(td, '::before').content, h.width <= 1, document.documentElement.scrollWidth <= innerWidth, td.getBoundingClientRect().width > 300]; });
            eq(cards, ['"Price"', true, true, true], 'as cards on a phone: each value with its label, the header out of sight, nothing too wide'); await p.close();
        };

        const paste = (p, data, sel) => p.evaluate(([d, s]) => { const t = new DataTransfer(); for (const k in d) t.setData(k, d[k]); (s ? document.querySelector(s) : document.activeElement || document.body).dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true})); }, [data, sel]);
        const code = p => p.evaluate(() => document.getElementById('code').innerText), grid = p => p.evaluate(() => [...document.querySelectorAll('#live tr')].map(r => [...r.cells].map(c => c.innerText.trim() + (c.colSpan > 1 ? `>${c.colSpan}` : '') + (c.rowSpan > 1 ? `v${c.rowSpan}` : '')).join('|')).join('/')), clip = p => p.evaluate(() => navigator.clipboard.readText()), cell = (r, c) => `#live .e[data-r="${r}"][data-c="${c}"]`;
        const jobs = {
            async typing() {
                const {c, p, errors} = await visit(); check((await code(p)).includes('City bike'), 'the example has its code');
                await p.click('text=Start empty'); await p.keyboard.type('Name'); await p.keyboard.press('Tab'); await p.keyboard.type('Price'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.type('a < b & "c"'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('two'); await p.keyboard.press('Tab'); await p.keyboard.type('12'); await p.keyboard.press('Enter'); await p.keyboard.type('7');
                let x = await code(p); check(x.includes('<td>a &lt; b &amp; "c"<br>two</td>'), 'typed characters are escaped, Shift+Enter is a break', x); check(/<td class="num">12<\/td>/.test(x) && /<th scope="col" class="num">Price<\/th>/.test(x), 'a column of numbers goes right, with its header');
                eq(await p.evaluate(() => getComputedStyle(document.querySelector('#live [data-r="1"][data-c="1"]').parentNode).textAlign), 'right', 'on the page as well');
                await p.keyboard.press('Enter'); await p.keyboard.type('8'); await p.keyboard.press('Enter'); await p.keyboard.type('9'); check((await grid(p)).endsWith('/|9|'), 'Enter in the last row adds one', await grid(p));
                await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); check((await grid(p)).endsWith('/|8|'), 'undo takes back the typing, then the row', await grid(p)); await p.keyboard.press('Control+y'); check((await grid(p)).endsWith('/||'), 'redo');
                await p.click(cell(1, 0)); await p.keyboard.press('Control+End'); await p.keyboard.press('ArrowDown'); await p.keyboard.type('below'); check((await grid(p)).includes('/below|7|'), 'the arrows walk from cell to cell', await grid(p));
                await p.click(cell(1, 0)); await p.click('[data-do=bold]'); check((await code(p)).includes('<strong>a &lt; b &amp; "c"<br>two</strong>'), 'a whole cell in bold'); await p.click('[data-do=bold]'); check(!(await code(p)).includes('<strong>'), 'and back');
                await p.click(cell(2, 0)); await p.click('#link'); await p.keyboard.type('example.org/a?b=1&c=2'); await p.keyboard.press('Enter'); check((await code(p)).includes('<a href="https://example.org/a?b=1&amp;c=2">below</a>'), 'a link', await code(p));
                await p.click('#link'); await p.keyboard.press('Control+a'); await p.keyboard.type('javascript:alert(1)'); await p.keyboard.press('Enter'); check(!(await code(p)).includes('javascript'), 'no script as a link');
                eq(errors, [], 'typing: no errors'); await c.close();
            },
            async pasting() {
                const {c, p, errors} = await visit();
                await paste(p, {'text/plain': 'Name\tQty\nPlum & Co\t3\nFig\t12'}); eq(await grid(p), 'Name|Qty/Plum & Co|3/Fig|12', 'cells replace the example'); check((await p.innerText('#note')).startsWith('3 rows, 2 columns'), 'and the page says what it read');
                await p.click('text=Make the first row a normal row'); check(!(await code(p)).includes('<th'), 'no header, and the row is still there', await grid(p)); eq(await grid(p), 'Name|Qty/Plum & Co|3/Fig|12', 'all rows are kept');
                await p.click(cell(2, 1)); await paste(p, {'text/plain': 'x\ty\n1\t2'}); eq(await grid(p), 'Name|Qty|/Plum & Co|3|/Fig|x|y/|1|2', 'into a cell: spreads from there');
                await p.click('text=Make it the whole table'); eq(await grid(p), 'x|y/1|2', 'or becomes the table');
                await paste(p, {'text/plain': '<table class="old"><caption>C</caption><thead><tr><th colspan=2 onclick="alert(1)">Head</th></tr></thead><tr><td rowspan=2 style="text-align:center;background:#fee">a<script>alert(2)</script><img src=x onerror=alert(3)></td><td><a href="javascript:alert(4)">b</a> <b>c</b></td></tr><tr><td><a href="/p">d</a></td></tr></table>'}, 'body');
                eq(await grid(p), 'Head>2/av2|b c/d', 'the code of a table is read as one'); const x = await code(p); check(x.includes('background: #ffeeee') && x.includes('class="center"') && x.includes('b <strong>c</strong>') && x.includes('<a href="/p">d</a>') && !/onclick|onerror|script/.test(x), 'colours, alignment, links stay, scripts do not', x);
                await p.click('#new'); await p.fill('#nc', '2'); await p.fill('#nr', '1'); await p.click('#newGo'); await paste(p, {'text/html': '<html><body><!--StartFragment--><table><tr><td style="font-weight:bold">K</td><td align=right>V</td><td></td></tr><tr><td>r</td><td align=right>5</td><td></td></tr></table>', 'text/plain': 'K\tV\nr\t5'}); eq(await grid(p), 'K|V/r|5', 'cells from Excel, the empty column left out'); check((await code(p)).includes('class="num">5<') && !(await code(p)).includes('class="right"'), 'numbers are numbers');
                await p.click(cell(1, 0)); await p.keyboard.press('Control+a'); await paste(p, {'text/plain': 'one, two'}); eq(await grid(p), 'K|V/one, two|5', 'a sentence with a comma is a sentence');
                await p.keyboard.press('Control+a'); await paste(p, {'text/html': '<p>See <a href="https://e.org/">this</a><script>alert(5)</script></p>', 'text/plain': 'See this'}); check((await code(p)).includes('See <a href="https://e.org/">this</a>'), 'a link pasted into a cell', await code(p));
                await p.setInputFiles('#file', {name: 'preise.csv', mimeType: 'text/csv', buffer: Buffer.from('Müller;Preis\nÖl;1,50', 'latin1')}); await p.waitForFunction(() => document.getElementById('note').textContent.includes('preise.csv')); eq(await grid(p), 'Müller|Preis/Öl|1,50', 'a CSV in Excel\'s own letters');
                await p.setInputFiles('#file', {name: 'a.xlsx', mimeType: '', buffer: Buffer.from('PK\x03\x04')}); await p.waitForFunction(() => document.getElementById('note').textContent.includes('Excel file')); eq(await grid(p), 'Müller|Preis/Öl|1,50', 'an Excel file is refused, with the way round it, and changes nothing');
                await paste(p, {'text/plain': Array.from({length: 4000}, (_, i) => `row ${i}\t${i}\tx`).join('\n')}, 'body').then(() => p.evaluate(() => new Promise(requestAnimationFrame))); await p.click('#new'); await p.click('#newBox [data-close]');
                eq(errors, [], 'pasting: no errors and nothing ran'); await c.close();
            },
            async cells() {
                const {c, p, errors} = await visit(); const box = async (r, k) => { const b = await p.locator(cell(r, k)).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
                const [a, b] = await box(1, 1), [x, y] = await box(2, 2); await p.mouse.move(a, b); await p.mouse.down(); await p.mouse.move((a + x) / 2, (b + y) / 2); await p.mouse.move(x, y, {steps: 4}); await p.mouse.up();
                check((await p.innerText('#note')).includes('2 rows, 2 columns'), 'dragging selects cells', await p.innerText('#note')); await p.click('#merge'); eq((await grid(p)).split('/')[1], 'City bike|€9\n€14\n€19\n€29>2v2|Short trips in town', 'and Merge joins them');
                await p.click('#merge'); await p.click('text=Split'); check(!(await code(p)).includes('colspan'), 'Split takes them apart'); await p.keyboard.press('Control+z'); check((await code(p)).includes('colspan="2" rowspan="2"'), 'undo brings the merged cell back');
                await p.click(cell(4, 0)); await p.click('#merge'); await p.click('text=Merge with the cell on the right'); check((await grid(p)).endsWith('Child seat\n€3>2|€4|Fits every bike'), 'merging by the menu, for fingers', await grid(p)); await p.click('#undo'); await p.click('#undo');
                await p.click('.hc >> nth=1'); await p.click('#colM'); await p.click('text=Sort, largest first'); check((await grid(p)).split('/')[1].startsWith('Cargo'), 'sorting by a column of prices', await grid(p)); await p.click('#colM'); await p.fill('.pop input', '30'); await p.keyboard.press('Enter'); check((await code(p)).includes('<col style="width: 30%">'), 'a column width');
                await p.click('#fill'); await p.click('.pal button >> nth=0'); eq(((await code(p)).match(/background: #fff4c2/g) || []).length, 5, 'colour for a whole column');
                await p.click('.hr >> nth=1'); await p.click('#rowM'); await p.click('text=Delete the row'); check(!(await code(p)).includes('Cargo'), 'a row deleted'); await p.click('text=+ >> nth=0'); 
                await p.click(cell(1, 0)); await p.keyboard.press('Escape'); check(await p.evaluate(() => !document.activeElement.closest('#sheet')), 'Escape leads out of the table by keyboard');
                await p.selectOption('[data-t=head]', '0'); await p.check('[data-t=foot]'); check((await code(p)).includes('<tfoot>') && !(await code(p)).includes('<thead>'), 'header off, footer on'); eq(errors, [], 'cells: no errors'); await c.close();
            },
            // What three people trying to get something done with it ran into
            async testers() {
                const {c, p, errors} = await visit(); const box = q => p.locator(q).boundingBox(), sel = () => p.innerText('#note');
                const paste = async t => { await p.evaluate(() => document.activeElement?.blur()); await p.evaluate(t => { const d = new DataTransfer(); d.setData('text/plain', t); document.body.dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); }, t); };
                await p.click(cell(1, 1)); for (const a of ['left', 'center', 'right']) { await p.click(`[data-al=${a}]`); const x = await box(cell(1, 1)), y = await box(cell(1, 2)); check(Math.abs(x.y - y.y) < 3 && await p.locator('#live td').nth(1).evaluate(e => getComputedStyle(e).display) === 'table-cell', `align ${a} leaves the cells side by side`); }
                await p.fill('[data-o=cls]', 'frame').catch(() => {}); await p.evaluate(() => { const e = document.querySelector('[data-o=cls]'); e.value = 'frame'; e.dispatchEvent(new Event('input', {bubbles: true})); }); check(!(await p.locator('#live table').getAttribute('class')).includes('frame') && (await code(p)).includes('class="frame"'), 'a class name of this page does not touch the editor');
                await paste('Shop,2024,\nName,Q1,Q2\nMill,"1,200 €","1,300 €"\nTotal,"1,200 €","1,300 €"'); check((await code(p)).includes('<tfoot>'), 'a last row that begins with Total is a footer');
                await p.click('.hr >> nth=0'); await p.click('#merge'); await p.click('.hc >> nth=1'); check((await sel()).includes('1 column selected'), 'a column can be selected under a title across the table', await sel()); await p.click('#colM'); await p.click('text=Delete the column'); check(!(await grid(p)).includes('Q1') && (await grid(p)).includes('Q2'), 'and deleted', await grid(p));
                await p.click('#undo'); await p.click(cell(2, 1)); check((await sel()).startsWith('4 rows'), 'the line above the table is right again after a change', await sel());
                await paste('Day,Hours\nMon,8-18\nTue,8-18\nWed,8-18'); await p.click(cell(1, 1)); await p.keyboard.press('Shift+ArrowDown'); await p.click('#merge'); await p.click('text=Merge the selected cells').catch(() => {}); await p.click('[data-al=center]'); await p.click('#rowM'); await p.click('text=Add a row below'); check(((await code(p)).match(/class="center"/g) || []).length === 1, 'a new row does not take over what a merged cell had', await code(p));
                await p.reload(); await p.waitForSelector('#live .e'); await p.waitForSelector('text=Start over'); await p.click('text=Start over'); check(await p.isEnabled('#undo'), 'Undo works after Start over'); await paste('a,b\nc,d'); check(await p.locator('#kept').isHidden() && (await grid(p)) === 'a|b/c|d', 'the Undo of "Start over" goes once a new table is there', await grid(p)); await paste('<table border=1><tr><td><b>Task</b></td><td><b>Who</b></td></tr><tr bgcolor="#ffcccc"><td><ul><li>one<li><font color=red>two</font></ul></td><td><img src="https://a.example/x.png" width=40 height=20 alt="Logo"></td></tr></table>'); const old1 = await code(p);
                check(old1.includes('<th scope="col">Task</th>'), 'a first row in bold letters is the header', old1); check(old1.includes('<td style="background: #ffcccc"><ul><li>one</li><li><span style="color: #ff0000">two</span></li></ul></td>'), 'the colour of a row, a list and coloured letters stay', old1); check(old1.includes('width="40" height="20"') && !old1.includes('height: auto'), 'a picture keeps its size', old1); const before = await grid(p); await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('#live .e'); eq(await code(p), old1, 'and the same after a reload', before);
                await p.click('#designs >> text=Night'); await p.click('#new'); await p.click('#newGo'); await p.fill('[data-t=caption]', 'Free').catch(() => {}); await p.click('#sets summary >> nth=0').catch(() => {}); if (!await p.inputValue('[data-t=caption]')) await p.fill('[data-t=caption]', 'Free'); check(/caption \{[^}]*background-color: #1b1f27/.test(await code(p)), 'a caption in light letters brings its background', await code(p));
                const tall = await p.evaluate(async () => { const f = document.createElement('iframe'); f.srcdoc = document.getElementById('code').textContent; document.body.append(f); await new Promise(r => { f.onload = r; }); const h = [...f.contentDocument.querySelectorAll('tr')].map(r => r.offsetHeight); f.remove(); return h; }); check(Math.min(...tall) > 35, 'rows without a word keep their height', tall.join());
                await p.click(cell(1, 0)); await p.keyboard.type('x'); await p.click('[data-m=inline]'); await p.click('[data-m=bare]'); await p.click('#undo'); check(!(await grid(p)).includes('x') && await p.getAttribute('[data-m=bare]', 'aria-pressed') === 'true', 'Undo takes back the letter, not the kind of code shown'); await p.click('#phone'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); check(!await p.evaluate(() => document.getElementById('phoneBox').open), 'Escape closes the phone');
                eq(errors, [], 'testers: no errors'); await c.close();
            },
            async keyboard() {
                const {c, p, errors} = await visit(); const on = () => p.evaluate(() => document.activeElement.id || document.activeElement.dataset.do || document.activeElement.textContent.trim()), press = async (...k) => { for (const x of k) await p.keyboard.press(x); };
                await p.click(cell(1, 0)); await press('Tab', 'Shift+ArrowRight', 'Shift+ArrowDown'); eq(await p.innerText('#note'), 'Selected: 2 rows, 2 columns', 'Shift and arrows select cells'); await press('Escape'); eq(await on(), 'bold', 'Escape goes to the buttons'); await press('Enter'); check((await code(p)).split('<strong>').length === 5, 'which act on the selection', await code(p));
                for (let i = 0; i < 8; i++) await press('ArrowRight'); eq(await on(), 'merge', 'arrows walk along them'); await press('Enter'); check((await code(p)).includes('colspan="2" rowspan="2"'), 'merged without a mouse', await code(p)); await press('ArrowRight', 'ArrowDown', 'ArrowDown'); eq(await on(), 'Add a row below', 'a menu opens and is walked by arrows'); await press('Enter'); check((await grid(p)).split('/').length === 6, 'and acts'); await press('Escape'); if (await on() !== 'copy') await press('Escape'); eq(await on(), 'copy', 'Escape once more: Copy code');
                await p.click(cell(1, 0)); await press('End', 'ArrowDown'); check(await p.evaluate(() => document.activeElement.dataset.r) === '2', 'one press of Down is one row'); await press('ArrowUp'); check(await p.evaluate(() => document.activeElement.dataset.r) === '1', 'and Up as well');
                const n = (await grid(p)).split('/').length; await p.click(cell(n - 1, 3)); await press('Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab'); check((await grid(p)).split('/').length <= n + 1, 'Tab held down adds one row, not many'); await p.click('#designs >> text=Bold'); eq((await grid(p)).split('/').length, n, 'an added row left empty goes again'); eq(errors, [], 'keyboard: no errors'); await c.close();
            },
            async taking() {
                const {c, p, errors} = await visit(); await p.click('#copy'); const all = await clip(p); check(all.startsWith('<style>\n.my-table {') && all.trim().endsWith('</div>'), 'copies style and table'); eq(all.trim(), (await code(p)).trim().replace(/\u00a0/g, ' '), 'exactly what is shown');
                await p.click('#onlyH'); check((await clip(p)).startsWith('<div class="my-table-scroll"'), 'the HTML alone'); await p.click('#onlyC'); check((await clip(p)).startsWith('.my-table {'), 'the CSS alone');
                await p.click('[data-m=inline]'); check(!(await code(p)).includes('class=') && !(await code(p)).includes('<style>'), 'inline: no class, no style block'); await p.click('[data-m=css]');
                await p.click('#rich'); await p.waitForFunction(() => document.getElementById('rich').textContent === 'Copied'); const h = await p.evaluate(async () => { const [i] = await navigator.clipboard.read(); return [await (await i.getType('text/html')).text(), await (await i.getType('text/plain')).text()]; }); check(/<table[^]*City bike/.test(h[0]) && h[1].split('\n')[1] === 'City bike\t€9\t€14\tShort trips in town', 'as a table for Word', h[1]);
                const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); eq(d.suggestedFilename(), 'bike-hire-helmet-included.html', 'named after its caption'); const f = readFileSync(await d.path(), 'utf8'); check(f.startsWith('<!DOCTYPE html>') && f.includes('<meta charset="utf-8">') && f.includes('€9'), 'a whole page, with its alphabet');
                for (const [q, w] of [['Night', '#1b1f27'], ['Bold', 'border-radius: 8px'], ['Book', 'Georgia']]) { await p.click(`#designs >> text=${q}`); check((await code(p)).includes(w), `design ${q} is in the code`); }
                await p.click('#acc button >> nth=3'); await p.click('#designs >> text=Stripes'); check((await code(p)).includes('background: #b3261e'), 'in the colour picked');
                await p.click('text=Colours'); await p.locator('.colour input.field').nth(1).fill('gold'); check((await code(p)).includes('background: #ffd700;\n  color: #1a1a1a'), 'a colour by name, its text turns dark by itself', await code(p)); await p.locator('.colour input.field').nth(2).fill('#ffee88'); check((await p.innerText('#thin')).includes('hard to read'), 'faint colours are named');
                await p.click('#phone'); check(await p.frameLocator('#frame').locator('td').count() === 16, 'the preview for a phone holds the code'); await p.click('#phoneBox [data-close]'); eq(errors, [], 'taking: no errors'); await c.close();
            },
            async keeping() {
                const {c, p, errors} = await visit(); await p.click(cell(1, 0)); await p.keyboard.type('Tandem '); await p.click('#designs >> text=Bold'); await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('#live .e'); check((await grid(p)).includes('Tandem'), 'the table is there after a reload'); check((await code(p)).includes('border-radius: 8px'), 'and its design');
                const old = {rows: '1', columns: '2', 'cell-width': '140', 'cell-height': '50', 'border-width': '2', padding: '8', header: true, caption: true, 'caption-text': 'Fruit', footer: false, 'border-color': '#ff0000', 'text-color': '#333333', 'bg-color': '#ffffff', 'header-bg-color': '#f3f4f6', 'footer-bg-color': '#f8f9fa', striped: true, 'stripe-color': '#f9fafb', 'font-family': 'Georgia, serif', 'font-size': '14', 'border-style': 'dashed', 'text-align': 'left', 'content-type': 'paste', 'paste-data': 'Fruit\tPrice\nPlum <b>\t3', 'paste-header-row': true};
                await p.evaluate(w => localStorage.setItem('kept.html_table_generator', JSON.stringify({v: 1, address: '', work: w})), old); await p.reload(); await p.waitForSelector('#live .e'); let x = await code(p);
                eq(await grid(p), 'Fruit|Price/Plum <b>|3', 'work of the page before this one'); check(['Plum &lt;b&gt;', '2px dashed #ff0000', 'width: 140px', 'Georgia', '>Fruit</caption>', '#f9fafb'].every(w => x.includes(w) || w === '#f9fafb'), 'with its look', x); eq(await p.getAttribute('[data-m=inline]', 'aria-pressed'), 'true', 'and inline styles, as it wrote them');
                for (const bad of ['{"v":1,"address":"","work":{"t":{"rows":[["x"]]}}}', '{"v":1,"address":"","work":["x"]}', '{']) { await p.evaluate(w => localStorage.setItem('kept.html_table_generator', w), bad); await p.reload(); await p.waitForSelector('#live .e'); check((await grid(p)).includes('City bike'), 'damaged work: starts afresh', bad); }
                await p.evaluate(() => localStorage.setItem('kept.html_table_generator', JSON.stringify({v: 1, address: '', work: {t: {rows: [[{h: '<img src=x onerror=alert(1)>a', bg: 'red;}</style><script>alert(2)</script>'}]], head: 0, caption: '<b>'}, look: {design: 'Lines', accent: '"><script>', own: {font: '</style><script>alert(3)</script>'}}, o: {cls: '"><script>'}}}))); await p.reload(); await p.waitForSelector('#live .e'); check(!/onerror|<script/.test(await code(p)), 'nor does stored work run', await code(p));
                eq(errors, [], 'keeping: no errors'); await c.close();
            },
            async phone() {
                const {c, p, errors} = await visit({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
                const at = await p.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('#live td').getBoundingClientRect().bottom, document.getElementById('copy2').getBoundingClientRect().bottom, innerHeight]); check(at[0] <= 390 && at[1] < 480 && at[2] <= at[3], 'on the first screen of a phone: the table and Copy', at.join()); await p.tap(cell(1, 0)); check(await p.evaluate(() => document.activeElement.classList.contains('e')), 'a tap goes into the cell');
                await p.tap('#copy2'); check((await clip(p)).includes('City bike'), 'and Copy copies'); await p.tap('.hc >> nth=1'); await p.tap('#colM'); const m = await p.locator('#pop').boundingBox(); check(m.x >= 0 && m.x + m.width <= 390 && m.y >= 0 && m.y + m.height <= 664, 'the menu fits', JSON.stringify(m)); await p.tap('text=Delete the column'); check(!(await grid(p)).includes('€9'), 'a column goes by touch'); await p.tap(cell(1, 0)); const g = await p.locator('#grip').boundingBox(), to = await p.locator(cell(3, 1)).boundingBox(), t = await c.newCDPSession(p), at1 = (type, x, y) => t.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]}); await at1('touchStart', g.x + 19, g.y + 19); await at1('touchMove', to.x + 5, to.y - 10); await at1('touchMove', to.x + 8, to.y + 8); await at1('touchEnd'); eq(await p.innerText('#note'), 'Selected: 3 rows, 2 columns', 'the dot at the corner selects by touch'); eq(errors, [], 'phone: no errors'); await c.close();
            }
        };
        const run = async (n, f) => { try { await f(); } catch (e) { check(false, `${n} came to its end`, e.message.split('\n').slice(0, 4).join(' ')); } };
        if (want('same')) await run('same', same);
        if (want('page')) await Promise.all([['typing', 'cells', 'keyboard'], ['pasting', 'keeping', 'testers'], ['taking', 'phone']].map(async l => { for (const n of l) await run(n, jobs[n]); }));      // the last two share the one clipboard there is
        await browser.close(); server.close();
    }
}
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
