#!/usr/bin/env node
// Test suite for games/mahjong_solitaire.html (Small Hours).
//
// The rules run out of the page's <script id="core"> in Node; the second half opens the page in Chromium.
// What it promises: every table is stacked soundly and "Four winds" is the same left and right (its first draft had
// hooked arms and read as a swastika); every deal can be cleared; one seed deals the same tiles in every browser, also
// in one that sorts differently (the first draft sorted with random numbers and dealt a seed in two ways); a shuffle
// keeps the tiles that are left and can be cleared even when they lie on top of each other; a saved game replays to the
// same table; care pays (a careful bot clears far more than a random one). In the page: tapping takes pairs, a held-in
// tile stays, a game survives a reload, a damaged save or blocked storage starts a fresh one, "Take back" leads to a
// table that can be cleared, a finished daily table is kept for daily.js.
//
//   node test/mahjong_solitaire.mjs        # about ten seconds;  add "rules" to skip the browser
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const root = new URL('../', import.meta.url), html = readFileSync(new URL('games/mahjong_solitaire.html', root), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const load = (before = '') => { const c = vm.createContext({}); vm.runInContext(before + src + ';this.Core = Core;', c); return c.Core; };
const C = load();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const count = on => on.filter(f => f >= 0).length, kinds = on => on.filter(f => f >= 0).sort((a, b) => a - b).join();

for (const [id, L] of Object.entries(C.LAYOUTS)) {
  ok(L.n % 2 === 0 && L.n <= 144, `${id}: an even number of tiles`);
  ok(new Set(L.slots.map(String)).size === L.n, `${id}: no place twice`);
  ok(!L.slots.some((a, i) => L.slots.some((b, j) => i < j && a[2] === b[2] && Math.abs(a[0] - b[0]) < 2 && Math.abs(a[1] - b[1]) < 2)), `${id}: no two tiles in one another`);
  ok(L.slots.every((p, i) => p[2] === 0 || L.below[i].length > 0), `${id}: nothing hangs in the air`);
}
const W = C.LAYOUTS.winds, at = new Set(W.slots.map(String));
ok(W.slots.every(([x, y, z]) => at.has([2 * W.w - 2 - x, y, z].join())), 'Four winds is the same left and right');

// A browser is free to sort another way as long as the comparator is honest, so the deal must not notice.
const other = load(`Array.prototype.sort = function (f) { for (let i = 1; i < this.length; i++) { const v = this[i]; let j = i - 1; while (j >= 0 && f(this[j], v) > 0) { this[j + 1] = this[j]; j--; } this[j + 1] = v; } return this; };`);
for (const id in C.LAYOUTS) for (let s = 1; s <= 40; s++) {
  const L = C.LAYOUTS[id], on = C.deal(id, s);
  ok(JSON.stringify(on) === JSON.stringify(other.deal(id, s)), `${id} ${s}: the same deal in every browser`);
  const n = {}; on.forEach(f => n[C.kind(f)] = (n[C.kind(f)] || 0) + 1);
  ok(on.every(f => f >= 0 && f < 42) && Object.values(n).every(k => k === 2 || k === 4), `${id} ${s}: every kind two or four times`);
  const way = C.wayFrom(L, on, 3000), t = on.slice();
  ok(way && way.length === L.n / 2 && way.every(([a, b]) => { const good = C.isFree(L, t, a) && C.isFree(L, t, b) && C.kind(t[a]) === C.kind(t[b]); t[a] = t[b] = -1; return good; }), `${id} ${s}: can be cleared, by legal moves`);
}
ok(JSON.stringify(C.daily('2026-12-25')) === '{"layout":"catnap","seed":77003,"log":[],"day":"2026-12-25"}', 'the daily table of a day does not change');
ok(C.deal('catnap', 77003).slice(0, 12).join() === '27,10,17,9,5,17,26,33,13,24,13,18', 'nor do its tiles');

let random = 0, careful = 0, games = 0;
for (let s = 1; s <= 240; s++) {
  const id = C.ORDER[s % 6], L = C.LAYOUTS[id], r = C.rng(s);
  for (const care of [0, 1]) {
    const g = {layout: id, seed: s, log: []}; let on = C.deal(id, s), mixed = 0;
    for (;;) {
      const p = C.pairs(L, on);
      if (!p.length) {
        if (!count(on)) { if (!mixed) care ? careful++ : random++; break; }
        if (mixed > 3) break;
        const was = kinds(on); on = C.reshuffle(id, on, s * 7 + mixed); g.log.push([s * 7 + mixed]); mixed++;
        ok(kinds(on) === was, `${id} ${s}: a shuffle keeps the tiles`); ok(!!C.wayFrom(L, on, 3000), `${id} ${s}: and can be cleared`);
        continue;
      }
      const free = {}, all = {}; C.free(L, on).forEach(i => free[C.kind(on[i])] = (free[C.kind(on[i])] || 0) + 1); on.forEach(f => f >= 0 && (all[C.kind(f)] = (all[C.kind(f)] || 0) + 1));
      const worth = m => { const k = C.kind(on[m[0]]); return (free[k] === all[k] ? 100 : 0) + m.reduce((a, i) => a + L.slots[i][2] * 1.5 + L.below[i].length / 2 + [...L.left[i], ...L.right[i]].filter(j => on[j] >= 0).length, 0) + r(); };
      const m = care ? p.map(q => [worth(q), q]).sort((a, b) => b[0] - a[0])[0][1] : p[Math.floor(r() * p.length)];
      on[m[0]] = on[m[1]] = -1; g.log.push(m);
    }
    ok(JSON.stringify(C.play(g)) === JSON.stringify(on), `${id} ${s}: a save replays to the same table`);
  }
  games++;
}
console.log(`cleared without a shuffle: ${Math.round(100 * random / games)}% at random, ${Math.round(100 * careful / games)}% with care`);
ok(random / games < .6 && careful / games > .7, 'care pays');
const tower = Array(C.LAYOUTS.catnap.n).fill(-1), top = C.LAYOUTS.catnap.slots.findIndex(p => p[2] === 1); tower[top] = 3; tower[C.LAYOUTS.catnap.below[top][0]] = 3;
ok(!C.pairs(C.LAYOUTS.catnap, tower).length && C.pairs(C.LAYOUTS.catnap, C.reshuffle('catnap', tower, 5)).length === 1, 'two alike on top of each other are laid side by side');
let threw = false; try { C.play({layout: 'moon', seed: 3, log: [[0, 1]]}); } catch (e) { threw = true; } ok(threw, 'an illegal save is refused');

if (process.argv[2] !== 'rules') {
  const {chromium} = createRequire(import.meta.url)('playwright');
  const server = createServer((q, a) => { try { const f = readFileSync(new URL('.' + q.url.split('?')[0], root)); a.writeHead(200, {'content-type': q.url.includes('.html') ? 'text/html' : q.url.includes('.js') ? 'text/javascript' : 'application/octet-stream'}); a.end(f); } catch (e) { a.writeHead(404); a.end(); } }).listen(0);
  await new Promise(r => server.on('listening', r));
  const url = `http://localhost:${server.address().port}/games/mahjong_solitaire.html`, browser = await chromium.launch(), KEY = 'smallhours.v1';
  const fresh = async (init) => { const c = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, reducedMotion: 'reduce'}); await c.route(/googleapis|gstatic/, r => r.abort()); if (init) await c.addInitScript(init); const p = await c.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); return p; };
  const open = async (p, q = '') => { await p.goto(url + q); await p.waitForFunction(() => window.__mahjong); await p.waitForTimeout(150); };
  const tapTile = async (p, i) => { const [x, y] = await p.evaluate(i => __mahjong.centre(i), i); await p.touchscreen.tap(x, y); };
  const left = p => p.evaluate(() => __mahjong.on.filter(f => f >= 0).length);

  const play = async () => {
    const p = await fresh(); await open(p, '?table=moon&deal=5');
    const held = await p.evaluate(() => { const m = __mahjong; return m.L.slots.findIndex((s, i) => s[2] === 2 && !Core.isFree(m.L, m.on, i)); });
    await tapTile(p, held); ok(await left(p) === 100, 'a held-in tile stays');
    for (let k = 0; k < 4; k++) { const [a, b] = await p.evaluate(() => Core.wayFrom(__mahjong.L, __mahjong.on)[0]); await tapTile(p, a); await tapTile(p, b); }
    ok(await left(p) === 92, 'four pairs taken by touch'); await p.click('#undo'); ok(await left(p) === 94, 'undo brings a pair back');
    const was = await p.evaluate(() => JSON.stringify(__mahjong.on)); await open(p); ok(await p.evaluate(() => JSON.stringify(__mahjong.on)) === was, 'the game is there after a reload');
    await open(p, '?daily'); await open(p); ok(await p.evaluate(() => !!__mahjong.G.day), 'the last table opened comes back'); await open(p, '?table=moon&deal=5'); ok(await p.evaluate(() => JSON.stringify(__mahjong.on)) === was, 'the daily table does not disturb the other game');
    await p.focus('#table'); for (const k of ['ArrowRight', 'ArrowDown', 'Enter', 'Escape', 'h', 'ArrowLeft']) await p.keyboard.press(k); ok(/ (of|wind|dragon)|^[A-Z]/.test(await p.textContent('#sr')), 'the arrow keys name the tile they are on');
    await p.click('#tablesBtn'); await p.click('#tables button:nth-child(2)'); ok(await left(p) === 68, 'another table opens fresh'); await p.click('#tablesBtn'); ok(/47 pairs left/.test(await p.textContent('#tables button:nth-child(3)')), 'the menu knows the unfinished table');
    await p.click('#tables button:nth-child(3)'); ok(await p.evaluate(() => JSON.stringify(__mahjong.on)) === was, 'opening another table does not cost the one before');
    ok(!p.errors.length, 'no errors in play: ' + p.errors); await p.context().close();
  };
  const stuck = async () => {
    const p = await fresh(); await open(p, '?table=turtle&deal=5');
    await p.evaluate(() => { for (let s = 5; ; s++) { __mahjong.start({layout: 'turtle', seed: s, log: [], time: 0, help: 0}); for (let q; (q = Core.pairs(__mahjong.L, __mahjong.on)).length;) __mahjong.take(...q[0]); if (!__mahjong.over) return; } });
    await p.waitForFunction(() => /\d|one/.test(document.getElementById('stuckUndo').textContent), null, {timeout: 9000}); await p.click('#stuckUndo');
    ok(await p.evaluate(() => !!Core.wayFrom(__mahjong.L, __mahjong.on, 3000)), '"Take back" leads to a table that can be cleared');
    await p.evaluate(() => { for (let q; (q = Core.pairs(__mahjong.L, __mahjong.on)).length;) __mahjong.take(...q[0]); }); await p.waitForSelector('#stuck.on'); await p.click('#stuckShuffle');
    ok(await p.evaluate(() => Core.pairs(__mahjong.L, __mahjong.on).length > 0), 'a shuffle opens the table again'); ok(!p.errors.length, 'no errors when stuck: ' + p.errors); await p.context().close();
  };
  const daily = async () => {
    const p = await fresh(); await open(p, '?daily'); await p.evaluate(() => { for (const m of Core.wayFrom(__mahjong.L, __mahjong.on, 3000)) __mahjong.take(...m); });
    await p.waitForSelector('#end.on'); const s = await p.evaluate(k => JSON.parse(localStorage[k]), KEY); ok(Object.values(s.days)[0]?.t >= 1 && !s.daily, 'a finished daily table is kept as a result, not as a game');
    await p.click('#again'); ok(await left(p) > 60 && await p.evaluate(() => !__mahjong.G.day && !document.querySelector('.over')), 'another deal follows'); ok(!p.errors.length, 'no errors at the end: ' + p.errors); await p.context().close();
  };
  const broken = async () => {
    for (const bad of ['{', 'null', '7', '{"games":{"moon":{"layout":"moon","seed":3,"log":[[0,1]]}},"at":"moon"}', '{"games":{"moon":{"layout":"nowhere","seed":1,"log":[]}},"days":3,"set":null,"at":"moon"}', '{"daily":{"layout":"moon","log":7},"at":"daily"}']) {
      const p = await fresh(`if (!sessionStorage.x) { sessionStorage.x = 1; localStorage['${KEY}'] = ${JSON.stringify(bad)}; }`); await open(p); ok(!p.errors.length && await left(p) > 60, `a fresh game in place of ${bad}: ${p.errors}`); await p.context().close();
    }
    const p = await fresh(`Object.defineProperty(window, 'localStorage', {get() { throw new Error('blocked'); }});`); await open(p); ok(!p.errors.length && await left(p) > 60, 'plays without storage: ' + p.errors); await p.context().close();
  };
  const small = async () => {
    const p = await fresh(); await open(p, '?table=turtle&deal=5');
    ok(await p.evaluate(() => __mahjong.G.layout === 'turtle_up' && __mahjong.G.seed === 5 && __mahjong.V.tw > 36), 'a link to the wide Turtle stands it up on a narrow screen');
    ok(/another deal/.test(await p.textContent('#say')), 'and says that it is another deal');
    // Stuck: the hint has nothing to say. Cleared after a shuffle: no best time comes of it.
    await p.evaluate(() => { for (let s = 5; ; s++) { __mahjong.start({layout: 'catnap', seed: s, log: [], time: 0, help: 0}); for (let q; (q = Core.pairs(__mahjong.L, __mahjong.on)).length;) __mahjong.take(...q[0]); if (!__mahjong.over) break; } });
    await p.waitForSelector('#stuck.on'); ok(await p.isDisabled('#hint'), 'no hint while the stuck card is up'); await p.click('#stuckShuffle'); ok(!await p.isDisabled('#hint'), 'and one again after the shuffle');
    await p.evaluate(() => { for (const m of Core.wayFrom(__mahjong.L, __mahjong.on, 3000)) __mahjong.take(...m); }); await p.waitForSelector('#end.on');
    const best = await p.evaluate(k => JSON.parse(localStorage[k]).best, KEY); ok(await p.evaluate(() => __mahjong.G.log.some(m => m.length === 1)) && /does not count/.test(await p.textContent('#endS')) && !best.catnap, 'a shuffled table sets no best time');
    // The first flower picked up explains itself, once.
    await p.evaluate(() => { for (let s = 1; ; s++) { __mahjong.start({layout: 'moon', seed: s, log: [], time: 0, help: 0}); const i = Core.free(__mahjong.L, __mahjong.on).find(i => __mahjong.on[i] >= 34 && __mahjong.on[i] < 38); if (i >= 0) { __mahjong.tap(i); break; } } });
    ok(/Any flower/.test(await p.textContent('#say')), 'the first flower says what it goes with'); ok(!p.errors.length, 'no errors on a small screen: ' + p.errors); await p.context().close();
  };
  await Promise.all([play(), stuck(), daily(), broken(), small()]); await browser.close(); server.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
