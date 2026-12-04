#!/usr/bin/env node
// Test suite for games/wordle.html (Proof, the daily five-letter word puzzle).
//
// It runs the page's DOM-free <script id="core"> block (the `Proof` object) and checks what the game stands on:
//   marks     a guess is marked exactly as the Wordle Helper's own feedback marks it, repeated letters included,
//             on hand-worked cases and 20,000 random pairs
//   hard      hard mode refuses a moved in-place letter or a dropped found letter (as many copies as shown), and
//             nothing else
//   words     the page's lists are exactly data/wordle_helper/: 2,315 answers, 12,972 accepted words in all
//   daily     the day number counts local calendar days from 1 Jan 2024 (No. 1,068 is 4 Dec 2026, as on the old
//             page), steps by one across DST changes, and the daily word walks all 2,315 answers before repeating
//   record    played / won / distribution / streak: a streak grows on consecutive days only and a loss or a gap ends it
//   migrate   the old page's w_stats and w_game survive (today's daily game included); forged saves do not
//   share     the shared text holds the grid and no letters, in the player's inks (classic green/yellow by default)
//
// No browser or server needed.   npm run test:wordle   # or: node test/wordle.mjs

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { fails++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = n => console.log(`\n=== ${n} ===`);

const html = readFileSync(join(ROOT, 'games', 'wordle.html'), 'utf8');
const core = s => { const ctx = {module: {exports: {}}}; vm.runInNewContext(s, ctx); return ctx.module.exports; };
const P = core(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const helperHtml = readFileSync(join(ROOT, 'tools', 'wordle_helper.html'), 'utf8');
const W = core(helperHtml.match(/<script id="core">([\s\S]*?)<\/script>/)[1]);
const load = f => JSON.parse(readFileSync(join(ROOT, 'data', 'wordle_helper', f), 'utf8'));
const ANS = load('answers.json').map(w => w.toUpperCase()), GUESSES = load('guesses.json').map(w => w.toUpperCase());
const show = m => m.map(x => '.yg'[x]).join('');

section('marks');
for (const [g, a, want, why] of [
  ['SPEED', 'ABIDE', '..y.y', 'two Es guessed, one in the answer'],
  ['ERASE', 'SPEED', 'y..yy', 'both Es elsewhere: the answer has two'],
  ['EERIE', 'THEME', 'y...g', 'in place first, then one E elsewhere'],
  ['GEESE', 'EERIE', '.gy.g', 'two in place and one elsewhere use all three Es'],
  ['ROBOT', 'FLOOR', 'yy.g.', 'the O in place is matched first'],
  ['SASSY', 'ESSAY', 'yyg.g', 'three Ss, two in the answer'],
  ['LLAMA', 'HELLO', 'yy...', 'two Ls out of place'],
  ['CRANE', 'CRANE', 'ggggg', 'the answer itself'],
]) eq(show(P.score(g, a)), want, `${g} on ${a}: ${why}`);
let diff = 0;
const r = P.mulberry(42);
for (let i = 0; i < 20000; i++) {
  const g = GUESSES[Math.floor(r() * GUESSES.length)], a = ANS[Math.floor(r() * ANS.length)];
  if (show(P.score(g, a)) !== W.colors(W.feedback(g.toLowerCase(), a.toLowerCase())).map(c => '.yg'[c]).join('')) diff++;
}
eq(diff, 0, '20,000 random guess/answer pairs marked exactly as the Wordle Helper marks them');

section('hard');
eq(P.hardError(['CRANE'], 'TRAIN', 'BRAIN'), '', 'keeping R and A in place and reusing N is allowed');
eq(P.hardError(['CRANE'], 'TOAST', 'BRAIN'), '2nd letter must be R', 'moving an in-place letter is refused, naming the place');
eq(P.hardError(['CRANE'], 'BRAKE', 'BRAIN'), 'Guess must contain N', 'dropping a letter found elsewhere is refused');
eq(P.hardError(['SPEED'], 'DREAM', 'ABIDE'), '', 'one E and the D shown, any word with an E and a D passes');
eq(P.hardError(['ERASE'], 'EXTRA', 'SPEED'), 'Guess must contain E', 'two Es shown elsewhere need two Es');
eq(P.hardError(['ERASE'], 'SEVEN', 'SPEED'), '', 'two Es and an S satisfy ERASE on SPEED');
eq(P.hardError([], 'ZZZZZ', 'SPEED'), '', 'nothing to obey before the first row');
eq(P.hardError(['CRANE', 'TRAIN'], 'GRAIN', 'BRAIN'), '', 'later rows add constraints, satisfied here');

section('words');
const ansPage = html.match(/const ANSWERS = "([A-Z,]+)"/)[1].split(',');
const valid = html.match(/const VALID_WORDS = new Set\("([A-Z,]+)"/)[1].split(',');
eq(ansPage, ANS, 'the answer list is data/wordle_helper/answers.json, in order');
eq(new Set([...ansPage, ...valid]).size, GUESSES.length, 'answers and other accepted words together are the 12,972 accepted guesses');
check(GUESSES.every(w => ansPage.includes(w) || valid.includes(w)), 'every accepted guess is accepted');

section('daily');
eq(P.dayIndex(new Date(2026, 11, 4, 9, 30)), 1068, '4 Dec 2026 is No. 1,068, as on the old page');
eq(P.dayIndex(new Date(2024, 0, 1, 0, 0)), 0, '1 Jan 2024 is No. 0');
eq(P.dayIndex(new Date(2026, 11, 4, 23, 59)), 1068, 'late evening is still the same day');
let steps = true;
for (let d = new Date(2025, 0, 1); d < new Date(2026, 0, 1); d.setDate(d.getDate() + 1)) {
  const n = new Date(d); n.setDate(n.getDate() + 1);
  if (P.dayIndex(n) - P.dayIndex(d) !== 1) steps = false;
}
check(steps, 'consecutive calendar days differ by exactly one through a whole year, DST included');
const seen = new Set();
for (let n = 0; n < ANS.length; n++) seen.add(P.dailyAnswer(n, ANS));
eq(seen.size, ANS.length, 'the daily word walks all 2,315 answers before repeating');
eq(P.dailyAnswer(1068, ANS), P.dailyAnswer(1068, ANS), 'and a day always gives the same word');
check(P.msToMidnight(new Date(2026, 11, 4, 23, 0)) === 3600e3, 'an hour before midnight leaves an hour');

section('record');
let s = P.freshStats();
s = P.record(s, true, 3, 100); s = P.record(s, true, 4, 101); s = P.record(s, true, 2, 102);
eq([s.played, s.won, s.streak, s.best, s.dist], [3, 3, 3, 3, [0, 1, 1, 1, 0, 0]], 'three days won in a row');
s = P.record(s, true, 5, 104);
eq([s.streak, s.best], [1, 3], 'a skipped day restarts the streak');
s = P.record(s, false, 6, 105);
eq([s.played, s.won, s.streak, s.best], [5, 4, 0, 3], 'a loss ends it and counts as played');
eq(P.liveStreak({...s, streak: 4, lastDay: 105}, 106), 4, 'a streak won yesterday is still alive today');
eq(P.liveStreak({...s, streak: 4, lastDay: 105}, 107), 0, 'one won two days ago is not');
const prac = P.record(P.freshStats(), true, 4, null);
eq([prac.played, prac.streak, prac.lastDay], [1, 1, null], 'practice games count without a day');

section('migrate');
const set = new Set(ANS);
const oldStats = JSON.stringify({played: 12, won: 11, streak: 4, best: 6, dist: [0, 1, 4, 3, 2, 1]});
const oldGame = JSON.stringify({target: 'SCRUB', guesses: ['CRANE', 'BURST', 'SCRUB'], current: '', gameOver: true, won: true, revealing: false, daily: true, dayIndex: 1068});
const m = P.migrate(oldStats, oldGame, 1068, set);
eq([m.stats.played, m.stats.won, m.stats.streak, m.stats.best, m.stats.dist], [12, 11, 4, 6, [0, 1, 4, 3, 2, 1]], 'old statistics carried over');
eq(m.daily && [m.daily.answer, m.daily.rows, m.daily.done, m.daily.won, m.daily.counted], ['SCRUB', ['CRANE', 'BURST', 'SCRUB'], true, true, true], "today's finished daily game kept, not counted twice");
eq(m.stats.lastDay, 1068, 'and the streak is alive today');
const mid = P.migrate(null, JSON.stringify({target: 'SCRUB', guesses: ['CRANE'], daily: true, dayIndex: 1068}), 1068, set);
eq(mid.daily && [mid.daily.rows, mid.daily.done, mid.daily.counted], [['CRANE'], false, false], "today's unfinished daily game resumes");
const mid2 = P.migrate(oldStats, JSON.stringify({target: 'SCRUB', guesses: ['CRANE'], daily: true, dayIndex: 1068}), 1068, set);
eq(P.record(mid2.stats, true, 2, 1068).streak, 5, 'a running streak survives the move when today is still open (4 -> 5 on a win)');
eq(P.migrate(null, JSON.stringify({target: 'SCRUB', guesses: ['CRANE'], daily: true, dayIndex: 1060}), 1068, set).daily, undefined, "an old day's game is dropped");
eq(P.migrate(null, JSON.stringify({target: 'BRAIN', guesses: ['CRANE'], daily: false}), 1068, set).practice.rows, ['CRANE'], 'an unfinished random game resumes in Practice');
eq(Object.keys(P.migrate('{bad json', '<script>', 1068, set)), [], 'unreadable saves are ignored');
eq(P.migrate(null, JSON.stringify({target: 'TOOLONG', guesses: [], daily: true, dayIndex: 1068}), 1068, set).daily, undefined, 'a forged target is refused');
eq(P.migrate(JSON.stringify({played: -5, won: 'x', dist: [1]}), null, 1068, set).stats.played, 0, 'negative counts are clamped');

section('share');
const t = P.shareText({label: 'No. 1,068', rows: ['CRANE', 'SHRUB', 'SCRUB'], answer: 'SCRUB', won: true, hard: true});
check(t.startsWith('Wordle · Proof No. 1,068 3/6*'), 'headline names the game, the issue, the count and hard mode', t);
check(t.includes('\uD83D\uDFE9') && !t.includes('\uD83D\uDFE5'), 'classic inks share green squares by default');
check(P.shareText({label: 'x', rows: ['SCRUB'], answer: 'SCRUB', won: true, inks: 'press'}).includes('\uD83D\uDFE5'), 'press inks share red squares');
check(!/[A-Z]{5}/.test(t.split('\n').slice(1).join('\n').replace(/https?:\S+/, '')), 'the grid gives no letters away');
eq(t.split('\n').filter(l => /⬜|\uD83D/.test(l)).length, 3, 'one grid line per row');
eq(P.narrowing(['SCRUB'], 'SCRUB', ANS), [1], 'the answer itself leaves one word');
const nar = P.narrowing(['CRANE', 'SHRUB'], 'SCRUB', ANS);
check(nar[0] > nar[1] && nar[1] >= 1, `each row narrows the words left (${nar.join(' -> ')})`);

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
