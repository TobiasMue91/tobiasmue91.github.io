#!/usr/bin/env node
// Test suite for games/contents_may_vary.html.
//
// The page is an anthology: a shell, a kit, and one box after another, each a whole incremental
// game with its rules in a <script type="text/x-core" data-world="<id>"> block that has no DOM.
// This suite holds every box to the promises it makes the shell (the contract, saves that survive a
// round trip, a pace between half an hour and an hour and a half for a person), holds the shell to
// the promises it makes players (boxes only ever append, so no save loses its place), and keeps the
// whole file inside its budget. Each box can add a suite of its own, named after its id.
//
//   node test/contents_may_vary.mjs                         # everything but the browser
//   node test/contents_may_vary.mjs registry contract       # named suites only
//   node test/contents_may_vary.mjs pacing --world=starter --report
//   node test/contents_may_vary.mjs browser                 # needs Playwright's Chromium
//   node test/contents_may_vary.mjs --page=old.html
//
// Suites: registry, budget, contract, saves, pacing, starter, lawn, clew, flurry, warren, guests, jetty, panes, offer, china, browser, perf.

import {readFileSync, existsSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const args = process.argv.slice(2);
const opt = k => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : null; };
const PAGE = opt('page') || join(ROOT, 'games', 'contents_may_vary.html');
const ONLY = opt('world');
const REPORT = args.includes('--report');
const ALL = ['registry', 'budget', 'contract', 'saves', 'pacing', 'starter', 'lawn', 'clew', 'flurry', 'warren', 'guests', 'jetty', 'panes', 'offer', 'china'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

/* Boxes that have shipped, in play order. Saves refer to boxes by id and the page plays them in
   file order, so this list may only ever grow at the end. Append a box's id here when it ships.
   (Once, on 2026-11-06, the owner had the shipped boxes reordered, Tilt first; it was
   starter, lawn, clew, flurry, warren, guests, jetty. The 'browser' suite plays a save from before it. And once more, on
   2026-11-13, Here Be Rabbits went from third to last.) */
const SHIPPED = ['clew', 'flurry', 'jetty', 'guests', 'starter', 'lawn', 'warren', 'panes', 'offer', 'china'];
// the budget: what one box and the shell may weigh, unminified, in bytes
const BOX_MAX = 130 * 1024, BOX_AIM = 100 * 1024, SHELL_MAX = 96 * 1024;
// boxes the owner gave more room, by name (CONTENTS_MAY_VARY.md, rule 2); Infinity: no limit at all
const BOX_CAP = { jetty: 350 * 1024, guests: 260 * 1024, warren: 340 * 1024, starter: 230 * 1024, lawn: Infinity, clew: 300 * 1024, flurry: 230 * 1024, china: Infinity };
// a person's pace, in minutes, for every box: the eager bot may not finish sooner, the casual one not later
const PACE = { eager: 30, casual: 90 };

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);
const min = s => (s / 60).toFixed(1) + ' min';

const HTML = readFileSync(PAGE, 'utf8');
const kitSrc = (HTML.match(/<script id="core-kit">([\s\S]*?)<\/script>/) || [])[1];
const marker = HTML.indexOf('<!-- ═══════════════════════════════ WORLDS');
const worlds = [...HTML.matchAll(/<template data-world="([^"]+)"([^>]*)>/g)].map(m => {
  const id = m[1], attrs = m[2], start = m.index, end = HTML.indexOf('</template>', start) + 11;
  const coreM = HTML.match(new RegExp(`<script type="text/x-core" data-world="${id}">([\\s\\S]*?)</script>`));
  const at = k => (attrs.match(new RegExp(`data-${k}="([^"]*)"`)) || [])[1];
  return { id, draft: /data-draft/.test(attrs), title: at('title'), handling: at('handling'), tpl: HTML.slice(start, end), core: coreM ? coreM[1] : null };
}).filter(w => !ONLY || w.id === ONLY);
if (!kitSrc) { console.log('no <script id="core-kit"> in ' + PAGE); process.exit(1); }

// every box's core runs in a context of its own, with the kit
function load(w) {
  const ctx = vm.createContext({});
  vm.runInContext(kitSrc + '\n' + w.core + '\nthis.CORE = CORE; this.KIT = KIT;', ctx, { filename: w.id + '.core.js' });
  return { CORE: ctx.CORE, KIT: ctx.KIT };
}

