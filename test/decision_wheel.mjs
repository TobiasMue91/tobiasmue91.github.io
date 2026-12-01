#!/usr/bin/env node
// Test suite for tools/decision_wheel.html (Decision Wheel).
//
// The page promises a fair pick: every line on the wheel has the same chance, the name it announces is the one under the
// pointer, and the list a person typed is never lost. The logic lives in the page's DOM-free <script id="core"> block,
// which this suite runs in Node's vm. What checks each promise:
//   random   the index is unbiased (rejection sampling checked against a crafted generator that would expose modulo
//            bias), and a chi-squared test over 200,000 seeded draws for n = 2, 3, 7, 10, 37
//   wheel    the angle a spin ends on puts the chosen segment under the pointer, for n = 1…500 and random start angles,
//            inside the segment and away from its edges; whole turns; easing starts at 0, ends at 1, never goes back
//   sound    every tick is a peg on the rim reaching the pointer (checked by running the eased motion forward, 400 spins),
//            never closer than a pointer can tick, none after the stop; the synthesized tick has the decay and the
//            energy per band of a recorded prize-wheel tick; spins turn 3–5, 5–8 or 8–12 times, cubic ease-out
//   parse    one entry per line: blank lines, stray and no-break spaces, CRLF, emoji, 1,000-entry cap, duplicates,
//            a one-line "a, b, c" paste offered for splitting, a spreadsheet row, a million lines in under a second
//   colors   no two neighbouring segments share a colour, the wrap-around included, for every n up to 400
//   text     cutting a long label never splits an emoji or a flag; sorting is natural (Table 2 before Table 10)
//   share    #entries= links round-trip unicode, &, #, % and +; broken links are ignored
//   state    saved state round-trips; the old page's five keys migrate (list, history, duration, sound, confetti);
//            corrupt JSON and a throwing localStorage fall back to the example list
//   page     (Chromium, needs `npx http-server -p 8099`) the real page on a phone: example on arrival, the announced
//            winner is the segment under the pointer and lands in Results, remove with undo, the split offer, the
//            list kept over a reload, a shared link, the old page's saved list, no console errors, no outside request
//
//   npm run test:decisionwheel                 # or: node test/decision_wheel.mjs
//   node test/decision_wheel.mjs wheel parse   # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import {webcrypto} from 'crypto';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['random', 'wheel', 'sound', 'parse', 'colors', 'text', 'share', 'state', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const URL_BASE = 'http://localhost:8099/tools/decision_wheel.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(join(ROOT, 'tools', 'decision_wheel.html'), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, Intl};
vm.runInNewContext(src, ctx);
const W = ctx.module.exports;
const u32 = () => webcrypto.getRandomValues(new Uint32Array(1))[0];
const TAU = Math.PI * 2;

// a small seeded generator for reproducible sweeps
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0); }; }

if (suites.includes('random')) {
  section('random');
  // n = 3: 2^32 mod 3 = 1, so the single value 4294967295 must be rejected; a modulo picker would map it to 0.
  const seq = [4294967295, 4294967295, 5];
  let k = 0;
  eq(W.randomIndex(3, () => seq[k++]), 2, 'n=3 rejects the top value that would bias towards 0');
  eq(k, 3, 'n=3 drew three times');
  // n = 6: limit = floor(2^32/6)*6 = 4294967292; 4294967292..95 are rejected
  k = 0; const seq6 = [4294967292, 4294967295, 4294967291];
  eq(W.randomIndex(6, () => seq6[k++]), 4294967291 % 6, 'n=6 rejects the four top values');
  eq(W.randomIndex(1, () => { throw new Error('should not draw'); }), 0, 'n=1 needs no draw');
  let threw = false; try { W.randomIndex(0, u32); } catch (e) { threw = true; }
  check(threw, 'n=0 throws');
  // chi-squared at p = 0.001, from a seeded generator so the run is repeatable (the page draws from crypto instead)
  const seeded = mulberry(7);
  const crit = {1: 10.83, 2: 13.82, 6: 22.46, 9: 27.88, 36: 67.99};
  for (const n of [2, 3, 7, 10, 37]) {
    const N = 200000, c = new Array(n).fill(0);
    for (let i = 0; i < N; i++) c[W.randomIndex(n, seeded)]++;
    const e = N / n, chi = c.reduce((s, x) => s + (x - e) ** 2 / e, 0);
    check(chi < crit[n - 1], `chi-squared n=${n}`, `chi=${chi.toFixed(2)} >= ${crit[n - 1]}`);
  }
  // the whole spin, as the page runs it: winners of planSpin are uniform too
  const n = 5, N = 100000, c = new Array(n).fill(0);
  let r = 0;
  for (let i = 0; i < N; i++) { const p = W.planSpin(r, n, 4, seeded); c[W.indexAt(p.to, n)]++; r = p.to % TAU; }
  const chi = c.reduce((s, x) => s + (x - N / n) ** 2 / (N / n), 0);
  check(chi < 18.47, 'chi-squared over planned spins, n=5', `chi=${chi.toFixed(2)}`);
}

