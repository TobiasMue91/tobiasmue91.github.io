/* Shopfloor (games/shopfloor.html): the rules, run out of the page's own <script id="core"> in Node, and a short play in Chromium.

     npm run test:shopfloor            everything, about half a minute
     node test/shopfloor.mjs flow draw   suites by name: flow draw floors save bot page; only `page` needs the browser

   flow    rates, bridges, splitters, merging, flush machines, jams and sweeping; nothing on a belt is lost, doubled or overlaps
   draw    what a stroke of the belt tool builds, taking it back, money that always adds up
   floors  a number always gives the same floor, with room to build; old ?seed= links lead to one floor
   save    a floor comes back as it was, goods on the belts included; damaged ones are refused
   bot     factories built at random with the player's own stroke ship every order, on floor 1 and random others, inside the budget
   page    first line by hand on a phone and a desktop, reload, undo, the last card, no errors in the console */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
const ROOT = path.resolve(import.meta.dirname, '..');
const Core = new Function(fs.readFileSync(path.join(ROOT, 'games/shopfloor.html'), 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Core')();
const { W, H, DX, DY, MACH, COST, ORDERS, opp } = Core;
let bad = 0, good = 0;
const ok = (v, what) => { if (v) { good++; if (process.env.VERBOSE) console.log('  ok', what); } else { bad++; console.log('  FAIL', what); } };
const near = (a, b, tol, what) => ok(Math.abs(a - b) <= tol, `${what}: ${(+a).toFixed(2)}, wanted ${b} within ${tol}`);
const bare = (order = 0) => { const g = Core.create(1); g.pillars.clear(); g.order = order; return g; };
const path_ = pts => { const out = [pts[0]]; for (const [x, y] of pts.slice(1)) { let [a, b] = out.at(-1); while (a !== x || b !== y) { a += Math.sign(x - a); b += a === x || a === out.at(-1)[0] ? Math.sign(y - b) : 0; out.push([a, b]); } } return out; };
const draw = (g, ...pts) => { const s = Core.stroke(g); const all = path_(pts).every(p => s.move(...p)); s.finish(); return all; };
const run = (g, sec) => { for (let i = 0; i < sec * 60; i++) Core.step(g); };
const kinds = g => Core.pieces(g).map(p => p.k).sort().join();
const riding = p => p.items ? [p.items] : p.lanes ? p.lanes.map(l => l.items) : [];

const suites = {
  flow() {
    let g = bare(); Core.put(g, 'furnace', 4, 3, 0); draw(g, [-1, 3], [4, 3]); draw(g, [5, 3], [12, 3]); run(g, 20);
    near(g.done.ingot, 20 - 11 / Core.SPEED - 1, 2, 'one furnace ships one ingot a second');
    g = bare(5); draw(g, [-1, 3], [11, 3]); g.docks = []; run(g, 40);
    let n = 0, tight = true; for (const p of Core.pieces(g)) { n += p.items.length; p.items.forEach((a, i) => { if (i && p.items[i - 1].p - a.p < Core.GAP - 1e-6) tight = false; }); }
    ok(tight && n >= 12 / Core.GAP - 1 && n <= 12 / Core.GAP + 1, `a full belt packs evenly (${n} on 12 cells)`);
    /* a bridge keeps its two lines apart */
    g = bare(5); draw(g, [-1, 3], [8, 3]); draw(g, [4, 0], [4, 7]); ok(Core.at(g, 4, 3).k === 'cross', 'straight across makes a bridge');
    Core.at(g, 4, 0).items.push({ id: 1, k: 'gear', s: 3, o: -1, p: 0 }); run(g, 12);
    ok(Core.at(g, 4, 7).items.some(i => i.k === 'gear') && Core.at(g, 8, 3).items.every(i => i.k === 'ore'), 'goods on a bridge keep to their own line');
    /* a splitter shares, and a blocked way out does not stop the other */
    g = bare(5); draw(g, [-1, 3], [8, 3]); draw(g, [4, 3], [4, 6]); ok(Core.at(g, 4, 3).k === 'split', 'out of the side makes a splitter');
    run(g, 9); const a = [5, 6, 7, 8].reduce((s, x) => s + Core.at(g, x, 3).items.length, 0), b = [4, 5, 6].reduce((s, y) => s + Core.at(g, 4, y).items.length, 0);
    ok(a >= 3 && b >= 3, `a splitter feeds both ways (${a} and ${b})`);
    g = bare(0); Core.put(g, 'furnace', 6, 3, 0); draw(g, [-1, 3], [6, 3]); draw(g, [7, 3], [12, 3]); draw(g, [3, 3], [3, 6]); run(g, 35);
    ok(g.order === 1 || g.done.ingot >= 22, `a dead end beside a splitter leaves the line running (${g.done.ingot})`);
    /* two belts into one: neither starves */
    g = bare(5); draw(g, [-1, 3], [11, 3]); draw(g, [-1, 6], [5, 6], [5, 4]); draw(g, [5, 4], [5, 3]); g.docks = [];
    let west = 0, south = 0; const m = Core.at(g, 5, 3), seen = new Set(); for (let i = 0; i < 60 * 14; i++) { Core.step(g); for (const it of m.items) if (!seen.has(it.id)) { seen.add(it.id); it.s === 2 ? west++ : south++; } }
    ok(m.k === 'belt' && west > 3 && south > 3 && Math.abs(west - south) <= Math.max(west, south) * .5, `a merge takes from both sides (${west} and ${south})`);
    /* machines set flush hand over without a belt, but not into a front */
    g = bare(1); Core.put(g, 'furnace', 0, 3, 0); Core.put(g, 'roller', 2, 3, 0); draw(g, [3, 3], [12, 3]); run(g, 20); ok(g.done.plate >= 8, `flush machines feed each other (${g.done.plate})`);
    g = bare(1); Core.put(g, 'furnace', 0, 3, 0); const r = Core.put(g, 'roller', 2, 3, 2); run(g, 10); ok(r.in.ingot === 0 && r.out === 0, 'nothing goes in at the front');
    /* the wrong goods stop at the door, and a sweep clears that line only */
    g = bare(3); Core.put(g, 'furnace', 1, 3, 0); draw(g, [-1, 3], [1, 3]); Core.put(g, 'press', 6, 3, 0); draw(g, [2, 3], [6, 3]); run(g, 12);
    const j = Core.at(g, 5, 3); ok(j.jam && j.jam.why === 'wrong' && Core.trouble(g, j).about === 'recipe', 'an ingot stops at the press');
    const ore = Core.at(g, 0, 3).items.length; Core.sweepLine(g, j); ok(!Core.at(g, 5, 3).items.length && !Core.at(g, 3, 3).items.length && Core.at(g, 0, 3).items.length === ore, 'a sweep clears the line up to its machines');
    g = bare(5); Core.put(g, 'bench', 6, 3, 0); const bench = Core.at(g, 6, 3); draw(g, [-1, 3], [6, 3]); Core.at(g, 5, 3).items.push({ id: 9, k: 'gear', s: 2, o: -1, p: .4 }); run(g, 2); ok(bench.in.gear === 1 && bench.t < 0, 'the bench waits for both parts');
  },
  draw() {
    let g = bare(); draw(g, [0, 0], [3, 0], [3, 3]); ok(Core.pieces(g).length === 7 && Core.at(g, 3, 0).d === 1 && Core.at(g, 3, 3).d === 1, 'a belt turns the corner it was drawn round');
    const s = Core.stroke(g = bare()); for (const p of [[0, 1], [1, 1], [2, 1], [3, 1], [2, 1], [1, 1]]) s.move(...p); ok(Core.pieces(g).length === 2, 'going back takes up what was laid'); s.move(1, 2); ok(Core.at(g, 1, 1).d === 1, 'and the stroke goes on from there');
    g = bare(); draw(g, [0, 3], [6, 3]); const was = JSON.stringify(Core.layout(g)), t = Core.stroke(g); for (const p of [[3, 1], [3, 2], [3, 3], [3, 4], [3, 3], [3, 2], [3, 1]]) t.move(...p);
    ok(Core.at(g, 3, 3).k === 'belt' && JSON.stringify(Core.layout(g).filter(p => p[2] === 3)) === JSON.stringify(JSON.parse(was).filter(p => p[2] === 3)), 'going back over a bridge restores the belt');
    g = bare(); draw(g, [8, 5], [11, 5], [11, 6]); ok(Core.at(g, 11, 6).d === 0, 'letting go beside a truck turns the belt to it');
    g = Core.create(1); const st = Core.stroke(g); st.move(1, 5); ok(!st.move(2, 5), 'a column stops a belt');
    g = bare(); draw(g, [2, 2], [6, 2]); const before = Core.money(g); Core.put(g, 'furnace', 3, 2, 0); ok(Core.money(g) === before - COST.furnace + 2 * COST.belt, 'a machine set on belts pays them back');
    ok(Core.canMachine(g, 'furnace', 4, 2) === 'blocked' && Core.canMachine(g, 'furnace', W - 1, 2) === 'blocked', 'machines keep off each other and the walls');
    g = bare(); for (let i = 0; i < 3; i++) Core.put(g, 'furnace', i * 3, 0, 0); ok(Core.canMachine(g, 'furnace', 9, 0) === 'ok' && (Core.put(g, 'furnace', 9, 0, 0), Core.canMachine(g, 'furnace', 0, 4)) === 'poor', 'four furnaces are all the first budget buys');
    const p = Core.stroke(g); let laid = 0, poor = false; for (let x = 0; x < W; x++) { if (p.move(x, 7)) laid++; poor = poor || p.poor; } ok(poor && Core.money(g) >= 0 && laid === 10, `belts stop when the money does (${laid})`);
    /* whatever is scribbled, the money is the budget less what stands there, and undoing to an old layout restores it */
    const r = Core.rng(5); g = Core.create(4); g.order = 5; for (let i = 0; i < 400; i++) { const q = Core.stroke(g); let x = r() * W | 0, y = r() * H | 0; q.move(x, y); for (let k = 0; k < 14; k++) { r() < .5 ? x += r() < .5 ? 1 : -1 : y += r() < .5 ? 1 : -1; q.move(x, y); if (q.end) { x = q.end.x; y = q.end.y; } } q.finish(); if (i % 7 === 0) Core.pieces(g).forEach(z => r() < .5 && Core.remove(g, z)); for (let k = 0; k < 20; k++) Core.step(g); if (Core.money(g) < 0 || Core.money(g) + Core.spent(g) !== Core.granted(g)) { ok(false, 'money after scribble ' + i); break; } }
    const l = Core.layout(g), h = Core.create(4); h.order = 5; Core.restore(h, l); ok(JSON.stringify(Core.layout(h)) === JSON.stringify(l), 'a layout comes back piece for piece');
  },
  floors() {
    let same = true, room = true, clear = true; const all = new Set();
    for (let n = 1; n <= 400; n++) {
      const a = Core.plan(n); all.add(JSON.stringify(a)); if (JSON.stringify(a) !== JSON.stringify(Core.plan(n))) same = false;
      if (a.hatches.length !== 3 || a.docks.length !== 2 || a.pillars.length < 5 || a.pillars.length > 7) room = false;
      for (const y of a.hatches) if (a.pillars.includes(y * W) || a.pillars.includes(y * W + 1)) clear = false; for (const y of a.docks) if (a.pillars.includes(y * W + W - 1)) clear = false;
    }
    ok(same, 'a number always gives the same floor'); ok(room && clear, 'doors are free on 400 floors'); ok(all.size === 400, '400 floors, all different');
    ok(Core.floorOf('demo') === Core.floorOf('demo') && Core.floorOf('demo') !== Core.floorOf('demo2') && ['a', 'ü', '', 'x'.repeat(99)].every(w => { const f = Core.floorOf(w); return Number.isInteger(f) && f >= 2 && f <= 9999; }), 'a word leads to one floor');
  },
  save() {
    const g = Core.create(7); g.order = 2; g.clock = 99.5; g.splits = [40, 80]; g.done = { plate: 5, rod: 0 }; Core.put(g, 'furnace', 5, 0, 1); draw(g, [0, 7], [4, 7]);
    const s = JSON.parse(JSON.stringify(Core.save(g))), b = Core.load(s); ok(b && JSON.stringify(Core.save(b)) === JSON.stringify(s), 'a floor comes back as it was');
    { const g = Core.create(1); Core.put(g, 'furnace', 3, 3, 0); draw(g, [0, 3], [2, 3]); draw(g, [5, 3], [11, 3]); for (let i = 0; i < 400; i++) Core.step(g);
      const t = JSON.parse(JSON.stringify(Core.save(g))), b = Core.load(t), goods = f => Core.pieces(f).reduce((n, p) => n + (p.items || []).length, 0);
      ok(goods(g) > 5 && JSON.stringify(Core.save(b).layout) === JSON.stringify(t.layout), 'the goods on the belts and the work in the machines come back too');
      for (let i = 0; i < 600; i++) { Core.step(g); Core.step(b); } ok(Math.abs(g.done.ingot - b.done.ingot) <= 1 && b.done.ingot > 5, 'and the line runs on from there');
      for (const bad of [7, [], [[[['gold', 2, -1, .5]]], 0], [[[['ore', 9, -1, .5]]], 0], [[[['ore', 2, -1, 'x']]], 0], [7, 0], [[7], 0], [[99], 9, 9, 9], [null]]) { const f = Core.load({ ...t, layout: t.layout.map(r => [...r.slice(0, 4), bad]) }); ok(f && goods(f) === 0 && Core.pieces(f).length === Core.pieces(g).length, 'goods that cannot be are left out: ' + JSON.stringify(bad)); for (let i = 0; i < 60; i++) Core.step(f); } }
    for (const [what, x] of [['no layout', { ...s, layout: null }], ['a floor that is no number', { ...s, floor: 'x' }], ['an order that is not there', { ...s, order: 9 }], ['no clock', { ...s, clock: null }], ['nothing', null], ['more than the money buys', { ...s, order: 0, layout: Array.from({ length: 5 }, (_, i) => ['furnace', i * 2, 2, 0]) }]]) { const l = Core.load(x); ok(l === null || Core.money(l) >= 0 && what !== 'nothing', 'a save with ' + what + ' does no harm'); }
    const odd = Core.load({ ...s, layout: [['furnace', 11, 7, 0], ['belt', 0, 0, 9], ['toString', 1, 1, 0], ['belt', 1, 1, 0], ['belt', 1, 1, 2]] }); ok(odd && Core.pieces(odd).length === 1, 'pieces that cannot stand there are left out');
  },
  bot() {
    const PLANS = [{ furnace: 2 }, { furnace: 2, roller: 1 }, { furnace: 2, roller: 1, lathe: 1 }, { furnace: 2, roller: 1, press: 1 }, { furnace: 3, roller: 1, lathe: 1, press: 1 }, { furnace: 2, roller: 1, lathe: 1, press: 1, bench: 1 }];
    const LIMIT = [60, 100, 100, 130, 160, 170];
    for (const floor of [1, 2, 9, 57, 1234]) {
      const r = Core.rng(floor * 77 + 5), times = [];
      for (let o = 0; o < 6; o++) {
        let done = null; const until = Date.now() + 25000;
        while (!done && Date.now() < until) { const g = Core.create(floor); g.order = o; if (!build(g, PLANS[o], r)) continue; for (let i = 0; i < LIMIT[o] * 60 && !done; i++) { Core.step(g); if (g.order !== o || g.over) done = g.clock; if (i === 2400 && !Object.keys(g.done).length) break; } }
        times.push(done);
      }
      ok(times.every(Boolean), `floor ${floor}: every order ships (${times.map(t => t ? Math.round(t) : '-').join(' ')} s)`);
    }
  },
  async page() {
    const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp' };
    const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.statusCode = 404; return s.end(); } s.setHeader('content-type', types[f.split('.').pop()] || 'application/octet-stream'); fs.createReadStream(f).pipe(s); }).listen(0);
    const url = `http://localhost:${server.address().port}/games/shopfloor.html`;
    let pw; for (const from of [ROOT + '/', '/opt/node22/lib/node_modules/', '/usr/lib/node_modules/', '/usr/local/lib/node_modules/']) try { pw = createRequire(from)('playwright'); break; } catch {} if (!pw) pw = (await import('playwright')).default;
    const browser = await pw.chromium.launch();
    await Promise.all([['phone', 390, 844], ['desktop', 1280, 800], ['small phone', 375, 553], ['phone on its side', 844, 390]].map(async ([name, width, height]) => {
      const touch = name !== 'desktop', cx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), p = await cx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      await p.goto(url); await p.waitForFunction(() => window.shop);
      await p.waitForTimeout(200);
      const at = (x, y) => p.evaluate(([x, y]) => shop.cell(x, y), [x, y]), layout = () => p.evaluate(() => JSON.stringify(shop.Core.layout(shop.g)));
      const drag = async (...pts) => { await p.mouse.move(...await at(...pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...await at(...q), { steps: 8 }); await p.mouse.up(); };
      const size = await p.evaluate(() => shop.S); ok(size >= (name === 'phone' ? 40 : 26), `${name}: cells of ${Math.round(size)}px`);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#bar button,#top button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })), `${name}: every button is on the screen`);
      await p.mouse.click(...await at(2.5, 3.5)); await drag([-.7, 3], [2, 3]); await drag([3, 3], [12, 3]);
      const built = await layout(); ok(JSON.parse(built).length === 11, `${name}: a furnace, a belt in, a belt out`);
      await p.click('#undo'); ok(JSON.parse(await layout()).length === 3, `${name}: undo takes the last stroke back`); await drag([3, 3], [12, 3]);
      await p.click('#go'); await p.click('#speed'); await p.click('#speed'); await p.waitForFunction(() => shop.g.done.ingot >= 2, null, { timeout: 20000 });
      await p.reload(); await p.waitForFunction(() => window.shop); ok(await layout() === built && await p.evaluate(() => shop.g.done.ingot >= 2 && !shop.running), `${name}: a reload finds the floor as it was, stopped`);
      await p.click('#go'); await p.waitForFunction(() => shop.g.order === 1, null, { timeout: 30000 }); await p.waitForFunction(() => shop.tool === 'roller', null, { timeout: 8000 }); ok(true, `${name}: the first order brings the roller`);
      await p.evaluate(() => { const g = shop.g; g.order = 5; g.done = { engine: 49 }; g.splits = [1, 2, 3, 4, 5]; shop.Core.sweep(g); shop.g.cells.fill(null); const b = shop.Core.put(g, 'bench', 10, 3, 0); b.out = 1; }); await p.click('#go');
      await p.waitForSelector('#end:not([hidden])', { timeout: 15000 }); ok(await p.evaluate(() => JSON.parse(localStorage['shopfloor.v2']).best[1] > 0), `${name}: the last order brings the card and keeps the time`);
      await p.click('#endNext'); ok(await p.evaluate(() => shop.g.floor === 2 && location.search === '?floor=2'), `${name}: on to the next floor`);
      await p.goto(url + '?seed=demo'); await p.waitForFunction(() => window.shop); ok(await p.evaluate(() => shop.g.floor === shop.Core.floorOf('demo')), `${name}: an old link opens its floor`);
      await p.click('#menuBtn'); ok(await p.isVisible('#menu'), `${name}: the menu opens`);
      ok(!errors.length, `${name}: a quiet console ${errors.join(' | ')}`); await cx.close();
    }));
    await browser.close(); server.close();
  },
};

