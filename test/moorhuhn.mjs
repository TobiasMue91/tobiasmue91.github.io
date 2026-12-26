#!/usr/bin/env node
// Test suite for games/moorhuhn.html (Moor Chicken).
//
// The page draws a moor in WebGL; what happens on it - which birds rise when, what a shell hits, what it pays, how
// long a load takes, the eight secrets - is the DOM-free <script id="core"> block, in metres and seconds. This runs
// that block in Node, no browser and no server needed. What it promises: the same moor for the same seed, a shell
// takes the bird that is drawn where it lands, help for fingertips never makes a double, every secret can be found
// from where the hunter stands, and the balance: aiming beats spraying, choosing birds beats staying with one
// distance, and a phone's narrow view costs nothing worth mentioning.
//
//   node test/moorhuhn.mjs                     # everything, under half a minute
//   node test/moorhuhn.mjs shot secrets        # named suites only
//   node test/moorhuhn.mjs --page=path.html    # run against another copy of the page
//   VERBOSE=1 node test/moorhuhn.mjs balance   # also print what every bot scores
//
// Suites: moor, shot, gun, score, secrets, balance.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const args = process.argv.slice(2), pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(dirname(fileURLToPath(import.meta.url)), '..', 'games', 'moorhuhn.html');
const ALL = ['moor', 'shot', 'gun', 'score', 'secrets', 'balance'], picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
for (const s of suites) if (!ALL.includes(s)) { console.error(`no suite called ${s}; there are ${ALL.join(', ')}`); process.exit(2); }

let failures = 0, passes = 0;
const check = (ok, what, detail = '') => {
    if (ok) { passes++; if (process.env.VERBOSE) console.log(`  ok    ${what}`); }
    else { failures++; console.log(`  FAIL  ${what}${detail === '' ? '' : '\n          ' + detail}`); }
};
const source = readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/);
if (!source) { console.error('no <script id="core"> in ' + PAGE); process.exit(1); }
const box = {module: {}};
vm.runInNewContext(source[1], box);
const C = box.module.exports, DT = 1 / 60;

// the direction from the eye to a point
const to = (x, y, z) => { const d = [x, y - C.EYE, z], l = Math.hypot(...d); return d.map(v => v / l); };
const at = b => to(...C.heart(b).slice(0, 3));
const beside = (d, a) => { const c = Math.cos(a), s = Math.sin(a); return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c]; };
const run = (h, sec) => { for (let i = 0, n = Math.round(sec / DT); i < n && !h.over; i++) C.step(h, DT); };
const open = (seed = 'a') => { const h = C.create(seed); run(h, C.LEAD + .05); h.ev.length = 0; return h; };
// a moor with nothing on it but what the test puts there
const bare = () => { const h = open(); h.plan = []; h.next = 0; h.birds = []; return h; };
const bird = (h, o) => { const b = {id: h.id++, kind: 'sit', mode: 'sit', band: 1, az: 0, r: 14, y: 3, dir: 1, turn: 1, w: 0, stay: 99, ph: 0, nerve: 0, tint: .3, size: 1, age: 0, vis: 1, up: true, dead: false, gone: false, vy: 0, flap: 1, ...o};
    b.x = b.r * Math.sin(b.az); b.z = -b.r * Math.cos(b.az); h.birds.push(b); return b; };
const shoot = (h, d, tol) => { if (!h.ammo) h.ammo = C.MAG; h.load = -1; h.cool = 0; return C.fire(h, d, tol); };