if (suites.includes('wheel')) {
  section('wheel');
  // pointer at 12 o'clock, segment 0 starts there and runs clockwise
  eq(W.indexAt(0, 4), 0, 'rotation 0: segment 0 under the pointer');
  eq(W.indexAt(-0.01, 4), 0, 'turned slightly back: still 0');
  eq(W.indexAt(0.01, 4), 3, 'turned slightly clockwise: the last segment comes under the pointer');
  eq(W.indexAt(-TAU / 4 - 0.01, 4), 1, 'a quarter back: segment 1');
  eq(W.indexAt(TAU * 1000 - TAU / 4 - 0.01, 4), 1, 'many whole turns change nothing');
  eq(W.indexAt(0, 1), 0, 'one segment');
  eq(W.indexAt(1.234, 0), -1, 'no segments');
  const rnd = mulberry(42), unit = () => rnd() / 4294967296;
  let bad = 0, badFrac = 0, badTurns = 0, edge = Infinity;
  for (let t = 0; t < 40000; t++) {
    const n = 1 + Math.floor(unit() * 500);
    const cur = (unit() - 0.5) * 200;
    const p = W.planSpin(cur, n, [1, 2, 4, 6, 10][t % 5], rnd);
    if (W.indexAt(p.to, n) !== p.index) bad++;
    const f = W.fractionAt(p.to, n);
    if (Math.abs(f - p.frac) > 1e-6) badFrac++;
    edge = Math.min(edge, f, 1 - f);
    if (p.to - p.from < p.turns * TAU - 1e-9 || p.to - p.from >= (p.turns + 1) * TAU) badTurns++;
  }
  eq(bad, 0, 'the planned winner is the segment under the pointer, 40,000 spins');
  eq(badFrac, 0, 'the pointer stops at the planned point inside the segment');
  check(edge >= 0.199, 'never stops near a line between two entries', `closest ${edge}`);
  eq(badTurns, 0, 'turns whole times plus less than one more, always clockwise');
  // landing from far-off rotations stays exact
  for (const cur of [0, 1e6, -1e6, 123456.789]) eq(W.indexAt(W.landingRotation(cur, 3, 7, 5, 0.5), 7), 3, `landing from rotation ${cur}`);
  // removing the segment under the pointer: the gap closes at the pointer, so the neighbours meet there
  for (const [n, k, f] of [[6, 2, 0.5], [5, 0, 0.3], [10, 9, 0.8], [3, 1, 0.2]]) {
    const rot = W.landingRotation(1.7, k, n, 3, f);
    const after = W.rotationAfterRemoval(rot, k, n);
    eq(W.indexAt(after + 1e-9, n - 1), k === n - 1 ? n - 2 : k - 1 < 0 ? n - 2 : k - 1, `n=${n}, k=${k}: the gap closes under the pointer (previous neighbour just before it)`);
    eq(W.indexAt(after - 1e-9, n - 1), k === n - 1 ? 0 : k, `n=${n}, k=${k}: next neighbour just after it`);
  }
  eq(W.ease(0), 0, 'ease(0) = 0'); eq(W.ease(1), 1, 'ease(1) = 1'); eq(W.ease(2), 1, 'ease clamps above'); eq(W.ease(-1), 0, 'ease clamps below');
  let mono = true; for (let i = 1; i <= 1000; i++) if (W.ease(i / 1000) < W.ease((i - 1) / 1000)) mono = false;
  check(mono, 'ease never goes back');

}

