#!/usr/bin/env node
// Test suite for games/memory_match.html (Memory Match — Neural Overload).
//
// Runs the page's DOM-free <script id="core"> block in Node: the rules of a round (pairs, triplets and quads,
// wild cards, misses, the chain), the skill tree's economy and requirements, loading damaged or old saves, and the
// migration from the first version's save (neural-overload-v1). A bot with imperfect memory then plays for a
// stretch of game time, buying the cheapest skill it can, and the run is checked for pacing: it must keep
// advancing, and every way a set can be cleared is counted by cause so a cause that should be rare (shockwave,
// chain reaction) shows up as a number. No browser, no server.
//
//   node test/memory_match.mjs                 all suites
//   node test/memory_match.mjs rules pacing    named suites: rules economy save migrate pacing
//   VERBOSE=1 node test/memory_match.mjs pacing    prints the bot's progress table

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(HERE, '..', 'games', 'memory_match.html'), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const Core = vm.runInThisContext(src + ';Core');

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } else if (process.env.VERBOSE) console.log('  ok', m); };
const want = process.argv.slice(2);
const suites = {};
const suite = (name, fn) => { suites[name] = fn; };

const saveWith = (skills = {}, extra = {}) => Object.assign(Core.newSave(), { skills }, extra);
const byKey = R => { const m = {}; R.cards.forEach(c => (m[c.key] = m[c.key] || []).push(c.id)); return m; };

