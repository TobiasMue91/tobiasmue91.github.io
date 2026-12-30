#!/usr/bin/env node
// Test suite for tools/online_dice_roller.html (3D dice, dice notation, exact odds).
//
// The page promises that a roll is read as it was meant or refused in plain words, that every side is equally likely, that the odds it
// prints are exact, and that the dice on the table show the numbers that are added up. <script id="core"> (notation, rolling, odds) and
// <script id="solids"> (the solids and the throw) need no DOM and run here in Node's vm.
//   read    what people type: d20, 2W6, 4D6d1, "d20 adv + 5", brackets, ×, ÷, −; canonical text reads back to the same roll; 25 refusals and their words
//   roll    dice given by hand: keep, drop, explode, reroll, successes, precedence, rounding down
//   odds    46 rolls against every single outcome counted one by one in whole numbers; published averages; the big ones stay fast or say no
//   fair    no side likelier than another by the way bits become a number (crafted bits), chi-squared over 600,000 dice
//   table   the solids (faces, opposite sides add up), and 3,000 throws: the side on top is the number drawn, upright and not mirrored,
//           the last picture of the throw is the first one at rest, every die on the table and apart from the others
//   page    (Chromium, needs `npx http-server -p 8099`) first screen on a phone, one tap, advantage and bonus, mixing, typing, errors,
//           saved rolls, history, two tabs, reload, a damaged save, links, 1,000 dice, less motion, a table of no size, no console errors
//
//   npm run test:dice                         # or: node test/dice_roller.mjs
//   node test/dice_roller.mjs odds table      # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'online_dice_roller.html'), 'utf8');
const script = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const D = vm.runInNewContext(script('core') + ';Dice', {}), T = vm.runInNewContext(script('solids') + ';Tray', {});
const ALL = ['read', 'roll', 'odds', 'fair', 'table', 'page'], picked = process.argv.slice(2);
const on = s => (picked.length ? picked : ALL).includes(s) && (console.log(`\n=== ${s} ===`), true);
let passes = 0, failures = 0;
const check = (ok, what, detail = '') => { if (ok) passes++; else if (++failures < 40) console.log(`  FAIL  ${what} ${detail}`); };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `\n          got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`);
const near = (got, want, what, by = 1e-9) => check(Math.abs(got - want) <= by, what, `got ${got}, want ${want}`);
let seed = 20261230; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const from = list => { const l = [...list]; return () => { if (!l.length) throw new Error('drew more dice than given'); return l.shift(); }; };

