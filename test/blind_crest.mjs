#!/usr/bin/env node
// Test suite for games/blind_crest.html (Loose Chippings, time trials on moorland roads in the manner of Trackmania).
//
// Runs the page's DOM-free <script id="core"> in Node: road notes, the car, the clock, the bots that set the medals and
// drive the ghosts, the road of the day. A grip number nudged moves every medal on 25 roads; a note read differently
// changes roads people have shared by link. Neither shows on a first look at the page.
//
//   node test/blind_crest.mjs                 # everything, about 30 s on four cores
//   node test/blind_crest.mjs car hands       # named suites only
//   node test/blind_crest.mjs --times         # prints the line `const TIMES = ...` for the page, after a change to a road or to the car
//   node test/blind_crest.mjs --page=path.html
//
// Suites:
//   notes   - every kind of note is read, nonsense is refused, the same notes and seed give the same road, no road of the
//             25 runs into itself, each has a gate and a finish, a road that does cross itself is caught
//   car     - an idle car stays; gas, brake, reverse; a slide turns tighter than grip and costs speed; gravel and ice hold
//             less than tar; heather slows but never traps; a wall scrubs speed and holds; a loop taken fast is driven, taken
//             slowly it is not, and with the wheel let go it is left as straight as it was entered; a bank grips more and has its
//             rail outside; a long jump set down on the wheels is no crash; a turbo pad is reported once
//   hands   - nobody steers but the player: with the gas held and the wheel let go the car leaves every road at its first bend,
//             and without gas it does not move
//   clock   - gates count in order and between two steps; a run repeated with the same input gives the same time to the
//             millisecond; back to the last gate keeps the speed, asked twice it stands; a skipped gate does not count and is
//             reported at once
//   sight   - no piece of the world that shows is left undrawn, whatever the shape of the screen
//   start   - whoever reverses from the start stays on tar, is stopped by the barrier and can drive off again, on every road; the heap
//             behind it cannot be driven through from the moor either; the road behind the start touches no other stretch
//   medals  - the baked times are what the bots drive today, on every road; the ladder falls from author to last rival,
//             and a player with keys that are down or up and eyes 160 ms behind gets round every road: cleanly on the first ones
//   ghosts  - a tape survives packing, follows the drive to a hand's breadth and ends where the finish is
//   daily   - sixty days: a road each, the same for everybody, none runs into itself, and a sample of them can be driven

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {Worker, isMainThread, parentPort, workerData} from 'worker_threads';
import {cpus} from 'os';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url)), args = isMainThread ? process.argv.slice(2) : workerData.args;
const pageArg = args.find(a => a.startsWith('--page=')), PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'blind_crest.html');
const html = readFileSync(PAGE, 'utf8'), m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!m) { console.log('no <script id="core"> in ' + PAGE); process.exit(1); }
const box = {Math, console, btoa, atob}; vm.createContext(box); vm.runInContext(m[1] + '\nthis.BC = BC;', box);
const BC = box.BC, KMH = 3.6, make = (notes, seed = 5) => { const T = BC.buildRoad(notes, seed); BC.buildLand(T); return T; };
const NONE = {steer: 0, gas: false, brake: false}, GAS = {steer: 0, gas: true, brake: false};
const roadOf = r => make(r.notes, r.seed);

