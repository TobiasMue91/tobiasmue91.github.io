#!/usr/bin/env node
// Test suite for tools/password_generator.html (Password Generator).
//
// Runs the page's DOM-free <script id="core"> in Node, then the page itself in Chromium. The page promises that every
// password its settings allow is equally likely, and prints how long one would last; both are checked against brute
// force over small cases, not against the page. The word list must be EFF's published one, byte for byte (SHA-256 of
// https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt), and prefix-free, or "no separator" would lose entropy.
//
//   node test/password_generator.mjs               # everything
//   node test/password_generator.mjs parse count   # named suites only
//
// Suites: random, count, generate, words, pin, parse, wording, saves, page (Chromium; skipped without playwright).

import {readFileSync} from 'fs';
import {createServer} from 'http';
import {createHash, webcrypto} from 'crypto';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const suite = async (name, f) => { if (picked.length && !picked.includes(name)) return; console.log(`\n=== ${name} ===`); await f(); };

const html = readFileSync(join(ROOT, 'tools/password_generator.html'), 'utf8');
const ctx = {module: {exports: {}}, Intl};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const P = ctx.module.exports;
const WORDS = html.match(/var WORDS = '([^']+)'/)[1].split(' ');
const below = P.maker(b => webcrypto.getRandomValues(b));
const opt = o => ({...P.DEFAULTS, ...o});
const gen = o => P.generate(opt(o), below, WORDS);

await suite('random', () => {
    // 2^32 % 10 = 6, so the last six values must be thrown away, not folded onto 0..5.
    const feed = [4294967295, 4294967290, 4294967289, 7];
    const b = P.maker(buf => { for (let i = 0; i < buf.length; i++) buf[i] = feed[i % feed.length]; });
    eq([b(10), b(10)], [9, 7], 'values past the last full multiple are redrawn');
    const one = P.maker(buf => buf.fill(4294967295));
    eq(one(4294967296), 4294967295, 'a full 32-bit range needs no rejection');
    eq(one(1), 0, 'one choice');
    for (const n of [0, -1, NaN, 4294967297]) { let threw = false; try { below(n); } catch { threw = true; } check(threw, `below(${n}) refuses`); }
    const N = 760000, k = 76, c = Array(k).fill(0);
    for (let i = 0; i < N; i++) c[below(k)]++;
    const chi = c.reduce((s, x) => s + (x - N / k) ** 2 / (N / k), 0);
    check(chi < 75 + 6 * Math.sqrt(150), 'even spread over 76 characters', `chi-square ${chi}`);
    check(!html.replace(/\/\/.*/g, '').includes('Math.random'), 'no Math.random in the page');
});

await suite('count', () => {
    const brute = (sizes, len, each) => {
        const kind = sizes.flatMap((s, i) => Array(s).fill(1 << i)), full = (1 << sizes.length) - 1;
        let n = 0; const go = (d, has) => { if (d === len) { if (!each || has === full) n++; return; } for (const x of kind) go(d + 1, has | x); };
        go(0, 0); return n;
    };
    for (const [s, l] of [[[2, 3], 4], [[1, 2, 3], 5], [[2, 2, 2, 1], 5], [[1, 1, 1, 1], 4], [[3], 4]])
        for (const each of [true, false]) eq(Number(P.countChars(s, l, each)), brute(s, l, each), `sizes ${s}, length ${l}, each ${each}`);
    eq(P.log2big(2n ** 900n), 900, 'log2 of a number past double range');
    check(Math.abs(P.bits(opt({len: 20, each: false}), 1) - 20 * Math.log2(76)) < 1e-9, '76 characters, 20 long');
    check(P.bits(opt({len: 8}), 1) < 8 * Math.log2(76), 'requiring each kind costs a little');
    eq(P.bits(opt({upper: false, lower: false, digits: false, custom: '!!!!!!'}), 1), 0, 'one repeated symbol is worth nothing');
    eq(P.groups(opt({custom: 'abc!'}))[3], ['!'], 'a character already in play is not counted twice');
    check(Math.abs(P.bits(opt({mode: 'words', words: 6, num: false}), 7776) - 77.5488) < 1e-3, 'six EFF words: 77.5 bits, as EFF states');
});