if (suites.includes('sound')) {
  section('sound');
  // Ticks are pegs passing the pointer. Pegs: one per boundary, split further below 12 entries.
  eq([1, 2, 3, 4, 5, 7, 11, 12, 13, 50].map(n => W.pegCount(n)), [12, 12, 12, 12, 15, 14, 22, 12, 13, 50], 'peg counts: at least 12, always a multiple of the entries');
  check([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].every(n => W.pegCount(n) % n === 0), 'every boundary between two entries has a peg');
  // every tick is the moment the eased rotation reaches a peg, checked by running the motion forward
  const rnd = mulberry(11);
  let off = 0, gapBad = 0, late = 0, missed = 0, total = 0;
  for (let k = 0; k < 400; k++) {
    const n = 1 + (rnd() % 40), secs = [1, 2, 4, 6, 10][k % 5];
    const p = W.planSpin((rnd() / 4294967296) * 30, Math.max(2, n), secs, rnd);
    const P = W.pegCount(Math.max(2, n)), step = TAU / P;
    const T = Array.from(W.pegTimes(p.from, p.to, P, secs));
    total += T.length;
    for (let i = 0; i < T.length; i++) {
      const r = p.from + (p.to - p.from) * W.ease(T[i] / secs);
      off = Math.max(off, Math.abs(r / step - Math.round(r / step)) * step);
      if (i && T[i] - T[i - 1] < W.MIN_TICK_GAP - 1e-9) gapBad++;
      if (T[i] > secs + 1e-9) late++;
    }
    // with the gap rule switched off, there is exactly one tick per peg crossed
    const all = W.pegTimes(p.from, p.to, P, secs, 0);
    if (all.length !== Math.floor(p.to / step + 1e-9) - Math.floor(p.from / step + 1e-9)) missed++;
  }
  check(off < 1e-9, 'each tick is the moment a peg reaches the pointer (400 spins)', `worst ${off}`);
  eq(gapBad, 0, 'ticks are never closer than the pointer can tick');
  eq(late, 0, 'no tick after the wheel stops');
  eq(missed, 0, 'without the gap rule, one tick for every peg crossed');
  // a 4-entry, 4 s spin: quick at first, slowing to single ticks, the last one where the last peg passes
  const p4 = W.planSpin(0, 4, 4, mulberry(5));
  const T4 = Array.from(W.pegTimes(p4.from, p4.to, W.pegCount(4), 4));
  const g4 = T4.slice(1).map((x, i) => x - T4[i]);
  check(T4.length >= 25 && T4.length <= 60, '4 entries, 4 s: a full ratchet, not a handful of ticks', `${T4.length} ticks`);
  check(g4.slice(-5).every((g, i, a) => i === 0 || g > a[i - 1]), 'the last ticks only slow down', g4.slice(-5).map(g => g.toFixed(3)).join(' '));
  check(g4[g4.length - 1] > 0.2, 'the last ticks are far apart, as the wheel creeps', g4[g4.length - 1].toFixed(3));
  eq(W.pegTimes(0, 0, 12, 4), [], 'no movement, no tick');
  eq(W.pegTimes(0, 10, 0, 4), [], 'no pegs, no tick');
  // the tick: a short strike with a wooden body, shaped like a recorded prize-wheel tick
  const rate = 48000, x = W.tickSamples(rate);
  eq(x.length, Math.round(rate * 0.09), 'the tick lasts 90 ms');
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  check(Math.abs(peak - 0.9) < 1e-6, 'peak at 0.9, never clipping', peak);
  check(Math.abs(x[0]) < 1e-3 && Math.abs(x[x.length - 1]) < 1e-3, 'starts and ends in silence (no click of its own)');
  const rms = (a, b) => { let s = 0; for (let i = Math.round(a * rate); i < Math.round(b * rate); i++) s += x[i] * x[i]; return Math.sqrt(s / ((b - a) * rate)); };
  const db = (a, b) => 20 * Math.log10(rms(a, b) / rms(0.003, 0.007));
  check(db(0.019, 0.023) < -8 && db(0.019, 0.023) > -16, 'about 12 dB down 16 ms after the strike', db(0.019, 0.023).toFixed(1));
  check(db(0.06, 0.08) < -22, 'and nearly gone after 60 ms', db(0.06, 0.08).toFixed(1));
  // energy per band in the first 30 ms (DFT), against the recorded tick's shares
  const L = Math.round(rate * 0.03), band = (lo, hi) => { let e = 0; for (let f = lo; f < hi; f += 25) { let re = 0, im = 0; for (let i = 0; i < L; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (L - 1)), ph = 2 * Math.PI * f * i / rate; re += x[i] * w * Math.cos(ph); im -= x[i] * w * Math.sin(ph); } e += re * re + im * im; } return e; };
  const B = [[25, 300], [300, 800], [800, 1500], [1500, 3000], [3000, 6000], [6000, 12000], [12000, 20000]].map(([lo, hi]) => band(lo, hi));
  const tot = B.reduce((a, b) => a + b, 0), share = B.map(b => b / tot), want = [0.01, 0.35, 0.09, 0.21, 0.22, 0.11, 0.0];
  check(share.every((v, i) => Math.abs(v - want[i]) < 0.04), 'energy per band within 4 points of the recorded tick', share.map(v => v.toFixed(2)).join(' '));
  eq(Array.from(W.tickSamples(rate).slice(0, 50)), Array.from(x.slice(0, 50)), 'the same samples every time');
  check(W.tickSamples(44100).length === Math.round(44100 * 0.09), 'renders at 44.1 kHz too');
  // the spin's turns and easing, as they always were
  for (const [secs, lo, hi] of [[1, 3, 5], [2, 3, 5], [4, 5, 8], [6, 8, 12], [10, 8, 12]]) {
    eq(Array.from(W.turnRange(secs)), [lo, hi], `${secs} s: ${lo}–${hi} turns`);
    let bad = 0, min = Infinity, max = -Infinity;
    for (let i = 0; i < 3000; i++) { const p = W.planSpin(Math.random() * 50, 7, secs, u32); const turns = (p.to - p.from) / TAU; min = Math.min(min, turns); max = Math.max(max, turns); if (turns < lo || turns >= hi) bad++; }
    check(bad === 0, `${secs} s: every spin turns between ${lo} and ${hi} times`, `${min.toFixed(2)}…${max.toFixed(2)}`);
    check(max - min > (hi - lo) * 0.9, `${secs} s: and uses the whole range`, `${min.toFixed(2)}…${max.toFixed(2)}`);
  }
  eq(W.ease(0.5), 0.875, 'cubic ease-out: halfway through time, 7/8 of the way round');
}

