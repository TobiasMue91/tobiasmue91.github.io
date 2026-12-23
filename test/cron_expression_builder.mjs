#!/usr/bin/env node
// Test suite for tools/cron_expression_builder.html (Cron Expression Builder).
//
// The page promises that what it says about a schedule is what the program will do. The logic lives in the page's
// DOM-free <script id="core"> block, run here in Node's vm. What checks each promise:
//   brute    600 random crontabs against a second cron written below: every minute of 60 days asked one by one, with
//            the rules of cronie's entry.c and cron.c (either day field, unless one begins with a star)
//   words    sentences for the usual schedules and for those that are not what they look like (*/90, */7, 1-31)
//   read     what people paste: crontab lines, YAML, @Scheduled, cron(...), CRON_TZ, a whole crontab; the format found
//   errors   what cron refuses, with the field named and the repair offered; every repair parses
//   formats  Quartz, Spring and AWS: weekdays from 1, ?, L, W, #, years; converting keeps the run times
//   zones    daylight saving in Berlin, New York, Lord Howe: a skipped hour, a doubled hour, against known instants
//   page     (Chromium, own server) example, typing, builder, fields, formats, zones, link, reload, copy, pasted crontab,
//            the time a visitor's command stays out of storage, no sideways scrolling, no console errors
//
//   npm run test:cron                                    # or: node test/cron_expression_builder.mjs
//   node test/cron_expression_builder.mjs brute words    # named suites only
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const picked = process.argv.slice(2), want = n => !picked.length || picked.includes(n);
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail === undefined ? '' : '\n          ' + detail}`); } };
const eq = (got, exp, what) => check(JSON.stringify(got) === JSON.stringify(exp), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(exp)}`);
const ctx = {module: {exports: {}}, Intl, Date};
vm.runInNewContext(readFileSync(join(ROOT, 'tools/cron_expression_builder.html'), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;
const load = (text, as) => { const r = C.read(text, as); return {r, s: C.parse(r.fields, r.format)}; };
const say = (text, as) => C.describe(load(text, as).s);
const T0 = Date.UTC(2026, 11, 23, 12);
const iso = t => new Date(t).toISOString().slice(0, 16);
const runs = (text, n = 3, tz = 'UTC', from = T0, as) => C.next(load(text, as).s, tz, from, n).map(x => iso(x.t));
const fails = (text, as) => { try { load(text, as); return null; } catch (e) { return e instanceof C.CronError ? e : {message: 'CRASH ' + e.stack}; } };

if (want('brute')) {
  let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  const part = (lo, hi) => {
    const a = lo + rnd(hi - lo + 1), b = a + rnd(hi - a + 1);
    return ['*', '*', `${a}`, `*/${1 + rnd(hi)}`, `${a}-${b}`, `${a}-${b}/${1 + rnd(5)}`, `${a},${b}`][rnd(7)];
  };
  // One field, one value, asked directly: no sets, no shared code with the page
  const hit = (f, v, lo, hi) => f.split(',').some(p => {
    const [x, k] = p.split('/'), [a, b] = x === '*' ? [lo, hi] : x.includes('-') ? x.split('-').map(Number) : [+x, +x];
    return v >= a && v <= b && (v - a) % (k ? +k : 1) === 0;
  });
  let bad = 0, ran = 0;
  for (let i = 0; i < 600; i++) {
    const f = [part(0, 59), part(0, 23), part(1, 31), part(1, 12), part(0, 6)], from = Date.UTC(2027, rnd(24), 1 + rnd(28), rnd(24), rnd(60)), exp = [];
    for (let t = from + 60000; t < from + 60 * 864e5 && exp.length < 40; t += 60000) {
      const d = new Date(t);
      if (!hit(f[0], d.getUTCMinutes(), 0, 59) || !hit(f[1], d.getUTCHours(), 0, 23) || !hit(f[3], d.getUTCMonth() + 1, 1, 12)) continue;
      const dom = hit(f[2], d.getUTCDate(), 1, 31), dow = hit(f[4], d.getUTCDay(), 0, 6);
      if (f[2][0] === '*' || f[4][0] === '*' ? dom && dow : dom || dow) exp.push(t);
    }
    const got = C.next(C.parse(f, 'unix'), 'UTC', from, 40).map(x => x.t).filter(t => t < from + 60 * 864e5);
    ran += exp.length;
    if (JSON.stringify(got) !== JSON.stringify(exp) && bad++ < 3) check(false, f.join(' '), `got ${got.slice(0, 3).map(iso)}, want ${exp.slice(0, 3).map(iso)}`);
  }
  check(!bad && ran > 5000, `600 random crontabs, ${ran} runs`, `${bad} differ`);
}

if (want('words')) {
  for (const [e, w] of [
    ['* * * * *', 'Every minute'], ['*/15 * * * *', 'Every 15 minutes'], ['0 * * * *', 'Every hour, on the hour'], ['5 * * * *', 'Every hour, 5 minutes past'],
    ['*/90 * * * *', 'Every hour, on the hour'], ['0-59 * * * *', 'Every minute'], ['*/7 * * * *', 'At minutes 0, 7, 14 … 56 of every hour'],
    ['30 8 * * 1-5', 'At 08:30, Monday to Friday'], ['0 0 * * *', 'At 00:00, every day'], ['0 9,17 * * *', 'At 09:00 and 17:00, every day'],
    ['0 */2 * * *', 'Every 2 hours, at 00:00, 02:00 … 22:00'], ['0 9-17 * * 1-5', 'Every hour from 09:00 to 17:00, Monday to Friday'],
    ['*/5 9-17 * * *', 'Every 5 minutes from 09:00 to 17:55'], ['* 9 * * *', 'Every minute from 09:00 to 09:59'],
    ['0 0 1,15 * 5', 'At 00:00, on the 1st and 15th of the month, and also on Friday'], ['0 0 */2 * 1', 'At 00:00, on Monday, but only if that is the 1st, 3rd, 5th … 31st of the month'],
    ['0 0 1-31 * 1', 'At 00:00, every day'], ['0 0 * * 0,6', 'At 00:00, on Saturday and Sunday'], ['0 0 * * 7', 'At 00:00, on Sunday'], ['0 0 * * fri-sun', 'At 00:00, Friday to Sunday'],
    ['0 0 1 1 *', 'At 00:00, on the 1st of January'], ['0 0 1 */3 *', 'At 00:00, on the 1st of January, April, July and October'], ['0 12 * 6-8 *', 'At 12:00, every day in June to August'],
    ['0 0 L * *', 'At 00:00, on the last day of the month'], ['0 0 * * 5#2', 'At 00:00, on the second Friday of the month'], ['*/10 * * * * *', 'Every 10 seconds'], ['30 0 9 * * *', 'At 09:00:30, every day']
  ]) eq(say(e), w, e);
  eq(C.describe(load('5 0,13 * * *').s, true), 'At 12:05 am and 1:05 pm, every day', '12-hour clock');
  const notes = e => { const {r, s} = load(e); return C.notes(s, r).map(n => n.text).join(' '); };
  check(/60 runs/.test(notes('* 9 * * *')), 'the forgotten 0 is pointed out'); check(/larger/.test(notes('*/90 * * * *')), '*/90 is pointed out');
  check(/4 minutes later/.test(notes('*/7 * * * *')), '*/7 has a short gap'); check(/either/.test(notes('0 0 1 * 1')), 'both day fields'); check(/Kubernetes/.test(notes('0 0 */2 * 1')), 'where programs differ');
  check(/percent/.test(notes('0 3 * * * date +%F')), '% in a command'); eq(notes('30 8 * * 1-5'), '', 'nothing to say about an ordinary one');
}

if (want('read')) {
  for (const [t, f, fmt, tz] of [
    ['  0   2 * * *\t/usr/bin/backup.sh --all ', '0 2 * * *', 'unix', null], ['0 2 * * * root run-parts /etc', '0 2 * * *', 'unix', null], ["    - cron: '30 5 * * 1,3'", '30 5 * * 1,3', 'unix', 'UTC'],
    ['- cron: 0 5 * * *', '0 5 * * *', 'unix', 'UTC'], ['schedule: "*/5 * * * *"', '*/5 * * * *', 'unix', null], ['@Scheduled(cron = "0 0 9 * * MON-FRI", zone = "Europe/Paris")', '0 0 9 * * MON-FRI', 'spring', 'Europe/Paris'],
    ['cron(0 10 * * ? *)', '0 10 * * ? *', 'aws', 'UTC'], ['CRON_TZ=Asia/Tokyo 0 9 * * 1', '0 9 * * 1', 'unix', 'Asia/Tokyo'], ['0 0 12 * * ?', '0 0 12 * * ?', 'quartz', null],
    ['0 15 10 ? * 6L 2027-2030', '0 15 10 ? * 6L 2027-2030', 'quartz', null], ['"0 4 * * *"', '0 4 * * *', 'unix', null], ['@daily', '0 0 * * *', 'unix', null], ['#0 5 * * * x', '0 5 * * *', 'unix', null], ['0 2 * * mon#1', '0 2 * * mon#1', 'unix', null]
  ]) {
    const r = C.read(t); eq([r.fields.join(' '), r.format, r.tz], [f, fmt, tz], t.trim());
    if (!r.nick) eq((r.before + r.after).length + t.slice(r.before.length, t.length - r.after.length).length, t.length, 'nothing lost around ' + t.trim());
  }
  eq(C.read('@reboot').fields, null, '@reboot has no times');
  const jobs = C.table('MAILTO=a@b.c\n# nightly\n0 2 * * * a\nCRON_TZ=UTC\n*/5 * * * * b\n\n0 25 * * * c\n@reboot d');
  eq(jobs.map(j => [j.line, !!j.error, j.tz]), [['0 2 * * * a', false, null], ['*/5 * * * * b', false, 'UTC'], ['0 25 * * * c', true, 'UTC'], ['@reboot d', false, 'UTC']], 'a whole crontab');
}

if (want('errors')) {
  for (const [t, field, fix] of [
    ['0 22-2 * * *', 'hour', '0 22-23,0-2 * * *'], ['0 0 * * 6-2', 'dow', '0 0 * * 6,0-2'], ['0 0 * * SAT-TUE', 'dow', '0 0 * * SAT,SUN-TUE'], ['0 0 1 nov-feb *', 'mon', '0 0 1 nov-DEC,JAN-feb *'], ['60 * * * *', 'min', '0 * * * *'], ['0 24 * * *', 'hour', '0 0 * * *'],
    ['0,,5 * * * *', 'min', '0,5 * * * *'], ['0 9', null, '0 9 * * *'], ['*/0 * * * *', 'min'], ['1.5 * * * *', 'min'], ['0 0 0 * *', 'dom'], ['0 0 32 * *', 'dom'], ['0 0 * 13 *', 'mon'], ['0 0 * * 8', 'dow'], ['0 0 * foo *', 'mon'], ['? * * * *', 'min', '* * * * *'],
    ['H 4 * * *', 'min'], ['0~30 * * * *', 'min'], ['0 0 * * 1#6', 'dow'], ['0 0 12 * * ? * *', null], ['every day', null], ['@fortnightly', null], ['rate(5 minutes)', null], ['cron(0 10 * * * *)', 'dow', '0 10 * * ? *'], ['0 0 12 ? * ?', 'dow', '0 0 12 ? * *'], ['', null]
  ]) {
    const e = fails(t); check(e && !/CRASH/.test(e.message), `refused: ${t}`, e && e.message); if (!e) continue;
    eq(e.field || null, field, `field of ${t}`); if (fix) { eq(e.fix, fix, `repair of ${t}`); check(!fails(e.fix, C.read(e.fix).format === 'spring' ? 'aws' : undefined), `the repair parses: ${e.fix}`); }
  }
  for (const t of ['*'.repeat(50000), '1,'.repeat(20000) + '1 * * * *', '\u0000 \ud83d\ude00 * * *', '- - - - -', '/ / / / /', ', , , , ,', '-1 * * * *', '1-2-3 * * * *', '*/5/5 * * * *', '# # # # #']) { const e = fails(t); check(!e || !/CRASH/.test(e.message), 'no crash on ' + t.slice(0, 20), e && e.message); }
}

if (want('formats')) {
  eq(runs('0 0 9 ? * 2-6', 3), ['2026-12-24T09:00', '2026-12-25T09:00', '2026-12-28T09:00'], 'Quartz: 2-6 is Monday to Friday');
  eq(runs('0 15 10 ? * 6#3', 2), ['2027-01-15T10:15', '2027-02-19T10:15'], 'Quartz documentation: third Friday');
  eq(runs('0 15 10 ? * 6L', 2), ['2026-12-25T10:15', '2027-01-29T10:15'], 'Quartz documentation: last Friday');
  eq(runs('0 0 8 LW * ?', 2), ['2026-12-31T08:00', '2027-01-29T08:00'], 'last working day'); eq(runs('0 0 8 15W 8 ?', 1), ['2027-08-16T08:00'], '15W on a Sunday is Monday'); eq(runs('0 0 8 1W 5 ?', 1), ['2027-05-03T08:00'], '1W on a Saturday stays in the month');
  eq(runs('0 0 8 L-3 2 ?', 1), ['2027-02-25T08:00'], 'L-3'); eq(runs('0 22-2 1 1 ? 2027', 9), ['00', '01', '02', '22', '23'].map(h => `2027-01-01T${h}:00`), 'AWS: a range over midnight, and the year ends it');
  eq(runs('0 0 0 13 * 5', 2, 'UTC', T0, 'spring'), ['2027-08-13T00:00', '2028-10-13T00:00'], 'Spring wants both days: Friday the 13th');
  eq(runs('0 0 29 2 *', 2), ['2028-02-29T00:00', '2032-02-29T00:00'], 'leap days'); eq(runs('0 0 30 2 *', 1), [], '30 February never');
  for (const e of ['30 8 * * 1-5', '0 0 * * 0,6', '*/7 9-17 * 6 *', '0 0 1 */3 *', '0 0 L * *', '0 0 * * 5#2', '0 0 * * 0', '5 4 * * 4-6', '0 0 * * 3L', '0 0 15W * *']) for (const to of ['quartz', 'spring', 'aws']) {
    const out = C.convert(load(e).s, to), back = C.convert(load(out, to).s, 'unix'), exp = runs(e, 12);
    eq(runs(out, 12, 'UTC', T0, to), exp, `${e} as ${to}: ${out}`); eq(runs(back, 12), exp, `and back: ${back}`);
  }
  for (const [e, as, to] of [['0 0 1 * 1', 'unix', 'quartz'], ['*/10 * * * * *', 'spring', 'unix'], ['0 0 0 1 1 ? 2027', 'quartz', 'unix'], ['0 0 0 13 * 5', 'spring', 'unix']]) { let ok = false; try { C.convert(load(e, as).s, to); } catch (x) { ok = x instanceof C.CronError; } check(ok, `${e} cannot be ${to}, and says so`); }
}

if (want('zones')) {
  const B = 'Europe/Berlin', at = (e, tz, from, n) => C.next(load(e).s, tz, from, n).map(x => iso(x.t) + (x.note ? ' ' + x.note : ''));
  eq(at('30 2 * * *', B, Date.UTC(2027, 2, 27, 12), 2), ['2027-03-28T01:00 late', '2027-03-29T00:30'], 'the skipped 02:30 runs at 03:00');
  eq(at('*/30 2 * * *', B, Date.UTC(2027, 2, 27, 12), 1), ['2027-03-29T00:00'], 'with a star it waits for the next day');
  eq(at('30 2 * * *', B, Date.UTC(2027, 9, 30, 12), 2), ['2027-10-31T00:30 once', '2027-11-01T01:30'], 'the doubled 02:30 runs once');
  eq(at('30 * * * *', B, Date.UTC(2027, 9, 30, 23, 31), 4), ['2027-10-31T00:30 first', '2027-10-31T01:30 second', '2027-10-31T02:30', '2027-10-31T03:30'], 'every hour is every hour');
  eq(at('30 2 * * *', 'America/New_York', Date.UTC(2027, 2, 13, 12), 2), ['2027-03-14T07:00 late', '2027-03-15T06:30'], 'New York');
  eq(at('15 2 * * *', 'Australia/Lord_Howe', Date.UTC(2027, 9, 2, 0), 2), ['2027-10-02T15:30 late', '2027-10-03T15:15'], 'Lord Howe moves by half an hour');
  eq(at('0 0 * * 1', 'Asia/Kolkata', T0, 1), ['2026-12-27T18:30'], 'the weekday is the zone\'s'); eq(at('0 0 1 1 *', 'Pacific/Kiritimati', T0, 1), ['2026-12-31T10:00'], 'far ahead of UTC');
}

if (want('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const server = createServer((q, a) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f)) return a.writeHead(404).end(); a.writeHead(200, {'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html'}).end(readFileSync(f)); });
  await new Promise(go => server.listen(0, '127.0.0.1', go));
  const url = `http://127.0.0.1:${server.address().port}/tools/cron_expression_builder.html`, browser = await chromium.launch();
  const context = await browser.newContext({viewport: {width: 360, height: 740}, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/Berlin', permissions: ['clipboard-read', 'clipboard-write']});
  const p = await context.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (!r.url().startsWith('http://127.0.0.1')) errors.push('asked ' + r.url()); });
  const text = id => p.locator('#' + id).innerText(), q = () => p.locator('#q').inputValue(), type = v => p.fill('#q', v), clip = () => p.evaluate(() => navigator.clipboard.readText());
  const pick = l => p.locator('label.chip', {hasText: new RegExp(`^${l}$`)}).click();
  await p.goto(url); eq([await q(), await text('say')], ['30 8 * * 1-5', 'At 08:30, Monday to Friday'], 'the example');
  check(await p.evaluate(() => document.querySelector('#first b').getBoundingClientRect().bottom < 330), 'the next run is high on the first phone screen');
  eq(await p.evaluate(() => [...document.querySelectorAll('.card')].flatMap(c => [...c.querySelectorAll('button,input,select')].filter(x => x.offsetWidth && x.getBoundingClientRect().right > c.getBoundingClientRect().right).map(x => x.id))), [], 'no control sticks out of its card');
  await p.click('#utc'); check(/09:30 your time/.test(await text('first')), 'one tap for a server on UTC'); await p.selectOption('#tz', 'Europe/Berlin');
  await pick('Sa'); eq(await q(), '30 8 * * 1-6', 'a day more'); await p.fill('#time', '17:05'); eq(await q(), '5 17 * * 1-6', 'another time');
  await pick('Minutes'); await p.selectOption('#n', '15'); await p.selectOption('#h1', '9'); eq(await q(), '*/15 9-17 * * 1-6', 'every 15 minutes in working hours');
  await pick('Months'); await p.selectOption('#dom', 'L'); eq(await q(), '5 17 L * *', 'last day of the month'); check(/Linux cron does not know L/.test(await text('notes')), 'and that crontab lacks it');
  await p.fill('#f_dom', '1'); eq([await q(), await text('say')], ['5 17 1 * *', 'At 17:05, on the 1st of the month'], 'field by field');
  await p.locator('#ex button', {hasText: 'Weekends'}).click(); eq([await q(), await p.locator('input[value=week]').isChecked(), await p.locator('#dow input:checked').count()], ['0 0 * * 0,6', true, 2], 'an example moves the builder too');
  await p.selectOption('#fmt', 'quartz'); eq([await q(), await text('say')], ['0 0 0 ? * SAT,SUN', 'At 00:00, on Saturday and Sunday'], 'for Quartz');
  await pick('Mo'); eq(await q(), '0 0 0 ? * MON,SAT,SUN', 'the builder writes Quartz'); await p.selectOption('#fmt', 'aws'); check(/always count in UTC/.test(await text('notes')) && /0 12 \* \* \? \*/.test(await text('ex')), 'AWS: a word about UTC, and examples written for it'); await p.click('#copy'); eq(await clip(), 'cron(0 0 ? * MON,SAT,SUN *)', 'copied for AWS');
  await type('0 22-2 * * *'); check(/backwards/.test(await text('say')) && await p.locator('#copy').isDisabled(), 'an error, nothing to copy'); await p.click('#fix'); eq(await q(), '0 22-23,0-2 * * *', 'repaired with one tap');
  await type('0 9 * * 1 /bin/secret --key=abc'); await p.selectOption('#tz', 'America/New_York'); check(/15:00 your time/.test(await text('runs')), 'New York and the visitor\'s own time');
  await pick('Tu'); eq(await q(), '0 9 * * 1,2 /bin/secret --key=abc', 'the command stays in the line'); await p.click('#copy'); eq(await clip(), '0 9 * * 1,2', 'the expression is copied');
  check(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('secret'), 'the command is not stored');
  await p.reload(); eq([await q(), await p.locator('#tz').inputValue()], ['0 9 * * 1,2', 'America/New_York'], 'still there after a reload');
  await p.click('#link'); const link = await clip(); const p2 = await (await browser.newContext({timezoneId: 'Asia/Tokyo'})).newPage(); await p2.goto(link); eq([await p2.locator('#q').inputValue(), await p2.locator('#tz').inputValue()], ['0 9 * * 1,2', 'America/New_York'], 'a link opens it elsewhere');
  await p.evaluate(() => { const d = new DataTransfer(); d.setData('text', '0 2 * * * a\n*/5 * * * * b\n@reboot c'); document.getElementById('q').dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true})); });
  eq(await p.locator('#jobs button').count(), 3, 'a pasted crontab lists its jobs'); await p.locator('#jobs button').nth(1).click(); eq([await q(), await text('say')], ['*/5 * * * * b', 'Every 5 minutes'], 'and opens one');
  await p.locator('#jobs button').nth(2).click(); eq(await text('say'), 'Once, each time the server starts', '@reboot');
  for (const v of ['0 0 30 2 *', '', '*/10 * * * * *', '30 0 1,15 1-6 MON-FRI', '@yearly', 'x']) { await type(v); check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scrolling with “${v}”`); }
  await p.evaluate(() => localStorage.setItem('cron_builder', '{"e":5,"z":"No/Where","f":"x","h12":"y"')); await p.reload(); eq(await q(), '30 8 * * 1-5', 'a damaged save starts afresh');
  eq(errors, [], 'no errors, nothing sent'); await browser.close(); server.close();
}
console.log(`\n${passes} passed, ${failures} failed`); process.exit(failures ? 1 : 0);
