#!/usr/bin/env node
// Test suite for tools/markdown_table_generator.html (Markdown Table Generator).
//
// The page promises that whatever holds a table goes in whole and comes out as Markdown that GitHub cuts into the same
// cells. The logic is the page's DOM-free <script id="core"> block, run here in Node's vm. What checks each promise:
//   read    what people paste: Excel cells with line breaks and quotes, CSV with semicolons and decimal commas, inch
//           marks, ragged rows, psql and mysql output, Markdown inside a longer text, quoted or fenced
//   write   pipes, backslashes, line breaks, alignment, wide characters, no header, characters kept as typed
//   round   500 random tables: written and read back they are the same table, lined up or not
//   inline  the preview against the examples of the GFM specification; what GitHub hides is named
//   edit    sorting numbers of either notation, laying a block over a table
//   page    (Chromium, own server) example, pasting HTML and text, into a cell and over all, file, grid keys, undo, the
//           Markdown edited by hand, copy, work of the page before this one, nothing pasted ever runs, a big file, a phone's first screen
//
//   npm run test:mdtable                            # or: node test/markdown_table.mjs [read write round inline edit page]
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/markdown_table_generator.html';
const picked = process.argv.slice(2), want = n => !picked.length || picked.includes(n);
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail === undefined ? '' : '\n          ' + detail}`); } };
const eq = (got, exp, what) => check(JSON.stringify(got) === JSON.stringify(exp), what, `got ${JSON.stringify(got)}\n         want ${JSON.stringify(exp)}`);
const ctx = {module: {exports: {}}, Intl};
vm.runInNewContext(readFileSync(join(ROOT, PAGE), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;
const table = (rows, more) => ({rows, aligned: rows[0].map(() => ''), header: true, ...more});

if (want('read')) {
  const rows = (text, exp, what) => eq(C.read(text)?.rows, exp, what);
  rows('Name\tRole\nAda\tEngineer', [['Name', 'Role'], ['Ada', 'Engineer']], 'cells from a spreadsheet');
  rows('Name\tNote\r\nAda\t"line one\nline two"\r\nBob\tok\r\n', [['Name', 'Note'], ['Ada', 'line one\nline two'], ['Bob', 'ok']], 'an Excel cell with a line break');
  rows('A\tB\n"say ""hi""\nthere"\t2', [['A', 'B'], ['say "hi"\nthere', '2']], 'doubled quotes');
  rows('Item;Price\nPen;1,50\nCup;3,20', [['Item', 'Price'], ['Pen', '1,50'], ['Cup', '3,20']], 'European CSV');
  rows('1,50;3,10\n2,40;1,00', [['1,50', '3,10'], ['2,40', '1,00']], 'nothing but decimal commas');
  rows('sep=;\na;b\n1;2', [['a', 'b'], ['1', '2']], 'the line Excel wants');
  rows('a,b\n"x, y; z",2\nq,3', [['a', 'b'], ['x, y; z', '2'], ['q', '3']], 'commas and semicolons in quotes');
  rows('Size,Part\n5" nail,x\n"6"" bolt",y', [['Size', 'Part'], ['5" nail', 'x'], ['6" bolt', 'y']], 'inch marks');
  rows('"5" nail",x\n1,2', [['5" nail', 'x'], ['1', '2']], 'a quote someone forgot to double');
  rows('Quote\tBy\n"Hello" she said\tAda\n"Bye"\tBob', [['Quote', 'By'], ['"Hello" she said', 'Ada'], ['Bye', 'Bob']], 'a quotation at the start of a cell');
  rows('a\tb\n"never closed\t1\nx\t2', [['a', 'b'], ['"never closed', '1'], ['x', '2']], 'a quote that never closes');
  rows('a,b,c\n1\n2,3', [['a', 'b', 'c'], ['1', '', ''], ['2', '3', '']], 'ragged rows');
  rows('a\tb|c\nd|e\tf', [['a', 'b|c'], ['d|e', 'f']], 'pipes in spreadsheet cells');
  rows('a\tb\t\n1\t2\t\n\t\t\n3\t4\t', [['a', 'b'], ['1', '2'], ['3', '4']], 'empty rows and columns at the edge');
  rows('apples\npears', [['apples'], ['pears']], 'a list');
  rows('\uFEFF日本,ü\n🎉,x', [['日本', 'ü'], ['🎉', 'x']], 'other scripts, byte order mark');
  rows('1\u00a0200\t€', [['1 200', '€']], 'no-break space');
  rows(' id | name \n----+------\n  1 | ada\n  2 | bob\n(2 rows)\n', [['id', 'name'], ['1', 'ada'], ['2', 'bob']], 'psql');
  rows('+----+------+\n| id | name |\n+----+------+\n|  1 | ada  |\n+----+------+', [['id', 'name'], ['1', 'ada']], 'mysql');
  rows('┌────┬──────┐\n│ id │ name │\n├────┼──────┤\n│ 1  │ ada  │\n└────┴──────┘', [['id', 'name'], ['1', 'ada']], 'box drawing');
  eq(C.read(' \n\n'), null, 'nothing');
  let m = C.read('# Title\n\nText with a | pipe.\n\n| L | C | R | N |\n|:--|:-:|--:|---|\n| 1 | a \\| b | x<br>y | `p\\|q` |\n| 2 |\n\nmore\n\n| x |\n| - |\n| 1 |');
  eq([m.rows, m.aligned, m.header, m.others], [[['L', 'C', 'R', 'N'], ['1', 'a | b', 'x\ny', 'p|q'].map((v, i) => i === 3 ? '`p|q`' : v), ['2', '', '', '']], ['left', 'center', 'right', ''], true, 1], 'a table in a longer text');
  eq(C.read('> a | b\n> --|--\n> 1 | 2').rows, [['a', 'b'], ['1', '2']], 'no outer pipes, in a quotation');
  eq(C.read('```md\n| a |\n|---|\n| 1 |\n```').rows, [['a'], ['1']], 'in a code fence');
  m = C.read('|  |  |\n|---|---|\n| 1 | 2 |'); eq([m.rows, m.header], [[['1', '2']], false], 'an empty header is no header');
  eq(C.fromMarkdown('a | b\nc | d'), null, 'no line of dashes, no Markdown table');
  eq(C.fromDelimited('a;b,c', ',').rows, [['a;b', 'c']], 'told what to split at');
}
if (want('write')) {
  const w = (t, o, exp, what) => eq(C.write(t, o).text, exp, what);
  w(table([['Name', 'Role'], ['Ada', 'Engineer']]), {}, '| Name | Role |\n| --- | --- |\n| Ada | Engineer |\n', 'plain');
  w(table([['Name', 'n'], ['Ada', '12345']], {aligned: ['', 'right']}), {pretty: true}, '| Name |     n |\n| ---- | ----: |\n| Ada  | 12345 |\n', 'lined up');
  w(table([['a', 'b', 'c']], {aligned: ['left', 'center', 'right']}), {}, '| a | b | c |\n| :--- | :---: | ---: |\n', 'alignment');
  w(table([['1', '2']], {header: false}), {}, '|  |  |\n| --- | --- |\n| 1 | 2 |\n', 'without a header the first row stays a row');
  w(table([['a|b', 'c\\|d', 'e\\\\|f', 'g\nh']]), {}, '| a\\|b | c\\|d | e\\\\\\|f | g<br>h |\n| --- | --- | --- | --- |\n', 'pipes, backslashes, breaks');
  w(table([['日本', 'é', '👩‍👩‍👧'], ['a', 'e\u0301', 'abc']]), {pretty: true}, '| 日本 | é   | 👩‍👩‍👧  |\n| ---- | --- | --- |\n| a    | e\u0301   | abc |\n', 'wide characters take two');
  w(table([['5*3*2', 'snake_case _x_', '<none> [a] &amp;', 'https://a.b/c_d_', 'R&D']]), {plain: true}, '| 5\\*3\\*2 | snake_case \\_x\\_ | \\<none> \\[a\\] &amp;amp; | https://a.b/c_d_ | R&D |\n| --- | --- | --- | --- | --- |\n', 'kept as typed');
  w(table([['C:\\a\\\nb']]), {}, '| C:\\a\\\\<br>b |\n| --- |\n', 'a backslash before a line break does not eat it');
  const t = table([['Name', 'n'], ['Ada|x', '12']]), out = C.write(t, {pretty: true}), at = out.at(1, 1), line = out.text.split('\n')[at.line];
  eq([line.slice(at.from, at.from + at.size).trim(), at.exact], ['12', true], 'the mark finds its cell');
  eq(C.write({...t, header: false}, {}).at(0, 0).line, 2, 'and the first row without a header');
}
if (want('round')) {
  let seed = 11; const rnd = n => (seed = (seed * 48271) % 2147483647) % n, bits = ['a', 'B c', '|', '||', '`x|y`', '\n', '\\', '*', '_', '<b>', '1,5', '"', '日', '👍', ' ', '-', ':', ';', '\t'];
  let bad = null;
  for (let k = 0; k < 500 && !bad; k++) {
    const w = 1 + rnd(4), h = 1 + rnd(4);
    // A cell is compared trimmed. A backslash right before a pipe is written so that GitHub shows both; read back it stays doubled.
    const cell = () => Array.from({length: rnd(5)}, () => bits[rnd(bits.length)]).join('').replace(/\\+(?=\||\s*\n)/g, '').replace(/\\+$/, '').replace(/[ \t]*\n\s*/g, '\n').replace(/\t/g, ' ').trim();
    const t = table(Array.from({length: h}, () => Array.from({length: w}, cell)), {aligned: Array.from({length: w}, () => ['', 'left', 'right', 'center'][rnd(4)])});
    if (!t.rows[0].some(c => c)) t.rows[0][0] = 'h';
    for (const pretty of [true, false]) { const b = C.fromMarkdown(C.write(t, {pretty}).text); if (JSON.stringify([b?.rows, b?.aligned]) !== JSON.stringify([t.rows, t.aligned])) bad ||= {t, b, text: C.write(t, {pretty}).text}; }
  }
  check(!bad, 'written and read back', JSON.stringify(bad));
}
if (want('inline')) {
  const TAG = {a: (k, to) => `<a href="${to}">${k}</a>`, br: () => '<br />', gone: () => '', img: v => `[${v}]`};
  const html = tree => tree.map(([kind, v, to]) => kind === 'text' ? v : (TAG[kind] || (k => `<${kind}>${k}</${kind}>`))(typeof v === 'string' ? v : v ? html(v) : '', to)).join('');
  for (const [md, exp] of [ // most from the GFM specification, sections 6.1 to 6.12
    ['*foo bar*', '<em>foo bar</em>'], ['a * foo bar*', 'a * foo bar*'], ['foo*bar*', 'foo<em>bar</em>'], ['_foo bar_', '<em>foo bar</em>'], ['foo_bar_baz', 'foo_bar_baz'], ['snake_case_name', 'snake_case_name'],
    ['**foo bar**', '<strong>foo bar</strong>'], ['** foo bar**', '** foo bar**'], ['__foo bar__', '<strong>foo bar</strong>'], ['foo__bar__', 'foo__bar__'], ['*foo **bar** baz*', '<em>foo <strong>bar</strong> baz</em>'], ['***foo***', '<em><strong>foo</strong></em>'],
    ['**foo*', '*<em>foo</em>'], ['5*3', '5*3'], ['5 * 3 * 2', '5 * 3 * 2'], ['~~Hi~~ there', '<del>Hi</del> there'], ['`foo`', '<code>foo</code>'], ['`` foo ` bar ``', '<code>foo ` bar</code>'], ['`a*b*`', '<code>a*b*</code>'], ['`foo', '`foo'],
    ['\\*not\\*', '*not*'], ['a\\b', 'a\\b'], ['[link](https://a.b "t")', '<a href="https://a.b">link</a>'], ['[w](https://a.b/x_(y))', '<a href="https://a.b/x_(y)">w</a>'], ['[a] b', '[a] b'], ['![alt](x.png)', '[alt]'],
    ['see https://a.b/c, now', 'see <a href="https://a.b/c">https://a.b/c</a>, now'], ['a<br>b<br/>c', 'a<br />b<br />c'], ['H<sub>2</sub>O', 'H<sub>2</sub>O'], ['1 < 2 > 0', '1 < 2 > 0'], ['x <none> y', 'x  y'], ['&lt;b&gt;', '<b>'], ['*'.repeat(40), '*'.repeat(40)],
  ]) eq(html(C.inline(md)), exp, 'inline ' + md);
  eq(C.swallowed(table([['a', 'b'], ['1 < 2', 'List<String>']])), {r: 1, c: 1, what: '<String>'}, 'what GitHub hides');
  eq(C.swallowed(table([['x<br>y', '`<div>`', '<https://a.b>']])), null, 'and what it does not');
  const t0 = Date.now(); for (const s of ['*a '.repeat(990), '[a'.repeat(1490), '`'.repeat(2990), '`a'.repeat(1490), '<b>'.repeat(990), '**a'.repeat(990), '~a'.repeat(1490), '[a]('.repeat(740), '*a '.repeat(9000), '[a](b('.repeat(490), '***a'.repeat(740)]) C.inline(s);
  check(Date.now() - t0 < 4000, 'no text makes the preview hang', `${Date.now() - t0} ms`);
}
if (want('edit')) {
  const col = (v, down) => C.sort(table([['h'], ...v.map(x => [x])]), 0, down).rows.slice(1).map(r => r[0]);
  eq(col(['10', '9', '1,50', '1.234,5', '']), ['1,50', '9', '10', '1.234,5', ''], 'numbers, decimal commas, empty last');
  eq(col(['$1,200', '$30', '-5'], true), ['$1,200', '$30', '-5'], 'money, downwards');
  eq(col(['item 10', 'Item 9', 'ähre', 'zoo']), ['ähre', 'Item 9', 'item 10', 'zoo'], 'words');
  eq(['1.234', '1,234', '1.234.567', '0,5', 'abc', '12-3', '1e3'].map(C.number).map(String), ['1.234', '1234', '1234567', '0.5', 'NaN', 'NaN', 'NaN'], 'what counts as a number');
  const t = C.lay(table([['a', 'b'], ['c', 'd']]), [['1', '2'], ['3', '4']], 1, 1);
  eq([t.rows, t.aligned.length], [[['a', 'b', ''], ['c', '1', '2'], ['', '3', '4']], 3], 'a block grows the table');
}

if (want('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html'}).end(readFileSync(f)); });
  await new Promise(go => server.listen(0, '127.0.0.1', go));
  const url = `http://127.0.0.1:${server.address().port}/${PAGE}`, browser = await chromium.launch(), errors = [], outside = [];
  const visit = async (options, before) => {
    const context = await browser.newContext(options); await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => { outside.push(r.request().url()); r.abort(); });
    const p = await context.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
    if (before) await p.addInitScript(before); await p.goto(url); return p;
  };
  const md = p => p.inputValue('#md'), cell = (r, c) => `[data-row="${r}"][data-col="${c}"]`;
  const paste = (p, text, html, at = 'body') => p.evaluate(([text, html, at]) => { const d = new DataTransfer(); if (text) d.setData('text/plain', text); if (html) d.setData('text/html', html); document.querySelector(at).dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); }, [text, html, at]);

  await Promise.all([async () => {
    const p = await visit({viewport: {width: 1280, height: 800}});
    check((await md(p)).includes('| One cup'), 'opens with an example'); check(await p.isDisabled('#undo'), 'nothing to undo yet');
    await paste(p, 'x\ty', '<meta><table><tr><th><b>Name</b></th><td>Sum</td><td></td></tr><tr><td><a href="https://a.b/c_(d)">Ada</a><br>L.</td><td align=right><b>5</b></td><td style="display:none"></td></tr><tr><td rowspan=2>two</td><td style="text-align:right">6</td></tr><tr><td align=right>7<script>window.ran=1</script><img src=x onerror="window.ran=1"></td></tr></table>');
    eq((await md(p)).replace(/ +/g, ' ').replace(/-+/g, '-'), '| Name | Sum |\n| - | -: |\n| [Ada](https://a.b/c_%28d%29)<br>L. | **5** |\n| two | 6 |\n| | 7 |\n', 'HTML: links, bold, breaks, spans, right-aligned numbers');
    await p.click('#undo'); check((await md(p)).includes('| One cup'), 'undo brings the example back');
    await paste(p, 'Item;Price\nPen;1,50\nCup;3,20'); eq(await p.inputValue('#say select'), ';', 'says where it was split');
    await p.selectOption('#say select', ','); check((await md(p)).startsWith('| Item;Price'), 'and can be told better'); await p.selectOption('#say select', ';');
    await p.click(cell(1, 1)); await p.click('[data-al=center]'); check((await md(p)).includes(':---:'), 'aligns the column of the cell');
    await paste(p, 'A\tB\nC\tD', '', cell(2, 1)); eq(await p.locator('#grid tr').count(), 4, 'a block goes in at the cell'); check((await md(p)).includes('| Cup'), 'and leaves the rest');
    await p.click('#say .link'); check((await md(p)).startsWith('| A'), 'or becomes the whole table');
    await p.uncheck('#header'); check(/^\|\s+\|\s+\|\n/.test(await md(p)) && (await p.textContent('#note')).includes('header'), 'without a header row'); await p.check('#header');
    await p.click('#new'); await p.fill('#nr', '2'); await p.fill('#nc', '2'); await p.click('#newGo'); await p.waitForTimeout(100);
    await p.keyboard.type('a'); await p.keyboard.press('Tab'); await p.keyboard.type('b'); await p.keyboard.press('Enter'); await p.keyboard.type('x'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('y'); await p.keyboard.press('Enter'); await p.keyboard.type('new row');
    eq(await md(p), '| a   | b       |\n| --- | ------- |\n|     | x<br>y  |\n|     | new row |\n', 'typed in by keyboard alone');
    await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); eq(await p.locator('#grid tr').count(), 2, 'Ctrl+Z');
    await paste(p, 'one value\r\n', '<table><tr><td>one value</td></tr></table>', cell(0, 0)); check((await md(p)).includes('aone value') || (await md(p)).includes('one value'), 'one cell goes in like typing'); eq(await p.locator('#grid tr').count(), 2, 'without a new row');
    await p.fill('#md', '| p | q |\n|--:|---|\n| 1 | <none> |'); eq(await p.inputValue(cell(1, 1)), '<none>', 'the grid follows the Markdown'); eq(await md(p), '| p | q |\n|--:|---|\n| 1 | <none> |', 'which stays as typed');
    await p.click('#note .link'); check((await md(p)).includes('\\<none>'), 'hidden HTML is named and kept');
    await p.fill('#md', '| p | q |\n| 1 | a\\|b |'); await p.click('#note .link'); eq(await p.inputValue(cell(1, 1)), 'a|b', 'adds the missing line of dashes'); await p.fill('#md', 'no table'); check((await p.textContent('#note')).includes('dashes'), 'says what is missing'); eq(await p.textContent('#copyT'), 'Copy anyway', 'and the button warns'); eq(await p.inputValue(cell(0, 0)), 'p', 'grid keeps the last good one'); await p.click('#undo'); check((await md(p)).includes('---') && await p.textContent('#copyT') === 'Copy', 'undo repairs the text');
    await p.click('#endRow'); eq(await p.locator('#grid tr').count(), 3, '+ Row'); await p.click('#endCol'); eq(await p.locator('#grid textarea').count(), 9, '+ Column');
    await p.click('#tools summary'); eq(await p.textContent('#whichCol'), 'Column 3', 'the menu names its column'); await p.click('[data-do=colx]'); eq(await p.locator('#grid textarea').count(), 6, 'delete a column'); await p.click('#say .link'); eq(await p.locator('#grid textarea').count(), 9, 'and take it back');
    await p.click('#copy'); eq(await p.evaluate(() => navigator.clipboard.readText()), await md(p), 'copies'); eq(await p.textContent('#copyT'), 'Copied', 'and says so');
    await p.evaluate(() => navigator.clipboard.writeText('k\tv\n1\t2')); await p.click('#paste'); await p.waitForFunction(() => document.getElementById('md').value.startsWith('| k')); passes++;
    await p.setInputFiles('#file', {name: 'u.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffä;b\n1;2', 'utf16le')}); await p.waitForFunction(() => document.getElementById('md').value.startsWith('| ä')); passes++;
    await p.setInputFiles('#file', {name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('Müller;b\n1;2', 'latin1')}); await p.waitForFunction(() => document.getElementById('md').value.startsWith('| Müller')); passes++;
    await paste(p, '| <img src=x onerror=ran=1> | [x](javascript:ran=1) |\n|---|---|\n| <script>ran=1</script> | [ok](https://a.b) |'); await p.click('#tabView'); await p.waitForTimeout(150);
    eq(await p.evaluate(() => [window.ran, document.querySelectorAll('#view a').length, document.querySelectorAll('#view img,#view script').length]), [null, 1, 0].map((v, i) => i ? v : undefined), 'nothing pasted runs');
    await p.click('#tabMd'); await p.waitForTimeout(700); await p.reload(); check((await md(p)).includes('javascript:'), 'still there after a reload');
    const t0 = Date.now(); await paste(p, Array.from({length: 20000}, (_, i) => `${i}\tname ${i}\t${i * 7}\tx`).join('\n')); await p.waitForFunction(() => document.getElementById('md').value.includes('name 19999')); check(Date.now() - t0 < 5000, '20,000 rows', `${Date.now() - t0} ms`);
    check(await p.isVisible('#more'), 'says that the grid shows only some'); await p.context().close();
  }, async () => {
    const p = await visit({}, () => { if (!localStorage.length) localStorage.setItem('kept.markdown_table_generator', JSON.stringify({v: 1, address: '', work: {rows: [['Fruit', 'n'], ['Plum', '3']], aligned: ['left', 'right'], header: true}})); });
    eq(await md(p), '| Fruit |   n |\n| ----- | --: |\n| Plum  |   3 |\n', 'a table kept by the page before this one'); await p.context().close();
  }, async () => {
    const p = await visit({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
    const low = await p.evaluate(() => [document.getElementById('md').getBoundingClientRect().bottom, document.getElementById('copy').getBoundingClientRect().bottom, document.documentElement.scrollWidth]);
    check(low[0] <= 664 && low[1] <= 664 && low[2] <= 390, 'table, Markdown and Copy on a phone\'s first screen', low.join());
    for (const i of [0, 1]) { await p.locator('details.menu summary').nth(i).tap(); const b = await p.locator('details.menu>div').nth(i).boundingBox(); check(b.x >= 0 && b.x + b.width <= 390, 'menu ' + i + ' stays on the screen', JSON.stringify(b)); }
    await p.context().close();
  }].map(f => f().catch(e => check(false, 'page run broke off', e.stack.split('\n').slice(0, 6).join('\n')))));
  eq(errors.filter(e => !/ERR_FAILED|net::/.test(e)), [], 'no errors in the console'); eq(outside, [], 'asks no other host for anything');
  await browser.close(); server.close();
}
console.log(`${passes} checks passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
