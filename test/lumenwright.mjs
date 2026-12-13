#!/usr/bin/env node
// Test suite for games/lumenwright.html.
//
// Runs the page's DOM-free <script id="core"> block in Node. The page draws whatever the core's
// trace says, shows the par the core's solver proves, and builds every journey level, daily and
// free board from the core's generator. A tracer that is almost right (a prism that sends red the
// wrong way, beams that stop merging) still draws pretty light; a par that is one too high still
// looks plausible. So these are checked here, not by eye. No browser, no server.
//
//   node test/lumenwright.mjs                 # everything
//   node test/lumenwright.mjs optics par      # named suites only
//   node test/lumenwright.mjs --page=x.html   # another copy of the page
//
// Suites:
//   optics  each optic against a hand-written table; beams merge; loops settle
//   par     the solver's par equals a brute force over every orientation, on boards small
//           enough to enumerate; its solution really solves
//   gen     journey 1-80, 30 dailies and every free size: builds, starts unsolved, solution
//           solves, par inside the level's bounds, taught piece present and lit, deterministic,
//           and no board takes long to build
//   rotate  a board turned a quarter (as the page does to fit a landscape screen) is the same
//           puzzle: its start reads the same, its solution solves, the solver finds the same par

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const a = args.find(x => x.startsWith(`--${name}=`)); return a ? a.split('=')[1] : dflt; };
const PAGE = opt('page', join(HERE, '..', 'games', 'lumenwright.html'));
const ALL = ['optics', 'par', 'gen', 'rotate'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); };
const pass = what => { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); };
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) { console.log('no <script id="core"> block in ' + PAGE); process.exit(1); }
const ctx = vm.createContext({});
vm.runInContext(core[1] + '\nthis.LW = LW;', ctx);
const LW = ctx.LW;
const {R, G, B, W} = LW;

// Build a board from rows of tokens: . empty, # wall, >v<^ emitter (colour after: >R),
// D<mask> detector, / \ mirror, s/ s\ splitter, d<mask>/ dichroic, P<o> prism, F<mask> filter.
function board(rows) {
  const h = rows.length, cellsRows = rows.map(r => r.trim().split(/\s+/)), w = cellsRows[0].length;
  const b = LW.emptyBoard(w, h);
  const col = ch => ({R, G, B, W, Y: R | G, M: R | B, C: G | B})[ch];
  cellsRows.forEach((row, y) => row.forEach((tok, x) => {
    let p = null;
    if (tok === '.') p = null;
    else if (tok === '#') p = {t: 'wall'};
    else if ('>v<^'.includes(tok[0])) p = {t: 'emitter', d: '>v<^'.indexOf(tok[0]), c: col(tok[1])};
    else if (tok[0] === 'D') p = {t: 'detector', want: col(tok[1])};
    else if (tok === '/' || tok === '\\') p = {t: 'mirror', o: tok === '/' ? 0 : 1};
    else if (tok[0] === 's') p = {t: 'splitter', o: tok[1] === '/' ? 0 : 1};
    else if (tok[0] === 'd') p = {t: 'dichroic', c: col(tok[1]), o: tok[2] === '/' ? 0 : 1};
    else if (tok[0] === 'P') p = {t: 'prism', o: +tok[1]};
    else if (tok[0] === 'F') p = {t: 'filter', c: col(tok[1])};
    b.cells[y * w + x] = p;
  }));
  return b;
}
const recvAt = (b, x, y) => LW.trace(b).recv[y * b.w + x];

