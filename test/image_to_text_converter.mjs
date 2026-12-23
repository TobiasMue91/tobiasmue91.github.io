#!/usr/bin/env node
// Test suite for tools/image_to_text_converter.html (Image to Text Converter).
//
// The reading itself is Tesseract's. What this page adds is everything around it, and that is what is tested: the
// picture is made even, level and upright; long ones are cut only between lines; columns are read one after the
// other while receipts and tables keep their rows; no word is dropped silently; the marks on doubtful words follow
// every edit; and German read as English is noticed.
// `core` runs the DOM-free <script id="core"> in Node. `read` draws awkward pictures (sideways, tilted and in
// shadow, light on dark, tiny, columns, a table), puts them through the page in Chromium and compares the text;
// `page` goes through checking a word, a language noticed by itself, reading a part, clear and failure.
// `read` and `page` need Chromium and the engine from cdn.jsdelivr.net, and are skipped without a network.
//
//   node test/image_to_text_converter.mjs            # everything, about 25 s
//   node test/image_to_text_converter.mjs core

import {readFileSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'tools/image_to_text_converter.html'), 'utf8');
const Reader = vm.runInThisContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nReader');

let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// A page of "writing": rows of small blocks, turned by `deg`, on `paper` with `ink`
function writing(w, h, deg, paper, ink) {
    const g = new Uint8Array(w * h), a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const X = (x - w / 2) * c + (y - h / 2) * s + w / 2, Y = -(x - w / 2) * s + (y - h / 2) * c + h / 2;
        const row = Math.floor(Y / 40), at = X + (row * 29 + 400) % 83, cell = Math.floor(at / 12), on = X > w * .12 && X < w * .88 && Y > h * .1 && Y < h * .9 && Y % 40 < 16 && at % 12 < 7 && (cell * 7 + row * 3) % 6 > 0;
        g[y * w + x] = on ? ink(x, y) : paper(x, y);
    }
    return g;
}
// words from a sketch: every string is a line, its place in the string its place on paper; 10 wide a letter, 20 a row
const lines = rows => rows.map((r, i) => [...r.matchAll(/\S+/g)].map(m => ({text: m[0], conf: 95, x0: m.index * 10, x1: (m.index + m[0].length) * 10, y0: i * 20, y1: i * 20 + 13})));
const full = (rows, more = {}) => lines(rows).map((words, i) => ({words, part: 0, left: 0, right: Math.max(...rows.map(r => r.length)) * 10, x0: words[0].x0, x1: words.at(-1).x1, y0: words[0].y0, y1: words[0].y1, ...more}));