if (on('read')) {
  for (const [text, want] of [
    ['d20', '1d20'], ['D20', '1d20'], [' 2 d 6 ', '2d6'], ['2W6+3', '2d6 + 3'], ['2d6 + 1d8 − 2', '2d6 + 1d8 − 2'], ['2d6-1', '2d6 − 1'], ['d%', '1d100'], ['2d100', '2d100'],
    ['4D6d1', '4d6dl1'], ['4d6dl', '4d6dl1'], ['4d6 drop', null], ['6x4D6 drop the lowest', '6x 4d6dl1'], ['4d6 drop lowest, 6 times', '6x 4d6dl1'], ['6*4d6', '6 × 4d6'], ['3d20 keep the best 2', '3d20kh2'], ['d20 with advantage', '2d20kh1'], ['2d20k1', '2d20kh1'], ['2d20kh1+5', '2d20kh1 + 5'], ['2d20KL1', '2d20kl1'], ['d20 adv + 5', '2d20kh1 + 5'], ['d20 disadvantage', '2d20kl1'],
    ['2d6kh5', '2d6'], ['(2d6+3)*2', '(2d6 + 3) × 2'], ['(2W6+3) x 10', '(2d6 + 3) × 10'], ['3d6x2', '3d6 × 2'], ['3d6×2', '3d6 × 2'], ['1d6÷2', '1d6 ÷ 2'], ['-d4+6', '-1d4 + 6'], ['10-2d4', '10 − 2d4'],
    ['3d6!', '3d6!'], ['2d6r1', '2d6r1'], ['2d6r<=2', '2d6r<=2'], ['2d6 ro<3', '2d6ro<3'], ['5d10>=8', '5d10>=8'], ['5d10≥8', '5d10>=8'], ['5d10!>=8', '5d10!>=8'], ['6d6=6', '6d6=6'], ['4dF', '4dF'], ['4df+1', '4dF + 1'],
    ['roll 2d6', '2d6'], ['/roll 2d6', '2d6'], ['/r 2d6', '2d6'], ['2d6 plus 3', '2d6 + 3'], ['１d６', '1d6'], ['1000d6', '1000d6'], ['d1000', '1d1000'], ['2d6 + 0', '2d6 + 0'],
  ]) {
    const got = D.parse(text);
    if (want === null) { check(got.error, `${text} is refused`); continue; }
    eq(got.text ?? got.error, want, `reads ${text}`);
    if (got.text) eq([D.parse(got.text).text, JSON.stringify(D.parse(got.text).tree)], [got.text, JSON.stringify(got.tree)], `${got.text} reads back`);
  }
  for (const [text, words] of [
    ['', /Type a roll/], ['   ', /Type a roll/], ['hello', /Cannot read/], ['7', /No dice/], ['2d6+', /missing at the end/], ['2d', /How many sides/], ['d', /How many sides/], ['(2d6', /bracket is not closed/], ['2d6)', /bracket too many/],
    ['2d6/0', /divide by zero/], ['2d6/(3-3)', /divide by zero/], ['6/2d6', /not by dice/], ['2.5d6', /whole numbers/], ['2d6+1,5', /whole numbers/], ['0d6', /at least one/], ['d1', /at least 2 sides/], ['d1001', /1000 sides/], ['1001d6', /1,001 dice/],
    ['600d6+600d6', /1,200 dice/], ['4d6dl4', /drop all 4/], ['4d6kh0', /at least 1/], ['2d6r<=6', /for ever/], ['2d20 adv', /single die/], ['2d6 3', /Cannot read “3”/], ['3d6!kh2', /cannot also/], ['21x d6', /1 and 20 times/], ['20x 100d6', /2,000 dice/],
  ]) check(words.test(D.parse(text).error || ''), `refuses “${text}” in words`, `said: ${D.parse(text).error}`);
  for (const v of [null, undefined, 12, {}, '9'.repeat(5000) + 'd6', '('.repeat(500) + 'd6']) { let ok = false; try { ok = !!D.parse(v).error; } catch { /* threw */ } check(ok, `odd input ${String(v).slice(0, 12)} is refused, not thrown at`); }
}

if (on('roll')) {
  const R = (text, dice) => { const p = D.parse(text), r = D.roll(p.tree, from(dice)); return [r.total, r.dice.map(d => d.v + {in: '', dropped: 'x', again: 'r', extra: '!'}[d.state]).join(' ')]; };
  for (const [text, dice, total, shown] of [
    ['2d6+3', [4, 5], 12, '4 5'], ['2d20kh1+5', [7, 15], 20, '7x 15'], ['2d20kl1', [7, 15], 7, '7 15x'], ['2d20kh1', [9, 9], 9, '9x 9'], ['4d6dl1', [3, 1, 6, 1], 10, '3 1x 6 1'], ['4d6dh1', [3, 1, 6, 1], 5, '3 1 6x 1'], ['4d6kh2', [3, 1, 6, 1], 9, '3 1x 6 1x'],
    ['3d6!', [6, 6, 2, 3, 6, 1], 24, '6 6! 2! 3 6 1!'], ['2d6r<=2', [1, 2, 4, 5], 9, '1r 2r 4 5'], ['2d6ro1', [1, 1, 3], 4, '1r 1 3'], ['5d10>=8', [8, 7, 10, 1, 9], 3, '8 7 10 1 9'], ['2d10!>=8', [10, 9, 3], 2, '10 9! 3'], ['4d6=6', [6, 6, 1, 2], 2, '6 6 1 2'],
    ['4dF', [1, 2, 3, 3], 1, '-1 0 1 1'], ['2d6+3*2', [1, 1], 8, '1 1'], ['(2d6+3)*2', [1, 1], 10, '1 1'], ['2d6/2', [2, 3], 2, '2 3'], ['(1d4-4)/2', [1], -2, '1'], ['10-2d4-1', [3, 4], 2, '3 4'], ['d6*d6', [3, 5], 15, '3 5'], ['-d4', [3], -3, '3'],
  ]) eq(R(text, dice), [total, shown], `${text} with ${dice}`);
  const chain = D.roll(D.parse('1d6!').tree, () => 6); check(chain.dice.length === 51 && chain.total === 306, 'a die that explodes for ever stops after 50 more', chain.dice.length);
}