/* A factory at random for the current order: machines anywhere, belts by the shortest way, laid with the player's own stroke. */
function build(g, counts, rnd) {
  const ms = [], kind = new Map(), fed = new Set(), want = ORDERS[g.order].want;
  for (const k in counts) for (let i = 0; i < counts[k]; i++) {
    let put = null;
    for (let t = 0; t < 60 && !put; t++) { const x = rnd() * (W - 1) | 0, y = rnd() * (H - 1) | 0, d = rnd() < .7 ? 0 : rnd() * 4 | 0; if (d === 0 && x > W - 3 && !g.docks.some(q => q.y === y || q.y === y + 1) || Core.foot(k, x, y).some(c => Core.at(g, ...c)) || Core.canMachine(g, k, x, y) !== 'ok') continue; put = Core.put(g, k, x, y, d); }
    if (!put) return false; ms.push(put);
  }
  const route = (starts, goal) => {
    const q = [], prev = new Map(); for (const s of starts) if (!prev.has(s.join())) { prev.set(s.join(), null); q.push(s); }
    while (q.length) {
      const s = q.shift(), [x, y, d] = s, here = Core.at(g, x, y);
      for (let e = 0; e < 4; e++) {
        if (d >= 0 && (e === opp(d) || here && here.k === 'belt' && prev.get(s.join()) && e !== d)) continue;
        const a = x + DX[e], b = y + DY[e];
        if (goal(a, b, e)) { const p = [[a, b]]; for (let c = s; c; c = prev.get(c.join())) p.push(c.slice(0, 2)); return p.reverse(); }
        const n = Core.at(g, a, b), key = [a, b, e].join(); if (!Core.inside(a, b) || g.pillars.has(b * W + a) || n && !(n.k === 'belt' && n.d % 2 !== e % 2) || prev.has(key)) continue; prev.set(key, s); q.push([a, b, e]);
      }
    }
    return null;
  };
  const jobs = ms.flatMap(m => Object.keys(MACH[m.k].in).map(k => ({ k, m, into: true }))).sort(() => rnd() - .5).concat(ms.map(m => ({ k: MACH[m.k].out, m })).sort(() => rnd() - .5));
  for (const { k, m, into } of jobs) {
    let from = [];
    if (into) {
      if (k === 'ore') for (const h of g.hatches) if (!Core.at(g, 0, h.y) && !g.pillars.has(h.y * W)) from.push([-1, h.y, -1]);
      for (const o of ms) if (MACH[o.k].out === k && !fed.has(o)) for (const c of Core.front(o)) from.push([...c, o.d]);
      for (const [p, q] of kind) if (q === k && p.k === 'belt' && Core.at(g, p.x, p.y) === p) from.push([p.x, p.y, -1]);
      from.sort(() => rnd() - .5);
    } else if (fed.has(m)) continue; else from = Core.front(m).map(c => [...c, m.d]);
    const way = route(from, (a, b, e) => { if (a === W) return !into && k in want && g.docks.some(q => q.y === b); const n = Core.at(g, a, b); return !!n && (into ? n === m && n.d !== opp(e) : MACH[n.k] ? !!MACH[n.k].in[k] && n.d !== opp(e) : n.k === 'belt' && kind.get(n) === k && n.d !== opp(e)); });
    if (!way) return false;
    const src = Core.at(g, ...way[0]); if (src && MACH[src.k]) { if (way[0][0] + DX[src.d] !== way[1][0] || way[0][1] + DY[src.d] !== way[1][1]) return false; fed.add(src); }
    const s = Core.stroke(g); if (!way.every(c => s.move(...c))) return false;
    for (const c of way) { const p = Core.at(g, ...c); if (p && !MACH[p.k] && p.k !== 'cross' && !kind.has(p)) kind.set(p, k); }
  }
  return Core.money(g) >= 0;
}

for (const n of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(suites)) { if (!suites[n]) { console.log('no suite called ' + n); process.exit(1); } console.log(n); await suites[n](); }
console.log(bad ? `${bad} failed, ${good} passed` : `all ${good} passed`); process.exit(bad ? 1 : 0);
