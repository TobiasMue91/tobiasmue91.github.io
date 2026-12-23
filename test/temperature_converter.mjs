#!/usr/bin/env node
// Test suite for tools/temperature_converter.html (Temperature Converter, "Thermoverse").
//
// The page promises: the number a person typed, in the way they write numbers, converted correctly, with the answer in
// sight on arrival. The logic is the DOM-free <script id="core"> block, run here in Node's vm.
//   vectors   fixed points of the six scales (NIST: 0 °C = 273.15 K = 32 °F = 491.67 °R) in every direction
//   input     decimal comma, thousands, units in the field, typographic minus, and what must be refused
//   print     no float noise at absolute zero, no lost decimals, and every printed number reads back as itself
//   track     the slider's two mappings are each other's inverse and rise all the way
//   page      (Chromium, own server) opens at the top with the answer on a phone's first screen; picking a scale keeps
//             the number; a wrong entry leaves no old result standing; ± on a number pad; Ctrl+C is left alone; the
//             quiz takes no empty guess and no second one; score and history of the old page are kept
//
//   npm run test:temperature                             # or: node test/temperature_converter.mjs
//   node test/temperature_converter.mjs vectors input    # named suites only

import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ALL = ['vectors', 'input', 'print', 'track', 'page'];
const picked = process.argv.slice(2), suites = picked.length ? picked : ALL;
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const html = readFileSync(join(ROOT, 'tools/temperature_converter.html'), 'utf8');
const ctx = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const T = ctx.module.exports, keys = Object.keys(T.scales);

if (suites.includes('vectors')) {
    // C, F, K, R, Ré, N
    const rows = [[-273.15, -459.67, 0, 0, -218.52, -90.1395], [-40, -40, 233.15, 419.67, -32, -13.2], [0, 32, 273.15, 491.67, 0, 0],
        [37, 98.6, 310.15, 558.27, 29.6, 12.21], [100, 212, 373.15, 671.67, 80, 33], [1000, 1832, 1273.15, 2291.67, 800, 330]];
    for (const row of rows) for (const [i, from] of keys.entries()) for (const [j, to] of keys.entries())
        check(Math.abs(T.scales[to].fromC(T.scales[from].toC(row[i])) - row[j]) < 1e-9, `${row[i]} ${from} is ${row[j]} ${to}`);
    // The working shown is an equation that holds
    for (const key of keys) for (const to of keys) for (const x of [T.scales[key].min, 0, 21, 350.5]) {
        if (to === key) continue;
        const got = T.read(String(x), key, to), [left, right] = got.how.split(' = ');
        const sum = vm.runInNewContext(left.replace(/×/g, '*'));
        check(Math.abs(sum - Number(right)) < 6e-3 && got.answer.startsWith(right + ' '), `the working for ${x} ${key} in ${to} adds up`, got.how);
    }
}

if (suites.includes('input')) {
    const reads = {'21': 21, ' 21 ': 21, '1,5': 1.5, '1.5': 1.5, '36,6': 36.6, ',5': .5, '.5': .5, '5.': 5, '0,125': .125, '37.125': 37.125,
        '1,200': 1200, '1.234,5': 1234.5, '1,234.5': 1234.5, '1 234,5': 1234.5, "1'234.5": 1234.5, '1,234,567': 1234567, '1.234.567': 1234567,
        '−40': -40, '–40': -40, '- 40': -40, '+5': 5, '1e3': 1000, '１２': 12};
    for (const [text, want] of Object.entries(reads)) eq(T.parse(text), {value: want, scale: null}, `"${text}"`);
    const named = {'350F': [350, 'fahrenheit'], '98.6 °F': [98.6, 'fahrenheit'], '20 degrees celsius': [20, 'celsius'], '20 deg C': [20, 'celsius'], '21º': [21, null],
        '300 K': [300, 'kelvin'], '300 kelvin': [300, 'kelvin'], '500 °R': [500, 'rankine'], '10 °Ré': [10, 'reaumur'], '10 N': [10, 'newton'], '−40℃': [-40, 'celsius'], '72 ℉': [72, 'fahrenheit']};
    for (const [text, [value, scale]] of Object.entries(named)) eq(T.parse(text), {value, scale}, `"${text}"`);
    for (const text of ['', ' ', '-', 'abc', '1,2,3', '1.2.3', '21 22', '12,34.5', '1.5,5.5', '20 miles', '--5', '1e999']) eq(T.parse(text), null, `"${text}" is refused`);
    check(/absolute zero.*-459.67 °F/.test(T.read('-500F', 'celsius').error), 'colder than absolute zero names the limit of the scale typed');
    check(!T.read('-459.67', 'fahrenheit').error, 'absolute zero itself is allowed');
}

