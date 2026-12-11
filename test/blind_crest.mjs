#!/usr/bin/env node
// Test suite for games/blind_crest.html (Blind Crest, the arcade circuit racer).
//
// Runs the page's DOM-free <script id="core"> block in Node: the six circuits, the car, the rivals
// and the race. A grip number nudged, a lap counted at the wrong line or a rival that parks itself on
// a barrier would not show on a first look at the page, and each can come from one edit elsewhere.
//
//   node test/blind_crest.mjs                 # everything
//   node test/blind_crest.mjs physics race    # named suites only
//   node test/blind_crest.mjs --page=path.html
//
// Suites:
//   tracks  - the same circuit every time; hills join up at the line; every circuit has hairpins
//             that need a brake or a drift and straights that do not
//   physics - an idle car stops; the grass slows but never traps; a hairpin taken flat runs wide
//             onto the grass, taken slower or drifted it holds;
//             a drift charges a boost and the boost is faster; the barrier holds
//   race    - eight cars, three laps; every rival finishes every circuit, none sits on a barrier;
//             standings follow the road; a good driver wins the first circuit and a timid one
//             does not win the last; cars never stay overlapped; the seven rivals drive
//             differently (a straight-line rocket, a drifter, careful ones who never err, a wild one)

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'blind_crest.html');
const ALL = ['tracks', 'physics', 'race'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (cond, what, detail) => cond ? pass(what) : fail(what, detail);

const html = readFileSync(PAGE, 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.log('no <script id="core"> in ' + PAGE); process.exit(1); }
const sandbox = {Math, Float32Array, Object, Array, JSON, String};
vm.createContext(sandbox);
vm.runInContext(m[1] + '\nthis.BC = BC;', sandbox);
const BC = sandbox.BC;
const DT = 1 / 120;
const NT = BC.TRACKS.length;

// a player bot: the rivals' own driving at a given skill, optionally drifting the hairpins
function drive(race, skill, drift) {
  const P = race.player;
  const own = Object.assign({}, P, {ai: {skill, lane: 0, mood: 1}});
  Object.assign(own, P); own.ai = {skill, lane: 0, mood: 1};
  const inp = BC.aiInput(own, race.tr, race.cars);
  inp.drift = !!drift && Math.abs(BC.curvAt(race.tr, P.z + 8)) > 0.02;
  return inp;
}
function runRace(i, skill, drift, maxT = 600) {
  const race = BC.newRace(i), walls = {}, P = race.player;
  let overlapLong = 0;
  while (!race.cars.every(c => c.finished) && race.t < maxT) {
    const ev = BC.raceStep(race, P.finished ? {steer: 0, thr: 0, brk: 1} : drive(race, skill, drift), DT);
    race.cars.forEach(c => { if (Math.abs(c.x) >= BC.HALF + BC.RUN - 1e-6 && c.ai) walls[c.name] = (walls[c.name] || 0) + DT; });
    for (let a = 0; a < race.cars.length; a++) for (let b = a + 1; b < race.cars.length; b++) {
      const A = race.cars[a], B = race.cars[b];
      if (Math.abs(A.z - B.z) < 3.5 && Math.abs(A.x - B.x) < 1.4) overlapLong += DT;
    }
  }
  return {race, walls, overlapLong};
}

if (suites.includes('tracks')) {
  console.log('tracks');
  for (let i = 0; i < NT; i++) {
    const a = BC.makeTrack(i), b = BC.makeTrack(i);
    check(a.curv.length === b.curv.length && a.curv.every((c, k) => c === b.curv[k]), `${a.name}: same circuit twice`);
    const L = a.length;
    check(Math.abs(BC.elevAt(a, L - 0.5) - BC.elevAt(a, 0.5)) < 0.3, `${a.name}: the hills join up at the line`);
    check(a.elev.slice(0, 3).every(y => Math.abs(y) < 0.05), `${a.name}: the grid is level`);
    const hair = a.curv.filter(c => Math.abs(c) > 0.026).length * BC.SEG, flat = a.curv.filter(c => Math.abs(c) < 0.001).length * BC.SEG;
    check(hair > 60, `${a.name}: has hairpins (${hair | 0} m)`);
    check(flat > L * 0.3, `${a.name}: has straights (${(flat / L * 100) | 0}%)`);
    check(L > 1300 && L < 2600, `${a.name}: lap length ${L | 0} m`);
  }
}

if (suites.includes('physics')) {
  console.log('physics');
  const tr = BC.makeTrack(0);
  let c = BC.newCar({z: 10}); c.v = 30;
  for (let t = 0; t < 40; t += DT) BC.step(c, tr, {steer: 0, thr: 0, brk: 0}, DT);
  check(c.v < 0.5, 'an idle car rolls to a stop', 'v=' + c.v.toFixed(2));
  c = BC.newCar({z: 10, x: BC.HALF + 2}); c.v = 0;
  for (let t = 0; t < 4; t += DT) BC.step(c, tr, {steer: 0, thr: 1, brk: 0}, DT);
  check(c.v > 12, 'a car stopped on the grass drives away', 'v=' + c.v.toFixed(2));
  check(c.v < 27, 'and the grass holds it to a crawl', 'v=' + c.v.toFixed(2));
  // find a hairpin and arrive flat out
  const zH = (() => { for (let z = 0; z < tr.length; z += 2) if (Math.abs(BC.curvAt(tr, z)) > 0.028) return z; })();
  const into = (v0, drift, steerHard) => {
    const k = BC.newCar({z: zH - 30}); k.v = v0; let wall = 0, grass = 0;
    for (let t = 0; t < 4; t += DT) {
      // hold the line the way a driver would: what the bend needs, plus a correction toward the middle
      const cv = BC.curvAt(tr, k.z + 3), lat = drift ? 1.5 : 1;
      const s = steerHard ? Math.max(-1, Math.min(1, cv * k.v * k.v * BC.K * (drift ? 0.62 : 1) / (BC.LAT * lat) - k.x * 0.2 - k.vx * 0.05)) : 0;
      const e = BC.step(k, tr, {steer: s, thr: 1, brk: 0, drift}, DT); if (e.includes('wall')) wall++; if (k.onGrass) grass++;
      k.v = Math.min(k.v, v0);
    }
    return {k, wall, grass};
  };
  check(into(45, false, true).grass > 0, 'a hairpin at 160 km/h without a drift runs wide onto the grass');
  check(into(30, false, true).grass === 0, 'the same hairpin at 108 km/h holds the road');
  check(into(40, true, true).grass === 0, 'drifting it at 145 km/h holds the road');
  // drift charge and boost
  c = BC.newCar({z: zH - 20}); c.v = 38;
  let boost = null;
  for (let t = 0; t < 3 && !boost; t += DT) {
    const cv = BC.curvAt(tr, c.z + 3), held = t < 1.8;
    const sd = c.drift ? Math.max(-1, Math.min(1, cv * c.v * c.v * BC.K * 0.62 / (BC.LAT * 1.5) - c.x * 0.2 - c.vx * 0.05)) : Math.sign(cv || 1);
    const e = BC.step(c, tr, {steer: sd || c.drift, thr: 1, brk: 0, drift: held}, DT);
    boost = e.find(x => /^boost/.test(x)) || null;
  }
  check(boost === 'boost2', 'a long drift releases the big boost', String(boost));
  const flat = (b) => { const k = BC.newCar({z: 5}); k.v = 40; k.boostT = b; let z0 = k.z; for (let t = 0; t < 1; t += DT) BC.step(k, tr, {steer: 0, thr: 1, brk: 0}, DT); return k.z - z0; };
  check(flat(1.6) > flat(0) + 3, 'a boost covers more road', `${flat(1.6).toFixed(1)} vs ${flat(0).toFixed(1)} m`);
  c = BC.newCar({z: 5}); c.v = 50;
  let maxX = 0; for (let t = 0; t < 3; t += DT) { BC.step(c, tr, {steer: 1, thr: 1, brk: 0}, DT); maxX = Math.max(maxX, Math.abs(c.x)); }
  check(maxX <= BC.HALF + BC.RUN + 1e-6, 'the barrier holds', 'x=' + maxX.toFixed(2));
}

if (suites.includes('race')) {
  console.log('race');
  for (let i = 0; i < NT; i++) {
    const {race, walls, overlapLong} = runRace(i, 0.97, true);
    const T = race.tr.name;
    check(race.cars.length === 8, `${T}: eight cars`);
    check(race.cars.every(c => c.finished), `${T}: every car finishes`, race.cars.filter(c => !c.finished).map(c => c.name).join(' '));
    check(race.cars.every(c => c.laps.length === 3), `${T}: three laps each`, race.cars.map(c => c.laps.length).join(''));
    const stuck = Object.entries(walls).filter(([, t]) => t > 3);
    check(stuck.length === 0, `${T}: no rival rides the barrier`, stuck.map(([n, t]) => n + ' ' + t.toFixed(1) + 's').join(' '));
    check(overlapLong < 1, `${T}: cars do not stay inside each other`, overlapLong.toFixed(2) + ' s');
    const st = BC.standings(race);
    check(st.every((c, k) => !k || c.finishT >= st[k - 1].finishT), `${T}: standings in finishing order`);
  }
  // the field drives seven different ways: measure each rival over a race on a mid circuit
  {
    const race = BC.newRace(3), prof = {};
    race.cars.forEach(c => { prof[c.name] = {vmax: 0, drift: 0, grass: 0, sv: 0, sn: 0}; });
    while (!race.cars.every(c => c.finished) && race.t < 600) {
      BC.raceStep(race, race.player.finished ? {steer: 0, thr: 0, brk: 1} : drive(race, 0.97, true), DT);
      race.cars.forEach(c => { const p = prof[c.name]; if (!c.finished) { p.vmax = Math.max(p.vmax, c.v); if (c.drift) p.drift += DT; if (c.onGrass) p.grass += DT; if (Math.abs(BC.curvAt(race.tr, c.z)) < 0.001 && Math.abs(BC.curvAt(race.tr, c.z + 60)) < 0.001 && c.boostT <= 0) { p.sv += c.v; p.sn++; } } });
    }
    const sv = n => prof[n].sv / prof[n].sn * 3.6;
    check(sv('Sato') > sv('Lind') + 4, 'Sato is quickest on the straights', `${sv('Sato') | 0} vs Lind ${sv('Lind') | 0} km/h on average`);
    check(prof.Moreau.drift > 4 && prof.Moreau.drift > prof.Vale.drift, 'Moreau drifts the most', `Moreau ${prof.Moreau.drift.toFixed(1)} s, Vale ${prof.Vale.drift.toFixed(1)} s`);
    check(prof.Lind.drift === 0 && prof.Rees.drift === 0, 'Lind and Rees never drift');
    check(prof.Brandt.grass > prof.Lind.grass && prof.Lind.grass < 0.5 && prof.Rees.grass < 0.5, 'Brandt makes mistakes, the careful ones do not', `Brandt ${prof.Brandt.grass.toFixed(1)} s on the grass, Lind ${prof.Lind.grass.toFixed(1)}, Rees ${prof.Rees.grass.toFixed(1)}`);
    const ts = race.cars.filter(c => c.ai).map(c => c.finishT);
    check(Math.max(...ts) - Math.min(...ts) > 8, 'the field spreads out', (Math.max(...ts) - Math.min(...ts)).toFixed(1) + ' s from first rival to last');
  }
  const good = runRace(0, 1.0, true).race, timid = runRace(NT - 1, 0.9, false).race;
  check(BC.position(good) === 1, 'a good driver wins the first circuit', 'P' + BC.position(good));
  check(BC.position(timid) > 3, 'a timid one is off the podium on the last', 'P' + BC.position(timid));
}

console.log(failures ? `\n${failures} failed, ${passes} passed` : `\nall ${passes} passed`);
process.exit(failures ? 1 : 0);