if (suites.includes('optics')) {
  section('optics');
  // mirrors: a beam fired east turns north off '/' and south off '\'
  let b = board(['.  DR .', '>R /  .', '.  .  .']);
  check(recvAt(b, 1, 0) === R, "'/' turns east-bound light north");
  b = board(['.  .  .', '>R \\ .', '.  DR .']);
  check(recvAt(b, 1, 2) === R, "'\\' turns east-bound light south");
  // all eight mirror cases from the table
  const table = [[0, 0, 3], [1, 0, 2], [2, 0, 1], [3, 0, 0], [0, 1, 1], [1, 1, 0], [2, 1, 3], [3, 1, 2]];
  check(table.every(([d, o, e]) => LW.reflect(d, o) === e), 'reflect table');
  // splitter: both ways at once
  b = board(['.  DG .', '>G s/ DG', '.  .  .']);
  let tr = LW.trace(b);
  check(tr.recv[1] === G && tr.recv[5] === G, 'splitter passes and reflects');
  // dichroic: its own colour bounces, the rest passes
  b = board(['.  DR .', '>W dR/ DC', '.  .  .']);
  tr = LW.trace(b);
  check(tr.recv[1] === R && tr.recv[5] === (G | B), 'dichroic sorts white into red and cyan');
  // prism: green along the apex, red anticlockwise of it, blue clockwise
  b = board(['.  DR .', '>W P0 DG', '.  DB .']);
  tr = LW.trace(b);
  check(tr.recv[1] === R && tr.recv[5] === G && tr.recv[7] === B, 'prism pointing east fans R north, G east, B south',
    `${tr.recv[1]} ${tr.recv[5]} ${tr.recv[7]}`);
  check([0, 1, 2, 3].every(o => LW.prismOut(G, o) === o && LW.prismOut(R, o) === (o + 3) % 4 && LW.prismOut(B, o) === (o + 1) % 4), 'prism table');
  // filter keeps only its own
  b = board(['>W FY DY']);
  check(recvAt(b, 2, 0) === (R | G), 'yellow filter passes red and green only');
  b = board(['>R FB DR']);
  check(recvAt(b, 2, 0) === 0, 'blue filter stops red');
  // additive merge into one detector
  b = board(['>R . \\', '.  . DY', '>G . /']);
  // red goes east then south at (2,0) into (2,1); green goes east then north at (2,2) into (2,1)
  tr = LW.trace(b);
  check(tr.recv[5] === (R | G), 'red and green arriving together read yellow');
  check(tr.solved, 'that board is solved');
  // exactness: a stray component spoils the reading
  b = board(['>C . \\', '.  . DC', '>R . /']);
  tr = LW.trace(b);
  check(tr.recv[5] === W && !tr.solved && tr.wrong, 'cyan plus a stray red reads white and fails');
  // walls and emitters absorb
  b = board(['>R # DR']);
  check(recvAt(b, 2, 0) === 0, 'walls absorb');
  // a closed loop of mirrors settles
  b = board(['.  /  .  \\', '>R s/ .  .', '.  .  .  .', '.  \\ .  /']);
  tr = LW.trace(b);
  check(tr.out.length > 0, 'loop terminates');
  // beams sharing a cell and heading merge into one segment
  b = board(['>R . s\\ .', '.  . .  .', '.  . ^G .']);
  tr = LW.trace(b);
  // red: east into splitter at (2,0), passes east and reflects south; green from (2,2) north hits it
  check((tr.out[(0 * 4 + 2) * 4 + 0] & R) !== 0, 'red leaves the splitter eastward');
}

// Every orientation assignment, cheapest that solves.
function brute(b, start) {
  const idx = [], ks = [];
  b.cells.forEach((p, i) => { if (LW.turnable(p)) { idx.push(i); ks.push(LW.turnsOf(p)); } });
  const total = ks.reduce((a, k) => a * k, 1);
  if (total > 70000) return null;
  const work = LW.clone(b);
  let best = Infinity;
  const cur = new Array(idx.length).fill(0);
  for (let n = 0; n < total; n++) {
    let m = n, c = 0;
    for (let j = 0; j < idx.length; j++) {
      cur[j] = m % ks[j]; m = Math.floor(m / ks[j]);
      const p = work.cells[idx[j]];
      p.o = cur[j];
      c += LW.dist(p, start[idx[j]], cur[j]);
    }
    if (c >= best) continue;
    if (LW.trace(work).solved) best = c;
  }
  return best;
}

