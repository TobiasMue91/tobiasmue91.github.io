#!/usr/bin/env node
// Test suite for games/gulp.html.
//
// Gulp makes one promise: none of its eighteen techniques is a +5 %. Each one has to be felt at once, whichever of the
// three on offer the player took before it. Every number in the page's <script id="core"> pulls on that (a faster tongue
// makes a loop worth less, more flies make lightning worth more), and nothing of it shows in a diff. This runs the block
// alone in Node, with a bot that has a person's hands: a finger of 1000 units a second, four taps a second at most, a
// new idea three times a second and a second and a half to choose a card.
//
//   node test/gulp.mjs                  everything (about 40 s, on all cores)
//   node test/gulp.mjs rules worth      named suites only
//   node test/gulp.mjs worth --table    prints what every technique multiplies in every pond that was tried
//
// Suites: rules (what a lick, a purchase and the sun do; which cards are on offer; a save goes on where it was),
// worth (each technique in five of the ponds in which it can be on offer, from the barest to the fullest, before and
// after: at least 1.2 times the income in every one, at least double in the middle), pacing (whole days with random
// choices: 14 to 34 minutes for the bot, never two and a half minutes without a new card; the four big insects that block
// the way take between 4 and 48 seconds each, and of their small kin most are caught but not all).

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {fork} from 'child_process';
import {cpus} from 'os';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const page = args.find(a => a.startsWith('--page='));
const HTML = readFileSync(page ? page.slice(7) : join(HERE, '..', 'games', 'gulp.html'), 'utf8');
const ctx = vm.createContext({});
vm.runInContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nthis.G = GULP;', ctx);
const G = ctx.G;

/* a person at the pond; choose(offers) says which card, or null to never buy */
function play({save, seed, aspect = .7, seconds = 3600, choose = null, from = 4, fights = []}) {
  const R = G.rng(seed*77 + 5), s = save || G.newSave(), g = G.start(s, {aspect, seed, calm: !choose}), log = [], dt = 1/40;
  let think = 0, tap = 0, fx = g.W/2, fy = g.H*.4, go = [fx, fy], wait = 0, at = 0, mark = 0, fight = 0;
  while (g.t < seconds) {
    think -= dt; tap -= dt;
    // something that fights back comes first; a person needs a quarter of a second to see that it closed or shows its sting
    const o = g.foes[0]; if (o && think <= 0 && (o.big || g.t%60 < 45)) { think = .28; go = o.shut ? [o.x + (o.x > g.W/2 ? -1 : 1)*330, g.H*.62] : [o.x + (R() - .5)*70, o.y + (R() - .5)*70]; if (o.shut && !g.K.hold) tap = .3; }
    if (think <= 0 && g.n) {
      think = .33; let best = -1e9;
      for (let c = 0; c < 7; c++) {
        const i = R()*g.n | 0; if (g.kind[i] > 2) continue; let m = 0;
        if (g.K.sticky || g.K.hold) { for (let j = 0; j < 60; j++) { const o = R()*g.n | 0; if ((g.x[o] - g.x[i])**2 + (g.y[o] - g.y[i])**2 < 14400) m++; } } else m = 20 - Math.hypot(g.x[i] - g.frogs[0].mx, g.y[i] - g.frogs[0].my)/60;
        m += g.kind[i] === 2 ? 60 : g.kind[i]*9; m -= Math.hypot(g.x[i] - fx, g.y[i] - fy)/160;
        if (m > best) { best = m; go = [g.x[i] + (R() - .5)*50, g.y[i] + (R() - .5)*50]; }
      }
    }
    if (g.K.hold) { const d = Math.hypot(go[0] - fx, go[1] - fy) || 1, m = Math.min(d, 1000*dt); fx += (go[0] - fx)/d*m; fy += (go[1] - fy)/d*m; if (g.frogs[0].down) G.move(g, fx, fy); else G.press(g, fx, fy); }
    else if (tap <= 0 && g.frogs[0].state === 'rest' && !g.frogs[0].tap) { G.press(g, ...go); G.release(g); tap = .27; think = 0; [fx, fy] = go; }
    G.step(g, dt); for (const e of g.ev) if (e.e === 'felled' || e.e === 'fled') { if (!e.big) fights.push({kin: true, won: e.e === 'felled', place: s.beat}); } g.ev.length = 0; if (g.guard) fight += dt; else if (g.away) { fights.push({big: s.beat, sec: fight}); fight = 0; G.arrive(g); } if (!mark && g.t >= from) mark = s.total;
    if (choose && s.food >= G.price(s) && (wait += dt) > 1.5) { wait = 0; const id = choose(G.offers(s), R); log.push({id, sec: g.t - at}); at = g.t; G.buy(g, id); if (id === 'sun') break; }
  }
  return {s, g, log, fights, rate: (s.total - mark)/(g.t - from)};
}

