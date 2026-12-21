#!/usr/bin/env node
// Test suite for tools/stopwatch.html (Online Stopwatch with Laps).
//
// The stopwatch promises that a time runs from press to press (not from when the browser got round to it), that it
// survives sleep, reload, a closed tab and a changed computer clock, that figures are cut (never rounded up) to
// 0.01 s, that lap times printed in the table always add up to the total, that no press loses anything (undo), and
// that what is copied or exported is what is on screen. Expected values are worked by hand; the `clock` ones are the
// old page's measured outputs and the ones that can be checked against Date's ISO time are.
//
//   node test/stopwatch.mjs                  # everything (page needs Playwright's Chromium, no server)
//   node test/stopwatch.mjs core             # the Node suites only
//   node test/stopwatch.mjs clock time page  # named suites
//
// Suites: clock, delta, time, laps, stats, export, parse, load (these are `core`), page.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import http from 'http';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE = ['clock', 'delta', 'time', 'laps', 'stats', 'export', 'parse', 'load'];
const args = process.argv.slice(2).flatMap(a => a === 'core' ? NODE : [a]);
const suites = args.length ? args : [...NODE, 'page'];
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = n => { if (!suites.includes(n)) return false; console.log(`=== ${n} ===`); return true; };

const html = readFileSync(join(ROOT, 'tools/stopwatch.html'), 'utf8');
const ctx = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports;
const W0 = 1.8e12, at = (ms, skew = 0, o = 1) => ({w: W0 + ms + skew, p: 5000 + ms, o});
const watch = (laps, end, names = []) => ({...C.blank(), start: W0, acc: end, laps: laps.map((t, i) => ({t, n: names[i] || ''}))});
const nums = t => t.rows.map(r => [r.lap, r.total]);

if (section('clock')) {
  for (const [ms, want] of [[0, '00:00:00.00'], [9, '00:00:00.00'], [10, '00:00:00.01'], [59999, '00:00:59.99'], [60000, '00:01:00.00'], [3599999, '00:59:59.99'],
    [3600000, '01:00:00.00'], [86400000, '24:00:00.00'], [90061230, '25:01:01.23'], [360000000, '100:00:00.00'], [3600000000, '1000:00:00.00']]) eq(C.long(ms), want, `long ${ms}`);
  for (const [ms, want] of [[0, '0:00.00'], [9999, '0:09.99'], [59999, '0:59.99'], [60000, '1:00.00'], [599990, '9:59.99'], [3599999, '59:59.99'], [3600000, '1:00:00.00'], [93784560, '26:03:04.56']]) eq(C.fmt(ms), want, `fmt ${ms}`);
  let bad = 0; for (let i = 0; i < 20000; i++) { const ms = (i * 7919) % 86400000; if (C.long(ms) !== new Date(ms).toISOString().slice(11, 22)) bad++; }
  eq(bad, 0, '20 000 times agree with ISO time of day');
}
if (section('delta')) for (const [ms, want] of [[0, '±0.00'], [10, '+0.01'], [-1500, '−1.50'], [59990, '+59.99'], [60000, '+1:00.00'], [-90500, '−1:30.50'], [3600000, '+1:00:00.00']]) eq(C.delta(ms), want, `delta ${ms}`);