if (on('odds')) {
  // Every outcome of every die, one after the other. The dice come from the page's own roll(), which the suite above holds to results worked out by hand.
  const count = text => {
    const tree = D.parse(text).tree, all = new Map(), stack = [];
    let n = 0;
    for (;;) {                                   // walks the tree of draws like an odometer
      let at = 0;
      const total = D.roll(tree, k => { if (at === stack.length) stack.push([1, k]); return stack[at++][0]; }).total;
      let w = 1; for (const [, k] of stack) w /= k;
      all.set(total, (all.get(total) || 0) + w); n++;
      while (stack.length && stack.at(-1)[0] === stack.at(-1)[1]) stack.pop();
      if (!stack.length) return {all, n};
      stack.at(-1)[0]++;
    }
  };
  for (const text of ['1d6', '2d6', '3d6', '5d6', '2d20', '2d20kh1', '2d20kl1', '3d20kh1', '3d20kl2', '4d6dl1', '4d6dh1', '4d6kh2', '5d6dl2', '6d4kl3', '4d6dl3', '3d8dh2', '2d6+3', '2d6-1d4', '10-2d6', '2d6*3', '(2d6+3)*2', '2d6/2', '(1d4-3)/2', '3d6/4+1',
    'd6*d6', 'd6*d4-d4', '2d6ro1', '3d6ro<=2', '3d6ro>4', '5d10>=8', '4d6>4', '4d6=6', '3d6<3', '4d6<=2+1', '4dF', '2dF+2d6', '3dFkh2', '-2d4', '2d100', '1d7+1d13', '2d10ro10kh1', '3d6ro1dl1', 'd2', '7d2', '(d4-2)*(d4-2)', '2d6+2d6*2']) {
    const {all, n} = count(text), o = D.odds(D.parse(text).tree);
    check(o, `${text} has odds`); if (!o) continue;
    let worst = 0; for (let i = 0; i < o.p.length; i++) worst = Math.max(worst, Math.abs(o.p[i] - (all.get(o.min + i) || 0)));
    check(worst < 1e-12 && o.min === Math.min(...all.keys()) && o.min + o.p.length - 1 === Math.max(...all.keys()), `${text}: ${n} outcomes`, `off by ${worst}`);
  }
  const mean = t => D.mean(D.odds(D.parse(t).tree));
  near(mean('2d20kh1'), 13.825, 'advantage averages 13.825'); near(mean('2d20kl1'), 7.175, 'disadvantage 7.175'); near(mean('4d6dl1'), 12.244598765, '4d6 drop lowest 12.2446', 1e-8);
  near(mean('3d6!'), 12.6, 'exploding d6: 4.2 each'); near(mean('1d6r1'), 4, 'd6 without ones'); near(mean('10d10!>=8'), 10 * .3 / .9, 'ten again: a third of a success each');
  near(D.atLeast(D.odds(D.parse('4d6dl1').tree), 15), 300 / 1296, 'at least 15 with 4d6 drop lowest is 300 of 1,296'); near(D.atMost(D.odds(D.parse('2d6').tree), 4), 6 / 36, 'at most 4 with 2d6'); near(D.atLeast(D.odds(D.parse('2d6').tree), 13), 0, 'nothing above the top');
  for (const t of ['1000d6', '1000d1000', '99d20dl1', '500d20kh250', '50d100!', '100d6*100d6', '(1000d1000)*1000000', '30d6!>=5']) {
    const from = performance.now(), o = D.odds(D.parse(t).tree), ms = performance.now() - from;
    check(ms < 1500, `${t} takes no more than a moment`, `${Math.round(ms)} ms`); if (o) near(o.p.reduce((a, b) => a + b, 0), 1, `${t} adds up to 1`, 1e-9);
  }
}

