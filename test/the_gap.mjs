#!/usr/bin/env node
// Test suite for tools/the_gap.html (reaction time and attention test).
//
// The page promises that a time runs from the frame that shows the signal to the press (not to letting go), that a
// press before the signal or too soon after it never enters the median, that what it says about a run follows from the
// presses listed, that every run ever saved under `the_gap_sessions_v1` (the page of 2026-06 included) still opens, and that
// neither a second tab nor a damaged save loses one. Expected values are worked by hand; the curve is compared with a
// numerical convolution of a bell and an exponential, which is what it is by definition.
//
//   node test/the_gap.mjs            # everything, about 25 seconds (page needs Playwright's Chromium, own server)
//   node test/the_gap.mjs core       # without a browser
//
// Not covered: how late a real screen, touchscreen or loudspeaker is. The page says so instead of correcting for it.

import {readFileSync, existsSync, statSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import http from 'http';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), wants = n => !args.length || args.includes(n);
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, by, what) => check(Math.abs(got - want) <= by, what, `got ${got}, want ${want} ± ${by}`);

const html = readFileSync(join(ROOT, 'tools/the_gap.html'), 'utf8');
const C = vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';Core');
// 0 = pressed before the signal, -1 = no press
const run = (ts, mode = 'color', x = {}) => ({id: 1766570400000, mode, trials: ts.map(t => t === -1 ? {time: 3000, miss: true, jump: false} : {time: t, jump: !t}), ...x});
const sum = (...a) => C.summary(run(...a));

