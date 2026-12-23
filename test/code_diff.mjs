#!/usr/bin/env node
// Test suite for tools/code_diff.html (Text Compare & Code Diff Tool).
//
// Promises: the rows on screen always add up to both texts, so nothing is hidden or made up, and "identical" is said
// exactly when it is true, under every option; a changed line stands beside the line it was, also when others came
// between; the .patch, applied by git, turns the old text into the new one; Word files and old encodings are read; and
// neither text goes to a server, into the address or into localStorage.
//
//   node test/code_diff.mjs              # everything, about 10 s
//   node test/code_diff.mjs fuzz cases   # named suites; `patch` needs git, `page` Playwright's Chromium (own server)
//
// Suites: fuzz, cases, patch, files, speed, page.
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {tmpdir} from 'os';
import {spawnSync} from 'child_process';
import {deflateRawSync} from 'zlib';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), HTML = readFileSync(join(ROOT, 'tools/code_diff.html'), 'utf8');
const Core = vm.runInThisContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nCore');
let pass = 0, fail = 0;
const ok = (c, what, d = '') => { if (c) pass++; else { fail++; if (fail < 25) console.log(`  FAIL  ${what} ${d}`); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, `\n        got  ${JSON.stringify(a)}\n        want ${JSON.stringify(b)}`);

let seed = 11;
const rnd = n => (seed = seed * 48271 % 2147483647) % n;
const BITS = ['a', 'b', 'the', ' ', '  ', '}', '{', 'foo', ',', 'é', '\t', '日本', '1,5', 'A', '.', '\u00a0', '👩‍👧', ''];
const line = () => Array.from({length: rnd(7)}, () => BITS[rnd(BITS.length)]).join('');
const edit = l => l.flatMap(x => { const r = rnd(10); return r === 0 ? [] : r === 1 ? [line(), x] : [r === 2 ? x + line() : r === 3 ? line() : x]; });
const couple = () => { const l = Array.from({length: rnd(14)}, line); return [l.join('\n'), (rnd(8) ? edit(l) : l).join('\n')]; };
const squash = s => s.replace(/\s+/g, ' ').trim();
// A row as text: "=same", "-gone", "+came", "~kept [old|new] kept"
const show = (a, b, o) => Core.compare(a, b, o).rows.map(r => r.t + (r.t === '~' ? r.s.map(s => s[0] === '=' ? s[1] : `[${s[1]}|${s[2]}]`).join('') : r.t === '+' ? r.y : r.x));

const SUITES = {
    fuzz() {
        for (let n = 0; n < 5000; n++) {
            const [a, b] = couple();
            for (const o of [{}, {space: true}, {case: true}, {space: true, case: true}, {flow: true}, {flow: true, case: true}]) {
                const r = Core.compare(a, b, o), side = (skip, k, i) => r.rows.filter(x => x.t !== skip).map(x => x.t === '~' ? x.s.map(s => s[i]).join('') : x[k]).join(o.flow ? '' : '\n');
                const say = JSON.stringify({a, b, o});
                ok(side('+', 'x', 1) === (o.flow ? squash(a) : a), 'the rows add up to the old text', say);
                ok(side('-', 'y', 2) === (o.flow ? squash(b) : b), 'the rows add up to the new text', say);
                const key = s => { if (o.flow) s = squash(s); else if (o.space) s = s.split('\n').map(squash).join('\n'); return o.case ? s.toLowerCase() : s; };
                ok((r.changes === 0) === (key(a) === key(b)), 'no differences exactly when there are none', say);
                ok(r.exact === (a === b), 'identical means identical', say);
            }
        }
    },
    cases() {
        eq(show('two words here\nthree\nfour', 'NEW\ntwo word here\nthree'), ['+NEW', '~two [words|word] here', '=three', '-four'], 'an added line does not push the next pair apart');
        eq(show('due within 30 days, fee 1,200.00', 'due within 14 days, fee 1,350.00'), ['~due within [30|14] days, fee [1,200.00|1,350.00]'], 'numbers change whole');
        eq(show('the quick brown fox runs', 'the slow red fox runs'), ['~the [quick brown|slow red] fox runs'], 'two words changed next to each other are one change');
        eq(show('I came and went home', 'I came and then went home'), ['~I came and [|then ]went home'], 'an added word begins at the word');
        const f = n => `function ${n}() {\n  x(${n});\n}`;
        eq(show([f('a'), f('c')].join('\n\n'), [f('a'), f('b'), f('c')].join('\n\n')).filter(x => x[0] !== '=').join('\n'), '+function b() {\n+  x(b);\n+}\n+', 'an added function is shown from its first line');
        eq(show('今日は天気がいい', '今日は天気が悪い'), ['~今日は天気が[い|悪]い'], 'writing without spaces goes sign by sign');
        eq(show('hello 👩‍👧 there', 'hello 👩‍👦 there'), ['~hello [👩‍👧|👩‍👦] there'], 'an emoji is never cut in two');
        eq(show('<b>x</b>', '<i>x</i>').length > 0, true, 'markup is text');
        eq(show('a  b', 'a b ', {space: true}), ['=a  b'], 'ignored spaces');
        eq(show('Foo bar', 'foo Bar baz', {case: true}), ['~Foo bar[| baz]'], 'ignored case');
        eq(show('a\r\nb', 'a\nb'), ['=a', '=b'], 'line ends are not differences');
        const only = (a, b, o) => Core.compare(a, b, o).only;
        eq([only('a b', 'a  b'), only('a b\nc', 'a\nb c'), only('Ab', 'aB'), only('p\u0430y', 'pay'), only('e\u0301', 'é'), only('a\u200bb', 'ab'), only('a', 'b')], ['space', 'breaks', 'case', 'look', 'look', 'look', undefined], 'what kind of difference it is');
        ok(Core.compare('Log in at p\u0430ypal.com', 'Log in at paypal.com').rows[0].s.some(s => s[4]), 'a Cyrillic letter in a Latin word is pointed out');
        const text = 'One two three four. Five six seven eight nine. Ten eleven twelve thirteen fourteen. Fifteen sixteen seventeen.', wrapped = text.replace(/(\S+ \S+ \S+) /g, '$1\n').replace('seven', '7');
        eq([Core.compare(text, wrapped).unbroken, show(text, wrapped, {flow: true}).filter(x => x[0] === '~')], [1, ['~Five six [seven|7] eight nine. ']], 'the same text wrapped elsewhere: said, and compared by sentence');
        eq(Core.compare('Dear Ann,\n\nwe meet at six\nin the garden. Bring cake.\n\nYours,\nTom', 'Dear Ann,\n\nwe meet\nat seven in the\ngarden. Bring cake.\n\nYours,\nTom', {flow: true}).rows.map(r => (r.y ?? r.s.map(s => s[2]).join('')).trim() + (r.gap ? ' ¶' : '')), ['Dear Ann, ¶', 'we meet at seven in the garden.', 'Bring cake. ¶', 'Yours,', 'Tom'], 'a letter wrapped elsewhere keeps its paragraphs');
        eq([Core.compare('', 'a').changes, Core.compare('', '').changes, Core.compare('a\n', 'a').changes], [1, 0, 1], 'empty texts and a last empty line');
        eq([Core.isProse('Dear Ms Okafor,\n\nThank you for your offer. We accept.'), Core.isProse('const a = 1;\nif (a) {\n  b();\n}'), Core.isProse('a: 1\nlist:\n  - x\n  - y'), Core.isProse('Liebe Frau Übel, danke für die Mail.')], [true, false, false, true], 'code or running text');
        const pairs = HTML.match(/TWIN = Object\.fromEntries\(\[\.\.\.'([^']+)'/)[1];
        ok([...pairs].every((c, i) => i % 2 ? /[A-Za-z]/.test(c) : /[\p{sc=Cyrillic}\p{sc=Greek}]/u.test(c)), 'the table of look-alikes pairs a foreign letter with a Latin one');
    },
    patch() {
        if (spawnSync('git', ['--version']).error) return console.log('  skipped: no git here');
        const dir = mkdtempSync(join(tmpdir(), 'diff-')), f = join(dir, 'f'), git = p => spawnSync('git', ['apply', '-p0', '--whitespace=nowarn', '-'], {cwd: dir, input: p, encoding: 'utf8'}).stderr;
        const long = Array.from({length: 60}, (_, i) => 'row ' + i), far = long.map((x, i) => i === 5 || i === 9 || i === 40 ? x + '!' : x);
        const all = [['a\nb', 'a\nb\n'], ['a\n', 'a'], ['', 'x\n'], ['x', ''], [long.join('\n'), far.join('\n')], ...Array.from({length: 250}, couple)];
        for (const [a, b] of all) {
            const p = Core.patch(a, b, 'f', 'f');
            if (a === b) { eq(p, '', 'no patch for the same text'); continue; }
            if (!a || !b) { ok(/^@@ -\d+(,\d+)? \+\d+(,\d+)? @@$/m.test(p), 'a patch from or to nothing'); continue; }     // git wants /dev/null there
            writeFileSync(f, a); const err = git(p); eq([readFileSync(f, 'utf8'), err], [b, ''], 'git makes the new text out of the old one');
        }
        eq((Core.patch(long.join('\n'), far.join('\n')).match(/^@@/gm) || []).length, 2, 'near changes share a hunk, far ones do not');
        rmSync(dir, {recursive: true});
    },
    async files() {
        const read = b => Core.read(new Uint8Array(b)), text = async b => (await read(b)).text;
        eq([await text(Buffer.from('Größe\r\nzwei')), (await read(Buffer.from('a\r\nb'))).crlf, await text(Buffer.from([0x47, 0x72, 0xf6, 0xdf, 0x65])), await text(Buffer.from('\ufeffhi')), await text(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('hi ü', 'utf16le')])), await text(Buffer.alloc(0))], ['Größe\nzwei', true, 'Größe', 'hi', 'hi ü', ''], 'UTF-8, line ends, Windows-1252, byte order marks, empty');
        eq(await text(docx('<w:p><w:r><w:t>One &amp; two</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve"> three</w:t></w:r></w:p><w:p/><w:p><w:r><w:t>caf&#233;</w:t><w:br/><w:t>x</w:t></w:r></w:p>')), 'One & two\t three\n\ncafé\nx', 'the text of a Word file');
        for (const [b, why] of [['%PDF-1.7', /PDF/], ['PK\x03\x04 broken', /packed/], ['\xd0\xcf\x11\xe0\xa1', /docx/], ['\x89PNG\r\n\0\0\0', /not a text/]]) await read(Buffer.from(b, 'latin1')).then(() => ok(false, 'refused ' + why), e => ok(e instanceof Core.Refused && why.test(e.message), 'says why it is refused', e.message));
    },
    speed() {
        const big = (n, f) => Array.from({length: n}, (_, i) => f(i)).join('\n');
        for (const [name, a, b, limit] of [
            ['100,000 lines, one changed', big(1e5, i => 'row ' + i % 50), big(1e5, i => i === 777 ? 'x' : 'row ' + i % 50), 1500],
            ['50,000 lines, all other', big(5e4, i => 'old thing ' + i), big(5e4, i => 'new stuff ' + i * 3), 5000],
            ['20,000 lines out of five', big(2e4, () => 'r' + rnd(5)), big(2e4, () => 'r' + rnd(5)), 5000],
            ['one line of 60,000 words', big(6e4, () => 'w' + rnd(900)).replace(/\n/g, ' '), big(6e4, () => 'w' + rnd(900)).replace(/\n/g, ' '), 9000]]) {
            const t = Date.now(), r = Core.compare(a, b); ok(Date.now() - t < limit && r.changes, name, `${Date.now() - t} ms`);
        }
    },
    async page() {
        let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { return console.log('  skipped: no Playwright'); }
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json'}, asked = [];
        const server = createServer((q, r) => { asked.push(q.url); try { const f = join(ROOT, new URL(q.url, 'http://x').pathname), b = readFileSync(f); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(b); } catch { r.writeHead(404).end(); } }).listen(0);
        await new Promise(r => server.once('listening', r));
        const url = `http://localhost:${server.address().port}/tools/code_diff.html`, b = await chromium.launch(), errors = [];
        const open = async (w, h, extra) => { const c = await b.newContext({viewport: {width: w, height: h}, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...extra}), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errors.push(e.message)); p.on('request', q => asked.push(q.url() + (q.postData() || ''))); await p.goto(url); return p; };
        const says = (p, t) => p.waitForFunction(t => document.querySelector('#say').textContent.includes(t), t, {timeout: 6000}).then(() => ok(true), async () => ok(false, 'verdict ' + t, await p.innerText('#say')));
        const p = await open(1280, 800);
        await says(p, 'Example: 4 differences'); ok(!asked.some(u => /googleapis|jsdelivr|cloudflare/.test(u)), 'no library, no web font');
        await p.fill('#old', 'secretword one\ntwo'); await says(p, 'Now add the new text');
        await p.fill('#new', 'secretword one\ntwo'); await says(p, 'Identical');
        await p.fill('#new', 'secretword  one\ntwo'); await says(p, 'Only spaces differ');
        await p.click('[data-opt=space]'); await says(p, 'No other differences');
        ok(/spaces/.test(await p.innerText('#more')), 'an ignored difference is still owned up to');
        await p.click('[data-opt=space]');
        // one change in a long file: folded, reachable, and the same in both layouts
        const l = Array.from({length: 6000}, (_, i) => `value${i} = ${i * 7 % 97};`), m = l.slice(); m[5000] = 'value5000 = "changed";'; m.splice(100, 1); m[5990] += ' // x';
        await p.evaluate(v => v.forEach((t, i) => { const e = document.querySelectorAll('textarea')[i]; e.value = t; e.dispatchEvent(new Event('input')); }), [l.join('\n'), m.join('\n')]);   // Playwright's fill() takes minutes here, a paste 50 ms
        await says(p, '3 differences');
        ok(await p.evaluate(() => document.querySelector('#out').scrollHeight < 1200), 'unchanged parts are folded');
        for (const view of ['one', 'split']) {
            await p.click(`[data-view=${view}]`); await p.click('#next'); await p.click('#next'); await p.waitForTimeout(500);
            eq(await p.innerText('#at'), '2 of 3', view + ': where I am');
            ok(await p.evaluate(() => { const e = document.querySelector('.here'), r = e.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight && /changed|5000|96|9/.test(e.closest('.row').textContent); }), view + ': the second difference is in sight');
        }
        await p.click('.fold >> nth=0'); ok(await p.locator('#out .row').count() > 60, 'a folded part opens');
        const [d] = await Promise.all([p.waitForEvent('download'), p.click('#patch')]); eq([d.suggestedFilename(), (readFileSync(await d.path(), 'utf8').match(/^@@/gm) || []).length], ['new.patch', 3], 'the patch is saved');
        await p.click('#copy'); await p.waitForSelector('#toast:not([hidden])');
        const clip = await p.evaluate(async () => { const [i] = await navigator.clipboard.read(); return [await (await i.getType('text/plain')).text(), await (await i.getType('text/html')).text()]; });
        ok(clip[0].startsWith('--- old.txt\n+++ new.txt\n@@') && /<del[^>]*>/.test(clip[1]) && /<ins[^>]*>/.test(clip[1]), 'copied as a patch and as text with marks');
        // files, undo, reload
        const docs = ['One. Two.', 'One. Three.'].map((t, i) => ({name: `v${i + 1}.docx`, mimeType: '', buffer: docx(`<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`)}));
        await p.setInputFiles('#file', docs); await says(p, '1 difference'); eq([await p.inputValue('#old'), await p.inputValue('#new')], ['One. Two.', 'One. Three.'], 'two Word files at once');
        await p.click('.old [data-do=clear]'); await says(p, 'Now add the old text'); await p.click('#toast button'); await says(p, '1 difference');
        await p.setInputFiles('#file', [{name: 'x.pdf', mimeType: '', buffer: Buffer.from('%PDF-1.4')}]); await p.waitForFunction(() => /PDF/.test(document.querySelector('.old .msg').textContent)); eq(await p.inputValue('#old'), 'One. Two.', 'a refused file leaves the text alone');
        await p.click('#swap'); eq(await p.inputValue('#old'), 'One. Three.', 'swap');
        await p.reload(); await says(p, '1 difference'); eq(await p.inputValue('#old'), 'One. Three.', 'a reload keeps both texts');
        await p.fill('#old', '<img src=x onerror=alert(1)>\u00a0a'); await p.fill('#new', '<img src=x onerror=alert(1)> a'); await says(p, 'Only spaces differ');
        eq([await p.locator('#out img').count(), await p.locator('#out [data-s=NBSP]').count()], [0, 1], 'markup stays text, a hard space is shown');
        await p.fill('#old', 'secretword'); await p.waitForTimeout(150);
        ok(!asked.some(u => /secretword|changed/.test(u)) && !p.url().includes('secretword') && !(await p.evaluate(() => JSON.stringify(localStorage))).includes('secretword'), 'no text in a request, the address or localStorage');
        // a phone: the result begins on the first screen
        const q = await open(375, 553, {hasTouch: true, isMobile: true});
        await q.fill('#old', 'The rent is 900 euros.\nNo pets.'); await q.fill('#new', 'The rent is 950 euros.\nNo pets.'); await says(q, '1 difference');
        ok(await q.evaluate(() => document.querySelector('#out del').getBoundingClientRect().bottom < innerHeight && document.documentElement.scrollWidth <= innerWidth), 'the change is on the first screen of a small phone');
        await q.click('#menu'); await q.click('[data-opt=case]'); ok(/1 on/.test(await q.innerText('#menu')), 'an option that is on shows while folded');
        // a mail that was wrapped on its way: found out by itself, and never against the person's choice
        const mail = 'We meet on Friday at six in the garden behind the house. Please bring a salad or a cake. Parking is free after five. If it rains we meet inside.';
        await q.fill('#old', mail); await q.fill('#new', mail.replace('six', 'seven').replace(/(.{30}\S*) /g, '$1\n')); await says(q, '1 difference');
        await q.waitForSelector('#hint:not([hidden])'); await q.click('#hint button'); await q.waitForFunction(() => !/sentence/.test(document.querySelector('#more').textContent)); ok(await q.locator('#out .row.add').count() > 2, 'line by line when asked for');
        await q.click('#copy'); await q.waitForSelector('#toast:not([hidden])'); ok(/^(Old|Removed|Added): /.test(await q.evaluate(() => navigator.clipboard.readText())), 'running text is copied as changed lines, not as a patch');
        eq(errors, [], 'no errors'); await b.close(); server.close();
    },
};

function docx(body) {
    const xml = Buffer.from(`<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`), files = [['[Content_Types].xml', Buffer.from('<Types/>')], ['word/document.xml', xml]], parts = [], dir = [];
    let at = 0;
    for (const [name, data] of files) {
        const z = deflateRawSync(data), h = Buffer.alloc(30), c = Buffer.alloc(46), n = Buffer.from(name);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
        c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
        parts.push(h, n, z); dir.push(c, n); at += 30 + n.length + z.length;
    }
    const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(2, 8); e.writeUInt16LE(2, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, d, e]);
}

const only = process.argv.slice(2), started = Date.now();
for (const name of only.length ? only : Object.keys(SUITES)) { if (!SUITES[name]) { console.log('no suite ' + name); process.exit(2); } await SUITES[name](); }
console.log(`code_diff: ${pass} passed, ${fail} failed (${((Date.now() - started) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