/* ---------------- registry ---------------- */
if (suites.includes('registry')) {
  section('registry');
  const ids = [...HTML.matchAll(/<template data-world="([^"]+)"/g)].map(m => m[1]);
  check(new Set(ids).size === ids.length, 'every box has its own id', ids.join(', '));
  check(SHIPPED.every((id, i) => ids[i] === id), `the shipped boxes keep their ids and their order (${SHIPPED.join(', ')})`, `page has ${ids.join(', ')}`);
  check(marker > 0 && worlds.every(w => HTML.indexOf(`data-world="${w.id}"`) > marker), 'every box comes after the WORLDS marker');
  const firstDraft = ids.findIndex(id => worlds.find(w => w.id === id && w.draft));
  check(firstDraft < 0 || ids.slice(firstDraft).every(id => worlds.find(w => w.id === id).draft), 'drafts come after every box in the stack');
  check(SHIPPED.every(id => !worlds.find(w => w.id === id).draft), 'no shipped box is a draft');
  for (const w of worlds) {
    check(!!w.core, `${w.id}: has a <script type="text/x-core"> block`);
    check(!!w.title && !!w.handling, `${w.id}: has a title and a handling note for its box`, `title=${w.title} handling=${w.handling}`);
    check(/data-part="souvenir"/.test(w.tpl), `${w.id}: has a souvenir for the shelf`);
    check(/K\.world\(/.test(w.tpl) && /K\.complete\(/.test(w.tpl), `${w.id}: registers with K.world and ends with K.complete`);
    check(!/localStorage|sessionStorage/.test(w.tpl + w.core), `${w.id}: keeps its state through the shell, not in storage of its own`);
    check(!/Math\.random/.test(w.core), `${w.id}: its core never calls Math.random (the state carries its own PRNG)`);
  }
}

/* ---------------- budget ---------------- */
if (suites.includes('budget')) {
  section('budget');
  const kb = n => (n / 1024).toFixed(1) + ' KB';
  // without the font rules util/fonts.py wrote in: Google's stylesheet brought the same bytes, and was never counted
  const shell = Buffer.byteLength(HTML.slice(0, marker).replace(/<style data-fonts="[^"]*">[^<]*<\/style>/, ''));
  check(shell <= SHELL_MAX, `the shell and kit weigh ${kb(shell)} (at most ${kb(SHELL_MAX)})`);
  for (const w of worlds) {
    const n = Buffer.byteLength(w.tpl) + Buffer.byteLength(w.core || '');
    const cap = BOX_CAP[w.id] || BOX_MAX;
    check(n <= cap, `${w.id}: weighs ${kb(n)} (at most ${kb(cap)})`);
    if (n > BOX_AIM) console.log(`  note  ${w.id} is over the ${kb(BOX_AIM)} a box should aim for`);
  }
}

/* ---------------- contract ---------------- */
if (suites.includes('contract')) {
  section('contract');
  for (const w of worlds) {
    let L; try { L = load(w); } catch (e) { fail(`${w.id}: its core runs in Node`, e.message); continue; }
    const { CORE } = L;
    check(Number.isInteger(CORE.version) && CORE.version >= 1, `${w.id}: has an integer version`);
    for (const f of ['init', 'step', 'act', 'done', 'progress', 'milestones']) check(typeof CORE[f] === 'function', `${w.id}: has ${f}()`);
    check(CORE.bots && typeof CORE.bots.eager === 'function' && typeof CORE.bots.casual === 'function', `${w.id}: has an eager and a casual bot`);
    const S = CORE.init(1);
    check(!CORE.done(S) && CORE.progress(S) >= 0 && CORE.progress(S) < .05, `${w.id}: a fresh state is not done and has made no progress`);
    check(JSON.stringify(CORE.init(7)) === JSON.stringify(CORE.init(7)), `${w.id}: the same seed gives the same start`);
    check(CORE.act(S, 'no-such-thing') === false || CORE.act(S, 'no-such-thing') == null, `${w.id}: an unknown action does nothing`);
    // stickers: five per shipped box, [id, name, what earns it, a pure test on the state], none earned at the start
    if (!SHIPPED.includes(w.id)) continue;
    const F = CORE.feats || [];
    check(F.length === 5 && new Set(F.map(f => f[0])).size === 5, `${w.id}: has five stickers with their own ids`, F.map(f => f[0]).join(', '));
    check(F.every(f => /^[a-z]+$/.test(f[0]) && f[1] && f[2] && typeof f[3] === 'function'), `${w.id}: every sticker has an id, a name, a description and a test`);
    let threw = null; const got = F.filter(f => { try { return f[3](CORE.init(3)) === true; } catch (e) { threw = e.message; return false; } });
    check(!threw && !got.length, `${w.id}: no sticker is earned in a fresh state, and none throws`, threw || got.map(f => f[0]).join(', '));
  }
}

/* ---------------- novice ----------------
   The eager and casual bots earn faster than a person playing a box for the first time, so a steep start hides from them (the
   owner played four nights of Unwelcome Guests and could afford one pipe when the bots bought five). A box may bring a third
   bot, bots.novice: slow, unsure, often off target. Its first ten minutes must bring something new within two minutes and at
   least six new things in all (the milestones the pacing suite reads). */
if (suites.includes('pacing') || suites.includes('novice')) {
  section('novice');
  for (const w of worlds.filter(w => !w.draft)) {
    const { CORE, KIT } = load(w); if (!CORE.bots.novice) continue;
    for (const seed of [1, 2, 3]) {
      const S = CORE.init(seed), m = { seed: seed * 31 + 7 }; let t = 0, first = null, n = 0, ms = CORE.milestones(S);
      while (t < 600) { CORE.bots.novice(S, m, .1); CORE.step(S, .1); S.ev.length = 0; t += .1; const k = CORE.milestones(S); if (k !== ms) { ms = k; n++; if (first == null) first = t; } }
      if (REPORT) console.log(`  ${w.id} novice, seed ${seed}: first new thing at ${first == null ? '-' : first.toFixed(0) + ' s'}, ${n} in ten minutes`);
      check(first != null && first <= 120, `${w.id}: a newcomer has something new within two minutes (seed ${seed}: ${first == null ? 'never' : first.toFixed(0) + ' s'})`);
      check(n >= 6, `${w.id}: a newcomer has at least six new things in ten minutes (seed ${seed}: ${n})`);
    }
  }
}

/* ---------------- saves ---------------- */
if (suites.includes('saves')) {
  section('saves');
  const clean = (o, path = '') => {
    if (typeof o === 'number' && !isFinite(o)) return path + ' is ' + o;
    if (typeof o === 'function') return path + ' is a function';
    if (o && typeof o === 'object') for (const k in o) { const r = clean(o[k], path + '.' + k); if (r) return r; }
    return null;
  };
  for (const w of worlds) {
    const { CORE, KIT } = load(w);
    for (const at of [3, 15, 40]) {
      const r = KIT.simulate(CORE, 'eager', { minutes: at, seed: 3 });
      const bad = clean(r.S);
      check(!bad, `${w.id}: after ${at} min the state is plain data`, bad);
      const json = JSON.stringify(r.S);
      check(json.length < 100 * 1024, `${w.id}: after ${at} min the save is ${(json.length / 1024).toFixed(1)} KB`);
      // a saved and loaded state goes on exactly like the one that never left
      const copy = JSON.parse(json);
      for (let k = 0; k < 600; k++) { CORE.step(r.S, .1); CORE.step(copy, .1); }
      check(JSON.stringify(r.S) === JSON.stringify(copy), `${w.id}: after ${at} min a saved and loaded state carries on identically for a minute`);
      // the shell may hand back a long absence in one go
      const away = JSON.parse(json); let ok = true;
      try { CORE.step(away, 600); } catch (e) { ok = false; }
      check(ok && !clean(away), `${w.id}: ten minutes away in a single step leave a valid state`);
    }
  }
}

/* ---------------- pacing ---------------- */
if (suites.includes('pacing')) {
  section('pacing');
  for (const w of worlds) {
    const { CORE, KIT } = load(w);
    const aim = Object.assign({}, PACE, CORE.pace || {});
    for (const bot of ['eager', 'casual']) {
      const runs = [1, 2, 3].map(seed => KIT.simulate(CORE, bot, { seed, minutes: 150, every: 30 }));
      const t = runs.map(r => r.minutes), gap = Math.max(...runs.map(r => r.gap));
      console.log(`  ${w.id} ${bot}: ${t.map(x => x.toFixed(1)).join(', ')} min; longest wait for something new ${min(gap)}`);
      check(runs.every(r => r.done), `${w.id}: the ${bot} bot opens the box within 150 minutes`);
      if (bot === 'eager') check(Math.min(...t) >= aim.eager, `${w.id}: the eager bot takes at least ${aim.eager} min`, t.join(', '));
      else check(Math.max(...t) <= aim.casual, `${w.id}: the casual bot takes at most ${aim.casual} min`, t.join(', '));
      const gapMax = (aim.gap || 5) * (bot === 'casual' ? 1.6 : 1);
      check(gap <= gapMax * 60, `${w.id}: the ${bot} bot never waits more than ${gapMax.toFixed(1)} min for something new`, min(gap));
      const first = Math.min(...runs.map(r => r.marks.length ? r.marks[0][0] : 1e9));
      check(first <= 60, `${w.id}: something can be bought or unlocked within the first minute (${first.toFixed(0)} s)`);
      for (const r of runs) {
        const ps = r.samples.map(s => s.p);
        const dips = ps.filter((p, i) => i && p < ps[i - 1] - .02).length;
        check(dips === 0, `${w.id}: progress never goes backwards for the ${bot} bot`, ps.map(p => p.toFixed(2)).join(' '));
        check(CORE.progress(r.S) >= .99, `${w.id}: progress reaches the end with the box`);
      }
      // a whole game earns some of the box's stickers but never all of them: the rest want a purpose
      if (CORE.feats && SHIPPED.includes(w.id)) {
        const n = runs.map(r => CORE.feats.filter(f => f[3](r.S)).length);
        check(n.every(k => k >= 1 && k <= 4), `${w.id}: the ${bot} bot earns between one and four stickers in a whole game`, n.join(', '));
      }
      if (REPORT) for (const r of runs.slice(0, 1)) console.log('   ', r.marks.map(([s, m]) => (s / 60).toFixed(1)).join(' '));
    }
  }
}

/* ---------------- starter ---------------- */
const starter = worlds.find(w => w.id === 'starter');
if (suites.includes('starter') && starter) {
  section('starter');
  const { CORE, KIT } = load(starter);
  const S0 = () => CORE.init(5);
  const at = (S, p) => { const j = S.jars[0]; j.t = p * CORE.rise(S, j); };
  {
    // going back to the house from the shelf after the end: the cellar again, every card for sale, the Last Loaf once more
    const S = S0(); S.$ = 1e9; S.act = 3; S.proof = 1; CORE.act(S, 'buy', 'last'); CORE.step(S, .2); for (let k = 2; k <= 5; k++) CORE.act(S, 'finale', k);
    check(CORE.done(S), 'the Last Loaf, scored, baked, sliced and opened, is done');
    const R = CORE.revisit(JSON.parse(JSON.stringify(S)));
    check(!CORE.done(R) && R.act === 3 && CORE.can(R, CORE.byId.last), 'revisit puts her back in the cellar, ready, with the Last Loaf for sale again');
    CORE.act(R, 'buy', 'last'); CORE.step(R, .2); for (let k = 2; k <= 5; k++) CORE.act(R, 'finale', k);
    check(CORE.done(R), 'and the ending can be played again from there');
  }
  {
    const S = S0(); at(S, CORE.P.early * .9);
    check(!CORE.act(S, 'tap', 0) && S.$ === 0, 'a tap before she has risen does nothing and earns nothing');
    at(S, 1.1); CORE.act(S, 'tap', 0); const perfect = S.$;
    const S2 = S0(); at(S2, 1.9); CORE.act(S2, 'tap', 0);
    check(perfect > S2.$ * 1.5, `a tap at the peak pays well over a late one (${perfect.toFixed(3)} against ${S2.$.toFixed(3)})`);
    check(S.streak === 1 && S2.streak === 0, 'a perfect tap starts a streak and a late one does not');
    S.streak = 8; at(S, 1.8); CORE.act(S, 'tap', 0);
    check(S.streak === 4, 'a tap off the peak halves the streak');
  }
  {
    const S = S0(); S.lv.appr = 3; S.streak = 5; let worst = 0, best = 0;
    for (let k = 0; k < 4000; k++) { CORE.step(S, .1); for (const e of S.ev) if (e.k === 'bake' && e.who === 'appr') { best = Math.max(best, e.q); worst = Math.max(worst, e.perfect ? 1 : 0); } S.ev.length = 0; }
    check(best > 0 && best < 1 && !worst, `the apprentice bakes, never at the peak (best ${best.toFixed(2)})`);
    check(S.streak === 5, 'the apprentice leaves the player’s streak alone');
  }
  {
    // automation cannot replace the player: a fully built act 1 left alone earns well under the eager bot
    const r = KIT.simulate(CORE, 'eager', { minutes: 7.5, seed: 2 });
    const a = JSON.parse(JSON.stringify(r.S)), b = JSON.parse(JSON.stringify(r.S));
    a.lv.appr = b.lv.appr = 3; const a0 = a.earned, b0 = b.earned;
    for (let k = 0; k < 1800; k++) CORE.step(a, .1);
    const m = { seed: 9 }; for (let k = 0; k < 1800; k++) { CORE.bots.eager(b, m, .1); CORE.step(b, .1); }
    const alone = a.earned - a0, played = b.earned - b0;
    check(alone < played * .75, `a kitchen left to the apprentice earns ${(100 * alone / played).toFixed(0)}% of one that is played (under 75%)`);
  }
  {
    const r = KIT.simulate(CORE, 'eager', { minutes: 26, seed: 4 }); const S = r.S;
    check(S.act === 3, 'the eager bot is downstairs with Mother by minute 26');
    {
      // patience is the cellar's decision: the eager hand that lets bulges ripen beats the same hand punching on sight,
      // and the hand that takes every shortcut is slowest of the three
      const T = (bot, seed) => KIT.simulate(CORE, bot, { seed }).minutes, e = T('eager', 2), st = T('stubborn', 2), im = T('impatient', 2);
      check(st > e * 1.05 && im > st, `letting bulges ripen pays: eager ${e.toFixed(1)}, stubborn ${st.toFixed(1)}, impatient ${im.toFixed(1)} min`);
      const r2 = KIT.simulate(CORE, 'eager', { seed: 2 });
      check(r2.S.ripes > 200 && CORE.feats.find(f => f[0] === 'ripe')[3](r2.S), `the eager hand punches ${r2.S.ripes} bulges ripe and earns Golden`);
    }
    {
      // a ripe bulge pays more than a fresh one: waiting is a choice, and beams make room for it
      const a = { age: CORE.P.bulgeGrow }, b = { age: CORE.P.bulgeGrow + 2 };
      check(CORE.ripe(S, b) > CORE.ripe(S, a) * 1.4, 'a bulge left to ripen two seconds pays at least 40% more');
    }
    {
      // the end of the cellar is played, not waited for: money alone never opens the Last Loaf, and a
      // kitchen left to its rolling pins proves far slower than one whose cook punches her down
      const T = JSON.parse(JSON.stringify(S)); T.$ = 1e12;
      check(!CORE.act(T, 'buy', 'last') && T.act === 3, 'a trillion dollars does not buy the Last Loaf before she has risen');
      const idle = JSON.parse(JSON.stringify(r.S)), busy = JSON.parse(JSON.stringify(r.S)), m = { seed: 4 };
      for (const X of [idle, busy]) Object.assign(X.lv, { heave: 3, beams: 3 });
      for (let k = 0; k < 1800; k++) { CORE.step(idle, .1); const $ = busy.$; busy.$ = 0; CORE.bots.eager(busy, m, .1); busy.$ += $; CORE.step(busy, .1); idle.ev.length = busy.ev.length = 0; }
      const gain = X => X.proof - r.S.proof;
      check(gain(idle) === 0 && gain(busy) > .1, `left alone she does not prove at all; punched, ${(100 * gain(busy)).toFixed(0)}% in three minutes`);
      {
        // version 2 had baskets, a baker, rolling pins and a liveliness: a save from then is paid back what they cost
        const v2 = JSON.parse(JSON.stringify(r.S)); Object.assign(v2.lv, { basket: 2, baker: 1, pin: 1 }); v2.vigor = 2.5; v2.baker = 1; v2.pin = .4; delete v2.ripes;
        const $0 = v2.$, M = CORE.migrate(v2, 2);
        check(Math.abs(M.$ - $0 - (450 + 450 * 3.5 + 1500 + 5e5)) < 1e-6 && !('basket' in M.lv) && !('pin' in M.lv) && !('vigor' in M) && M.ripes === 0 && CORE.UP.every(u => M.lv[u.id] >= 0),
          'a version 2 save gets back what its baskets, baker and rolling pins cost, and loses her liveliness');
        CORE.step(M, 5); check(Number.isFinite(M.$) && Number.isFinite(M.proof), 'and plays on');
      }
      {
        // an ordinary heave pushes her through one place after another: never more than heaveCap at once outside a great
        // heave, and a mix of ages rather than one crowd that ripens together
        const H = JSON.parse(JSON.stringify(r.S)); H.lv.heave = 3; H.great = 3; let most = 0, mixed = 0, n = 0;
        for (let k = 0; k < 3000; k++) { CORE.step(H, .1); H.ev.length = 0; most = Math.max(most, H.bulges.length); if (H.bulges.length >= 3) { n++; const a = H.bulges.map(b => b.age); if (Math.max(...a) - Math.min(...a) > 1.5) mixed++; } }
        check(most <= CORE.P.heaveCap && n && mixed / n > .6, `outside a great heave at most ${CORE.P.heaveCap} bulges at once (saw ${most}), and their ages differ (${(100 * mixed / n).toFixed(0)}% of crowded moments)`);
        const v3 = JSON.parse(JSON.stringify(r.S)); delete v3.push; delete v3.pushT; const M3 = CORE.migrate(v3, 3); M3.heave = 0; CORE.step(M3, 6);
        check(M3.push >= 0 && M3.bulges.length > 0 && Number.isFinite(M3.proof), 'a version 3 save plays on in version 4, and she heaves');
      }
      const G = JSON.parse(JSON.stringify(r.S)); G.bulges = []; G.heave = 99; G.proof = .25; G.great = 0; CORE.step(G, .1);
      check(G.bulges.length === CORE.SLOTS && G.great === 1, 'a quarter risen, she heaves through every place at once');
      const old = JSON.parse(JSON.stringify(r.S)); delete old.proof; delete old.great; old.earned = 2e6; old.note = 8;
      const M = CORE.migrate(old, 1);
      check(M.proof > .3 && M.proof < .95 && M.note === 9 && CORE.NOTES[M.note - 1][0] === 'ALL OF IT', `a save from when the Last Loaf cost ten million keeps its place (${(100 * M.proof).toFixed(0)}% risen)`);
    }
    S.$ = 1e12; S.proof = 1; check(CORE.act(S, 'buy', 'last') && S.act === 4, 'the Last Loaf ends the bakery');
    CORE.step(S, .1);
    check(S.finale === 1, 'once bought, she rises by herself');
    check(!CORE.act(S, 'finale', 3) && S.finale === 1, 'the end cannot be skipped ahead');
    for (const k of [2, 3, 4, 5]) CORE.act(S, 'finale', k);
    check(CORE.done(S) && CORE.progress(S) >= .99, 'scored, baked, sliced and opened, the box is done');
  }
  {
    const S = S0(); S.act = 2; S.bench.push({ v: 1, age: 0, pat: 0 });
    check(CORE.scoreQ(S, 0) === 1 && CORE.scoreQ(S, CORE.tol(S)) === 0, 'a perfect score is worth everything and a score a whole tolerance off is worth nothing');
    const before = S.$; CORE.act(S, 'score', 0, 0);
    check(Math.abs(S.$ - before - CORE.scoreMax(S)) < 1e-9, 'a perfect score multiplies the loaf by the pattern’s maximum');
    S.bench.push({ v: 1, age: 0, pat: 0 }); S.lv.pattern = 2; const b2 = S.$; CORE.act(S, 'score', 0, 0);
    check(Math.abs(S.$ - b2 - CORE.scoreMax(S, 0)) < 1e-9, 'a loaf shaped before a new pattern is paid by the pattern it was given');
    S.bench.push({ v: 1, age: 0, pat: 0 }); CORE.step(S, CORE.benchWait(S) - .5);
    check(S.bench.length === 1, 'a loaf waits on the bench for you'); CORE.step(S, 1);
    check(S.bench.length === 0, 'and goes into the oven as it is when nobody scores it');
    check(!CORE.act(S, 'name', 0, 'Bob') && S.jars[0].name === 'Mother', 'Mother keeps her name');
  }
}

/* ---------------- lawn ---------------- */
const lawn = worlds.find(w => w.id === 'lawn');
if (suites.includes('lawn') && lawn) {
  section('lawn');
  const { CORE, KIT } = load(lawn);
  const drive = (S, x, y, sec) => { CORE.act(S, 'go', x, y); for (let t = 0; t < sec; t += .1) CORE.step(S, .1); };
  {
    // a full grass box stops the cutting; tipping it in the bin pays
    const S = CORE.init(3); S.lv.deck = 3;
    drive(S, 15.5, 14, 6); drive(S, 16.5, 5, 6); drive(S, 17.5, 14, 6); drive(S, 18.5, 5, 6); drive(S, 13.2, 5.2, 3); drive(S, 13.2, 14, 6);
    check(S.bag >= CORE.cap(S) - 1 && S.$ === 0, `mowing fills the grass box and pays nothing yet (${S.bag.toFixed(1)} of ${CORE.cap(S)})`);
    S.bag = CORE.cap(S); const before = S.h.slice(); drive(S, 13.2, 14, 6);
    check(S.h.every((h, i) => h === before[i] || h > before[i]), 'with the box full the mower cuts nothing');
    drive(S, 20.5, 12.5, 8); drive(S, 20.6, 13.4, 2);
    check(S.$ > 0 && S.bag === 0, `the compost bin empties the box and pays (${S.$.toFixed(2)})`);
  }
  {
    // a lawn stays cut until it is finished, then grows back, and the owner pays once
    const S = CORE.init(4); S.lv.mulch = 1; const L = CORE.layout('street', 0), cells = L.reg[1];
    for (const i of cells.slice(0, cells.length >> 1)) S.h[i] = CORE.P.cutTo;
    CORE.step(S, 30);
    check(cells.slice(0, cells.length >> 1).every(i => S.h[i] === CORE.P.cutTo), 'half a lawn stays cut while the rest waits');
    for (const i of cells) S.h[i] = CORE.P.cutTo; S.ev.length = 0; CORE.step(S, 1);
    const jobs = S.ev.filter(e => e.k === 'job' && e.g === 1).length; CORE.step(S, 3);
    check(jobs === 1 && S.ev.filter(e => e.k === 'job').length === 1, 'a finished lawn pays its owner once');
    CORE.step(S, CORE.growT(S) + 1);
    check(cells.every(i => S.h[i] >= CORE.top(S) * .95), 'and then it grows back in full');
  }
  {
    // the judges: nothing for an unmown show lawn, more for straight stripes than for a ragged mow
    const S = CORE.init(5); S.act = 3; S.lv.show1 = 1; S.lv.ride = 1; S.lv.mulch = 1;
    CORE.act(S, 'buy', 'show1'); // already owned: refused
    const mk = straight => { const T = JSON.parse(JSON.stringify(S)); T.site = 'green'; T.tier = 1; const L = CORE.layout('green', 1); T.h = new Array(L.W * L.H).fill(0); T.d = new Array(L.W * L.H).fill(0); T.gw = [0, 0, 0, 0];
      for (let i = 0; i < L.K.length; i++) if (L.K[i] === 1) { const x = i % L.W, y = (i / L.W) | 0; T.h[i] = CORE.P.cutTo; T.d[i] = straight ? (x >> 1) % 2 + 1 : (x + y) % 4 + 1; } T.m = { x: 20, y: 2, a: 0, go: 0 }; return T; };
    const A = mk(true), B = mk(false), C = mk(true); for (let i = 0; i < C.h.length; i++) if (C.h[i] === CORE.P.cutTo) C.h[i] = 1000;
    check(!CORE.canJudge(C), 'the judges will not come out to a lawn nobody has mown');
    CORE.act(A, 'judge'); CORE.act(B, 'judge');
    check(A.gold === 1 && A.$ > B.$ * 2, `straight stripes win gold and pay well over a ragged mow (${A.$.toFixed(0)} against ${B.$.toFixed(0)})`);
    check(!CORE.act(A, 'judge'), 'the judges do not come straight back');
  }
  {
    // each show is judged once and wants one thing of its own (towards the table at the Village Show); a lawn striped
    // the wrong way wins nothing, driving over short grass lays it the other way, gold opens the next show at once
    // and the judges do not come back; each show is a good deal bigger than the one before
    const S = CORE.init(12); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.lv.ride = 1; S.$ = 0;
    const L = CORE.layout('green', 1), s = L.show, mow = (dir, edge) => { for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { const i = y * L.W + x, ring = edge && (x === s.x0 || x === s.x1 || y === s.y0 || y === s.y1);
      S.h[i] = CORE.P.cutTo; S.d[i] = ring ? (y === s.y0 || y === s.y1 ? 3 : 1) : dir === 'along' ? (x >> 1) % 2 + 1 : (y >> 1) % 2 + 3; } S.gw[0] = 0; S.judgeCd = 0; S.pest = null; S.pestT = 999; };
    check(S.wish === CORE.SHOWS[0].wish && CORE.WISH[S.wish].k === 'along', 'the Village Show wants stripes towards the judges’ table');
    mow('across'); const wrong = CORE.showScore(S);
    check(CORE.medal(S, wrong.score) === 0, `stripes the other way win nothing (${wrong.score.toFixed(2)})`);
    S.m.x = s.x0 + 3.5; S.m.y = s.y0 + .5; CORE.act(S, 'go', s.x0 + 3.5, s.y1 + .5); for (let t = 0; t < 8; t += .1) CORE.step(S, .1);
    const col = [...Array(s.y1 - s.y0 + 1)].map((_, k) => S.d[(s.y0 + k) * L.W + s.x0 + 3] & 7);
    check(col.every(d => d === 1), 'driving up a short lawn lays its grass the way the mower goes', col.join(''));
    mow('across'); const h0 = S.h.slice(); CORE.act(S, 'judge'); CORE.step(S, 3);
    check(S.gold === 0 && S.wish === CORE.SHOWS[0].wish && S.gw[0] === 0 && S.h.every((h, i) => h === h0[i]), 'a lawn that missed stays as it is, to be put right for the same wish');
    S.judgeCd = 0; mow('along'); CORE.act(S, 'judge');
    check(S.gold === 1 && !CORE.canJudge(S) && CORE.can(S, CORE.byId.show2) && CORE.price(S, CORE.byId.show2) === 0, 'gold wins the show, the judges do not come back, and the County Show is open, free');
    const areas = CORE.SHOWS.map(q => q.w * q.h);
    check(areas.every((a, k) => !k || a > areas[k - 1] * 1.3), 'each show is a good deal bigger than the one before', areas.join(' < '));
    S.$ = 1e12; CORE.act(S, 'buy', 'show2'); check(S.tier === 2 && S.wish === CORE.SHOWS[1].wish && CORE.WISH[S.wish].across, 'the County Show wants its own wish: along the table');
    S.tier = 1; { const T0 = CORE.init(12); T0.act = 2; T0.$ = 1e9; CORE.act(T0, 'buy', 'show1'); S.h = T0.h; S.d = T0.d; }   /* back on the village lawn for the edge */
    S.wish = 2; mow('along'); const bare = CORE.showScore(S); mow('along', true); const edged = CORE.showScore(S);
    check(bare.edge < .6 && edged.edge > bare.edge + .3, `asked for a lap round the edge, the stripes alone are not enough (edge ${bare.edge.toFixed(2)} → ${edged.edge.toFixed(2)})`);
  }
  {
    // a save from before the shows were five (version 2: the cup final was the fourth) carries on at the cup final
    const S = CORE.init(14); S.act = 3; S.gold = 3; S.tier = 4; S.site = 'green'; S.lv.show4 = 1; delete S.lv.race;
    const M = CORE.migrate(JSON.parse(JSON.stringify(S)), 2), L = CORE.layout('green', M.tier);
    check(M.tier === 5 && M.gold === 4 && M.lv.race === 1 && M.h.length === L.W * L.H && CORE.SHOWS[M.tier - 1].pitch, 'a version 2 save at the cup final carries on at the cup final, the racecourse counted as won');
  }
  {
    // on a show ground the cutters lift off the lawn: a turn on the headland cuts nothing, even with
    // gangs wide enough to reach well into the lawn
    const S = CORE.init(8); S.act = 2; S.$ = 1e9; check(CORE.act(S, 'buy', 'show1'), 'lift test: at the Village Show'); S.lv.ride = 1; S.lv.gang = 4; S.lv.deck = 8;
    const L = CORE.layout('green', 1), s = L.show, onLawn = () => L.K.reduce((n, k, i) => n + (k === 1 && S.h[i] <= CORE.P.cutAt ? 1 : 0), 0);
    S.m.x = s.x0 + 3; S.m.y = s.y0 - .6; drive(S, s.x1 - 2, s.y0 - .6, 6);
    check(CORE.cutW(S) / 2 > 2 && onLawn() === 0 && S.m.up === 1, `driving along the headland with ${CORE.cutW(S).toFixed(1)} cells of gangs cuts nothing on the lawn`);
    drive(S, s.x1 - 2, s.y0 + 4, 3);
    check(onLawn() > 0 && S.m.up === 0, 'on the lawn they come down and cut');
  }
  {
    // something gets onto a mown show lawn; the judges will not come while it is there; driving at it
    // twice sees it off for a bonus, and one left alone wanders off with nothing paid
    const mk = () => { const S = CORE.init(9); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.$ = 0; const L = CORE.layout('green', 1), s = L.show;
      for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { S.h[y * L.W + x] = CORE.P.cutTo; S.d[y * L.W + x] = (x >> 1) % 2 + 1; } S.pestT = 0; S.m.x = 2; S.m.y = 2; CORE.step(S, .1); return S; };
    const S = mk();
    check(S.pest && S.pest.k === 0 && !CORE.canJudge(S) && S.ev.some(e => e.k === 'pest' && e.kind === 'dog'), 'a dog gets onto the Village Show lawn and the judges will not come out');
    let shoo = null; for (let t = 0; t < 30 && !shoo; t += .1) { if (S.pest && !S.pest.flee) { S.m.x = S.pest.x; S.m.y = S.pest.y; } CORE.step(S, .1); shoo = S.ev.find(e => e.k === 'shoo'); }
    check(shoo && shoo.by === 1 && shoo.v > 0 && S.$ > 0 && !S.pest && S.ev.some(e => e.k === 'dodge'), `it dodges once, then runs, and seeing it off pays (${shoo && shoo.v.toFixed(0)})`);
    const T = mk(); let left = null; for (let t = 0; t < 60 && !left; t += .1) { CORE.step(T, .1); left = T.ev.find(e => e.k === 'shoo'); }
    const L = CORE.layout('green', 1), sc = L.show; let scuffed = 0; for (let y = sc.y0; y <= sc.y1; y++) for (let x = sc.x0; x <= sc.x1; x++) if (!(T.d[y * L.W + x] & 7)) scuffed++;
    check(left && left.by === 2 && left.v === 0 && scuffed > 5, `left alone it scuffs the stripes (${scuffed} cells) and wanders off, paying nothing`);
  }
  {
    // going back from the shelf after the end: the Cup Final again, every show won, the pegboard open, and the
    // note in the cup to take to the wheat field once more
    const S = CORE.init(6); S.act = 3; S.gold = CORE.SHOWS.length; S.$ = 1; for (const k of ['show1', 'show2', 'show3', 'race', 'show4']) S.lv[k] = 1;
    CORE.act(S, 'buy', 'night'); const L = CORE.layout('field', 0); for (const i of L.stencil) S.h[i] = CORE.P.cutTo; CORE.step(S, .2);
    CORE.act(S, 'finale', 2); CORE.act(S, 'finale', 3);
    const R = CORE.revisit(JSON.parse(JSON.stringify(S)));
    check(CORE.done(S) && !CORE.done(R) && R.act === 3 && R.site === 'green' && R.tier === CORE.SHOWS.length && R.gold === CORE.SHOWS.length, 'revisit puts the groundsman back at the Cup Final, every show won');
    R.$ = 1e9; const left = CORE.UP.filter(u => CORE.can(R, u)).map(u => u.id);
    check(left.includes('night') && left.includes('roller') && left.includes('engine') && !left.includes('show4') && !left.includes('street'), 'with the rest of the pegboard for sale and the note in the cup again', left.join(' '));
    check(!CORE.canJudge(R) && R.gold === CORE.SHOWS.length, 'and the cup, won once, is not judged again');
    CORE.act(R, 'buy', 'night'); for (const i of L.stencil) R.h[i] = CORE.P.cutTo; CORE.step(R, .2); CORE.act(R, 'finale', 2); CORE.act(R, 'finale', 3);
    check(CORE.done(R), 'and the crop circle can be mown and folded again from there');
  }
  {
    // a line comment put in the middle of a line silently swallows the code after it (it happened three times in the
    // refinement session, once shipping a ride-on mower without its body): no comment in the view may hold a call
    const bad = lawn.tpl.split('\n').filter(l => /\/\/[^'"`]*\b(at|bx|say|later|tone|hiss|person|tree|card|visit)\(/.test(l));
    check(!bad.length, 'no line comment in the view swallows a drawing or a call', bad.map(l => l.trim().slice(0, 90)).join(' | '));
  }
  {
    // a deck cuts a strip, not a capsule: a pass ends square, just past where the mower stopped, however wide the deck
    const S = CORE.init(24); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.lv.ride = 1; S.lv.deck = 4; S.$ = 0; S.pestT = 999; const L = CORE.layout('green', 1), s = L.show, x = s.x0 + 8.5;
    S.m.x = x; S.m.y = s.y0 + .5; CORE.act(S, 'go', x, s.y0 + 6.5); for (let t = 0; t < 8 && S.m.go; t += .1) CORE.step(S, .1);
    const r = CORE.cutW(S) / 2, cut = (cx, cy) => S.h[cy * L.W + cx] <= CORE.P.cutAt, end = Math.floor(S.m.y + CORE.P.depth + .5);
    check(r > 1 && cut(Math.floor(x - r + .6), s.y0 + 3) && cut(Math.floor(x + r - .6), s.y0 + 3) && !cut(Math.floor(x), end + 1) && !cut(Math.floor(x - r + .6), end),
      `a pass ${(2 * r).toFixed(1)} cells wide ends square: nothing cut a cell past its end, nor round its corners`);
  }
  {
    // the cup final asks for a chequer: stripes towards the table, then across them along it; one way alone wins nothing,
    // and a version 4 save at the cup final, not yet won, is asked for the chequer too
    const S = CORE.init(27); S.act = 3; S.gold = 4; S.$ = 1e12; for (const k of ['show1', 'show2', 'show3', 'race']) S.lv[k] = 1; CORE.act(S, 'buy', 'show4'); S.pest = null; S.pestT = 999;
    const L = CORE.layout('green', 5), s = L.show, lay = (fn) => { for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { const i = y * L.W + x; S.h[i] = CORE.P.cutTo; S.d[i] = fn(x, y); } };
    check(CORE.WISH[S.wish].check && !CORE.wantAcross(S), 'the cup final wants a chequer, and towards the table first');
    lay((x, y) => (x >> 2) % 2 + 1); const one = CORE.showScore(S);
    check(CORE.wantAcross(S) && CORE.medal(S, one.score) < 3, `laid one way only, it is half a chequer: across next, and no gold (${one.score.toFixed(2)})`);
    S.lv.roller = 3; S.tries = 6; lay((x, y) => (y >> 2) % 2 + 3); const across = CORE.showScore(S);
    check(CORE.medal(S, across.score) < 3, `even with the heaviest roller and every try's goodwill, one way alone wins no gold (${across.score.toFixed(2)})`);
    lay((x, y) => ((y >> 2) % 2 + 3) | ((x >> 2) % 2 + 1) << 4); const both = CORE.showScore(S);
    check(CORE.medal(S, both.score) === 3, `laid both ways, it wins gold (${both.score.toFixed(2)})`);
    // driving across short grass laid the other way keeps the first pass beneath
    lay((x, y) => (x >> 2) % 2 + 1); S.m.x = s.x0 + .5; S.m.y = s.y0 + 4.5; CORE.act(S, 'go', s.x0 + 20, s.y0 + 4.5); for (let t = 0; t < 10 && S.m.go; t += .1) CORE.step(S, .1);
    const c = S.d[(s.y0 + 4) * L.W + s.x0 + 8];
    check((c & 7) === 3 && ((c >> 4) & 7) === 2, 'a pass across short grass lays it the new way and keeps the pass before beneath');
    const old = CORE.init(28); Object.assign(old, { act: 3, gold: 4, site: 'green', tier: 5, wish: 0 }); old.h = S.h.slice(); old.d = S.d.slice();
    check(CORE.migrate(JSON.parse(JSON.stringify(old)), 4).wish === 4, 'a version 4 save at the cup final is asked for the chequer');
  }
  {
    // on a show lawn the roller marks only a straight run: a diagonal pass cuts the grass but lays it no way, and over grass
    // already short it leaves the stripes as they were
    const S = CORE.init(29); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.lv.ride = 1; S.$ = 0; S.pest = null; S.pestT = 999; const L = CORE.layout('green', 1), s = L.show;
    S.m.x = s.x0 + 1.5; S.m.y = s.y0 + 1.5; CORE.act(S, 'go', s.x0 + 9.5, s.y0 + 9.5); for (let t = 0; t < 8 && S.m.go; t += .1) CORE.step(S, .1);
    const i = (s.y0 + 5) * L.W + s.x0 + 5;
    check(S.h[i] <= CORE.P.cutAt && (S.d[i] & 7) === 0, 'a pass at forty-five degrees cuts the grass and lays no stripe');
    S.d[i] = 1; S.m.x = s.x0 + 1.5; S.m.y = s.y0 + 1.5; CORE.act(S, 'go', s.x0 + 9.5, s.y0 + 9.5); for (let t = 0; t < 8 && S.m.go; t += .1) CORE.step(S, .1);
    check((S.d[i] & 7) === 1, 'and over a stripe already laid it leaves it as it was');
  }
  {
    // a lawn already won is left in peace: nothing new gets onto it to stand between the player and the way on
    const S = CORE.init(26); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.$ = 0; const L = CORE.layout('green', 1), s = L.show;
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) S.h[y * L.W + x] = CORE.P.cutTo;
    S.gold = 1; S.pestT = 0; S.m.go = 0; for (let t = 0; t < 60; t += .1) CORE.step(S, .1);
    check(!S.pest, 'no intruder comes onto a show lawn already won');
  }
  {
    // chasing something off the lawn does not lay the stripes again: only its own feet scuff them (a filmed play-through lost
    // 88% stripes to 49% chasing one dog); once it is gone, driving over short grass lays it the way the mower goes again
    const S = CORE.init(25); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.lv.ride = 1; S.$ = 0; const L = CORE.layout('green', 1), s = L.show;
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { S.h[y * L.W + x] = CORE.P.cutTo; S.d[y * L.W + x] = 1; }
    S.pest = { k: 0, x: -50, y: -50, tx: -50, ty: -50, n: 9, life: 999, age: 0, flee: 0, dodge: 0 }; S.pestT = 999;
    const across = () => { S.m.x = s.x0 + .5; S.m.y = s.y0 + 5.5; CORE.act(S, 'go', s.x1 + .5, s.y0 + 5.5); for (let t = 0; t < 10 && S.m.go; t += .1) CORE.step(S, .1); };
    across(); const kept = [...Array(s.x1 - s.x0 + 1)].every((_, k) => (S.d[(s.y0 + 5) * L.W + s.x0 + k] & 7) === 1);
    S.pest = null; across(); const laid = (S.d[(s.y0 + 5) * L.W + s.x0 + 6] & 7) === 3;
    check(kept && laid, 'chasing an intruder across the stripes leaves them as they were; without one, driving across lays them anew');
  }
  {
    // version 4. A medal lawn judged twice pays once: calling the judges again pays only what a better lawn adds
    const S = CORE.init(21); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.$ = 0; const L = CORE.layout('green', 1), s = L.show;
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { const i = y * L.W + x; S.h[i] = CORE.P.cutTo; S.d[i] = (x * 7 + y * 3) % 3 === 0 ? 3 : (x >> 1) % 2 + 1; }
    S.pest = null; S.pestT = 999; const sc = CORE.showScore(S), md = CORE.medal(S, sc.score); CORE.act(S, 'judge'); const first = S.$;
    S.judgeCd = 0; S.tries = 0; CORE.act(S, 'judge'); const again = S.$ - first;
    check(md > 0 && md < 3 && first > 0 && again < first * .1, `a lawn with a medal short of gold (${md}), judged again, pays ${again.toFixed(0)} more, not another ${first.toFixed(0)}`);
  }
  {
    // version 4. Nothing gets onto the lawn in the middle of a stripe: it waits for the turn on the headland or a stop
    const S = CORE.init(22); S.act = 2; S.$ = 1e9; CORE.act(S, 'buy', 'show1'); S.lv.ride = 1; S.$ = 0; const L = CORE.layout('green', 1), s = L.show;
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { S.h[y * L.W + x] = CORE.P.cutTo; S.d[y * L.W + x] = 1; }
    S.pestT = 999; S.m.x = s.x0 + 2.5; S.m.y = s.y0 + .5; CORE.act(S, 'go', s.x0 + 2.5, s.y1 + .5); CORE.step(S, 1.5); S.pestT = 0; let mid = 0;
    for (let t = 0; t < 30 && S.m.go; t += .1) { CORE.step(S, .1); if (S.pest && S.m.go) mid++; }
    for (let t = 0; t < 2 && !S.pest; t += .1) CORE.step(S, .1);
    check(mid === 0 && !!S.pest, `driving a stripe up the lawn, the intruder waits, and comes once the mower stops (${mid} steps mid-stripe)`);
  }
  {
    // version 4 took away the sprinklers, the string line (on every show lawn now) and the show feed: a version 3 save is
    // paid back what they cost, and a save on the National, which grew, is laid out again at its new size
    const r = CORE.init(23); r.act = 3; r.site = 'green'; r.tier = 3; r.gold = 2; r.lv.show1 = r.lv.show2 = r.lv.show3 = 1; Object.assign(r.lv, { sprinkler: 2, assist: 1, lush: 3 });
    r.h = new Array(88 * 60).fill(100); r.d = new Array(88 * 60).fill(1); r.$ = 0; r.paid = undefined;
    const M = CORE.migrate(JSON.parse(JSON.stringify(r)), 3), L = CORE.layout('green', 3), back = 8000 + 48000 + 6000 + 30000 + 135000 + 608000;
    check(M.$ === back && !('lush' in M.lv) && !('sprinkler' in M.lv) && !('assist' in M.lv) && M.h.length === L.W * L.H && Array.isArray(M.paid),
      `a version 3 save gets back what its sprinklers, string line and show feed cost (${M.$} of ${back}) and the National is laid out at ${L.show.x1 - L.show.x0 + 1} by ${L.show.y1 - L.show.y0 + 1}`);
    CORE.step(M, 5); check(Number.isFinite(M.$) && M.site === 'green' && M.tier === 3, 'and plays on');
  }
  {
    // the hand that calls the judges the moment they will come (the impatient bot) still gets through: before version 4 a
    // missed lawn grew back, and it judged the National 500 times in two hours without a medal
    const runs = [1, 2].map(seed => KIT.simulate(CORE, 'impatient', { seed, minutes: 90 }));
    check(runs.every(r => r.done && r.minutes < 60), `the impatient hand opens the box in ${runs.map(r => r.minutes.toFixed(1)).join(', ')} min`);
  }
  {
    // midnight: the end needs the string mown, and nothing else will do
    const S = CORE.init(6); S.act = 3; S.gold = CORE.SHOWS.length; S.$ = 1; CORE.act(S, 'buy', 'night');
    const L = CORE.layout('field', 0), on = new Set(L.stencil);
    for (let i = 0; i < S.h.length; i++) if (!on.has(i)) S.h[i] = CORE.P.cutTo;
    CORE.step(S, 2);
    check(S.act === 4 && S.finale === 0, 'mowing the whole field but the string opens nothing');
    for (const i of L.stencil) S.h[i] = CORE.P.cutTo; CORE.step(S, .2);
    check(S.finale === 1 && !CORE.done(S) && !CORE.act(S, 'finale', 3) && CORE.act(S, 'finale', 2) && CORE.act(S, 'finale', 3) && CORE.done(S), 'the string mown, the box folds up and opens, one step at a time');
  }
}

/* ---------------- clew ---------------- */
const clew = worlds.find(w => w.id === 'clew');
if (suites.includes('clew') && clew) {
  section('clew');
  const { CORE } = load(clew);
  const run = (S, sec, f) => { for (let t = 0; t < sec; t += .1) { if (f) f(S, t); CORE.step(S, .1); } };
  const onBoard = (b, lv) => { const S = CORE.init(3); S.lv = Object.assign({}, lv || {}); S.bought = 99; S.board = b; S.big = CORE.BIG[b]; S.phase = 'tree'; CORE.act(S, 'run'); return S; };
  {
    // every board lets a ball through: no ball dropped anywhere is still on the board a minute later
    let stuck = [];
    for (let b = 0; b < 5; b++) for (const tul of [0, 3]) {
      const S = onBoard(b, { t_tulip: tul }); S.big = 1e30; S.tray = 0;
      for (let x = 3; x <= 97; x += 2) S.balls.push({ x, y: 1.5, vx: 0, vy: 12, k: 0, s: 0, h: 0, w: 0, ax: x, ay: 1.5 });
      run(S, 60);
      if (S.balls.length) stuck.push(`board ${b + 1}${tul ? ' with tulips' : ''}: ${S.balls.map(q => q.x.toFixed(0) + ',' + q.y.toFixed(0)).join(' ')}`);
    }
    check(!stuck.length, 'on every board, every ball dropped from the rail has left within a minute', stuck.join('; '));
  }
  {
    // nothing rests on a closed tulip: a ball dropped anywhere over one, on every board with every tulip, is gone in a second and a half
    let worst = 0, where = '';
    for (let b = 0; b < 5; b++) for (const p of CORE.board(b, 3).pockets) for (let k = 0; k < 12; k++) {
      const S = onBoard(b, { t_tulip: 3 }); S.big = 1e30; S.tray = 0; S.cap = S.cap.map(() => 0);
      const x = p.cx + (k / 11 - .5) * (p.w + 6); S.balls = [{ x, y: p.y - 8, vx: (k % 3 - 1) * 4, vy: 10, k: 0, s: 0, h: 0, w: 0, ax: x, ay: p.y - 8 }];
      let near = 0; for (let t2 = 0; t2 < 3; t2 += .05) { CORE.step(S, .05); const q = S.balls[0]; if (!q) break; if (Math.abs(q.x - p.cx) < p.w / 2 + 3 && Math.abs(q.y - p.y) < 5) near += .05; }
      if (near > worst) { worst = near; where = `board ${b + 1}, tulip at ${p.cx},${p.y}`; }
    }
    check(worst < 1.5, `no ball rests on a closed tulip (longest ${worst.toFixed(2)} s, ${where})`);
  }
  {
    // a mega ball ploughs through: dropped anywhere on any board it reaches the bottom and is never shaken loose as stuck
    const stuck = [];
    for (let b = 0; b < 5; b++) for (let x = 6; x <= 94; x += 4) {
      const S = onBoard(b, { mega: 1 }); S.big = 1e30; S.tray = 0; S.caught = 0; S.balls = [{ x, y: 1.5, vx: 0, vy: 12, k: 2, s: 0, h: 0, w: 0, ax: x, ay: 1.5 }];
      let t = 0, lost = false; while (S.balls.length && t < 40) { CORE.step(S, .05); t += .05; if (S.ev.some(e => e.k === 'lost')) { lost = true; break; } S.ev.length = 0; }
      if (lost || S.balls.length) stuck.push(`board ${b + 1} at ${x}`);
    }
    check(!stuck.length, 'a mega ball dropped anywhere on any board ploughs through to the bottom without sticking', stuck.join(', '));
  }
  {
    // nothing is seen hanging: on every board, everything bought (mega balls too) and the tulips filling up and closing,
    // a minute of pouring sweeping across the board shakes no ball loose as stuck (the nails of the ways once held balls in
    // their notches, and a mega ball wedged between a wall and a closed drain tulip: about a thousand a game)
    const lv = Object.fromEntries(CORE.UP.filter(u => !u.ot).map(u => [u.id, u.max])); const lost = [];
    for (let b = 0; b < 5; b++) { const S = onBoard(b, lv); S.big = 1e30; S.tray = 5000; let n = 0;
      for (let t = 0; t < 60; t += .1) { CORE.act(S, 'hold', 50 + 44 * Math.sin(t * .7)); CORE.step(S, .1); n += S.ev.filter(e => e.k === 'lost').length; S.ev.length = 0; }
      lost.push(n); }
    // (what is left is a crowd jostling on top of a Big One that cannot break here)
    check(lost.every(n => n <= 15), `a minute of pouring a glass of up to ${CORE.CAP} balls on each board shakes at most fifteen loose as stuck (${lost.join(', ')})`);
  }
  {
    // a mega ball rolls over a closed tulip's dome as it does over pins (it is wider than the gap between it and the wall)
    const stuck = [];
    for (let b = 0; b < 5; b++) for (let x = 2; x <= 98; x += 4) {
      const S = onBoard(b, { mega: 1, t_tulip: 3 }); S.big = 1e30; S.tray = 0; S.caught = 0; S.cap = S.cap.map(() => 0); S.balls = [{ x, y: 1.5, vx: 0, vy: 12, k: 2, s: 0, h: 0, w: 0, ax: x, ay: 1.5 }];
      let t = 0, lost = false; while (S.balls.length && t < 40) { CORE.step(S, .05); t += .05; if (S.ev.some(e => e.k === 'lost')) { lost = true; break; } S.ev.length = 0; }
      if (lost || S.balls.length) stuck.push(`board ${b + 1} at ${x}`);
    }
    check(!stuck.length, 'with every tulip closed, a mega ball dropped anywhere still reaches the bottom', stuck.join(', '));
  }
  {
    // the reels show what they decide: the symbols travel with the spin, a REACH is two alike and turns longer, a win is three
    const S = onBoard(0, { start: 1, luck: 3 }); S.big = 1e30; S.tray = 0; S.spins = 3; S.balls = [];
    const spins = [], reels = []; let t = 0;
    while (t < 30 && reels.length < 3) { S.spins = Math.max(S.spins, 1); CORE.step(S, .05); t += .05; for (const e of S.ev) { if (e.k === 'spin') spins.push(Object.assign({ at: t }, e)); if (e.k === 'reel') reels.push(Object.assign({ at: t }, e)); } S.ev.length = 0; }
    const ok = reels.every((e, i) => spins[i] && spins[i].r.join() === e.r.join() && spins[i].reach === (e.r[0] === e.r[1]) && Math.abs(e.at - spins[i].at - spins[i].T) < .11 && spins[i].T === CORE.P.spin + (spins[i].reach ? CORE.P.reach : 0) && e.win === (e.r[0] === e.r[1] && e.r[1] === e.r[2]));
    check(reels.length === 3 && ok, 'the reels stop on the symbols they were sent off with, and a REACH turns longer', JSON.stringify({ spins, reels }));
  }
  {
    // the twin stream follows the auto-launcher too, as its bulb says ("every ball you pour")
    const S = onBoard(0, { auto: 1, twin: 1, rate: 4 }); S.big = 1e30; S.tray = 40; CORE.act(S, 'launch', 20);
    run(S, .6); const left = S.balls.filter(q => q.x < 50).length, right = S.balls.filter(q => q.x >= 50).length;
    check(left > 0 && right > 0 && Math.abs(left - right) <= 1, `the auto-launcher's balls come with a twin on the other side (${left} and ${right})`);
  }
  {
    // FULL HOUSE: every pin glowing at once is a blow of a share of the Big One, then every pin goes dark; not in the first two games
    const S = onBoard(2, {}); S.big = CORE.BIG[2]; S.tray = 5; const B = CORE.board(2, 0); S.balls = []; CORE.step(S, .02);
    const lights = B.pins.map((p, i) => i).filter(i => !B.pins[i].dim), last = lights[lights.length - 1], q = B.pins[last];
    for (const i of lights) S.glow[i] = S.rt; S.glow[last] = -99; S.on = lights.length - 1;
    S.balls = [{ x: q.x, y: q.y - q.r - CORE.R - .3, vx: 0, vy: 20, k: 0, s: 0, h: 0, w: 0, ax: 0, ay: 0 }]; S.ev.length = 0; S.gk = -99;
    for (let k = 0; k < 30 && !S.ev.some(e => e.k === 'house'); k++) CORE.step(S, 1 / 120);
    const h = S.ev.find(e => e.k === 'house');
    check(h && Math.abs(CORE.BIG[2] - S.big - CORE.BIG[2] * CORE.P.houseF) < 1 && S.on === 0 && S.glow.every(g => g < 0) && S.fever > 0, 'the last dark pin struck is FULL HOUSE: a share of the Big One off, a burst of fever, every pin dark again');
    const F = CORE.init(9); check(!CORE.houseOn(F), 'and the first two games of all do without it');
    check(lights.length === B.nl && CORE.board(1, 0).pins.every(p => !p.way || p.dim), 'the nails of a way and the posts of a tulip do not count');
  }
  {
    // overtime: from the parlour on, four bulbs that never run out, each level dearer than the last
    const S = onBoard(1, {}); const ot = CORE.UP.filter(u => u.ot);
    check(ot.length === 4 && ot.every(u => !CORE.open(S, u)), 'overtime is shut on the first two boards');
    const P2 = onBoard(2, {}); P2.$ = 1e30; const u = ot[2], p0 = CORE.price(P2, u); for (let i = 0; i < 40; i++) CORE.act(P2, 'buy', u.id);
    check(P2.lv[u.id] === 40 && CORE.can(P2, u) && CORE.price(P2, u) > p0 * 1e6, 'from the parlour on it opens, can be bought forty times over and still be bought, and grows dearer');
  }
  {
    // a version 4 game goes on in version 5: the bulbs, the coins and the board are kept
    const S = CORE.init(4); S.lv = { balls: 6, rate: 2 }; S.$ = 1234; S.board = 2; S.big = 99; delete S.glow; S.reel = { t: .5, r: null };
    const M = CORE.migrate(JSON.parse(JSON.stringify(S)), 4);
    check(M.lv.balls === 6 && M.$ === 1234 && M.board === 2 && M.big === 99 && M.reel === null, 'a version 4 save keeps its bulbs, coins, board and Big One');
    let ok = true; try { CORE.act(M, 'run'); for (let k = 0; k < 50; k++) CORE.step(M, .1); } catch (e) { ok = false; } check(ok, 'and plays on');
  }
  {
    // the first game: short, and it pays for a bulb
    const S = CORE.init(1), m = { seed: 5 }; let t = 0;
    while (S.phase === 'run' && t < 60) { CORE.bots.eager(S, m, .1); CORE.step(S, .1); t += .1; }
    check(S.phase === 'tree' && t >= 8 && t <= 30, `the first game is over in 8 to 30 seconds (${t.toFixed(1)} s)`);
    check(CORE.UP.some(u => CORE.can(S, u)), `and its ${S.$.toFixed(0)} coins buy a bulb straight away`);
    check(S.big < CORE.BIG[0] && S.big > CORE.BIG[0] * .85, `it chips the Big One (${Math.ceil(S.big)} of ${CORE.BIG[0]})`);
    // and it has its loud moment: the first ball into START spins the reels once for free, a REACH onto three sevens and a
    // short fever, in every one of ten first games
    let n = 0; for (let seed = 1; seed <= 10; seed++) { const F = CORE.init(seed), m2 = { seed: seed * 7 }; let t2 = 0, got = 0;
      while (F.runs < 2 && t2 < 300) { CORE.bots.eager(F, m2, .1); CORE.step(F, .1); t2 += .1; if (F.ev.some(e => e.k === 'fever' && e.demo)) got = 1; F.ev.length = 0; } n += got; }
    check(n === 10, `the first games of all spin the reels once for free and go into fever (${n} of 10)`);
  }
  {
    // the thumb pours out of the tray at its rate, and letting go stops it
    const S = CORE.init(2), n0 = S.tray; CORE.act(S, 'hold', 50); run(S, 1);
    const poured = n0 - S.tray + 0; check(poured >= 3 && poured <= 5, `holding for a second pours about four balls (${poured})`);
    CORE.act(S, 'let'); const n1 = S.tray; run(S, 1);
    check(S.tray >= n1, 'letting go stops the pour');
    check(!CORE.act(S, 'hold', NaN) && !CORE.act(S, 'run'), 'nonsense and a second game in the middle of one are refused');
  }
  {
    // a tulip pays a prize in coins and fires the ball back up for the balls it holds, then closes into a dome
    const S = CORE.init(4), B = CORE.board(0, 0), p = B.pockets[0];
    const drop = () => { S.balls = [{ x: p.cx, y: p.y - 6, vx: 0, vy: 0, k: 0, s: 0, h: 0, w: 0, ax: p.cx, ay: p.y - 6 }]; S.ev.length = 0; run(S, .6); };
    const cap = S.cap[p.i], t0 = S.tray; let paid = 0, fired = 0;
    for (let i = 0; i < cap; i++) { const c0 = S.$; drop(); paid += S.$ - c0; fired += S.ev.filter(e => e.k === 'catch').reduce((a, e) => a + e.n, 0); }
    check(S.cap[p.i] === 0 && paid >= cap * CORE.tulipPay(S) * .99 && fired === cap && S.tray === t0, `a tulip pays a prize of coins and shoots each of the ${cap} balls it holds back up (tray unchanged)`);
    const c1 = S.$; S.ev.length = 0; drop(); run(S, 1);
    check(!S.ev.some(e => e.k === 'catch') && S.$ - c1 < CORE.tulipPay(S) * .5, 'then it is closed and pays nothing more this game');
    check(S.balls.every(q => q.y > p.y + 4 || Math.abs(q.x - p.cx) > p.w), 'and a ball that lands on its dome rolls off');
  }
  {
    // coins land when a block breaks, the Big One keeps its damage between games, and the game ends with the tray
    const S = CORE.init(6), r = CORE.board(0, 0).blocks[0]; S.hp[r.i] = .1; const c0 = S.$;
    S.balls.push({ x: r.x + 3, y: r.y - 8, vx: 0, vy: 30, k: 0, s: 0, h: 0, w: 0, ax: 0, ay: 0 }); run(S, .5);
    const brk = S.ev.find(e => e.k === 'brk'); check(brk && S.$ - c0 >= brk.v - 1e-9 && S.hp[r.i] === 0, 'a broken block pays when it breaks');
    S.big = 700; S.tray = 0; S.balls = []; run(S, .2);
    check(S.phase === 'tree' && S.runs === 1, 'with the tray empty and the last ball gone, the game is over');
    CORE.act(S, 'run'); check(S.big === 700 && S.tray === CORE.stats(S).balls && S.hp.every((h, i) => h === CORE.board(0, 0).blocks[i].hp), 'the next game refills the tray and the blocks, and the Big One stays as broken as it was');
  }
  {
    // a run with everything bought still ends: tulips close, last call empties the tray
    const lv = Object.fromEntries(CORE.UP.map(u => [u.id, u.max])), S = onBoard(4, lv); S.big = 1e30; let t = 0;
    while (S.phase === 'run' && t < 400) { if (S.tray > 0) CORE.act(S, 'hold', 20 + (t * 7) % 60); CORE.step(S, .1); t += .1; }
    check(S.phase === 'tree' && t < 300, `with every bulb lit, a game on the mountain still ends (${t.toFixed(0)} s)`);
  }
  {
    // going back from the shelf after the end: the mountain again, bulbs kept, a fresh Big One, and the end once more
    const lv = Object.fromEntries(CORE.UP.map(u => [u.id, u.max])), S = onBoard(4, lv); S.big = 1; S.$ = 5;
    let t = 0; while (!S.fin && t < 120) { if (S.tray > 0) CORE.act(S, 'hold', 50); CORE.step(S, .1); t += .1; }
    CORE.act(S, 'open'); check(CORE.done(S), 'the last Big One, broken and opened, is done');
    const R = CORE.revisit(JSON.parse(JSON.stringify(S)));
    check(!CORE.done(R) && R.board === 4 && R.phase === 'tree' && R.big === CORE.BIG[4] && R.bought === S.bought && R.$ === S.$, 'revisit puts the player back on the mountain, every bulb and coin kept, the box whole again');
    check(CORE.act(R, 'run') && R.phase === 'run', 'and a game can be played from there');
    R.big = 1; t = 0; while (!R.fin && t < 120) { if (R.tray > 0) CORE.act(R, 'hold', 50); CORE.step(R, .1); t += .1; }
    check(R.fin === 1 && CORE.act(R, 'open') && CORE.done(R), 'and the box under the mountain can be broken open again');
  }
  {
    // the auto-launcher pours only once it has been set this game, and a new game forgets it
    const S = CORE.init(12); S.lv.auto = 1; S.bought++; const n0 = S.tray; run(S, 1);
    check(S.tray === n0 && !S.balls.length, 'a bought auto-launcher pours nothing until it is set');
    check(CORE.act(S, 'launch', 70), 'a tap sets it'); run(S, 2);
    check(S.tray < n0 && S.balls.some(q => Math.abs(q.x - 70) < 25), `then it pours at its column (${n0 - S.tray} balls)`);
    const T = CORE.init(12); check(!CORE.act(T, 'launch', 70), 'without the bulb a tap sets nothing');
  }
  {
    // a lantern drifts down now and then from the third game; caught, it is fever, missed, it is gone
    const S = CORE.init(13); S.runs = 2; S.tray = 400; S.lanT = .5; CORE.act(S, 'hold', 50); run(S, 3);
    check(!!S.lan, 'a lantern comes down the glass');
    const L = S.lan; check(!CORE.act(S, 'tap', L.x + 30, L.y) && S.fever <= 0, 'a tap beside it misses');
    check(CORE.act(S, 'tap', L.x, L.y) && S.fever > 0 && !S.lan, 'a tap on it catches it and starts a fever');
    const T = CORE.init(13); T.runs = 2; T.tray = 400; T.lanT = .5; CORE.act(T, 'hold', 50); run(T, 1); run(T, CORE.P.lanLife + 1);
    check(T.ev.some(e => e.k === 'lanlost') || !T.lan || T.lan.id > 1, 'one left alone drifts away');
  }
  {
    // three of a kind is fever: balls rain from the whole top edge, and pay double
    const S = CORE.init(7); S.lv.start = 1; S.bought++; S.tray = 0; S.fever = 5; const xs = new Set();
    run(S, 1, () => S.balls.forEach(b => b.y < 3 && xs.add(b.x / 10 | 0)));
    check(xs.size >= 7, `fever rains across the board (${xs.size} of 10 columns in a second)`);
  }
  {
    // a bomb takes out the blocks round it; at the cap, pouring fuses into mega balls
    const S = CORE.init(8), B = CORE.board(0, 0), r = B.blocks[0]; S.lv.bomb = 1; S.bought++;
    S.balls.push({ x: r.x + 3, y: r.y - 6, vx: 0, vy: 30, k: 1, s: 0, h: 0, w: 0, ax: 0, ay: 0 }); S.hp = S.hp.map(() => 5); run(S, .5);
    check(S.ev.some(e => e.k === 'boom') && S.hp.filter(h => h === 0).length >= 3, `a bomb ball breaks the blocks round it (${S.hp.filter(h => h === 0).length})`);
    // (a glass held full near the rail, so there is no ball in the drain to make room: the tray then feeds the mega ball)
    const T = onBoard(1, { mega: 1, rate: 5, t_rate: 3, m_rate: 3, s_fev: 3 }); T.tray = 2000; T.big = 1e30; T.fever = 40; CORE.act(T, 'hold', 50); let megas = 0;
    const fill = () => { while (T.balls.length < CORE.CAP) T.balls.push({ x: 5 + (T.balls.length * 7.3) % 90, y: 6 + (T.balls.length % 7), vx: 0, vy: 0, k: 0, ax: 0, ay: 0 }); };
    run(T, 20, () => { fill(); megas += T.ev.filter(e => e.k === 'mega').length; T.ev.length = 0; });
    check(T.balls.length <= CORE.CAP + 4 && megas > 0, `the board never holds more than ${CORE.CAP} balls, and the overflow becomes mega balls (${megas})`);
  }
  {
    // the Big One opens the next board and a new panel of the sign; the last one is a box
    const S = CORE.init(9); S.$ = 1e30; S.lv.heavy = S.lv.prize = 1; S.bought += 2; check(!CORE.act(S, 'buy', 't_coin'), 'the tall machine’s ring stays dark until its board is reached');
    S.big = 1; S.balls = [{ x: 50, y: CORE.board(0, 0).big.y - 5, vx: 0, vy: 40, k: 0, s: 0, h: 0, w: 0, ax: 0, ay: 0 }]; S.tray = 0; run(S, .5);
    check(S.board === 1 && S.phase === 'tree' && S.big === CORE.BIG[1] && CORE.act(S, 'buy', 't_coin'), 'breaking the Big One opens board 2 and its ring of the sign');
    const T = onBoard(4); T.big = 1; T.balls = [{ x: 50, y: CORE.board(4, 0).big.y - 5, vx: 0, vy: 40, k: 0, s: 0, h: 0, w: 0, ax: 0, ay: 0 }]; T.tray = 0; run(T, .5);
    check(T.fin === 1 && !CORE.done(T) && !CORE.act(T, 'run'), 'the last Big One is a box: breaking it ends the games, and nothing is open yet');
    check(CORE.act(T, 'open') && CORE.done(T) && CORE.progress(T) >= .99, 'opening it finishes the box');
  }
  {
    // the box was a survey, a jailbreak and a demolition firm before it was a parlour: old saves start again
    const a = CORE.migrate({ ms: 3, mp: [1, 2, 3] }, 1), b = CORE.migrate({ ms: 3, cells: '...' }, 3);
    check(JSON.stringify(a) === JSON.stringify(CORE.init(3)) && JSON.stringify(b) === JSON.stringify(CORE.init(3)), 'saves from the three earlier versions start the parlour fresh');
  }
}

/* ---------------- flurry ---------------- */
const flurry = worlds.find(w => w.id === 'flurry');
if (suites.includes('flurry') && flurry) {
  section('flurry');
  const { CORE } = load(flurry);
  const fresh = (seed = 3) => { const S = CORE.init(seed); CORE.act(S, 'run'); S.ev.length = 0; return S; };
  const run = (S, sec, f) => { for (let t = 0; t < sec && S.phase === 'run'; t += .1) { if (f) f(S, t); CORE.step(S, .1); } };
  {
    // a snowball lands where the kid will be: a running kid is hit, one behind cover is not, ice goes through cover
    const S = fresh(); S.lv.ice = 1; S.lv.pile = 4; S.ammo = 9; S.warm = S.warmMax = 1e9;
    const k = S.kids[0]; k.st = 'run'; k.tx = k.x + 4; k.tz = k.z + 2; k.t = 0;
    const r0 = k.r; CORE.act(S, 'throw', 0); run(S, 1);
    check(k.r < r0, `a snowball thrown at a running kid lands on them (${r0} → ${k.r})`);
    const q = S.kids[1]; q.st = 'hide'; q.t = 99; const q0 = q.r; S.throws = 0; CORE.act(S, 'throw', 1); run(S, 1.2);
    check(q.r === q0 && S.kids.filter(x => x !== q).every(x => x.st !== 'down' || x === k), 'a kid crouched behind cover is not hit by a plain snowball');
    S.throws = 4; S.ammo = 9; CORE.act(S, 'throw', 1); run(S, 1.2);
    check(q.r < q0, 'an ice ball goes straight through cover');
  }
  {
    // resolve is kept between runs, and a kid with none left comes over and throws for you
    const S = fresh(); const k = S.kids[0]; k.r = 1; S.warm = 0; run(S, .2);
    check(S.phase === 'shop', 'a run ends when you are too cold');
    CORE.act(S, 'run'); check(S.kids[0].r === 1, 'a kid’s resolve stays down between runs');
    k.st = 'up'; k.t = 9; S.ammo = 3; S.warm = S.warmMax = 1e9; CORE.act(S, 'throw', 0); run(S, 1);
    check(k.ally && S.allies.length === 1, 'a kid with no resolve left comes over to your side');
    let thrown = 0; run(S, 12, X => { thrown += X.balls.filter(b => b.by === 1 && b.t === 0).length; });
    check(S.balls.some(b => b.by === 1) || S.kids.some(x => x.r < x.R), 'kids on your side throw by themselves');
  }
  {
    // a swatted snowball costs no warmth; one that gets through does; every run ends, even with nobody throwing
    const S = fresh(); const k = S.kids[0]; k.st = 'wind'; k.t = .01;
    let b = null; run(S, .3, X => { b = b || X.inc.find(q => !q.miss); });
    if (!b) { S.inc.push({ id: 999, who: 0, x: 0, z: 8, t: 0, T: 1.3, miss: 0, ex: 0, big: 0 }); b = S.inc[S.inc.length - 1]; }
    CORE.step(S, .2); const w = S.warm; check(CORE.act(S, 'swat', b.id) && S.inc.every(q => q.id !== b.id), 'a snowball in the air can be swatted');
    S.inc.push({ id: 1000, who: 0, x: 0, z: 8, t: 1.29, T: 1.3, miss: 0, ex: 0, big: 0 }); const w2 = S.warm; CORE.step(S, .05);
    check(S.warm < w2 - 2, 'one that gets through costs warmth');
    const T = fresh(); T.lv.scarf = 6; T.lv.coat = 4; T.lv.hat = 3; T.lv.boot = 3; CORE.act(T, 'no'); T.phase = 'shop'; CORE.act(T, 'run');
    for (const q of T.kids) q.t = 1e9; let t = 0; while (T.phase === 'run' && t < 600) { CORE.step(T, .5); t += .5; }
    check(T.phase === 'shop' && t < 200, `with every warmth upgrade and nobody throwing, a run still ends (${t.toFixed(0)} s)`);
  }
  {
    // the sledge rides in front of the nearest cover on every yard, never through it
    let bad = [];
    for (let y = 0; y < CORE.YARDS.length; y++) {
      const S = CORE.init(7); S.yard = y; S.tier = y; S.kids = CORE.makeKids(y); CORE.act(S, 'run'); S.warm = S.warmMax = 1e9; S.sledgeT = 0; CORE.step(S, .1);
      const front = Math.min(...CORE.YARDS[y].cover.map(c => c[1] - .3));
      if (!S.sledge || S.sledge.z + .35 > front - .1) bad.push(`${CORE.YARDS[y].name}: ${S.sledge && S.sledge.z.toFixed(2)} against ${front.toFixed(2)}`);
    }
    check(!bad.length, 'the sledge passes in front of every cover', bad.join('; '));
  }
  {
    // the last yard: the yeti comes over, he brings a present, and opening it is the end
    const T = CORE.init(5); T.yard = 3; T.tier = 3; T.kids = CORE.makeKids(3); CORE.act(T, 'run');
    for (const k of T.kids) { k.r = 1e-9; k.st = 'wind'; k.t = 99; } T.ammo = 99; T.lv.pile = 4; T.warm = T.warmMax = 1e12;
    for (let j = 0; j < T.kids.length; j++) { if (T.phase !== 'run') break; T.ammo = 9; CORE.act(T, 'throw', j); CORE.step(T, 1); }
    check(T.yard === 4 && T.phase === 'shop' && T.allies.length >= 9, 'winning a yard moves the war on and keeps your side');
    CORE.act(T, 'run'); for (const k of T.kids) { k.r = 1e-9; k.st = 'wind'; k.t = 99; } T.warm = T.warmMax = 1e12;
    for (let j = 0; j < T.kids.length && !T.fin; j++) { T.ammo = 9; CORE.act(T, 'throw', j); CORE.step(T, 1); }
    check(T.fin === 1 && !CORE.done(T) && CORE.progress(T) < 1, 'the yeti comes over and the box is not open yet');
    check(!T.balls.length && !T.inc.length && !T.sledge, 'nothing is left in the air once the rules stop at the end');
    check(CORE.act(T, 'open') && CORE.done(T) && CORE.progress(T) === 1, 'opening his present is the end');
    // going back from the shelf: the mountain again, its gang dug in afresh, the rest of your side and the tree kept
    T.$ = 77; T.lv.hard = 3; const side = T.allies.filter(a => a.y < 4).length;
    const R = CORE.revisit(JSON.parse(JSON.stringify(T)));
    check(!CORE.done(R) && R.yard === 4 && R.phase === 'shop' && R.$ === 77 && R.lv.hard === 3 && R.allies.length === side && R.kids.every(k => !k.ally && k.r === k.R),
      'revisit puts you back on the mountain with your coins, the tree and your side, and the mountain’s gang to win over again');
    check(R.allies.every((a, j) => a.slot === j), 'your side keeps its places at the wall');
    check(CORE.act(R, 'run') && R.phase === 'run', 'and a run can be played from there');
    for (const k of R.kids) { k.r = 1e-9; k.st = 'wind'; k.t = 99; } R.warm = R.warmMax = 1e12;
    for (let j = 0; j < R.kids.length && !R.fin; j++) { R.ammo = 9; CORE.act(R, 'throw', j); CORE.step(R, 1); }
    check(R.fin === 1 && CORE.act(R, 'open') && CORE.done(R), 'and the yeti brings his present once more');
  }
  /* version 2 (November 2026): graded gangs, kinds of kid, the spread, all of them flat at once, only your own snowballs
     knock a kid down, and aiming has to pay against an impatient thumb that only pins (CONTENTS_MAY_VARY.md, Snow Day) */
  const KIT = load(flurry).KIT;
  const kidOf = (S, kind) => S.kids.find(k => k.kind === kind);
  const atYard = (y, seed = 4) => { const S = CORE.init(seed); S.yard = y; S.tier = y; S.kids = CORE.makeKids(y); CORE.act(S, 'run'); S.warm = S.warmMax = 1e9; S.ev.length = 0; for (const k of S.kids) { k.st = 'hide'; k.t = 1e9; } return S; };
  {
    // a dustbin lid held up stops a plain snowball; lowered to throw it stops nothing; an ice ball goes through it
    const S = atYard(3), k = kidOf(S, 3); S.ammo = 99; S.lv.pile = 4;
    k.st = 'up'; k.t = 1e9; const r0 = k.r; let clang = 0; CORE.act(S, 'throw', k.i); run(S, 1.2, X => { clang += X.ev.filter(e => e.k === 'clang').length; X.ev.length = 0; });
    check(k.r === r0 && clang > 0, 'a dustbin lid held up stops a plain snowball, and says so');
    k.st = 'wind'; k.t = 1e9; CORE.act(S, 'throw', k.i); run(S, 1.2);
    check(k.r < r0 && k.st === 'down', 'lowered to throw, the lid stops nothing and the kid goes down');
    const T = atYard(3), q = kidOf(T, 3); T.lv.ice = 1; T.ammo = 99; T.throws = 4; q.st = 'up'; q.t = 1e9; const q0 = q.r; CORE.act(T, 'throw', q.i); run(T, 1.2);
    check(q.r < q0, 'an ice ball goes through a lid');
  }
  {
    // the little one never throws; an ace never misses
    const S = atYard(1); const k = kidOf(S, 1); k.t = 0; let threw = 0;
    run(S, 60, X => { threw += X.ev.filter(e => e.k === 'throw' && e.i === k.i).length; X.ev.length = 0; if (k.st === 'hide' && k.t > 5) k.t = .1; });
    check(threw === 0, 'the little one never throws');
    const A = atYard(2); const ace = kidOf(A, 2); ace.st = 'hide'; ace.t = 0; let miss = 0, n = 0;
    run(A, 60, X => { for (const b of X.inc) if (b.who === ace.i && !b.seen) { b.seen = 1; n++; miss += b.miss; } if (ace.st === 'hide' && ace.t > 3) ace.t = .1; });
    check(n > 3 && miss === 0, `an ace never misses (${n} throws)`);
  }
  {
    // only your own snowballs knock a kid flat; your side's wear them down where they stand
    const S = atYard(1), k = S.kids[0]; k.st = 'up'; k.t = 1e9; const r0 = k.r;
    S.balls.push({ id: 900, fx: 0, x: k.x, z: k.z, t: 0, T: .1, d: 1, kind: 0, tgt: k.i, by: 1, r: 0 }); run(S, .3);
    check(k.r < r0 && k.st === 'up', 'a snowball from your side wears a kid down and leaves them standing');
    S.ammo = 9; CORE.act(S, 'throw', k.i); run(S, 1.2); check(k.st === 'down', 'one of your own knocks them down');
  }
  {
    // all of them flat at once, the last by your hand: a big one for the whole gang, and they stay down a while; not with one left
    const S = atYard(1); S.ammo = 99; S.lv.pile = 4; for (const k of S.kids) { k.st = 'down'; k.t = 9; } const last = S.kids[2]; last.st = 'up'; last.t = 1e9;
    const r0 = S.kids.map(k => k.r); let flat = 0; CORE.act(S, 'throw', last.i); run(S, 1.2, X => { flat += X.ev.filter(e => e.k === 'flat').length; X.ev.length = 0; });
    check(flat === 1 && S.kids.every((k, j) => k.ally || k.r < r0[j]) && S.kids.every(k => k.ally || k.st === 'down' && k.t > 1), 'every kid down at once by your hand: the whole gang takes a big one and stays down');
    const T = atYard(1); for (const k of T.kids) { k.ally = 1; } const solo = T.kids[5]; solo.ally = 0; solo.st = 'up'; solo.t = 1e9; T.ammo = 9; let f2 = 0;
    CORE.act(T, 'throw', solo.i); run(T, 1.2, X => { f2 += X.ev.filter(e => e.k === 'flat').length; X.ev.length = 0; });
    check(f2 === 0, 'one kid left on their own is never “all of them”');
  }
  {
    // the spread: your hits on different kids one after another multiply, up to ×3; a stream on one kid stays ×1
    const S = atYard(2); S.ammo = 99; S.lv.pile = 4; for (const k of S.kids) { k.st = 'up'; k.t = 1e9; }
    for (let j = 0; j < 5; j++) { CORE.act(S, 'throw', j); run(S, .15); } run(S, 1);
    check(Math.abs(CORE.spread(S) - 3) < 1e-9, `five different kids hit in a row make a spread of ×3 (${CORE.spread(S)})`);
    const T = atYard(2); T.ammo = 99; T.lv.pile = 4; const k = T.kids[4]; k.st = 'up'; k.t = 1e9;
    for (let j = 0; j < 8; j++) { CORE.act(T, 'throw', k.i); run(T, .15); } run(T, 1);
    check(CORE.spread(T) === 1, 'a stream of snowballs on one kid keeps the spread at ×1');
  }
  {
    // every gang is graded: its first kid gives up for a fraction of what its leader takes, so a yard just reached moves at once
    const bad = CORE.YARDS.filter(Y => Y.kids[0][1] * 5 > Math.max(...Y.kids.map(k => k[1]))).map(Y => Y.name);
    check(!bad.length, 'every gang’s first kid holds out for under a fifth of its leader', bad.join(', '));
  }
  {
    // an old save (version 1) carries on: its yard, its tree, its coins and its side, the gang dealt again with what each had left
    const S = CORE.init(6); S.yard = 2; S.tier = 2; S.$ = 1234; S.lv.hard = 3; S.allies = [{ i: 0, name: 'Abe', cap: 0, y: 2, t: 1, slot: 0 }];
    S.kids = S.kids.map((k, j) => Object.assign({}, k, { i: j, R: 100, r: j === 0 ? 0 : 50, ally: j === 0 ? 1 : 0, kind: undefined })); S.kids.length = 8; for (let j = 4; j < 8; j++) S.kids[j] = Object.assign({}, S.kids[1], { i: j });
    S.phase = 'run';
    const M = CORE.migrate(JSON.parse(JSON.stringify(S)), 1);
    check(M.yard === 2 && M.$ === 1234 && M.lv.hard === 3 && M.allies.length === 1 && M.phase === 'shop', 'a version 1 save keeps its yard, coins, tree and side, and waits in the front room');
    check(M.kids.length === CORE.YARDS[2].kids.length && M.kids[0].ally && M.kids.slice(1).every(k => !k.ally && Math.abs(k.r / k.R - .5) < 1e-9) && M.kids.some(k => k.kind === 2), 'its gang is dealt again with the kinds of kid, each keeping the share of resolve left');
    let ok = true; try { CORE.act(M, 'run'); CORE.step(M, 30); } catch (e) { ok = false; } check(ok && M.kids.every(k => isFinite(k.r)), 'and plays on');
  }
  {
    /* aiming pays against an impatient thumb. The spammer (bots.spammer) taps the nearest kid seven times a second and pins
       them; the juggler has the same thumb but keeps everyone it knocked down down with one snowball each, timed to land as
       they get up, and spends the rest on whoever stands. From the same states of the eager bot's game, the juggler wears
       down more of the yard in a minute. The spammer still opens the box in about the half hour the owner took. */
    const juggle = (S, m, dt) => { m.busy = (m.busy || 0) - dt; m.t = (m.t || 0) + dt; if (m.busy > 0) return;
      if (S.phase !== 'run' || S.fin) { CORE.bots.spammer(S, m, dt); return; } if (CORE.stats(S).cata && S.cata >= 1) { CORE.act(S, 'cata'); m.busy = .15; return; }
      for (const k of S.kids) if (CORE.hittable(k)) { if (m['s' + k.i] == null) m['s' + k.i] = m.t + .3; } else m['s' + k.i] = null;
      const inAir = i => S.balls.some(b => b.by === 0 && b.tgt === i && b.T - b.t > .05), ft = k => CORE.flyT(k.z) * CORE.stats(S).fly;
      const keep = S.kids.filter(k => !k.ally && k.st === 'down' && k.t < ft(k) + .15 && !inAir(k.i)).sort((a, b) => a.t - b.t)[0];
      const up = S.kids.filter(k => CORE.hittable(k) && m['s' + k.i] <= m.t && !inAir(k.i) && !(k.kind === 3 && k.st !== 'wind')).sort((a, b) => (a.st === 'wind' ? 0 : 1) - (b.st === 'wind' ? 0 : 1) || a.z - b.z);
      const dn = S.kids.filter(k => !k.ally && k.st === 'down').sort((a, b) => a.t - b.t), k = keep || up[0] || dn[0];
      if (!k) { m.busy = .05; return; } CORE.act(S, 'throw', k.i); m.busy = 1 / 7; };
    // the owner's exploit at its plainest: one kid, nailed down until they give up, whether they stand, lie or hide
    const pinner = (S, m, dt) => { m.busy = (m.busy || 0) - dt; if (m.busy > 0) return; if (S.phase !== 'run' || S.fin) { CORE.bots.spammer(S, m, dt); return; }
      if (CORE.stats(S).cata && S.cata >= 1) { CORE.act(S, 'cata'); m.busy = .15; return; }
      let k = S.kids[m.cur]; if (!k || k.ally) { k = S.kids.filter(k => !k.ally && (CORE.hittable(k) || k.st === 'down')).sort((a, b) => a.z - b.z)[0]; if (!k) { m.busy = .05; return; } m.cur = k.i; }
      CORE.act(S, 'throw', k.i); m.busy = 1 / 7; };
    // a minute of a run (warmth no object) from one state, twelve times over with the yard's dice shaken: the share of the yard worn down
    const minute = (base, bot) => { let worn = 0; for (let r = 0; r < 12; r++) { const S = JSON.parse(JSON.stringify(base)); S.ms = (S.ms + r * 977) >>> 0; CORE.act(S, 'run'); S.warm = S.warmMax = 1e9;
      const y0 = S.yard, L0 = CORE.yardLeft(S), m = { seed: r + 3 }; for (let t = 0; t < 60 && S.yard === y0; t += .1) { bot(S, m, .1); CORE.step(S, .1); S.ev.length = 0; } worn += (S.yard === y0 ? CORE.yardLeft(S) : 1) - L0; } return worn / 12; };
    const rows = [];
    // the states: the eager bot's game as it walks into each later yard, whose whole gang is still there to choose from
    { const S = CORE.init(1), m = { seed: 7936 }; let y = 0; while (y < 4 && !CORE.done(S)) { CORE.bots.eager(S, m, .1); CORE.step(S, .1); S.ev.length = 0; if (S.yard !== y && S.phase === 'shop') { y = S.yard; const base = JSON.parse(JSON.stringify(S)); rows.push([CORE.YARDS[y].name, minute(base, juggle), minute(base, pinner), minute(base, CORE.bots.spammer)]); } } }
    const sum = j => rows.reduce((a, r) => a + r[j], 0), say = rows.map(([t, a, b, c]) => `${t}: ${(100 * a).toFixed(1)}% against ${(100 * b).toFixed(1)}% pinned, ${(100 * c).toFixed(1)}% spammed`).join('; ');
    if (REPORT) console.log('  ' + say);
    // per yard it can go either way (pinning the gang's easy first kid is a fine opening); over the four it may not
    check(rows.length === 4 && sum(1) > sum(2) * 1.2 && sum(1) > sum(3) * 1.15, `over those yards, aimed play wears down a fifth more than nailing one kid down, and more than spamming the nearest (${(100 * sum(1)).toFixed(0)}% against ${(100 * sum(2)).toFixed(0)}% and ${(100 * sum(3)).toFixed(0)}%)`);
    const sp = [1, 2, 3].map(seed => KIT.simulate(CORE, 'spammer', { seed, minutes: 90 }));
    check(sp.every(r => r.done && r.minutes >= 22 && r.minutes <= 34), 'an impatient spammer still opens the box in about half an hour (22 to 34 min)', sp.map(r => r.minutes.toFixed(1)).join(', '));
  }
  {
    // no yard ends in a long stretch against its leader alone, and the tree still has something to buy on the mountain
    const S = CORE.init(2), m = { seed: 2 * 7919 + 17 }; let t = 0, y = 0, y0 = 0, lastPlain = 0, worst = 0, lastBuy = 0;
    while (!CORE.done(S) && t < 5400) { CORE.bots.eager(S, m, .1); CORE.step(S, .1); t += .1;
      for (const e of S.ev) { if (e.k === 'join' && !e.cap) lastPlain = t; if (e.k === 'buy') lastBuy = t; } S.ev.length = 0;
      if (S.yard !== y) { worst = Math.max(worst, (t - lastPlain) / (t - y0)); y = S.yard; y0 = t; } }
    check(worst < .45, `no leader holds out alone for half their yard (at most ${(100 * worst).toFixed(0)}%)`);
    check(t - lastBuy < 300, `the tree still has something to buy in the last five minutes (last bought ${((t - lastBuy) / 60).toFixed(1)} min before the end)`);
  }
  {
    // a line comment written into the middle of a line swallows the code after it; twice in Snow Day's refinement session
    // it took a statement with it (a kid's marks, a limiter's gain): no comment in the view may be followed by a statement
    const view = flurry.tpl.slice(flurry.tpl.indexOf('<script>'));
    const bad = view.split('\n').filter(l => { const k = l.indexOf('// '); return k > 0 && /;\s*[A-Za-z_$][\w.$\[\]]*\s*(=[^=]|\()/.test(l.slice(k)); });
    check(!bad.length, 'no line comment in the view swallows a statement after it', bad.map(l => l.trim().slice(0, 90)).join(' | '));
  }
}

/* ---------------- warren ---------------- */
const warren = worlds.find(w => w.id === 'warren');
if (suites.includes('warren') && warren) {
  section('warren');
  const { CORE, KIT } = load(warren);
  {
    // every folio's horde has a way to the castle
    const bad = [];
    for (let f = 0; f < CORE.FOLIOS.length; f++) { const S = CORE.init(1); S.folio = f; const F = CORE.flow(S); const cut = F.src.filter((c, k) => !(k & 1) && F.dist[c] >= 1e9).length; if (cut || !F.src.length) bad.push(`folio ${f}: ${cut} of ${F.src.length / 2} entrances cut off`); }
    check(!bad.length, 'every folio’s horde can reach the castle from every entrance', bad.join('; '));
  }
  {
    // no rabbit is lost or made: every rabbit that came in is slain, gone home from the wall, or still on the land
    const S = CORE.init(4); S.lv = { snail: 3, treb: 1, keep: 1 }; S.folio = 4; S.ch = 1;
    CORE.act(S, 'run'); for (const t of S.tw) { const at = t.t === 'snail' ? -1 : CORE.bestSpot(S, t); if (at >= 0) CORE.act(S, 'place', t.id, at); }
    let worst = 0, k = 0;
    for (; k < 1500 && S.phase === 'run'; k++) { if (S.prep) CORE.act(S, 'go'); CORE.step(S, .1); if (k === 200) { const th = CORE.thick(S, 0); if (th) CORE.act(S, 'dragon', [th.x - 40, th.y], [th.x + 40, th.y]); } if (S.phase !== 'run') break; worst = Math.max(worst, Math.abs(S.came - (S.runKills + S.runFed + S.onMap))); }
    check(worst === 0, `the horde is conserved through waves with engines and the dragon (off by at most ${worst})`);
  }
  {
    // a folio always ends, even with nobody defending and the strongest wall, and a lost one starts over
    const S = CORE.init(2); S.lv = { wall: 3, wall2: 2, wall3: 2 }; S.folio = 11; S.ch = 3; CORE.act(S, 'run'); for (const t of S.tw) t.at = -1;
    let t = 0; while (S.phase === 'run' && t < 900) { if (S.prep) CORE.act(S, 'go'); CORE.step(S, .5); t += .5; }
    check(S.phase === 'tree' && S.folio === 11 && S.lostHere === 1, `an undefended folio is lost in ${t.toFixed(0)} s and waits to be played again`);
    const lostAt = S.cp; CORE.act(S, 'run'); check(S.wave === lostAt && S.w0 === lostAt && S.called === lostAt && S.prep === 1 && S.wall === S.wallMax, `it is taken up again at the wave that broke it (wave ${lostAt + 1}) with a whole wall, waiting for the horn`);
    check(!CORE.act(S, 'dragon', [0, 60], [40, 60]) && CORE.act(S, 'go') && S.wave === lostAt && S.called === lostAt + 1, 'and that wave comes when the horn sounds, not before');
  }
  {
    // the pause between waves: the next wave comes by itself, and calling it early pays
    const S = CORE.init(3); S.lv = { monk1: 1, arrow: 3, wall: 3 }; CORE.act(S, 'run'); for (const t of S.tw) CORE.act(S, 'place', t.id, CORE.bestSpot(S, t));
    CORE.act(S, 'go'); let k = 0; while (!S.prep && k++ < 600) CORE.step(S, .1);
    const leaf = S.leaf; check(S.prep && S.called === 1 && CORE.act(S, 'go') && S.leaf > leaf && S.wave === 1, 'once a wave is all in, the next can be called early, for leaf');
    while (!S.prep && k++ < 1200) CORE.step(S, .1); k = 0; while (S.prep && k++ < 200) CORE.step(S, .1);
    check(S.wave === 2 && k * .1 <= CORE.P.prep + .2, `left alone, the next wave comes by itself after ${(k * .1).toFixed(1)} s`);
  }
  {
    // the king's folio: held, the shrine opened, then back from the shelf with the tree and the leaf kept
    const S = CORE.init(5); S.lv = { monk1: 1, arrow: 3 }; S.folio = CORE.FOLIOS.length - 1; S.ch = 3; S.leaf = 77;
    CORE.act(S, 'run'); for (const t of S.tw) t.at = -1; S.wave = S.called = CORE.FOLIOS[S.folio].W - 1; S.pool = 0; S.prep = 0; S.kingDone = 1; S.wallMax = S.wall = 1e9;
    let k = 0; while (S.phase === 'run' && k++ < 600) CORE.step(S, .1);
    check(S.fin === 1 && S.phase === 'fin' && CORE.act(S, 'open') && CORE.done(S), 'the king’s folio held, the shrine is opened and the box is done');
    const R = CORE.revisit(JSON.parse(JSON.stringify(S)));
    check(!CORE.done(R) && R.phase === 'tree' && R.folio === CORE.FOLIOS.length - 1 && R.lv.arrow === 3 && R.leaf === S.leaf && !R.fin, 'revisit puts you before the king’s folio with the tree and the leaf kept');
    check(CORE.act(R, 'run') && R.phase === 'run' && R.prep === 1, 'and the king’s folio can be played again from there');
  }
  {
    // a line comment written into the middle of a line swallows the code after it (Snow Day's lesson)
    const view = warren.tpl.slice(warren.tpl.indexOf('<script>'));
    const bad = view.split('\n').filter(l => { const k = l.indexOf('// '); return k > 0 && /;\s*[A-Za-z_$][\w.$\[\]]*\s*(=[^=]|\()/.test(l.slice(k)); });
    check(!bad.length, 'no line comment in the view swallows a statement after it', bad.map(l => l.trim().slice(0, 90)).join(' | '));
  }
  {
    // rabbit knights (version 2): arrows glance off them, a trebuchet's stones do not, and one at the wall batters a piece out
    const rig = (tw) => { const S = CORE.init(6); S.lv = { treb: 1, monk1: 1 }; S.folio = 4; S.ch = 1; CORE.act(S, 'run');
      for (const t of S.tw) t.at = -1; for (const t of S.tw) if (tw.includes(t.t)) CORE.act(S, 'place', t.id, CORE.bestSpot(S, t));
      S.wave = S.called = CORE.FOLIOS[S.folio].W - 1; S.prep = 0; S.pool = 0; S.knP = 1; S.knT = 0; S.knI = 4; let k = 0, life = 0; while (k++ < 900 && S.phase === 'run') { CORE.step(S, .1); if (S.kn.length) life = k; if (k > 20 && !S.kn.length && !S.knP) break; } return { S, life }; };
    const arrows = rig(['monk']), stones = rig(['treb']);
    check(arrows.S.wall < arrows.S.wallMax && stones.S.wall === stones.S.wallMax, `a knight rides past an archer to the wall (wall ${arrows.S.wall.toFixed(0)} / ${arrows.S.wallMax}) but falls to a trebuchet`);
    const M = CORE.migrate({ ...CORE.init(1), kn: undefined, knP: undefined }, 1);
    check(Array.isArray(M.kn) && M.knP === 0 && CORE.version >= 2, 'a save from version 1 gains the knights’ fields');
    check(CORE.KN.slice(0, 3).every(n => !n) && CORE.KN.slice(3).every(n => n > 0), 'knights ride from the second chapter on, never in the first');
  }
  {
    // sappers (from the forest on): once a wave a molehill heaves for a few seconds and then lets out part of the wave, which
    // is neither lost nor made; a ferret may be set by it; the first two chapters have none
    const S = CORE.init(8); S.lv = { monk1: 1, ferret: 1, snail: 1, wall: 3 }; S.folio = 7; S.ch = 2; CORE.act(S, 'run'); for (const t of S.tw) if (t.t === 'monk') CORE.act(S, 'place', t.id, CORE.bestSpot(S, t));
    CORE.act(S, 'go'); let k = 0, seen = null, fer = false, worst = 0, out = 0; const T = CORE.terrain(7);
    while (k++ < 900 && S.phase === 'run' && !S.prep) { CORE.step(S, .1); if (S.sap && !seen) { seen = { ...S.sap }; const f = S.tw.find(t => t.t === 'ferret'); fer = [2, -2, CORE.GW * 2, -CORE.GW * 2].some(d => CORE.act(S, 'place', f.id, S.sap.c + d)); } if (seen && !S.sap) out = 1; if (S.phase === 'run') worst = Math.max(worst, Math.abs(S.came - (S.runKills + S.runFed + S.onMap))); }
    check(seen && seen.t > CORE.SAPW - .2 && T[seen.c] !== CORE.BRIDGE && Math.hypot(seen.x, seen.y) >= 52, 'in the forest a molehill heaves on the horde’s way, well inside the land, with a warning first', JSON.stringify(seen));
    check(fer && out && worst === 0, `a ferret may be set by the molehill, and what comes out of it is counted like the rest (off by ${worst})`);
    const E = CORE.init(8); E.lv = { monk1: 1 }; E.folio = 4; E.ch = 1; CORE.act(E, 'run'); CORE.act(E, 'go'); let any = 0; for (let j = 0; j < 400 && E.phase === 'run'; j++) { CORE.step(E, .1); if (E.sap) any = 1; }
    check(!any, 'no sappers before the forest');
  }
  {
    // two defenders with a part of their own (third refinement): the belfry's peal throws the crowd back the way it came, loses
    // nobody, and never holds a wave up for good; the bees sting a share, so most where the crowd is thick, and not a knight
    const rig = lv => { const S = CORE.init(9); S.lv = Object.assign({ wall: 3, wall2: 2 }, lv); S.folio = 4; S.ch = 1; CORE.act(S, 'run'); for (const t of S.tw) t.at = -1; const t = S.tw.find(q => q.t === 'belf' || q.t === 'skep'); if (t) CORE.act(S, 'place', t.id, CORE.bestSpot(S, t)); CORE.act(S, 'go'); return S; };
    const far = S => { const F = CORE.flow(S); let d = 0, n = 0; S.hi.forEach((i, k) => { d += F.dist[i] * S.hn[k]; n += S.hn[k]; }); return n ? d / n : 0; };
    const B = rig({ belf: 1 }), N = rig({}); let peals = 0, worst = 0, k = 0, held = 0;
    for (; k < 400 && B.phase === 'run'; k++) { CORE.step(B, .1); CORE.step(N, .1); if (B.ev.some(e => e.k === 'peal')) peals++; B.ev.length = 0; N.ev.length = 0; if (B.phase === 'run') worst = Math.max(worst, Math.abs(B.came - (B.runKills + B.runFed + B.onMap))); if (k === 250) held = far(B) - far(N); }
    check(peals > 2 && worst === 0, `the belfry peals (${peals} times in 40 s) and no rabbit is lost or made by it (off by ${worst})`);
    check(B.wall >= N.wall, `a belfry alone keeps the wall longer than nobody (${B.wall.toFixed(0)} against ${N.wall.toFixed(0)})`);
    const K1 = rig({ skep: 1 }); K1.pool = 0; K1.knP = 1; K1.knT = 0; K1.knI = 4; let stung = 0, kn = null;
    for (k = 0; k < 600 && K1.phase === 'run'; k++) { CORE.step(K1, .1); for (const e of K1.ev) if (e.k === 'knDown') stung++; K1.ev.length = 0; if (K1.kn[0]) kn = K1.kn[0]; }
    check(!stung && (!kn || kn.hp === kn.hp0), 'bees do not sting a knight in mail');
    const K2 = rig({ skep: 1 }), by = id => K2.tw.find(t => t.id === id); let bees = 0, all = 0;
    for (k = 0; k < 300 && K2.phase === 'run'; k++) { CORE.step(K2, .1); for (const e of K2.ev) if (e.k === 'kill') { all += e.n; if (by(e.by) && by(e.by).t === 'skep') bees += e.n; } K2.ev.length = 0; }
    check(bees > 20 && bees === all, `a skep’s swarm stings the crowd that passes (${bees} in 30 s)`);
  }
  {
    // version 3: fewer, larger medallions; a save from before keeps what it bought, never more than a medallion's last level
    const n = CORE.UP.reduce((a, u) => a + u.max, 0);
    check(n <= 92 && CORE.UP.every(u => u.max <= 3 && u.d && !/undefined|NaN/.test(u.d)), `the tree has ${n} medallions (92 at most), each with a line that says what it does`);
    const M = CORE.migrate({ ...CORE.init(1), lv: { arrow: 3, bow: 2, monk: 3 } }, 2);
    check(M.lv.arrow === CORE.byId.arrow.max && M.lv.bow === CORE.byId.bow.max && M.lv.monk === 3 && CORE.version === 3, 'a version 2 save with three levels of a medallion that now has two keeps two');
    check(CORE.PLACE.length === CORE.FOLIOS.length && CORE.NAMES.every(q => q[3] < CORE.FOLIOS.length), 'every folio is a named place');
  }
  {
    // a choice of two on the tree: gilding one bars the other for good, and each does what it says
    const S = CORE.init(3); S.ch = 1; S.folio = 3; S.lv = { monk1: 1, monk: 1, bow: 1, arrow: 1, treb: 1 }; S.leaf = 1e9;
    check(CORE.can(S, CORE.byId.cross) && CORE.can(S, CORE.byId.war) && CORE.act(S, 'buy', 'cross') && !CORE.can(S, CORE.byId.war) && CORE.barred(S, CORE.byId.war) && !CORE.act(S, 'buy', 'war'), 'Crossbows bars War bows');
    check(CORE.act(S, 'buy', 'bould') && !CORE.act(S, 'buy', 'grape') && CORE.stats(S).bould === 1 && CORE.stats(S).grape === 0 && CORE.stats(S).xbow === 1, 'Great boulders bars Grapeshot');
  }
  {
    // the drop of a defender dragged by touch: a touch is captured by the button it starts on, so the tray must let go of it
    // there, and the drop is judged by where the finger is, not by the element the event names
    const view = warren.tpl.slice(warren.tpl.indexOf('<script>'));
    check(/b\.releasePointerCapture\(e\.pointerId\)/.test(view) && /const onBar = e\.clientY >= \$\('bar'\)/.test(view), 'a defender dragged from the tray by touch is set down where the finger lets go');
  }
  {
    // clever play pays: the bot that looses the gifts is much quicker than one that only places towers; and the impatient
    // bot, which calls every wave at once and looses every gift at once, still takes half an hour
    const e = KIT.simulate(CORE, 'eager', { seed: 1, minutes: 150 }), st = KIT.simulate(CORE, 'stubborn', { seed: 1, minutes: 150 }), im = [1, 2].map(seed => KIT.simulate(CORE, 'impatient', { seed, minutes: 150 }));
    check(e.done && st.done && st.minutes > e.minutes * 1.04, `the gifts pay: eager ${e.minutes.toFixed(1)} min against ${st.minutes.toFixed(1)} for towers alone`);
    check(im.every(r => r.done && r.minutes >= 29), `the impatient bot takes at least half an hour (${im.map(r => r.minutes.toFixed(1)).join(', ')} min)`);
  }
  {
    // no farming: the bots never need more than four lost runs on one folio
    for (const bot of ['eager', 'casual']) { const r = KIT.simulate(CORE, bot, { seed: 2, minutes: 150 }); check(r.done && r.S.maxLost <= 5, `the ${bot} bot never loses a folio more than five times (worst ${r.S.maxLost})`); }
  }
}

/* ---------------- guests ----------------
   Unwelcome Guests, third version (November 2026): a poltergeist whose whirl follows the finger, tears loose what it
   passes and carries it round; what it carries hits people, who panic past their nerve and run out of the house. */
const guests = worlds.find(w => w.id === 'guests');
if (suites.includes('guests') && guests) {
  section('guests');
  const { CORE } = load(guests);
  const FH = CORE.FH;
  // a night with one Pemberton alone on a floor at x
  const alone = (f, x, seed = 4) => {
    const S = CORE.init(seed); CORE.act(S, 'night');
    S.people.forEach((p, k) => { if (k) p.st = 'out'; else { p.f = f; p.x = x; p.fear = 0; p.home = [f * 2 + 1, f * 2 + 1]; } });
    return S;
  };
  const run = (S, secs, fn) => { const ev = []; for (let k = 0; k < secs * 10; k++) { if (fn) fn(S, k); CORE.step(S, .1); ev.push(...S.ev); S.ev.length = 0; } return ev; };
  {
    // the whirl tears loose what it passes, and only what its grip can lift
    const S = alone(0, 900); const cand = S.th.findIndex(t => t.k === 'candle'), piano = S.th.findIndex(t => t.k === 'piano');
    const c = CORE.slotXY(cand); run(S, 1, T => CORE.act(T, 'ghost', c.x, c.y - 30));
    check(S.th[cand].st === 1, 'held over the mantel, the whirl tears the candle loose');
    run(S, 1, T => CORE.act(T, 'ghost', CORE.slotXY(piano).x, -120));
    check(S.th[piano].st === 0, 'the piano stays where it is until the organ gives the whirl the grip for it');
  }
  {
    // what spins hits whoever it passes: fright, screams, and a shove away from the whirl
    const S = alone(0, 300); const cup = S.th.findIndex(t => t.k === 'cup'), c = CORE.slotXY(cup);
    run(S, 1, T => CORE.act(T, 'ghost', c.x, c.y - 30));
    const x0 = S.people[0].x, ev = run(S, 3, T => CORE.act(T, 'ghost', T.people[0].x + 90, -150));
    const hits = ev.filter(e => e.k === 'hit').length;
    check(hits > 0 && S.people[0].fear > 0 && S.$ > 0, `swept through someone, what the whirl carries hits them (${hits} hits) and they scream`);
    check(S.people[0].x < x0, `a hit knocks them away from the whirl (${x0.toFixed(0)} → ${S.people[0].x.toFixed(0)})`);
  }
  {
    // frightened past their nerve they panic, run down the stair and out of the front door
    const S = alone(1, 600); S.people[0].fear = S.people[0].nerve * 2; S.people[0].panic = 1;
    const ev = run(S, 20); const out = ev.find(e => e.k === 'out');
    check(out && out.via === 'door' && S.people[0].st === 'out', 'in a panic they go down the stair and out of the front door');
    const T = alone(0, 40); run(T, 6);
    check(T.people[0].st === 'in', 'someone who is not in a panic does not leave by the door they stand at');
  }
  {
    // a man of science scoffs at a teacup, not at a chair
    const S = CORE.init(5); S.lv.skeptic = 1; S.ev = []; CORE.act(S, 'night');
    const prof = S.people.find(p => p.skeptic); S.people.forEach(p => { if (p !== prof) p.st = 'out'; }); prof.f = 0; prof.x = 600;
    const cup = S.th.find(t => t.k === 'cup'); cup.st = 1; cup.o = 0; cup.x = 600; cup.y = -150; cup.cd = 0; S.g.on = 1; S.g.x = 700; S.g.y = -150; S.g.tx = 700; S.g.ty = -150;
    CORE.step(S, .05); const f0 = prof.fear;
    const chair = S.th.find(t => t.k === 'chair'); chair.st = 1; chair.o = 0; chair.x = prof.x; chair.y = -150; chair.cd = 0; cup.st = 0;
    CORE.step(S, .05);
    check(f0 === 0 && prof.fear > 0, `the professor ignores a teacup and not a chair (${f0}, ${prof.fear.toFixed(1)})`);
  }
  {
    // let go: what was carried falls, crockery breaks on the floor, and everyone near it jumps
    const S = alone(0, 330); const ids = S.th.map((t, i) => i).filter(i => CORE.SLOTS[i][0] === 1 && CORE.tierOf(S.th[i]) === 0);
    run(S, 2, T => CORE.act(T, 'ghost', 690, -140)); const carried = S.th.filter(t => t.st === 1).length;
    S.people[0].x = 600; const f0 = S.people[0].fear; CORE.act(S, 'lift'); const ev = run(S, 2);
    const lands = ev.filter(e => e.k === 'land'), broke = lands.filter(e => e.broke).length;
    check(carried > 0 && lands.length === carried && broke > 0, `let go, the ${carried} things carried come down (${broke} broken)`);
    check(S.people[0].fear > f0, 'a crash beside someone frightens them');
    check(S.th.every(t => t.st === 4 || (t.y <= 0 && t.st !== 2)), 'nothing on the ground floor lands below it, and nothing stays in the air');
  }
  {
    // the whirl's ring keeps to its floor: nothing it carries goes through the ceiling or the floor
    const S = alone(2, 900); S.lv.grip = 3; S.lv.cap = 3;
    let worst = 0; run(S, 6, (T, k) => { CORE.act(T, 'ghost', 200 + 600 * Math.abs(Math.sin(k / 9)), -FH - 60 - (k % 30)); for (const t of T.th) if (t.st === 1) { const f = CORE.floorAt(T.g.y), lo = -f * FH, hi = lo - FH; worst = Math.max(worst, t.y - lo, hi - t.y); } });
    check(worst <= 0, `what spins stays inside the ghost's floor (worst ${worst.toFixed(1)})`);
  }
  {
    // the night ends: when the ghost is spent, or at dawn with ectoplasm left
    const S = alone(2, 900); S.people[0].nerve = 1e9; S.ecto = 1e9; let why = null;
    for (let k = 0; k < 2000 && !why; k++) { CORE.step(S, .1); for (const e of S.ev) if (e.k === 'dawn') why = e.why; S.ev.length = 0; }
    check(why === 'dawn' && S.phase === 'organ', 'the dawn ends a night whatever is left');
    const T = alone(2, 900); T.people[0].nerve = 1e9; let w2 = null;
    for (let k = 0; k < 900 && !w2; k++) { CORE.act(T, 'ghost', 500, -2 * FH - FH / 2); CORE.step(T, .1); for (const e of T.ev) if (e.k === 'dawn') w2 = e.why; T.ev.length = 0; }
    check(w2 === 'spent', 'a ghost held out until its ectoplasm is gone ends the night');
  }
  {
    // the organ: a pipe needs the one it grows from, and screams; and its price is paid
    const S = CORE.init(2); S.$ = 1e9; const second = CORE.PIPES.find(p => p.reg === 0 && p.n === 1), first = CORE.PIPES.find(p => p.reg === 0 && p.n === 0);
    check(!CORE.act(S, 'buy', second.id), 'a pipe cannot be bought before the one it grows from');
    check(CORE.act(S, 'buy', first.id) && CORE.act(S, 'buy', second.id) && S.$ === 1e9 - first.c - second.c, 'bought in order, each pipe costs its price');
    check(first.c <= 20, `the first pipe costs about one first night (${first.c})`);
    // a person earns less a night than the bots: the next few pipes must be cheap too, or the first nights buy nothing (the owner
    // played four nights and could afford one pipe when the second cost 240)
    const cheap = CORE.PIPES.filter(p => p.c <= 60).length;
    check(cheap >= 4, `at least four pipes cost under two first nights (${cheap})`);
    CORE.act(S, 'night'); check(!CORE.act(S, 'buy', CORE.PIPES.find(p => p.reg === 1 && p.n === 0).id), 'nothing is bought in the middle of a night');
  }
  {
    // the house's reputation is the player's to grow: rumours bring more guests, and new kinds of them
    const S = CORE.init(9); CORE.act(S, 'night'); const n0 = S.people.length; S.phase = 'organ';
    S.lv.whisper = 1; S.lv.hunter = 1; CORE.act(S, 'night');
    check(n0 === 3 && S.people.length === 3 + 3 + 3 && S.people.some(p => p.lantern), `rumours bring guests (${n0} → ${S.people.length}), and ghost hunters with lanterns`);
    // the house grows: a new floor brings its rooms and things, joined to the rest by the stair
    const T = CORE.init(9); T.$ = 1e9; for (const p of CORE.PIPES.filter(p => p.reg === 1)) CORE.act(T, 'buy', p.id);
    check(CORE.floorsOf(T).join() === '-2,-1,0,1,2,3,4' && T.th.filter(t => t.st === 0).length === CORE.SLOTS.length, `the house is built onto, from the crypt to the tower (${CORE.floorsOf(T).join()})`);
    // someone in a panic in the crypt goes up the stair to the ground floor and out of the door
    CORE.act(T, 'night'); const p = T.people[0]; T.people.forEach((q, k) => { if (k) q.st = 'out'; }); p.f = -2; p.x = 600; p.fear = p.nerve * 2; p.panic = 1;
    const ev = run(T, 25); check(ev.some(e => e.k === 'out' && e.via === 'door'), 'from the crypt, a panic runs up the stair and out of the front door');
  }
  {
    // older saves were other games in the same house; a finished game can be gone back to from the shelf
    for (const v of [1, 2, 3]) { const M = CORE.migrate({ v, seed: 3, reel: 2, people: [], lv: { ecto: 3 } }, v); check(M.v === 5 && M.reel === 0 && M.phase === 'organ' && M.people.length === 3 && M.th.length === CORE.SLOTS.length, `a save of version ${v} starts afresh`); }
    // the view takes a save of the core's own version (a view that still asked for version 4 would have thrown every save away)
    check(/saved\.v === CORE\.version/.test(guests.tpl), 'the view keeps a save of the current version');
    { // a walking leg is a leg: no silhouette swings a stick as a shin (Harold's cane once got a shoe)
      const legs = [...guests.tpl.matchAll(/^  (\w+): \[-?1, \[((?:\[-?\d+, \d+\],? ?)*)\]/gm)].map(m => [m[1], [...m[2].matchAll(/\[(-?\d+), (\d+)\]/g)].map(q => +q[2])]);
      check(legs.length >= 10 && legs.every(([, w]) => w.every(v => v >= 40)), 'every silhouette that walks swings legs, not a stick (' + legs.filter(([, w]) => w.some(v => v < 40)).map(l => l[0]).join(', ') + ')'); }
    // version 4 had pipes that are gone (the grey lady, slamming doors, fling, a stampede, bone china, a second imp): a save
    // keeps its house and its guests, and is paid back for each, at what it cost
    {
      const O = CORE.init(3); O.v = 4; O.own = { cap1: 1, reach1: 1, grey1: 1, fear1: 1, fling1: 1, slam1: 1, grip1: 1 }; O.bought = 7; O.$ = 0; O.booking = 'storm'; O.grey = null; O.slam = [0];
      const M = CORE.migrate(JSON.parse(JSON.stringify(O)), 4), back = Math.round(14 * 2.45 ** 5) + Math.round(50 * 2.2 ** 2) + Math.round(30 * 2.3 ** 2);
      check(M.v === 5 && !M.own.grey1 && !M.own.fling1 && !M.own.slam1 && M.bought === 4 && M.lv.cap === 1 && M.lv.fear === 1 && M.lv.grip === 1 && Math.round(M.$) === back && M.booking === 'quiet',
        `a version 4 save keeps its pipes and is paid ${back} back for the three that are gone (${Math.round(M.$)}, ${Object.keys(M.own)})`);
      CORE.act(M, 'night'); let ok = true; try { for (let k = 0; k < 300; k++) { CORE.act(M, 'ghost', 300 + k, -150); CORE.step(M, .1); } } catch (e) { ok = false; }
      check(ok && M.phase !== undefined, 'and plays a night afterwards');
    }
    // letting go is the big move: an eager hand that lets go over a knot of people finishes sooner than one that never does
    {
      const T = (who, seed) => { const S = CORE.init(seed), bot = CORE.bots[who], m = { seed: seed * 7919 + 17 }; let t = 0; while (!CORE.done(S) && t < 120 * 60) { bot(S, m, .1); CORE.step(S, .1); S.ev.length = 0; t += .1; } return t; };
      const a = T('eager', 1) + T('eager', 2), b = T('stubborn', 1) + T('stubborn', 2);
      check(a < b * .93, `letting go over a crowd pays: ${min(a / 2)} against ${min(b / 2)} for a hand that never lets go`);
      // and the house is not emptied every night: the ectoplasm is the limit, not the number of guests
      const S = CORE.init(4), bot = CORE.bots.eager, m = { seed: 5 }; let t = 0, n = 0, empty = 0, fr = 0;
      while (!CORE.done(S) && t < 120 * 60) { bot(S, m, .1); CORE.step(S, .1); for (const e of S.ev) { if (e.k === 'dawn') { n++; if (e.why === 'empty') empty++; } if (e.k === 'frenzy' && e.on) fr++; } S.ev.length = 0; t += .1; }
      check(empty / n > .08 && empty / n < .5, `the eager hand empties the house on some nights, not all (${empty} of ${n})`);
      check(fr / n < 1.8, `running wild is a peak, not a habit (${(fr / n).toFixed(1)} a night)`);
    }
    const S = CORE.init(7), bot = CORE.bots.eager, m = { seed: 99 }; let t = 0;
    while (!CORE.done(S) && t < 120 * 60) { bot(S, m, .1); CORE.step(S, .1); S.ev.length = 0; t += .1; }
    check(CORE.done(S), `the eager bot plays the box through (${min(t)})`);
    const p0 = CORE.progress(S), R = CORE.revisit(JSON.parse(JSON.stringify(S)));
    check(!CORE.done(R) && R.phase === 'organ' && R.bought === S.bought && CORE.floorsOf(R).length === 7, 'revisit: the house open again, as built, the organ kept');
    check(CORE.progress(R) >= p0 - .03, 'revisit does not take the shelf\'s progress back');
    let t2 = 0; while (!CORE.done(R) && t2 < 60 * 60) { bot(R, m, .1); CORE.step(R, .1); R.ev.length = 0; t2 += .1; }
    check(CORE.done(R), `the revisited box can be finished again (${min(t2)})`);
  }
}

/* ---------------- browser ---------------- */
if (suites.includes('browser')) {
  section('browser');
  let chromium = null;
  try { ({ chromium } = await import('playwright')); } catch (e) {
    for (const p of ['/opt/node22/lib/node_modules/playwright/index.mjs', '/opt/node-tools/node_modules/playwright/index.mjs']) { if (!chromium && existsSync(p)) try { ({ chromium } = await import(p)); } catch (e2) {} }
  }
  if (!chromium) console.log('  skip  (no Playwright)');
  else {
    // serve the repository ourselves, so the suite needs nothing running
    const http = await import('http');
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };
    const srv = http.createServer((q, s) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); s.end(readFileSync(f)); });
    await new Promise(r => srv.listen(0, r));
    const base = `http://127.0.0.1:${srv.address().port}/games/contents_may_vary.html`;
    const launch = process.env.HTTPS_PROXY ? { args: [`--proxy-server=${process.env.HTTPS_PROXY}`, '--proxy-bypass-list=localhost;127.0.0.1'] } : {};
    const b = await chromium.launch(launch);
    const page = async (q, w = 390, h = 844, dpr = 1) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && p.errs.push(m.text())); await p.goto(base + (q || '')); return p; };
    const until = async (p, fn, ms = 15000, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(fn, arg).catch(() => false)) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
    {
      const p = await page('');
      await p.evaluate(() => localStorage.clear()); await p.reload();
      check(await until(p, () => !document.querySelector('#title').hidden), 'a first visit shows the title box');
      await p.click('#tGo');
      check(await until(p, () => CMV.state === 'playing'), 'opening it lands in box 1');
      const stack = worlds.filter(w => !w.draft);
      check(await p.evaluate(() => CMV.save.current) === stack[0].id, `box 1 is ${stack[0].id}`);
      if (stack.length > 1) {
        await p.evaluate(() => CMV._complete(CMV.live.token, null));
        check(await until(p, () => CMV.state === 'playing' && CMV.live && CMV.live.w.n === 2), 'finishing box 1 lands in box 2');
        const sv = await p.evaluate(() => CMV.save);
        check(sv.opened[0] === stack[0].id && sv.current === stack[1].id, 'the save remembers the opened box and the open one');
        await p.reload();
        check(await until(p, () => !document.querySelector('#title').hidden && /Back in the box/.test(document.querySelector('#tGo').textContent)), 'coming back offers the open box');
        check(await p.evaluate(() => !document.querySelector('#tShelf').hidden), 'the title offers the shelf once a box is opened');
        await p.click('#tShelf');
        check(await until(p, () => !document.querySelector('#shelf').hidden && document.querySelector('#title').hidden), 'the shelf button on the title opens the shelf');
        await p.click('#shClose');
        check(await until(p, () => !document.querySelector('#title').hidden && document.querySelector('#shelf').hidden), 'closing the shelf goes back to the title');
      }
      check(p.errs.length === 0, 'no errors on the way', p.errs.join(' | '));
      await p.close();
    }
    {
      // a save from before a box was put into the stack between two opened ones (Unwelcome Guests was box 2, then
      // Keep Off the Grass took its place): the shelf offers the box never opened, and playing box 1 again goes into it
      const p = await page(''), stack = worlds.filter(w => !w.draft).map(w => w.id), draft = worlds.find(w => w.draft);
      p.on('dialog', d => d.accept());
      await p.goto(base.replace(/[^/]*$/, '__blank'));
      await p.evaluate(([a, d]) => localStorage.setItem('cmv.save', JSON.stringify({ v: 1, started: Date.now(), last: Date.now(), current: null, opened: [a, d].filter(Boolean), worlds: { [a]: { state: null, v: 0, time: 900, done: true, progress: 1 } }, replay: null })), [stack[0], draft && draft.id]);
      await p.goto(base);
      await until(p, () => !document.querySelector('#title').hidden);
      await p.click('#tShelf');
      const shelf = await p.evaluate(() => [...document.querySelectorAll('#shPlanks .kept')].map(b => b.textContent));
      check(shelf.some(t => /№ 2/.test(t) && /not opened yet/.test(t)), 'an old save whose box 2 was never opened finds it on the shelf', shelf.join(' | '));
      check(!draft || !shelf.some(t => t.includes(draft.title)), 'a draft opened in an old save is not on the shelf');
      await p.click('#shPlanks .kept:not(.closed)');
      check(!(await p.$('#shPick .primary')), 'a box with no saved state offers no going back to it, only playing it again');
      await p.click('#shPick >> text=Play it again from the start');
      if (await until(p, () => CMV.state === 'playing' && CMV.live && CMV.live.slot === 'replay')) {
        await p.evaluate(() => CMV._complete(CMV.live.token, null));
        check(await until(p, () => CMV.state === 'playing' && CMV.live && CMV.live.slot === 'main' && CMV.live.w.n === 2), 'playing box 1 again goes on into box 2 when box 2 was never opened');
        check(await p.evaluate(() => CMV.save.current) === stack[1], 'and the save holds box 2 as the open one');
      } else fail('box 1 can be played again from the shelf');
      check(p.errs.length === 0, 'no errors with an old save', p.errs.join(' | '));
      await p.close();
    }
    {
      // a save from before the one reorder (2026-11-06, Tilt first): the player had opened Starter, Keep Off the Grass
      // and Tilt and was in Snow Day. Nothing is lost, the open box stays open, and each box goes on into the first one
      // this save has not opened, whose number its way out shows.
      const p = await page(''), ids = worlds.filter(w => !w.draft).map(w => w.id);
      if (['starter', 'lawn', 'clew', 'flurry', 'warren'].every(id => ids.includes(id))) {
        const done = { state: null, v: 0, time: 1500, done: true, progress: 1 };
        const old = { v: 1, started: Date.now(), last: Date.now(), current: 'flurry', opened: ['starter', 'lawn', 'clew'], ever: ['starter', 'lawn', 'clew'],
          worlds: { starter: Object.assign({ note: 'kept' }, done), lawn: done, clew: done, flurry: { state: null, v: 0, time: 300, done: false, progress: .1 } },
          feats: { 'starter.perfect': 1, 'cmv.first': 1 }, postage: 6, perks: { x: 1, h: 0 }, printing: 1, replay: null, settings: { sound: 0, music: 0, motion: 'full' } };
        await p.goto(base.replace(/[^/]*$/, '__blank')); await p.evaluate(o => localStorage.setItem('cmv.save', JSON.stringify(o)), old);
        await p.goto(base);
        check(await until(p, () => !document.querySelector('#title').hidden && /Back in the box/.test(document.querySelector('#tGo').textContent)), 'reorder: an old save comes back to the box it was in');
        check(await p.evaluate(() => /new numbers/.test(document.querySelector('#tNote').textContent)), 'reorder: the title says once that the boxes have new numbers');
        const sv = await p.evaluate(() => CMV.save);
        check(sv.current === 'flurry' && ['starter', 'lawn', 'clew'].every(id => sv.opened.includes(id)) && sv.worlds.starter.note === 'kept' && sv.postage === 6 && sv.perks.x === 1 && sv.feats['starter.perfect'],
          'reorder: opened boxes, notes, stamps, perks and stickers are all kept', JSON.stringify(sv).slice(0, 300));
        await p.click('#tGo');
        if (await until(p, () => CMV.state === 'playing' && CMV.live && CMV.live.ready, 30000)) {
          const nextId = ids.find(id => !['starter', 'lawn', 'clew', 'flurry'].includes(id)), want = await p.evaluate(id => CMV.worlds.find(w => w.id === id).n, nextId);
          check(await p.evaluate(() => CMV.win().K.next && CMV.win().K.next.n) === want, `reorder: Snow Day's way out shows the box that really comes next (№ ${want})`);
          await p.evaluate(() => CMV._complete(CMV.live.token, null));
          check(await until(p, id => CMV.state === 'playing' && CMV.live && CMV.live.w.id === id, 30000, nextId), `reorder: finishing it goes on into the first box this save has not opened (${nextId})`);
        } else fail('reorder: the old save opens its box');
        await p.reload();
        check(await until(p, () => !document.querySelector('#title').hidden) && await p.evaluate(() => !/new numbers/.test(document.querySelector('#tNote').textContent)), 'reorder: the note is said only once');
      }
      check(p.errs.length === 0, 'no errors with a save from before the reorder', p.errs.join(' | '));
      await p.close();
    }
    {
      // a box is left and taken up again: its state goes into the save, survives a reload, and the box comes back
      // to it as it was, at any point of the game; a box opened at the very end goes on into the next one
      const p = await page('');
      const KEY = 'cmv.save', stack = worlds.filter(w => !w.draft).map(w => w.id);
      const enterWith = async (id, state, v) => {
        // (the page saves on its way out, so the hand-made save goes in from an empty page of the same origin)
        await p.goto(base.replace(/[^/]*$/, '__blank')); await p.evaluate(([KEY, id, state, v, before]) => localStorage.setItem(KEY, JSON.stringify({ v: 1, started: Date.now(), last: Date.now(), current: id, opened: before, worlds: { [id]: { state, v, time: 60, done: false, progress: .3 } }, replay: null, settings: { sound: 0, music: 0, motion: 'full' } })), [KEY, id, state, v, stack.slice(0, Math.max(0, stack.indexOf(id)))]);
        await p.goto(base);
        if (!await until(p, () => !document.querySelector('#title').hidden && /Back in the box/.test(document.querySelector('#tGo').textContent))) return false;
        await p.click('#tGo'); return until(p, () => CMV.state === 'playing' && CMV.live && CMV.live.ready, 30000);
      };
      const inner = () => p.frames().find(f => f !== p.mainFrame() && f.url() === 'about:srcdoc');
      for (const w of worlds) {
        const { CORE, KIT } = load(w);
        // early, in the middle, and seconds before the box is opened (Starter's finale, the crop circle, the last game)
        const whole = KIT.simulate(CORE, 'eager', { minutes: 150, seed: 2 }).minutes;
        for (const at of [4, 16, whole - 8 / 60]) {
          const S = JSON.parse(JSON.stringify(KIT.simulate(CORE, 'eager', { minutes: at, seed: 2 }).S));
          if (CORE.done(S)) { fail(`${w.id}: minute ${at.toFixed(1)} is still before the end`); continue; }
          if (!await enterWith(w.id, S, CORE.version)) { fail(`${w.id}: a save from minute ${at.toFixed(1)} is offered and opens`); continue; }
          const got = await inner().evaluate(() => { const S = K.debug.state(); return { lv: S.lv, earned: S.earned, end: document.body.classList.contains('end'), hold: S.hold }; });
          check(JSON.stringify(got.lv) === JSON.stringify(S.lv) && got.earned >= S.earned - 1e-6, `${w.id}: minute ${at.toFixed(1)} comes back with everything bought and earned`, JSON.stringify(got).slice(0, 200));
          if (w.id === 'starter') check(got.end === (S.act >= 4), `${w.id}: minute ${at.toFixed(1)}: the recipe box is ${S.act >= 4 ? 'put away' : 'out'}`);
          if (w.id === 'clew') check(got.hold == null, `${w.id}: minute ${at.toFixed(1)}: nobody's thumb is on the board after a reload`);
          // and once more through the shell's own save and a reload
          await p.evaluate(() => CMV.writeSave()); await p.reload();
          await until(p, () => !document.querySelector('#title').hidden); await p.click('#tGo');
          const ok = await until(p, () => CMV.state === 'playing' && CMV.live && CMV.live.ready, 30000);
          const again = ok && await inner().evaluate(() => { const S = K.debug.state(); return { lv: S.lv, earned: S.earned }; });
          check(again && JSON.stringify(again.lv) === JSON.stringify(S.lv) && again.earned >= got.earned - 1e-6, `${w.id}: minute ${at.toFixed(1)} survives the page's own save and a reload`, JSON.stringify({ ok, again, was: got.earned }).slice(0, 300));
        }
        // the box was opened, but the page closed before the trip inside: it goes on by itself
        const end = KIT.simulate(CORE, 'eager', { minutes: 150, seed: 2 }).S;
        if (!CORE.done(end)) { fail(`${w.id}: the bot reaches the end for the resume test`); continue; }
        if (!await enterWith(w.id, JSON.parse(JSON.stringify(end)), CORE.version)) { fail(`${w.id}: an opened box is offered`); continue; }
        const n = stack.indexOf(w.id) + 1;
        check(await until(p, n => CMV.save.opened.length >= n && (CMV.state === 'empty' || (CMV.live && CMV.live.w.n === n + 1)), 30000, n), `${w.id}: a box opened just before the page closed goes on into the next one`);
      }
      check(p.errs.length === 0, 'no errors while leaving and taking up boxes', p.errs.join(' | ')); if (p.errs.length) console.log('ERRS', JSON.stringify(p.errs));
      await p.close();
    }
    for (const w of worlds) for (const [q, wd, ht] of [[`?world=${w.id}`, 390, 844], [`?world=${w.id}&at=12`, 1280, 800]]) {
      const p = await page(q, wd, ht);
      check(await until(p, () => CMV.state === 'playing'), `${w.id}: ${q} starts (${wd}×${ht})`);
      await p.waitForTimeout(1500);
      check(p.errs.length === 0, `${w.id}: ${q} runs without errors`, p.errs.join(' | '));
      await p.close();
    }
    if (worlds.find(w => w.id === 'lawn')) {
      // Keep Off the Grass learns how many blades a device can draw: fed frames that the blades make slow, it
      // thins the lawn until they are quick; fed frames that are slow for some other reason, it puts back what
      // it took and leaves it there
      const p = await page('?world=lawn');
      check(await until(p, () => CMV.state === 'playing'), 'lawn: starts for the blade count');
      const f = p.frames()[1], r = await f.evaluate(() => {
        const D = K.debug, n0 = D.blades().drawn; let t = 1e7;
        const run = (ms, frames = 121) => { for (let i = 0; i < frames; i++) { t += ms(D.blades().drawn); D.watch(t); } return D.blades(); };
        let b; for (let k = 0; k < 10; k++) b = run(n => 12 + n / 2000);
        const thinned = b.drawn, quick = b.med;
        for (let k = 0; k < 4; k++) b = run(() => 40);
        return { n0, thinned, quick, after: b.drawn, lock: b.lock };
      });
      check(r.thinned < r.n0 && r.quick < 24, `lawn: a device slowed by the blades gets fewer (${r.n0} → ${r.thinned}, median ${r.quick.toFixed(0)} ms)`);
      check(r.after === r.thinned && r.lock, 'lawn: frames slow for another reason do not thin it further', JSON.stringify(r));
      check(p.errs.length === 0, 'lawn: no errors while counting blades', p.errs.join(' | '));
      await p.close();
    }
    if (worlds.find(w => w.id === 'lawn')) {
      // the owner's note (November 2026): holding the pointer still to lay a stripe on a large show lawn, an intruder came,
      // the camera swung to frame it, the ground slid under the pointer and the mower swerved across the stripes. Now the
      // held point keeps to the camera's follow of the mower, and the camera frames nothing of its own accord while held.
      // Real input on an upright phone at the County Show (large enough that the camera follows the mower).
      const p = await page('?world=lawn', 390, 844);
      check(await until(p, () => CMV.state === 'playing'), 'lawn: starts for the held stripe');
      const f = p.frames()[1];
      await f.evaluate(() => { const S = K.debug.state(); S.$ = 1e15; S.lv.ride = 1; S.gold = 1; CORE.act(S, 'buy', 'show1'); S.gold = 1; S.act = 3; CORE.act(S, 'buy', 'show2'); });
      const there = await until(f, () => { const S = K.debug.state(), c = K.debug.cam(); return S.site === 'green' && S.tier === 2 && !(c.est > 0) && getComputedStyle(document.getElementById('veil')).opacity === '0'; }, 120000);
      check(there, 'lawn: at the County Show for the held stripe');
      const box = await (await f.frameElement()).boundingBox();
      // drive onto the lawn first, then hold still ahead of the mower, up the screen
      const ms = await f.evaluate(() => { const S = K.debug.state(), L = CORE.layout(S.site, S.tier), s = L.show; S.m.x = s.x0 + 6.5; S.m.y = s.y0 + 4.5; S.pest = null; S.pestT = 999;
        for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) if (x > s.x0 + 9) { S.h[y * L.W + x] = CORE.P.cutTo; S.d[y * L.W + x] = 1; }   /* enough mown for an intruder to come */
        window.__h0 = S.h.slice(); return K.debug.mower(); });   /* what was cut before the pointer went down */
      await p.mouse.move(box.x + ms[0], box.y + ms[1] - 110); await p.mouse.down();
      await until(f, () => K.debug.state().m.go === 1, 20000);
      const t0 = await f.evaluate(() => K.debug.state().t); await until(f, t0 => K.debug.state().t > t0 + 1.5, 60000, t0);
      // something gets onto the lawn while the pointer is held
      await f.evaluate(() => { const S = K.debug.state(); S.pestT = 0; S.pestW = 99; S.m.ls = 0; });
      const r = await f.evaluate(() => new Promise(done => {
        /* the target is set in the frame before the camera moves: compare it with the follow as it stood a frame earlier */
        /* the largest step of the target against the follow from one frame to the next: a swerve is a jump of several cells,
           while the target being drawn back to the point under the finger is a glide (a third of a cell a frame at the
           software renderer's slowest frames, a quarter second each) */
        const S = K.debug.state(), c = K.debug.cam(); let last = null, pf = null, worst = 0, framed = 0, n = 0, pest = 0;
        K.loop(() => { if (n > 40) return; n++; if (S.pest) pest++; if (pf) { const rel = [S.m.tx - pf[0], S.m.ty - pf[1]]; if (last) worst = Math.max(worst, Math.hypot(rel[0] - last[0], rel[1] - last[1])); last = rel; } pf = [c.fx, c.fy];
          framed = Math.max(framed, Math.hypot(c.x - c.fx, c.y - c.fy)); if (n === 41) done({ worst, framed, pest, n }); });
      }));
      // and the target never parts from the point under the finger for long: the camera stands back (as it does for the
      // judges), the finger stays still, and within three seconds the mower is heading for what the finger is on again
      const far = await f.evaluate(([x, y]) => new Promise(done => { const S = K.debug.state(), c = K.debug.cam(), t0 = S.t; c.wd0 = c.wd; c.gd *= 1.6;
        K.loop(() => { if (S.t - t0 < 3 || done.ok) return; done.ok = 1; c.gd /= 1.6; const g = K.debug.toGround(x, y); done({ d: Math.hypot(S.m.tx - g[0], S.m.ty - g[1]) }); }); }), [ms[0], ms[1] - 110]);
      check(far.d < .6, `lawn: with the finger still and the camera moved, the target comes back to the point under the finger (${far.d.toFixed(2)} apart)`);
      await p.mouse.up();
      // the view's own finer mask of where the deck passed (four by four to a cell) has every cell the rules cut while it
      // watched, so a pass draws as the swath it was and not as a staircase of cells
      const fm = await f.evaluate(() => { const S = K.debug.state(), F = K.debug.fine(); let cut = 0, seen = 0; for (let i = 0; i < S.h.length; i++) if (window.__h0[i] > 120 && S.h[i] <= 120) { cut++; if (F.obs[i]) seen++; } return { cut, seen }; });
      check(fm.cut > 5 && fm.seen === fm.cut, `lawn: every cell cut while watched is in the view's fine mask (${fm.seen} of ${fm.cut})`);
      check(r.pest > 20 && r.worst < .6 && r.framed < 1, `lawn: an intruder comes while the pointer is held; the target never jumps (at most ${r.worst.toFixed(3)} a frame against the follow) and the camera frames nothing (${r.framed.toFixed(2)} off the follow)`, JSON.stringify(r));
      check(p.errs.length === 0, 'lawn: no errors while holding a stripe', p.errs.join(' | '));
      await p.close();
    }
    if (worlds.find(w => w.id === 'lawn')) {
      // every place Keep Off the Grass moves to is built and drawn without an error: buying a show once
      // crashed the view for a moment, between the rules moving on and the veil hiding the old place
      const p = await page('?world=lawn');
      check(await until(p, () => CMV.state === 'playing'), 'lawn: starts for the trip through its places');
      const f = p.frames()[1];
      await f.evaluate(() => { window.__frames = 0; K.loop(() => window.__frames++); });
      for (const [id, gold, site] of [['street', 0, 'street'], ['show1', 0, 'green'], ['show2', 1, 'green'], ['show3', 2, 'green'], ['race', 3, 'green'], ['show4', 4, 'green'], ['night', 5, 'field']]) {
        const ok = await f.evaluate(([id, gold]) => { const S = K.debug.state(); S.$ = 1e15; S.lv.blade = Math.max(S.lv.blade, 3); S.gold = gold; return CORE.act(S, 'buy', id); }, [id, gold]);
        const n0 = await f.evaluate(() => window.__frames);
        const moved = ok && await until(f, ([site, n0]) => K.debug.state().site === site && getComputedStyle(document.getElementById('veil')).opacity === '0' && window.__frames > n0 + 4, 120000, [site, n0]);
        check(moved, `lawn: buying ${id} moves to the ${site} and draws it`);
        check(p.errs.length === 0, `lawn: no errors on the way to ${id}`, p.errs.join(' | '));
        if (id === 'show4') {
          // the cup won: the rosette, then the teams walk out, then the whistle; the note in the cup waits for the kick-off
          await f.evaluate(() => { const S = K.debug.state(), L = CORE.layout(S.site, S.tier), s = L.show; S.pest = null; S.pestT = 999; S.gw[0] = 0;
            for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { S.h[y * L.W + x] = CORE.P.cutTo; S.d[y * L.W + x] = ((y >> 1) % 2 + 3) | ((x >> 1) % 2 + 1) << 4; } CORE.act(S, 'judge'); });   /* a chequer, as the cup asks; what the judges' button does */
          const early = await until(f, () => K.debug.state().gold === 5 && K.debug.ko().t < 0, 60000) && await f.evaluate(() => !K.debug.card('night'));
          check(early, 'lawn: the cup won, the note in it is not on the pegboard before the rosette');
          // (four minutes, not two: SwiftShader draws the green at well under a frame a second and the match clock moves at most
          // 0.25 s a frame, so two minutes ran out a frame or two short of the cue in about half the runs)
          const out = await until(f, () => K.debug.ko().t > 1.5, 240000) && await f.evaluate(() => K.debug.ko().cue === 1 && !K.debug.card('night'));
          const why = () => f.evaluate(() => JSON.stringify({ ko: K.debug.ko(), frames: window.__frames, night: !!K.debug.card('night') }));
          check(out, 'lawn: the teams walk out before the whistle, and the note still waits', out ? '' : await why());
          const on = await until(f, () => K.debug.ko().t > 9.6 && !!K.debug.card('night'), 240000);
          check(on, 'lawn: after the kick-off the note in the cup is on the pegboard', on ? '' : await why());
        }
      }
      await p.close();
    }
    if (worlds.find(w => w.id === 'china')) {
      // the card over a fallen house (its clock stood still under the jar, so it hung over the next house), and the
      // resolution, which slow frames took away for good
      const p = await page('?world=china&scene=fall', 390, 844, 2.6);
      check(await until(p, () => CMV.state === 'playing'), 'china: starts for the fall');
      const f = p.frames()[1], r = await f.evaluate(() => {
        const D = K.debug; D.hold(); let sum = false, i = 0;
        for (; i < 400 && D.state().ph !== 'jar'; i++) { D.tick(.1, 3); sum = sum || D.big(); }
        D.tick(.1, 3); const jar = D.big(), ph = D.state().ph; D.walkIn(); D.tick(.5, 15);
        return { sum, ph, jar, next: D.big(), p: D.state().p, idle: D.state().ph };
      });
      check(r.sum && r.ph === 'jar' && !r.jar, 'china: the sum stands over the fallen house and is gone at the jar', JSON.stringify(r));
      check(r.p === 1 && r.idle === 'idle' && !r.next, 'china: the next house opens without the last one\'s sum over it', JSON.stringify(r));
      const q = await f.evaluate(() => {
        const D = K.debug, top = D.sharp()[2], low = D.sharp()[1], o = { top, low };
        D.rest(1); D.slow(40, 60); o.one = D.slow(16, 120); o.once = D.sharp()[0];
        D.rest(1); D.slow(40, 120); o.less = D.sharp()[0]; return o;
      });
      check(q.top > 1.25 && q.once === q.top && q.less < q.top && q.less >= q.low, 'china: one slow stretch costs nothing, two take a little resolution', JSON.stringify(q));
      const g = await f.evaluate(() => { const D = K.debug, o = {}; o.stuck = D.slow(40, 600); D.slow(16, 400); D.rest(); D.rest(); o.after = D.sharp()[0]; o.top = D.sharp()[2]; return o; });
      check(g.stuck === g.top, 'china: a device that gets no faster by it gets its resolution back', JSON.stringify(g));
      check(p.errs.length === 0, 'china: no errors on the way into the next house', p.errs.join(' | '));
      await p.close();
      // a tap in the middle of a shard picks that shard, on a phone and a desktop, with the jar half mended (the test on the
      // canvas looked through whatever scale the last drawing had left: a Stamp one could pay for could not be bought)
      for (const [w, h] of [[390, 760], [412, 915], [844, 390], [1280, 800]]) {
        const p = await page('?world=china&scene=jar'); await p.setViewportSize({ width: w, height: h });
        await until(p, () => CMV.state === 'playing'); const f = p.frames()[1];
        await until(f, () => { const q = K.debug.shards(); return innerWidth && Object.values(q).every(a => isFinite(a[0]) && a[1] > 0); });
        const r = await f.evaluate(() => { const D = K.debug, S = D.state(); D.hold(); for (const k of ['din', 'cow', 'polish']) S.lv[k] = 1;
          for (let i = 0; i < 3; i++) D.tick(.1, 1, 1); const wrong = [], q = D.shards();
          for (const id in q) for (const [dx, dy] of [[0, 0], [5, 4], [-5, -4]]) { D.tick(.02, 1, 1); const got = D.hit(q[id][0] + dx, q[id][1] + dy); if (got !== id) wrong.push(id + '>' + got); }
          D.tick(.02, 1, 1); document.querySelector('#jar').dispatchEvent(new PointerEvent('pointerdown', { clientX: q.stamp[0], clientY: q.stamp[1], bubbles: true }));
          return { n: Object.keys(q).length, wrong, stamp: D.picked() }; });
        check(r.n === 20 && !r.wrong.length && r.stamp === 'stamp', `china: every shard of the jar answers to a tap on it (${w}×${h})`, JSON.stringify(r));
        await p.close();
      }
    }
    {
      // stickers, return to sender and the post office: the anthology's own round, played with real input
      const stack = worlds.filter(w => !w.draft).map(w => w.id);
      const p = await page('');
      p.on('dialog', d => d.accept());
      const seed = async save => { await p.goto(base.replace(/[^/]*$/, '__blank')); await p.evaluate(s => localStorage.setItem('cmv.save', JSON.stringify(Object.assign({ v: 1, started: Date.now(), last: Date.now(), current: null, opened: [], worlds: {}, replay: null, settings: { sound: 0, music: 0, motion: 'full' } }, s))), save); await p.goto(base); await until(p, () => CMV.state === 'title'); };
      const playing = id => until(p, id => CMV.state === 'playing' && CMV.live && CMV.live.ready && CMV.live.w.id === id, 60000, id);
      // a sticker shows up once the box's state earns it, and stays in the save
      await seed({ current: stack[0] }); await p.click('#tGo');
      check(await playing(stack[0]), `stickers: ${stack[0]} opens`);
      await p.evaluate(() => { const K = CMV.win().K, S = K.debug.state(); if (CMV.live.w.id === 'starter') S.best = 10; });
      if (stack[0] === 'starter') check(await until(p, () => !!CMV.save.feats['starter.streak'] && document.querySelector('#toast').classList.contains('on'), 6000), 'stickers: earning one shows it and keeps it');
      await p.keyboard.press('Escape');
      check(await until(p, () => document.querySelectorAll('#mFeats .stk').length === 5 && !/S =>/.test(document.querySelector('#mFeats').textContent)), 'stickers: the packing slip lists the box’s five by name');
      // return to sender: tape three seams along the moving box, stamp it, and the next box opens
      await p.click('#sReturn');
      check(await until(p, () => !!CMV.ret()), 'return: the button opens the taping');
      for (let k = 0; k < 3; k++) {
        let d = await p.evaluate(() => CMV.ret()); await p.mouse.move(d.ax, d.ay); await p.mouse.down();
        for (let u = .03; u <= 1.04; u += .03) { d = await p.evaluate(() => CMV.ret()); if (!d || d.k !== k) break; await p.mouse.move(d.ax + (d.bx - d.ax) * u, d.ay + (d.by - d.ay) * u); }
        await p.mouse.up();
      }
      const d = await p.evaluate(() => CMV.ret()); check(d && d.k === 3, 'return: three seams taped');
      if (d) await p.mouse.click(d.cx, d.cy);
      check(await playing(stack[1]), 'return: stamping it sends it back and opens the next box');
      const sv = await p.evaluate(() => CMV.save);
      check(sv.skipped[0] === stack[0] && sv.opened.includes(stack[0]) && sv.feats['cmv.return'], 'return: the save keeps it as returned, with its sticker', JSON.stringify([sv.skipped, sv.opened]));
      // a wobble off the seam tears the tape and the seam starts again
      await p.keyboard.press('Escape'); await p.click('#sReturn'); await until(p, () => !!CMV.ret());
      let e = await p.evaluate(() => CMV.ret()); await p.mouse.move(e.ax, e.ay); await p.mouse.down(); await p.mouse.move(e.ax + (e.bx - e.ax) * .2, e.ay + (e.by - e.ay) * .2 + 120); await p.mouse.up();
      e = await p.evaluate(() => CMV.ret()); check(e.k === 0 && e.p === 0, 'return: straying off the seam tears it');
      await p.click('#retNo'); check(await until(p, () => CMV.state === 'playing' && !CMV.ret()), 'return: Keep it goes back into the box');
      // the post office: every box open, postage for each, perks bought, the stack repacked with a head start
      await seed({ opened: stack, worlds: Object.fromEntries(stack.map(id => [id, { state: null, v: 1, time: 1500, done: true, progress: 1 }])) });
      check(await p.evaluate(() => !document.querySelector('#tPost').hidden && CMV.save.postage === 2 * CMV.worlds.length && !!CMV.save.feats['cmv.careful']), 'post: an old finished save has its postage and stickers');
      await p.click('#tPost'); await p.click('#poPerks .perk:nth-child(2) button');
      check(await p.evaluate(() => CMV.save.perks.h === 1), 'post: postage buys a head start');
      await p.click('#poRepack');
      check(await until(p, () => CMV.state === 'title' && CMV.save.printing === 2 && !CMV.save.opened.length && CMV.save.ever.length === CMV.worlds.length), 'post: repacking starts the second printing and keeps the shelf');
      await p.click('#tGo');
      check(await playing(stack[0]), 'post: the second printing opens box 1 again');
      if (stack[0] === 'starter') check(await p.evaluate(() => CMV.win().K.debug.state().t >= 100), 'post: a fresh box starts with its head start');
      check(p.errs.length === 0, 'stickers, return and post office: no errors on the way', p.errs.join(' | '));
      await p.close();
    }
    await b.close(); srv.close();
  }
}

/* ---------------- jetty ----------------
   Still Water: the fight must stay a fight for every kind, met with the tackle of its time (the owner found the line could
   not snap after the first few upgrades), and every kind's own way of fighting must do what its hint says. The measure of
   people in the rules is util/jetty/naive.mjs; here a short version of it holds the line. */
const jetty = worlds.find(w => w.id === 'jetty'), offer = worlds.find(w => w.id === 'offer');
if (suites.includes('jetty') && jetty) {
  section('jetty');
  const { CORE } = load(jetty);
  // the tackle at each kind's first meeting in the eager bot's game
  const meet = {}; { const S = CORE.init(1), m = { seed: 7 }; let t = 0;
    while (!CORE.done(S) && t < 7200) { CORE.bots.eager(S, m, .1); CORE.step(S, .1); t += .1; for (const e of S.ev) if ((e.k === 'hooked' || e.k === 'join') && !meet[e.f]) meet[e.f] = { ...S.lv }; /* met as the lead, or on a free hook of the paternoster */ S.ev.length = 0; } }
  const play = (k, lv, o, n = 60) => { const hand = CORE.hand(o); let ok = 0;
    for (let seed = 1; seed <= n; seed++) { const S = CORE.init(seed); S.caught = 20; Object.assign(S.lv, lv); S.t = CORE.DAY * (k === 'eel' || k === 'catfish' ? .75 : .3);
      CORE.fightWith(S, k, null, Math.min(CORE.castMax(S) + CORE.reach(S), 8 + CORE.kind(k)[2])); const m = {}; let ft = 0;
      while (S.phase === 'fight' && ft < 400) { hand(S, m, .05); CORE.step(S, .05); ft += .05; } if (S.phase === 'land') ok++; }
    return ok / n; };
  const holds = { react: 0, off: 9, on: 9, bow: 0, steer: 0 }, quick = { react: .3, off: .92, on: .7, bow: 1, steer: 1 }, late = { react: .6, off: .95, on: .6, bow: 1, steer: 0 };
  for (const k of ['perch', 'tench', 'crucian', 'bream', 'eel', 'carp', 'pike', 'zander', 'burbot', 'catfish', 'old']) {
    if (!meet[k]) { fail(`jetty: the eager bot meets the ${k}`); continue; }
    const h = play(k, meet[k], holds), q = play(k, meet[k], quick);
    check(h <= .7, `jetty: with the tackle it is met with, a ${k} is lost by someone who only holds (lands ${(h * 100).toFixed(0)}%)`);
    check(q >= .9, `jetty: and landed by a quick hand that lets go and leans (${(q * 100).toFixed(0)}%)`);
  }
  check(play('carp', meet.carp, late) < play('carp', meet.carp, { ...late, steer: 1 }) - .3, 'jetty: leaning against a carp’s runs keeps it out of the lilies');
  { // the moves: a run leaned against loads the line less, a jump held through is thrown, a sulk is pumped up, lilies hold a fish
    const S = CORE.init(3); CORE.fightWith(S, 'carp', 3.6, 10); const F = S.fish; F.mode = 'run'; F.mt = 5; F.dir = 1;
    CORE.act(S, 'reel', 1, 0); CORE.step(S, .05); const plain = F.tens; CORE.act(S, 'reel', 1, -1); CORE.step(S, .05); const against = F.tens; CORE.act(S, 'reel', 1, 1); CORE.step(S, .05);
    check(against < plain * .8 && F.tens > plain, `jetty: leaning against a run loads the line less, leaning with it more (${against.toFixed(2)} < ${plain.toFixed(2)} < ${F.tens.toFixed(2)})`);
    const P = CORE.init(4); CORE.fightWith(P, 'pike', 5, 10); P.fish.mode = 'jump'; P.fish.mt = 2; let why = null;
    for (let k = 0; k < 40 && P.phase === 'fight'; k++) { CORE.act(P, 'reel', 1, 0); CORE.step(P, .05); for (const e of P.ev) if (e.k === 'lost') why = e.why; P.ev.length = 0; }
    check(why === 'threw', 'jetty: a big pike held hard through a jump throws the hook');
    const C = CORE.init(5); C.lv.line = 6; C.lv.rod = 5; CORE.fightWith(C, 'catfish', 11, 10); C.fish.mode = 'sulk'; C.fish.mt = 99; C.fish.need = 3; C.fish.pump = 0; C.fish.free = 0;
    for (let k = 0; k < 80 && C.fish && C.fish.mode === 'sulk'; k++) { CORE.act(C, 'reel', k % 12 < 6 ? 1 : 0, 0); CORE.step(C, .05); }
    check(C.fish && C.fish.mode !== 'sulk', 'jetty: hold, let go, hold pumps a sulking wels off the bottom');
    const T = CORE.init(6); CORE.fightWith(T, 'tench', 1.1, 8); T.fish.lat = CORE.COVER + .5; T.fish.mode = 'run'; T.fish.dir = 1; T.fish.mt = 1; CORE.step(T, .05);
    check(T.fish.snag > 0, 'jetty: a tench that reaches the lilies is caught in them');
    for (let k = 0; k < 60 && T.fish && T.fish.snag; k++) { CORE.act(T, 'reel', 1, -1); CORE.step(T, .05); }
    check(T.fish && !T.fish.snag, 'jetty: held and leaned the other way, it is led back out');
  }
  { // the first fish comes quickly and buys something at once
    const S = CORE.init(11), m = { seed: 3 }; let t = 0; while (!S.caught && t < 120) { CORE.bots.casual(S, m, .1); CORE.step(S, .1); t += .1; }
    check(t >= 8 && t <= 35, `jetty: the casual bot lands its first fish in ${t.toFixed(0)} s`);
    check(CORE.UP.some(u => CORE.price(S, u.id) <= S.$ + 1e-9), 'jetty: and can buy something with it at once');
  }
  { // the bank rod: what hooks itself waits only so long; picked up, it is a fight like any other
    const S = CORE.init(7); S.lv.rod2 = 1; S.rod2.t = .1; CORE.step(S, .5);
    check(S.rod2.bell === 1, 'jetty: the bank rod rings when something has hooked itself');
    check(CORE.act(S, 'take2') && S.phase === 'fight' && S.rodN === 2, 'jetty: picked up, the bank rod is played by hand');
    const U = CORE.init(8); U.lv.rod2 = 1; U.rod2.t = .1; CORE.step(U, .5); CORE.step(U, CORE.wait2(U) + 1);
    check(!U.rod2.bell && U.ev.some(e => e.k === 'off2'), 'jetty: left too long, it gets off');
  }
  { // the rods on rests fish alone: what the rig can hold lands itself, anything stronger shakes free; no alarm calls the hand
    const A = CORE.init(13); A.lv.pod = 3; A.lv.rig = 1; A.t = CORE.DAY * .3; let auto = 0, free = 0, alarms = 0; const $0 = A.$;
    for (let k = 0; k < 6000; k++) { CORE.step(A, .1); for (const e of A.ev) { if (e.k === 'auto') auto++; if (e.k === 'pfree') free++; if (e.k === 'alarm') alarms++; } A.ev.length = 0; }
    check(auto > 5 && A.$ > $0 && A.caught === auto && !alarms, `jetty: the rests land what their rigs hold by themselves (${auto} landed, ${free} too strong, no alarms)`);
    // the paternoster: while a fish is on, others take the free hooks; the garland is landed and paid together
    const G = CORE.init(16); G.lv.pater = 9; G.lv.line = 9; G.lv.rod = 6; G.lv.reel = 7; G.t = CORE.DAY * .3; CORE.fightWith(G, 'bream', null, 20); const hand = CORE.hand({ react: .3, off: .92, on: .7, bow: 1, steer: 1 }); let most = 0, ft = 0; const g$ = G.$;
    while (G.phase === 'fight' && ft < 200) { hand(G, {}, .05); CORE.step(G, .05); ft += .05; if (G.fish) most = Math.max(most, G.fish.extra.length + 1); }
    check(most >= 4 && most <= CORE.hooks(G), `jetty: with the paternoster several fish are on one line at once (up to ${most} of ${CORE.hooks(G)} hooks)`);
    check(G.phase === 'land' && G.landed.more.length >= 2 && G.caught === 1 + G.landed.more.length && Math.abs(G.$ - g$ - G.landed.total) < .02, 'jetty: and the whole garland is landed, booked and paid together');
    const O = CORE.init(14); O.lv.jetty = 3; for (const f of CORE.FISH) O.log[f[0]] = { n: 1, best: 1 };
    check(!CORE.oldReady(O), 'jetty: the Old One waits for the full paternoster');
    O.lv.pater = CORE.byId.pater.max; check(CORE.oldReady(O), 'jetty: and comes once every hook is on the line');
    const V = CORE.init(15); delete V.lv.pod; delete V.lv.rig; delete V.lv.pater; delete V.pods; const M = CORE.migrate(V, 1);
    check(M.lv.pod === 0 && M.lv.rig === 0 && M.lv.pater === 0 && Array.isArray(M.pods), 'jetty: a save from before the rests and the paternoster carries on');
  }
  { // a night without a lantern passes quickly; the box can be gone back to
    const S = CORE.init(9); S.t = CORE.DAY * .66; const t0 = S.t; CORE.step(S, 10);
    check(S.t - t0 > 40, 'jetty: a night without a lantern passes six times as fast while you doze');
    const E = KITrun(CORE); const R = CORE.revisit(E);
    check(!CORE.done(R) && R.phase === 'idle' && CORE.kinds(R) >= CORE.FISH.length, 'jetty: revisit brings a finished jetty back with the book and the tackle kept');
    let met = false; for (let k = 0; k < 4000 && !met; k++) { if (R.phase === 'idle') CORE.act(R, 'cast', 1, 0); CORE.step(R, .1); if (R.phase === 'bite') { met = R.fish.k === 'old'; CORE.act(R, 'reelin'); } R.ev.length = 0; }
    check(met, 'jetty: and the Old One takes the bait in the deep again');
  }
}
/* ---------------- offer ----------------
   But Wait, There's More: the cutting itself (a plane divides a piece's sample points and nothing is lost or added), what a
   piece pays, the even cut, tough things, the demonstration and its dotted line, the microphone, a caller's vase, BUT WAIT,
   the replay, the end; and that aimed strokes earn more than waving the knife about. */
if (suites.includes('offer') && offer) {
  section('offer');
  const { CORE } = load(offer);
  const cut = (S, x, y, a, l = 2) => { const c = Math.cos(a), s = Math.sin(a); CORE.act(S, 'down', x - c * l, y - s * l); for (const k of [-.35, .35, 1]) CORE.act(S, 'move', x + c * l * k, y + s * l * k); CORE.act(S, 'up'); };
  // a stage with one thing hanging still in the air
  const stage = (k, own = [], seed = 1) => { const S = CORE.init(seed); S.taught = 1; S.own = own.slice(); CORE.act(S, 'air'); S.pc = []; S.it = {}; S.next = 1e9; S.callT = 1e9; S.micT = 1e9; S.ev = []; if (k) hang(S, k); return S; };
  const hang = (S, k, o = {}) => { S.hw = 3; S.it[++S.id] = { k, n: 1, gold: 0, vase: 0, even: 0, best: 1, left: 1, ...o }; const i = S.id; const N = CORE.P.N, a = CORE.pts(k); let c = [0, 0, 0], r = 0; for (let j = 0; j < N; j++) for (let q = 0; q < 3; q++) c[q] += a[j * 3 + q] / N; for (let j = 0; j < N; j++) r = Math.max(r, Math.hypot(a[j * 3] - c[0], a[j * 3 + 1] - c[1], a[j * 3 + 2] - c[2]));
    S.pc.push({ u: ++S.id, i, s: Array.from({ length: N }, (_, j) => j), pl: [], x: 0, y: 4, vx: 0, vy: 0, q: [0, 0, 0, 1], w: [0, 0, 0], cd: 0, d: 0, c, r }); return i; };
  const got = (S, k) => S.ev.filter(e => e.k === k);
  const hardest = Object.keys(CORE.KIND).sort((a, b) => CORE.KIND[b].h - CORE.KIND[a].h);
  { // a cut divides: every sample point is in exactly one piece, on its own side of the plane
    const S = stage('tomato', ['hone', 'price', 'fine']); for (let k = 0; k < 6; k++) { for (const p of S.pc) p.cd = 0; cut(S, S.pc[0].x, S.pc[0].y, k * 1.1); }
    const pts = S.pc.flatMap(p => p.s); check(S.pc.length > 4 && pts.length === CORE.P.N && new Set(pts).size === CORE.P.N, `offer: six strokes make ${S.pc.length} pieces, and no point of the tomato is lost or doubled`);
    const a = CORE.pts('tomato'); check(S.pc.every(p => p.s.every(i => p.pl.every(n => a[i * 3] * n[0] + a[i * 3 + 1] * n[1] + a[i * 3 + 2] * n[2] <= n[3] + 2e-3))), 'offer: what is drawn (the planes) and what is counted (the points) agree on every piece');
  }
  { // money: each piece the full price, a whole thing nothing, an even first cut double
    const take = (n, x) => { const S = stage('tomato'); for (let k = 0; k < n; k++) { for (const p of S.pc) p.cd = 0; cut(S, S.pc[0].x + x, S.pc[0].y, Math.PI / 2 + k * 1.3); } const m = S.pc.length, u = CORE.unit(S, 'tomato'); CORE.step(S, 3); return [m, S.$ / u, got(S, 'share')[0]]; };
    const [, none] = take(0, 0), [m1, one, sh] = take(1, 0), [m2, off, sh2] = take(1, .45);
    check(none === 0, 'offer: a thing nobody cuts sells for nothing');
    check(m1 === 2 && sh && sh.ok && Math.abs(one - 4) < 1e-6, `offer: cut down the middle, two halves pay double (${one.toFixed(2)} prices)`);
    check(m2 === 2 && sh2 && !sh2.ok && Math.abs(off - 2) < 1e-6, `offer: cut off centre, each piece pays the full price (${off.toFixed(2)} prices)`);
  }
  { // something hard takes several strokes, and a sharper knife fewer
    const k = Object.keys(CORE.KIND).filter(q => CORE.KIND[q].h >= 2.5 && CORE.KIND[q].v)[0], n = own => { const S = stage(k, own); let c = 0; while (S.it[S.pc[0].i].n === 1 && c < 60) { S.pc[0].cd = 0; cut(S, S.pc[0].x, S.pc[0].y, .4); c++; } return c; };
    const a = n([]), b = n(['hone', 'hone2', 'hone3']); check(a >= 3 && b < a, `offer: a ${k} takes ${a} strokes with the first knife and ${b} with a sharper one`);
  }
  { // the demonstration keeps its damage from show to show, and the dotted line counts three times
    const S = stage(); S.left = .01; CORE.step(S, .1); check(S.phase === 'demo', 'offer: when the clock runs out, the demonstration object is wheeled in'); CORE.step(S, .6);
    const D = CORE.DEMO, l = S.line; cut(S, D.x - Math.sin(l.a) * l.o, D.y + Math.cos(l.a) * l.o, l.a, 3); const on = S.hurt; CORE.step(S, .3);
    const h = S.hurt; cut(S, D.x, D.y, S.line.a + Math.PI / 2, 3); const off = S.hurt - h; check(on > 0 && Math.abs(on / off - 3) < .01, `offer: a stroke along the dotted line does three times the damage (${(on / off).toFixed(2)})`);
    const kept = S.hurt; CORE.step(S, 30); check(S.phase === 'shop' && S.hurt === kept, 'offer: what the knife has done to the tin can is still there after the show');
    CORE.act(S, 'air'); S.taught = 1; S.left = .01; CORE.step(S, .1); CORE.step(S, .6); S.hurt = CORE.CH[0].hp - .001; S.take = 5000; const $ = S.$; cut(S, D.x, D.y, S.line.a, 3);
    check(S.phase === 'broke' && S.$ - $ >= 5000 - 1e-6, 'offer: the show in which it gives way pays the evening again'); CORE.step(S, 8); check(S.phase === 'shop' && S.ch === 1 && S.hurt === 0, 'offer: and the next channel calls');
  }
  { // the microphone costs two seconds, once a stroke
    const S = stage(); S.shows = 5; S.mic = { x: 0, t: 1.5 }; const m = CORE.micAt(S), t = S.left; cut(S, m.x, m.y, 0); check(Math.abs(t - S.left - 2) < 1e-6 && got(S, 'boom').length === 1, 'offer: hitting the microphone costs two seconds');
  }
  { // a caller's vase
    const v = hit => { const S = stage(null, ['call']); const i = hang(S, 'tomato', { vase: 1 }); S.call = { k: 'vase', who: 0, n: 1, t: 7, i }; if (hit) cut(S, 0, 4, 0); CORE.step(S, 3); return S; };
    const a = v(0), b = v(1); check(a.pleased === 1 && a.$ > 0, 'offer: a vase left whole pleases its owner'); check(b.pleased === 0 && b.$ === 0 && got(b, 'cross').length === 1, 'offer: a vase that was cut does not');
  }
  { // BUT WAIT stops the clock; the replay cuts again
    const S = stage(null, ['wait']); check(!CORE.act(S, 'wait'), 'offer: BUT WAIT needs a full meter'); S.wow = 1; const t = S.left; check(CORE.act(S, 'wait') && S.pc.length === 3, 'offer: said with a full meter, things fall from above'); CORE.step(S, 3.9); check(S.left === t && S.id > 13 && S.rain === 0, 'offer: seven of them, one after the other, while the clock stands still'); CORE.step(S, 1); check(S.left < t, 'offer: until it is over');
    const R = stage(null, ['echo']); R.hw = 3; cut(R, 0, 4, 0); hang(R, 'tomato'); R.pc[0].y = 4.9; CORE.step(R, .46); check(got(R, 'cut').length > 0, 'offer: the instant replay cuts what has come into the way since');
  }
  { // aiming beats waving
    const run = aim => { let sum = 0; for (let seed = 1; seed <= 6; seed++) { const S = CORE.init(seed); S.taught = 1; S.own = ['hone', 'spot', 'toss', 'price']; S.shows = 3; const m = { seed }; CORE.act(S, 'air'); let k = 0; while (S.phase === 'air') { if (aim) CORE.bots.eager(S, m, .05); else { if (!S.stroke) CORE.act(S, 'down', -2, 3.6); k++; if (k % 4 === 0) CORE.act(S, 'move', k % 8 ? 2 : -2, 3.6 + Math.sin(k * .7) * 1.6); /* five passes a second */ } CORE.step(S, .05); S.ev.length = 0; } sum += S.take; } return sum; };
    const a = run(1), b = run(0); check(a > b, `offer: aimed strokes earn more than waving the knife across the stage (${(b / a * 100).toFixed(0)}% of it)`);
  }
  { // the end, and going back
    const E = KITrun(CORE); check(E.box === 2 && CORE.done(E) && CORE.act(E, 'tape') === false, 'offer: the tape is cut once and the box is open');
    const R = CORE.revisit(E); check(!CORE.done(R) && CORE.act(R, 'air') && R.phase === 'air' && R.own.length > 40, 'offer: revisit goes back on air with everything bought'); for (let k = 0; k < 900; k++) CORE.step(R, .1); check(R.phase === 'shop' && R.ch === CORE.CH.length - 1, 'offer: and the Moon is whole again');
  }
}
function KITrun(CORE) { const S = CORE.init(2), m = { seed: 2 }; let t = 0; while (!CORE.done(S) && t < 7200) { CORE.bots.eager(S, m, .1); CORE.step(S, .1); t += .1; S.ev.length = 0; } return S; }

/* ---------------- china ----------------
   All Breakages Must Be Paid For is a room full of rigid bodies in the rules themselves, and a bull who cannot brake. Its
   promises: a room nobody touches stands still, ramming breaks what is rammed and what it falls against, the cloth whipped
   away in time is worth more than the cloth on his horns, a pillar keeps its cracks until the house is down, nothing holds
   him fast, and the last house leads to the jar, the gift and back. */
const china = worlds.find(w => w.id === 'china');
if (suites.includes('china') && china) {
  section('china');
  const { CORE } = load(china), P = CORE.PLACE;
  const room = (p = 0, lv = {}, seed = 1) => { const S = CORE.init(seed); S.p = p; S.fl = 0; S.pil = P[p].pil.map(() => P[p].hp); Object.assign(S.lv, lv); CORE.setup(S); S.ev = []; return S; };
  const run = (S, secs, dt = .05, each) => { const ev = []; for (let t = 0; t < secs - 1e-9; t += dt) { if (each && each(S, t) === false) break; CORE.step(S, dt); ev.push(...S.ev); S.ev.length = 0; } return ev; };
  const of = (ev, k) => ev.filter(e => e.k === k);
  { // every room, awake and untouched
    const sway = P[3].sway; P[3].sway = 0;
    for (let p = 0; p < P.length; p++) {
      const S = room(p), n = S.C.length, at = S.F.map(f => [f.x, f.y, f.z]); S.ph = 'run'; S.temper = 1e9; for (const f of S.F) f.a = 1; S.B.length = 1; S.B[0].stun = 99;
      const ev = run(S, 4, .1), far = Math.max(...S.F.map((f, i) => Math.hypot(f.x - at[i][0], f.y - at[i][1], f.z - at[i][2])));
      check(S.C.length === n && !of(ev, 'brk').length && far < .15, `china: ${P[p].name} stands still while nobody touches it (${n} pieces, furniture moved ${far.toFixed(3)} m at most)`);
    }
    P[3].sway = sway;
  }
  { // nothing happens before the first touch, and one touch does not play the game
    const S = room(); run(S, 60); check(S.ph === 'idle' && S.$ === 0, 'china: he waits until he is shown the cloth');
    CORE.act(S, 'cloth', 0, 0); CORE.act(S, 'lift'); run(S, 120, .1); check(S.ph === 'jar' && S.cnt.run === 1, 'china: his temper runs out, and the run ends in a claim');
    check(!CORE.act(S, 'cloth', 0, 0) && S.ph === 'jar', 'china: at the bench there is no cloth to hold out');
  }
  // one dresser and the bull five metres off, looking at it
  const lane = (lv = {}, more = 0) => { const S = room(0, lv), d = S.F.findIndex(f => f.k === 'dresser'), keep = [d]; if (more) keep.push(S.F.findIndex((f, i) => f.k === 'dresser' && i !== d));
    const at = [[0, -1], [0, -2.35]]; const F = keep.map((i, j) => Object.assign(S.F[i], { x: at[j][0], z: at[j][1], qx: 0, qy: 0, qz: 0, qw: 1 }));
    const C = []; for (const c of S.C) { const j = keep.indexOf(c.f); if (j < 0) continue; C.push(c); } S.C = C.map(c => Object.assign(c, { f: keep.indexOf(c.f) })); S.F = F; S.B.length = 1; Object.assign(S.B[0], { x: 0, z: 4, a: Math.PI, vx: 0, vz: 0 }); return S; };
  const charge = (S, late, secs = 3) => { let up = 0; CORE.act(S, 'cloth', 0, -3); return run(S, secs, .05, () => { const b = S.B[0]; if (!up && !late && S.c && b.z < .2 + 1.12 + 1) { CORE.act(S, 'lift'); up = 1; } }); };
  { // he goes through what stands before him
    const S = lane(), n = S.C.length; CORE.act(S, 'cloth', 0, -3); const ev = run(S, 4); check(of(ev, 'ram').length > 0 && of(ev, 'brk').length > n * .5, `china: a dresser he runs into loses its china (${of(ev, 'brk').length} of ${n})`);
    check(S.take > 0 && S.$ === S.take, 'china: and every piece is paid for');
    const T = lane({ feed: 2 }, 1), other = T.C.filter(c => c.f === 1).length; CORE.act(T, 'cloth', 0, -5); const e2 = run(T, 5), hit = of(e2, 'ram').filter(e => e.f === 1).length, left = T.C.filter(c => c.f === 1).length;
    check(left < other, `china: and the dresser behind it loses some too (${other - left} of ${other}, ${hit ? 'he got there himself' : 'he never touched it'})`);
  }
  { // Olé: in time he charges on, furious, and everything pays double; too late he has the cloth and is content
    const cloth = late => { const S = room(0); S.F = []; S.C = []; for (const q of [0, 1, 2, 3]) S.C.push({ u: 9000 + q, k: 'urn', f: -1, x: (q - 1.5) * .7, y: .64, z: -2, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, st: 9, t: 0, r: .5 }); S.B.length = 1; Object.assign(S.B[0], { x: 0, z: 4, a: Math.PI });
      S.temper = 6; CORE.act(S, 'cloth', 0, 0); let up = 0, top = 0; S.temper = 6; const ev = run(S, 2.2, .05, () => { const b = S.B[0]; top = Math.max(top, b.run || 0); if (!late && !up && b.z < 1.12 + 1.5) up = CORE.act(S, 'lift'); }); return { S, ev, top }; };
    const a = cloth(0), b = cloth(1);
    check(of(a.ev, 'ole').length === 1 && !of(a.ev, 'hook').length && of(b.ev, 'hook').length >= 1 && !of(b.ev, 'ole').length, 'china: let go in time it is an Olé, held too long he has the cloth');
    check(a.top > b.top * 1.1, `china: after an Olé he is faster (${a.top.toFixed(1)} against ${b.top.toFixed(1)} m/s)`);
    check(a.S.temper > b.S.temper + .5, 'china: an Olé feeds his temper, the cloth on his horns cools it');
    const pay = f => { const S = room(0); CORE.act(S, 'cloth', 0, 0); S.fury = f; const c = S.C.find(c => c.f === -1 || c.f >= 0), v = CORE.WARE[c.k].v * (c.g ? 12 : 1); const F = c.f; c.f = -1; Object.assign(c, { x: 0, y: 3, z: 3, vx: 0, vy: -9, vz: 0, wx: 0, wy: 0, wz: 0, t: 1, st: 0 }); S.C = [c]; const ev = run(S, 1); return of(ev, 'brk')[0].v / v; };
    check(pay(0) === 1 && pay(5) === 2, 'china: while he is furious a piece pays double');
  }
  { // one accident: what breaks without a second of quiet is multiplied, and Olé after Olé pays
    const S = room(0); CORE.act(S, 'cloth', 0, 0); S.temper = 1e9; S.B[0].stun = 99; const C = S.C.slice(0, 40); S.C = C; C.forEach((c, i) => Object.assign(c, { f: -1, x: i * .37 % 1 * 4 - 2, y: 2.5, z: i * .61 % 1 * 4 - 2, vx: 0, vy: -9, vz: 0, wx: 0, wy: 0, wz: 0, t: 1, st: 0 })); const ev = run(S, 3);
    const a = of(ev, 'acc')[0]; check(a && a.n === 40 && Math.abs(a.b - of(ev, 'brk').reduce((s, e) => s + e.v, 0) * (a.m - 1)) < 1e-6 && a.m > 1.1, `china: forty pieces in one go are one accident (×${a && a.m.toFixed(2)})`);
  }
  { // pillars keep their cracks; the fourth brings the house down and opens the next one
    const S = room(0), q = P[0].pil[2]; Object.assign(S.B[0], { x: q[0], z: 5, a: Math.PI }); CORE.act(S, 'cloth', q[0], q[1] - 1.5); const ev = run(S, 3); const h = S.pil[2];
    check(of(ev, 'pil').length > 0 && h < P[0].hp, `china: he runs into a pillar and it cracks (${(100 * h / P[0].hp).toFixed(0)}% left)`);
    CORE.act(S, 'calm'); run(S, 12); check(S.ph === 'jar' && S.pil[2] <= h, 'china: the cracks are still there after the run'); CORE.act(S, 'day'); check(S.ph === 'idle' && S.pil[2] <= h && S.C.length > 100, 'china: and on the next day, when all the china is new');
    CORE.act(S, 'cloth', 0, 0); for (let i = 0; i < 4; i++) { S.pil[i] = 0; CORE.felled(S, i); } check(S.ph === 'fall', 'china: with the last pillar the house comes down'); const before = S.take, e2 = run(S, 14);
    check(S.ph === 'jar' && S.p === 1 && S.pil.every(h => h === P[1].hp) && S.last.take > before, 'china: everything left in it is paid for, and the next place has four sound pillars');
    check(of(e2, 'acc').length && of(e2, 'claim').length === 1, 'china: as one accident, in one claim');
  }
  { // nothing holds him fast: called by the cloth, he is never still for long
    let worst = 0; for (const [bot, seed] of [['casual', 4], ['eager', 5]]) { const S = CORE.init(seed), m = { seed }; let t = 0, still = 0; while (t < 12 * 60) { CORE.bots[bot](S, m, .1); CORE.step(S, .1); t += .1; S.ev.length = 0; const b = S.B[0]; if (S.ph === 'run' && S.c && b.run < .6 && !(b.hk > 0) && !(b.stun > 0) && Math.hypot(S.c.x - b.x, S.c.z - b.z) > 1.2) worst = Math.max(worst, still += .1); else still = 0; } }
    check(worst < 1.6, `china: he never stands wedged while the cloth calls him (${worst.toFixed(1)} s at most)`);
  }
  { // the tower: six storeys from below, then the jar, the cloth, the box
    const S = room(4); CORE.act(S, 'cloth', 0, 2); let floors = 0; for (let i = 0; i < 6; i++) { S.pil[0] = 0; CORE.felled(S, 0); floors += of(S.ev, 'floor').length; S.ev.length = 0; } check(floors === 5 && S.ph === 'fall', 'china: the tower loses a storey at a time, and with the sixth it falls');
    run(S, 14); check(S.ph === 'gift', 'china: after the tower there is only the jar'); check(!CORE.act(S, 'open'), 'china: nothing to open yet'); run(S, 20); check(!S.g.tap, 'china: he does not come uncalled');
    CORE.act(S, 'cloth', 0, -2); const ev = run(S, 20); check(of(ev, 'tink').length === 1 && S.g.tap > 0, 'china: shown the cloth he comes on tiptoe, and touches it once'); check(CORE.act(S, 'open') && CORE.done(S) && !CORE.act(S, 'open'), 'china: the box is opened once');
    const R = CORE.revisit(S); check(!CORE.done(R) && R.ph === 'jar' && CORE.act(R, 'day') && R.p === 4 && R.pil[0] === P[4].hp, 'china: going back, the tower stands again'); CORE.act(R, 'cloth', 0, 0); check(R.ph === 'run', 'china: and he is let in');
  }
  { // the hand matters: aimed and in time beats anywhere, and beats never letting go
    const take = bot => { let s = 0; for (let seed = 1; seed <= 3; seed++) { const S = CORE.init(seed), m = { seed }; for (let t = 0; t < 420; t += .1) { CORE.bots[bot](S, m, .1); CORE.step(S, .1); S.ev.length = 0; } s += Math.log(S.earned) + S.p; } return Math.exp(s / 3); };
    const a = take('eager'), b = take('stubborn'), c = take('blind'); check(a > b * 1.15 && a > c, `china: after seven minutes a hand that lets go in time is ahead of one that never does (${(b / a * 100).toFixed(0)}%) and of one that does not aim (${(c / a * 100).toFixed(0)}%)`);
  }
}

/* ---------------- panes ----------------
   Not Responding is one gesture, so what the gesture is worth has to stay as told: a held window eats only while it moves
   and every copy costs memory, a thrown one is free, a read-only file minds the throw and not the hand, the scanner's beam
   shuts what it meets, and a thumb that never aims gets through more slowly than one that does. */
const panes = worlds.find(w => w.id === 'panes');
if (suites.includes('panes') && panes) {
  section('panes');
  const { CORE, KIT } = load(panes);
  const desk = (pc = 0, up = {}) => { const S = CORE.init(5); S.pc = pc; S.left = CORE.PC[pc].disk; Object.assign(S.lv, up); S.ph = 'tree'; CORE.act(S, 'run'); S.f = []; S.av = null; S.sp = 1e9; return S; };
  const file = (S, k, c, h = 1e9) => { const f = { i: 9000 + S.f.length, k, c, h, m: h, t: 0 }; S.f.push(f); return f; };
  const rub = (S, x, y, secs) => { for (let t = 0; t < secs; t += .05) { CORE.act(S, 'move', x + (Math.floor(t / .1) % 2 ? 24 : -24), y); CORE.step(S, .05); } };
  { const S = CORE.init(3); CORE.step(S, 600); check(S.ph === 'run' && S.ram === CORE.val(S, 'ram') && S.rt === 0, 'panes: nothing runs down before the first touch'); }
  { // moving eats and costs, holding still does neither but for the leak
    const A = desk(), f = file(A, 'exe', 14), [x, y] = CORE.pos(A, 14); CORE.act(A, 'down', x, y); CORE.step(A, 1); check(f.h === f.m, 'panes: a window held still eats nothing');
    const r0 = A.ram; CORE.step(A, 1); const leak = r0 - A.ram; const r1 = A.ram; rub(A, x, y, 1); check(f.h < f.m, 'panes: a window that is moved eats'); check(r1 - A.ram > leak * 3, `panes: and its copies cost memory (${(r1 - A.ram).toFixed(0)} against ${leak.toFixed(0)} for a second of leak)`);
  }
  { // read-only files: the hand hardly scratches them, a throw bites double
    const held = k => { const S = desk(2), f = file(S, k, 14), [x, y] = CORE.pos(S, 14); CORE.act(S, 'down', x, y); rub(S, x, y, .5); return f.m - f.h; };
    const thrown = k => { const S = desk(2), f = file(S, k, 14), [x, y] = CORE.pos(S, 14); S.win.push({ i: 1, x, y, vx: 0, vy: 0, b: 2, s: 1, k: 'hand', q: 0 }); S.flr = 1; CORE.step(S, .1); return f.m - f.h; };
    check(held('sys') < held('txt') * .2, 'panes: a read-only file hardly minds a window held over it'); check(thrown('sys') > thrown('txt') * 1.5, 'panes: and minds a thrown one twice as much');
  }
  { // the scanner
    const S = desk(1), f = file(S, 'exe', 0, 100); f.h = 5; S.av = { x: -4, w: 0, n: 0 }; const y = 300; CORE.act(S, 'down', S.w / 2, y); const r = S.ram; let shut = 0; for (let t = 0; t < 6 && !shut; t += .05) { S.ev.length = 0; CORE.step(S, .05); shut = S.ev.some(e => e.k === 'shut' && e.h); }
    check(shut && !S.hand, 'panes: the beam shuts the window in the hand'); check(S.ram < r - CORE.val(S, 'ram') * .05, 'panes: which costs memory'); check(f.h === f.m, 'panes: and mends the files it passes');
    const T = desk(1); T.av = { x: -40, w: 3, n: 0 }; const a = file(T, 'av', 14, 1); const [x, z] = CORE.pos(T, 14); CORE.act(T, 'down', x, z); rub(T, x, z, .5); check(!T.f.includes(a) && !T.av, 'panes: eating the shield is the end of the beam');
  }
  { // out of memory, and what was eaten is kept
    const S = desk(); const [x, y] = CORE.pos(S, 14); file(S, 'txt', 14, 1); CORE.act(S, 'down', x, y); rub(S, x, y, .3); const kb = S.kb; check(kb > 0, 'panes: a file eaten is money'); rub(S, x, y, 60); check(S.ph === 'blue' && S.kb >= kb && S.last.n >= 1, 'panes: out of memory ends the run and keeps the KB');
    check(CORE.act(S, 'key') && S.ph === 'tree' && !CORE.act(S, 'buy', 'key'), 'panes: then the tree, where a later machine\'s files are not for sale yet');
    const D = desk(0); D.left = .5; file(D, 'txt', 14, 1); const [u, v] = CORE.pos(D, 14); CORE.act(D, 'down', u, v); rub(D, u, v, .3); CORE.step(D, 5); for (let i = 0; i < 100 && D.ph === 'run'; i++) CORE.step(D, .1); check(D.pc === 1 && D.last.won === 1, 'panes: the last file of a disk leads to the next machine');
    const E = desk(4, { blue: 4, dmg: 12 }); E.left = 1; file(E, 'txt', 14, 1); E.flr = 1; E.ram = .001; CORE.step(E, .1); check(E.n.save === 1 && E.out > 0, 'panes: a crash that takes the last file is counted');
  }
  { // the whole game: aiming pays, a wide screen is no shortcut, coming back works
    const play = (bot, w, h) => { const S = CORE.init(2), m = { seed: 7 }; CORE.act(S, 'screen', w, h); let t = 0; while (!CORE.done(S) && t < 7200) { CORE.bots[bot](S, m, .05); S.ev.length = 0; CORE.step(S, .05); t += .05; } return { S, t: t / 60 }; };
    const A = play('eager', 236, 440), B = play('sameflick', 236, 440), D = play('eager', 427, 237);
    check(B.t > A.t * 1.1, `panes: a thumb that never aims takes longer (${B.t.toFixed(1)} against ${A.t.toFixed(1)} min)`); check(D.t > 27 && Math.abs(D.t - A.t) < A.t * .3, `panes: a wide screen plays about as long as a tall one (${D.t.toFixed(1)} min)`);
    const R = CORE.revisit(A.S); check(!CORE.done(R) && R.ph === 'tree' && CORE.act(R, 'run') && R.f.length > 5 && CORE.done(A.S), 'panes: revisit gives a full tree and a full internet again');
  }
}

/* ---------------- perf ----------------
   Every box in a late, full moment on a phone (390×844 at twice the pixels), measured from outside the box, so every box is
   measured alike: the canvas and WebGL draws a frame (counted in every frame, the box's iframe included) and, for a box that
   draws on a 2D canvas, the main thread's work a frame in Chromium's software renderer. Each box may not grow past its budget
   below: what it measured when the budgets were set (November 2026) and about a third more. A box that slows down on purpose
   raises its budget here and says why in CONTENTS_MAY_VARY.md. Firefox on Android pays for every draw call (see the lessons),
   so a box over a thousand calls a frame is a candidate for the next pass. Needs Chromium; not in the default run.
     node test/contents_may_vary.mjs perf [--world=<id>] [--report]   */
if (suites.includes('perf')) {
  section('perf');
  let chromium = null;
  try { ({ chromium } = await import('playwright')); } catch (e) {
    for (const p of ['/opt/node22/lib/node_modules/playwright/index.mjs', '/opt/node-tools/node_modules/playwright/index.mjs']) { if (!chromium && existsSync(p)) try { ({ chromium } = await import(p)); } catch (e2) {} }
  }
  if (!chromium) console.log('  skip  (no Playwright)');
  else {
    // where each box is late and full, the budget of draw calls a frame, and of milliseconds a frame (none for WebGL boxes:
    // SwiftShader draws them at a frame a second, which says nothing about a phone)
    const LATE = {
      starter: ['&at=28', 2000, 40], lawn: ['&at=26', 20, 0], clew: ['&scene=board5', 550, 15],
      flurry: ['&scene=crowd', 1200, 0], warren: ['&scene=crowd', 1300, 40], guests: ['&scene=crowd', 200, 10], jetty: ['&scene=min40', 45, 0], panes: ['&scene=crowd5', 400, 16], offer: ['&scene=crowd', 600, 0], china: ['&scene=crowd', 125, 0]
    };
    const http = await import('http');
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };
    const srv = http.createServer((q, s) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); s.end(readFileSync(f)); });
    await new Promise(r => srv.listen(0, r));
    const base = `http://127.0.0.1:${srv.address().port}/games/contents_may_vary.html`;
    const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    for (const w of worlds) {
      const L = LATE[w.id]; if (!L) continue;
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await ctx.addInitScript(() => {
        window.__calls = 0; window.__frames = 0;
        const wrap = (P, names) => { if (!P) return; for (const n of names) { const f = P.prototype[n]; if (f) P.prototype[n] = function () { window.__calls++; return f.apply(this, arguments); }; } };
        wrap(window.CanvasRenderingContext2D, ['fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage', 'fillText', 'strokeText', 'putImageData']);
        wrap(window.WebGL2RenderingContext, ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']);
        wrap(window.WebGLRenderingContext, ['drawArrays', 'drawElements']);
        const raf = window.requestAnimationFrame; window.requestAnimationFrame = function (fn) { return raf.call(window, t => { window.__frames++; fn(t); }); };
      });
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.goto(base + '?world=' + w.id + L[0]);
      let fr = null; for (let k = 0; k < 120 && !fr; k++) { fr = p.frames().find(f => f.url() === 'about:srcdoc'); if (!fr) await p.waitForTimeout(250); }
      await p.waitForTimeout(12000);
      const cdp = await ctx.newCDPSession(p); await cdp.send('Performance.enable');
      const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      const m0 = await metric(), c0 = await fr.evaluate(() => [window.__calls, window.__frames]);
      await p.waitForTimeout(5000);
      const m1 = await metric(), c1 = await fr.evaluate(() => [window.__calls, window.__frames]);
      const frames = Math.max(1, c1[1] - c0[1]), calls = Math.round((c1[0] - c0[0]) / frames), ms = (m1.TaskDuration - m0.TaskDuration) * 1000 / frames;
      if (REPORT) console.log(`  ${w.id}: ${calls} draws a frame${L[2] ? `, ${ms.toFixed(1)} ms a frame` : ''} (${frames} frames in 5 s)`);
      check(!errs.length, `${w.id}: a late scene runs without errors`, errs.join(' | '));
      check(calls <= L[1], `${w.id}: at most ${L[1]} draw calls a frame late in the box (${calls})`);
      if (L[2]) check(ms <= L[2], `${w.id}: at most ${L[2]} ms of work a frame late in the box (${ms.toFixed(1)})`);
      // Unwelcome Guests: a crowd that the rules stack on one spot is drawn standing apart (spread in the view), by at
      // most 60 units, so pairs drawn closer than 40 are a good deal fewer than pairs the rules put that close
      if (w.id === 'guests') {
        const r = await fr.evaluate(async () => { let a = 0, b = 0, mx = 0; for (let k = 0; k < 20; k++) { const S = K.debug.state(), sp = K.debug.spread(); mx = Math.max(mx, ...sp.map(Math.abs));
          const L = S.people.map((q, i) => ({ f: q.f, x: q.x, d: q.x + sp[i] })).filter((q, i) => S.people[i].st === 'in' && !(S.people[i].climb > 0));
          for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i].f === L[j].f) { if (Math.abs(L[i].x - L[j].x) < 40) a++; if (Math.abs(L[i].d - L[j].d) < 40) b++; }
          await new Promise(res => setTimeout(res, 150)); } return [a, b, mx]; });
        if (REPORT) console.log(`  guests: pairs closer than 40, by the rules ${r[0]}, as drawn ${r[1]}; the largest shift ${r[2].toFixed(1)}`);
        check(r[0] > 20 && r[1] < r[0] * .8 && r[2] <= 60.01, `guests: a crowd is drawn standing apart, by 60 at most (${r[1]} of ${r[0]} close pairs left, shift ${r[2].toFixed(1)})`);
      }
      await ctx.close();
    }
    await b.close(); srv.close();
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