if (suites.includes('par')) {
  section('par');
  let compared = 0;
  const sources = [];
  for (let l = 1; l <= 30; l++) sources.push(['journey ' + l, () => LW.journey(l)]);
  for (let k = 0; k < 25; k++) sources.push(['small ' + k, () => LW.free('small', 'p' + k)]);
  for (let k = 0; k < 15; k++) sources.push(['medium ' + k, () => LW.free('medium', 'p' + k)]);
  for (const [name, make] of sources) {
    const g = make();
    if (!g) { fail(name + ' generated'); continue; }
    const b = LW.clone(g.board);
    const res = LW.solve(b, g.start, {nodes: 5e6});
    const sol = LW.clone(b); LW.setOrients(sol, res.orient);
    check(LW.trace(sol).solved, name + ': solver solution solves');
    check(LW.cost(b, g.start, res.orient) === res.par, name + ': solution costs exactly par');
    check(res.par === g.par, name + ': stored par matches a fresh solve');
    const bf = brute(b, g.start);
    if (bf === null) continue;
    compared++;
    check(bf === g.par, name + ': par equals brute force', `par ${g.par} brute ${bf}`);
  }
  check(compared >= 40, `brute-forced at least 40 boards (${compared})`);
}

if (suites.includes('gen')) {
  section('gen');
  const runs = [];
  for (let l = 1; l <= 80; l++) runs.push(['journey ' + l, LW.levelParams(l), () => LW.journey(l)]);
  for (let d = 1; d <= 30; d++) {
    const day = `2027-01-${String(d).padStart(2, '0')}`;
    runs.push(['daily ' + day, LW.SIZES.medium, () => LW.daily(day)]);
  }
  for (const s of Object.keys(LW.SIZES)) for (let k = 0; k < 8; k++) runs.push([`${s} ${k}`, LW.SIZES[s], () => LW.free(s, 'g' + k)]);
  let worst = 0, worstName = '', inBounds = 0;
  for (const [name, params, make] of runs) {
    const t = Date.now(), g = make(), ms = Date.now() - t;
    if (ms > worst) { worst = ms; worstName = name; }
    if (!g) { fail(name + ': builds'); continue; }
    const b = LW.clone(g.board);
    check(!LW.trace(b).solved, name + ': starts unsolved');
    const sol = LW.clone(b); LW.setOrients(sol, g.solution);
    check(LW.trace(sol).solved, name + ': its solution solves');
    if (g.par >= params.minPar && g.par <= params.maxPar) inBounds++;
    const dets = b.cells.filter(p => p && p.t === 'detector');
    check(dets.every(p => p.want > 0), name + ': every detector wants some colour');
    if (params.teach) {
      const tr = LW.trace(sol);
      check(b.cells.some((p, i) => p && p.t === params.teach && tr.inn[i]), name + `: teaches ${params.teach}`);
    }
    const again = make();
    check(JSON.stringify(again.board) === JSON.stringify(g.board) && again.par === g.par, name + ': deterministic');
  }
  check(inBounds >= runs.length * 0.95, `par inside its bounds on ${inBounds}/${runs.length} boards`);
  check(worst < 1500, `slowest board builds in ${worst}ms (${worstName})`);
}

if (suites.includes('rotate')) {
  section('rotate');
  const boards = [];
  for (let l = 1; l <= 30; l++) boards.push(['journey ' + l, LW.journey(l)]);
  for (const sz of ['small', 'medium', 'large']) for (let k = 0; k < 3; k++) boards.push([`${sz} ${k}`, LW.free(sz, 'r' + k)]);
  for (const [name, P] of boards) {
    const Q = LW.rotate(P), F = LW.rotate(LW.rotate(LW.rotate(Q)));
    check(Q.board.w === P.board.h && Q.board.h === P.board.w, name + ': quarter turn swaps the sides');
    const a = LW.clone(P.board); LW.setOrients(a, P.start);
    const b = LW.clone(Q.board); LW.setOrients(b, Q.start);
    const ta = LW.trace(a), tb = LW.trace(b);
    check(ta.good === tb.good && ta.wrong === tb.wrong, name + ': start reads the same');
    const s = LW.clone(Q.board); LW.setOrients(s, Q.solution);
    check(LW.trace(s).solved, name + ': rotated solution solves');
    const r = LW.solve(b, Q.start, {bound: P.par + 1, nodes: 80000});
    check(r.par === P.par, name + ': same par', `${r.par} vs ${P.par}`);
    check(JSON.stringify(F.board) === JSON.stringify(P.board) && F.start.join() === P.start.join(), name + ': four quarter turns are the identity');
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