if (suites.includes('parse')) {
  section('parse');
  const T = s => W.parseEntries(s).entries.map(e => e.text);
  eq(T('Coffee\nTea\nWater\nJuice'), ['Coffee', 'Tea', 'Water', 'Juice'], 'four lines');
  eq(T(''), [], 'empty');
  eq(T('   \n\t\n  '), [], 'whitespace only');
  eq(T(null), [], 'null');
  eq(T('  Ana  \r\n\r\nBen\rCy Di'), ['Ana', 'Ben', 'Cy', 'Di'], 'CRLF, CR, line separator, stray spaces, blank line');
  eq(T(' Ana \n​Ben﻿'), ['Ana', 'Ben'], 'no-break and zero-width spaces trimmed');
  eq(T('Mary  Ann'), ['Mary  Ann'], 'inner spaces kept');
  eq(T('🍕 Pizza\n李明\nZoë'), ['🍕 Pizza', '李明', 'Zoë'], 'emoji and other scripts');
  eq(W.parseEntries('a\n\nb').entries.map(e => e.line), [0, 2], 'each entry knows its line');
  const d = W.parseEntries('Tea\nCoffee\nTea\ntea\nTea');
  eq(d.entries.length, 5, 'duplicates stay on the wheel');
  eq(d.dupes, [{text: 'Tea', count: 3}], 'duplicates are reported, case-sensitive');
  eq(W.parseEntries('Pizza, Sushi, Tacos').split, ['Pizza', 'Sushi', 'Tacos'], 'one comma line offers a split');
  eq(W.parseEntries('Ana\tBen\tCy, Jr.').split, ['Ana', 'Ben', 'Cy, Jr.'], 'a spreadsheet row splits on tabs, keeps commas');
  eq(W.parseEntries('a; b, c; d').split, ['a', 'b, c', 'd'], 'semicolons before commas');
  eq(W.parseEntries('Smith, John\nDoe, Jane').split, null, 'two lines with commas are two entries, no offer');
  eq(W.parseEntries('Hello,').split, null, 'a trailing comma alone is not a list');
  const big = Array.from({length: 1205}, (_, i) => 'E' + i).join('\n');
  const pb = W.parseEntries(big);
  eq([pb.entries.length, pb.over], [1000, 205], '1,000 on the wheel, the rest counted');
  eq(W.removeLine('a\nb\nc', 1), 'a\nc', 'remove a line');
  eq(W.removeLine('a\r\nb', 0), 'b', 'remove from CRLF text');
  eq(W.removeLine('a', 5), 'a', 'removing a missing line changes nothing');
  const huge = Array.from({length: 1e6}, (_, i) => 'Name ' + i).join('\n');
  const t0 = performance.now(); const ph = W.parseEntries(huge); const ms = performance.now() - t0;
  check(ms < 1000, 'a million lines parse in under a second', `${ms.toFixed(0)} ms`);
  eq(ph.over, 999000, 'a million lines: 999,000 left off');
  eq(W.oddsText(2, 7), '2 in 7', 'odds text');
  const od = W.parseEntries('Anna\nBen\nAnna\nCarla\nAnna\nCarla');
  eq(JSON.parse(JSON.stringify(W.odds(od.dupes, 6, 3))), {top: [{text: 'Anna', count: 3}, {text: 'Carla', count: 2}], rest: 0, singles: 1}, 'raffle odds: Anna 3, Carla 2, one single line');
  eq(W.historyText([{e: 'C'}, {e: 'B'}, {e: 'A'}]), '1. A\n2. B\n3. C', 'results copy oldest first');
}