const SUITES = {
    core() {
        // light and shadow
        const shade = x => 235 - 170 * Math.min(1, Math.max(0, (x - 200) / 220));
        const even = Reader.flatten(writing(600, 500, 0, x => shade(x), x => shade(x) * .35), 600, 500);
        const plain = writing(600, 500, 0, () => 255, () => 0);
        let wrong = 0; for (let i = 0; i < even.length; i++) if (even[i] < 128 !== plain[i] < 128) wrong++;
        check(wrong / even.length < .01, 'writing half in shadow comes out black on white', `${(wrong / even.length * 100).toFixed(2)}% wrong`);
        const both = Reader.flatten(writing(600, 500, 0, (x, y) => y < 250 ? 245 : 30, (x, y) => y < 250 ? 20 : 230), 600, 500);
        let bad = 0; for (let y = 0; y < 500; y++) if (Math.abs(y - 250) > 14) for (let x = 0; x < 600; x++) if (both[y * 600 + x] < 128 !== plain[y * 600 + x] < 128) bad++;
        check(bad / both.length < .01, 'dark on light above, light on dark below: both read', `${(bad / both.length * 100).toFixed(2)}% wrong`);

        // tilt: what is reported, turned back, is level
        for (const d of [0, 2, -6, 11]) {
            const t = Reader.tilt(writing(800, 700, d, () => 255, () => 0), 800, 700);
            check(!t.turned && Math.abs(t.angle + d) < .5, `a tilt of ${d} degrees is found`, JSON.stringify(t));
        }
        check(Reader.tilt(writing(800, 700, 90, () => 255, () => 0), 800, 700).turned, 'a page on its side is noticed');
        check(!Reader.tilt(writing(300, 2400, 0, () => 255, () => 0), 300, 2400).turned, 'a long narrow page is not taken for one on its side');
        eq(Reader.tilt(new Uint8Array(400 * 300).fill(255), 400, 300).angle, 0, 'an empty picture has no tilt');
        const framed = writing(800, 700, 5, () => 255, () => 0);
        for (let x = 0; x < 800; x++) for (const y of [0, 1, 2, 3, 696, 697, 698, 699]) framed[y * 800 + x] = 0;
        check(Math.abs(Reader.tilt(framed, 800, 700).angle + 5) < .5, 'the straight edge of a photo does not hide the tilt of the writing');
        const tall = Reader.letters(plain, 600, 500);
        check(tall >= 14 && tall <= 17, 'the height of the letters', tall);

        // cuts
        const long = writing(300, 6000, 0, () => 255, () => 0), cut = Reader.cuts(long, 300, 6000, 1000);
        check(cut[0] === 0 && cut.at(-1) === 6000 && cut.every((c, i) => !i || c > cut[i - 1] && c - cut[i - 1] <= 1000), 'pieces cover the picture, none too tall', cut.join());
        check(cut.slice(1, -1).every(y => { for (let x = 0; x < 300; x++) if (long[y * 300 + x] < 128) return false; return true; }), 'no cut goes through a line');
        eq(Reader.cuts(new Uint8Array(10 * 5000), 10, 5000, 1000).at(-1), 5000, 'a picture without an empty row still ends');

        // columns or a table?
        const two = ['Birds that winter here are      Gardeners can help them by', 'finding more food in the        leaving some seed heads up', 'city than in the country        and by putting out water', 'and many stay all year.         when the ponds freeze.'];
        const c = Reader.columns(lines(two), 600);
        check(c && c.at > 260 && c.at < 330 && c.top === 0 && c.bottom === Infinity, 'two columns of prose', JSON.stringify(c));
        const headed = Reader.columns(lines(['A long headline that runs over both of the columns below', '', ...two].filter(Boolean)), 600);
        check(headed && headed.top > 10 && headed.top < 25, 'a headline over them stays out', JSON.stringify(headed));
        const big = lines(['City birds in winter', ...two]).map((l, i) => i ? l.map(a => ({...a, y0: a.y0 + 40, y1: a.y1 + 40})) : [['City', 0, 90], ['birds', 110, 200], ['in', 220, 260], ['winter', 330, 470]].map(([text, x0, x1]) => ({text, x0, x1, y0: 0, y1: 40})));
        const under = Reader.columns(big, 600);
        check(under && under.top > 40, 'a large headline is not cut where its words part', JSON.stringify(under));
        eq(Reader.columns(lines(['2 x Flat white with oat milk        7.80', '1 x Almond croissant and jam        3.20', '1 x Orange juice in a glass         4.50', '1 x Tap water with some ice         0.00']), 420), null, 'a receipt is not columns');
        eq(Reader.columns(lines(['31 Jul 2018 Balance forward        4987   36.07   99,914.15', '01 Aug 2018 Clearing cheque        4986   60.93   99,975.08', '01 Aug 2018 Clearing cheque        4982  800.04  100,775.12', '02 Aug 2018 Assisted deposit       4981  823.34  101,598.46']), 620), null, 'a bank statement is not columns');
        eq(Reader.columns(lines(['One plain paragraph of text that runs', 'over the full width of the page and has', 'no gap anywhere that would be wide', 'enough to be the space between columns']), 400), null, 'one paragraph is one column');
        eq(Reader.columns([], 400), null, 'nothing is no columns');

        // text
        const t = (rows, o) => Reader.compose(full(rows), o).text;
        eq(t(['Total EUR        15.50', 'Cash             20.00'], {tabs: true}), 'Total EUR\t15.50\nCash\t20.00', 'cells are parted by tabs, for a spreadsheet');
        eq(t(['Date    Text          No     Out      In     Balance', '1 Jul   Balance                              914.15', '2 Jul   Cheque        4987   36.07           878.08', '3 Jul   Deposit                      32.50   910.58'], {tabs: true}).split('\n').map(l => l.split('\t')),
            [['Date', 'Text', 'No', 'Out', 'In', 'Balance'], ['1 Jul', 'Balance', '', '', '', '914.15'], ['2 Jul', 'Cheque', '4987', '36.07', '', '878.08'], ['3 Jul', 'Deposit', '', '', '32.50', '910.58']], 'an empty cell stays empty, so amounts keep their column');
        eq(t(['The committee met on Tues-', 'day to talk about the new', 'roof.'], {join: true}), 'The committee met on Tuesday to talk about the new roof.', 'joined lines, a word cut in two mended');
        eq(t(['Gardeners can help by', 'leaving seed heads', 'standing. Fresh water', 'matters.'], {join: true}).split('\n').length, 1, 'ragged lines are one paragraph');
        eq(t(['2 x Flat white      7.80', '1 x Croissant       3.20', 'Total EUR          11.00'], {join: true}).split('\n').length, 3, 'rows of a receipt are never joined');
        eq(t(['The committee met on Tues-', 'day']), 'The committee met on Tues-\nday', 'as in the picture, nothing is mended');
        eq(t(['- bring the blue folder along', '- water all of the plants', '1. a third thing to do'], {join: true}).split('\n').length, 3, 'a list stays a list');
        const para = full(['First part of the text ends here.', 'Second one.']); para[1].y0 += 40; para[1].y1 += 40;
        eq(Reader.compose(para, {join: true}).text, 'First part of the text ends here.\n\nSecond one.', 'a gap makes a paragraph');
        eq(Reader.compose([], {}).text, '', 'no lines, no text');
        const made = Reader.compose(full(['The commit-', 'tee met on 14 March']), {join: true});
        check(made.spots.every(s => made.text.slice(s.start, s.end).replace('-', '') === s.word.text.replace('-', '')), 'every word is where its mark says');

        // stray signs go, words never
        const doubt = (words, confs) => { const l = full([words])[0]; l.words.forEach((w, i) => { w.conf = confs[i]; }); return Reader.tidy([...full(['A line that is read well enough']), l]).slice(1).map(q => q.words.map(w => w.text).join(' '))[0]; };
        eq(doubt('Spending rose    ~~ |', [95, 95, 20, 70]), 'Spending rose', 'the edge of the paper goes');
        eq(doubt('[10ve-Tea', [14]), '[10ve-Tea', 'a blurred word alone on its line stays, however unsure');
        eq(doubt('Seat 7', [95, 60]), 'Seat 7', 'a short unsure word right beside its line stays');
        eq(doubt('Room      204B', [90, 20]), 'Room 204B', 'four signs are not a stain');

        // marks follow the edits
        const text = 'one two three four', spots = [{start: 4, end: 7}, {start: 14, end: 18}];
        const after = now => Reader.follow(spots, text, now).map(s => now.slice(s.start, s.end));
        eq(after('one two threee four'), ['two', 'four'], 'an edit between'); eq(after('zero one two three four'), ['two', 'four'], 'text put in front');
        eq(after('one tw three four'), ['four'], 'an edited mark goes'); eq(after(''), [], 'everything deleted');

        // figures the engine is wrongly sure of
        const marked = (row, conf = 96) => { const c = Reader.compose(full([row]), {tabs: true}); c.spots.forEach(s => { s.conf = conf; }); return c.spots.filter(Reader.doubtful).map(s => s.word.text); };
        eq(marked('1 Orange juice, 0.3 1     4.50'), ['1'], 'a lone 1 behind a figure may be an l'); eq(marked('Room l2 costs 1O0 or 15.50'), ['l2', '1O0'], 'letters among figures');
        eq(marked('1 Flat white, 2 Teas, A4 paper and 14 March 2026'), [], 'ordinary figures are left alone'); eq(marked('~~ word', 20), ['word'], 'a sign is not a word');

        // languages
        const say = {deu: 'Bitte beachten Sie: Die StraRe zum Béacker ist wegen Bauarbeiten gesperrt und der Weg ist nicht frei.', fra: 'Le comité a décidé que les travaux sont pour la fin de année et ne sont pas dans le budget.', spa: 'El comité dice que las obras no están en el presupuesto y se pagan con los fondos del año.', eng: 'The committee said that the work is not in the budget and will be paid for by the city.', ita: 'Il comitato ha detto che la strada non è aperta per i lavori della città e questo è il motivo.'};
        for (const [k, v] of Object.entries(say)) eq(Reader.language(v), k, 'noticed: ' + k);
        for (const v of ['', '12 34 56', 'Harbour Café 2 Flat white 1 Almond croissant 1 Orange juice Total EUR Cash Change Table']) eq(Reader.language(v), null, 'not guessed: ' + v.slice(0, 20));
    },

    async browser(only) {
        let chromium;
        try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  (no Playwright: read and page skipped)'); return; }
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
        const srv = createServer((q, r) => { try { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])), b = readFileSync(f); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'text/plain'}); r.end(b); } catch (e) { r.writeHead(404); r.end(); } });
        await new Promise(r => srv.listen(0, r));
        const at = `http://localhost:${srv.address().port}`, browser = await chromium.launch(), errors = [], sent = [];
        const open = async (o = {}) => {
            const ctx = await browser.newContext({viewport: {width: 390, height: 780}, isMobile: true, hasTouch: true, locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], ...o}), p = await ctx.newPage();
            p.on('pageerror', e => errors.push(e.message));
            p.on('request', r => { if (r.method() !== 'GET' && !/^(data|blob):/.test(r.url())) sent.push(r.url()); });
            await p.goto(at + '/tools/image_to_text_converter.html'); return p;
        };
        const settled = p => p.waitForFunction(() => optical.page().name !== 'Example' && optical.pages().every(q => q.state === 'done' || q.state === 'bad'), null, {timeout: 45000});
        const out = p => p.locator('#out').inputValue(), note = p => p.textContent('#stateText');
        const give = async (p, ...files) => { await p.setInputFiles('#file', files.map(([name, buffer, mimeType = 'image/png']) => ({name, mimeType, buffer}))); await settled(p); };
        const flat = s => s.replace(/\s+/g, ' ').trim();
        const like = (want, got) => { const a = flat(want), b = flat(got); let p = Array.from({length: b.length + 1}, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return 100 * (1 - p[b.length] / a.length); };
        try {
            const first = await open(), net = await first.evaluate(() => fetch('https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/package.json').then(r => r.ok, () => false));
            if (!net) { console.log('  (the engine cannot be reached: read and page skipped)'); return; }
            // pictures drawn in the browser, handed to the page as files
            const easel = await browser.newPage();
            const shot = async (html, w, scale = 1) => { const p = await browser.newPage({viewport: {width: w, height: 100}, deviceScaleFactor: scale}); await p.setContent(`<style>body{margin:0;font-family:"Liberation Sans",Arial,sans-serif;background:#fff;color:#111}</style>${html}`); const b = await p.locator('body').screenshot(); await p.close(); return b; };
            const photo = async (png, deg, shadow) => Buffer.from(await easel.evaluate(async ([src, deg, shadow]) => {
                const i = new Image(); i.src = src; await i.decode();
                const a = deg * Math.PI / 180, w = i.width * 1.6, h = i.height * 1.6, c = document.createElement('canvas'), g = c.getContext('2d');
                c.width = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)) + 260; c.height = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) + 260;
                g.fillStyle = '#6b5a48'; g.fillRect(0, 0, c.width, c.height); g.translate(c.width / 2, c.height / 2); g.rotate(a); g.filter = 'blur(1px)'; g.drawImage(i, -w / 2, -h / 2, w, h); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none';
                if (shadow) { const l = g.createLinearGradient(0, 0, c.width, 0); l.addColorStop(.4, 'rgba(0,0,0,.1)'); l.addColorStop(.55, 'rgba(0,0,0,.7)'); g.fillStyle = l; g.fillRect(0, 0, c.width, c.height); }
                return c.toDataURL('image/jpeg', .85).split(',')[1];
            }, ['data:image/png;base64,' + png.toString('base64'), deg, shadow]), 'base64');
            const P = 'The committee met on Tuesday, 14 March 2023, to review the budget. Spending rose by 12.5% to $48,310, mostly on heating and repairs. Members agreed to postpone the new roof until spring.';
            const box = (text, size, more = '') => `<div style="padding:36px;font-size:${size}px;line-height:1.5;${more}">${text}</div>`;

            if (!only || only === 'read') {
                const clean = await shot(box(P, 24), 900), G = 'Bitte beachten Sie: Die Straße zum Bäcker ist wegen Bauarbeiten gesperrt. Fußgänger können den Weg über die Brücke nutzen.';
                const L = 'Birds that winter in the city find more food and warmer nights than those in open country. Many of them now stay all year.', R = 'Gardeners can help by leaving seed heads standing. Fresh water matters more than bread, which does harm.';
                const chat = Array.from({length: 60}, (_, i) => `Message ${i + 1}: the train leaves at ${7 + i % 5}:${10 + i % 50} today.`);
                const cases = [
                    ['on its side', await photo(clean, 90), P, 97], ['upside down', await photo(clean, 180), P, 97], ['tilted, half in shadow', await photo(clean, -5, true), P, 95],
                    ['tiny', await shot(box(P, 11), 420), P, 97], ['light on dark', await shot(box(P, 17, 'background:#1e1f22;color:#ddd'), 900), P, 98],
                    ['two columns', await shot(`<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">${box(L, 20)}${box(R, 20)}</div>`, 1000), L + ' ' + R, 97],
                    ['a screenshot 9,000 points long', await shot(chat.map(c => `<div style="padding:15px 20px;font-size:15px;border-bottom:1px solid #ddd">${c}</div>`).join(''), 390, 3), chat.join('\n'), 97],
                    ['German, on a German phone', await shot(box(G, 22), 900), G, 97, {locale: 'de-DE'}],
                ];
                await Promise.all([0, 1, 2].map(async n => { for (let i = n; i < cases.length; i += 3) {
                    const [name, buf, want, least, o] = cases[i], p = await open(o);
                    await give(p, ['a.png', buf]);
                    const got = await out(p), s = like(want, got);
                    check(s >= least, `read: ${name} (${s.toFixed(1)}%, wants ${least}%)`, got.slice(0, 200));
                    await p.context().close();
                } }));
                const p = await open(), example = await p.evaluate(async () => { const c = document.getElementById('pic'); return [optical.page().text, await fetch(document.documentElement.innerHTML.match(/data:image\/webp;base64,[\w+/=]+/)[0]).then(r => r.arrayBuffer()).then(b => [...new Uint8Array(b)])]; });
                await give(p, ['example.webp', Buffer.from(example[1]), 'image/webp']);
                check(like(example[0], await out(p)) > 94, 'the example shows what the page really reads in that picture', await out(p));
                await p.context().close();
            }

            if (!only || only === 'page') {
                const table = await shot(`<div style="padding:30px;font-size:22px;line-height:1.8;display:grid;grid-template-columns:2fr 1fr 1fr">${['Item', 'Count', 'Price', 'Blue paint', '12', '48.00', 'Wood screws', '250', '9.75', 'Masking tape', '3', '6.30'].map(x => `<span>${x}</span>`).join('')}</div>`, 800);
                await Promise.all([
                    (async () => {
                        const p = await open();
                        check(await p.isVisible('#check'), 'the example has a word to check');
                        await p.fill('#word', 'l'); await p.click('#ok');
                        check((await out(p)).includes('0.3 l\t4.50'), 'a 1 that was an l is put right', await out(p));
                        await p.fill('#word', 'Il0ve-Tea');
                        check((await out(p)).includes('password:\nIl0ve-Tea\nThank'), 'what is typed beside the picture goes into the text', await out(p));
                        await p.press('#word', 'Enter'); check(await p.isHidden('#check'), 'checked, and gone');
                        await p.check('#join'); check((await out(p)).includes('Il0ve-Tea'), 'joining the lines keeps the correction'); await p.uncheck('#join');
                        await p.reload(); await p.click('#drop'); check((await out(p)).includes('0.3\t4.50'), 'a stray sign can be removed', await out(p));
                        await p.click('#toast button'); check((await out(p)).includes('0.3 1\t4.50'), 'and put back', await out(p));
                        await p.context().close();
                    })(),
                    (async () => {
                        const p = await open();
                        await give(p, ['g.png', await shot(box('Bitte beachten Sie: Die Straße zum Bäcker ist wegen Bauarbeiten gesperrt. Für Rückfragen sind wir außer sonntags für Sie da.', 22), 900)]);
                        check(/looked like German/.test(await note(p)) && /Straße zum Bäcker/.test(await out(p)), 'German is noticed on an English phone and read as German', await note(p) + await out(p));
                        eq(await p.locator('#lang').inputValue(), 'eng', 'the language chosen stays as it was');
                        await p.click('#stateDo'); await p.waitForTimeout(100); await settled(p);
                        check(!/Straße/.test(await out(p)), 'and as English again, if one insists', await out(p));
                        const scrawl = await easel.evaluate(() => { const c = document.createElement('canvas'); c.width = 700; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 700, 400); g.lineWidth = 6; let s = 5; const r = () => (s = s * 48271 % 2147483647) / 2147483647; for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(r() * 700, r() * 400); g.bezierCurveTo(r() * 700, r() * 400, r() * 700, r() * 400, r() * 700, r() * 400); g.stroke(); } return c.toDataURL().split(',')[1]; });
                        await give(p, ['scrawl.png', Buffer.from(scrawl, 'base64')]);
                        eq(await out(p), '', 'a scrawl is not handed out as text'); check(/No (print|text)/.test(await note(p)), 'it says so', await note(p));
                        await p.context().close();
                    })(),
                    (async () => {
                        const p = await open({viewport: {width: 1280, height: 800}, isMobile: false, hasTouch: false});
                        await give(p, ['t.png', table]); await p.waitForTimeout(400);
                        eq((await out(p)).trim(), 'Item\tCount\tPrice\nBlue paint\t12\t48.00\nWood screws\t250\t9.75\nMasking tape\t3\t6.30', 'a table keeps rows and cells');
                        await p.click('#copy'); check((await p.evaluate(() => navigator.clipboard.readText())).includes('Wood screws\t250\t9.75'), 'copied with its tabs');
                        await p.evaluate(() => { const o = document.getElementById('out'), i = o.value.indexOf('Blue paint'); o.focus(); o.setSelectionRange(i, i + 10); });
                        await p.waitForTimeout(100); eq(await p.textContent('#copy'), 'Copy selection', 'a selection is offered'); await p.click('#copy');
                        eq(await p.evaluate(() => navigator.clipboard.readText()), 'Blue paint', 'and only that is copied');
                        await p.click('#part'); const r = await p.locator('#over').boundingBox();
                        await p.mouse.move(r.x + 5, r.y + r.height * .3); await p.mouse.down(); await p.mouse.move(r.x + r.width * .45, r.y + r.height * .7, {steps: 3}); await p.mouse.up();
                        await p.waitForTimeout(100); await settled(p); eq((await out(p)).trim(), 'Blue paint\nWood screws', 'only the framed part');
                        await p.click('#part'); await p.waitForTimeout(100); check(/Masking tape\t3/.test(await out(p)), 'and the whole again', await out(p));
                        await p.locator('#out').press('Control+End'); await p.keyboard.type(' mine');
                        await p.selectOption('#lang', 'fra'); await p.waitForTimeout(100); await settled(p); await p.click('#toast button');
                        check(/ mine$/.test(await out(p)), 'text changed by hand can be fetched back after reading again', await out(p));
                        await p.context().close();
                    })(),
                    (async () => {
                        const p = await open(); await p.route('**/npm/tesseract*/**', r => r.abort());
                        await give(p, ['t.png', table]); check(/online/.test(await note(p)), 'no engine: says so', await note(p));
                        await p.unroute('**/npm/tesseract*/**'); await p.click('#stateDo'); await p.waitForTimeout(100); await settled(p);
                        check(/Masking/.test(await out(p)), 'and reads it once it is there', await out(p));
                        await give(p, ['no.png', Buffer.from('nope')]); check(/could not be opened/.test(await note(p)), 'a broken file is called that', await note(p));
                        eq(await p.evaluate(() => optical.pages().length), 2, 'and the page before is still there');
                        await p.click('#strip .link'); eq(await p.evaluate(() => optical.page().name), 'Example', 'cleared');
                        await p.click('#toast button'); eq(await p.evaluate(() => optical.pages().length), 2, 'and brought back');
                        await p.context().close();
                    })(),
                ]);
            }
            eq(errors, [], 'no errors'); eq(sent, [], 'no request carries anything away');
        } finally { await browser.close(); srv.close(); }
    },
};

const want = process.argv.slice(2);
for (const w of want) if (!['core', 'read', 'page'].includes(w)) { console.log('Suites: core, read, page'); process.exit(2); }
if (!want.length || want.includes('core')) SUITES.core();
if (!want.length || want.some(w => w !== 'core')) await SUITES.browser(want.includes('read') && !want.includes('page') ? 'read' : want.includes('page') && !want.includes('read') ? 'page' : '');
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