// What a road takes: drivers of every skill, the best clean one signs it off, seven of them become the rivals.
function fit(T, list = BC.SKILLS.map((_, i) => i)) {
    const res = []; for (const i of list) { const r = BC.simulate(T, BC.SKILLS[i], false, 100); if (r.time && !r.resets) res.push([r.time, i]); }
    if (!res.length) return null; res.sort((a, b) => a[0] - b[0]); const a = res[0][0], p = BC.LADDER.map(l => res.filter(x => x[0] <= a * l + 1).pop()); return [a, p.map(x => x[1]), p.map(x => x[0])];
}
// A person with a keyboard: each key is down or up, held for 70 ms at least, and the eye is `delay` behind.
function person(T, {delay = .16, care = .85} = {}) {
    const run = BC.newRun(T), P = BC.plan(T, {grip: care, line: .55, drift: 0}), late = [], n = Math.round(delay / BC.DT), c = run.car, inp = {steer: 0, gas: true, brake: false}; let i = T.start, key = 0, hold = 0, off = 0, slow = 0;
    while (!run.done && run.t < 120) {
        let b = i, bd = 1e9; for (let j = Math.max(0, i - 20); j < Math.min(T.n, i + 30); j++) { const e = (c.x - T.px[j]) ** 2 + (c.y - T.py[j]) ** 2 + (c.z - T.pz[j]) ** 2; if (e < bd) { bd = e; b = j; } } i = b;
        const v = c.speed, look = 9 + v * .42, L = delay * .8; let j = b; while (j < T.n - 1 && T.s[j] - T.s[b] < look) j++; const k = Math.min(P.m - 1, Math.round(j / P.STEP));
        const dx = P.X[k] - c.x - c.vx * L, dy = P.Y[k] - c.y - c.vy * L, dz = P.Z[k] - c.z - c.vz * L, a = Math.atan2(dx * c.rx + dy * c.ry + dz * c.rz, dx * c.fx + dy * c.fy + dz * c.fz) + (c.wx * c.ux + c.wy * c.uy + c.wz * c.uz) * (delay * .8 + .04);
        hold -= BC.DT; const d = .055 * (key ? .35 : 1), w = a > d ? 1 : a < -d ? -1 : 0; if (w !== key && hold <= 0) { key = w; hold = .07; }
        const now = P.v[Math.min(P.m - 1, Math.round((b + v * (delay + .05) / 1.6) / P.STEP) + 1)]; late.push([key, v < now + 1, v > now + (Math.abs(c.st) > .27 ? 9 : 3) && c.wheels > 0]);
        const o = late.length > n ? late.shift() : [0, true, false]; inp.steer = o[0]; inp.gas = o[1] && !o[2]; inp.brake = o[2]; BC.advance(run, inp); if (c.off > 0) off += BC.DT;
        slow = c.speed < 4 && run.t > 2 || c.off > 4 ? slow + BC.DT : 0; if (c.gone > .6 || slow > 1.5) { BC.respawn(run); i = run.saved ? run.savedAt : T.start; slow = 0; late.length = 0; }
    }
    return {time: run.time, off, resets: run.resets};
}

const JOBS = {
    fit: id => fit(roadOf(BC.ROADS.find(r => r.id === id))),
    person: id => { const T = roadOf(BC.ROADS.find(r => r.id === id)); return [.78, .85, .92].map(care => person(T, {care})); },
    day: n => { const r = BC.daily(n), f = fit(roadOf(r), BC.FITTERS); return f && f[0]; }
};
if (!isMainThread) { parentPort.on('message', ([n, job, x]) => parentPort.postMessage([n, JOBS[job](x)])); }
else await main();

async function pool(tasks) {
    const out = [], n = Math.min(tasks.length, Math.max(2, Math.min(6, cpus().length))); let next = 0;
    await Promise.all(Array.from({length: n}, () => new Promise((done, bad) => { const w = new Worker(fileURLToPath(import.meta.url), {workerData: {args}}); const go = () => { if (next >= tasks.length) { w.terminate(); return done(); } const i = next++; w.postMessage([i, ...tasks[i]]); }; w.on('message', ([i, r]) => { out[i] = r; go(); }); w.on('error', bad); go(); })));
    return out;
}

