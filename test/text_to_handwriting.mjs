// node test/text_to_handwriting.mjs [core|browser] - Text to Handwriting, about 15 s for both.
//
// core     nothing typed is lost between the text and the pages (words, indents, tabs, a word longer than a line, scripts without
//          spaces), nothing stands beyond the margins, every Latin letter of Europe is written by every hand, equal
//          letters differ, no ink is lost when a line is bent, and the PDF and ZIP are whole by a small reader here (and by pdftoppm and unzip where present).
// browser  Chromium without Google's fonts: typing, saving, a font of one's own,
//          what an earlier version stored, what the page says without the fonts, and the first screen of a phone.
// Not checked: how the real hands look (fonts.googleapis.com is not asked).
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, existsSync, statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {inflateSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), core = f => new Function(readFileSync(join(ROOT, 'tools', f), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Core')();
const Core = core('text_to_handwriting.html'), only = process.argv[2], dir = mkdtempSync(join(tmpdir(), 'tth-'));
const O = {hand: Core.HANDS[0], paper: 'ruled', format: 'A4', size: 2.7, lead: 9, slant: 0, shake: 40, flow: 45, margin: true, seed: 5};
const wide = rs => rs.reduce((a, r) => a + r.t.length * 2, 0), lay = (t, o = {}) => Core.layout(t, {...O, ...o}, wide, 2.5);
const flat = p => p.pages.flat().map(l => l.items.map(i => i.t).join('|'));

if (only !== 'browser') {
    const mess = 'Dear all,\r\n\r\n   indented\tcol\tcol3\n' + 'word '.repeat(700) + '\n# Title here\n' + 'x'.repeat(400) + '\nhttps://example.com/' + 'path/'.repeat(60) + '\n今日はとても良い天気ですね。'.repeat(9) + '\nสวัสดีชาวโลก'.repeat(3) + '\nשלום עולם\n👨‍👩‍👧 e\u0301 नमस्ते';
    for (const o of [{}, {format: 'A5', size: 5, lead: 6}, {format: 'Letter', margin: false, shake: 100}, {shake: 0, lead: 16}]) {
        const p = lay(mess, o), g = p.g, all = p.pages.flat().flatMap(l => l.items);
        assert.equal(all.map(i => i.t).join(''), mess.replace('# T', 'T').replace(/\s/g, ''), 'every character is on a page, in order');
        for (const l of p.pages.flat()) { let at = -1; for (const i of l.items) { assert(i.x + i.w <= g.right - g.left + 1e-6, 'inside the right margin: ' + i.t); assert(i.x >= at - 1e-6, 'words do not overlap'); at = i.x + i.w; } }
        for (const pg of p.pages) { assert(pg.length <= g.rows); for (const l of pg) assert(l.y <= g.h - 12 + 1e-6, 'above the lower edge'); }
    }
    assert.deepEqual(flat(lay('a well-known thing ' + 'long '.repeat(13) + 'half-finished')), ['a|well-known|thing|' + 'long|'.repeat(11) + 'long', 'long|half-finished']);
    assert(lay('  a').pages[0][0].items[0].x > 4, 'an indent stays');
    const [r1, r2] = lay('Name\tPlace\nJo\tKyiv').pages[0]; assert.equal(r1.items[1].x, r2.items[1].x, 'tabs make columns');
    assert.equal(lay('a\n\n\n').pages[0].length, 1); assert.equal(lay('').pages.length, 1); assert.equal(lay('a\fb').pages.length, 2, 'a page break is one');
    assert.equal(lay('#1 is not a heading').pages[0][0].head, false); assert.equal(lay('## Yes').pages[0][0].head, true);
    assert.equal(lay('שלום 3 a').pages[0][0].rtl, true); assert.equal(lay('Say שלום').pages[0][0].rtl, false);
    let t = Date.now(); const big = lay('The quick brown fox, 1234 times. '.repeat(30000)); assert(Date.now() - t < 4000, 'a megabyte in ' + (Date.now() - t) + ' ms'); assert(big.pages.length > 300);

    const t3 = lay('Process\tPlace\tATP\nTransport chain\tInner membrane\t28\n\tx\t2').pages[0].map(l => l.items), at = (row, t) => t3[row].find(i => i.t === t).x;
    assert(at(0, 'Place') === at(1, 'Inner') && at(1, 'Inner') === at(2, 'x') && at(0, 'ATP') === at(1, '28') && at(1, '28') === at(2, '2'), 'a table keeps its columns');
    const he = lay('Say שלום עולם now').pages[0][0].items.map(i => i.x); assert(he[0] < he[2] && he[2] < he[1] && he[1] < he[3], 'Hebrew words in an English line follow each other to the left');
    assert.deepEqual(Core.runs('mc²', Core.HANDS[0]).map(r => [r.t, r.z, r.dy > 0]), [['mc', 1, false], ['2', .62, true]]);

    const europe = 'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłŃńŅņŇňŉŌōŎŏŐőŒœŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžȘșȚțẞ';
    for (const h of Core.HANDS) for (const c of europe + 'ấệữỹ') { const r = Core.runs('a' + c, h); assert(r.length === 1 && !r[0].by, `${h.id} writes ${c}`); for (const [i] of r[0].marks) assert(i < r[0].t.length); }
    const who = id => Core.HANDS.find(h => h.id === id), by = (w, h = 'Cedarville Cursive') => Core.runs(w, who(h)).map(r => (r.by?.name || 'own') + ':' + r.t);
    assert.deepEqual([by('мир,'), by('мир', 'Caveat'), by('नमस्ते'), by('A→B'), by('κόσμε'), by('日')], [['Cyrillic:мир,'], ['own:мир'], ['Hindi:नमस्ते'], ['own:A', 'signs:→', 'own:B'], ['Greek:κόσμε'], ['Chinese:日']]);
    assert.equal(Core.runs('日', {...Core.HANDS[0], ja: true})[0].by.name, 'Japanese', 'beside kana a Han character is Japanese');
    assert.deepEqual(Core.runs('Łódź', who('Homemade Apple'))[0], {t: 'Lódz', marks: [[0, 'bar'], [3, 'acute']], by: null, z: 1, dy: 0});

    // Bending: two equal letters on one line, drawn as blocks.
    const k = 8, W = 800, H = 160, base = 110, src = new Uint8Array(W * H), box = (x, w) => { for (let y = base - 24; y < base; y++) src.fill(255, y * W + x, y * W + x + w); };
    box(100, 20); box(400, 20);
    const bend = (o, line = {n: 1}) => { const out = new Uint8ClampedArray(W * H); Core.bend(src, W, H, base, k, out, W, H, 0, line, {...O, ...o}); return out; };
    const sum = (a, x0 = 0, x1 = W) => { let s = 0; for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) s += a[y * W + x]; return s; }, cut = (a, x0) => { const o = []; for (let y = 0; y < H; y++) o.push(...a.slice(y * W + x0, y * W + x0 + 60)); return o.join(); };
    const still = bend({shake: 0, flow: 0}); let off = 0; for (let i = 0; i < still.length; i++) off = Math.max(off, Math.abs(still[i] - src[i])); assert(off <= 1, 'no messiness, no change: ' + off);
    const wild = bend({flow: 0}); assert(cut(wild, 80) !== cut(wild, 380), 'equal letters differ'); assert(Math.abs(sum(wild) / sum(src) - 1) < .25, 'no letter lost');
    assert.deepEqual(bend({}), bend({}), 'the same seed, the same hand'); assert.notDeepEqual(bend({}), bend({seed: 6}));
    const right = bend({shake: 0, slant: 14}); assert(sum(right, 119) > sum(still, 119), 'a positive slant leans to the right');

    // The PDF by its own table of contents.
    const doc = Core.pdf(), alpha = new Uint8Array(100 * 141); alpha.fill(200, 5000, 5400);
    for (const fill of [[252, 248, 236], null]) await doc.page({...Core.paper(O), fill}, alpha.slice(), 100, 141, [27, 58, 140]);
    const pdf = Buffer.concat(doc.end().map(Buffer.from)), s = pdf.toString('latin1'), xref = +/startxref\n(\d+)/.exec(s)[1];
    assert.equal(s.slice(xref, xref + 4), 'xref'); const rows = s.slice(xref).match(/\d{10} 00000 n /g);
    rows.forEach((r, i) => assert(s.startsWith(`${i + 1} 0 obj`, +r.slice(0, 10)), 'object ' + (i + 1)));
    for (const m of s.matchAll(/<<([^\n]*)\/Length (\d+)>>\nstream\n/g)) { const at = m.index + m[0].length, len = +m[2]; assert.equal(s.slice(at + len, at + len + 11), '\nendstream\n'); if (m[1].includes('DeviceGray')) { const a = inflateSync(pdf.subarray(at, at + len)); assert.equal(a.length, 14100); assert.equal(a[5100], 204); } }
    assert(s.includes('/Count 2')); writeFileSync(join(dir, 'a.pdf'), pdf);
    const pp = spawnSync('pdftoppm', ['-r', '30', '-png', join(dir, 'a.pdf'), join(dir, 'a')]); if (!pp.error) { assert.equal(pp.stderr.toString(), ''); assert(existsSync(join(dir, 'a-2.png'))); }
    writeFileSync(join(dir, 'a.zip'), Buffer.concat(Core.zip([{name: 'a.png', data: new Uint8Array([1, 2, 3])}, {name: 'ü.png', data: new Uint8Array(9)}]).map(Buffer.from)));
    const uz = spawnSync('unzip', ['-t', join(dir, 'a.zip')]); if (!uz.error) assert.equal(uz.status, 0, uz.stdout.toString());
    console.log('  core: ok');
}

if (only !== 'core') {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/text_to_handwriting.html`, browser = await chromium.launch();
    const visit = async (opt = {}, first) => { const c = await browser.newContext({viewport: {width: 1280, height: 800}, acceptDownloads: true, ...opt}); await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => r.abort()); if (first) await c.addInitScript(first);
        const p = await c.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.setDefaultTimeout(5000); await p.goto(url); await p.waitForFunction(() => /word/.test(document.getElementById('status').textContent)); return p; };
    const type = async (p, t) => { await p.fill('#text', t); await p.waitForTimeout(500); };
    const ink = p => p.evaluate(() => { const c = document.getElementById('page'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, h = 0, edge = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { n++; h = h * 31 + i | 0; const x = (i >> 2) % c.width; if (x > c.width * .985) edge++; } return {n, h, edge}; });

    await Promise.all([async () => {
        const p = await visit(), a = await ink(p); assert(a.n > 1000, 'the example is written at once');
        await p.click('#text'); await p.waitForTimeout(100); await p.keyboard.type('Hi'); await p.waitForTimeout(400); assert.equal(await p.inputValue('#text'), 'Hi', 'typing replaces the example');
        await type(p, 'coffee '.repeat(30) + 'https://example.com/' + 'a'.repeat(300)); const b = await ink(p); assert.equal(b.edge, 0, 'nothing runs off the page');
        await p.click('#again'); await p.waitForTimeout(400); assert.notEqual((await ink(p)).h, b.h, 'written again, it looks different');
        await type(p, 'line\n'.repeat(70)); assert.match(await p.innerText('#pageInfo'), /1 of 3/); await p.click('#next'); assert.match(await p.innerText('#pageInfo'), /2 of 3/);
        let [d] = await Promise.all([p.waitForEvent('download'), p.click('#pdf')]); assert.equal(d.suggestedFilename(), 'handwriting.pdf'); await d.saveAs(join(dir, 'b.pdf')); assert.match(readFileSync(join(dir, 'b.pdf'), 'latin1'), /\/Count 3\//);
        await p.waitForFunction(() => !document.getElementById('png').disabled);
        [d] = await Promise.all([p.waitForEvent('download', {timeout: 20000}), p.click('#png')]); assert.equal(d.suggestedFilename(), 'handwriting.zip'); await d.saveAs(join(dir, 'b.zip')); assert.equal(readFileSync(join(dir, 'b.zip'), 'latin1').split('PK\x01\x02').length, 4);
        await p.waitForFunction(() => !document.getElementById('png').disabled); await type(p, 'one'); [d] = await Promise.all([p.waitForEvent('download'), p.click('#png')]); assert.equal(d.suggestedFilename(), 'handwriting-page-1.png');
        await p.click('#clear'); assert.equal(await p.inputValue('#text'), ''); await p.keyboard.press('Control+z'); assert.equal(await p.inputValue('#text'), 'one', 'Clear can be undone');
        assert.deepEqual(p.errors, []);
    }, async () => {
        const p = await visit(); assert.match(await p.innerText('#said'), /could not be loaded/, 'without the fonts it says so');
        await p.setInputFiles('#own', {name: 'x.ttf', mimeType: 'font/ttf', buffer: Buffer.from('no font')}); await p.waitForFunction(() => /not a font/.test(document.getElementById('ownhint').textContent));
        const sys = spawnSync('fc-match', ['-f', '%{file}', 'DejaVu Sans:fontformat=TrueType']), file = sys.stdout?.toString();
        if (file && /\.ttf$/i.test(file)) {
            const set = Core.letterset(new Uint8Array(readFileSync(file)).buffer); assert(set.has(65) && set.has(0x7a) && !set.has(0xe000 + 4000), 'its letters are read');
            await p.setInputFiles('#own', file); await p.waitForFunction(() => document.querySelector('[data-id=own]')?.getAttribute('aria-pressed') === 'true'); await p.waitForTimeout(400);
            assert.equal(await p.innerText('#said'), ''); assert((await ink(p)).n > 1000);
        } else console.log('  no TrueType font here: a font of one\'s own was not tried');
        assert.deepEqual(p.errors, []);
    }, async () => {
        const old = {v: 1, address: '', work: {fields: {text: 'Dear Anna, from the old page', font: 'Kalam', size: '34', lead: '160', slant: '3', shake: '40', inkv: '45'}, ink: '#9B2C24', paper: 'grid', margin: false, seed: 77}};
        const p = await visit({}, `if (!localStorage['kept.text_to_handwriting']) localStorage['kept.text_to_handwriting'] = ${JSON.stringify(JSON.stringify(old))}`);
        assert.equal(await p.inputValue('#text'), 'Dear Anna, from the old page'); assert.deepEqual(await p.$$eval('[aria-pressed=true]', e => e.map(x => x.dataset.id)), ['Kalam', '#9b2c24', 'grid', await p.evaluate(() => /en-US/.test(navigator.language) ? 'Letter' : 'A4')]);
        assert.equal(await p.isChecked('#margin'), false); assert.equal(await p.inputValue('#lead'), '14');
        assert.deepEqual(p.errors, []);
    }, async () => {
        const p = await visit({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true});
        const at = await p.evaluate(() => ({top: document.getElementById('leaf').getBoundingClientRect().top, go: document.getElementById('pdf').getBoundingClientRect().bottom, wide: document.documentElement.scrollWidth}));
        assert(at.top < 400 && at.go <= 664 && at.wide <= 390, 'text, page and download on a phone\'s first screen: ' + JSON.stringify(at));
        await p.tap('#leaf'); await p.waitForTimeout(200); assert(await p.evaluate(() => document.getElementById('leaf').clientWidth > 700), 'a tap brings the page closer');
        assert.deepEqual(p.errors, []);
    }, async () => {
        const over = (a, b) => { const [r, s] = [a, b].map(q => document.querySelector(q).getBoundingClientRect()); return Math.min(r.right, s.right) > Math.max(r.left, s.left) && Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top); };
        const p = await visit(), meet = (a, b) => p.evaluate(([f, a, b]) => new Function('a', 'b', `return (${f})(a, b)`)(a, b), [over.toString(), a, b]);
        await p.waitForTimeout(500);
        for (const y of [0, 300, 9999]) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(150); for (const q of ['related-pages', 'aside', '.foot', '#opts', '#hand']) assert.equal(await meet('#stay', q), false, `the page lies over ${q} at ${y}`); }
        assert(await p.evaluate(() => document.getElementById('opts').getBoundingClientRect().bottom < document.querySelector('aside').getBoundingClientRect().top), 'the options stand above the footer');
        await p.setViewportSize({width: 740, height: 340}); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
        assert(await p.evaluate(() => { const r = document.getElementById('leaf').getBoundingClientRect(); return r.top < 120 && r.width > 280 && document.getElementById('text').getBoundingClientRect().bottom < 340; }), 'a phone held sideways shows text and page');
    }].map(f => f()));
    await browser.close(); server.close();
    console.log('  browser: ok');
}
console.log('text to handwriting: ok');