if (wants('core')) {
  console.log('=== core ===');
  // which presses count
  eq([0, 1, 149, 150, 499, 500, 2999, 3000, 60000].map(t => C.kind(run([t]).trials[0], 'color')), ['jump', 'guess', 'guess', 'ok', 'ok', 'ok', 'ok', 'miss', 'miss'], 'limits for the eye');
  eq([99, 100].map(t => C.kind({time: t}, 'sound')), ['guess', 'ok'], 'limits for the ear');

  // figures, by hand
  const a = sum([240, 250, 260, 255, 245, 252]);
  eq([a.n, a.median, a.half, a.early, a.lapses, a.fastest, a.slowest, a.style], [6, 251, [246, 254], 0, 0, 240, 260, 'steady'], 'six presses'); near(a.sd, 7.118, .001, 'their standard deviation');   // sqrt(253.33 / 5)
  eq(sum([200, 300]).median, 250, 'even count: the mean of the middle two'); eq(sum([201, 202]).median, 202, 'rounded once, half up');
  eq([sum([]).n, sum([]).median, sum([0, 0]).early], [0, undefined, 2], 'nothing in time');
  eq([sum([200]).sd, sum([200, 210]).sd, sum([200, 210, 220]).sd], [undefined, undefined, 10], 'no spread below three presses');
  const m = sum([250, 0, 260, -1, 120, 505, 240, 255]);
  eq([m.all, m.n, m.early, m.jumps, m.guesses, m.misses, m.lapses, m.answered], [8, 5, 2, 1, 1, 1, 2, 6], 'early, missed and slow ones are told apart');
  eq(m.median, 255, 'guesses, early and missed ones stay out of the median');
  eq(sum([250, 250, 250, 250, 250, 60000]).median, 250, 'a minute away from the desk is a miss, not a reaction');
  eq([C.wait('1.5'), C.median([3, 1, 2])], [1500, 2], 'median does not mind the order');

  // verdict
  const style = (...t) => C.summary(run(t)).style;
  eq(style(250, 250, 250, 250, 250), undefined, 'none below six');
  eq(style(250, 250, 250, 250, 250, 250), 'steady', 'all the same');
  eq(style(200, 420, 230, 480, 210, 380), 'patchy', 'far apart');
  eq(style(250, 310, 270, 340, 230, 300), 'fair', 'in between');
  eq(style(250, 250, 250, 250, 250, 250, 100, 90, 120), 'guessing', 'three of nine too early');
  eq(style(250, 250, 250, 250, 250, 250, 250, 500), 'patchy', 'one lapse is not steady');
  eq(style(250, 251, 250, 252, 250, 250, -1), 'fair', 'one miss is not steady'); eq(style(250, 251, 250, 252, 250, 250, -1, -1), 'patchy', 'two misses');
  check(C.verdict(run([250, 255, 245, 250, 260, 240, 700]))[1].includes('One slow press of 700 ms stands out. The others took 240 to 260 ms'), 'names the one slow press', C.verdict(run([250, 255, 245, 250, 260, 240, 700]))[1]);
  check(!/before the signal/.test(C.verdict(run([0, 140]))[1]), 'a press at 140 ms did not come before the signal');
  eq(C.verdict(run([-1, -1]))[1], 'No signal was answered.', 'nobody there');

  for (const t of [[250, 250, 250, 250, 250, 250, 0], [250, 250, 250, 250, 250, 250, 500], [250, 250, 250, 250, 250, 250, -1]]) check(!/The slowest/.test(C.verdict(run(t))[1]), 'does not call equal times unequal', C.verdict(run(t))[1]);

  // start against end: only what is more than chance, and lapses neither make nor hide it
  eq(C.verdict(run([250, 254, 259, 262, 268, 271, 275, 281, 290]))[0], 'Slowing down.', 'a slowdown comes first');
  eq(sum([300, 300, 300, 350, 350, 350]).drift, undefined, 'too few presses');
  eq([sum([250, 254, 259, 262, 268, 271, 275, 281, 290]).ends, sum([250, 254, 259, 262, 268, 271, 275, 281, 290]).drift, sum([290, 281, 275, 271, 268, 262, 259, 254, 250]).drift], [[254, 281], 27, -27], 'medians of the first and the last third');
  eq(sum([200, 300, 250, 260, 250, 240, 230, 330, 280]).drift, 0, '30 ms among presses 100 ms apart is no change'); eq(sum([250, 251, 252, 253, 254, 255, 256, 257, 258]).drift, 0, '6 ms are not worth a word');
  near(C.trend([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 44 / Math.sqrt(125), 1e-9, 'Mann-Kendall z of ten rising values'); near(C.trend([1, 1, 2, 2]), 3 / Math.sqrt(8.6667 - 2), 1e-3, 'with ties'); eq(C.trend([5, 5, 5]), 0, 'all equal');
  // a tester's run: 3 minutes, from about 165 to 225 ms, with a lapse early and one late. The first version said "no clear change"
  const tired = Array.from({length: 46}, (_, i) => Math.round(165 + i * 1.3 + [0, 9, -7, 4, -10][i % 5])); tired[8] = 636; tired[38] = 610;
  check(sum(tired, 'sound').drift > 25, 'two lapses do not hide a slowdown', JSON.stringify(sum(tired, 'sound').ends));
  let seed = 7, alarms = 0; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, one = () => Math.round(238 + 22 * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2832 * rnd()) - 40 * Math.log(rnd()));
  for (let i = 0; i < 2000; i++) if (sum(Array.from({length: 45}, () => Math.max(150, one()))).drift) alarms++;
  check(alarms < 60, 'people who do not change are rarely told they did', `${alarms} of 2000`);
  // the uncertainty stated for the median is a real one
  let inside = 0; for (let i = 0; i < 2000; i++) { const [p, q] = [0, 1].map(() => sum(Array.from({length: 30}, () => Math.max(150, one())))); if (Math.abs(p.median - q.median) <= Math.SQRT2 * p.margin) inside++; }
  check(inside > 1200 && inside < 1600, 'the uncertainty stated holds between two runs about two times in three', `${inside} of 2000`);

  // the curve
  const {mu, sigma, tau} = C.CURVE;
  const conv = x => { let s = 0; for (let y = .25; y < 600; y += .5) s += Math.exp(-y / tau) / tau * Math.exp(-(((x - y - mu) / sigma) ** 2) / 2) / (sigma * Math.sqrt(2 * Math.PI)) * .5; return s; };
  let area = 0; for (let x = 60; x < 900; x++) { area += C.pdf(x); if (x % 45 === 0 && x < 600) { near(C.pdf(x), conv(x), 2e-6, `density at ${x}`); near(C.cdf(x + .5), area, 2e-3, `share below ${x}`); } }
  near(area, 1, 1e-3, 'everybody is under the curve'); near(C.cdf(270), .5, .004, 'its middle is at 270 ms');
  eq([150, 230, 270, 300, 350, 500].map(C.quicker), [10, 9, 5, 2, 1, 0], 'how many in ten are slower');
  eq([199, 200, 300, 301, 351].map(m => C.normal({median: m}).split(' 200 ')[0]), ['Faster than the usual', 'Normal: most people take', 'Normal: most people take', 'A little over the usual', 'Over the usual'], 'is that normal?');
  eq([10, 9, 7, 6, 3, 1, 0].map(C.place), ['among the fastest tenth of online results', 'among the fastest tenth of online results', 'faster than roughly 7 in 10 online results', 'about average among online results', 'slower than roughly 7 in 10 online results', 'slower than roughly 9 in 10 online results', 'slower than roughly 9 in 10 online results'], 'in words');

  const six = [240, 250, 260, 255, 245, 252]; eq([sum(six).quicker, sum(six, 'shape').quicker, sum(six, 'sound').quicker, sum(six, 'color', {decoys: true}).quicker], [7, undefined, undefined, undefined], 'only the plain flash is compared: nothing is known for the others');

  // what is typed
  for (const [t, ms] of [['1.5', 1500], ['1,5', 1500], [' 2 s ', 2000], ['1500', 1500], ['1500 ms', 1500], ['1500ms', 1500], ['.5', 500], ['4.', 4000], ['2 seconds', 2000], ['0', 0]]) eq(C.wait(t), ms, `wait "${t}"`);
  for (const t of ['', ' ', '-1', 'abc', '1.2.3', '٣', '1e3', '2 h']) check(Number.isNaN(C.wait(t)), `"${t}" is no wait`);
  eq(C.waits(1500, 4000), null, 'fine'); eq([C.waits(499, 4000), C.waits(NaN, 4000), C.waits(4001, 8000)].map(w => w.field), ['dmin', 'dmin', 'dmin'], 'shortest out of range');
  eq([C.waits(500, 999), C.waits(500, 8001), C.waits(3000, 3400)].map(w => w.field), ['dmax', 'dmax', 'dmax'], 'longest out of range'); check(C.waits(3000, 3400).text.includes('3.5 or more'), 'says what would do');

  // what is stored
  eq(C.clean({}).length + C.clean(null).length + C.clean('x').length + C.clean([null, {id: 1}, 5, {id: 1, mode: 'smell', trials: []}]).length, 0, 'rubbish is left out');
  eq(C.clean([{id: 5, mode: 'color', trials: [{time: 240, jump: false}, null, {time: 'x'}, {time: 0, jump: true}, {time: -3}]}])[0].trials.length, 2, 'sound tries of a damaged run stay');
  eq(C.merge([run([200], 'color', {id: 3}), run([1], 'color', {id: 1})], run([300], 'color', {id: 2})).map(s => s.id), [1, 2, 3], 'a run of another tab stays');
  eq(C.merge([run([200])], run([200, 300]))[0].trials.length, 2, 'a run replaces its earlier state');
  const own = [[300, 1], [260, 2], [280, 3]].map(([t, id]) => run(Array(6).fill(t), 'color', {id}));
  eq(C.usual(run(Array(6).fill(250), 'color', {id: 4}), own), {median: 280, runs: 3}, 'the usual of earlier runs'); eq(C.usual(own[1], own), {median: 300, runs: 1}, 'later runs are not earlier ones'); eq(C.usual(own[0], own.slice(0, 1)), null, 'the first run has no usual'); eq(C.usual(run([250], 'sound', {id: 4}), own), null, 'a tone is not compared with a flash');
  eq(C.usual(run([250], 'color', {id: 4, len: '180s'}), own), null, 'nor 3 minutes with a short run');
  eq([C.over(run([250, 0, 0], 'color', {len: '2'})), C.over(run([250, 0, -1], 'color', {len: '2'})), C.over(run([], 'color', {len: '180s', used: 179999})), C.over(run([], 'color', {len: '180s', used: 180000}))], [false, true, false, true], 'when a run is over: early presses use up no signal');

  // what is taken away
  const d = new Date(1766570400000), stamp = `${d.getFullYear()}-12-${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00:00`, fake = run([240, 0, 120, -1], 'color', {decoys: true}); fake.trials[0].wait = 2100; Object.assign(fake.trials[1], {decoy: true, fell: true});
  eq(C.csv([fake]), '\ufeff' + ['run,started,signal,try,wait ms,decoy,result,ms', `1,${stamp},flash,1,2100,no,in time,240`, `1,${stamp},flash,2,,yes,fell for decoy,`, `1,${stamp},flash,3,,no,too early,120`, `1,${stamp},flash,4,,no,missed,`, ''].join('\r\n'), 'CSV');
  eq([C.summary(fake).decoys, C.summary(fake).fell], [1, 1], 'decoys are counted'); check(C.text(fake).includes('Decoys: fell for 1 of 1'), 'and copied');
  eq(C.text(run(six)), 'My reaction time (flash): 251 ms\nNormal: most people take 200 to 300 ms; faster than roughly 7 in 10 online results (estimate)\nMiddle of 6 presses, half of them between 246 and 254 ms\nSteady. These 6 presses lie close together, with no lapse.\nToo early: 0 · Lapses: 0\nhttps://www.gptgames.dev/tools/the_gap.html', 'copied text');
  check(!/undefined|NaN/.test([[], [0], [-1], [200], [200, 210], [60000]].map(t => C.text(run(t)) + C.verdict(run(t)).join()).join()), 'short runs have a text too');
}

if (wants('page')) {
  console.log('=== page ===');
  const {chromium} = createRequire(import.meta.url)('playwright');
  const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
  const server = http.createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://localhost:${server.address().port}/tools/the_gap.html`;
  const browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
  const KEY = 'the_gap_sessions_v1', FAST = {mode: 'color', len: '10', decoys: false, dmin: 500, dmax: 1000};
  const saved = p => p.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), KEY);
  const open = async (store, set = FAST, context = null) => {
    const c = context || await browser.newContext({viewport: {width: 390, height: 780}}), p = await c.newPage(); p.setDefaultTimeout(8000); p.errors = []; p.out = [];
    p.on('pageerror', e => p.errors.push(e.message)); p.on('request', q => { if (!q.url().startsWith(url.slice(0, 20)) && /^http/.test(q.url())) p.out.push(q.url()); });
    if (!context) await p.addInitScript(([k, s, set]) => { if (sessionStorage.t) return; sessionStorage.t = 1; if (s !== null) localStorage.setItem(k, s); localStorage.setItem('the_gap_settings_v1', JSON.stringify(set)); }, [KEY, store === undefined ? null : typeof store === 'string' ? store : JSON.stringify(store), set]);
    await p.goto(url); return p;
  };
  const done = async (p, name) => { eq(p.errors, [], `${name}: no errors`); eq(p.out, [], `${name}: nothing asked of another server`); await p.close(); };
  // A person with a fixed delay, inside the page so that the driver's own delay does not count
  const person = (p, delay, by = 'pointer') => p.evaluate(([delay, by]) => {
    const act = () => { const o = {bubbles: true, cancelable: true}; document.getElementById('surface').dispatchEvent(by === 'pointer' ? new PointerEvent('pointerdown', {...o, isPrimary: true, button: 0}) : new KeyboardEvent('keydown', {...o, key: ' '})); };
    let was = false; const s = document.getElementById('surface');
    window.bot = new MutationObserver(() => { const lit = /\blit\b|\bform\b(?!.*small)/.test(s.className); if (lit && !was) { const t = performance.now(); (function wait() { performance.now() - t >= delay ? act() : setTimeout(wait, 1); })(); } was = lit; });
    bot.observe(s, {attributes: true, attributeFilter: ['class']});
  }, [delay, by]);

  await Promise.all([
    (async () => {   // a whole run, and on with it
      const p = await open(); eq(await p.locator('.kicker b').textContent(), 'Example result', 'arrival: an example, named so'); eq(await saved(p), [], 'which is not saved');
      await person(p, 220); await p.click('#surface'); await p.waitForSelector('.done #again', {timeout: 30000});
      const [s] = await saved(p); eq([s.trials.length, s.done, s.mode, s.trials.every(t => !t.jump && t.ts)], [10, true, 'color', true], 'ten signals, ten presses');
      near(C.summary(C.clean([s])[0]).median, 220, 25, 'measured what the person did'); check(await p.locator('.kicker b').textContent() === 'Your result', 'the result is there');
      check(await p.evaluate(() => document.querySelector('#again').getBoundingClientRect().bottom < innerHeight && scrollY === 0), 'number and next step on the first screen');
      await p.waitForTimeout(650); await p.setViewportSize({width: 780, height: 390}); await p.waitForTimeout(100); eq(await p.locator('.fresh').count(), 0, 'turning the phone does not draw the lines anew'); await p.setViewportSize({width: 390, height: 780});
      await p.getByText('Add 10 more').click(); await p.waitForFunction(k => JSON.parse(localStorage[k])[0].trials.length >= 12, KEY); await p.click('#stop');
      const l = await saved(p); eq([l.length, l[0].len], [1, '20'], 'ten more join the same run'); check(await p.getByText('Continue').isVisible(), 'a stopped run can be finished');
      await p.reload(); eq(await p.locator('.kicker b').textContent(), 'Your last run', 'reload: the last run'); await done(p, 'run');
    })(),
    (async () => {   // the press counts, not letting go; early; keys
      const p = await open(); const tries = n => p.waitForFunction(([k, n]) => JSON.parse(localStorage[k] || '[{"trials":[]}]').at(-1).trials.length >= n, [KEY, n]);
      await p.focus('#surface'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
      await p.keyboard.press('Control+f'); await p.keyboard.press('a'); await p.keyboard.down('Shift'); await p.keyboard.up('Shift'); eq(await saved(p), [], 'other keys are no press');
      await p.mouse.move(200, 400); await p.waitForSelector('#surface.lit'); await p.waitForTimeout(180); await p.mouse.down(); await tries(1); const t = (await saved(p))[0].trials[0].time; await p.waitForTimeout(400); await p.mouse.up();
      eq((await saved(p))[0].trials[0].time, t, 'letting go changes nothing'); check(t >= 150 && t < 900, 'counted when pressed', String(t));
      await p.waitForFunction(() => document.querySelector('#say').textContent === 'Wait for yellow'); await p.keyboard.down(' '); await tries(2); eq((await saved(p))[0].trials[1].jump, true, 'a press before the signal is early');
      await p.waitForFunction(() => document.querySelector('#say').textContent === 'Wait for yellow'); await p.keyboard.down(' '); await p.waitForTimeout(60); eq((await saved(p))[0].trials.length, 2, 'a key held down is one press'); await p.keyboard.up(' ');
      eq(await p.locator('#count').textContent(), '2 of 10', 'an early press uses up no signal');
      await p.keyboard.press('Escape'); check(await p.locator('.done #result').isVisible(), 'Escape ends the run'); eq((await saved(p))[0].trials.length, 2, 'and keeps it'); await done(p, 'press');
    })(),
    (async () => {   // the keyboard reaches everything; the tone
      const p = await open(); await p.focus('[data-mode=shape]'); await p.keyboard.press(' '); eq(await p.getAttribute('[data-mode=shape]', 'aria-pressed'), 'true', 'Space on a setting sets it'); check(!await p.evaluate(() => document.documentElement.className), 'and starts nothing');
      await person(p, 200, 'key'); await p.focus('#surface'); await p.keyboard.press(' '); await p.waitForFunction(k => (JSON.parse(localStorage[k] || '[]')[0] || {trials: []}).trials.length > 1, KEY); near((await saved(p))[0].trials[0].time, 200, 25, 'a shape, by key'); await p.keyboard.press('Escape');
      await p.click('[data-mode=sound]'); await p.waitForTimeout(650); await p.click('#again'); await p.waitForFunction(() => state === 'go', null, {polling: 5}); await p.waitForTimeout(260); await p.keyboard.press(' ');
      await p.waitForFunction(k => JSON.parse(localStorage[k]).length === 2, KEY); const [, s] = await saved(p); eq(s.mode, 'sound', 'a tone is a run of its own'); check(s.trials[0].time > 100 && s.trials[0].time < 600, 'and is timed', String(s.trials[0].time)); await p.keyboard.press('Escape');
      await p.reload(); eq(await p.getAttribute('[data-mode=sound]', 'aria-pressed'), 'true', 'settings are kept'); await done(p, 'keys');
    })(),
    (async () => {   // nobody there, tab hidden
      const p = await open(); await p.click('#surface'); await p.waitForFunction(() => state === 'paused', null, {timeout: 25000}); eq((await saved(p))[0].trials.map(t => t.miss), [true, true, true], 'three misses pause the run');
      await p.click('#surface'); await p.waitForFunction(() => state === 'wait'); await p.evaluate(() => { Object.defineProperty(document, 'hidden', {value: true, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); });
      eq(await p.evaluate(() => state), 'paused', 'so does leaving the page'); await p.waitForTimeout(1300); eq((await saved(p))[0].trials.length, 3, 'without counting that signal'); await done(p, 'away');
    })(),
    (async () => {   // decoys look different and cost an early press
      const p = await open(undefined, {...FAST, decoys: true, dmin: 1500, dmax: 2000}); await p.evaluate(() => { const r = Math.random; Math.random = () => .19; }); 
      await p.evaluate(() => { const s = document.querySelector('#surface'); new MutationObserver(() => { if (s.className === 'decoy' && !window.seen) { seen = getComputedStyle(s).backgroundColor; setTimeout(() => s.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, isPrimary: true, button: 0})), 220); } }).observe(s, {attributes: true}); });
      await p.click('#surface'); await p.waitForFunction(() => window.seen); check(await p.evaluate(() => seen) !== 'rgb(255, 213, 0)', 'a decoy is not the signal');
      await p.waitForFunction(k => JSON.parse(localStorage[k] || '[]').length, KEY); eq((await saved(p))[0].trials[0].fell, true, 'falling for it is noted'); check(await p.getByText('That was a decoy').isVisible(), 'and said'); await p.keyboard.press('Escape'); await done(p, 'decoys');
    })(),
    (async () => {   // what the page of 2026-06 stored, and rubbish
      const old = [{id: 1781600000000, mode: 'color', trials: [240, 250, 0, 260, 255, 245, 252, 60000].map(t => ({time: t, jump: !t, ts: '2026-06-16T10:00:32.990Z'})), startedAt: '2026-06-16T08:53:20.000Z'}, {id: 1781700000000, mode: 'sound', trials: [{time: 0, jump: true, ts: '2026-06-17T10:00:32.990Z'}], startedAt: '2026-06-17T12:40:00.000Z'}];
      const p = await open([null, ...old, {id: 1}]); await p.click('#log-sum'); eq(await p.locator('#log-body tbody tr').count(), 2, 'old runs are listed'); await p.locator('#log-body tbody button').nth(1).click();
      eq(await p.locator('.big strong').textContent(), '251ms', 'and open'); await p.evaluate(() => { document.querySelector('#log').open = true; }); await p.click('#reset-btn'); eq((await saved(p)).length, 0, 'erased'); await p.getByText('Undo').click(); eq((await saved(p)).length, 2, 'and brought back'); await p.getByText('Delete this run').click(); eq((await saved(p)).map(s => s.mode), ['color'], 'one run deleted'); await p.getByText('Undo').click(); eq((await saved(p)).length, 2, 'and brought back');
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByText('Download all (CSV)').click()]); check(readFileSync(await d.path(), 'utf8').split('\r\n').length === 11, 'CSV has a line for every try'); await done(p, 'old');
      for (const bad of ['{bad', '{}', '[null]', '5']) { const q = await open(bad); eq(await q.locator('.kicker b').textContent(), 'Example result', `damaged save ${bad}`); await done(q, bad); }
    })(),
    (async () => {   // settings, and two tabs
      const p = await open(); await p.click('#more summary'); await p.fill('#dmin', '3,8 s'); await p.fill('#dmax', '4'); await p.press('#dmax', 'Tab'); check(await p.getByText('4.3 or more').isVisible(), 'says what is wrong and what would do'); eq(await p.inputValue('#dmin'), '3,8 s', 'and leaves the text alone'); await p.focus('#dmin'); await p.focus('#dmax'); eq(await p.evaluate(() => document.activeElement.id), 'dmax', 'nor takes the focus back'); await p.fill('#dmax', '4'); await p.press('#dmax', 'Tab'); check(await p.getByText('4.3 or more').isVisible(), 'the same wrong value again is still wrong');
      await p.click('#surface'); eq(await p.evaluate(() => state), 'idle', 'does not start with it'); await p.fill('#dmin', '0,5'); await p.fill('#dmax', '1000 ms'); await p.press('#dmax', 'Tab'); eq(await p.evaluate(() => [cfg.dmin, cfg.dmax]), [500, 1000], 'reads both ways of writing');
      const q = await open(undefined, FAST, p.context()); await p.bringToFront(); for (const t of [p, q]) { await t.bringToFront(); await person(t, 180); await t.click('#surface'); await t.waitForFunction(() => run && run.trials.length > 0); await t.evaluate(() => finish()); }
      eq((await saved(p)).length, 2, 'two tabs, two runs'); await done(q, 'second tab'); await done(p, 'settings');
    })()
  ]);
  await browser.close(); server.close();
}
console.log(`${passes} checks passed${failures ? `, ${failures} FAILED` : ''}`);
process.exit(failures ? 1 : 0);