suite('rules', () => {
  const s = saveWith();
  const R = Core.newRound(s, 7);
  ok(R.cards.length === 6 && R.pairs === 3, 'round 1 deals three pairs');
  ok(new Set(R.cards.map(c => c.org)).size === 3, 'every set of a small board has its own shape');
  for (let seed = 1; seed <= 40; seed++) {
    const R5 = Core.newRound(saveWith({}, { round: 3 }), seed), ks = {};
    R5.cards.forEach(c => { ks[c.key] = c; });
    const v = Object.values(ks);
    if (new Set(v.map(c => c.dye)).size !== v.length || new Set(v.map(c => c.org)).size !== v.length) { ok(false, 'the first five sets share no stain and no shape (seed ' + seed + ')'); break; }
    if (seed === 40) ok(true, 'the first five sets share no stain and no shape');
  }
  { const R80 = Core.newRound(saveWith({ dense: 15 }, { round: 80 }), 3), ks = new Set(R80.cards.filter(c => !c.wild).map(c => c.org + c.dye)); ok(ks.size === R80.pairs || ks.size === Object.keys(byKey(R80)).length, 'even the largest board repeats no kind'); }
  const sets = byKey(R), keys = Object.keys(sets);
  // miss
  let ev = Core.flip(R, sets[keys[0]][0]).concat(Core.flip(R, sets[keys[1]][0]));
  ok(ev.some(e => e.t === 'miss') && R.chain === 0 && R.misses === 1, 'two different cards miss');
  ok(R.started, 'the clock starts on the first flip');
  ev = Core.flip(R, sets[keys[2]][0]);
  ok(ev.filter(e => e.t === 'hide').length === 2, 'a tap during a shown miss turns the miss back at once');
  ev = Core.flip(R, sets[keys[2]][1]);
  const p = ev.find(e => e.t === 'pair');
  ok(p && p.np >= 1 && R.chain === 1, 'the partner completes a pair and pays');
  ok(R.cards[sets[keys[2]][0]].state === 'gone' && R.open.length === 0, 'a pair leaves the board');
  ok(Core.flip(R, sets[keys[2]][0]).length === 0, 'a cleared well cannot be flipped');
  Core.flip(R, sets[keys[0]][0]); ev = Core.flip(R, sets[keys[0]][1]);
  ok(R.chain === 2 && Core.chainMul(R) > 1, 'consecutive pairs build the chain');
  Core.flip(R, sets[keys[1]][0]); ev = Core.flip(R, sets[keys[1]][1]);
  ok(ev.some(e => e.t === 'clear') && R.won && R.over, 'the last pair clears the round');
  const before = s.np; const sum = Core.finish(s, R);
  ok(sum.total === s.np - before && sum.clear > 0 && s.round === 2 && s.best === 1, 'finishing banks the points and advances');

  // triplets
  const s3 = saveWith({core: 1, gain: 3, dense: 3, triple: 3, quad: 3});
  let found3 = false;
  for (let seed = 1; seed < 40 && !found3; seed++) {
    const T = Core.newRound(s3, seed); const m = byKey(T);
    const k = Object.keys(m).find(k => m[k].length === 3); if (!k) continue; found3 = true;
    Core.flip(T, m[k][0]); const e2 = Core.flip(T, m[k][1]);
    ok(!e2.some(e => e.t === 'pair' || e.t === 'miss') && T.open.length === 2, 'two of a triplet wait for the third');
    const e3 = Core.flip(T, m[k][2]);
    ok(e3.some(e => e.t === 'pair' && e.ids.length === 3 && e.g === 3), 'the third card completes the triplet');
    const k2 = Object.keys(m).find(x => x !== k && m[x].length === 2), k3 = Object.keys(m).find(x => x !== k && x !== k2 && m[x].length >= 2);
    Core.flip(T, m[k3][0]); Core.flip(T, m[k3][1] ?? m[k3][0]);
  }
  ok(found3, 'Triplets deals sets of three');
  const cards4 = Core.newRound(s3, 3).cards; const counts = Object.values(cards4.reduce((m, c) => (m[c.key] = (m[c.key] || 0) + 1, m), {}));
  ok(counts.every(c => c >= 2 && c <= 4), 'sets have two to four members');

  // wild
  const sw = saveWith({core: 2, mutation: 1, wild: 2}, {round: 5});
  const Wr = Core.newRound(sw, 11); const wild = Wr.cards.find(c => c.wild);
  ok(Wr.cards.filter(c => c.wild).length === 2 && Wr.cards.length === Wr.pairs * 2 + 2, 'Wildcard 2 adds two wild cards on top of the sets');
  const other = Wr.cards.find(c => !c.wild);
  Core.flip(Wr, wild.id); const ew = Core.flip(Wr, other.id);
  ok(ew.some(e => e.t === 'pair') && Core.members(Wr, other.key).length === 0, 'a wild completes the set it is opened with');
  // play the rest out: the round must be clearable with wilds in it
  for (let guard = 0; guard < 200 && !Wr.over; guard++) {
    const d = Wr.cards.filter(c => c.state === 'down'); if (!d.length) break;
    const a = d.find(c => !c.wild) || d[0]; const mates = a.wild ? d.filter(c => c !== a).slice(0, 1) : d.filter(c => c !== a && c.key === a.key);
    Core.flip(Wr, a.id); for (const m of mates) if (!Wr.over && Wr.cards[a.id].state === 'up') Core.flip(Wr, m.id);
    Core.tick(Wr, 1);
  }
  ok(Wr.won, 'a board with wild cards can be cleared');

  // timeout and second wind
  const st = saveWith({core: 1, time: 4, wind: 2});
  const To = Core.newRound(st, 5); Core.flip(To, 0);
  let evs = []; for (let t = 0; t < To.timeMax + 30 && !To.over; t += 0.5) evs = evs.concat(Core.tick(To, 0.5));
  ok(evs.some(e => e.t === 'wind') && evs.some(e => e.t === 'timeout') && !To.won, 'Second Wind once, then the round times out');
  const sl = saveWith(); const lost = Core.finish(sl, To);
  ok(sl.round === 1 && lost.clear === 0, 'a lost round keeps its pair points and repeats');

  // late start
  const pl = saveWith({core: 1, time: 2, freeze: 1, patience: 1});
  const P = Core.newRound(pl, 9); Core.flip(P, 0); Core.tick(P, 5);
  ok(!P.started && P.time === P.timeMax, 'Late Start: the clock waits');
  // glimpse holds the board and ends on the first flip
  const gl = saveWith({core: 1, glimpse: 2});
  const G = Core.newRound(gl, 4); ok(G.peekLeft > 0, 'Glimpse shows the board at the start');
  const ge = Core.flip(G, 0); ok(ge.some(e => e.t === 'glimpseEnd') && G.peekLeft === 0, 'flipping ends the Glimpse');
  // drift keeps sets intact
  const dr = saveWith({core: 2, mutation: 2, drift: 3});
  const D = Core.newRound(dr, 21); Core.flip(D, 0); Core.flip(D, D.cards.findIndex((c, i) => i && c.key === D.cards[0].key));
  const sig = R0 => JSON.stringify(Object.values(byKey(R0)).map(a => a.length).sort());
  const before2 = sig(D); let drifts = 0;
  for (let t = 0; t < 30; t += 0.25) for (const e of Core.tick(D, 0.25)) if (e.t === 'drift') drifts++;
  ok(drifts >= 3 && sig(D) === before2, 'Drift swaps hidden cards without breaking a set');
  // burst
  const bs = saveWith({core: 2, burst: 2, overload: 1});
  const B = Core.newRound(bs, 2); const eb = Core.ability(B, 'burst');
  ok(eb.filter(e => e.t === 'pair' && e.cause === 'burst').length === 2 && B.charges.burst === 1, 'Overloaded Burst clears two sets and uses a charge');
  ok(Core.ability(B, 'peek').length === 0, 'no Peek without the skill');
  // regrowth never overfills
  const rg = saveWith({core: 1, gain: 3, dense: 3, regrow: 3});
  const G2 = Core.newRound(rg, 13); let regrows = 0;
  for (let guard = 0; guard < 500 && !G2.over; guard++) { const d = G2.cards.filter(c => c.state === 'down'); const a = d[0]; for (const m of Core.members(G2, a.key)) { for (const e of Core.flip(G2, m.id)) if (e.t === 'regrow') regrows++; } }
  ok(G2.won && regrows > 0 && regrows <= Math.ceil(G2.sets0 / 2), 'Regrowth adds pairs, a bounded number, and the round still ends');
});