/* the ponds in which a technique can be on offer, barest first */
const LEAD = 2, lane = id => G.NAMES.find(l => G.LANES[l].includes(id));
function ponds(id) {
  const l = lane(id), i = G.LANES[l].indexOf(id), [p, q] = G.NAMES.filter(x => x !== l), all = [];
  for (let a = 0; a <= 6; a++) for (let b = 0; b <= 6; b++) { const m = Math.min(i, a, b); if (i - m < LEAD && Math.max(a, b) - m <= LEAD) all.push({[l]: i, [p]: a, [q]: b}); }
  all.sort((x, y) => G.NAMES.reduce((n, k) => n + x[k] - y[k], 0));
  return [...new Set([0, 1, 2, 3, 4].map(k => Math.round(k*(all.length - 1)/4)))].map(k => all[k]);
}
const jobs = {
  worth({id, got, seed}) { const r = [0, 0]; for (const more of [0, 1]) for (const aspect of [.7, 2.4]) { const save = G.newSave(); Object.assign(save.got, got); save.got[lane(id)] += more; r[more] += play({save, seed, aspect, seconds: 26}).rate; } return {id, got, x: r[1]/r[0]}; },
  day({seed}) { const r = play({seed, aspect: seed%2 ? .7 : 2.4, choose: (o, R) => o[R()*o.length | 0]}); return {seed, fights: r.fights, done: r.log.at(-1)?.id === 'sun', min: r.g.t/60, longest: Math.max(...r.log.map(l => l.sec)), first: r.log[0].sec}; },
};
if (process.send) { process.on('message', m => m ? process.send(jobs[m.job](m)) : process.exit()); process.send('ready'); }
else await main();