if (suites.includes('print')) {
    eq([5.6e-14, -0, 1234.5678, 12345.678, -17.7777777, 1e6, .0004].map(T.format), ['0', '0', '1234.57', '12345.68', '-17.78', '1000000', '0.0004'], 'numbers as printed');
    for (const n of [-459.67, 1234, 12345.678, 9999999, .0004, 3.2e14]) eq(T.parse(T.format(n)).value, Number(T.format(n)), `${n} reads back`);
    for (const key of keys) eq(T.format(T.scales.kelvin.fromC(T.read(String(T.scales[key].min), key).celsius)), '0', `absolute zero in ${key} is 0 K`);
}

if (suites.includes('track')) {
    let before = -1, ok = true;
    for (let c = -273.15; c <= 5500; c += 1.5) { const p = T.toTrack(c); if (p <= before || Math.abs(T.fromTrack(p) - c) > 1e-6) ok = false; before = p; }
    check(ok, 'position and temperature are inverse');
    eq([T.toTrack(-273.15), T.toTrack(5500), T.toTrack(1e6)], [0, 100, 100], 'the ends');
}

if (suites.includes('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
        const type = {html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', json: 'application/json'}[f.split('.').pop()];
        r.writeHead(200, {'content-type': type || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/temperature_converter.html`;
    const browser = await chromium.launch(), errors = [];
    const open = async (options, saved) => {
        const c = await browser.newContext(options), p = await c.newPage();
        p.on('pageerror', e => errors.push(e.message));
        if (saved) await p.addInitScript(o => { if (!sessionStorage.seen) { sessionStorage.seen = 1; Object.assign(localStorage, o); } }, saved);
        await p.goto(url);
        return p;
    };
    const answer = p => p.textContent('#answerValue');
    const type = async (p, text) => { await p.fill('#temperatureInput', text); };

    for (const viewport of [{width: 360, height: 560}, {width: 1280, height: 800}]) {
        const p = await open({viewport, hasTouch: true, isMobile: viewport.width < 500});
        await p.waitForTimeout(700);
        eq(await p.evaluate(() => [scrollY, document.activeElement.tagName]), [0, 'BODY'], `${viewport.width}: opens at the top, no field holds the keyboard`);
        const box = await p.locator('#answerHow').boundingBox();
        check(box.y + box.height < viewport.height * .62, `${viewport.width}: answer and working on the first screen`, JSON.stringify(box));
        for (const text of ['-459.67', '1234567.891']) {
            await type(p, text);
            check(await p.$eval('#temperatureInput', e => e.scrollWidth <= e.clientWidth + 1), `${viewport.width}: ${text} is not cut off`);
        }
        check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${viewport.width}: no sideways scrolling`);
        await p.context().close();
    }

    const history = JSON.stringify([{c: 37, source: 'fahrenheit', when: '2026-01-02T03:04:05Z'}]);
    const p = await open({viewport: {width: 1100, height: 900}, permissions: ['clipboard-read', 'clipboard-write']},
        {'thermoverse-score': '12', 'thermoverse-theme': 'light', 'thermoverse-history': history});
    eq([await p.textContent('#scoreValue'), await p.evaluate(() => document.body.className)], ['12', 'light'], 'score and theme of the old page are kept');
    check((await p.textContent('#historyList')).includes('98.6 °F → 37 °C'), 'the old history too, and Fahrenheit is not converted to itself');
    await type(p, '350'); await p.selectOption('#unitSelect', 'fahrenheit');
    eq([await p.inputValue('#temperatureInput'), await answer(p)], ['350', '176.67 °C'], '350, then Fahrenheit, is 350 °F');
    await type(p, '1,5C');
    eq([await p.inputValue('#unitSelect'), await answer(p)], ['celsius', '34.7 °F'], '1,5C switches the scale');
    await p.selectOption('#unitSelect', 'kelvin');
    eq([await p.inputValue('#temperatureInput'), await answer(p)], ['1.5', '-456.97 °F'], 'the scale picked wins over the one typed');
    await type(p, 'abc');
    eq(await p.$$eval('.result-value,#answerValue', a => a.map(e => e.textContent).join('')), '———————', 'a wrong entry leaves no old result');
    check(await p.isDisabled('#copyButton') && await p.isDisabled('#copyAnswerButton'), 'and nothing to copy');
    await type(p, '25'); await p.selectOption('#unitSelect', 'celsius'); await p.selectOption('#targetSelect', 'kelvin');
    eq([await answer(p), await p.textContent('#answerHow')], ['298.15 K', '25 + 273.15 = 298.15'], 'the scale wanted can be picked');
    check((await p.locator('.history-item').first().textContent()).includes('25 °C → 298.15 K'), 'and the history keeps it');
    await p.selectOption('#targetSelect', 'celsius');
    eq([await p.inputValue('#unitSelect'), await answer(p)], ['kelvin', '-248.15 °C'], 'picking the same scale twice swaps the two');
    await p.selectOption('#unitSelect', 'celsius'); await p.selectOption('#targetSelect', 'fahrenheit');
    await p.click('#temperatureInput'); await p.keyboard.type('38,4');
    eq(await answer(p), '101.12 °F', 'after a pick, a tap and new digits replace the number');
    await type(p, '40'); await p.click('#signButton');
    eq(await answer(p), '-40 °F', '± makes it negative'); await p.click('#signButton'); eq(await answer(p), '104 °F', '... and back');
    check((await p.locator('.history-item').first().textContent()).includes('40 °C → 104 °F'), 'and the history has it');
    await p.click('.result-card[data-scale=fahrenheit]');
    eq([await p.inputValue('#temperatureInput'), await answer(p)], ['104', '40 °C'], 'a tapped result becomes the input');
    await p.click('#copyAnswerButton'); await p.waitForTimeout(100);
    eq(await p.evaluate(() => navigator.clipboard.readText()), '40 °C', 'Copy takes the answer');
    await p.evaluate(() => { document.activeElement.blur(); getSelection().selectAllChildren(document.querySelector('h1')); });
    await p.keyboard.press('Control+C'); await p.waitForTimeout(150);
    eq(await p.evaluate(() => navigator.clipboard.readText()), 'Temperature Converter', 'Ctrl+C copies what is marked');
    await p.fill('#temperatureRange', '0'); eq(await answer(p), '-273.15 °C', 'slider at the left end');
    await p.fill('#temperatureRange', '1000'); eq(await answer(p), '5500 °C', '... and at the right end');
    await p.click('.primary-button');
    eq([await p.textContent('#challengeFeedback'), await p.textContent('#scoreValue')], ['Give me a number first.', '12'], 'an empty guess is no guess');
    const [n, from, to] = (await p.textContent('#challengePrompt')).match(/^(\S+) (\S+) → (\S+)$/).slice(1), of = sym => keys.find(k => T.scales[k].symbol === sym);
    await p.fill('#challengeInput', String(T.scales[of(to)].fromC(T.scales[of(from)].toC(Number(n)))));
    await p.click('.primary-button'); await p.click('.primary-button');
    eq(await p.textContent('#scoreValue'), '17', 'a right guess counts once');
    await p.reload(); eq(await p.inputValue('#unitSelect'), 'fahrenheit', 'the scale is remembered');

    const q = await open({viewport: {width: 1100, height: 900}}, {'thermoverse-history': '{broken', 'thermoverse-scale': 'toString'});
    eq(await answer(q), '69.8 °F', 'damaged saves do no harm');
    eq(errors, [], 'no errors in the page');
    await browser.close(); server.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