const SUITE = {
    moor() {
        const trace = seed => { const h = C.create(seed); let s = ''; for (let i = 0; !h.over; i++) { C.step(h, DT); if (i % 30 === 0) s += h.birds.map(b => b.id + ':' + b.x.toFixed(3) + ',' + b.y.toFixed(3)).join(' ') + '|'; } return s; };
        check(trace('one') === trace('one'), 'the same seed gives the same moor');
        check(trace('one') !== trace('two'), 'another seed gives another');
        let least = 99, most = 0, giants = [], early = true, wide = 0;
        for (let i = 0; i < 24; i++) {
            const h = C.create('m' + i); let g = 0;
            while (!h.over) {
                h.half = .34; C.step(h, DT);
                if (h.t > 3 && h.t < 88) { const n = h.birds.filter(b => b.up).length; least = Math.min(least, n); most = Math.max(most, n); }
                for (const b of h.birds) if (b.kind === 'giant' && b.age < DT * 1.5) { g++; wide = Math.max(wide, Math.abs(b.az - h.view)); }
                if (Math.abs(h.t - .3) < DT / 2) early &&= h.birds.some(b => b.up && Math.abs(b.az) < .4);
            }
            giants.push(g);
        }
        check(early, 'whoever looks straight ahead has a bird to shoot at when the clock starts');
        check(least >= 1, 'the moor is never empty', least); check(most <= 60, 'nor more than a phone can draw, even when nobody shoots', most);
        check(giants.every(g => g === 2), 'two giants in every hunt', giants.join());
        check(wide <= .11, 'the giant comes up in the middle of a phone held upright', wide);
        const h = open(); run(h, 200); check(h.over && h.t === C.HUNT, 'ninety seconds and no more');
        check(C.fire(h, [0, 0, -1]) === 'over', 'no shot counts after the end');
        const e = C.create('x'); C.step(e, DT); check(C.fire(e, [0, 0, -1]) === 'early' && e.ammo === C.MAG, 'nor one before the start');
    },
    shot() {
        let hit = 0, all = 0; const missed = {};
        for (let s = 0; s < 6; s++) { const h = C.create('s' + s); while (!h.over) { C.step(h, DT); if (Math.round(h.t / DT) % 40 === 0) for (const b of h.birds) if (b.up) { all++; if (C.birdsAt(h, at(b), 0).includes(b)) hit++; else missed[b.mode] = (missed[b.mode] || 0) + 1; } } }
        check(all > 3000 && hit === all, 'a shell on the middle of a bird takes it, whatever it is doing', `${hit} of ${all} ${JSON.stringify(missed)}`);
        let off = 0; const h = bare(), b = bird(h, {}), d = at(b), half = .58 / b.r;
        for (const a of [-1, 1]) { if (!C.birdsAt(h, beside(d, a * half * .9), 0).length) off++; if (C.birdsAt(h, beside(d, a * (half * 1.1 + C.SPREAD)), 0).length) off++; }
        check(!off, 'the edge of the bird is the edge of the target');
        check(C.birdsAt(h, beside(d, half + .03), .035).length === 1, 'a fingertip just beside it still takes it');
        // two birds with a gap between them: the pattern alone cannot take both, and help must not
        const g = bare(), l = bird(g, {az: -.055}), r = bird(g, {az: .055}); let doubles = 0, wrong = 0;
        for (let a = -.12; a <= .12; a += .004) { const got = C.birdsAt(g, beside(at(bird(bare(), {})), a), .06); if (got.length > 1) doubles++; if (got.length === 1 && got[0] !== (a < 0 ? l : r) && Math.abs(a) > .005) wrong++; }
        check(!doubles, 'help for fingertips never makes a double', doubles); check(!wrong, 'and gives the bird that is nearer', wrong);
        const t = bare(); bird(t, {az: -.02}); bird(t, {az: .02}); check(shoot(t, [0, at(t.birds[0])[1], -1].map((v, i, a) => v / Math.hypot(...a))) === 'hit' && t.hits === 1 && t.kills[1] === 2 && t.score === 40, 'one shell through two birds pays each of them twice', t.score);
    },
    gun() {
        const up = to(0, 90, -30), h = bare(); let fired = 0;
        for (let i = 0; i < C.MAG; i++) { if (C.fire(h, up) === 'miss') fired++; run(h, C.COOL + DT * 2); }
        check(fired === C.MAG && h.ammo === 0, 'ten shells to a load', fired);
        h.ev.length = 0; check(C.fire(h, up) === 'dry' && h.ev.some(e => e.type === 'dry') && h.load >= 0, 'an eleventh pull is dry and begins to load');
        run(h, C.OPEN + C.SHELL * C.MAG + .1); check(h.ammo === C.MAG && h.load < 0, 'a full load takes under a second and a half', h.ammo);
        check(!C.reload(h), 'a full gun is not opened');
        h.ammo = 3; C.reload(h); run(h, C.OPEN + C.SHELL * 2.5); const got = h.ammo; check(got > 3 && got < C.MAG && C.fire(h, up) === 'miss' && h.ammo === got - 1 && h.load < 0, 'a shot in the middle of loading goes off and ends it', got);
        const q = bare(); C.fire(q, up); check(C.fire(q, up) === 'held', 'a click too early is kept'); run(q, C.COOL + DT * 2); check(q.shells === 2, 'and goes off as soon as it can', q.shells);
    },
    score() {
        for (const [band, pay] of [[0, 20], [1, 10], [2, 5]]) { const h = bare(), b = bird(h, {band}); shoot(h, at(b)); check(h.score === pay && h.kills[band] === 1, `band ${band} pays ${pay}`, h.score); }
        { const h = bare(), b = bird(h, {band: 3, kind: 'giant', r: 5}); shoot(h, at(b)); check(h.score === C.GIANT, 'the giant pays its own price', h.score); }
        const h = bare(), up = to(0, 90, -30); const won = [];
        for (let i = 0; i < 25; i++) { const b = bird(h, {}); shoot(h, at(b)); if (h.run % 5 === 0) won.push(h.ev.filter(e => e.type === 'straight').at(-1).pts); }
        check(won.join() === '25,50,75,100,100', 'every fifth hit in a row pays more, up to 100', won.join());
        check(h.score === 250 + h.bonus && h.bonus === 350, 'and the score is the sum of it', h.score);
        shoot(h, up); check(h.run === 0 && h.best === 25, 'a miss ends the row, the best row is kept');
        check(C.stars(0) === 0 && C.STARS.every((s, i) => C.stars(s) === i + 1 && C.stars(s - 1) === i), 'the feathers come at their marks');
    },
    secrets() {
        const aim = (h, p, tol = 0) => shoot(h, to(...p), tol), wait = (h, f) => { for (let i = 0; i < 90 * 60 && !f() && !h.over; i++) C.step(h, DT); return f(); };
        const S = C.SIGN, HOW = {
            mill: h => { for (let i = 0; i < 4; i++) { const p = C.sailPos(h, i); aim(h, [p.x, p.y, p.z]); C.step(h, DT); } },
            hat: h => aim(h, [C.CROW.x, C.CROW.y + 2.42, C.CROW.z]),
            sign: h => { for (let i = 0; i < 3; i++) { aim(h, [S.x, S.y + 1.85, S.z]); run(h, .3); } },
            cock: h => aim(h, [C.COCK.x, C.COCK.y, C.COCK.z]),
            stones: h => C.STONES.forEach(s => aim(h, [s.x, s.y + s.h * .52, s.z])),
            lake: h => { for (let i = 0; i < 3; i++) if (wait(h, () => h.bub > .5)) { aim(h, [C.LAKE.x, C.LAKE.y + .1, C.LAKE.z]); run(h, .3); } },
            balloon: h => { wait(h, () => C.balloonUp(h) && h.t > h.balloon.t + 6); const p = C.balloonPos(h); aim(h, [p.x, p.y, p.z]); },
            moon: h => { const m = C.MOON; shoot(h, [Math.sin(m.az) * Math.cos(m.el), Math.sin(m.el), -Math.cos(m.az) * Math.cos(m.el)]); }
        };
        check(C.SECRETS.length === 8 && C.SECRETS.every(k => HOW[k]), 'eight secrets, all known here', C.SECRETS.join());
        for (const k of C.SECRETS) for (const seed of ['p', 'q']) { const h = bare(); h.balloon = C.create(seed).balloon; const s = h.score; HOW[k](h); check(h.found[k] && h.ev.some(e => e.type === 'secret' && e.id === k) && h.score > s, `${k} can be found from the stand and pays`, `${h.score - s}`); }
        const h = bare(); aim(h, [S.x, S.y + 1.85, S.z]); check(h.score === -25 && h.run === 0, 'shooting the sign costs 25', h.score);
        const w = bare(); for (const i of [0, 2, 1]) { const s = C.STONES[i]; aim(w, [s.x, s.y + s.h * .52, s.z]); } check(w.stones < 2 && !w.found.stones, 'the stones want their order');
        const c = bare(); const b = bird(c, {band: 2, az: C.CROW.az, r: C.CROW.r - 3, y: C.CROW.y + 1.6}); shoot(c, at(b)); check(b.dead && c.hat, 'a bird before a thing takes the shell');
    },
    balance() {
        // a hunter with a reaction time and an accuracy per distance; `value` picks the best expected price
        function play(seed, o) {
            const h = C.create(seed), R = C.rng('bot' + seed + o.name); h.half = o.fov / 2; let view = 0, think = 0;
            while (!h.over) {
                C.step(h, DT); h.ev.length = 0; h.view = view; if (h.t < 0) continue; think -= DT;
                if (h.ammo === 0) { C.reload(h); continue; }
                if (h.load >= 0 && h.ammo < C.MAG || think > 0) continue;
                const mine = h.birds.filter(b => b.up && (!o.only || o.only.includes(b.band))), seen = mine.filter(b => Math.abs(b.az - view) < o.fov * .475);
                if (!seen.length) { if (mine.length) { const b = mine.sort((a, b) => Math.abs(a.az - view) - Math.abs(b.az - view))[0]; view = C.clamp(view + Math.sign(b.az - view) * 1.6 / 60, -1, 1); } continue; }
                const worth = b => (b.band === 3 ? C.GIANT : C.PAY[b.band]) * o.acc[b.band], b = o.value ? seen.sort((x, y) => worth(y) - worth(x))[0] : seen[R() * seen.length | 0];
                const hit = R() < o.acc[b.band], c = C.heart(b), az = Math.atan2(c[0], -c[2]) + (hit ? 0 : .13 * (R() < .5 ? -1 : 1)), el = Math.atan2(c[1] - C.EYE, Math.hypot(c[0], c[2])) + (hit ? 0 : .09);
                C.fire(h, [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)], o.tol || 0); think = o.think * (.7 + .6 * R());
            }
            return h.score;
        }
        const DESK = 1.27, PHONE = .68, GOOD = [.7, .8, .92, 1], SOSO = [.5, .68, .85, 1], N = 12, S = {};
        for (const [name, o] of Object.entries({
            first: {fov: DESK, think: 1.2, acc: [.32, .5, .72, .95]}, casual: {fov: DESK, think: .9, acc: SOSO}, 'casual, phone': {fov: PHONE, think: .9, acc: SOSO, tol: .02},
            good: {fov: DESK, think: .68, acc: GOOD, value: 1}, 'good, phone': {fov: PHONE, think: .68, acc: GOOD, value: 1, tol: .02},
            'near only': {fov: DESK, think: .68, acc: GOOD, only: [2, 3]}, 'middle only': {fov: DESK, think: .68, acc: GOOD, only: [1, 3]}, 'far only': {fov: DESK, think: .68, acc: GOOD, only: [0, 3]},
            sprayer: {fov: DESK, think: .3, acc: [.18, .3, .5, .9]}, expert: {fov: DESK, think: .5, acc: [.85, .92, .97, 1], value: 1}
        })) { let sum = 0; for (let i = 0; i < N; i++) sum += play('s' + i, {name, ...o}); S[name] = Math.round(sum / N); if (process.env.VERBOSE) console.log('        ' + name.padEnd(14) + S[name]); }
        const band = (k, a, b) => check(S[k] >= a && S[k] <= b, `${k} scores between ${a} and ${b}`, S[k]);
        band('first', 400, 800); band('casual', 850, 1350); band('good', 1500, 2300); band('expert', 2600, 4000);
        check(S.good > S.sprayer * 1.35, 'aiming beats spraying', `${S.good} : ${S.sprayer}`);
        check(S.good > 1.05 * Math.max(S['near only'], S['middle only'], S['far only']), 'choosing beats staying with one distance', `${S.good} : ${S['near only']}, ${S['middle only']}, ${S['far only']}`);
        for (const k of ['casual', 'good']) check(Math.abs(S[k + ', phone'] / S[k] - 1) < .2, `${k}: a phone is as good as a desktop`, `${S[k + ', phone']} : ${S[k]}`);
    }
};
for (const s of suites) { console.log(`\n=== ${s} ===`); SUITE[s](); }
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
