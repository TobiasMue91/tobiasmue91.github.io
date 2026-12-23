#!/usr/bin/env node
// Test suite for tools/invisible_character_inspector.html.
//
// Promises: "Clean" never harms a text. Emoji, flags and the spelling of other languages come out as they went in, and
// are not called hidden; what does not belong where it stands is still found, named and taken out, hidden messages
// included. The cleaned text always agrees with the verdict on screen, cleaning twice changes nothing more, old text
// files are read with their accents, and "Copied" is only said when it is true.
//
//   node test/invisible_character_inspector.mjs            # everything, about 10 s
//   node test/invisible_character_inspector.mjs cases page # named suites; `page` needs Playwright's Chromium (own server)
//
// Suites: languages (names and dates in 58 languages, from Node's own locale data), emoji (those of the Emoji Search page), cases, page.
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/invisible_character_inspector.html', HTML = readFileSync(join(ROOT, PAGE), 'utf8');
const Core = vm.runInThisContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nCore');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; if (fail < 25) console.log('  FAIL  ' + what); } };
const DEFAULTS = Object.fromEntries(Core.CLEAN_OPTS.map(o => [o.id, !['typo', 'nfc', 'strict'].includes(o.id)]));
const clean = (s, more) => Core.clean(Core.analyze(s).items, {...DEFAULTS, ...more}).text;
const tags = s => [...s].map(c => String.fromCodePoint(0xE0000 + c.charCodeAt(0))).join('');
const selectors = s => [...Buffer.from(s)].map(b => String.fromCodePoint(b < 16 ? 0xFE00 + b : 0xE0100 + b - 16)).join('');
const bits = s => [...s].map(c => c.charCodeAt(0).toString(2).padStart(8, '0')).join('').replace(/0/g, '\u200b').replace(/1/g, '\u200c');
const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', FLAG = '\u{1F3F4}' + tags('gbeng') + '\u{E007F}';