if (on('fair')) {
  // 2^32 is 4 more than a multiple of 6: the four numbers above it have to be drawn again.
  let l = [2 ** 32 - 1, 2 ** 32 - 4, 2 ** 32 - 5]; eq(D.fair(() => l.shift())(6), 6, 'bits that would favour low numbers are thrown away');
  for (const n of [2, 3, 6, 7, 10, 20, 100, 1000]) { const top = 2 ** 32 - 2 ** 32 % n; eq([D.fair(() => 0)(n), D.fair(() => n - 1)(n), D.fair(() => top - 1)(n)], [1, n, n], `d${n} goes from 1 to ${n}`); }
  const draw = D.fair(() => Math.floor(rnd() * 2 ** 32));
  for (const n of [4, 6, 8, 10, 12, 20]) { const c = Array(n).fill(0), N = 1e5; for (let i = 0; i < N; i++) c[draw(n) - 1]++; const x = c.reduce((s, k) => s + (k - N / n) ** 2 / (N / n), 0); check(x < n - 1 + 5 * Math.sqrt(2 * (n - 1)), `d${n}: chi-squared ${x.toFixed(1)}`); }
}

if (on('table')) {
  for (const [n, corners, sides] of [[4, 4, 3], [6, 8, 4], [8, 6, 3], [10, 12, 4], [12, 20, 5], [20, 12, 3]]) {
    const s = T.S[n]; eq([s.faces.length, s.V.length, [...new Set(s.faces.map(f => f.on.length))]], [n, corners, [sides]], `d${n} is the solid it should be`);
    eq(s.faces.map(f => f.v).sort((a, b) => a - b), Array.from({length: n}, (_, i) => i + 1), `d${n} has every number once`);
    if (n > 4) check(s.faces.every(f => s.faces[f.back].v + f.v === n + 1), `d${n}: opposite sides add up to ${n + 1}`);
  }
  // Read off the die that lies there: the face that looks up and what is written on it, or a d4's top corner.
  const shown = b => {
    const {q, p} = T.pose(b, Infinity);
    if (b.shape === 4) { const z = b.s.V.map(v => T.turn(q, v)[2]), k = z.indexOf(Math.max(...z)); return {v: b.s.faces.findIndex(f => !f.on.includes(k)) + 1, ok: true, p}; }
    const f = b.s.faces.reduce((a, c) => T.turn(q, c.n)[2] > T.turn(q, a.n)[2] ? c : a), n = T.turn(q, f.n), up = T.turn(q, f.up), right = T.turn(q, f.right);
    return {v: b.label ? b.label(f.v) : f.v, ok: n[2] > .9999 && up[1] < -.8 && right[0] > .8, p};
  };
  let wrong = 0, askew = 0, jump = 0, out = 0, close = 0, sunk = 0, wild = 0, hits = 0;
  const K = [4, 6, 8, 10, 12, 20, 100, 'F', 3, 7, 30, 1000];
  for (let i = 0; i < 3000; i++) {
    const n = 1 + i % 12, w = 340 + rnd() * 300, h = 150 + rnd() * 260;
    const dice = Array.from({length: n}, () => { const s = K[Math.floor(rnd() * K.length)]; return {sides: s, v: s === 'F' ? Math.floor(rnd() * 3) - 1 : 1 + Math.floor(rnd() * s)}; });
    const list = T.bodies(dice), u = T.scale(w, h, list.length), W = (w - 12) / u, H = (h - 12) / u / T.CT;
    if (i % 4) hits += T.toss(list, W, H, rnd).length; else T.lay(list, W, H, rnd);
    const got = dice.map(() => []);
    for (const b of list) {
      const s = shown(b); got[b.i].push(s.v); if (!s.ok) askew++;
      if (Math.abs(s.p[0]) > W / 2 - .9 || s.p[1] < -H / 2 + .9 || s.p[1] > H / 2 - .8) out++;
      if (b.path) { const a = T.pose(b, T.TIME - 1e-7), z = T.pose(b, T.TIME); if (Math.abs(a.q.reduce((x, v, k) => x + v * z.q[k], 0)) < .99999 || a.p.some((v, k) => Math.abs(v - z.p[k]) > .01)) jump++; }
      for (const t of [.2, .5, .8, 1.1]) { const {q, p} = T.pose(b, t); if (![...q, ...p].every(Number.isFinite)) wild++; if (Math.min(...b.s.V.map(v => T.turn(q, v)[2])) + p[2] < -1e-6) sunk++; }
    }
    dice.forEach((d, k) => { const [a, b] = got[k], v = d.sides === 100 ? (+a + +b) || 100 : d.sides === 'F' ? {'−': -1, '': 0, '+': 1}[a] : +a; if (v !== d.v) { wrong++; if (wrong < 4) console.log('   ', d, got[k]); } });
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (Math.hypot(list[a].end[0] - list[b].end[0], list[a].end[1] - list[b].end[1]) < 1.6) close++;
  }
  eq({wrong, askew, jump, out, sunk, wild}, {wrong: 0, askew: 0, jump: 0, out: 0, sunk: 0, wild: 0}, '3,000 tables: what lies there is what was drawn');
  check(close < 60, 'dice lie apart', `${close} pairs overlap`); check(hits > 5000, 'they knock on the table', hits);
}

