#!/usr/bin/env node
// Test suite for games/blind_crest.html (Blind Crest, the pacenote rally).
//
// Runs the page's DOM-free <script id="core"> block in Node: stage generation, the pacenotes
// written from it, and the car. The game stands on one promise - what she calls is what the
// road does, and driving to her calls is enough - and every corner of it can break that
// quietly: a grade table edited, a modifier written from the wrong part of a corner, a grip
// number nudged so a grade-1 can no longer be held at the speed it is called for. No browser.
//
//   node test/blind_crest.mjs                 # everything
//   node test/blind_crest.mjs notes bots      # named suites only
//   node test/blind_crest.mjs --page=path.html
//
// Suites:
//   stages  - same seed, same stage; six stages that lengthen; a flat start box; the finish
//             before the end of the road; the daily seed changes with the day
//   notes   - every corner's grade is the grade of its own curvature; 'tightens N'/'opens N'
//             name the second part; 'into'/'and'/distances match the straight that follows;
//             'don't cut' corners have rocks on their inside and only there
//   physics - a car left alone stops; the verge never traps a car; a hairpin entered at
//             100 km/h puts you off; one taken at its called speed does not
//   bots    - over 20 seeds x 6 stages a bot driving to the notes finishes every stage
//             without going off; a driver who only trusts his eyes is slower, and one who
//             assumes the unseen is flat goes off more than the notes bot

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'blind_crest.html');
const ALL = ['stages', 'notes', 'physics', 'bots'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (cond, what, detail) => cond ? pass(what) : fail(what, detail);

const html = readFileSync(PAGE, 'utf8');
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.log('no <script id="core"> in ' + PAGE); process.exit(1); }
const sandbox = {Math, Float32Array, Date, String, Object, Array, JSON};
vm.createContext(sandbox);
vm.runInContext(m[1] + '\nthis.BC = BC;', sandbox);
const BC = sandbox.BC;
const SEEDS = Array.from({length: 20}, (_, i) => 'seed-' + i);

if (suites.includes('stages')) {
  console.log('stages');
  const a = BC.makeStage('cwmdulas-12', 3), b = BC.makeStage('cwmdulas-12', 3);
  check(a.curv.length === b.curv.length && a.curv.every((c, i) => c === b.curv[i]) && a.notes.map(n => n.say).join() === b.notes.map(n => n.say).join(), 'a seed makes the same stage twice');
  check(BC.makeStage('other', 3).notes.map(n => n.say).join() !== a.notes.map(n => n.say).join(), 'another seed makes another stage');
  for (const s of SEEDS.slice(0, 5)) {
    const L = [0, 1, 2, 3, 4, 5].map(i => BC.makeStage(s, i));
    check(L.every(st => st.length > 1300 && st.length < 3200), `${s}: stage lengths in range`, L.map(st => st.length | 0).join(' '));
    check(L.every(st => st.finish < st.length - 60), `${s}: the finish has run-off after it`);
    check(L.every(st => st.elev.slice(0, 30).every(y => y === st.elev[0])), `${s}: the start box is flat`);
    check(L.every(st => st.notes.every((n, i) => !i || n.z >= st.notes[i - 1].z)), `${s}: notes in road order`);
  }
  check(BC.dailySeed(new Date(2026, 0, 1)) !== BC.dailySeed(new Date(2026, 0, 2)), 'the daily rally changes with the day');
  check(BC.dailySeed(new Date(2026, 0, 1, 1)) === BC.dailySeed(new Date(2026, 0, 1, 23)), 'and holds through the day');
}