const SUITES = {
    languages() {
        // Fancy spaces and hyphens are meant to become plain ones; a joiner or a space without width at the edge of a name is a slip in the data.
        const plain = s => s.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u2010\u2011]/g, '-').replace(/^[\u200b-\u200d]+|[\u200b-\u200d]+$/gm, '');
        for (const l of 'ar arz fa ur ps ckb he yi hi mr ne bn as pa gu or ta te kn ml si km my th lo bo ru uk bg sr mk be kk ky mn el tr az uz de fr es pl cs hu vi pt sv is ja zh zh-Hant ko hy ka am ti en'.split(' ')) {
            const names = new Set(), of = type => new Intl.DisplayNames(l, {type, fallback: 'none'}), lands = of('region'), tongues = of('language');
            for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
                const c = String.fromCharCode(a, b);
                for (const [d, x] of [[lands, c], [tongues, c.toLowerCase()]]) { const n = d.of(x); if (n) names.add(n); }
            }
            for (let m = 0; m < 12; m++) for (const dateStyle of ['full', 'medium']) names.add(new Intl.DateTimeFormat(l, {dateStyle, timeStyle: 'short', timeZone: 'UTC'}).format(Date.UTC(2026, m, m + 9, 15, 4)));
            const harmed = [...names].filter(n => plain(clean(n)) !== plain(n));
            ok(names.size > 40 && !harmed.length, `${l}: ${harmed.length} of ${names.size} names harmed, ${harmed.slice(0, 3).map(n => `${n} > ${clean(n)}`)}`);
            const all = [...names].join('\n'), a = Core.analyze(all);
            ok(plain(clean(all)) === plain(all) && !a.stats.mixedWords, `${l}: all of it as one text`);
            ok(!a.payloads.length, `${l}: no message seen in it`);
        }
    },
    emoji() {
        const all = [...new Set([...new Intl.Segmenter('en').segment(readFileSync(join(ROOT, 'tools/emoji_search.html'), 'utf8'))].map(s => s.segment))].filter(s => /^\p{RGI_Emoji}$/v.test(s));
        const more = [FAMILY, FLAG, '\u{1F3F4}\u200D\u2620\uFE0F', '\u2764\uFE0F\u200D\u{1F525}', '1\uFE0F\u20E3', '#\uFE0F\u20E3', '\u{1F441}\uFE0F\u200D\u{1F5E8}\uFE0F', '\u{1F9D1}\u{1F3FB}\u200D\u{1F91D}\u200D\u{1F9D1}\u{1F3FF}', '\u270C\u{1F3FD}', '\u2714\uFE0E', '\u{1F1E9}\u{1F1EA}'];
        ok(all.length > 300, `the emoji list is there (${all.length})`);
        for (const e of [...all, ...more]) {
            const s = `a${e}b ${e}${e}`, a = Core.analyze(s);
            ok(clean(s) === s && !a.stats.hidden && !a.stats.suspect && !a.payloads.length, `${e} stays whole and is not called hidden`);
        }
    },
    cases() {
        const same = null;
        for (const [text, want, what] of [
            ['\u0440\u0430ypal.com', 'paypal.com', 'Cyrillic in a domain'], ['p\u200b\u0430ypal', 'paypal', 'both tricks in one word'], ['p\u03b1ypal', 'paypal', 'Greek in a word'],
            ['\u0430 single letter here', 'a single letter here', 'a lone Cyrillic a in English'], ['log in to \u0441\u043e\u0441\u0430.com now', 'log in to coca.com now', 'a domain of lookalikes only'],
            ['C\u0442\u043e\u043b \u0441\u0442\u043e\u0438\u0442', '\u0421\u0442\u043e\u043b \u0441\u0442\u043e\u0438\u0442', 'a Latin C in Russian becomes Russian'],
            ['T\u03bf \u03bd\u03b5\u03c1\u03cc', '\u03a4\u03bf \u03bd\u03b5\u03c1\u03cc', 'a Latin T in a short Greek word'],
            ['Купить SMSка и IT-шник', same, 'Latin abbreviations in Russian'], ['The word сахар (сахарный) means sugar', same, 'Russian quoted in English'],
            ['TNFα and αSyn, α = 3', same, 'alpha as a symbol'], ['1920×1080, 3 × 4', same, 'multiplication'], ['e×ample', 'example', 'a times sign as an x'], ['1⁄2 cup', same, 'a fraction'], ['http:∕∕a.io', 'http://a.io', 'false slashes'],
            ['kapı ılık', same, 'Turkish without other Turkish letters'], ['paypaı.com', 'paypai.com', 'a dotless i in an address'], ['STRAẞE', same, 'a capital sharp s'], ['п\u02bcять', same, 'a Ukrainian apostrophe'], ['env\u01c3=1', 'env!=1', 'a click letter as an exclamation mark'],
            ['می\u200c\u200cخواهم', 'می\u200cخواهم', 'a joiner typed twice'], ['1445 ه\u200d', same, 'the Hijri sign'], ['PDF\u200cها', same, 'a Persian ending on a Latin word'], ['x\u200dy', 'xy', 'a joiner between Latin letters'], ['می\u200c\u200d\u200c\u200d\u200c\u200cخ', 'میخ', 'a run of joiners is no spelling'],
            ['שלום\u200f! abc', same, 'a direction mark that has work to do'], ['של\u200fום', 'שלום', 'one that has none'], ['\u2067שלום\u2069 abc', same, 'a closed isolate'], ['\u2067שלום abc', 'שלום abc', 'an open one'], ['שלום \u202eabc\u202c', 'שלום abc', 'an override, in Hebrew too'],
            ['if (a != "user\u202e \u2066// admin\u2069 \u2066")', 'if (a != "user // admin ")', 'Trojan Source'], ['a\u200e\u200fb', 'ab', 'marks in Latin text'],
            ['one\u2028two\u0085x', 'one\ntwo\nx', 'odd line breaks part the lines still'], ['你好，世界！　东京ＡＢＣ', same, 'Chinese punctuation'], ['ｐａｙｐａｌ！', 'paypal!', 'fullwidth Latin'], ['葛\u{E0100}城', same, 'a variant of a name'], ['葛\u{E0100}\u{E0101}\u{E0102}城', '葛城', 'a run of selectors'],
            ['admin\u3164!', 'admin!', 'a filler in a name'], ['co\u00adoperate', 'cooperate', 'a soft hyphen'], ['\ufeffid;x', 'id;x', 'a byte order mark'], ['non\u2011breaking', 'non-breaking', 'a non-breaking hyphen'], ['a\ufe0fb 1\ufe0f2', 'ab 12', 'selectors with nothing to select'],
            ['\u{1F600}\u200d\u200d\u{1F600}', '\u{1F600}\u{1F600}', 'two joiners between emoji'], ['', '', 'nothing'],
        ]) {
            const got = clean(text), w = want ?? text, a = Core.analyze(text);
            ok(got === w, `${what}: ${JSON.stringify(got)}, wanted ${JSON.stringify(w)}`);
            ok(clean(got) === got, `${what}: a second clean changes nothing`);
            ok((a.stats.hidden + a.stats.suspect > 0) === (got !== text), `${what}: the verdict agrees with the clean-up`);
        }
        for (const [text, said] of [['Hi' + tags('do evil') + '.', 'do evil'], ['\u{1F3F4}' + tags('do evil') + '\u{E007F}', 'do evil'], ['\u{1F600}' + selectors('secret'), 'secret'], ['ok' + bits('run#4812') + ' go', 'run#4812']]) {
            const a = Core.analyze(text);
            ok(a.payloads.some(p => p.body === said) && a.stats.hidden >= said.length, `a message is read and counted as hidden: ${said}`);
            ok(!/[\u200b-\u200d\ufe00-\ufe0f\u{E0000}-\u{E01EF}]/u.test(clean(text)), `and cleaned away: ${said}`);
        }
        ok(clean(FAMILY + ' می\u200cخ', {strict: true}) === '\u{1F468}\u{1F469}\u{1F467} میخ', 'strict takes the ones that belong there as well');
        ok(!Core.analyze('בְּרֵאשִׁ֖ית').stats.suspect && Core.analyze('Z\u0300\u0301\u0302\u0303x').stats.maxStack === 4, 'Hebrew vowel signs are no stack, piled-up accents are');
        const big = `Привет ${FAMILY} می\u200cخواهم paypal\n`.repeat(6000), t = performance.now(); clean(big);
        ok(performance.now() - t < 5000, `200,000 characters in ${Math.round(performance.now() - t)} ms`);
    },
    async page() {
        const {chromium} = createRequire(import.meta.url)('playwright');
        const server = createServer((q, r) => {
            const f = join(ROOT, decodeURIComponent(q.url.split('?')[0]));
            if (!existsSync(f) || statSync(f).isDirectory()) return r.writeHead(404).end();
            r.writeHead(200, {'content-type': {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'}[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
        });
        await new Promise(go => server.listen(0, '127.0.0.1', go));
        const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
        const context = await browser.newContext({viewport: {width: 390, height: 664}, permissions: ['clipboard-read', 'clipboard-write']}), page = await context.newPage(), errors = [];
        await context.route(u => u.hostname !== '127.0.0.1', r => r.abort());
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(base + PAGE);
        const text = s => page.locator(s).innerText(), copied = () => page.evaluate(() => navigator.clipboard.readText());
        ok(!await page.isVisible('#act'), 'nothing to copy before there is a text');
        await page.fill('#input', `A ${FAMILY} re\u200bmember`);
        ok(/^1 hidden/.test(await text('#verdict')) && /2 invisible characters are part of/.test(await text('#verdict')), 'one found, two named as belonging: ' + await text('#verdict'));
        ok((await text('#reveal')).includes(FAMILY), 'the emoji is whole in the revealed text');
        await page.click('#copyTop');
        ok(await copied() === `A ${FAMILY} remember` && await text('#copyTop') === 'Copied', 'the button under the verdict copies the cleaned text');
        await page.fill('#input', 'Привет, ' + FAMILY);
        ok(/^No unwanted hidden/.test(await text('#verdict')) && !await page.isVisible('#act'), 'nothing offered where nothing is wrong');
        await page.fill('#input', 'Sign in at \u0440\u0430ypal.com');
        ok(/1 faked word/.test(await text('#verdict')) && (await text('#verdict')).includes('\u201C\u0440\u0430ypal\u201D'), 'the verdict names the faked word');
        await page.fill('#input', 'Привет, ' + FAMILY);
        const file = (name, buffer) => page.setInputFiles('#file', {name, mimeType: 'text/plain', buffer});
        const T = 'J\u00f6rg;K\u00f6ln\n', input = () => page.inputValue('#input');
        await file('old.csv', Buffer.from(T, 'latin1')); await page.waitForFunction(() => srcNote.textContent === 'old.csv');
        ok(await input() === T, 'a Windows file keeps its accents');
        await page.click('#undoBtn');
        ok(await input() === 'Привет, ' + FAMILY, 'the text a file replaced comes back');
        await file('old.csv', Buffer.from('x\u00ady', 'latin1')); await page.waitForFunction(() => input.value.length === 3); await page.click('[data-pane=clean]'); await page.click('#applyClean');
        ok(await input() === 'xy', 'the cleaned text goes back to the input');
        await page.click('#undoBtn'); await page.click('#undoBtn');
        ok(await input() === 'Привет, ' + FAMILY, 'and two steps back is the text from before the file');
        await file('wide.txt', Buffer.concat([Buffer.from([255, 254]), Buffer.from(T, 'utf16le')])); await page.waitForFunction(() => srcNote.textContent === 'wide.txt');
        ok(await input() === T, 'a UTF-16 file is read');
        await file('bom.txt', Buffer.from('\ufeff' + T)); await page.waitForFunction(() => srcNote.textContent === 'bom.txt');
        ok(/^1 hidden/.test(await text('#verdict')), 'the byte order mark of a file is found');
        await file('pic.png', Buffer.from([137, 80, 78, 71, 0, 0, 0, 1])); await page.waitForFunction(() => /not a text file/.test(srcNote.textContent));
        ok(await input() === '\ufeff' + T, 'a picture replaces nothing');
        await file('long.txt', Buffer.from('ab\u200b '.repeat(75000))); await page.waitForFunction(() => srcNote.textContent === 'long.txt', null, {timeout: 20000});
        ok((await page.inputValue('#cleanOut')).length === 225000, 'a long file is cleaned to its end');
        await page.fill('#input', 'a\u200bb');
        await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); document.execCommand = () => false; });
        await page.click('#copyTop'); await page.waitForTimeout(100);
        ok(!/^Copied/.test(await text('#copyTop')), 'it does not say "Copied" when the browser refused');
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out on a phone');
        ok(!errors.length, 'no errors: ' + errors.join());
        await browser.close(); server.close();
    },
};
const names = process.argv.slice(2);
for (const n of names) if (!SUITES[n]) { console.log(`no suite ${n}; there are ${Object.keys(SUITES).join(', ')}`); process.exit(1); }
for (const [n, run] of Object.entries(SUITES)) if (!names.length || names.includes(n)) { const f = fail; await run(); console.log(`${fail === f ? 'ok  ' : 'FAIL'}  ${n}`); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