if (suites.includes('colors')) {
  section('colors');
  let bad = [];
  for (let n = 1; n <= 400; n++) {
    const c = W.segmentColors(n, 8);
    if (c.length !== n || c.some(x => x < 0 || x > 7)) bad.push(n + ':range');
    for (let i = 0; i < n - 1; i++) if (c[i] === c[i + 1]) bad.push(n + ':' + i);
    if (n > 1 && c[0] === c[n - 1]) bad.push(n + ':wrap');
  }
  eq(bad, [], 'no neighbours share a colour, n = 1…400');
  eq(W.segmentColors(2, 8), [0, 1], 'two segments');
  // after a removal everyone keeps their colour unless they would touch their own
  const rnd = mulberry(3); let badR = [], moved = 0, total = 0;
  for (let t = 0; t < 5000; t++) {
    const n = 2 + (rnd() % 60), k = rnd() % n, cols = W.segmentColors(n, 8);
    const out = Array.from(W.colorsAfterRemoval(cols, k, 8)), m = out.length;
    for (let i = 0; i < m; i++) if (m > 1 && out[i] === out[(i + 1) % m] && !(m === 2 && i === 1)) badR.push(`${n}/${k}`);
    const kept = cols.filter((_, i) => i !== k);
    for (let i = 0; i < m; i++) { total++; if (out[i] !== kept[i]) moved++; }
  }
  eq(badR.slice(0, 5), [], 'after a removal no neighbours share a colour, 5,000 removals');
  check(moved / total < 0.05, 'after a removal almost every segment keeps its colour', `${moved} of ${total} changed`);
}

if (suites.includes('text')) {
  section('text');
  eq(W.truncate('Coffee', 12), 'Coffee', 'short text untouched');
  eq(W.truncate('Esperanza Villanueva', 10), 'Esperanza…', 'cut with an ellipsis, trailing space dropped');
  eq(W.truncate('👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦', 2), '👨‍👩‍👧‍👦…', 'never splits a family emoji');
  eq(W.truncate('🇩🇪🇫🇷🇯🇵', 3), '🇩🇪🇫🇷🇯🇵', 'three flags fit in three');
  eq(W.truncate('🇩🇪🇫🇷🇯🇵', 2), '🇩🇪…', 'flags cut whole');
  eq(W.sortList(['Table 10', 'table 2', 'Äpfel', 'Zebra', 'apple']), ['Äpfel', 'apple', 'table 2', 'Table 10', 'Zebra'], 'natural, case- and accent-insensitive sort (Äpfel is Apfel)');
  const s = W.shuffle(['a', 'b', 'c', 'd', 'e'], u32);
  eq(s.slice().sort(), ['a', 'b', 'c', 'd', 'e'], 'shuffle keeps every entry');
}

