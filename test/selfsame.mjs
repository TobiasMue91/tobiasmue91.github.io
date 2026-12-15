#!/usr/bin/env node
// Test suite for games/selfsame.html.
//
// Runs the page's DOM-free <script id="core"> block (the rules and the 24 rooms) in Node. The
// page shows what the core says: a step the core refuses is drawn as a bump, a paradox flashes
// the echo it would break, and the par on every room card is a claim the core has to back.
// No browser, no server.
//
//   node test/selfsame.mjs              # everything (about two seconds)
//   node test/selfsame.mjs rules rooms  # named suites only
//   node test/selfsame.mjs --page=x.html
//
// Suites: rules, rooms, par.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : dflt; };
const PAGE = opt('page', join(HERE, '..', 'games', 'selfsame.html'));
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ['rules', 'rooms', 'par'];

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.SS = SS; this.ROOMS = ROOMS;', ctx);
const { SS, ROOMS } = ctx;

const room = (map, H = 12, extra = {}) => Object.assign({ name: 'test', H, map }, extra);
const play = (g, s) => { for (const a of s) { const r = g.act(a); if (!r.ok) return r; } return { ok: true }; };

if (suites.includes('rules')) {
  section('rules');
  // a shutter with nobody on its plate: the step is refused and costs no turn
  {
    const g = new SS.Game(room(['#######', '#S.AX.#', '##a####', '#######']));
    check(g.act('R').ok, 'walk onto floor');
    const r = g.act('R');
    check(!r.ok && r.why === 'blocked', 'closed shutter refuses the step', JSON.stringify(r.why));
    check(g.acts.length === 1, 'a refused step does not use a turn');
    check(g.act('U').why === 'blocked', 'walls refuse steps');
    check(g.act('E').why === 'nothing', 'Use with nothing there is refused');
  }
  // standing on the plate opens the shutter, stepping off shuts it
  {
    const R = room(['#######', '#S.AX.#', '##a####', '#######']);
    const g = new SS.Game(R);
    play(g, 'RD');
    check(SS.power(g.L, g.world).on.a, 'a self on a plate powers its channel');
    play(g, 'U');
    check(!SS.power(g.L, g.world).on.a, 'stepping off unpowers it');
    // with an echo parked on the plate, you walk through
    const h = new SS.Game(R);
    play(h, 'RD'); check(h.endHour(), 'end hour');
    check(h.past.length === 1 && h.acts.length === 0, 'the hour becomes an echo');
    const r = play(h, 'WRRR');
    check(r.ok && h.won, 'the echo holds the door and you leave', JSON.stringify(r));
    check(h.loops() === 2 && h.code() === 'RD/WRRR', 'loops and solution code', h.code());
  }
  // a paradox: you power an iris shut in front of the echo that walked through it
  {
    const g = new SS.Game(room(['#######', '#S.p.X#', '##a####', '#######']));
    play(g, 'WRR'); check(g.endHour(), 'end hour 1');
    check(play(g, 'RD').ok, 'you step aside onto the plate');
    const r = g.preview('W');
    check(!r.ok && r.why === 'paradox' && r.who.length === 1 && r.who[0] === 0, 'closing the iris on echo 1 is a paradox', JSON.stringify(r.why) + ' ' + JSON.stringify(r.who));
    check(g.act('W').ok === false && g.acts.length === 2, 'and is refused without a turn');
    check(g.stuck() === true, 'the plate is already powered, so every action breaks the echo: stuck');
    check(g.undo() === 'turn' && g.preview('D').ok, 'undo is the way out');
  }
  // the hour ends by itself, undo crosses back into it
  {
    const g = new SS.Game(room(['#####', '#S.X#', '#####'], 3));
    play(g, 'WWW');
    check(g.preview('W').why === 'hour', 'after H turns nothing more can be done this hour');
    check(g.endHour(), 'end the full hour');
    check(g.undo() === 'hour' && g.acts.join('') === 'WWW' && g.past.length === 0, 'undo goes back into the last hour');
    check(g.undo() === 'turn' && g.acts.length === 2, 'and then a turn');
    g.restart(); check(g.loops() === 1 && g.turns() === 0, 'restart');
  }
  // older selves have the right of way on a tile both want; the gate is shared
  {
    const g = new SS.Game(room(['######', '#S..X#', '######']));
    play(g, 'RR'); g.endHour();
    check(g.world.pos[0] === g.world.pos[1], 'every self starts on the gate');
    const r = g.act('R');
    check(!r.ok && r.why === 'blocked', 'the older self takes the tile both step to', JSON.stringify(r.why));
    check(play(g, 'WR').ok && g.world.pos[1] === g.world.pos[0] - 1, 'and you follow it a turn later, onto the tile it leaves');
  }
  // replay of a bad code is refused
  check(SS.replay(ROOMS[0], 'UUUU') === null, 'a code with a refused step does not replay');
}