async function main() {
    const ids = BC.ROADS.map(r => r.id);
    if (args.includes('--times')) { const r = await pool(ids.map(id => ['fit', id])); console.log('const TIMES = ' + JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, r[i]]))) + ';'); return; }
    let bad = 0, good = 0; const check = (c, what, more = '') => { if (c) good++; else { bad++; console.log('  FAIL  ' + what + (more !== '' ? '\n          ' + more : '')); } };
    const roll = (run, inp, s) => { for (let i = 0; i < s / BC.DT; i++) BC.advance(run, inp); return run.car; }, fresh = notes => BC.newRun(make(notes));
    const S = {
        notes() {
            const T = make('s90 l5.80 r3.60b =dirt s40+3 j40,-3,-3 s80+0 c /12 s50w t or s40 =ice l2.150 s60'); for (const k of ['curve', 'gap', 'check', 'turbo', 'loop', 'surf', 'width', 'finish']) check(T.pieces.some(p => p.k === k), 'reads ' + k);
            for (const w of ['x5', 'l7.90', 'l3', 'j50', '=mud', 's', '<b>', 'l3.90bb']) { let e = 0; try { BC.parse(w); } catch (x) { e = 1; } check(e, 'refuses ' + w); }
            const a = make('s90 l5.80 s60', 9), b = make('s90 l5.80 s60', 9); check(a.land.H.every((v, i) => v === b.land.H[i]) && a.length === b.length, 'same notes and seed, same road');
            check(BC.clash(BC.buildRoad('s100 l3.90 s60 l3.90 s60 l3.90 s120')) >= 0, 'a road across itself is caught'); check(BC.ROADS.length === 25 && new Set(BC.ROADS.map(r => r.name)).size === 25 && new Set(ids).size === 25, '25 roads, no name twice');
            for (const r of BC.ROADS) { const R = BC.buildRoad(r.notes, r.seed); check(BC.clash(R) < 0, r.id + ' does not run into itself', R.pieces[Math.max(0, BC.clash(R))].word); check(R.gates.length >= 2 && R.gates[R.gates.length - 1].finish, r.id + ' has a gate and a finish'); check(R.length > 700 && R.length < 2600, r.id + ' takes less than a minute', R.length | 0); }
        },
        car() {
            let r = fresh('s300 s300'), c = roll(r, NONE, 3); check(c.speed < .3 && Math.abs(c.y - r.T.py[r.T.start]) < 1, 'an idle car stays', c.speed);
            c = roll(r, GAS, 2); const v2 = c.speed * KMH; check(v2 > 95 && v2 < 140, 'two seconds of gas', v2); c = roll(r, GAS, 6); check(c.speed * KMH > 240, 'eight seconds of gas', c.speed * KMH);
            const from = c.speed; let t = 0; while (c.speed > 2 && t < 5) { roll(r, {steer: 0, gas: false, brake: true}, .1); t += .1; } check(t > 1 && t < 3, `brakes from ${from * KMH | 0}`, t); c = roll(r, {steer: 0, gas: false, brake: true}, 2); check(c.vx * c.fx + c.vz * c.fz < -3, 'the brake held on becomes reverse');
            const bend = (surf, slide) => { const q = fresh(`=${surf} s300 s300 s300`); roll(q, GAS, 1.2); Object.assign(q.car, {vx: q.car.fx * 40, vz: q.car.fz * 40}); const h0 = Math.atan2(q.car.vx, q.car.vz); roll(q, {steer: 1, gas: true, brake: false}, .22); if (slide) roll(q, {steer: 1, gas: true, brake: true}, .05); roll(q, {steer: 1, gas: true, brake: false}, .55); const a = Math.atan2(q.car.vx, q.car.vz) - h0; return {turn: Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), v: q.car.speed, off: q.car.off}; };
            const g = bend('road'), s = bend('road', 1), d = bend('dirt'), i = bend('ice'); check(s.turn > g.turn * 1.02 && s.v < g.v, 'a slide turns tighter and costs speed', JSON.stringify([g, s])); check(g.turn > d.turn * 1.15 && d.turn > i.turn * 1.4, 'tar holds more than gravel, gravel more than ice', [g.turn, d.turn, i.turn].join(' '));
            r = fresh('s300 s300 s300'); BC.place(r.T, r.car, 60, 26); c = r.car; Object.assign(c, {vx: c.fx * 60, vz: c.fz * 60}); roll(r, GAS, 3); check(c.speed < 42 && c.speed > 8, 'heather slows but never traps', c.speed * KMH);
            r = fresh('s300w s300w'); BC.place(r.T, r.car, 60, 6.5); c = r.car; Object.assign(c, {vx: c.fx * 58 + c.rx * 22, vz: c.fz * 58 + c.rz * 22}); let hit = 0; for (let k = 0; k < 120; k++) { BC.advance(r, GAS); hit = Math.max(hit, c.hit); } check(hit > 3 && Math.abs(c.u) < r.T.hw[c.i] + .3 && c.speed > 25, 'a wall holds and lets go', [hit, c.u, c.speed].join(' '));
            const loop = v => { const q = fresh('s60 or s120'); const e = q.T.pieces.findIndex(p => p.k === 'loop'), k = q.T.piece.indexOf(e) - 4; BC.place(q.T, q.car, k); const w = q.car; Object.assign(w, {vx: w.fx * v, vy: w.fy * v, vz: w.fz * v}); let top = 0; const D = BC.newDriver(q.T, BC.SKILLS[9]); D.i = k; for (let n = 0; n < 6 / BC.DT; n++) { BC.advance(q, v > 40 ? BC.drive(D, w) : NONE); if (w.uy < -.9 && w.wheels) top = 1; } return top && q.T.piece[w.i] > e; }; check(loop(62), 'a loop taken fast is driven'); check(!loop(22), 'a loop taken slowly is not');
            const round = b => { const q = fresh(`s60 l5.170${b} s60`); const k = q.T.piece.indexOf(2) + 30; BC.place(q.T, q.car, k); const w = q.car; Object.assign(w, {vx: w.tx || w.fx * 74, vy: w.fy * 74, vz: w.fz * 74}); const D = BC.newDriver(q.T, {grip: 2, drift: 0}); D.i = k; let far = 0; for (let n = 0; n < 1.6 / BC.DT; n++) { BC.advance(q, {...BC.drive(D, w), gas: true, brake: false}); far = Math.max(far, Math.abs(w.u)); } return far; }; check(round('b') < round('') - .5, 'a bank grips more than a flat bend', [round('b'), round('')].join(' '));
            // three things that once spoiled the feel: a clean landing that counted as a crash, a loop that threw a straight car at its wall, the rail on the inside of the bank
            for (const id of ['b3', 'b4', 'n2', 'a5']) { const T = roadOf(BC.ROADS.find(r => r.id === id)), q = BC.newRun(T), D = BC.newDriver(T, BC.SKILLS[8]); let far = 0, crash = 0; while (!q.done && q.t < 60) { BC.advance(q, BC.drive(D, q.car)); far = Math.max(far, q.car.land); crash = Math.max(crash, q.car.hit); } check(far > 1 && crash < 2.5, id + ': a long jump set down on the wheels is no crash', [far, crash].join(' ')); }
            for (const [notes, v] of [['s60 or s120', 55], ['s60 ol s120', 55], ['s60 or s120', 65]]) { const q = fresh(notes), e = q.T.pieces.findIndex(p => p.k === 'loop'), k = q.T.piece.indexOf(e) - 4, w = q.car; BC.place(q.T, w, k); Object.assign(w, {vx: w.fx * v, vy: w.fy * v, vz: w.fz * v}); let wall = 0; while (q.T.piece[w.i] <= e && q.t < 6) { BC.advance(q, GAS); wall = Math.max(wall, w.hit); } check(q.T.piece[w.i] > e && !wall && Math.abs(w.u) < 6, `${notes} at ${v}: straight in, straight out, the wheel let go`, [w.u, wall].join(' ')); }
            for (const [notes, out] of [['s60 r5.120b s60', -1], ['s60 l5.120b s60', 1]]) { const T = make(notes), i = T.piece.indexOf(2) + 20; check(!!(T.flag[i] & (out > 0 ? 2 : 4)) && !(T.flag[i] & (out > 0 ? 4 : 2)) && T.ry[i] * out > .1, notes + ': bank and rail are on the outside'); }
            { const q = fresh('s80 t s300'); let n = 0, pushed = 0; for (let k = 0; k < 8 / BC.DT; k++) { BC.advance(q, GAS); n += q.car.over; if (q.car.boost > 0) pushed++; } check(n === 1 && pushed > 0, 'a turbo pad is reported once, not in every step after it', n); }
        },
        hands() {
            for (const r of BC.ROADS) { const T = roadOf(r), run = BC.newRun(T), first = T.pieces.findIndex(p => p.k === 'curve'), end = T.spans.length && T.piece.lastIndexOf(first); let side = 0, left = false; const c = run.car, h0 = Math.atan2(c.fx, c.fz); let turned = 0; while (run.t < 14 && c.i <= end + 5 && !left) { BC.advance(run, GAS); if (!c.hit && !left && T.piece[c.i] < first) turned = Math.max(turned, Math.abs(Math.atan2(c.fx, c.fz) - h0)); side = Math.abs(c.u); if (side > T.hw[c.i] - 1.2) left = true; } check(left && T.piece[c.i] <= first, r.id + ': wheel let go, the car runs straight off at the first bend', `piece ${T.piece[c.i]} of ${first}, u ${c.u.toFixed(1)}`); check(turned < .02 || T.pieces.slice(0, first).some(p => p.k === 'loop'), r.id + ': and does not turn a hair before it', turned); }
            const r = fresh('s80 l4.90 s60'); roll(r, {steer: 1, gas: false, brake: false}, 3); check(r.car.speed < .3 && !r.gate, 'no gas, no movement');
        },
        clock() {
            const T = roadOf(BC.ROADS[0]), a = BC.simulate(T, BC.SKILLS[4], true), b = BC.simulate(T, BC.SKILLS[4]); check(a.time === b.time && a.time > 0, 'the same drive takes the same time', [a.time, b.time].join(' ')); check(a.splits.length === T.gates.length && a.splits.every((t, i) => !i || t > a.splits[i - 1]) && a.splits[a.splits.length - 1] === a.time, 'splits in order, the last one is the time');
            const run = BC.newRun(T), D = BC.newDriver(T, BC.SKILLS[4]); while (!run.gate) BC.advance(run, BC.drive(D, run.car)); const v = run.car.speed; for (let i = 0; i < 260; i++) BC.advance(run, NONE); const t = run.t; check(BC.respawn(run) === 'fly' && Math.abs(run.car.speed - v) < 1e-9, 'back to the gate at the speed it was passed with'); check(BC.respawn(run) === 'stand' && run.car.speed === 0 && run.t === t, 'asked twice: from a standstill, and the clock goes on');
            const s = BC.newRun(T); BC.place(T, s.car, T.gates[1].i - 3); s.car.vx = s.car.fx * 40; s.car.vz = s.car.fz * 40; roll(s, GAS, 1); check(!s.done && !s.splits.length, 'the finish without the gate does not count');
            { const q = BC.newRun(T); BC.place(T, q.car, T.gates[0].i - 6, T.hw[T.gates[0].i] + 9); const w = q.car; w.vx = w.fx * 40; w.vz = w.fz * 40; let told = 0; for (let k = 0; k < 2 / BC.DT; k++) if (BC.advance(q, GAS) === 'missed') told++; check(told === 1 && !q.gate, 'a gate driven past says so, once', told); let wrong = 0; for (const r of BC.ROADS) { const U = roadOf(r), k = BC.newRun(U), E = BC.newDriver(U, BC.SKILLS[8]); while (!k.done && k.t < 60) if (BC.advance(k, BC.drive(E, k.car)) === 'missed') wrong++; } check(!wrong, 'and never on a clean run', wrong); }
            check(BC.fmt(83456) === '1:23.456' && BC.gap(-120) === '\u22120.120' && BC.gap(5) === '+0.005', 'how times are written'); const M = BC.medalTimes(20000); check(M.gold === 21200 && M.silver === 24000 && M.bronze === 30000 && BC.medalFor(20000, 20000) === 4 && BC.medalFor(21201, 20000) === 2 && BC.medalFor(30001, 20000) === 0 && BC.medalFor(0, 20000) === 0, 'medals stand at 6, 20 and 50 per cent');
        },
        sight() {
            // a ball that touches the picture must be drawn; the page once left out the ground under the car on phones held upright
            const box = html.match(/const M4 = \{[\s\S]*?\n\};/); check(!!box, 'the page has its matrices'); const M4 = vm.runInNewContext('(' + box[0].slice(11, -1) + ')', {Math, Float32Array}), rnd = BC.rng(7); let lost = 0, kept = 0, far = 0;
            for (const [w, h] of [[390, 844], [844, 390], [1280, 720], [360, 560]]) for (const fov of [1, 1.35, 1.6]) for (const shift of [null, [0, .17]]) { const eye = [3, 5, -4], M = M4.mul(M4.persp(fov, w / h, .25, 2600, shift), M4.look(eye, [6, 3.5, 5], [0, 1, 0])), S = BC.sides(M);
                for (let n = 0; n < 3000; n++) { const r = 5 + rnd() * 45, o = [eye[0] + (rnd() - .5) * 200, eye[1] + (rnd() - .5) * 60, eye[2] + (rnd() - .5) * 200, r]; let shows = false; for (let k = 0; k < 24 && !shows; k++) { const a = rnd() * 6.283, z = rnd() * 2 - 1, q = Math.sqrt(1 - z * z), x = o[0] + r * q * Math.cos(a), y = o[1] + r * z, e = o[2] + r * q * Math.sin(a), W = M[3] * x + M[7] * y + M[11] * e + M[15]; shows = W > .25 && Math.abs(M[0] * x + M[4] * y + M[8] * e + M[12]) < W && Math.abs(M[1] * x + M[5] * y + M[9] * e + M[13]) < W; } const s = BC.seen(S, o); if (shows && !s) lost++; if (s) kept++; else far++; } }
            check(!lost, 'nothing that shows is left out, upright or sideways', lost); check(far > kept * .5, 'and what is behind is', [kept, far].join(' '));
        },
        start() {
            const BACK = {steer: 0, gas: false, brake: true}, list = [...BC.ROADS, ...Array.from({length: 20}, (_, i) => BC.daily(20800 + i))]; let long = 0;
            for (const r of list) {
                const T = roadOf(r), run = BC.newRun(T), c = run.car, S = T.shut; let off = 0; for (let k = 0; k < 14 / BC.DT; k++) { BC.advance(run, BACK); off = Math.max(off, c.off); }
                const gap = c.z - 1.95 - S.z - S.a1; check(!off && Math.abs(gap) < .5 && c.y > 0 && c.uy > .99, r.id + ': reversing ends at the barrier, on tar', [off, gap, c.y].join(' ')); roll(run, GAS, 3); check(c.speed > 25 && !run.missed, r.id + ': and forward again', c.speed);
                let near = 1e9; for (let i = 0; i < T.lead; i++) for (let j = T.start + 24; j < T.n; j++) if (T.py[j] < 12) near = Math.min(near, Math.hypot(T.px[j], T.pz[j] - T.pz[i]) - T.hw[j]); check(near >= 17, r.id + ': no other stretch near the road behind the start', near); check(T.s[T.lead] === 0 && T.lead % 6 === 0, r.id + ': metres count from where the notes begin'); if (T.lead) long++;
            }
            check(long > list.length * .8, 'most roads have room for it', long); const q = fresh('s300 s300'), w = q.car, S = q.T.shut; BC.place(q.T, w, 0); w.z = S.z - 16; w.y = BC.landY(q.T.land, 0, w.z) + .6; Object.assign(w, {vx: 0, vz: 30}); roll(q, GAS, 1.5); check(w.z < S.z + S.a0, 'no way through the heap from behind', w.z - S.z);
        },
        async medals() {
            const res = await pool([...ids.map(id => ['fit', id]), ...ids.map(id => ['person', id])]), sums = {};
            ids.forEach((id, i) => { const r = BC.ROADS[i], f = res[i], h = res[i + 25]; check(f && f[0] === r.a && f[1].join() === r.k.join() && f[2].join() === r.t.join(), id + ': the times in the page are the ones driven today (else: --times)', JSON.stringify([r.a, f]));
                check(r.t.every((t, k) => !k || t >= r.t[k - 1]) && r.t[2] <= r.a * 1.06 + 1 && r.t[4] <= r.a * 1.2 + 1 && r.t[6] <= r.a * 1.5 + 1 && r.t[6] > r.a * 1.3, id + ': seven rivals, one inside each medal', r.t.join(' '));
                const done = h.filter(x => x.time); check(done.length >= (id[0] === 'b' || id[0] === 'q' || id[0] === 'w' ? 3 : 1), id + ': a person gets there', h.map(x => x.time).join(' ')); const s = sums[id[0]] = sums[id[0]] || {off: 0, n: 0, silver: 0}; for (const x of h) { s.off += x.off; s.n++; if (x.time && x.time <= r.a * 1.2) s.silver++; } });
            check(sums.b.off / sums.b.n < 1.2, 'a person stays on the first five roads', (sums.b.off / sums.b.n).toFixed(2) + ' s in the heather a run'); check(sums.b.silver >= 8, 'and gets silver there more often than not', sums.b.silver + ' of 15'); if (process.env.VERBOSE) console.log(sums);
        },
        ghosts() {
            for (const id of ['b4', 'n3']) { const T = roadOf(BC.ROADS.find(r => r.id === id)), r = BC.simulate(T, BC.SKILLS[8], true), P = BC.unpackTape(BC.packTape(r.tape)), o = new Float64Array(9), run = BC.newRun(T), D = BC.newDriver(T, BC.SKILLS[8]); let far = 0; check(P.n === r.tape.n, id + ': nothing lost in packing'); while (!run.done) { BC.advance(run, BC.drive(D, run.car)); BC.pose(P, run.t - BC.DT, o); far = Math.max(far, Math.hypot(o[0] - run.car.x, o[1] - run.car.y, o[2] - run.car.z)); } /* a hard landing is over between two points of the tape */ check(far < .6, id + ': the ghost drives what was driven', far); const g = T.gates[T.gates.length - 1].i; BC.pose(P, r.time / 1000, o); check(Math.hypot(o[0] - T.px[g], o[2] - T.pz[g]) < T.hw[g] + 6, id + ': and ends at the finish'); check(BC.packTape(r.tape).length < 9000, id + ': small enough to keep'); }
        },
        async daily() {
            const from = 20800, seen = new Set(), looks = new Set(); for (let d = from; d < from + 60; d++) { const r = BC.daily(d), q = BC.daily(d); check(r && r.notes === q.notes && r.name === q.name, d + ': a road, the same twice'); if (!r) continue; check(BC.clash(BC.buildRoad(r.notes, r.seed)) < 0, d + ': does not run into itself'); seen.add(r.notes); looks.add(r.series.look); } check(seen.size === 60 && looks.size === 5, 'sixty different roads, all five kinds of country');
            const days = Array.from({length: 15}, (_, i) => from + i * 4), a = await pool(days.map(d => ['day', d])); a.forEach((t, i) => check(t > 9000 && t < 60000, days[i] + ': can be driven clean in under a minute', t));
        }
    };
    const want = args.filter(a => !a.startsWith('--')), list = want.length ? want : Object.keys(S);
    for (const s of list) { if (!S[s]) { console.log('no suite ' + s); process.exit(1); } const t = Date.now(), b = bad; await S[s](); console.log(`${bad > b ? 'FAIL' : 'ok  '}  ${s} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
    console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
}
