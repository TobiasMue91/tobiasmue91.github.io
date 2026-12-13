#!/usr/bin/env node
// Test suite for tools/sports_plan_generator.html (Sports Plan Generator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The core turns settings into a
// deterministic 4-week plan; what is tested is what the page promises a visitor:
//   - every chosen day gets a session and every other day is rest, sessions fit the chosen length;
//   - nothing is prescribed that the person said to go easy on (knees, back, shoulders, wrists,
//     jumping) or that needs kit they do not have, across the whole grid of settings;
//   - hard days are capped (one for beginners) and kept apart when the days allow it;
//   - the WHO 2020 check counts what it says (hard minutes double, 150 min, 2 strength days);
//   - weeks 2-3 build gently and week 4 backs off;
//   - saved settings and history from the old AI page (sportsPlanPrefs / sportsPlanHistory) still load,
//     links round-trip without the notes, and the .ics file is valid RFC 5545.
// No browser, no server, no network.
//
//   node test/sports_plan_generator.mjs              # everything
//   node test/sports_plan_generator.mjs grid ics     # named suites only
//
// Suites: normalize, notes, plan, grid, who, progress, text, ics, link, history, browser.
// `browser` loads the real page in Playwright's Chromium (served from disk through page.route, no server)
// and checks start-up: old saved settings and history load, swap and undo work, nothing is requested
// from another host, no console errors. It is skipped with a note when Playwright is not installed.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'sports_plan_generator.html');
const ALL = ['normalize', 'notes', 'plan', 'grid', 'who', 'progress', 'text', 'ics', 'link', 'history', 'browser'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; if (failures < 60) console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const plain = v => JSON.parse(JSON.stringify(v));
const W = (s, w = 0) => plain(C.buildWeek(s, w));
const items = day => day.blocks.flatMap(b => b.items || []).map(i => i.name);
const allText = day => JSON.stringify(day.blocks);

if (suites.includes('normalize')) {
  section('normalize');
  eq(plain(C.normalize({})), plain(C.DEFAULTS), 'empty object gives the defaults');
  eq(plain(C.normalize(null)), plain(C.DEFAULTS), 'null gives the defaults');
  // the old page's sportsPlanPrefs, verbatim shape and values
  const old = {fitnessLevel: 'beginner', goal: 'athletic performance', age: '55+', equipment: 'minimal (resistance bands, light dumbbells)',
    duration: '60-90 minutes', timePreference: 'evening (6-9pm)', intensity: 'high', activities: ['gym', 'martial arts', 'team sports'], days: ['Mon', 'Sun'], notes: '  bad knee  '};
  const n = plain(C.normalize(old));
  eq([n.goal, n.equipment, n.duration, n.time, n.intensity, n.age], ['athletic', 'minimal', '60-90', 'evening', 'high', '55+'], 'old prefs values map to new ids');
  eq(n.activities, ['gym', 'martial', 'team'], 'old activity names map');
  eq(n.days, ['Mon', 'Sun'], 'days kept in week order');
  eq(n.level, 'beginner', 'old key fitnessLevel migrates to level');
  eq(plain(C.normalize({level: 'ADVANCED'})).level, 'advanced', 'case-insensitive');
  eq(plain(C.normalize({goal: 'bogus'})).goal, 'general', 'unknown goal falls back to default (old page left it empty)');
  eq(plain(C.normalize({days: ['sun', 'Monday', 'TUE', 'xx', 'Mon']})).days, ['Mon', 'Tue', 'Sun'], 'day names, any case, deduped, ordered');
  eq(plain(C.normalize({days: 'Fri, Wed'})).days, ['Wed', 'Fri'], 'comma string of days');
  eq(plain(C.normalize({days: []})).days, [], 'empty day list stays empty');
  eq(plain(C.normalize({activities: []})).activities, [], 'empty activity list stays empty');
  eq(plain(C.normalize({activities: [1, null, {}, 'yoga']})).activities, ['yoga'], 'junk in activity list dropped');
  eq(plain(C.normalize({notes: 'x'.repeat(5000)})).notes.length, 2000, 'notes capped at 2000 chars');
  eq(plain(C.normalize({swaps: {Mon: 2, Tue: -1, Wed: 'x', Foo: 3, Thu: 1e9}})).swaps, {Mon: 2}, 'swaps sanitised');
  eq(plain(C.normalize({limits: 'knee,elbow,wrist'})).limits, ['knee', 'wrist'], 'limits filtered');
}

if (suites.includes('notes')) {
  section('notes');
  const cases = [
    ['Recovering from knee injury', ['knee']], ["Knee injury; \"no jumps\"", ['knee', 'nojump']], ['Focus on upper body', []],
    ['Training for a 10K', []], ['lower back pain, bad shoulders', ['back', 'shoulder']], ['carpal tunnel', ['wrist']],
    ['kneeling is fine', []], ['Rücken und Knie', ['knee', 'back']], ['I live upstairs, neighbours below', ['nojump']], ['', []], ['   ', []], [null, []]
  ];
  for (const [t, want] of cases) eq(plain(C.limitsFromNotes(t)), want, `notes ${JSON.stringify(t)}`);
}

// exercise flags and tiers, read from the library so the grid can check every prescription
const FLAGS = {}, TIERS = {};
for (const list of Object.values(C.LIB)) for (const e of list) { FLAGS[e[0]] = e[4]; TIERS[e[0]] = e[1]; }
const FLAG = {knee: 'k', back: 'b', shoulder: 's', wrist: 'w', nojump: 'j'};
const TIER = {none: 0, minimal: 1, home: 2, gym: 3};
const BAND = {'20-30': [20, 30], '30-45': [30, 45], '45-60': [45, 60], '60-90': [60, 90]};
const adjacent = (a, b) => { const i = C.DAYS.indexOf(a), j = C.DAYS.indexOf(b); return Math.abs(i - j) === 1 || Math.abs(i - j) === 6; };
const isHard = d => d.role === 'hard' || d.role === 'sport';
const hasBalance = d => /Balance|balance:/.test(JSON.stringify(d.blocks));

if (suites.includes('plan')) {
  section('plan');
  const def = W({});
  eq(def.days.map(d => d.title), ['Full body A', 'Easy run', 'Walk day: 20-min brisk walk', 'Full body B', 'Walk day: 20-min brisk walk', 'Run intervals', 'Walk day: 20-min brisk walk'], 'default week');
  eq(def.days.map(d => d.minutes), [45, 45, 20, 45, 20, 45, 20], 'default minutes');
  eq(W({walks: false}).days.map(d => d.title), ['Full body A', 'Easy run', 'Rest', 'Full body B', 'Rest', 'Run intervals', 'Rest'], 'default week without walks');
  check(items(def.days[0]).includes('Back squat'), 'full gym, intermediate: back squat');
  eq(JSON.stringify(W({})) === JSON.stringify(W({})), true, 'same settings, same plan');

  const end = W({goal: 'endurance', activities: ['running', 'gym'], days: ['Mon', 'Tue', 'Wed', 'Thu', 'Sat', 'Sun']});
  const long = end.days.find(d => d.role === 'long');
  check(long && (long.day === 'Sat' || long.day === 'Sun'), 'endurance: long run on the weekend', long && long.day);
  check(end.days.filter(d => d.role === 'hard').every(d => d.activity === 'running'), 'endurance: intervals are runs, not gym cardio');
  check(long.minutes > end.days.find(d => d.role === 'easy').minutes, 'long run is longer than an easy run');

  const seven = W({days: C.DAYS.slice()});
  eq(seven.days.filter(d => d.kind === 'active').length, 1, '7 days: one is active recovery');
  eq(seven.summary.restDays, 0, '7 days: 0 rest days');

  const knee = W({limits: ['knee'], activities: ['gym', 'hiit'], days: ['Mon', 'Wed', 'Fri'], equipment: 'none'});
  check(!knee.days.some(d => /lunge|jump|Step-up|Pistol|Skater|Burpee\b/i.test(allText(d)) && !/Step-back burpee/.test(allText(d))), 'knee: no lunges, jumps or step-ups', JSON.stringify(knee.days.map(items)));
  const wrist = W({limits: ['wrist'], activities: ['gym', 'yoga'], days: ['Mon', 'Wed', 'Fri'], equipment: 'none'});
  check(!wrist.days.some(d => /Push-up\b(?! on fists)|Downward dog|Mountain/.test(allText(d))), 'wrist: no hand-loaded push-ups or down dog', JSON.stringify(wrist.days.map(items)));
  const senior = W({age: '55+', days: ['Mon', 'Thu']});
  check(senior.days.filter(d => d.kind !== 'rest').every(hasBalance), '55+: balance work in every session');
  const kb = W({limits: ['knee', 'back'], equipment: 'none', activities: ['gym'], days: ['Mon', 'Wed', 'Fri']});
  for (const d of kb.days.filter(d => d.category === 'Strength')) {
    const n = items(d).join(' | ');
    check(/squat|Sit-to-stand|Wall sit/i.test(n) && /push-up|press/i.test(n) && /row|pull/i.test(n), 'knee+back bodyweight day still squats, pushes and pulls: ' + d.day, n);
  }
  const bw = W({equipment: 'none', days: ['Mon', 'Thu'], activities: ['gym']});
  check(bw.days.filter(d => d.category === 'Strength').every(d => /Bodyweight/.test(d.title)), 'no equipment: titled bodyweight');
  check(!JSON.stringify(bw).includes('Pick a weight'), 'no equipment: cue does not talk about weights');
  const onlyYoga = W({goal: 'muscle', activities: ['yoga'], days: ['Mon', 'Wed', 'Fri']});
  check(onlyYoga.days.filter(d => d.kind === 'training').every(d => d.activity === 'yoga' || d.activity === 'walk' || d.activity === 'mobility'), 'only yoga: nothing else invented except walking/mobility');
  const none = W({activities: [], days: ['Mon']});
  eq(none.days[0].kind, 'training', 'no activities: still a session on the chosen day');
  const nodays = W({days: []});
  check(nodays.days.every(d => d.kind === 'rest'), 'no days: all rest');
  eq(nodays.summary.minutes, 0, 'no days: 0 minutes');
  const mix = W({activities: ['swimming', 'yoga', 'running', 'gym'], days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']});
  eq(mix.unused, [], 'four activities on six days: all four appear');
  check(new Set(mix.days.map(d => d.activity).filter(Boolean)).size >= 4, 'four activities used');
  const few = W({activities: ['swimming', 'yoga', 'team', 'martial', 'cycling'], days: ['Tue', 'Thu']});
  eq(few.unused.length, 3, 'five activities on two days: three reported as not fitting');
  // swapping changes that day only
  const a = W({}), b = W({swaps: {Mon: 1}});
  check(JSON.stringify(a.days[0]) !== JSON.stringify(b.days[0]), 'swap changes Monday');
  check(JSON.stringify(a.days.slice(1, 3)) === JSON.stringify(b.days.slice(1, 3)), 'swap leaves Tue/Wed alone');
  const sw = W({activities: ['running', 'cycling'], days: ['Mon', 'Thu'], swaps: {Mon: 1}});
  check(sw.days[0].activity !== W({activities: ['running', 'cycling'], days: ['Mon', 'Thu']}).days[0].activity, 'swap with two cardio activities switches the activity');
  // two HIIT sessions in a week are not identical
  const hiit = W({goal: 'weightloss', activities: ['hiit'], days: ['Mon', 'Wed', 'Fri', 'Sat'], intensity: 'high'});
  const hs = hiit.days.filter(d => d.category === 'HIIT');
  check(hs.length >= 2 && JSON.stringify(hs[0].blocks) !== JSON.stringify(hs[1].blocks), 'two HIIT days differ');
}

if (suites.includes('grid')) {
  section('grid');
  const daySets = [['Mon'], ['Mon', 'Thu'], ['Mon', 'Wed', 'Fri'], ['Mon', 'Tue', 'Thu', 'Sat'], ['Mon', 'Tue', 'Wed', 'Fri', 'Sat'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], C.DAYS.slice(), ['Sat', 'Sun']];
  const actSets = [['gym'], ['running'], ['gym', 'running'], ['yoga'], ['hiit'], ['calisthenics', 'pilates'], ['swimming', 'cycling', 'yoga'], ['martial', 'team', 'gym'], [], ['gym', 'running', 'cycling', 'swimming', 'yoga', 'hiit', 'calisthenics', 'pilates', 'martial', 'team']];
  const limitSets = [[], ['knee'], ['back', 'shoulder'], ['wrist', 'nojump'], ['knee', 'back', 'shoulder', 'wrist', 'nojump']];
  let plans = 0, bad = 0;
  const seen = {};
  const fail = (what, s, extra) => { bad++; seen[what] = (seen[what] || 0) + 1; if (seen[what] <= 3) console.log(`  FAIL  ${what}\n          ${JSON.stringify(s)}${extra ? ' :: ' + extra : ''}`); };
  for (const goal of C.OPTIONS.goal.map(o => o[0]))
  for (const level of ['beginner', 'intermediate', 'advanced'])
  for (const equipment of ['none', 'minimal', 'home', 'gym'])
  for (const days of daySets)
  for (const activities of actSets)
  for (const li of [0, 1, 2, 3, 4]) {
    const limits = limitSets[li], duration = ['20-30', '30-45', '45-60', '60-90'][(days.length + li) % 4];
    const intensity = ['low', 'moderate', 'high'][(activities.length + li) % 3], age = ['18-25', '55+', '46-55'][li % 3];
    const s = {goal, level, equipment, days, activities, limits, duration, intensity, age};
    for (const w of [0, 3]) {
      const p = W(s, w); plans++;
      const band = BAND[duration];
      if (p.days.length !== 7) fail('7 days', s);
      for (const d of p.days) {
        const chosen = days.includes(d.day);
        if (chosen !== (d.kind !== 'rest')) fail('chosen days train, others rest', s, d.day);
        if (d.kind === 'training' && (d.minutes < Math.round(band[0] * 0.8) || d.minutes - (d.topup || 0) > band[1] + (goal === 'endurance' ? 30 : 0) || (d.topup || 0) > 20)) fail('minutes in band', s, d.day + ' ' + d.minutes);
        if (!d.title || /undefined|NaN|\bnull\b|\[object/.test(d.title + JSON.stringify(d.blocks)) || !Number.isFinite(d.minutes)) fail('no undefined/NaN', s, JSON.stringify(d.blocks).slice(0, 200));
        for (const it of d.blocks.flatMap(b => b.items || [])) {
          if (FLAGS[it.name] != null) {
            for (const l of limits.concat(limits.includes('knee') ? ['nojump'] : [])) if (FLAGS[it.name].includes(FLAG[l])) fail('limit respected', s, it.name + ' vs ' + l);
            const tier = d.title.startsWith('Bodyweight') ? 0 : TIER[equipment];
            if (TIERS[it.name] > tier && !(it.name.startsWith('Pull-up') && TIER[equipment] >= 2)) fail('equipment respected', s, it.name);
          }
          if (/\b(Squat jump|Box jump|Broad jump|Skater hop|Burpee|High knees|Jump squat)\b/.test(it.name) && (limits.includes('nojump') || limits.includes('knee'))) fail('no jumps', s, it.name);
          if (/^(Mountain climber|Plank shoulder tap|Push-up|Burpee|Bear crawl|Pike push-up)$/.test(it.name) && limits.includes('wrist')) fail('wrist', s, it.name);
          if (/Kettlebell swing|Romanian deadlift|Barbell row|Back squat|Deadlift/i.test(it.name) && limits.includes('back')) fail('back', s, it.name);
        }
      }
      const hard = p.days.filter(isHard);
      if (hard.length > (level === 'beginner' ? 1 : 3)) fail('hard-day cap', s, hard.length);
      const sum = p.summary;
      if (sum.trainingDays + sum.activeDays + sum.restDays + sum.walkDays !== 7) fail('7 = training + active + rest + walk days', s);
      if (sum.minutes !== p.days.reduce((a, d) => a + d.minutes, 0)) fail('minutes add up', s);
    }
  }
  check(bad === 0, `grid: ${plans} plans, ${bad} problems`, JSON.stringify(seen));
  console.log(`  ${plans} plans checked`);
  // hard days apart whenever the chosen days leave room
  const roomy = [['Mon', 'Wed', 'Fri'], ['Mon', 'Tue', 'Thu', 'Sat'], ['Mon', 'Wed', 'Fri', 'Sun'], ['Tue', 'Thu', 'Sat']];
  for (const days of roomy) for (const goal of ['general', 'athletic', 'weightloss', 'endurance']) {
    const p = W({goal, days, activities: ['gym', 'running', 'hiit'], level: 'advanced', intensity: 'high'});
    const hard = p.days.filter(isHard);
    const touching = hard.some((a, i) => hard.slice(i + 1).some(b => adjacent(a.day, b.day)));
    check(!touching, `hard days apart: ${goal} ${days}`, hard.map(d => d.day).join(','));
  }
}

if (suites.includes('who')) {
  section('who');
  const def = W({walks: false});
  eq(W({}).summary.meetsAerobic, true, 'the default example meets the guideline (walks on)');
  // easy run 45 + intervals 45 (6 x 3 min hard counted twice) = 45 + 45 + 18
  eq(def.summary.aerobicMinutes, 108, 'default: 45 easy + 45 intervals + 18 hard minutes');
  eq(def.summary.aerobicParts.map(p => p.day + p.minutes + '+' + p.hard), ['Tue45+0', 'Sat45+18'], 'aerobic parts labelled by day');
  eq(def.summary.strengthDays, 2, 'default: 2 strength days');
  eq(def.summary.meetsAerobic, false, 'default week 1 is under 150');
  const adv = plain(C.advice(C.buildWeek({walks: false}, 0)));
  eq(adv.map(a => a.kind), ['aerobic'], 'default advice: aerobic only');
  check(/3 brisk 20-minute walks on rest days/.test(adv[0].text) && adv[0].fix && adv[0].fix.walks, 'three walks close a 42-minute gap, with a fix', adv[0].text);
  const walked = W({});
  eq(walked.days.filter(d => d.walk).map(d => d.day), ['Wed', 'Fri', 'Sun'], 'walks go on the three rest days');
  eq([walked.summary.aerobicMinutes, walked.summary.meetsAerobic, walked.summary.restDays, walked.summary.walkDays], [168, true, 0, 3], 'with walks: 168 min, three walk days');
  // every day used and short sessions: the plan mends itself with a walk after each session
  const tight = W({goal: 'weightloss', days: C.DAYS.slice(), duration: '20-30', activities: ['gym', 'running']});
  check(tight.summary.meetsAerobic && tight.summary.topup > 0, 'all 7 days, 20-30 min: walks after sessions reach 150', tight.summary.aerobicMinutes);
  check(tight.days.every(d => !d.topup || d.topup <= 20), 'walk after a session is at most 20 min');
  eq(plain(C.advice(tight)).filter(a => a.kind === 'aerobic'), [], 'mended plan: no cardio warning');
  const tightOff = W({goal: 'weightloss', days: C.DAYS.slice(), duration: '20-30', activities: ['gym', 'running'], walks: false});
  check(!tightOff.days.some(d => d.topup), 'walks off: no walks added after sessions');
  const short = W({duration: '20-30', walks: false});
  check(/^3 min/.test(short.days[0].blocks[0].lines[0]), '20-30 min strength: 3-min warm-up', short.days[0].blocks[0].lines[0]);
  check(/circuit|supersets/.test(W({goal: 'weightloss', activities: ['gym'], days: ['Mon', 'Wed', 'Fri']}).days[0].blocks[1].label), 'weight loss strength is a superset or circuit');
  eq(W({walks: true, goal: 'muscle', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], activities: ['gym']}).days.filter(d => d.walk).length, 1, 'walks never exceed the rest days');
  eq(W({walks: false}, 1).summary.aerobicMinutes, 118, 'week 2: 50 + 50 + 18 hard');
  eq(plain(C.normalize({fitnessLevel: 'beginner'})).walks, true, 'old prefs get walks on');
  eq(plain(C.normalize(C.fromQuery(C.toQuery({walks: false})).settings)).walks, false, 'walks off survives a link');
  const run = plain(C.advice(C.buildWeek({activities: ['running'], days: ['Mon', 'Wed', 'Sat']}, 0)));
  check(run.some(a => a.kind === 'strength' && a.fix && a.fix.addActivity === 'calisthenics'), 'running only: suggests calisthenics');
  const one = plain(C.advice(C.buildWeek({activities: ['gym'], days: ['Mon'], goal: 'muscle'}, 0)));
  check(one.some(a => a.kind === 'strength' && a.fix && a.fix.addDay), 'one gym day: suggests another day');
  check(!one.some(a => a.kind === 'aerobic'), 'muscle goal: no cardio nagging');
  eq(plain(C.advice(C.buildWeek({days: []}, 0))), [], 'no days: no advice');
  // 55+ sessions carry balance work; that must not drop them from the cardio count (tester found 0 min)
  const swim = W({walks: false, days: ['Tue', 'Thu', 'Sat', 'Sun'], activities: ['swimming', 'yoga'], duration: '30-45', level: 'beginner', equipment: 'none', intensity: 'low', age: '55+', limits: ['knee', 'nojump']});
  eq(swim.summary.aerobicMinutes, 90, '55+ swimmer: three 30-min swims count');
  eq(swim.unused, [], 'yoga gets a day of its own instead of being left out');
  check(swim.days.some(d => d.activity === 'yoga'), 'yoga is in the week');
  check(!/Cat-cow|Child\u2019s pose|Thread the needle|Bird dog|kneeling/i.test(JSON.stringify(swim.days.map(d => d.blocks)).replace(/Standing cat-cow|standing cat-cow/g, '')), 'knees: nothing on hands and knees');
  const big = W({goal: 'endurance', activities: ['running', 'gym'], days: ['Mon', 'Tue', 'Wed', 'Thu', 'Sat', 'Sun']});
  eq([big.summary.meetsAerobic, big.summary.meetsStrength], [true, true], 'endurance 6 days meets both');
}

if (suites.includes('progress')) {
  section('progress');
  for (const duration of ['20-30', '30-45', '45-60', '60-90']) {
    const m = [0, 1, 2, 3].map(w => C.sessionMinutes(C.normalize({duration}), w));
    const [lo, hi] = BAND[duration];
    check(m[0] === lo && m[1] >= m[0] && m[2] >= m[1] && m[2] <= hi && m[3] < m[0], `session minutes ${duration}: ${m}`);
    check(m[1] / m[0] <= 1.12 && m[2] / m[1] <= 1.12, `≤ ~10% a week ${duration}: ${m}`);
  }
  const ws = plain(C.build({goal: 'muscle', activities: ['gym'], days: ['Mon', 'Wed', 'Fri']}));
  const sets = w => ws[w].days[0].blocks.find(b => b.items && b.label.startsWith('Main')).items[0].dose;
  eq([sets(0), sets(1), sets(2), sets(3)], ['3 × 8–12', '3 × 8–12', '4 × 8–12', '2 × 8–12'], 'main lift sets: build, build, +1, back off');
  check(ws[3].summary.minutes < ws[0].summary.minutes, 'week 4 lighter than week 1');
  check(/Lighter week/.test(JSON.stringify(ws[3].days[0])), 'week 4 says it is lighter');
  const beg = plain(C.build({level: 'beginner', activities: ['running'], days: ['Mon', 'Wed', 'Sat']}));
  const rw = w => beg[w].days.find(d => d.title.includes('run/walk')).blocks[1].lines[0];
  check(/2 min easy jog/.test(rw(0)) && /3 min easy jog/.test(rw(1)) && /4 min easy jog/.test(rw(2)), 'beginner run/walk: 2, 3, 4 min runs', [rw(0), rw(1), rw(2)].join(' | '));
}

if (suites.includes('text')) {
  section('text');
  const ws = C.build({notes: 'Left knee <b>sore</b>', limits: ['knee']});
  const t = C.weekText(ws[0]);
  for (const d of Object.values(C.DAY_NAMES)) check(t.includes(d + ' — '), `week text has ${d}`);
  check(t.includes('Notes: Left knee <b>sore</b>'), 'notes printed verbatim in text');
  check(t.includes('Go easy on: knees'), 'limits printed');
  check(!/undefined|NaN|\[object/.test(C.planText(ws)), 'no undefined in 4-week text');
  eq((C.planText(ws).match(/Training plan — week/g) || []).length, 4, 'download has 4 weeks');
  eq(C.legacyText({days: [{day: 'Monday', type: 'Training', title: 'Legs', details: 'Squat'}, {day: 'Tuesday', title: 'Rest'}, null, 'x']}),
    'Monday - Legs (Training)\nSquat\n\n---\n\nTuesday - Rest\n', 'old AI plan text, missing fields tolerated');
  eq(C.legacyText(null), '', 'legacy null');
  eq(C.legacyText({days: 'nope'}), '', 'legacy junk');
}

if (suites.includes('ics')) {
  section('ics');
  const nm = d => { const x = C.nextMonday(d); return [x.getFullYear(), x.getMonth() + 1, x.getDate()]; };
  eq(nm(new Date(2026, 11, 14)), [2026, 12, 14], 'Monday is itself');
  eq(nm(new Date(2026, 11, 13)), [2026, 12, 14], 'Sunday -> next day');
  eq(nm(new Date(2026, 11, 15, 23, 30)), [2026, 12, 21], 'Tuesday late -> following Monday');
  eq(nm(new Date(2026, 11, 29)), [2027, 1, 4], 'across new year');
  eq(nm(new Date(2028, 1, 29)), [2028, 3, 6], 'leap day');
  eq(nm(new Date(2026, 2, 25)), [2026, 3, 30], 'across the March clock change');
  const ws = C.build({time: 'evening', days: ['Mon', 'Thu', 'Sun'], notes: 'secret'});
  const ics = C.toICS(ws, new Date(2026, 11, 14), '20261213T120000Z');
  check(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'), 'calendar wrapper with CRLF');
  eq((ics.match(/BEGIN:VEVENT/g) || []).length, 12, '3 days x 4 weeks = 12 events');
  check(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75 * 4), 'lines folded');
  check(ics.split('\r\n').every(l => l.length <= 75), 'every line at most 75 chars');
  check(ics.includes('DTSTART:20261214T183000'), 'evening = 18:30 local, first Monday');
  check(ics.includes('DTSTART:20270110T183000'), 'week 4 Sunday');
  check(!ics.includes('secret'), 'notes are not put in the calendar');
  check(!/\n(?<!\r\n)/.test(ics.replace(/\r\n/g, '')), 'no bare LF');
  const allDay = C.toICS(C.build({time: 'flexible', days: ['Sun']}), new Date(2026, 11, 28), 'x');
  check(allDay.includes('DTSTART;VALUE=DATE:20270103') && allDay.includes('DTEND;VALUE=DATE:20270104'), 'any time = all-day events, across new year');
  check(/SUMMARY:[^\r]*\\,|DESCRIPTION:[^\r]*\\,/.test(ics), 'commas escaped');
}

if (suites.includes('link')) {
  section('link');
  const s = {goal: 'endurance', level: 'advanced', days: ['Tue', 'Sat'], activities: ['running', 'martial'], limits: ['knee'], notes: 'private: my knee', swaps: {Sat: 2}, age: '55+', time: 'morning'};
  const q = C.toQuery(s, 2);
  check(!q.includes('private') && !q.includes('notes'), 'notes never in a link', q);
  const back = plain(C.fromQuery(q));
  eq(back.week, 2, 'week round-trips');
  const n1 = plain(C.normalize(s)); n1.notes = '';
  eq(plain(C.normalize(back.settings)), n1, 'settings round-trip');
  eq(plain(C.fromQuery('')), null, 'no query');
  eq(plain(C.fromQuery('?utm_source=x')), null, 'unrelated query ignored');
  const junk = plain(C.fromQuery('?g=%E0%A4%A&d=Mon,Funday&a=none&w=9&sw=Mon999,Tue1'));
  eq(plain(C.normalize(junk.settings)).days, ['Mon'], 'bad day dropped');
  eq(plain(C.normalize(junk.settings)).activities, [], 'a=none -> no activities');
  eq(plain(C.normalize(junk.settings)).goal, 'general', 'undecodable value ignored');
  eq(junk.week, 0, 'out-of-range week -> 1');
  eq(plain(C.normalize(junk.settings)).swaps, {Tue: 1}, 'bad swap dropped');
  eq(plain(C.normalize(C.fromQuery('?d=none').settings)).days, [], 'd=none -> no days');
  eq(C.toQuery({}, 0), '?d=Mon,Tue,Thu,Sat&a=gym,running', 'default link is short');
}

if (suites.includes('history')) {
  section('history');
  const old = [{id: 1765600000000, date: '12/13/2026', goal: 'weight loss', days: 5, plan: {days: [{day: 'Monday', type: 'Training', title: '<img src=x onerror=alert(1)>', details: 'x'}]}},
    {id: 2, date: '1/1/2026', goal: '<script>', days: 'x', plan: null}, null, 'junk', 7];
  const h = plain(C.migrateHistory(old));
  eq(h.length, 2, 'two usable entries');
  eq(h[0].name, 'Weight loss (older AI plan)', 'old entry named from its goal');
  check(Array.isArray(h[0].legacy.days) && h[0].days === 5, 'old plan kept');
  eq(h[1].name, 'General fitness (older AI plan)', 'unknown goal is not echoed');
  eq(h[1].legacy, {days: []}, 'missing plan -> empty');
  eq(plain(C.migrateHistory('nope')), [], 'not an array');
  const neu = plain(C.migrateHistory([{id: 3, date: '2026-12-13', name: 'Endurance · 3 days', settings: {goal: 'endurance', days: ['Mon'], activities: ['running']}}]));
  eq([neu[0].settings.goal, neu[0].settings.days], ['endurance', ['Mon']], 'new entry keeps settings');
}

if (suites.includes('browser')) {
  section('browser');
  let chromium = null;
  try { ({chromium} = (await import('module')).createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  skipped: playwright not installed'); }
  if (chromium) {
    const b = await chromium.launch(), errs = [], outside = [];
    const ctx = await b.newContext({viewport: {width: 390, height: 844}});
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.host !== 'test.local') { outside.push(u.href); return r.abort(); }
      if (u.pathname.endsWith('sports_plan_generator.html')) return r.fulfill({contentType: 'text/html', body: html});
      return r.fulfill({status: 404, body: ''});
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
    const URL_ = 'http://test.local/tools/sports_plan_generator.html';
    await p.goto(URL_);
    await p.evaluate(() => {
      localStorage.setItem('sportsPlanPrefs', JSON.stringify({fitnessLevel: 'advanced', goal: 'weight loss', age: '55+', equipment: 'no equipment (bodyweight only)', duration: '20-30 minutes',
        timePreference: 'morning (6-9am)', intensity: 'low', activities: ['running', 'martial arts'], days: ['Mon', 'Wed', 'Fri'], notes: 'Recovering from knee injury'}));
      localStorage.setItem('sportsPlanHistory', JSON.stringify([{id: 1, date: '12/13/2026', goal: 'muscle building', days: 4, plan: {days: [{day: 'Monday', type: 'Training', title: '<img src=x onerror="window.pwned=1">Legs', details: '**Squat** 3x8'}]}}]));
    });
    await p.reload();
    const got = await p.evaluate(() => ({goal: document.querySelector('#goal [aria-checked=true]').dataset.v, level: document.getElementById('level').value,
      days: [...document.querySelectorAll('#days [aria-pressed=true]')].map(b => b.dataset.v), knee: document.querySelector('#limits [data-v=knee]').getAttribute('aria-pressed'),
      saved: document.querySelectorAll('#savedList li').length, mon: document.querySelector('#day-Mon').textContent}));
    eq([got.goal, got.level, got.days, got.knee, got.saved], ['weightloss', 'advanced', ['Mon', 'Wed', 'Fri'], 'true', 1], 'old saved settings load into the controls');
    await p.click('#savedList .open');
    const leg = await p.evaluate(() => ({t: document.querySelector('.legacy').textContent, pwned: !!window.pwned}));
    check(leg.t.includes('<img src=x') && !leg.pwned, 'old AI plan shown as text, never as HTML');
    await p.click('.banner button');
    await p.click('#day-Mon .swap');
    check(await p.textContent('#day-Mon') !== got.mon, 'swap changes the day');
    await p.keyboard.press('Control+z');
    eq(await p.textContent('#day-Mon'), got.mon, 'Ctrl+Z restores it');
    await p.click('#days [data-v=Mon]');
    await p.waitForTimeout(50);
    eq(await p.evaluate(() => JSON.parse(localStorage.getItem('sportsPlanPrefs')).days), ['Wed', 'Fri'], 'a change is saved');
    eq(outside, [], 'no request leaves the page');
    eq(errs, [], 'no console errors');
    await b.close();
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