if (suites.includes('share')) {
  section('share');
  const list = ['Ana & Ben', '#1 pick', '100% sure', 'a+b', '李明', '🍕', 'x=y'];
  eq(W.decodeShare(W.encodeShare(list)), list, 'round trip of awkward entries');
  eq(W.decodeShare('#entries=Ana%0ABen'), ['Ana', 'Ben'], 'hand-made link');
  eq(W.decodeShare('#foo=1&entries=Ana%0ABen'), ['Ana', 'Ben'], 'entries after another hash field');
  eq(W.decodeShare('#entries=%E0%A4'), null, 'broken percent-encoding is ignored');
  eq(W.decodeShare('#entries='), null, 'empty list is ignored');
  eq(W.decodeShare(''), null, 'no hash');
  eq(W.decodeShare('#top'), null, 'an unrelated hash');
}

if (suites.includes('state')) {
  section('state');
  const mk = o => k => (k in o ? o[k] : null);
  const fresh = W.loadState(mk({}));
  eq([fresh.text, fresh.duration, fresh.sound, fresh.confetti, fresh.removeWinner, fresh.history.length], ['Coffee\nTea\nWater\nJuice', 4, true, true, false, 0], 'first visit: the example list');
  const st = Object.assign(W.freshState(), {text: 'A\n\nB\n', history: [{e: 'A', t: 5}], duration: 10, sound: false, removeWinner: true});
  const back = W.loadState(mk({decisionWheel: W.saveState(st)}));
  eq([back.text, back.history, back.duration, back.sound, back.removeWinner], ['A\n\nB\n', [{e: 'A', t: 5}], 10, false, true], 'saved state round-trips, blank lines kept');
  const old = W.loadState(mk({wheelSegments: '["Pizza","Sushi","Tacos"]', wheelHistory: '["Sushi","Pizza"]', spinDuration: '6', soundEnabled: 'false', confettiEnabled: 'true'}));
  eq([old.text, old.history, old.duration, old.sound, old.confetti], ['Pizza\nSushi\nTacos', [{e: 'Sushi', t: null}, {e: 'Pizza', t: null}], 6, false, true], 'the old page\'s keys migrate (confetti kept by someone who switched it on)');
  eq(W.loadState(mk({spinDuration: '3'})).duration, 4, 'an old duration outside the list goes to the nearest');
  eq(W.loadState(mk({spinDuration: '30'})).duration, 10, 'a long old duration becomes 10 s');
  eq(W.loadState(mk({wheelSegments: '{broken'})).text, 'Coffee\nTea\nWater\nJuice', 'corrupt old list: the example');
  eq(W.loadState(mk({decisionWheel: '{broken', wheelSegments: '["X","Y"]'})).text, 'X\nY', 'corrupt new state falls back to the old keys');
  eq(W.loadState(mk({decisionWheel: '{"text":5,"duration":7,"history":[1,{"e":"ok"}]}'})).duration, 4, 'nonsense fields are ignored');
  eq(W.loadState(mk({decisionWheel: '{"history":[1,{"e":"ok"}]}'})).history, [{e: 'ok', t: null}], 'bad history items dropped');
  eq(W.loadState(() => { throw new Error('denied'); }).text, 'Coffee\nTea\nWater\nJuice', 'storage that throws: the example');
  eq(W.loadState(mk({wheelSegments: '[]'})).text, '', 'an old empty list stays empty');
}

