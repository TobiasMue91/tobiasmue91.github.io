#!/usr/bin/env node
// Four converters in Chromium: Unit, File Size, Time Zone, Number to Words.
//
//   node test/converters.mjs              # all four
//   node test/converters.mjs zone unit    # named ones: unit, size, zone, words
//
// Promises: what people really type is read the right way (5'11", 1.234,5, 4.0K, "72 f" while a length is open), the
// answers match published values, a link opens the same conversion, saves of the older versions still load. For time
// zones the answer is compared with the browser's own clock for sixty dates, and the two odd nights of the year hold.
import {readFileSync, existsSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), only = process.argv.slice(2);
let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { console.log('skipped: playwright is not installed'); process.exit(0); }
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json'};
const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/tools/`, browser = await chromium.launch();
let passed = 0, failed = 0;
const has = (what, got, want) => { const ok = typeof want === 'function' ? want(got) : String(got).includes(want); ok ? passed++ : (failed++, console.log(`  FAIL  ${what}: got "${got}"${typeof want === 'function' ? '' : `, want "${want}"`}`)); };
const open = async (page, opts = {}) => {
    const c = await browser.newContext(opts), p = await c.newPage();
    await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    p.on('pageerror', e => { failed++; console.log(`  FAIL  ${page}: ${e.message}`); });
    await p.goto(base + page); return p;
};
const SUITES = {
    async unit() {
        const p = await open('unit_converter.html');
        const go = async (text, kind, from, to) => {
            if (kind) await p.click(`#kinds [data-k=${kind}]`);
            if (from) await p.selectOption('#from', from); if (to) await p.selectOption('#to', to);
            await p.fill('#value', text);
            return p.evaluate(() => [document.querySelector('#kinds [aria-pressed=true]').dataset.k, from.value, to.value, result.textContent, hint.textContent].join('|'));
        };
        for (const [text, set, want] of [
            ['170', ['length', 'cm', 'in'], 'length|cm|in|66.9291|= 5 ft 6.9 in'], [`5'11"`, [], 'ft|in|71|'], [`-5'6"`, [], '|−66|'], ['10 in', ['length', 'cm', 'in'], 'in|cm|25.4|'],
            ['1.234,5', ['length', 'm', 'km'], '|1.2345|'], ['2e-3 m', ['length', 'm', 'mm'], '|2|'], ['72 f', ['temperature', 'f', 'c'], '|22.2222|'], ['72 °F', ['length'], 'temperature|f|c|22.2222'],
            ['-300', ['temperature', 'c', 'f'], 'Colder than absolute zero'], ['30', ['fuel', 'mpg', 'l100'], '|7.84049|'], ['0', ['fuel'], 'more than zero'], ['12 st', ['weight', 'kg', 'lb'], 'st|lb|168|'],
            ['10 square feet', ['area', 'm2', 'ft2'], 'ft2|m2|0.92903|'], ['60 mph', ['length'], 'speed|mph|kmh|96.5606|'], ['32 psi', ['pressure', 'psi', 'bar'], '|2.20632|'], ['500 calories', ['energy', 'kcal', 'kj'], 'kcal|kj|2,092|'],
            ['3 1/2 cups', ['volume', 'l', 'ml'], 'cup|ml|828.059|'], ['5 blah', [], 'do not know'], ['abc', [], 'not a number']
        ]) has(text, await go(text, ...set), want);
        await go('20', 'temperature', 'c', 'f');
        for (const k of await p.$$eval('#kinds button', b => b.map(x => x.dataset.k))) { await p.click(`#kinds [data-k=${k}]`); if (k === 'fuel') await p.fill('#value', '30'); has(k + ' fills its list', await p.textContent('#all'), t => t.length > 20 && !/NaN|–/.test(t)); }
        await go('170', 'length', 'cm', 'in');
        const b = await p.locator('#ruler').boundingBox();
        await p.mouse.move(b.x + 400, b.y + 60); await p.mouse.down(); await p.mouse.move(b.x + 300, b.y + 60, {steps: 6}); await p.mouse.up();
        has('dragging the ruler', await p.inputValue('#value'), v => v > 180 && v < 195);
        const q = await p.context().newPage(); await q.goto(p.url());
        has('the link', await q.inputValue('#value'), await p.inputValue('#value'));
        await q.evaluate(() => localStorage.setItem('unitConverter', JSON.stringify({activeTab: 'weight', darkMode: true, history: [1, 2].map(v => ({category: 'weight', from: {value: v, unit: 'kg', display: 'kg'}, to: {value: '9', unit: 'lb', display: 'lb'}, timestamp: 1}))})));
        await q.goto('about:blank'); await q.goto(base + 'unit_converter.html');
        has('a save of the old version', await q.evaluate(() => document.documentElement.className + from.value + document.querySelectorAll('#history button').length), 'darkkg2');
    },
    async size() {
        const p = await open('file_size_converter.html');
        for (const [text, want] of [['1 TB', '= 931.32 GiB'], ['4.7 GB', '= 4.38 GiB'], ['1,048,576 bytes', '= 1.05 MB'], ['4.0K', '= 4.1 KB'], ['100 Mbit', '= 12.5 MB'], ['100 mbps', '= 12.5 MB'], ['1,5 GiB', '= 1.61 GB'], ['.5 gb', '= 476.84 MiB'], ['1 kilobyte', '= 1,000 bytes'], ['1 byte', '= 8 bits']])
            { await p.fill('#inputSize', text); has(text, await p.textContent('#answer'), want); }
        for (const [text, want] of [['-3', 'negative'], ['5 foo', 'Could not read']]) { await p.fill('#inputSize', text); has(text, await p.textContent('#sizeError'), want); }
        await p.fill('#inputSize', '4.7 GB'); await p.selectOption('#inputUnit', 'MiB'); has('the unit list', await p.inputValue('#inputSize'), '4.7 MiB');
        await p.fill('#inputSize', '1 TB'); await p.click('#sizes button:has-text("GiB")'); has('a row carries the size over', await p.textContent('#answer'), '= 1,000 GB');
        await p.focus('#slide'); await p.keyboard.press('ArrowRight'); has('the ruler by keyboard', await p.inputValue('#inputSize'), v => /TB|GB/.test(v));
    },
    async zone() {
        const page = 'time_zone_converter.html', p = await open(page, {timezoneId: 'Europe/Berlin', locale: 'de-DE'});
        const say = q => q.evaluate(() => answer.textContent + '|' + gap.textContent + '|' + change.textContent);
        const pick = async (which, text) => { await p.click('#' + which); await p.fill('#find', text); await p.keyboard.press('Enter'); };
        const set = async (q, d, t) => { await q.fill('#date', d); await q.fill('#time', t); return say(q); };
        has('home is the first place', await say(p), 'in Berlin is');
        await pick('to', 'EST'); has('EST', await p.textContent('#to'), 'Eastern');
        has('winter', await set(p, '2027-01-15', '15:00'), 'is 09:00');
        has('the weeks between the two changes', await set(p, '2027-03-20', '15:00'), 'is 10:00');
        has('and until when', await say(p), 'From 28 March 2027 it will be 6 hours behind');
        has('an hour that does not exist', await set(p, '2027-03-28', '02:30'), 'does not exist');
        has('an hour that comes twice', await set(p, '2026-10-25', '02:30'), 'happens twice');
        await pick('to', 'nepal'); has('three quarters of an hour', await set(p, '2026-12-22', '15:00'), '19:45 in Kathmandu');
        await pick('to', 'kiritimati'); has('the next day', await say(p), 'the next day');
        await pick('from', 'los angeles'); has('15:00 stays 15:00 in another place', await say(p), '15:00 in Los Angeles');
        await p.focus('[role=slider]'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); has('the strip by keyboard', await p.inputValue('#time'), '15:30');
        const n = await p.locator('.row').count(); await pick('add', 'sao paulo'); has('adding', await p.locator('.row').count(), v => v === n + 1);
        await p.locator('.del').last().click(); has('removing', await p.locator('.row').count(), v => v === n);
        const u = await open(page, {timezoneId: 'America/New_York', locale: 'en-US'}); let wrong = [];
        for (let i = 0; i < 60; i++) {
            const d = `20${26 + i % 3}-${String(1 + i * 7 % 12).padStart(2, '0')}-${String(1 + i * 5 % 28).padStart(2, '0')}`, t = `${String(i * 5 % 24).padStart(2, '0')}:${String(i * 15 % 60).padStart(2, '0')}`, got = await set(u, d, t);
            const want = await u.evaluate(([d, t]) => { const f = (z, ms) => new Date(ms).toLocaleString('sv-SE', {timeZone: z}).slice(0, 16), b = Date.parse(`${d}T${t}:00Z`); for (let h = 0; h < 16; h++) if (f('America/New_York', b + h * 36e5) === `${d} ${t}`) return new Date(b + h * 36e5).toLocaleTimeString('en-US', {timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit'}).replace(/\s/g, ' '); }, [d, t]);
            if (want && !got.includes('is ' + want)) wrong.push(`${d} ${t}: ${got} (${want})`);
        }
        has('sixty dates against the browser’s own clock', wrong.join('; ') || 'none', 'none');
        await u.evaluate(() => { localStorage.clear(); localStorage.setItem('favoriteTimeZones', JSON.stringify(['Africa/Abidjan', 'Asia/Calcutta', 'America/Buenos_Aires'])); });
        await u.reload(); has('clocks of the old version', await u.textContent('#board'), t => /Abidjan.*Mumbai.*Buenos Aires/s.test(t));
        const k = await open(page + '#2027-01-15T14:00Z,Europe/Berlin|Berlin,America/New_York|New York', {timezoneId: 'Asia/Tokyo'});
        has('a link keeps the moment and adds the reader’s own place', await say(k) + await k.textContent('#board'), t => t.includes('Berlin is') && t.includes('Tokyo'));
    },
    async words() {
        const p = await open('number_to_words_converter.html'), out = async () => { await p.waitForTimeout(200); return p.textContent('#output'); };
        has('opens with an example', await out(), 'One million two hundred thirty-four thousand five hundred sixty-seven');
        const go = async (mode, text, extra = {}) => { await p.selectOption('#modeSelect', mode); for (const k in extra) await p.selectOption(k, extra[k]); await p.fill('#numberInput', text); return out(); };
        for (const [text, want] of [['45', 'Forty-five and 00/100 dollars'], ['1,234.56', 'One thousand two hundred thirty-four and 56/100 dollars'], ['0.999', 'One and 00/100 dollar'], ['999999.999', 'One million and 00/100 dollars'], ['-3', 'cannot be made out']]) has('check ' + text, await go('check', text), want);
        for (const [text, want] of [['3.141', 'Three point one four one'], ['1.000.000,50', 'One million point five'], ['19,99', 'Nineteen point nine nine'], ['1,000', 'One thousand'], ['2^10', 'One thousand twenty-four']]) has(text, await go('standard', text), want);
        has('ordinal', await go('ordinal', '121'), 'One hundred twenty-first');
        has('rupees', await go('currency', '5.25', {'#currencySelect': 'INR'}), 'Five rupees and twenty-five paise');
        has('German thousands', await go('standard', '1.000', {'#langSelect': 'de'}), 'Eintausend');
        has('emptied', await go('standard', ''), 'Enter a number');
    }
};
await Promise.all(Object.entries(SUITES).filter(([n]) => !only.length || only.includes(n)).map(([n, f]) => f().catch(e => { failed++; console.log(`  FAIL  ${n} stopped: ${e.message.split('\n')[0]}`); })));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