if (on('page')) {
  const URL = 'http://127.0.0.1:8099/tools/online_dice_roller.html';
  let chromium, up = false;
  try { ({chromium} = createRequire(import.meta.url)('playwright')); up = (await fetch(URL)).ok; } catch { /* below */ }
  if (!chromium || !up) console.log('  skipped: needs playwright and `npx http-server -p 8099`');
  else {
    const browser = await chromium.launch(), phone = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true};
    const visit = async (what, o, look, url = URL) => {
      const c = await browser.newContext({...phone, ...o}), errors = [];
      c.setDefaultTimeout(8000);
      const open = async (u = url) => { const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); await p.goto(u); await p.waitForFunction(() => window.diceTest); return p; };
      try { await look(await open(), open, c); } catch (e) { check(false, what, e.message.split('\n')[0]); }
      eq(errors, [], `${what}: no errors`); await c.close();
    };
    const rolled = p => p.waitForFunction(() => { const s = diceTest.state(); return s.last && !s.moving; });
    const total = p => p.locator('#total').innerText().then(t => +t.replace('−', '-').replace(/[^\d-]/g, ''));
    const sum = p => p.evaluate(() => diceTest.state().last.dice.filter(d => d.state !== 'dropped').reduce((s, d) => s + d.v, 0));
    const say = async (p, text) => { await p.fill('#typed', text); await p.press('#typed', 'Enter'); };
    await Promise.all([
      visit('one tap', {}, async p => {
        eq(await p.evaluate(() => { const r = document.getElementById('roll').getBoundingClientRect(); return [r.bottom <= innerHeight, document.documentElement.scrollWidth <= innerWidth]; }), [true, true], 'Roll stands on the first screen, nothing slides sideways');
        eq(await p.locator('#total').innerText(), '?', 'no number before the first roll');
        await p.tap('#table'); await rolled(p); eq(await total(p), await sum(p), 'a tap on the table rolls'); check(await total(p) >= 1 && await total(p) <= 6, 'one d6');
        await p.tap('[data-k="20"]'); await rolled(p); eq(await p.evaluate(() => diceTest.state().last.text), '1d20', 'a tap on d20 rolls one d20');
        await p.tap('#keep button:nth-child(2)'); for (let i = 0; i < 5; i++) await p.tap('#higher');
        check(/d20 advantage \+ 5/.test(await p.locator('#roll').innerText()), 'the button says advantage + 5'); eq(await p.locator('#total').innerText(), '?', 'a changed roll shows no old number');
        await p.tap('#roll'); await rolled(p); eq([await total(p), await p.evaluate(() => diceTest.state().last.text)], [await sum(p) + 5, '2d20kh1 + 5'], 'the higher one and 5');
        // Leaving the field redraws the button under the finger; the click was lost with the part that had been pressed
        await p.tap('#bonus'); await p.keyboard.type('7'); await p.click('#roll', {delay: 60}); await rolled(p); eq(await p.evaluate(() => [diceTest.state().last.text, diceTest.state().st.log.length]), ['2d20kh1 + 7', 4], 'the first tap on Roll after typing a bonus rolls');
        await p.tap('#more'); eq(await p.locator('#count').innerText(), 'Best of 3', 'advantage with three dice'); await p.tap('#keep button:nth-child(1)'); eq((await p.locator('[data-k="20"]').innerText()).replace(/\s+/g, ' '), '3d20 +7', 'the tile counts on under its badge');
        await p.tap('[data-k="6"]'); await rolled(p); await p.tap('[data-k="20"]'); await rolled(p); eq(await p.evaluate(() => diceTest.state().last.text), '1d20', 'another die starts afresh');
        await p.tap('#roll'); await p.tap('#roll'); await rolled(p); eq(await p.locator('#log li').count(), 8, 'an impatient second tap counts both rolls');
        await p.tap('#wipe'); eq(await p.locator('#log li').count(), 0, 'cleared'); await p.tap('#wipe'); eq(await p.locator('#log li').count(), 8, 'and back');
      }),
      visit('mixing', {}, async p => {
        await p.tap('#mix'); check(await p.locator('#roll').isDisabled(), 'a mix starts empty'); await p.tap('[data-k="6"]'); await p.tap('[data-k="6"]'); await p.tap('[data-k="8"]'); await p.fill('#bonus', '4'); await p.press('#bonus', 'Enter');
        eq(await p.inputValue('#typed'), '2d6 + 1d8 + 4', 'taps build a mixed roll'); await p.tap('#roll'); await rolled(p); eq(await total(p), await sum(p) + 4, 'and it adds up');
        await p.tap('#fewer'); eq(await p.inputValue('#typed'), '2d6 + 4', 'the last d8 goes'); await p.tap('#fewer');
        await p.reload(); await p.waitForFunction(() => window.diceTest); eq(await p.inputValue('#typed'), '1d6 + 4', 'the roll is there after a reload');
        await p.fill('#bonus', '-2'); await p.press('#bonus', 'Enter'); eq(await p.inputValue('#typed'), '1d6 − 2', 'a bonus can be a loss'); await p.tap('#mix'); await p.tap('#mix'); check(await p.locator('#roll').isDisabled(), 'and starts empty again');
      }),
      visit('typing', {}, async p => {
        await say(p, '(2W6+3) x 10'); await rolled(p); eq(await total(p), (await sum(p) + 3) * 10, 'brackets and times');
        await say(p, '5d10>=8'); await rolled(p); eq(await total(p), await p.evaluate(() => diceTest.state().last.dice.filter(d => d.v >= 8).length), 'successes are counted');
        await say(p, '2d6+'); check(/missing at the end/.test(await p.locator('#say').innerText()), 'a mistake is explained'); eq(await p.inputValue('#typed'), '2d6+', 'and stays to be mended');
        await say(p, '3d8dl1 + 2'); await rolled(p); eq(await p.locator('#count').innerText(), '3 × d8', 'the buttons show what was typed'); await p.tap('#more'); eq(await p.inputValue('#typed'), '4d8dl1 + 2', 'and take it over');
        await say(p, '1000d6'); await rolled(p); eq(await total(p), await sum(p), 'a thousand dice'); eq((await p.locator('#tally span').allInnerTexts()).reduce((s, t) => { const [v, n] = t.split('×').map(Number); return s + v * n; }, 0), await total(p), 'sorted by number, they give the same sum');
        await say(p, '6x 4d6dl1'); await rolled(p); eq([await p.locator('#tally span').count(), await p.evaluate(() => diceTest.state().last.set.map(r => r.total).join(' · ')) === await p.locator('#total').innerText()], [6, true], 'six rolls at once'); eq((await p.locator('#log b').allInnerTexts()).slice(0, 6).reverse().join(' · '), await p.locator('#total').innerText(), 'all six in the list');
        await p.tap('#often button:last-child'); await rolled(p); eq(await p.evaluate(() => [diceTest.state().last.text, diceTest.state().last.set.length]), ['6x 4d6dl1', 6], 'ability scores are one tap');
        await say(p, '4d6dl1'); await rolled(p); await p.fill('#goal', '15'); eq(await p.locator('#answer').innerText(), '23%', 'at least 15 with 4d6 drop lowest');
        await p.tap('#prove'); check(/10,000 rolls just now: 1[12]\.\d+ on average, 12\.24 expected/.test(await p.locator('#proof').innerText()), 'ten thousand rolls come near', await p.locator('#proof').innerText());
      }),
      visit('kept', {}, async (p, open) => {
        await p.fill('#typed', '2d6+1d8+4'); await p.tap('#save'); await p.fill('#name', '<b>Flametongue'); await p.press('#name', 'Enter');
        const q = await open(); eq(await q.locator('#saved span button').first().textContent(), '<b>Flametongue2d6 + 1d8 + 4', 'a saved roll is there in another tab, as text');
        await q.locator('#mine button').first().tap(); await rolled(q); await p.waitForFunction(() => document.querySelectorAll('#log li').length === 1);
        await p.tap('#roll'); await rolled(p); eq(await p.evaluate(() => JSON.parse(localStorage.diceRoller).log.length), 2, 'two tabs keep both rolls');
        await q.locator('#log button').first().tap(); await rolled(q); eq(await q.locator('#log li').count(), 3, 'a tap on a past roll rolls it again');
        await q.locator('#saved .x').tap(); eq(await q.locator('#saved span').count(), 0, 'removed'); await q.locator('#undo').tap(); eq(await q.locator('#saved span').count(), 1, 'and back');
      }),
      visit('a link', {}, async (p, open) => {
        eq(await p.inputValue('#typed'), '2d20kh1 + 5', 'a plus in a link is a plus'); eq(await p.locator('#total').innerText(), '?', 'a link does not roll by itself');
        const m = await open(URL + '?roll=1d20+1d6'); eq(await m.evaluate(() => [document.getElementById('mix').getAttribute('aria-pressed'), [...document.querySelectorAll('#kinds em')].map(e => e.textContent).join()]), ['true', '×1,×1'], 'a mix in a link stands on the buttons'); await m.close();
        const q = await open(URL + '?roll=2d6%2B'); check(/The link asked for “2d6\+”/.test(await q.locator('#say').innerText()), 'a broken link says so'); await q.tap('#roll'); await rolled(q);
        const r = await open(URL + '?roll=hello%2520'); check(/The link asked for “hello%20”/.test(await r.locator('#say').innerText()), 'a link with a stray % still opens');
      }, URL + '?roll=2d20kh1+5'),
      ...['{"kinds":7,"cur":"x","pool":[null,{"s":6}],"log":[1,{"r":5}],"saved":[{"name":"a","roll":"zzz"}],"typed":"boom"}', '[', 'null'].map(s => visit(`a damaged save ${s.slice(0, 9)}`, {storageState: {cookies: [], origins: [{origin: 'http://127.0.0.1:8099', localStorage: [{name: 'diceRoller', value: s}]}]}}, async p => { await p.tap('#roll'); await rolled(p); eq(await total(p), await sum(p), 'rolls all the same'); })),
      visit('less motion', {reducedMotion: 'reduce'}, async p => { await p.tap('#roll'); check(await p.evaluate(() => !diceTest.state().moving && !!diceTest.state().last), 'the result is there at once'); }),
      visit('no size', {}, async p => { for (const s of ['width:0', 'display:none', '']) { await p.evaluate(s => { document.getElementById('table').style.cssText = s; }, s); await p.waitForTimeout(120); } await p.tap('#roll'); await rolled(p); eq(await total(p), await sum(p), 'a table that had no size for a moment'); }),
      visit('narrow and wide', {viewport: {width: 320, height: 568}}, async p => {
        for (const [w, h] of [[320, 568], [360, 640], [664, 340], [820, 1100], [1280, 720]]) { await p.setViewportSize({width: w, height: h}); await p.waitForTimeout(80); eq(await p.evaluate(() => { const r = document.getElementById('roll').getBoundingClientRect(), t = document.getElementById('table').getBoundingClientRect(); return [document.documentElement.scrollWidth <= innerWidth, r.bottom <= innerHeight, t.height >= 130]; }), [true, true, true], `${w} × ${h}: no sideways, Roll in sight, a table to see`); }
      }),
    ]);
    await browser.close();
  }
}

console.log(`\n${failures ? 'FAILED' : 'ok'}: ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