await suite('generate', () => {
    for (let i = 0; i < 400; i++) {
        const t = gen({len: 4}).text;
        check(t.length === 4 && /[a-z]/.test(t) && /[A-Z]/.test(t) && /\d/.test(t) && /[^A-Za-z0-9]/.test(t), 'four characters, one of each', t);
    }
    // Every allowed password equally likely: {a,b} letters via custom, digits off. 2 kinds, length 4 would skew under place-then-fill.
    const seen = {}; const N = 42000;
    const o = {len: 4, upper: false, lower: false, digits: true, custom: '!', symbols: true};
    for (let i = 0; i < N; i++) { const t = gen(o).text.replace(/\d/g, 'd'); seen[t] = (seen[t] || 0) + 1; }
    const total = 11 ** 4 - 10 ** 4 - 1; let chi = 0;
    for (let m = 1; m < 15; m++) { const pat = [0, 1, 2, 3].map(i => m >> i & 1 ? 'd' : '!').join(''); const want = N * 10 ** (pat.split('d').length - 1) / total; chi += ((seen[pat] || 0) - want) ** 2 / want; }
    check(chi < 13 + 6 * Math.sqrt(26), 'no allowed password is favoured', `chi-square ${chi}`);
    for (let i = 0; i < 200; i++) check(!/[0Oo1lI|]/.test(gen({alike: true, custom: P.EVERY}).text), 'no look-alikes');
    eq(gen({lower: false, upper: false, digits: false, symbols: false}).error, 'empty', 'nothing ticked is an error');
    eq(gen({lower: false, upper: false, digits: false, custom: '0O|', alike: true}).error, 'empty', 'nothing left is an error, never "undefined"');
    const e = gen({lower: false, upper: false, digits: false, custom: '😀👨‍👩‍👧é', len: 12});
    eq(e.parts.length, 12, 'emoji count as one character'); check(!/\ufffd/.test(Buffer.from(e.text).toString()), 'emoji are never split');
    eq(gen({len: 128}).text.length, 128, 'longest');
});

await suite('words', () => {
    let n = 0; const dice = []; for (let i = 0; i < 7776; i++) dice.push(i.toString(6).padStart(5, '0').replace(/\d/g, d => +d + 1));
    const file = WORDS.map((w, i) => `${dice[i]}\t${w}\n`).join('');
    eq(createHash('sha256').update(file).digest('hex'), 'addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e', "EFF's published list, byte for byte");
    const set = new Set(WORDS); for (const w of WORDS) for (let i = 1; i < w.length; i++) if (set.has(w.slice(0, i))) n++;
    eq(n, 0, 'no word begins another');
    for (const sep of P.SEPS) {
        const r = gen({mode: 'words', words: 4, sep});
        check(r.text === r.parts.join(sep) && r.parts.length === 5 && /^\d{1,2}$/.test(r.parts[4]) && /^[A-Z]/.test(r.parts[0]), `separator "${sep}"`, r.text);
    }
    check(/^[a-z-]+( [a-z-]+){2}$/.test(gen({mode: 'words', words: 3, sep: ' ', caps: false, num: false}).text), 'plain lowercase words');
});

await suite('pin', () => {
    for (const n of [3, 4, 5, 6]) { let c = 0; for (let i = 0; i < 10 ** n; i++) if (!P.easyPin(String(i).padStart(n, '0'))) c++; eq(P.countPins(n, true), c, `${n}-digit PINs left, counted one by one`); }
    eq(P.countPins(4, false), 10000, 'all of them');
    for (const p of ['0000', '1234', '4321', '7890', '1212', '1987', '2024', '123123']) check(P.easyPin(p), `${p} is easy`);
    for (const p of ['1357', '1235', '9021', '482913']) check(!P.easyPin(p), `${p} is not`);
    let zero = false; for (let i = 0; i < 300; i++) { const t = gen({mode: 'pin'}).text; check(/^\d{6}$/.test(t) && !P.easyPin(t), 'six digits', t); zero ||= t[0] === '0'; }
    check(zero, 'a PIN may start with 0');
});