if (section('time')) {
  let s = C.start(C.blank(), at(0));
  eq(C.elapsed(s, at(1234.9)), 1234, 'whole milliseconds, cut');
  eq(C.elapsed(C.start(C.blank(), at(50), 5000), at(50)), 50, 'a start counts from the press, 50 ms before it was handled');
  eq(C.stop(s, at(1050), 6000).acc, 1000, 'a stop counts from the press');
  eq(C.elapsed(s, at(0), 4990), 0, 'never below zero');
  s = C.start(C.stop(s, at(2000)), at(12000)); eq(C.elapsed(s, at(13000)), 3000, 'a pause is not counted');
  eq(s.start, W0, 'the first start stays');
  s = C.start(C.blank(), at(0)); eq(C.elapsed(s, at(5000, 3600e3)), 3605000, 'sleep: the wall clock ran ahead, the time counts');
  eq(C.observe(s, at(5000, 3600e3)).slept, 3600000, 'and is reported');
  eq(C.elapsed(s, at(6000, 3600e3)), 3606000, 'and counted once');
  s = C.start(C.blank(), at(0)); C.observe(s, at(5000, -7200e3)); eq(C.elapsed(s, at(6000, -7200e3)), 6000, 'the clock set back two hours changes nothing');
  s = C.start(C.blank(), at(0)); for (let i = 1; i <= 3600; i++) C.observe(s, at(i * 1000, i * .5)); eq(C.elapsed(s, at(3600000, 1800)), 3600000, 'slow clock correction is ignored');
  s = C.start(C.blank(), at(0)); C.observe(s, at(4000)); eq(C.elapsed(s, {w: W0 + 864e5, p: 20, o: 2}), 86400000, 'a new page load a day later: wall clock');
  eq(C.elapsed(s, {w: W0 - 1e6, p: 20, o: 2}), 4000, 'a new page load with the clock set back keeps what was saved');
  eq(C.observe(s, {w: W0 - 1e6, p: 20, o: 2}).back, true, 'and says so');
  s = C.start(C.blank(), at(0)); const snap = C.clone(s); s = C.stop(s, at(5000)); eq(C.elapsed(C.back(snap, s), at(9000)), 9000, 'undo stop: as if never stopped');
  s = C.lap(snap, at(3000)); eq(C.elapsed(s, at(2990)), 3000, 'never below the last lap');
  eq([C.lap(C.blank(), at(1)).laps.length, C.stop(C.blank(), at(1)).acc, C.start(snap, at(9)) === snap], [0, 0, true], 'presses that mean nothing do nothing');
  const named = C.clone(s); named.laps[0].n = 'Ana'; eq(C.back(s, named).laps[0].n, 'Ana', 'undo keeps a name typed since');
}
if (section('laps')) {
  eq(nums(C.table(watch([129760, 261480], 412550), 0)), [[129760, 129760], [131720, 261480], [151070, 412550]], 'the stretch to the stop is a lap');
  eq(C.table(watch([1000], 1000), 0).rows.length, 1, 'but not an empty one');
  eq(C.table(watch([1000], 1009), 0).rows.length, 1, 'nor one shorter than 0.01 s');
  eq(C.table(watch([], 5000), 0).rows.length, 0, 'no lap pressed: no table');
  eq(nums(C.table(watch([1009, 2018, 3027], 3027), 0)), [[1000, 1000], [1010, 2010], [1010, 3020]], 'laps are differences of printed totals');
  let bad = 0, seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  for (let k = 0; k < 500; k++) { let t = 0; const ls = Array.from({length: 1 + k % 30}, () => t += Math.floor(rnd() * 200000)), T = C.table(watch(ls, t + Math.floor(rnd() * 3000)), 0); let sum = 0; for (const r of T.rows) { sum += r.lap; if (sum !== r.total || r.lap < 0) bad++; } }
  eq(bad, 0, '500 random runs: the lap column adds up to the total column');
  const T = C.table(watch([0, 1000, 2000], 2000), 0); eq(nums(T), [[0, 0], [1000, 1000], [1000, 2000]], 'a lap at 0'); eq(T.rows.map(r => r.delta), [null, 1000, 0], 'deltas to the lap before');
  const run = C.lap(C.start(C.blank(), at(0)), at(4000)); eq(C.table(run, 0, at(5500)).now, {lap: 1500, total: 5500}, 'the running lap'); eq(C.live(run, at(5500)), {lap: 1500, total: 5500}, 'the same from live()');
}
if (section('stats')) {
  let t = C.table(watch([129760, 261480, 412550, 551450, 680630, 822070], 822070), 0);
  eq([t.rows.find(r => r.mark === 'best').i, t.rows.find(r => r.mark === 'worst').i], [4, 2], 'fastest and slowest'); eq(C.fmt(C.round(t.stats.avg)), '2:17.01', 'average');
  t = C.table(watch([129760, 261480, 412550, 551450, 680630, 822070], 822070), 135000);
  eq([t.stats.best.i, t.stats.worst.i, t.rows[1].delta], [1, 2, -3280], 'closest to and furthest from a target, either side of it');
  t = C.table(watch([0, 1000, 2000], 2000), 0); eq([C.round(t.stats.avg), t.stats.sd.toFixed(1)], [670, '471.4'], 'average rounds to the nearest 0.01 s; population deviation');
  eq(t.rows.map(r => r.mark), ['best', 'worst', 'worst'], 'ties are all marked');
  t = C.table(watch([2000, 4000], 4000), 0); eq(t.rows.map(r => r.mark), ['', ''], 'equal laps: none marked'); eq(t.stats.sd, 0, 'no spread');
  t = C.table({...watch([2000, 5000], 5400), leave: true}, 0); eq([t.stats.count, t.stats.total, t.rows[2].off], [2, 5000, true], 'a last stretch left out');
  t = C.table(watch([60000, 118000], 119500), 0); eq([t.stats.count, t.rows[2].off], [2, true], 'the reach to Stop is not a lap'); eq(t.stats.fast.i, 1, 'nor the fastest');
  eq(C.table({...watch([60000, 118000], 119500), leave: false}, 0).stats.count, 3, 'unless the person counts it');
  eq(C.table(watch([60000, 118000], 147000), 0).stats.count, 3, 'half the shortest lap is long enough');
  eq(C.table(watch([3000, 3000, 5500], 5500), 2000).rows.map(r => r.delta), [1000, -2000, 500], 'the old page\'s target sample');
}
if (section('export')) {
  eq(C.text(watch([], 822070), 0), '13:42.07', 'no laps: the time alone');
  eq(C.text(watch([3950, 9910, 14860], 14860, ['', 'Zoë']), 0), 'Lap 1: 0:03.95, fastest\nLap 2 Zoë: 0:05.96, slowest\nLap 3: 0:04.95\nTotal: 0:14.86, average 0:04.95\n', 'text for a chat');
  eq(C.text(watch([5940, 13810], 13810), 6500), 'Target: 0:06.50 per lap\nLap 1: 0:05.94 (−0.56), closest to target\nLap 2: 0:07.87 (+1.37), furthest from target\nTotal: 0:13.81, average 0:06.91\n', 'with a target');
  eq(C.htmlTable(watch([1000, 1000], 1000, ['<b>&']), 0), '<table><tr><td>Lap</td><td>Lap Time</td><td>Total Time</td><td>Delta to previous (s)</td><td>Name</td></tr><tr><td>1</td><td>00:00:01.00</td><td>00:00:01.00</td><td>—</td><td>&lt;b&gt;&amp;</td></tr><tr><td>2</td><td>00:00:00.00</td><td>00:00:01.00</td><td>-1.00</td><td></td></tr></table>', 'table for a spreadsheet, names escaped');
  const race = watch([5020, 7020, 8020], 9220, ['Ana', 'Björn', 'Zoë']);
  eq(C.text(race, 0, true), '1. Ana: 0:05.02\n2. Björn: 0:07.02\n3. Zoë: 0:08.02\n', 'finishers: the time since Start, the press on Stop left out');
  eq(C.text({...race, leave: false}, 0, true).split('\n')[3], '4. 0:09.22', 'or counted');
  eq(C.csv(race, 0, false, true), '\ufeffPlace,Name,Finish Time,Behind first (s)\r\n1,Ana,00:00:05.02,0.00\r\n2,Björn,00:00:07.02,2.00\r\n3,Zoë,00:00:08.02,3.00\r\n', 'finishers as CSV');
  check(C.htmlTable(race, 0, true).includes('<td>2</td><td>Björn</td><td>00:00:07.02</td><td>2.00</td>'), 'finishers as a table');
  const c = C.csv(watch([61230, 90000], 90000, ['Müller, "Jo"']), 60000);
  eq(c, '\ufeffLap,Lap Time,Total Time,Delta to target (s),Name,Lap (s),Total (s)\r\n1,00:01:01.23,00:01:01.23,+1.23,"Müller, ""Jo""",61.23,61.23\r\n2,00:00:28.77,00:01:30.00,-31.23,,28.77,90.00\r\n', 'CSV');
  eq(C.csv(watch([5940, 13810], 13810, ['', 'a, b']), 6500, true), '\ufeffLap;Lap Time;Total Time;Delta to target (s);Name;Lap (s);Total (s)\r\n1;00:00:05,94;00:00:05,94;-0,56;;5,94;5,94\r\n2;00:00:07,87;00:00:13,81;+1,37;"a, b";7,87;13,81\r\n', 'CSV where decimals take a comma');
}
if (section('parse')) {
  for (const [t, want] of [['0:02', 2000], ['0002', 2000], ['1:30', 90000], [' 1 : 30 ', 90000], ['90', 90000], ['90s', 90000], ['90 sec', 90000], ['1:30.5', 90500], ['1:30,5', 90500], ['1m30', 90000], ['1m30s', 90000], ['1 min 30 s', 90000], ['1.5 min', 90000], ['1,5min', 90000], ['2h', 7200000], ['1h 2m 3s', 3723000], ['1:02:03', 3723000], ['90:00', 5400000], ['12:30', 750000], [' 0:06,5 min ', 6500], ['1:30 min', 90000], ['0:45 sec.', 45000], ['１：３０', 90000], ["1'30\"", 90000], ['0.01', 10], ['2 minutes', 120000]]) eq(C.parse(t).ms, want, `"${t}"`);
  for (const t of ['0', '00:00', '1:3x', '-5', 'abc', '99:99', '1:75', '1:90:00', ':', '1:', '1e5', '101h', '9'.repeat(400), 's', 'min', '0.001']) check(C.parse(t).error && !C.parse(t).ms, `"${t.slice(0, 12)}" is refused in words`, JSON.stringify(C.parse(t)));
  eq([C.parse(''), C.parse('  \t')], [{empty: true}, {empty: true}], 'empty is no target, not an error');
}
if (section('load')) {
  const s = watch([1000, 2000], 2500, ['x']); eq(C.load(JSON.parse(JSON.stringify(s))), s, 'round trip');
  for (const b of [null, 1, 'x', {}, {laps: []}, {...s, acc: null}, {...s, acc: -1}, {...s, laps: [{t: 5}, {t: 1}]}, {...s, laps: [null]}]) eq(C.load(b), null, 'damaged: ' + JSON.stringify(b)?.slice(0, 40));
  const big = watch(Array.from({length: 20000}, (_, i) => (i + 1) * 1000), 2e7), t0 = performance.now(); C.text(big, 0); C.csv(big, 0); C.table(big, 0); check(performance.now() - t0 < 1500, '20 000 laps in well under a second and a half');
}