if (suites.includes('notes')) {
  console.log('notes');
  let corners = 0, bad = [];
  for (const s of SEEDS) for (let i = 0; i < 6; i++) {
    const st = BC.makeStage(s, i);
    const cs = st.notes.filter(n => n.kind === 'corner');
    cs.forEach((n, j) => {
      corners++;
      // the arc of the first part: sample just past the entry ramp
      const c1 = Math.abs(BC.curvAt(st, n.z + 14 + 4));
      if (BC.gradeOf(c1) !== n.g) bad.push(`${s}/${i} z${n.z | 0}: called ${n.g}, road is ${BC.gradeOf(c1)}`);
      if (Math.sign(BC.curvAt(st, n.z + 18)) !== n.dir) bad.push(`${s}/${i} z${n.z | 0}: called ${n.dir < 0 ? 'left' : 'right'}, road turns the other way`);
      const two = n.mods.find(m => /^(tightens|opens) \d$/.test(m));
      if (two) {
        const g2 = +two.slice(-1), p2 = n.parts[1];
        if (g2 !== p2.g) bad.push(`${s}/${i}: '${two}' but second part is ${p2.g}`);
        if (/tightens/.test(two) !== (p2.g < n.g)) bad.push(`${s}/${i}: '${two}' goes the wrong way`);
      }
      const next = st.notes[st.notes.indexOf(n) + 1];
      if (next && next.kind === 'corner') {
        const gap = next.z - n.end;
        if (n.link === 'into' && gap > 30) bad.push(`${s}/${i}: 'into' over ${gap | 0} m`);
        if (n.after && Math.abs(n.after - gap) > 40) bad.push(`${s}/${i}: called ${n.after}, straight is ${gap | 0} m`);
      }
      if (n.dontCut) {
        const rocks = st.props.filter(p => p.type === 'rock' && p.z >= n.z && p.z <= n.end);
        if (!rocks.length || rocks.some(p => p.side !== n.dir)) bad.push(`${s}/${i}: don't cut without rocks on the inside`);
      }
    });
    if (st.props.some(p => p.type === 'rock' && !cs.some(n => n.dontCut && p.z >= n.z && p.z <= n.end))) bad.push(`${s}/${i}: rocks with no don't-cut call`);
  }
  check(bad.length === 0, `${corners} corners: every call is what the road does`, bad.slice(0, 6).join('\n          '));
  check(corners / (SEEDS.length * 6) >= 8, 'a stage has enough corners to need a co-driver', (corners / (SEEDS.length * 6)).toFixed(1) + ' per stage');
}

if (suites.includes('physics')) {
  console.log('physics');
  const st = BC.makeStage('physics', 0);
  let car = BC.newCar(); car.v = 20;
  for (let t = 0; t < 30; t += 1 / 120) BC.step(car, st, {steer: 0, thr: 0, brk: 0}, 1 / 120);
  check(car.v < 0.5, 'a car left alone rolls to a stop', 'v=' + car.v.toFixed(2));
  car = BC.newCar(); car.z = 20; car.x = BC.HALF + 1.5; car.v = 0;
  for (let t = 0; t < 6; t += 1 / 120) BC.step(car, st, {steer: 0, thr: 1, brk: 0}, 1 / 120);
  check(car.v > 8, 'a car stopped on the verge drives away', 'v=' + car.v.toFixed(2));
  // find a grade-1 and arrive at it hot, then at its called speed
  let hp = null, hs = null;
  for (const s of SEEDS) { const t = BC.makeStage(s, 5); hp = t.notes.find(n => n.kind === 'corner' && n.g === 1 && n.mods.every(m => !/opens/.test(m))); if (hp) { hs = t; break; } }
  if (!hp) fail('found a hairpin to drive');
  else {
    const drive = (v0) => {
      const c = BC.newCar(); c.z = hp.z - 2; c.v = v0;
      let off = 0;
      while (c.z < hp.end && c.t < 30) {
        const b = BC.bot(c, hs, {notes: true});
        const ev = BC.step(c, hs, {steer: b.steer, thr: c.v < v0 ? 1 : 0, brk: 0}, 1 / 120);
        if (ev.includes('crash')) off++;
      }
      return off;
    };
    check(drive(100 / 3.6) > 0, 'a hairpin entered at 100 km/h puts you off');
    check(drive(BC.vmax(1) * 0.97) === 0, `a hairpin taken at its called ${BC.KMH[1]} km/h holds`);
  }
}

if (suites.includes('bots')) {
  console.log('bots');
  let tn = 0, te = 0, offN = 0, offT = 0, unfinished = [];
  for (const s of SEEDS) for (let i = 0; i < 6; i++) {
    const st = BC.makeStage(s, i);
    const n = BC.runBot(st, {notes: true}), e = BC.runBot(st, {sight: st.sight}), t = BC.runBot(st, {sight: st.sight, trust: true});
    if (!n.done) unfinished.push(`${s}/${i}`);
    tn += n.time; te += e.time; offN += n.crashes; offT += t.crashes;
  }
  check(unfinished.length === 0, 'the notes bot finishes every stage', unfinished.join(' '));
  check(offN === 0, 'driving to the notes never puts you off', offN + ' offs');
  check(te > tn * 1.03, 'a driver with only his eyes is slower', `notes ${tn.toFixed(0)} s, eyes ${te.toFixed(0)} s`);
  check(offT > offN, 'trusting what you cannot see goes off more', `trust ${offT} offs`);
}

console.log(failures ? `\n${failures} failed, ${passes} passed` : `\nall ${passes} passed`);
process.exit(failures ? 1 : 0);
