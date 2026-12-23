#!/usr/bin/env node
// Test suite for tools/unix_converter.html (Unix Timestamp Converter, "Epoch Bench").
//
// The page promises: a timestamp or a date in the spelling people paste it in, read right or not at all, and the answer on
// a phone's first screen. The logic is the DOM-free <script id="core"> block, run here in Node's vm.
//   vectors   numbers in every unit, ids with a time inside, dates in the spellings of programs and people
//   refuse    what does not exist (30 February, 25:00, month 13) is refused with the reason, never rolled over; no input throws
//   zones     random moments in six zones, written in ten spellings with Node's own Date, read back; hours skipped and doubled
//   print     every string the page prints reads back as the same moment
//   page      (Chromium, own server) the answer in sight on a phone; no old answer left standing; the list; copy; old links
//
//   npm run test:unix                            # or: node test/unix_converter.mjs
//   node test/unix_converter.mjs vectors refuse  # named suites only

import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ALL = ['vectors', 'refuse', 'zones', 'print', 'page'];
const picked = process.argv.slice(2), suites = picked.length ? picked : ALL;
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const html = readFileSync(join(ROOT, 'tools/unix_converter.html'), 'utf8');
const ctx = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const K = ctx.module.exports, NOW = Date.UTC(2026, 11, 23, 20);
const read = (s, tz = 'Europe/Berlin', us = false) => K.interpret(s, tz, NOW, us);
const iso = r => r ? new Date(K.nsToMs(r.ns)).toISOString().replace('.000', '') : 'nothing';