suite('economy', () => {
  const s = saveWith({}, {np: 5});
  ok(!Core.canBuy(s, 'core'), 'Neural Core costs more than 5');
  s.np = 10; ok(Core.buy(s, 'core') && s.np === 0 && Core.level(s, 'core') === 1, 'buying spends the cost');
  ok(Core.unlocked(s, 'gain') && !Core.unlocked(s, 'burst'), 'requirements gate the branches');
  ok(!Core.unlocked(s, 'singularity') && Core.missing(s, 'singularity').length === 6, 'Singularity needs every capstone');
  for (const sk of Core.SKILLS) {
    ok(sk.text(1).length > 3 && sk.text(sk.max).length > 3, `${sk.id}: text at levels 1 and max`);
    if (sk.req) for (const [r] of sk.req) ok(Core.BY[r], `${sk.id}: requirement ${r} exists`);
    for (let l = 1; l < sk.max; l++) ok(Core.cost(sk.id, l) >= Core.cost(sk.id, l - 1), `${sk.id}: cost never drops`);
  }
  ok(Core.SKILLS.length >= 34, 'the tree keeps the old game\'s depth (34+ skills)');
  const big = saveWith({dense: 15}); big.round = 400;
  ok(Core.setsFor(big.round, Core.stats(big)) === Core.MAX_SETS, 'the board stops growing at its cap');
});

suite('save', () => {
  const junk = [null, 7, 'x', [], {np: -5, round: 'a', skills: {core: 99, nope: 3}, motion: 'weird'}, {np: NaN, best: Infinity}];
  for (const j of junk) { const s = Core.load(j); ok(s.np >= 0 && s.round >= 1 && typeof s.skills === 'object' && ['auto', 'on', 'off'].includes(s.motion), 'load survives ' + JSON.stringify(j)); }
  const s = Core.load({np: 12.7, skills: {core: 99, nope: 3}});
  ok(s.skills.core === 10 && !('nope' in s.skills) && s.np === 12, 'levels clamp, unknown skills drop, NP is whole');
  const round = Core.load(JSON.parse(JSON.stringify(saveWith({core: 3}, {np: 40, round: 6, best: 5, seen: {peek: 1}}))));
  ok(round.round === 6 && round.best === 5 && round.skills.core === 3 && round.seen.peek === 1, 'a save survives a JSON round trip');
});

suite('migrate', () => {
  // the migration function lives in the page script; run it with a fake localStorage
  const m = html.match(/function Migrate\(\) \{[\s\S]*?\n\}\n/);
  ok(!!m, 'the page carries a Migrate function');
  if (!m) return;
  const run = stored => { const store = {'neural-overload-v1': stored}; const ctx = vm.createContext({localStorage: {getItem: k => store[k] ?? null}, JSON, Math}); vm.runInContext(m[0], ctx); return vm.runInContext('Migrate()', ctx); };
  ok(run(null) === null, 'no old save, nothing to migrate');
  ok(run('{oops') === null, 'a broken old save is ignored');
  const out = run(JSON.stringify({round: 9, np: 50, totalNP: 900, highestRound: 11, sound: false, skills: {xray: 2, more: 3, singularity: 0, bogus: 4}}));
  const refund = 12 + Math.floor(12 * 2.4) + 8 + Math.floor(8 * 1.22) + Math.floor(8 * 1.22 * 1.22);
  ok(out && out.np === 50 + refund, `old skills are refunded (${out && out.np} = 50 + ${refund})`);
  const s = Core.load(out);
  ok(s.round === 9 && s.best === 10 && s.earned === 900 && s.sound === false && s.migrated > 0, 'round, best, earnings and sound carry over');
});