await suite('parse', () => {
    const s = (t, want) => eq(P.parseSymbols(t).join(''), want, `symbols from ${JSON.stringify(t)}`);
    s('!@#$', '!@#$'); s(' ! @ # $ ', '!@#$'); s('!, @, #, $', '!@#$'); s('!,@,#,$', '!@#$'); s('!@#,$', '!@#,$'); s('one of: !@#$%', '!@#$%');
    s('!, @ and #', '!@#'); s('8-14 characters, and one of these: !, $, % or #. No other special characters.', '!$%#'); s('!!@@', '!@'); s('', ''); s('   ', ''); s('abcdef', 'abcdef'); s('!a1', '!'); s('€§', '€§'); s('\ud83d!', '!'); s('👨‍👩‍👧!', '👨‍👩‍👧!'); s(',', ','); s(null, '');
    s(P.EVERY, P.EVERY); s(P.COMMON, P.COMMON); eq(P.EVERY.length, 32, '32 ASCII symbols');
    const old = '!@#$%^&*()-_=+[]{}|;:,.<>?/'; s(old, old);
    const n = (t, want) => eq(P.parseCount(t, [4, 128]), want, `number from ${JSON.stringify(t)}`);
    n('16', 16); n(' 16 ', 16); n('16 characters', 16); n('8-16', 16); n('8 to 16', 16); n('12,4', 12); n('12.5', 13); n('', null); n('abc', null); n('3', null); n('0', null); n('-16', null); n('129', null); n('9'.repeat(400), null); n(null, null);
});

await suite('wording', () => {
    const d = (b, want) => eq(P.duration(b), want, `${b} bits`);
    const at = s => Math.log2(s * 2 * P.GUESSES), Y = 31557600;
    d(0, 'under a second'); d(at(1.01), 'about 1 second'); d(at(59.7), 'about 1 minute'); d(at(3599), 'about 1 hour'); d(at(86399), 'about 1 day');
    d(at(200 * 86400), 'about 200 days'); d(at(Y), 'about 1 year'); d(at(100 * Y), 'about 100 years'); d(at(1234 * Y), 'about 1,200 years');
    d(at(999600 * Y), 'about 1 million years'); d(at(1.5e9 * Y), 'about 1,500 million years'); d(at(3e9 * Y), 'billions of years'); d(1200, 'billions of years');
    for (let b = 1; b < 300; b++) check(!/NaN|undefined|e\+| 0 /.test(P.duration(b)), `readable at ${b}`);
    eq([59.9, 60, 70, 80].map(b => P.verdict(b)[0]), ['Weak', 'Fair', 'Strong', 'Very strong'], 'verdict steps');
});

await suite('saves', () => {
    for (const bad of [null, 1, 'x', [], {len: 1e9, mode: 'z', sep: '//', lower: 'yes', custom: 5, words: 5.5}]) eq(P.clean(bad), P.DEFAULTS, `nonsense ${JSON.stringify(bad)}`);
    eq(P.clean({len: 12, sep: '', mode: 'words', extra: 1}), {...P.DEFAULTS, len: 12, sep: '', mode: 'words'}, 'good fields survive');
});