if (suites.includes('vectors')) {
    const rows = {
        '1712345678': '2024-04-05T19:34:38Z', ' 1712345678 ': '2024-04-05T19:34:38Z', '1712345678901': '2024-04-05T19:34:38.901Z',
        '1712345678000000': '2024-04-05T19:34:38Z', '1712345678000000000': '2024-04-05T19:34:38Z', '0': '1970-01-01T00:00:00Z', '-1': '1969-12-31T23:59:59Z',
        '1,712,345,678': '2024-04-05T19:34:38Z', '1 712 345 678': '2024-04-05T19:34:38Z', '1712345678.5': '2024-04-05T19:34:38.500Z', '1712345678,5': '2024-04-05T19:34:38.500Z',
        '1735689600L': '2025-01-01T00:00:00Z', '1735689600 seconds': '2025-01-01T00:00:00Z', '1735689600000ms': '2025-01-01T00:00:00Z', '@1735689600': '2025-01-01T00:00:00Z',
        '"1735689600"': '2025-01-01T00:00:00Z', '{"exp":1735689600}': '2025-01-01T00:00:00Z', '0x66105148': '2024-04-05T19:30:16Z',
        '45000': '2023-03-14T23:00:00Z', '1712345678 + 90d': '2024-07-04T19:34:38Z',
        // Discord's own documented example; the RFC 9562 v7 example; the ULID spec's 01ARYZ6S41
        '175928847299117063': '2016-04-30T11:18:25.796Z', '017F22E2-79B0-7CC3-98C4-DC0C0C07398F': '2022-02-22T19:22:22Z', '01ARYZ6S41TSV4RRFFQ69G5FAV': '2016-07-30T22:36:16.385Z',
        '2026-12-25T17:00:00Z': '2026-12-25T17:00:00Z', '2026-12-25T17:00:00.25+05:30': '2026-12-25T11:30:00.250Z', '2026-12-25 17:00': '2026-12-25T16:00:00Z', '2026-12-25': '2026-12-24T23:00:00Z',
        '2026-12-25 17:00 -05': '2026-12-25T22:00:00Z', '2026-12-25T17:00:00+01:00[Europe/Berlin]': '2026-12-25T16:00:00Z', '2026-12-25 17:00 America/New_York': '2026-12-25T22:00:00Z',
        '20261225T170000Z': '2026-12-25T17:00:00Z', '20261225T170000+0100': '2026-12-25T16:00:00Z', '20261225170000': '2026-12-25T16:00:00Z', '2026/12/25 17:00': '2026-12-25T16:00:00Z',
        '12/25/2026 5:00 PM': '2026-12-25T16:00:00Z', '12/25/2026 12:00 AM': '2026-12-24T23:00:00Z', '12/25/2026, 12:15 p.m.': '2026-12-25T11:15:00Z', '25.12.2026 17:00': '2026-12-25T16:00:00Z', '25.12.26': '2026-12-24T23:00:00Z',
        'Dec 25 2026 5pm': '2026-12-25T16:00:00Z', 'December 25th, 2026 at 5:30 PM': '2026-12-25T16:30:00Z', '25 December 2026': '2026-12-24T23:00:00Z', 'Dec 25': '2026-12-24T23:00:00Z', 'Jan 2027': '2026-12-31T23:00:00Z',
        'Fri, 25 Dec 2026 17:00:00 GMT': '2026-12-25T17:00:00Z', 'Friday, 25-Dec-26 17:00:00 GMT': '2026-12-25T17:00:00Z', 'Fri Dec 25 17:00:00 CET 2026': '2026-12-25T16:00:00Z', 'Fri Dec 25 17:00:00 2026': '2026-12-25T16:00:00Z',
        'Fri Dec 25 2026 17:00:00 GMT-0500 (Eastern Standard Time)': '2026-12-25T22:00:00Z', '2026-12-25 5pm EST': '2026-12-25T22:00:00Z',
        '[25/Dec/2026:17:00:00 +0100]': '2026-12-25T16:00:00Z', '::1 - - [25/Dec/2026:17:00:00 +0100] "GET / HTTP/1.1" 200': '2026-12-25T16:00:00Z',
        'ERROR 2024-04-05 18:14:38,123 boom': '2024-04-05T16:14:38.123Z', 'Dec 25 17:00:03 host sshd[4]: hi': '2026-12-25T16:00:03Z', 'due 12/25/2026 5:00 PM sharp': '2026-12-25T16:00:00Z',
        'meeting is on 12/25/2026 at 5:30 PM, New York time': '2026-12-25T22:30:00Z', '12/25/2026 5:30 PM Tokyo time': '2026-12-25T08:30:00Z', 'Dec 25 2026 at 5:30 PM, New York time': '2026-12-25T22:30:00Z',
        'We meet at 5:30 PM on 12/25/2026.': '2026-12-25T16:30:00Z', 'Launch on December 25th, 2026 at 9am PT!': '2026-12-25T17:00:00Z', 'tomorrow 5pm eastern time': '2026-12-24T22:00:00Z', 'call 25 Dec 2026, 17:00 CET ok': '2026-12-25T16:00:00Z', 'due 25.12.2026 17:00 Uhr': '2026-12-25T16:00:00Z',
        'webinar: March 18, 2026, 10am PT / 1pm ET': '2026-03-18T17:00:00Z', '10:00-11:30 March 3 2026': '2026-03-03T09:00:00Z', 'March 3 2026 10:00-11:00': '2026-03-03T09:00:00Z', '2026-03-03 10:00-11:30': '2026-03-03T09:00:00Z', '2026-03-03T10:00-05:00': '2026-03-03T15:00:00Z',
        '2026-07-07 09:00 Tokyo': '2026-07-07T00:00:00Z', '2026-07-07 09:00 Kathmandu': '2026-07-07T03:15:00Z', '2026-07-07 09:00 NPT': '2026-07-07T03:15:00Z', '2026-03-03 20:00 local time in Berlin': '2026-03-03T19:00:00Z', '2026-03-03 10:00 Eastern': '2026-03-03T15:00:00Z', '2026-07-07 14:00 (New York)': '2026-07-07T18:00:00Z',
        'noon on March 3 2026': '2026-03-03T11:00:00Z', 'March 3 2026 at noon': '2026-03-03T11:00:00Z', '2026-03-03 9.30am': '2026-03-03T08:30:00Z', 'last modified: 3 Mar 2026, 14.22': '2026-03-03T13:22:00Z',
        '4 mars 2026 à 14h22': '2026-03-04T13:22:00Z', '4. März 2026 14:22 Uhr': '2026-03-04T13:22:00Z', '3 de marzo de 2026 14:22': '2026-03-03T13:22:00Z',
        '2026-W52-5': '2026-12-24T23:00:00Z', '2026-W53': '2026-12-27T23:00:00Z', '2026-359': '2026-12-24T23:00:00Z', '2024-02-29': '2024-02-28T23:00:00Z', '2000-02-29': '2000-02-28T23:00:00Z', '2026-12-31T24:00Z': '2027-01-01T00:00:00Z', '2016-12-31T23:59:60Z': '2017-01-01T00:00:00Z',
        '5pm': '2026-12-23T16:00:00Z', '17:00 UTC': '2026-12-23T17:00:00Z', 'tomorrow noon': '2026-12-24T11:00:00Z', 'next friday 09:00': '2026-12-25T08:00:00Z', '3 hours ago': '2026-12-23T17:00:00Z', 'eoy': '2026-12-31T22:59:59Z'
    };
    for (const [s, want] of Object.entries(rows)) eq(iso(read(s)[0]), want, s);
    eq(String(read('1712345678.123456')[0].ns), '1712345678123456000', 'microseconds behind a point are kept');
    eq(String(read('2026-12-25T17:00:00.123456789Z')[0].ns).slice(-9), '123456789', 'nanoseconds are kept');
    eq([false, true].map(us => read('05/06/2026', 'UTC', us).map(r => iso(r).slice(5, 10))), [['06-05', '05-06'], ['05-06', '06-05']], 'an ambiguous date gives both readings, the local one first');
    eq(read('05.06.2026', 'UTC', true).map(r => iso(r).slice(5, 10))[0], '06-05', 'with dots the day comes first everywhere');
    check(/Friday, not a Thursday/.test(read('Thu, 05 Apr 2024 18:14:38 GMT')[0].note), 'a weekday that does not fit is named');
    check(/CST taken as UTC-06:00/.test(read('2026-12-25 17:00 CST')[0].note), 'an abbreviation says which offset was taken');
    eq(['2026-03-03 half past nine', 'Meet 12/25/2026 at 5:30 PM!', '2026-12-25 17:00 - 18:00', '2026-07-07 09:00 Tokyo'].map(s => read(s)[0].left || ''), ['half past nine', 'Meet', '- 18:00', ''], 'what was not used is named');
    eq(K.splitMany('1735689600,1735689700'), ['1735689600', '1735689700'], 'two timestamps are not one number');
    eq(K.splitMany('1735689600\r\n\r\n 2026-12-25 '), ['1735689600', '2026-12-25'], 'lines');
    eq(K.splitMany('Dec 25, 2026 17:00').length, 1, 'a date with spaces stays one input');
}