suite('pacing', () => {
  // a bot that forgets: remembers a seen card with probability mem, takes `think` seconds per flip
  function playRound(save, seed, mem, think) {
    const R = Core.newRound(save, seed); const r = Core.rng(seed ^ 0xabc); const known = new Map(); let t = 0;
    const step = dt => { for (const e of Core.tick(R, dt)) if (e.t === 'drift') { known.delete(e.a); known.delete(e.b); } t += dt; };
    const look = id => { const c = R.cards[id]; if (c.state === 'up' && r() < mem) known.set(id, c.wild ? 'w' : c.key); };
    while (!R.over && t < 3000) {
      while (R.peekLeft > 0 && !R.over) step(0.1);
      if (R.charges.burst > 0 && r() < 0.25) Core.ability(R, 'burst');
      for (const [id] of known) if (R.cards[id].state !== 'down') known.delete(id);
      const down = R.cards.filter(c => c.state === 'down'); if (!down.length) { step(0.1); continue; }
      const groups = {}; for (const [id, k] of known) (groups[k] = groups[k] || []).push(id);
      const full = Object.entries(groups).find(([k, ids]) => k !== 'w' && ids.length >= R.cards[ids[0]].g);
      const first = full ? full[1][0] : (down.find(c => !known.has(c.id)) || down[0]).id;
      Core.flip(R, first); look(first); step(think);
      while (!R.over && R.open.length && R.cards[first].state === 'up') {
        const k = R.cards[first].key;
        const next = [...known].find(([id, kk]) => id !== first && kk === k && R.cards[id].state === 'down');
        const pick = next ? next[0] : (R.cards.find(c => c.state === 'down' && !known.has(c.id)) || R.cards.find(c => c.state === 'down'))?.id;
        if (pick == null) break;
        Core.flip(R, pick); look(pick); step(think);
      }
    }
    return { R, sum: Core.finish(save, R), t };
  }
  const run = (minutes, mem, think) => {
    const save = Core.newSave(); let T = 0, rounds = 0, lost = 0; const causes = {flip: 0, burst: 0, shock: 0, reaction: 0}; const rows = [];
    while (T < minutes * 60) {
      const {R, sum, t} = playRound(save, 1000 + rounds, mem, think); T += t + 4; rounds++; if (!sum.won) lost++;
      for (const k in causes) causes[k] += R.causes[k];
      for (let k = 0; k < 60; k++) { const opts = Core.SKILLS.filter(s => Core.canBuy(save, s.id) && s.id !== 'drift').sort((a, b) => Core.cost(a.id, Core.level(save, a.id)) - Core.cost(b.id, Core.level(save, b.id))); if (!opts.length) break; Core.buy(save, opts[0].id); }
      if (rounds % 10 === 0) rows.push(`${(T / 60).toFixed(1).padStart(5)} min  round ${String(save.round).padStart(3)}  sets ${String(R.pairs).padStart(3)}  NP ${save.np}  lost ${lost}/${rounds}`);
    }
    return { save, rounds, lost, causes, rows };
  };
  const a = run(45, 0.75, 0.9);
  if (process.env.VERBOSE) { console.log(a.rows.join('\n')); console.log('causes', a.causes, 'skills bought', Object.values(a.save.skills).reduce((x, y) => x + y, 0)); }
  ok(a.save.round >= 15, `an average player passes round 15 within 45 minutes (reached ${a.save.round})`);
  ok(a.lost / a.rounds < 0.5, `fewer than half the rounds are lost (${a.lost}/${a.rounds})`);
  const share = (a.causes.shock + a.causes.reaction) / Math.max(1, a.causes.flip);
  ok(share < 0.25, `free clears stay a side effect (${(share * 100).toFixed(1)}% of flips)`);
  ok(Object.keys(a.save.skills).length >= 12, `the run grows a wide tree (${Object.keys(a.save.skills).length} skills)`);
  const sharp = run(20, 0.95, 0.7), poor = run(20, 0.5, 1.1);
  ok(sharp.save.earned > poor.save.earned * 1.2, `a better memory earns more (${sharp.save.earned} vs ${poor.save.earned} NP)`);
});

const names = want.length ? want : Object.keys(suites);
for (const nm of names) { if (!suites[nm]) { console.log('no suite', nm); fails++; continue; } suites[nm](); }
console.log(`${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
