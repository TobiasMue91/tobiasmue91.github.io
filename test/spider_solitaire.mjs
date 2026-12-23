// Spider Solitaire (games/spider_solitaire.html). The rules, the lists of winnable deals and the hints run in Node on
// the page's own <script id="core">; `browser` plays the page itself in Chromium (it brings its own server).
//
//   node test/spider_solitaire.mjs                 # everything, about half a minute
//   node test/spider_solitaire.mjs rules deals     # named suites only
//   node test/spider_solitaire.mjs deals --all     # solve every listed deal again, not a sample (many minutes)
//
// The page promises that every deal can be won. Its lists were made by the solver in the core, so any change to the
// deal, the shuffle or the lists breaks that promise without a sign on screen; `deals` solves a sample again.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'games/spider_solitaire.html'), 'utf8');
const K = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return K')();
const masks = Object.fromEntries([...html.match(/const SEEDS = (.*)/)[1].matchAll(/(\d): K\.seedsFrom\('([^']+)'\)/g)].map(m => [m[1], K.seedsFrom(m[2])]));
const args = process.argv.slice(2), only = args.filter(a => !a.startsWith('--')), all = args.includes('--all');
let bad = 0, good = 0;
const ok = (c, what) => { if (c) good++; else { bad++; console.log('  FAIL ' + what); } };
const suite = async (n, f) => { if (only.length && !only.includes(n)) return; const t = Date.now(), b = bad; await f(); console.log(`${bad === b ? 'ok  ' : 'FAIL'} ${n} (${Date.now() - t} ms)`); };

// Cards by name: 'KS' is a king of spades; the second pack's twin is used when the first is taken.
const R = 'A23456789TJQK';
function table(cols, {suits = 4, down = [], stock = []} = {}) {
  const used = new Set(), card = n => { for (let set = 'SHCD'.indexOf(n[1]); set < 8; set += suits) { const c = set * 13 + R.indexOf(n[0]); if (!used.has(c)) { used.add(c); return c; } } throw Error('no more ' + n); };
  const tab = [...Array(10)].map((_, i) => ({c: (cols[i] || '').split(' ').filter(Boolean).map(card), d: down[i] || 0}));
  return {seed: 0, suits, tab, stock: stock.map(card), home: []};
}
const all104 = s => { const a = [...s.stock, ...s.home.flat(), ...s.tab.flatMap(t => t.c)]; return a.length === 104 && new Set(a).size === 104; };
const run = (s, from = 'K', to = 'A') => [...R].reverse().join('').slice([...R].reverse().indexOf(from), [...R].reverse().indexOf(to) + 1).split('').map(r => r + s).join(' ');

await suite('deal', () => {
  for (const suits of [1, 2, 4]) for (let n = 0; n < 40; n++) {
    const s = K.deal(n, suits);
    ok(all104(s) && s.stock.length === 50 && s.tab.every((t, i) => t.c.length === (i < 4 ? 6 : 5) && t.d === t.c.length - 1), `deal ${suits}/${n}`);
    const per = {}; for (let c = 0; c < 104; c++) { const k = K.rank(c) + '/' + K.suitOf(c, suits); per[k] = (per[k] || 0) + 1; }
    ok(Object.keys(per).length === 13 * suits && Object.values(per).every(v => v === 8 / suits), `packs of ${suits}`);
  }
  // Golden: a listed deal must stay the deal that was solved.
  ok(K.deal(0, 4).tab.map(t => K.top(t)).join() === '21,48,55,73,51,30,77,71,44,58', 'the shuffle changed: every list of winnable deals is void');
});

await suite('rules', () => {
  let s = table(['7S', '6H', '6S', '8D 7H', '']);
  ok(K.legal(s, {i: 1, n: 1, j: 0}) && K.legal(s, {i: 2, n: 1, j: 3}), 'any suit goes on a card one higher');
  ok(!K.legal(s, {i: 0, n: 1, j: 1}) && !K.legal(s, {i: 0, n: 1, j: 0}), 'not on a lower card, not on itself');
  ok(K.legal(s, {i: 3, n: 1, j: 4}) && !K.legal(s, {i: 3, n: 2, j: 4}), 'mixed suits do not move together');
  ok(!K.legal(s, {i: 9, n: 1, j: 4}) && !K.legal(s, {i: 0, n: 0, j: 4}) && !K.legal(s, {i: 12, n: 1, j: 0}) && !K.legal(s, null), 'nonsense is refused');
  s = table(['9S 8S 7S', 'TH', '']); ok(K.legal(s, {i: 0, n: 3, j: 1}) && K.legal(s, {i: 0, n: 2, j: 2}), 'a run moves whole or in part');
  s = table(['9S 8S 7S'], {down: [2]}); ok(K.tail(s.tab[0], 4) === 1, 'a face-down card is never part of a run');
  s = table([run('S', 'K', '2'), '5H AS'], {down: [0, 1]}); let r = K.apply(s, {i: 1, n: 1, j: 0});
  ok(r.runs.length === 1 && r.s.home.length === 1 && !r.s.tab[0].c.length && r.s.tab[1].d === 0 && r.flips.length === 1, 'king to ace leaves, the card beneath turns');
  s = table(['4D ' + run('S', 'K', '2'), 'AS'], {down: [1]}); r = K.apply(s, {i: 1, n: 1, j: 0}); ok(r.s.tab[0].c.length === 1 && r.s.tab[0].d === 0, 'the card under a finished suit turns too');
  s = table([run('S', 'K', '2'), 'AH']); ok(!K.apply(s, {i: 1, n: 1, j: 0}).runs.length, 'a suit with a stranger in it stays');
  // Dealing
  const ten = 'AS AH AC AD 2S 2H 2C 2D 3S 3H'.split(' '), full = 'KS KH KC KD KS KH KC KD QS QH'.split(' ');
  ok(K.canDeal(table(full, {stock: ten})), 'deals on a full table'); ok(!K.canDeal(table([...full.slice(0, 8), '', 'QH QS JS'], {stock: ten})), 'not over an empty column');
  ok(K.canDeal(table(['KS'], {stock: ten})), 'but it does when there are fewer cards than columns'); ok(!K.canDeal(table(full)), 'and never from nothing');
  r = K.apply(table([run('S', 'K', '2'), ...full.slice(1)], {stock: ten}), {deal: true}); ok(r.runs.length === 1 && !r.s.stock.length, 'a dealt ace can finish a suit');
  // Tapping
  ok(K.tapTarget(table(['7H', '7S', '6S']), 2, 1).j === 1, 'own suit first'); ok(K.tapTarget(table(['', '7H', '9S 6S']), 2, 1).j === 1, 'a card before an empty column');
  ok(K.tapTarget(table(['', '6S']), 1, 1) === null, 'a whole column does not hop into an empty one'); ok(K.tapTarget(table(['7H', '9S 6S 6S']), 1, 3) === null, 'a held card goes nowhere');
});

await suite('play', () => {
  let x = 9; const rnd = n => { x = Math.imul(x, 1103515245) + 12345 >>> 0; return (x >>> 8) % n; };
  for (let g = 0; g < 150; g++) {
    let s = K.deal(g, [1, 2, 4][g % 3]);
    for (let k = 0; k < 150; k++) {
      const ms = K.moves(s); if (K.canDeal(s) && (!ms.length || !rnd(15))) ms.length = 0, ms.push({deal: true}); if (!ms.length) break;
      const m = ms[rnd(ms.length)], was = JSON.stringify([s.tab.map(t => [t.c, t.d]), s.stock, s.home]); if (!K.legal(s, m)) { ok(false, 'an offered move is illegal'); break; }
      const t = K.apply(s, m).s; ok(was === JSON.stringify([s.tab.map(t => [t.c, t.d]), s.stock, s.home]), 'apply changed the state before');
      s = t; if (!all104(s) || s.tab.some(t => t.c.length && t.d >= t.c.length)) { ok(false, `game ${g} lost a card or left one hidden in front`); break; }
    }
  }
});

await suite('deals', () => {
  for (const [suits, min] of [[1, 300], [2, 300], [4, 200]]) {
    const L = masks[suits]; ok(L.length >= min && L.every((v, i) => !i || v > L[i - 1]), `${suits}: ${L.length} deals`);
    const pick = all ? L : [.03, .35, .62, .97].slice(0, suits === 4 ? 3 : 4).map(f => L[f * L.length | 0]);
    for (const seed of pick) {
      let s = K.deal(seed, suits), r; for (const width of {1: [14, 40], 2: [40], 4: [60]}[suits]) { r = K.search(s, {width, depth: 300}); if (r.won) break; }
      const legal = r.line.every(m => K.legal(s, m) && (s = K.apply(s, m).s)); ok(r.won && legal && K.won(s), `${suits} suits, seed ${seed} is listed but not won`);
    }
  }
});

await suite('hint', () => { // following the way on always leads to a better table, so hints cannot go in circles
  for (let n = 0; n < 6; n++) { let s = K.deal(masks[2][n], 2);
    for (let k = 0; k < 6; k++) { const r = K.search(s, {width: 12, depth: 25}); if (!r.line.length) { if (!K.canDeal(s)) break; s = K.apply(s, {deal: true}).s; continue; }
      const v = K.score(s); for (const m of r.line) { ok(K.legal(s, m), 'hint is legal'); s = K.apply(s, m).s; } if (r.won) break; ok(K.score(s) > v, 'a hint made nothing better'); } }
});

await suite('browser', async () => {
  const {chromium, devices} = (await import('module')).createRequire(import.meta.url)('playwright');
  const type = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
  const srv = http.createServer((q, a) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { a.writeHead(e ? 404 : 200, {'content-type': type[path.extname(f)] || 'text/plain'}); a.end(d); }); }).listen(0);
  const base = `http://localhost:${srv.address().port}/games/spider_solitaire.html`, b = await chromium.launch(), errors = [];
  const open = async (o, url) => { const c = await b.newContext(o); await c.route(u => u.hostname !== 'localhost', r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(url); await idle(p); return [p, c]; };
  const idle = p => p.waitForFunction(() => __spider.S && !__spider.busy), S = p => p.evaluate(() => JSON.stringify([__spider.S.tab.map(t => [t.c, t.d]), __spider.S.stock, __spider.S.home]));
  const phone = {...devices['iPhone 13'], deviceScaleFactor: 1};
  await Promise.all([
    (async () => { // tap, drag, undo, reload on a phone
      const [p, c] = await open(phone, base + '?deal=1-1'), s0 = await S(p);
      const at = m => p.evaluate(m => { const X = __spider, a = X.S.tab[m.i].c, b = X.S.tab[m.j].c, f = X.P[a[a.length - m.n]], t = b.length ? X.P[b[b.length - 1]] : {x: X.L.xs[m.j], y: X.L.topY}; return [f.x + 9, f.y + 9, t.x + 12, t.y + 20]; }, m);
      const first = () => p.evaluate(() => __spider.K.moves(__spider.S)[0]);
      const m = await first(), [x, y] = await at(m); await p.touchscreen.tap(x, y); await idle(p); ok(await S(p) !== s0, 'a tap moves a card');
      await p.waitForTimeout(350); const s1 = await S(p), d = await first(), [a, e, f, g] = await at(d);
      await p.mouse.move(a, e); await p.mouse.down(); await p.mouse.move((a + f) / 2, (e + g) / 2, {steps: 4}); await p.mouse.move(f, g, {steps: 4}); await p.mouse.up(); await idle(p); ok(await S(p) !== s1, 'a drag moves a card');
      const s2 = await S(p); await p.goto(base); await idle(p); ok(await S(p) === s2, 'a reload brings the table back');
      await p.click('#undo'); await p.waitForTimeout(50); ok(await S(p) === s1, 'undo works after a reload'); await p.click('#undo'); ok(await S(p) === s0, 'undo goes back to the start');
      await p.click('#stock'); await idle(p); ok(await p.evaluate(() => __spider.S.stock.length) === 40, 'the pile deals a row');
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('nav button,#stock')].every(q => { const r = q.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })), 'every control is on the screen');
      ok(await p.evaluate(() => { const X = __spider, all = [...Array(104).keys()], P = X.place({...X.S, stock: [], home: [], tab: X.S.tab.map((t, j) => ({c: j ? [] : all.slice(0, 26), d: j ? 0 : 5}))}); return P[25].y + X.L.ch <= X.L.tabMax + 1 && P[25].y - P[24].y >= 12; }), 'a column of 26 cards still ends above the buttons');
      await p.addInitScript(() => { const g = JSON.parse(localStorage['spider.v1']); g.game.line = [9999, 'x']; localStorage['spider.v1'] = JSON.stringify(g); }); await p.goto(base); await idle(p); ok(await p.evaluate(() => __spider.line.length) === 0, 'a damaged save starts afresh'); await c.close();
    })(),
    (async () => { // a whole game to its end, and the next one
      const [p, c] = await open({viewport: {width: 1280, height: 800}}, base + '?deal=1-5');
      await p.evaluate(async () => { const X = __spider, r = X.K.search(X.S, {width: 14}); for (const m of r.line) { while (X.busy) await new Promise(q => setTimeout(q, 15)); X.doMove(m); } });
      await p.waitForSelector('.veil.on', {timeout: 9000}); ok(/web is whole/.test(await p.textContent('#sheet')) && await p.evaluate(() => document.querySelectorAll('.th.on').length === 104), 'a won game ends with the whole web');
      const st = await p.evaluate(() => JSON.parse(localStorage['spider.v1'])); ok(st.stats[1].won === 1 && st.stats[1].streak === 1 && !st.game, 'the win is counted once and the table is cleared from the save');
      await p.click('[data-act=s1]'); await idle(p); ok(await p.evaluate(() => !__spider.done && !document.querySelector('.th.on')), 'the next deal starts with an empty web'); await c.close();
    })(),
    (async () => { // keys alone, and a phone on its side
      const [p, c] = await open({viewport: {width: 844, height: 390}}, base + '?deal=1-1'), m = await p.evaluate(() => __spider.K.moves(__spider.S)[0]);
      for (let k = 0; k <= m.i; k++) await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await idle(p); ok(await p.evaluate(() => __spider.line.length) === 1, 'arrows and Enter move a card');
      await p.keyboard.press('u'); await p.keyboard.press('d'); await idle(p); ok(await p.evaluate(() => __spider.S.stock.length) === 40, 'D deals'); await p.keyboard.press('h'); await p.waitForSelector('.hint,#stock.nudge'); await p.keyboard.press('n'); await p.waitForSelector('.veil.on [data-act=s4]');
      ok(await p.evaluate(() => { const r = document.querySelector('#stock span').getBoundingClientRect(); return r.bottom <= innerHeight; }), 'the pile fits a sideways phone'); await c.close();
    })()]);
  ok(!errors.length, 'page errors: ' + errors.join('; ')); await b.close(); srv.close();
});
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