function everywhere(list) {
  return new Promise(done => { const out = []; let next = 0, open = 0;
    for (let i = 0; i < Math.min(list.length, cpus().length); i++) { const c = fork(fileURLToPath(import.meta.url), args); open++; let mine = -1; c.on('message', m => { if (m !== 'ready') out[mine] = m; if (next < list.length) c.send(list[mine = next++]); else c.send(0); }); c.on('exit', () => { if (!--open) done(out); }); } });
}
async function main() {
  let bad = 0, good = 0; const check = (ok, what, detail = '') => { if (ok) { good++; if (process.env.VERBOSE) console.log('  ok    ' + what); } else { bad++; console.log('  FAIL  ' + what + (detail ? '\n          ' + detail : '')); } };
  const named = args.filter(a => !a.startsWith('--')), suites = named.length ? named : ['rules', 'worth', 'pacing'];

  if (suites.includes('rules')) {
    console.log('=== rules ===');
    const run = (g, sec) => { for (let t = 0; t < sec; t += 1/60) G.step(g, 1/60); };
    { const s = G.newSave(), g = G.start(s, {seed: 3}), i = 0; G.press(g, g.x[i], g.y[i]); G.release(g); run(g, 1.6); check(s.total === 1, 'a tap on a fly eats that one fly', 'ate ' + s.total); }
    { let hits = 0; for (let k = 0; k < 40; k++) { const s = G.newSave(), g = G.start(s, {seed: k + 1, aspect: k%2 ? .5 : 2.6}), i = k%g.n; G.press(g, g.x[i] + (k%3 - 1)*30, g.y[i] + 25); G.release(g); run(g, 2.2); hits += s.total > 0; } check(hits >= 38, 'a tap a little beside a fly still gets it, on a phone and on a monitor', hits + ' of 40'); }
    { const s = G.newSave(); s.got.tongue = 2; const g = G.start(s, {seed: 2}); G.press(g, g.W*.5, g.H*.4); run(g, 6); check(g.frogs[0].state === 'held', 'with Hold the tongue stays out as long as the finger is down'); G.release(g); run(g, 2); check(g.frogs[0].state === 'rest', 'and comes home when it is lifted'); }
    { let ok = true, seen = new Set(); const walk = got => { const k = JSON.stringify(got); if (seen.has(k)) return; seen.add(k); const s = G.newSave(); Object.assign(s.got, got); const o = G.offers(s), v = Object.values(got), n = v[0] + v[1] + v[2]; if (n === 18) { if (o.join() !== 'sun') ok = false; return; } if (!o.length || Math.max(...v) - Math.min(...v) > LEAD) ok = false; for (const id of o) walk({...got, [lane(id)]: got[lane(id)] + 1}); }; walk({tongue: 0, frog: 0, pond: 0}); check(ok, `there is always a card, never a lane more than two ahead, and the sun comes last (${seen.size} ponds)`); }
    { const s = G.newSave(), g = G.start(s, {seed: 4}); s.food = 5; check(!G.buy(g, 'sticky'), 'nothing is sold to a hungry frog'); s.food = 6; check(!G.buy(g, 'hold') && G.buy(g, 'sticky') && s.got.tongue === 1, 'a full one gets what is on offer and nothing else'); }
    { let up = true; for (let i = 1; i < G.PRICE.length; i++) if (!(G.PRICE[i] > G.PRICE[i - 1])) up = false; check(up && G.PRICE.length === 19, 'nineteen prices, each above the last'); const s = G.newSave(); s.got.pond = 1; const p = G.price(s); s.since = 200; check(G.price(s) < p*.5 && G.price(s) >= p*.2, 'a frog that waits long settles for less'); }
    { const s = G.newSave(); for (const l of G.NAMES) s.got[l] = 6; const g = G.start(s, {seed: 5}); run(g, 4); s.food = 1e12; check(G.buy(g, 'sun'), 'the sun can be bought'); run(g, 3); check(s.sun < .01 && !s.eaten, 'it does not come by itself'); G.press(g, 500, 300); run(g, 4); const a = s.sun; G.release(g); run(g, 2); check(a > .3 && s.sun < a && s.sun > a*.6, 'it comes while it is held and slips back a little when let go'); G.press(g, 500, 300); run(g, 9); check(s.eaten, 'nine seconds of pulling swallow it'); const t = s.t; run(g, 20); check(s.t === t && g.n <= 70 && !g.ring && g.fever <= 0, 'after that the clock stands still and the pond is quiet'); }
    { const mk = () => { const s = G.newSave(); s.got.tongue = 3; s.got.frog = 3; s.got.pond = 3; return s; }, a = play({save: mk(), seed: 8, seconds: 8}).s, b = play({save: mk(), seed: 8, seconds: 8}).s; check(JSON.stringify(a) === JSON.stringify(b), 'the same seed and the same hands give the same day'); const c = JSON.parse(JSON.stringify(a)), g = G.start(c, {seed: 1}); run(g, 1); check(c.total >= a.total && G.count(c) === 9, 'a save goes on where it was'); }
    { const s = G.newSave(); for (const l of G.NAMES) s.got[l] = 6; const r = play({save: s, seed: 6, seconds: 20}); let bad = 0; for (let i = 0; i < r.g.n; i++) if (![r.g.x[i], r.g.y[i], r.g.vx[i]].every(Number.isFinite)) bad++; check(!bad && r.g.n < G.MAX && Number.isFinite(s.total), 'the fullest pond stays whole', r.g.n + ' flies'); }
    { const s = G.newSave(); Object.assign(s.got, {tongue: 2, frog: 1, pond: 1}); s.food = 1e9; const g = G.start(s, {seed: 9}); run(g, 1.5); check(g.guard && g.foes.length === 1 && g.foes[0].k === G.STAG && !g.full, 'after the fourth technique something big is in the way'); check(!G.buy(g, G.offers(s)[0]), 'and nothing is learnt before it is gone');
      const o = g.foes[0]; o.t = 3; run(g, .05); const hp = o.hp; G.press(g, o.x, o.y); run(g, .5); check(o.hp === hp, 'a closed shell takes no bite'); G.release(g);
      for (let i = 0; i < 60*90 && g.guard; i++) { if (!o.shut && g.frogs[0].state === 'rest') { G.press(g, o.x, o.y); G.release(g); } G.step(g, 1/60); } check(s.beat === 1 && g.away, 'an open one does, and in the end it is beaten'); run(g, 1); check(!g.foes.length && g.frogs.every(f => f.state === 'rest'), 'the tongues are in before the hop'); G.arrive(g); run(g, .5); check(g.full && G.buy(g, G.offers(s)[0]), 'after it the technique that was paid for is there'); }
    { const s = G.newSave(); Object.assign(s.got, {tongue: 3, frog: 3, pond: 3}); delete s.beat; G.start(s, {}); check(s.beat === 2, 'a save from before there were places wakes up in the right one', s.beat); }
  }
  const list = []; if (suites.includes('pacing')) for (let k = 1; k <= 6; k++) list.push({job: 'day', seed: k}); const days = list.length;
  if (suites.includes('worth')) for (const id of G.ALL) ponds(id).forEach((got, k) => list.push({job: 'worth', id, got, seed: k + 11}));
  const out = list.length ? await everywhere(list) : [];
  if (suites.includes('worth')) {
    console.log('=== worth ==='); const all = [];
    for (const id of G.ALL) { const r = out.slice(days).filter(o => o.id === id), x = r.map(o => o.x).sort((a, b) => a - b), mid = x[x.length >> 1]; all.push(mid); if (args.includes('--table')) console.log('  ' + id.padEnd(9) + r.map(o => o.x.toFixed(2).padStart(7)).join(''));
      const low = r.find(o => o.x === x[0]); check(x[0] >= 1.2, `${id} is felt in every pond`, `x${x[0].toFixed(2)} with ${JSON.stringify(low.got)}`); check(mid >= 2, `${id} at least doubles the catch as a rule`, 'x' + mid.toFixed(2)); }
    all.sort((a, b) => a - b); console.log(`  the usual technique multiplies the catch by ${all[9].toFixed(1)}, the weakest by ${all[0].toFixed(1)}`);
  }
  if (suites.includes('pacing')) {
    console.log('=== pacing ==='); const d = out.slice(0, days); console.log('  days of ' + d.map(o => o.min.toFixed(0)).join(', ') + ' minutes; the longest wait ' + Math.max(...d.map(o => o.longest)).toFixed(0) + ' s');
    const big = [1, 2, 3, 4].map(b => d.flatMap(o => o.fights.filter(x => x.big === b).map(x => x.sec)).sort((x, y) => x - y)), kin = d.flatMap(o => o.fights.filter(x => x.kin));
    console.log('  the big ones take ' + big.map(b => b.map(x => x.toFixed(0)).join(' ')).join(' | ') + ' s; of ' + kin.length + ' small ones ' + kin.filter(x => x.won).length + ' are caught');
    big.forEach((b, i) => check(b.length === d.length && b[0] > 4 && b.at(-1) < 48, `big one ${i + 1} is a fight and nobody is stuck in it`, b.map(x => x.toFixed(0)).join(' ')));
    { const k = kin.filter(x => x.won).length/kin.length; check(kin.length > 60 && k > .35 && k < .95, 'small ones come by all day; most can be had, not all', (k*100).toFixed(0) + ' %'); }
    for (const o of d) { check(o.done && o.min > 14 && o.min < 34, `day ${o.seed} ends with the sun`, o.min.toFixed(1) + ' minutes'); check(o.longest < 150, `day ${o.seed} never waits long for a card`, o.longest.toFixed(0) + ' s'); check(o.first < 20, `day ${o.seed} has its first card within twenty seconds`, o.first.toFixed(0) + ' s'); }
  }
  console.log(bad ? `\n${bad} failed, ${good} passed` : `\nall ${good} passed`); process.exit(bad ? 1 : 0);
}
