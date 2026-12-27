#!/usr/bin/env node
// Test suite for tools/json_formatter.html (JSON Formatter).
//
// Runs the page's DOM-free <script id="core"> in Node, then the page in Chromium (its own server, no network).
// The promises: "Valid" means exactly what JSON.parse accepts; no number, key order, repeated key or escape is changed
// on the way; near-JSON is repaired only in ways the page names, with the line, and what it hands out is always valid;
// an error points at the place; paths lead to the value they name; copying gives JSON even from folded or shortened
// lines; Clear can be undone and Escape clears nothing; and what is pasted is neither sent nor stored.
//
//   node test/json_formatter.mjs             # everything, about 15 s
//   node test/json_formatter.mjs valid lines # named suites; only `page` needs Playwright's Chromium
//
// Suites: valid, faithful, repair, errors, more, options, lines, page.
import {readFileSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'tools/json_formatter.html'), 'utf8');
const JF = vm.runInThisContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nJF');
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${String(JSON.stringify(got)).slice(0, 300)}, want ${String(JSON.stringify(want)).slice(0, 300)}`);
const run = (s, o) => JF.run(s, o), min = s => { const r = run(s, {indent: ''}); return r.out ? r.out.text : r.error ? 'error at ' + r.error.at : 'empty'; };
const kinds = s => (run(s).fixes || []).map(f => f.k);
const parses = s => { try { JSON.parse(s); return true; } catch (e) { return false; } };
let seed = 11; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
const make = d => [() => rnd(1e6) - 5e5, () => 'ü"\\/\n\u2028' + rnd(99), () => !rnd(2), () => null, () => Array.from({length: rnd(4)}, () => make(d + 1)), () => Object.fromEntries(Array.from({length: rnd(5)}, (_, i) => ['k' + i + (rnd(2) ? '"' : ''), make(d + 1)]))][d > 4 ? rnd(4) : rnd(6)]();

const SUITES = {
    valid() {
        // The cases JSONTestSuite is known for, then texts broken at random: JSON.parse is the judge of each.
        const cases = ['0', '-0', 'false', 'null', '""', '[]', '{}', '[[]]', '1e5', '1E+2', '1.5e-3', '"\\ud800"', '"\\u0000"', '"\u007f"', '"\u2028"', ' [1 ] ', '[1,2]', '{"":0}', '{"a":{"b":[{}]}}', '1e999', '01', '-', '+1', '.5', '5.', '1.e3', '-01', '0x1', '1e', '[1,]', '[,1]', '[1,,2]', '{"a":1,}', '{,}', '{a:1}', "{'a':1}", '{"a"}', '{"a":}', '{"a":1 "b":2}', '[1 2]', '"\t"', '"\\x41"', '"\\u12"', '"a', '[', '{', ']', '}', '[1]]', '{"a":1}}', '[1}', 'nul', 'True', 'NaN', '-Infinity', '1 2', '[1]x', '\ufeff[1]', '\u00a0[1]', '[1]\u00a0', '/**/1', '[1]//', '[1]#', '\f[1]', '"a"b', '[\u2060]', '[1\u0000]', "['']", '{"a":1;}'];
        for (const s of cases) { const r = run(s); check((!!r.out && !r.fixCount) === parses(s), `${JSON.stringify(s)} is ${parses(s) ? '' : 'not '}valid`, JSON.stringify(r.fixes || r.error)); }
        let good = 0;
        const signs = '{}[],:"\\ \n\t01-+.eEtnu/\'xa#`\u00a0';
        for (let i = 0; i < 30000; i++) {
            let s = JSON.stringify(make(0), null, rnd(3));
            for (let k = 0; k <= rnd(3); k++) { const p = rnd(s.length + 1); s = rnd(2) ? s.slice(0, p) + signs[rnd(signs.length)] + s.slice(p) : s.slice(0, p) + s.slice(p + 1); }
            const r = run(s, {indent: rnd(2) ? '  ' : ''}), ok = parses(s);
            if (r.empty) continue;
            if (ok) good++;
            if ((!!r.out && !r.fixCount) !== ok) check(false, 'broken at random: ' + JSON.stringify(s), JSON.stringify(r.fixes || r.error));
            if (r.out && !parses(r.out.text)) check(false, 'what comes out is JSON: ' + JSON.stringify(s), r.out.text);
            if (ok && JSON.stringify(JSON.parse(r.out.text)) !== JSON.stringify(JSON.parse(s))) check(false, 'the same values: ' + JSON.stringify(s));
            if (r.error && !(r.error.at >= 0 && r.error.at <= s.length)) check(false, 'an error lies inside the text: ' + JSON.stringify(s));
        }
        check(good > 5000, 'enough of the random texts were still valid', good);
    },
    faithful() {
        for (let i = 0; i < 1500; i++) { const v = make(0), s = JSON.stringify(v); for (const [o, n] of [[{}, 2], [{indent: '    '}, 4], [{indent: '\t'}, '\t'], [{indent: ''}, 0]]) if (run(s, o).out.text !== JSON.stringify(v, null, n)) check(false, 'as JSON.stringify writes it: ' + s); }
        for (const s of ['{"b":1,"10":2,"2":3}', '{"id":12345678901234567890}', '[10.00,1e400,-0,1E+2,0.1000000000000000055]', '{"a":1,"a":2}', '{"__proto__":{"x":1},"constructor":2}', '["\\u00e9\\/","\\ud83d\\ude00"]']) eq(min(s), s, 'unchanged: ' + s);
        eq(run('{"a":1,\n"a":2,"\\u0061":3}').dups.map(d => [d.key, d.line]), [['a', 2], ['a', 2]], 'repeated keys are named with their line, however they are written');
        eq(run('[{"a":1},{"a":2}]').dupCount, 0, 'the same key in two objects is no repeat');
    },
    repair() {
        const T = [
            ["{'a':'it\\'s'}", '{"a":"it\'s"}', 'single,single'], ['{“a”:“b”}', '{"a":"b"}', 'curly,curly'], ['{a:1,b-c:2}', '{"a":1,"b-c":2}', 'key,key'], ['[1,2,]', '[1,2]', 'trailing'], ['{"a":1,}', '{"a":1}', 'trailing'],
            ['// x\n[1/*y*/,2] # z', '[1,2]', 'comment,comment,comment'], ['{"a":1\n"b":2}', '{"a":1,"b":2}', 'comma'], ['[{"a":1}{"a":2}]', '[{"a":1},{"a":2}]', 'comma'], ['[True,False,None]', '[true,false,null]', 'python,python,python'],
            ['[NaN,-Infinity,undefined]', '[null,null,null]', 'nan,nan,undefined'], ['[.5,5.,+3,5.e3,-.5]', '[0.5,5,3,5e3,-0.5]', 'number,number,number,number,number'], ['[0xff,-0x10]', '[255,-16]', 'hex,hex'], ['[007]', '["007"]', 'zero'],
            ['["C:\\dir"]', '["C:\\\\dir"]', 'backslash'], ['["a\nb\tc"]', '["a\\nb\\tc"]', 'control,control'], ['["\\x41"]', '["A"]', 'escape'], ['\ufeff[1]', '[1]', 'bom'], ['[1,\u00a02]', '[1,2]', 'space'],
            ['{"a":1}\n{"a":2}\n', '[{"a":1},{"a":2}]', 'docs'], ['{"a":1},{"a":2}', '[{"a":1},{"a":2}]', 'docs'], ['{"a":[1,2', '{"a":[1,2]}', 'cut,open'], ['{"a":1,"b', '{"a":1}', 'cut,open'], ['{"a":1,"b":', '{"a":1}', 'cut,open'], ['{"a":"xy', '{"a":"xy"}', 'cut,open'], ['{"a":tru', '{}', 'cut,open'],
            ['```json\n{"a":1}\n```', '{"a":1}', 'fence'], ['cb({"a":1});', '{"a":1}', 'before,behind'], ['const x = {a:1};', '{"a":1}', 'before,key,behind'], ['12:00 [INFO] got {"a":1} ok', '{"a":1}', 'before,behind'], ['[INFO] {"a":1}', '{"a":1}', 'before'], ['{"a":1} x', '{"a":1}', 'behind'],
            ['{\\"a\\":\\"x\\\\ny\\"}', '{"a":"x\\ny"}', 'escaped']];
        for (const [s, want, k] of T) { eq(min(s), want, 'repaired: ' + s); eq(kinds(s).join(), k, 'and it says how: ' + s); }
        eq(run('{\n"a":1,\n\n"b":2,}').fixes.map(f => f.line), [4], 'with the line');
        eq(run('"{\\"a\\":1}"').inner, '{"a":1}', 'JSON inside a text is offered');
        eq(run('"[sic]"').inner, '', 'a bracket alone is not JSON');
    },
    errors() {
        const at = {'{"a":foo}': 5, '{"a":"x "b" y"}': 9, '[1,2}': 4, '{"a":1}}': 7, '{"a" 1}': 5, '[1,,2]': 3, '{"d":2024-01-01}': 5, '{"a":}': 5, '<!DOCTYPE html><p>': 0, 'hello': 0, '{"a": foo, "b": {"c":1}}': 6};
        for (const [s, p] of Object.entries(at)) eq(run(s).error?.at, p, 'the error is where it is: ' + s);
        check(/HTML/.test(run(' <html lang="de">').error.msg), 'a web page in place of data is called one');
        check(/\\"/.test(run('{"a":"x "b" y"}').error.msg), 'a quote inside a text: says how to write it');
        check(run('  \n').empty, 'nothing is not an error');
        check(run('['.repeat(1e5)).error, 'nested without end: an answer, not a crash');
        const t = Date.now(); run('a [ b { '.repeat(2e5)); run('[' + '"x" '.repeat(2e5)); run('{"a":"' + 'x'.repeat(3e6)); check(Date.now() - t < 4000, 'long nonsense does not hang', Date.now() - t);
    },
    more() {
        eq(run("{'a':1,'b':foo}").error.also, 2, 'faults repaired before the error are counted'); eq(run('{\n"a":1,\n"a":2}').dups[0].lines, [2, 3], 'both places of a repeated key');
        eq(kinds('{"a":1},').join(), 'behind', 'a comma after the end'); eq(kinds('[1] // x').join(), 'comment', 'a comment after the end');
    },
    options() {
        eq(min('{"b":1,"a":{"d":1,"c":[{"z":1,"y":2}]}}'), '{"b":1,"a":{"d":1,"c":[{"z":1,"y":2}]}}', 'order kept');
        eq(run('{"b":1,"a":{"d":1,"c":[{"z":1,"y":2}]},"B":0,"a":2}', {indent: '', sort: true}).out.text, '{"B":0,"a":{"c":[{"y":2,"z":1}],"d":1},"a":2,"b":1}', 'sorted at every depth, repeated keys in their order, lists left alone');
        eq(run('["\\u00e9 \\\\u00e9 \\ud83d\\ude00 \\ud83d \\u200b \\u0022"]', {indent: '', letters: true}).out.text, '["é \\\\u00e9 😀 \\ud83d \\u200b \\u0022"]', 'escapes become letters where a letter can be seen');
        for (let i = 0; i < 800; i++) { const v = make(0), s = JSON.stringify(v).replace(/ü/g, '\\u00fc'); eq(JSON.parse(run(s, {letters: true}).out.text), v, 'letters change no value'); }
    },
    lines() {
        for (let i = 0; i < 800; i++) {
            const v = make(0), o = run(JSON.stringify(v)).out;
            for (let l = 0; l < o.start.length; l++) {
                const p = JF.path(o, l), got = JSON.parse(JF.value(o, l)), want = p === '$' ? v : Function('v', 'return v' + (p[0] === '[' ? '' : '.') + p)(v);
                if (JSON.stringify(got) !== JSON.stringify(want)) check(false, `line ${l + 1}: ${p}`, JSON.stringify(v));
            }
        }
        const o = run('{"a b":[1,{"x":[\n],"é":2}],"0":3}').out;
        eq([1, 5, 8].map(l => JF.path(o, l)), ['["a b"]', '["a b"][1].é', '["0"]'], 'odd keys in quotes');
        eq(JF.value(o, 3), '{\n  "x": [],\n  "é": 2\n}', 'a block moves to the left edge');
        eq(run('{"a":1}\n{"a":2}').out.depth.length, 8, 'documents one after the other are one list'); eq(JF.path(run('{"a":1}\n{"a":2}').out, 5), '[1].a', 'with paths of their own');
    },
    async page() {
        const {chromium} = createRequire(import.meta.url)('playwright');
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json'};
        const server = createServer((q, r) => { try { const f = decodeURIComponent(new URL(q.url, 'http://x').pathname); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(join(ROOT, f))); } catch (e) { r.writeHead(404).end(); } });
        await new Promise(go => server.listen(0, '127.0.0.1', go));
        const base = `http://127.0.0.1:${server.address().port}`, url = base + '/tools/json_formatter.html', browser = await chromium.launch();
        const open = async (o = {}) => {
            const c = await browser.newContext({permissions: ['clipboard-read', 'clipboard-write'], ...o}), p = await c.newPage();
            p.setDefaultTimeout(5000); p.asked = []; p.threw = [];
            p.on('request', r => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) p.asked.push(r.url()); }); p.on('pageerror', e => p.threw.push(e.message));
            await p.goto(url); return p;
        };
        const verdict = p => p.locator('#say').innerText(), clip = p => p.evaluate(() => navigator.clipboard.readText()), type = async (p, t) => { await p.fill('#in', t); await p.waitForTimeout(180); };
        const phone = {viewport: {width: 390, height: 780}, isMobile: true, hasTouch: true};
        const jobs = [async () => {
            const p = await open(phone);
            check((await verdict(p)).startsWith('Example'), 'a new visitor sees an example, called one'); eq(await p.inputValue('#in'), '', 'and an empty field');
            check(await p.evaluate(() => document.getElementById('copy').getBoundingClientRect().bottom < innerHeight && document.getElementById('l3').getBoundingClientRect().bottom < innerHeight), 'the result and Copy are on the first phone screen');
            await type(p, '{"b":1,"10":12.50}'); check((await verdict(p)).startsWith('Valid JSON'), 'valid is said');
            await p.click('#copy'); await p.waitForTimeout(50); eq(await clip(p), '{\n  "b": 1,\n  "10": 12.50\n}', 'Copy');
            await p.click('[data-indent="0"]'); await p.click('#copy'); await p.waitForTimeout(50); eq(await clip(p), '{"b":1,"10":12.50}', 'Minify');
            await p.click('[data-indent="4"]'); await p.keyboard.press('Escape'); eq(await p.inputValue('#in'), '{"b":1,"10":12.50}', 'Escape takes nothing away');
            eq(await p.evaluate(() => JSON.stringify([{...localStorage}, {...sessionStorage}]).includes('12.50')), false, 'what was pasted is not stored'); await p.reload(); eq(await p.getAttribute('[data-indent="4"]', 'aria-pressed'), 'true', 'the indentation is there after a reload'); await type(p, '{"b":1,"10":12.50}');
            await p.click('#clear'); check((await verdict(p)).startsWith('Example'), 'Clear'); await p.click('#clear'); eq(await p.inputValue('#in'), '{"b":1,"10":12.50}', 'and back');
            await p.evaluate(() => { const t = document.getElementById('in'); t.value = '[7]'; t.dispatchEvent(new Event('input')); document.getElementById('copy').click(); }); await p.waitForTimeout(50); eq(await clip(p), '[\n    7\n]', 'Copy pressed right after a key has that key in it');
            await type(p, '0'); check((await verdict(p)).startsWith('Valid JSON'), 'a bare 0 has a result too');
            await type(p, '{"a":"<img src=x onerror=alert(1)>","b":2024-01-01}'); check((await verdict(p)).startsWith('Not valid'), 'not valid is said'); eq(await p.isVisible('#copy'), false, 'without anything to copy');
            eq(await p.locator('#notes li').count(), 1, 'one fault, one line'); await p.click('#jump'); eq(await p.evaluate(() => { const t = document.getElementById('in'); return t.value.slice(t.selectionStart, t.selectionEnd); }), '2024-01-01', 'Go to line marks the word');
            await type(p, '{"a":"<img src=x onerror=alert(1)>",}'); check((await verdict(p)).startsWith('Repaired'), 'a repair is not called valid'); eq(await p.locator('#outbox img').count(), 0, 'tags in the data stay text');
            eq(p.threw, [], 'phone: nothing thrown'); eq(p.asked, [], 'phone: nothing asked from anywhere else');
        }, async () => {
            const p = await open({viewport: {width: 1280, height: 800}});
            const doc = {user: {name: 'Zoë', tags: ['a', 'b'], long: 'x'.repeat(3000)}, inner: '{"q":[1]}'}, nice = JSON.stringify(doc, null, 2);
            await type(p, JSON.stringify(doc));
            await p.click('#l2 .t'); eq(await p.innerText('#where'), 'user.name', 'a line has a path'); await p.click('#cvalue'); await p.waitForTimeout(50); eq(await clip(p), 'Zoë', 'and a value');
            await p.click('#l1 .g'); eq(await p.locator('.l').count(), 4, 'folded'); await p.focus('#out'); await p.keyboard.press('Control+a'); await p.keyboard.press('Control+c'); await p.waitForTimeout(50); eq(await clip(p), nice, 'copying everything gives everything, folded or shortened');
            await p.keyboard.press('ArrowRight'); eq(await p.locator('.l').count(), 11, 'the arrow keys unfold');
            await p.fill('#q', '"B"'); await p.waitForTimeout(150); eq([await p.innerText('#count'), await p.innerText('#where')], ['1 of 1', 'user.tags[1]'], 'found, whatever the case');
            await p.fill('#q', ''); await p.click('#l9 .t'); await p.click('#inside'); eq(await p.inputValue('#in'), '{"q":[1]}', 'JSON inside a text can be opened');
            // A large file: worker, only the lines in sight, the last line reachable, nothing lost.
            const big = '[' + Array.from({length: 40000}, (_, i) => `{"id":${i},"price":${i}.50,"name":"user ${i}"}`).join() + ']';
            let question = '', answer = false; p.on('dialog', d => { question = d.message(); answer ? d.accept() : d.dismiss(); });
            await p.setInputFiles('#pick', {name: 'small.json', mimeType: 'application/json', buffer: Buffer.from('[0]')}); await p.waitForTimeout(150);
            eq([question, await p.inputValue('#in')], ['Replace your text with small.json?', '{"q":[1]}'], 'a file asks before it replaces text, and a no keeps it'); answer = true;
            const t = Date.now(); await p.setInputFiles('#pick', {name: 'orders.json', mimeType: 'application/json', buffer: Buffer.from(big)}); await p.waitForFunction(() => document.getElementById('say').innerText.includes('160,001 values'), null, {timeout: 20000});
            check(Date.now() - t < 10000, 'a 2 MB file in seconds', Date.now() - t); check(await p.locator('.l').count() < 200, 'only what is in sight is drawn'); eq(await p.isVisible('#in'), false, 'it is not pressed into the field');
            await p.evaluate(() => { const o = document.getElementById('out'); o.scrollTop = o.scrollHeight; }); await p.waitForTimeout(200); eq(await p.locator('.l .t').last().innerText(), ']', 'the end can be reached');
            await p.fill('#q', 'user 31337"'); await p.waitForFunction(() => document.getElementById('where').textContent === '[31337].name'); passes++;
            await p.click('#parent'); eq(await p.innerText('#where'), '[31337]', 'one step out'); await p.fill('#q', '');
            // Pressed at once after a setting: never the text of the setting before.
            await p.evaluate(() => { document.querySelector('[data-indent="4"]').click(); document.getElementById('copy').click(); }); await p.waitForFunction(() => !document.getElementById('copy').disabled); eq(await p.innerText('#where'), '[31337]', 'the place is kept'); eq(await p.innerText('#copy'), 'Copy', 'nothing old was copied');
            // A selection over more lines than are drawn.
            await p.evaluate(() => { document.getElementById('out').scrollTop = 0; }); await p.waitForTimeout(100); const b = await p.locator('#l3 .t').boundingBox(), o = await p.locator('#out').boundingBox();
            await p.mouse.move(b.x + 40, b.y + 8); await p.mouse.down(); await p.mouse.move(b.x + 60, o.y + o.height + 40, {steps: 6}); await p.waitForFunction(() => document.getElementById('out').scrollTop > 6000); await p.mouse.move(b.x + 60, o.y + 100); await p.mouse.up();
            await p.keyboard.press('Control+c'); await p.waitForTimeout(80); const got = (await clip(p)).split('\n'), all = JSON.stringify(JSON.parse(big), null, 4).replace(/("price": \d+)\.5\b/g, '$1.50').split('\n'); check(got.length > 270 && got.join() === all.slice(3, 3 + got.length).join(), 'dragging past the edge copies every line passed', got.length + ' ' + got[0]);
            await p.click('[data-indent="0"]'); const [d] = await Promise.all([p.waitForEvent('download', {timeout: 20000}), p.waitForFunction(() => document.getElementById('flat') && !document.getElementById('save').disabled).then(() => p.click('#save'))]);
            eq(d.suggestedFilename(), 'orders.min.json', 'the file keeps its name'); check(readFileSync(await d.path(), 'utf8') === big, 'and every character');
            await p.setInputFiles('#pick', {name: 'u.json', mimeType: 'application/json', buffer: Buffer.from('\ufeff{"ä":1}', 'utf16le')}); await p.waitForFunction(() => document.getElementById('in').value === '{"ä":1}'); passes++;
            eq(p.threw, [], 'desktop: nothing thrown'); eq(p.asked, [], 'desktop: nothing asked from anywhere else');
        }, async () => {
            const c = await browser.newContext(); await c.addInitScript(() => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, {get() { throw new Error('blocked'); }}); });
            const p = await c.newPage(), threw = []; p.on('pageerror', e => threw.push(e.message)); await p.goto(url); await p.fill('#in', '[1]'); await p.waitForTimeout(200); check((await verdict(p)).startsWith('Valid'), 'works without storage'); eq(threw, [], 'without storage: nothing thrown');
            const q = await open(phone); await q.evaluate(() => { localStorage.setItem('json-formatter-theme', 'dark'); localStorage.setItem('json-formatter-options', '{"indent":7}'); }); await q.reload();
            eq([await q.getAttribute('html', 'data-theme'), q.threw.length, (await verdict(q)).slice(0, 7)], ['dark', 0, 'Example'], 'the theme chosen on the older page is kept, damaged settings are not');
        }];
        // The first two share the one clipboard, so they take turns.
        const go = i => jobs[i]().catch(e => check(false, 'page job ' + i, e.message.slice(0, 400)));
        try { await Promise.all([go(0).then(() => go(1)), go(2)]); } finally { await browser.close(); server.close(); }
    }
};
const names = process.argv.slice(2), unknown = names.filter(n => !SUITES[n]);
if (unknown.length) { console.error('no such suite: ' + unknown.join()); process.exit(2); }
for (const n of names.length ? names : Object.keys(SUITES)) { const f = failures; await SUITES[n](); console.log(`${failures === f ? 'ok  ' : 'FAIL'}  ${n}`); }
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