if (section('page')) {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml'};
  const server = http.createServer((q, r) => { try { const f = decodeURIComponent(q.url.split('?')[0]); r.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); r.end(readFileSync(join(ROOT, f))); } catch { r.statusCode = 404; r.end(); } });
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`, url = base + '/tools/stopwatch.html', b = await chromium.launch();
  const open = async (o = {}, init) => {
    const c = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'], ...o}), p = await c.newPage(); p.setDefaultTimeout(6000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); p.on('request', q => { if (!/^(data|blob):/.test(q.url()) && !q.url().startsWith(base)) p.errs.push('request ' + q.url()); });
    if (init) await p.addInitScript(init); await p.goto(url); return p;
  };
  const ms = t => t.split(':').reduce((a, x) => a * 60 + +x, 0) * 1000, clock = p => p.locator('#clock').innerText().then(t => ms(t.replace(/\s/g, '')));
  const done = async p => { eq(p.errs, [], 'no errors, no off-site request'); await p.context().close(); };
  const parts = [
    async () => { // presses, laps, copy, undo, reload
      const p = await open();
      eq(await p.locator('#count').innerText(), 'Example (yours will be here)', 'an example on arrival');
      check(await p.evaluate(() => document.documentElement.scrollWidth <= 390 && document.getElementById('main').getBoundingClientRect().bottom < 500), 'fits a phone, Start above the fold');
      const t0 = Date.now(); await p.tap('#main'); await p.waitForTimeout(400); await p.tap('#lap'); await p.waitForTimeout(300); await p.tap('#lap'); await p.waitForTimeout(250); await p.tap('#main'); const real = Date.now() - t0;
      const shown = await clock(p); check(shown > 940 && shown <= real, 'the time lies within the real one', `${shown} of ${real}`);
      eq((await p.locator('#count').innerText()).split(',')[0], '3 laps', 'two presses and the stretch to the stop');
      await p.locator('#rows button:visible').tap(); eq((await p.locator('#count').innerText()).split(',')[0], '2 laps', 'the last stretch left out'); await p.locator('#rows button:visible').tap();
      await p.locator('#rows input:visible').last().fill('Zoë'); await p.tap('#copy'); await p.waitForTimeout(80);
      const got = await p.evaluate(async () => { const [c] = await navigator.clipboard.read(); return Promise.all(['text/plain', 'text/html'].map(async k => (await c.getType(k)).text())); });
      const lines = got[0].trim().split('\n'); eq([lines.length, /^Lap 1 Zoë: /.test(lines[0]), ms(lines[3].match(/Total: ([\d:.]+)/)[1])], [4, true, shown], 'the copy is what is on screen'); check((got[1].match(/<tr>/g) || []).length === 4, 'and a table for spreadsheets');
      const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#csv')]); check(/^stopwatch-\d{4}-\d\d-\d\d-\d{4}\.csv$/.test(dl.suggestedFilename()), 'CSV file name');
      await p.reload(); eq([await clock(p), await p.locator('#rows input:visible').last().inputValue()], [shown, 'Zoë'], 'a stopped time survives a reload');
      await p.tap('#reset'); eq([await clock(p), await p.locator('#count').innerText(), await p.locator('#msg').innerText()], [0, 'No laps', 'Undo reset brings your times back.'], 'reset, and how to take it back'); await p.reload(); await p.tap('#undo'); eq(await clock(p), shown, 'reset undone, even after a reload');
      await p.tap('#main'); await p.waitForTimeout(100); await p.tap('#main'); const s1 = await clock(p); await p.waitForTimeout(300); await p.tap('#undo'); await p.waitForTimeout(50);
      check(await clock(p) >= s1 + 340, 'undo stop counts the gap'); await p.getByText('Put it back').tap(); eq(await clock(p), s1, 'and can be put back');
      check(await p.evaluate(() => { const l = document.querySelector('.laps'); return l.scrollWidth <= l.clientWidth; }), 'the table is no wider than the phone');
      await done(p);
    },
    async () => { // running across a reload; keys
      const p = await open({viewport: {width: 1280, height: 800}, hasTouch: false});
      await p.keyboard.press('Space'); await p.waitForTimeout(200); await p.keyboard.press('l'); await p.reload(); await p.waitForTimeout(150);
      check(await clock(p) >= 350, 'keeps running across a reload'); eq(await p.locator('#mainT').innerText(), 'Stop', 'and shows it');
      await p.locator('#rows input:visible').first().focus(); await p.keyboard.type('l r t'); eq([await p.locator('#rows input:visible').first().inputValue(), await p.locator('#mainT').innerText()], ['l r t', 'Stop'], 'typing a name presses nothing');
      const box = await p.locator('#lap').boundingBox(); await p.mouse.click(box.x + 20, box.y + 20); await p.keyboard.type('!'); eq(await p.locator('#rows input').last().inputValue(), 'l r t!', 'Lap does not interrupt a name'); await p.keyboard.press('Enter');
      eq(await p.locator('#rows tr').count(), 3, 'one click is one lap');
      await p.evaluate(() => { for (let i = 0; i < 9; i++) dispatchEvent(new KeyboardEvent('keydown', {key: 'l', code: 'KeyL', repeat: true})); dispatchEvent(new KeyboardEvent('keydown', {key: 'r', code: 'KeyR', ctrlKey: true})); });
      eq(await p.locator('#rows tr').count(), 3, 'a held key and Ctrl+R do nothing');
      await p.locator('#main').focus(); await p.keyboard.press('Space'); eq(await p.locator('#mainT').innerText(), 'Continue', 'Space on the focused button stops once');
      await p.keyboard.press('Control+z'); eq(await p.locator('#mainT').innerText(), 'Stop', 'Ctrl+Z'); await p.keyboard.press('Enter'); eq(await p.locator('#mainT').innerText(), 'Continue', 'Enter');
      await p.evaluate(() => document.getElementById('main').click()); eq(await p.locator('#mainT').innerText(), 'Stop', 'a screen reader\'s click');
      await p.locator('h1').click(); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('f'); eq(await p.locator('.laps').isVisible(), false, 'full screen'); await p.keyboard.press('f'); eq(await p.locator('.laps').isVisible(), true, 'and back');
      const q = await p.context().newPage(); await q.goto(url); await q.locator('#main').click(); await p.waitForTimeout(80); eq(await clock(p), await clock(q), 'two tabs show one stopwatch');
      await done(p);
    },
    async () => { // target
      const p = await open({hasTouch: false}); await p.keyboard.press('t'); await p.keyboard.type('1:3x'); eq(await p.locator('#tgMsg').innerText(), 'Not a time. Type 1:30, or 90 for seconds.', 'a target that is not a time');
      await p.reload(); eq(await p.locator('#target').inputValue(), '1:3x', 'is kept'); await p.locator('#target').fill('0.3'); await p.keyboard.press('Enter'); await p.keyboard.press('Space'); await p.waitForTimeout(100); check(/to target/.test(await p.locator('#msg').innerText()), 'counts to the target');
      await p.waitForTimeout(350); check(/over target/.test(await p.locator('#msg').innerText()), 'and past it'); await p.keyboard.press('l'); check(/^\+0\.\d\d$/.test(await p.locator('#rows .d').first().innerText()), 'lap against target');
      await p.waitForTimeout(400); await p.keyboard.press('Space'); await p.locator('#rows input').first().fill('last'); await p.reload(); eq(await p.locator('#rows input').first().inputValue(), 'last', 'the lap Stop ended can be named');
      await p.locator('#tgOff').click(); eq(await p.locator('#rows .d').last().innerText(), '', 'target removed: rows follow'); await done(p);
    },
    async () => { // finishers, chosen before or after
      const p = await open(); await p.getByText('Finishers', {exact: true}).tap(); await p.tap('#main'); await p.waitForTimeout(300); await p.getByRole('button', {name: 'Finish', exact: true}).tap(); await p.waitForTimeout(120); await p.tap('#lap'); await p.waitForTimeout(100); await p.tap('#main');
      eq(await p.locator('#count').innerText(), '2 finishers', 'the press on Stop is no finisher'); await p.getByText('Count it').first().tap(); eq(await p.locator('#count').innerText(), '3 finishers', 'unless it is counted'); await p.getByRole('button', {name: 'Not a finish'}).tap(); await p.locator('#rows input').last().fill('Ana'); await p.tap('#copy'); await p.waitForTimeout(80);
      const [z, y] = await p.locator('#rows tr:not(.off) td:nth-child(2) span:first-child').allInnerTexts();
      eq(await p.evaluate(() => navigator.clipboard.readText()), `1. Ana: ${y}\n2. ${z}\n`, 'copied as finishing times');
      await p.reload(); eq(await p.locator('#mFin').getAttribute('aria-pressed'), 'true', 'the choice is kept'); await p.getByText('Laps', {exact: true}).tap(); check(/laps/.test(await p.locator('#count').innerText()) && await p.locator('#rows input').last().inputValue() === 'Ana', 'the same presses read as laps'); await done(p);
    },
    async () => { // blocked storage; blocked clipboard; a day, many laps
      const p = await open({}, () => { Object.defineProperty(window, 'localStorage', {get() { throw new Error('no'); }}); Object.defineProperty(navigator, 'clipboard', {value: undefined}); document.execCommand = () => false; });
      p.errs.length = 0; await p.tap('#main'); check(/blocks saving/.test(await p.locator('#msg').innerText()), 'says when it cannot save'); await p.tap('#copy'); await p.waitForTimeout(50); check(/Copying is blocked/.test(await p.locator('#msg').innerText()), 'says when it cannot copy'); await p.context().close();
    },
    async () => {
      const p = await open({}, () => { const w = Date.now() - 864e5, laps = Array.from({length: 3000}, (_, i) => ({t: (i + 1) * 20000, n: ''}));
        localStorage.setItem('gptgames.stopwatch.v1', JSON.stringify({s: {run: true, acc: 6e7, w, p: 1, o: 1, laps, start: w - 6e7, stop: null, leave: false, last: 'lap'}, u: null, target: '', opt: {}})); });
      const c = await clock(p); check(c >= 146400000 && c < 146405000, 'a day away counts', String(c)); check(/Kept counting/.test(await p.locator('#msg').innerText()), 'and is said');
      check(await p.evaluate(() => document.getElementById('clock').scrollWidth <= 358 && document.documentElement.scrollWidth <= 390), 'a long time still fits');
      const dt = await p.evaluate(() => { const t = performance.now(); for (let i = 0; i < 5; i++) document.getElementById('lap').click(); return (performance.now() - t) / 5; }); check(dt < 100, '3000 laps: a press stays quick', dt + ' ms');
      eq(await p.locator('#rows tr').count(), 201, 'the newest 200 rows'); await p.locator('#all').tap(); eq(await p.locator('#rows tr .nm b').evaluateAll(a => a.every((e, i) => +e.textContent === a.length - i)), true, 'all rows, in order'); await done(p);
    },
  ];
  const r = await Promise.allSettled(parts.map(f => f())); r.forEach((x, i) => x.status === 'rejected' && check(false, `page part ${i + 1} ran`, x.reason.message.slice(0, 400)));
  await b.close(); server.close();
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