if (suites.includes('refuse')) {
    const rows = {
        '2024-02-30': /February 2024 has 29 days/, '2023-02-29': /February 2023 has 28 days/, '1900-02-29': /has 28 days/, '31/04/2024': /April has 30 days/, '30 Feb 2026': /has 28 days/, 'Nov 31, 2026 5pm': /November has 30/,
        '2026-13-01': /no month 13/, '99/99/2026': /no month 99/, '2026-12-23 25:00': /no time 25:00/, '2026-12-23 12:75': /no time 12:75/, '2026-12-23 24:01': /no time/, '13pm': /no time 13pm/, '0:30 am': /no time/, '2026-12-23 17:00 PM': /no time/,
        '2025-W53': /52 ISO weeks/, '2025-366': /365 days/, '2026-12-23 17:00 +25:00': /no offset/, 'login 12/25/2026 17:99': /no time/, 'log 2024-02-30 12:00:00 x': /29 days/
    };
    for (const [s, why] of Object.entries(rows)) { const r = read(s); check(!r.length && why.test(r.fault), s, `${iso(r[0])} ${r.fault}`); }
    for (const s of ['hello', 'sort 5 and 12', 'tomorrow 25:00', 'ISBN 978-3-16-148410-0', '10.12.2026.1', 'March 3-5, 2026', '99999999999999999999999999', '', '   ', '-', '::', '12:', '2026-', 'constructor 5', '5 toString 2026', '(((', '\u0001', '😀 12', 'may', 'x'.repeat(20000)])
        eq(read(s).length, 0, `nothing in ${JSON.stringify(s.slice(0, 30))}`);
    // no input throws or hangs
    const bits = ['12', '2026', '-', '/', ':', ' ', 'Dec', 'pm', '+', 'Z', '.', ',', 'T', 'next', 'friday', '0x', '[', ')', 'W', '1735689600', 'e', 'UTC', '\n'];
    let seed = 7, bad = ''; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
    for (let i = 0; i < 4000 && !bad; i++) { const s = Array.from({length: 1 + rnd(9)}, () => bits[rnd(bits.length)]).join(''); try { read(s); K.splitMany(s); } catch (e) { bad = JSON.stringify(s) + ' ' + e.message; } }
    eq(bad, '', 'random input never throws');
}