if (suites.includes('rooms')) {
  section('rooms');
  check(ROOMS.length === 24, '24 rooms', String(ROOMS.length));
  const names = new Set();
  ROOMS.forEach((r, i) => {
    const tag = `room ${i + 1} ${r.name}`;
    check(!names.has(r.name), tag + ': unique name (saves are keyed by name)'); names.add(r.name);
    let L; try { L = SS.parse(r); } catch (e) { fail(tag + ': parses', e.message); return; }
    check(r.par >= 1 && r.H >= 1 && r.hint && r.chapter, tag + ': has par, H, hint, chapter');
    for (const ch of L.chans) check(L.doors.some(d => L.ch[d] === ch), tag + `: channel ${ch} drives a door`);
    const g = SS.replay(r, r.sol);
    check(g && g.won, tag + ': its solution wins', r.sol);
    if (!g) return;
    check(g.loops() === r.par, tag + `: in par (${r.par}) hours`, String(g.loops()));
    check(r.sol.split('/').every(h => h.length <= r.H), tag + ': no hour longer than H');
  });
}

if (suites.includes('par')) {
  section('par');
  // Exhaustive search over all hours at once: world j holds selves 0..j, and self i must have the
  // same outcome in every world it lives in. Prove k = par-1 hours cannot reach the exit.
  function solvable(R, k) {
    const L = SS.parse(R), H = L.H, ACTS = SS.ACTS;
    const dist = new Array(L.w * L.h).fill(1e9), q = [L.exit]; dist[L.exit] = 0;
    while (q.length) { const p = q.shift(); for (const d of 'UDLR') { const n = SS.nb(L, p, d); if (n < 0 || dist[n] < 1e9) continue; const kd = L.kind[n]; if (kd === 'wall' || kd === 'void' || kd === undefined) continue; dist[n] = dist[p] + 1; q.push(n); } }
    const w0 = []; for (let j = 0; j < k; j++) w0.push(SS.initWorld(L, j + 1));
    let layer = new Map([[w0.map(SS.key).join('#'), w0]]);
    for (let t = 0; t < H; t++) {
      const next = new Map();
      for (const ws of layer.values()) {
        const acts = new Array(k), outs = new Array(k), res = new Array(k);
        const rec = i => {
          for (const a of ACTS) {
            acts[i] = a;
            const r = SS.turn(L, ws[i], acts.slice(0, i + 1));
            let ok = true; for (let j = 0; j < i; j++) if (r.out[j] !== outs[j]) { ok = false; break; }
            if (!ok) continue;
            const o = r.out[i];
            if (o[0] === 'b' || o.startsWith('ex:')) continue;
            if (i < k - 1 && r.w.pos[i] === L.exit) continue;
            outs[i] = o; res[i] = r.w;
            if (i < k - 1) { if (rec(i + 1)) return true; continue; }
            if (res[k - 1].pos[k - 1] === L.exit) return true;
            if (dist[res[k - 1].pos[k - 1]] > H - t - 1) continue;
            const key = res.map(SS.key).join('#'); if (!next.has(key)) next.set(key, res.slice());
          }
          return false;
        };
        if (rec(0)) return true;
      }
      layer = next; if (!layer.size) break;
    }
    return false;
  }
  ROOMS.forEach((r, i) => {
    if (r.par < 2) return;
    if (r.par <= 2) check(solvable(r, r.par), `room ${i + 1} ${r.name}: the search does find ${r.par} hours (it is not vacuous)`);
    const t0 = Date.now(), ok = !solvable(r, r.par - 1);
    check(ok, `room ${i + 1} ${r.name}: cannot be done in ${r.par - 1} hours (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    if (process.env.VERBOSE) console.log(`  room ${i + 1} ${r.name}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  });
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