if (suites.includes('page')) {
  section('page');
  let chromium;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { console.log('  skipped: playwright not installed'); }
  let up = false;
  if (chromium) { try { up = (await fetch(URL_BASE)).ok; } catch (e) {} if (!up) console.log('  skipped: start `npx http-server -p 8099` first'); }
  if (chromium && up) {
    const browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
    const newPage = async (opts = {}) => {
      const c = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce', ...opts});
      const p = await c.newPage();
      p.errors = []; p.outside = [];
      p.on('pageerror', e => p.errors.push(e.message));
      p.on('console', m => { if (m.type() === 'error') p.errors.push(m.text()); });
      p.on('request', r => { if (!r.url().startsWith('http://localhost:8099/')) p.outside.push(r.url()); });
      return p;
    };
    const p = await newPage();
    await p.goto(URL_BASE);
    eq(await p.inputValue('#entries'), 'Coffee\nTea\nWater\nJuice', 'arrival: the example list');
    const box = await p.locator('#spinBtn').boundingBox();
    check(box.y + box.height <= 844, 'arrival: the Spin button is on screen without scrolling', JSON.stringify(box));
    await p.fill('#entries', 'Anna\nBen\nAnna\nCarla\nAnna\nCarla');
    eq(await p.textContent('#fair'), 'Each line is a ticket: Anna 3 in 6, Carla 2 in 6, others 1 in 6. Secure random, on your device.', 'odds for repeated lines');
    await p.fill('#entries', 'Coffee\nTea\nWater\nJuice');
    eq(await p.textContent('#fair'), 'Every entry has the same chance: 1 in 4. Picked by secure random, on your device.', 'the fairness line');
    for (let i = 0; i < 6; i++) {
      await p.click('#spinBtn');
      await p.waitForSelector('#result.done', {timeout: 5000});
      const got = await p.evaluate(() => {
        const t = document.getElementById('resName').textContent;
        return {t, hist: document.querySelector('#hist .e').textContent};
      });
      check(['Coffee', 'Tea', 'Water', 'Juice'].includes(got.t), 'the winner is an entry', got.t);
      eq(got.hist, got.t, 'the winner tops the results');
    }
    // the canvas pixel under the pointer has the winner's chip colour
    const under = await p.evaluate(() => {
      const c = document.getElementById('wheel'), g = c.getContext('2d');
      const d = g.getImageData(c.width / 2, Math.round(c.height * 0.2), 1, 1).data;
      return {px: [d[0], d[1], d[2]], chip: getComputedStyle(document.getElementById('chip')).backgroundColor};
    });
    const chip = under.chip.match(/\d+/g).map(Number);
    check(under.px.every((v, i) => Math.abs(v - chip[i]) < 6), 'the segment under the pointer is the winner\'s colour', JSON.stringify(under));
    eq(await p.textContent('#histCount'), '6', 'six results');
    eq(await p.evaluate(() => document.documentElement.scrollWidth), 390, 'no sideways scrolling on a phone');
    // remove with undo
    const win = await p.textContent('#resName');
    await p.click('#removeBtn');
    check(!(await p.inputValue('#entries')).split('\n').includes(win), 'Remove takes the winner off');
    await p.click('#toastUndo');
    eq(await p.inputValue('#entries'), 'Coffee\nTea\nWater\nJuice', 'Undo puts it back where it was');
    // one line with commas
    await p.fill('#entries', 'Pizza, Sushi, Tacos');
    check(await p.isDisabled('#spinBtn'), 'one entry: spin disabled');
    await p.click('#splitBtn');
    eq(await p.inputValue('#entries'), 'Pizza\nSushi\nTacos', 'the split offer makes three lines');
    // kept over reload
    await p.fill('#entries', 'Ana\n\nBen\nCy');
    await p.reload();
    eq(await p.inputValue('#entries'), 'Ana\n\nBen\nCy', 'the list survives a reload, blank line and all');
    eq(await p.textContent('#histCount'), '6', 'results survive a reload');
    // empty
    await p.fill('#entries', '');
    eq(await p.textContent('#resName'), 'Add two or more entries', 'empty list says what to do');
    check(p.errors.length === 0, 'no console errors', p.errors.join(' | '));
    check(p.outside.length === 0, 'no request leaves the site', p.outside.join(' '));
    // take each winner off: the winner is shown first, and leaves when the next spin starts
    await p.fill('#entries', 'Mia\nJonas\nLea\nFinn');
    await p.check('#optRemove');
    await p.click('#spinBtn'); await p.waitForSelector('#result.done', {timeout: 5000});
    const first = await p.textContent('#resName');
    eq(await p.textContent('#resLabel'), 'Picked · off at next spin', 'auto-remove: the winner is announced');
    check((await p.inputValue('#entries')).split('\n').includes(first), 'auto-remove: still on the list until the next spin');
    await p.click('#spinBtn'); await p.waitForSelector('#result.done', {timeout: 5000});
    const second = await p.textContent('#resName');
    check(!(await p.inputValue('#entries')).split('\n').includes(first) && first !== second, 'auto-remove: the first winner left before the second spin', `${first} / ${second}`);
    await p.uncheck('#optRemove');
    // shared link
    const q = await newPage();
    await q.goto(URL_BASE + '#entries=' + encodeURIComponent('Rock\nPaper\nScissors'));
    eq(await q.inputValue('#entries'), 'Rock\nPaper\nScissors', 'a shared link opens its list');
    check(!(await q.evaluate(() => location.hash)), 'the hash is cleared so a reload keeps later edits');
    // the sound: with the page's random numbers seeded, a real 2-second spin is one the suite can plan too, and every
    // tick it plays must be a peg passing the pointer in that spin, on time, right up to the last peg before the stop
    const a = await newPage({reducedMotion: 'no-preference'});
    await a.addInitScript(() => {
      let s = 99;
      crypto.getRandomValues = arr => { for (let i = 0; i < arr.length; i++) { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; arr[i] = (t ^ (t >>> 14)) >>> 0; } return arr; };
      window.__ticks = [];
      const AC = window.AudioContext, orig = AC.prototype.createBufferSource;
      AC.prototype.createBufferSource = function () {
        const o = orig.call(this), start = o.start.bind(o);
        o.start = t => { window.__ticks.push(t); return start(t); };
        return o;
      };
    });
    await a.goto(URL_BASE);
    await a.click('#opts summary'); await a.selectOption('#dur', '2'); await a.click('#opts summary');
    await a.click('#spinBtn');
    await a.waitForSelector('#result.done', {timeout: 6000});
    await a.waitForTimeout(300);
    const heard = await a.evaluate(() => window.__ticks);
    const plan = W.planSpin(0, 4, 2, mulberry(99));
    const want = Array.from(W.pegTimes(plan.from, plan.to, W.pegCount(4), 2));
    check(Math.abs(heard.length - want.length) <= 1, `a 2 s spin of 4 entries plays its ${want.length} ticks`, `heard ${heard.length}`);
    if (heard.length > 5) {
      const rel = heard.map(x => x - heard[0]);
      let worst = 0;
      for (let i = 0; i < Math.min(rel.length, want.length); i++) worst = Math.max(worst, Math.abs(rel[i] - (want[i] - want[0])));
      check(worst < 0.03, 'every tick lands when its peg passes the pointer', `worst ${(worst * 1000).toFixed(1)} ms off`);
    }
    eq(await a.textContent('#resName'), ['Coffee', 'Tea', 'Water', 'Juice'][plan.index], 'and the seeded spin picks the entry the suite planned');
    // sound off: silence
    await a.click('#opts summary'); await a.uncheck('#optSound'); await a.click('#opts summary');
    await a.evaluate(() => { window.__ticks = []; });
    await a.click('#spinBtn'); await a.waitForSelector('#result.done', {timeout: 6000});
    eq(await a.evaluate(() => window.__ticks.length), 0, 'sound off: no ticks');
    check(a.errors.length === 0, 'no console errors while spinning with sound', a.errors.join(' | '));
    // the old page's saved list
    const o = await newPage();
    await o.goto(URL_BASE.replace(/tools\/.*/, 'sitemap.xml'));     // same origin, without the new page saving anything
    await o.evaluate(() => { localStorage.setItem('wheelSegments', '["Alpha","Beta"]'); localStorage.setItem('spinDuration', '10'); });
    await o.goto(URL_BASE);
    eq(await o.inputValue('#entries'), 'Alpha\nBeta', 'the old page\'s list is still there');
    eq(await o.inputValue('#dur'), '10', 'and its spin length');
    await browser.close();
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