if (suites.includes('zones')) {
    const p2 = n => String(n).padStart(2, '0'), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const write = d => { const y = d.getFullYear(), mo = d.getMonth(), a = p2(d.getDate()), h = d.getHours(), t = `${p2(h)}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`, t12 = `${h % 12 || 12}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${h < 12 ? 'AM' : 'PM'}`;
        return [`${y}-${p2(mo + 1)}-${a} ${t}`, `${y}-${p2(mo + 1)}-${a}T${t}`, `${y}/${p2(mo + 1)}/${a} ${t}`, `${a}.${p2(mo + 1)}.${y} ${t}`, `${M[mo]} ${d.getDate()}, ${y} ${t12}`, `${d.getDate()} ${M[mo]} ${y} ${t}`,
            `${D[d.getDay()]} ${M[mo]} ${a} ${t} ${y}`, `${y}${p2(mo + 1)}${a}T${t.replace(/:/g, '')}`, String(d), d.toUTCString()]; };
    const old = process.env.TZ; let seed = 11; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
    for (const tz of ['UTC', 'Europe/Berlin', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe', 'America/St_Johns']) {
        process.env.TZ = tz; let bad = '';
        for (let i = 0; i < 60; i++) { const ms = Math.floor(rnd() * 2.2e9) * 1000; for (const s of write(new Date(ms))) if (!read(s, tz).some(r => K.nsToMs(r.ns) === ms)) bad = bad || `${s} is ${new Date(ms).toISOString()}, read as ${iso(read(s, tz)[0])}`; }
        eq(bad, '', `${tz}: ten spellings of sixty moments`);
    }
    if (old === undefined) delete process.env.TZ; else process.env.TZ = old;
    const gap = read('2026-03-29 02:30'), twice = read('2026-10-25 02:30');
    eq([iso(gap[0]), /skip/.test(gap[0].note)], ['2026-03-29T01:30:00Z', true], 'an hour the clocks skip');
    eq(twice.map(iso), ['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z'], 'an hour that comes twice gives both');
    eq(iso(K.interpret('tomorrow', 'Europe/Berlin', Date.UTC(2026, 9, 24, 22, 10))[0]), '2026-10-25T23:00:00Z', 'tomorrow, on a day of 25 hours');
    eq(iso(K.interpret('tomorrow', 'Europe/Berlin', Date.UTC(2026, 2, 28, 22, 30))[0]), '2026-03-28T23:00:00Z', 'tomorrow, before a day of 23 hours');
}

if (suites.includes('print')) {
    for (const tz of ['UTC', 'Europe/Berlin', 'America/New_York', 'Asia/Kolkata']) for (const ms of [0, 1712345678000, 1798236000000, 951782400000, 4102444799000]) {
        const ns = K.msToNs(ms), en = (l, o) => new Intl.DateTimeFormat(l, {timeZone: tz, dateStyle: 'full', timeStyle: 'medium', ...o}).format(ms);
        for (const s of [K.isoIn(ns, tz), K.isoIn(ns, 'UTC'), K.sqlIn(ns, tz), K.rfc2822(ns, tz), K.httpDate(ns), en('en-US'), en('en-GB'), en('en-US', {dateStyle: 'medium'})])
            eq(iso(read(s, tz)[0]), iso({ns}), `${s} in ${tz}`);
    }
    eq([K.relative(1000, 1500), K.relative(33 * 3600e3, 0)], ['now', 'in 1 day'], 'thirty-three hours are not "tomorrow"');
}

if (suites.includes('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/unix_converter.html`, browser = await chromium.launch(), errors = [];
    const open = async (options = {}, hash = '') => {
        const c = await browser.newContext({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true, timezoneId: 'America/New_York', locale: 'en-US', permissions: ['clipboard-read', 'clipboard-write'], ...options}), p = await c.newPage();
        await c.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(url + hash, {waitUntil: 'load'});
        return p;
    };
    const type = async (p, s) => { await p.fill('#omni', s); await p.waitForTimeout(150); };
    const sec = p => p.textContent('.ans[data-k=sec] b'), clip = p => p.evaluate(() => navigator.clipboard.readText());

    const p = await open();
    check(Math.abs(Number(await sec(p)) - Date.now() / 1000) < 5, 'opens on the present second');
    await type(p, '12/25/2026 5:00 PM');
    eq(await sec(p), '1798236000', 'a date gives its timestamp');
    const box = await p.locator('.ans[data-k=sec]').boundingBox();
    check(box.y + box.height < 664, 'the timestamp is on a phone\'s first screen', JSON.stringify(box));
    await p.click('.ans[data-k=sec]'); await p.waitForTimeout(100);
    eq(await clip(p), '1798236000', 'Copy takes the number alone');

    await type(p, '2024-02-30');
    eq([await sec(p), await p.textContent('#mDate'), await p.isDisabled('.ans[data-k=sec]')], ['—', 'No date read', true], 'nothing read: no answer');
    check(/29 days/.test(await p.textContent('#hint')), 'the reason stands under the field');
    check(!(await p.evaluate(() => document.body.innerText)).includes('1798236000'), 'the answer before is nowhere on the page');
    eq(await p.evaluate(() => [...document.querySelectorAll('.dep, #spanOut')].filter(e => getComputedStyle(e).visibility !== 'hidden').length), 0, 'every panel that shows the moment is empty');
    await p.waitForTimeout(1100); eq(await sec(p), '—', 'and stays so when the clock ticks');
    await type(p, '');
    check(Math.abs(Number(await sec(p)) - Date.now() / 1000) < 5, 'an emptied field shows the present again');

    await type(p, '05/06/2026'); const us = await p.textContent('#mDate');
    await p.click('.read >> nth=1');
    eq([us, await p.textContent('#mDate')], ['Wed 06 May 2026', 'Fri 05 Jun 2026'], 'month first for an American browser, day first one tap away');
    check(/Read as day-first/.test(await p.textContent('#hint')), 'the line under the field follows the choice');

    await type(p, '1712345678\n25/06/2026\n05/06/2026\n31/04/2024\nfoo');
    eq(await p.$$eval('#manyRows tr', t => t.map(r => [...r.cells].slice(1).map(c => c.innerText.trim()).join('|'))),
        ['2024-04-05 15:34:38|1712345678', '2026-06-25 00:00:00|1782360000', '2026-06-05 00:00:00|1780632000', 'April has 30 days, so there is no 31 April.', 'not read'], 'a list, one line settling the order of another');
    await p.click('#manyRows tr:nth-child(2) button'); eq(await sec(p), '1782360000', 'a tapped line is shown below');
    await p.click('#manyCopy'); await p.waitForTimeout(100);
    eq((await clip(p)).split('\n').map(l => l.split('\t').length), [3, 3, 3, 3, 3, 3], 'the table is copied for a spreadsheet');
    await p.fill('#pick', '2026-12-25T17:00'); await p.waitForTimeout(100);
    eq([await sec(p), await p.inputValue('#omni'), await p.isHidden('#many')], ['1798236000', '2026-12-25 17:00', true], 'a picked date');
    const took = await p.evaluate(() => { const o = document.querySelector('#omni'), t = performance.now(); o.value = Array.from({length: 5000}, (_, i) => 1700000000 + i * 977).join('\n'); runParse(); return performance.now() - t; });
    check(took < 3000 && await p.locator('#manyRows tr').count() === 200, 'five thousand lines do not hang the page', `${took} ms`);

    const q = await open({viewport: {width: 1280, height: 800}, isMobile: false, hasTouch: false}, '#t=1712345678000000000&z=Asia%2FTokyo');
    eq([await sec(q), await q.textContent('#mTime')], ['1712345678', '04:34:38'], 'links from the old page still open');
    await q.fill('#spanA', '2024-02-30'); await q.waitForTimeout(50);
    eq(await q.evaluate(() => getComputedStyle(document.querySelector('#spanOut')).visibility), 'hidden', 'no span to a date that does not exist');
    await q.fill('#spanA', '2024-04-05T18:14:38+02:00'); await q.fill('#spanB', '2024-04-05T18:20:00+02:00');
    check(/5m 22s/.test(await q.textContent('#spanOut')), 'a span');
    const w = await open(); await w.evaluate(() => { localStorage.setItem('eb.tz', '"Asia/Tokyo"'); localStorage.setItem('eb.zones', '["UTC"]'); }); await w.reload();
    eq([await w.inputValue('#tzMain'), await w.textContent('#zoneCount')], ['Asia/Tokyo', '1 zone'], 'saved zones are kept');
    eq(errors, [], 'no errors in the page');
    await browser.close(); server.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