await suite('page', async () => {
    let chromium; try { ({chromium} = await import('playwright')); } catch { try { ({chromium} = (await import('module')).createRequire(import.meta.url)('playwright')); } catch { console.log('  skipped: playwright not installed'); return; } }
    const server = createServer((q, r) => { try { const p = new URL(q.url, 'http://x').pathname; r.setHeader('content-type', p.endsWith('.js') ? 'text/javascript' : p.endsWith('.svg') ? 'image/svg+xml' : 'text/html'); r.end(readFileSync(join(ROOT, p))); } catch { r.statusCode = 404; r.end(); } });
    await new Promise(r => server.listen(0, r));
    const url = `http://localhost:${server.address().port}/tools/password_generator.html`;
    const b = await chromium.launch();
    try {
        const c = await b.newContext({viewport: {width: 360, height: 740}, permissions: ['clipboard-read', 'clipboard-write']}), p = await c.newPage(), errors = [], asked = [];
        p.on('pageerror', e => errors.push(String(e))); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('request', r => { if (!r.url().startsWith('data:')) asked.push(r.url()); });
        await p.goto(url);
        const text = () => p.locator('#pw').evaluate(e => e.textContent), clip = () => p.evaluate(() => navigator.clipboard.readText());
        const top = () => p.locator('#range').evaluate(e => e.getBoundingClientRect().top + scrollY);
        const first = await text(), y = await top();
        eq(first.length, 20, 'a password is there on arrival');
        await p.click('#copy'); await p.waitForFunction(() => /Copied/.test(document.querySelector('#copy').textContent)); eq(await clip(), first, 'copy gives exactly the password');
        await p.fill('#num', '128'); eq((await text()).length, 128, 'longest');
        check(await p.locator('.pw').evaluate(e => e.scrollHeight <= e.clientHeight + 1), '128 characters fit the slip on a phone'); check(Math.abs(await top() - y) < .5, 'the slider did not move');
        check(await p.locator('#old').evaluate((e, t) => e.textContent.includes(t), first), 'the copied one is kept');
        const last = await text(); await p.fill('#num', '3'); await p.locator('#num').blur();
        eq(await text(), last, 'a bad length keeps the password'); check(await p.locator('#numnote.err').count() === 1, 'and says so at the field');
        await p.fill('#num', '12'); eq(await p.locator('#numnote.err').count(), 0, 'the error clears');
        for (const k of ['upper', 'lower', 'digits', 'symbols']) await p.uncheck(`[data-k=${k}]`);
        check(await p.locator('#setnote.err').count() === 1 && (await text()).length === 12, 'nothing ticked: error, last password kept');
        check(await p.isDisabled('#new') && await p.isEnabled('#copy') && /Not updated/.test(await p.textContent('#say')) && await p.textContent('#copy') === 'Copy last one', 'the slip says it has not followed the settings');
        await p.fill('#custom', '!, @, #'); check(/^[!@#]{12}$/.test(await text()), 'typing symbols ticks Symbols'); eq(await p.textContent('#setnote'), 'Only these 3: ! @ #', 'and says what it read'); check(await p.isEnabled('#new') && /never sent/.test(await p.textContent('#say')) && await p.textContent('#copy') === 'Copy password', 'the slip recovers');
        await p.locator('#num').focus(); await p.click('#custom'); await p.keyboard.type('$%'); eq(await p.inputValue('#custom'), '$%', 'tapping the symbols box and typing replaces what was in it');
        await p.click('text=Words'); await p.click('text=space'); const w = await text();
        check(/^[A-Z][a-z-]+( [A-Z][a-z-]+){4} \d{1,2}$/.test(w), 'words with spaces', w);
        eq(await p.locator('#pw').evaluate(e => { getSelection().selectAllChildren(e); return getSelection().toString(); }), w, 'selecting by hand gives exactly the passphrase');
        await p.click('#hide'); check(/^\u2022+$/.test(await text()), 'hidden'); check(!(await p.textContent('#old')).replace(/Copied|Copy/g, '').match(/[a-z]{4,}/), 'earlier ones hidden too');
        await p.click('#copy'); await p.waitForTimeout(100); eq(await clip(), w, 'copy still copies the real one');
        await p.click('#bulk summary'); await p.fill('#count', '500'); eq((await p.inputValue('#list')).split('\n').length, 500, 'a list of 500');
        await p.reload(); check(await p.isChecked('[name=mode][value=words]') && /^\u2022+$/.test(await text()), 'settings survive a reload');
        const kept = await p.evaluate(() => JSON.stringify(localStorage)); check(!kept.includes(w) && !kept.includes(first), 'no password is ever stored');
        check(asked.every(u => /\/(password_generator\.html|homescreen\.js|contrast\.js)$/.test(u)), 'nothing but the page, homescreen.js and contrast.js is requested', asked.join(' '));
        eq(await p.evaluate(() => fetch('/x').then(() => 'sent', () => 'blocked')), 'blocked', 'the page cannot connect anywhere');
        eq(errors.filter(e => !/connect-src|Fetch API|Refused to connect|violates/.test(e)), [], 'no console errors');
        check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at 360 px');
    } finally { await b.close(); server.close(); }
});

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
