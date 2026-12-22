// npm run test:watershed - drives games/watershed.html. Needs Playwright's Chromium with WebGL 2 (software rendering will do),
// no server. `node test/watershed.mjs balance rest` runs the named parts only; they run side by side, about a minute in all.
//
// What it promises
//   land      one name is the same land every time, two names are not, and a spring leads to the sea (Node only)
//   notebook  finds are read from the state of the water: made-up maps with and without a lake, an island, a burst (Node only)
//   balance   water and ground stay what they were but for rain, springs, rim, evaporation and the hand - in ordinary centuries
//   storm     the same under blows no hand would deal, with nothing infinite, negative or faster than the limit
//   rest      a sea nobody touches lies still
//   breach    an earth wall holds until it is overtopped, then lets go within seconds and with a multiple of the river
//   falls     a spring on a mountain stays a waterfall: days leave the rock alone, centuries wear it back but not away
//   page      what is drawn on the water travels with the current, never against it; the address carries the land, a press raises the ground under the finger in the same frame, a press beside the
//             block does not, springs come and go, land survives a reload, and without WebGL 2 there are words, not black
// The simulation is GLSL, so its parts run the shaders the page ships, cut from between BEGIN CORE and END CORE.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {execSync} from 'node:child_process';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url), html = readFileSync(new URL('games/watershed.html', root), 'utf8');
const core = html.split('// BEGIN CORE')[1].split('// END CORE')[0].replace(/^.*\n/, '');
const {makeWorld, survey, freshMemory, regrid, WORLD, SEA} = Function(core + ';return {makeWorld, survey, freshMemory, regrid, WORLD, SEA}')();
const require = createRequire(import.meta.url);
let chromium; try { ({chromium} = require('playwright')); } catch { ({chromium} = require(execSync('npm root -g').toString().trim() + '/playwright')); }
let browser;

async function lab(fn, arg) {
  const page = await browser.newPage(); await page.addScriptTag({content: core + `
    const gl = document.createElement('canvas').getContext('webgl2'), blank = n => new Float32Array(n*n*4);
    const make = (w, o = {}) => { const s = createSim(gl, {N: w.N, ledger: true}); s.load(w); return Object.assign(s, o); };
    // The books are cleared after every check: a float that has counted to 10000 no longer notices a thousandth.
    const books = s => { const A = s.read('A'), B = s.read('B'), L = s.read('L'), o = {water: 0, ground: 0, inW: 0, inG: 0, fast: 0, bad: 0}; for (let i = 0; i < A.length; i += 4) { o.water += A[i]; o.ground += B[i]+B[i+1]+A[i+3]; o.inW += L[i]; o.inG += L[i+1]; if (A[i] > .02) o.fast = Math.max(o.fast, Math.hypot(A[i+1], A[i+2])/A[i]); for (const v of [A[i], A[i+3], B[i], B[i+1]]) if (!(v >= 0 && v < 1e4)) o.bad++; if (!isFinite(A[i+1]+A[i+2])) o.bad++; } s.upload('L', blank(s.N)); return o; };
    const audit = (s, rounds, act) => { let a = books(s); const start = a, t = {lostWater: 0, lostGround: 0, bad: a.bad, fast: 0}; for (let k = 0; k < rounds; k++) { act(k); const b = books(s); t.lostWater += b.water-a.water-b.inW; t.lostGround += b.ground-a.ground-b.inG; t.bad += b.bad; t.fast = Math.max(t.fast, b.fast); a = b; } return {...t, water: start.water, ground: start.ground, endWater: a.water, endGround: a.ground}; };`});
  const r = await page.evaluate(fn, arg); await page.close(); return r;
}
const parts = {
  land() {
    const a = makeWorld('ashwater', 128), b = makeWorld('ashwater', 128); assert.deepEqual(a, b); assert.notDeepEqual(a.rock, makeWorld('ashwaten', 128).rock);
    for (let i = 0; i < 24; i++) { const w = makeWorld('land' + i, 64), z = w.rock.map((v, k) => v + w.loose[k]); let sea = 0, top = 0; for (const v of z) { assert.ok(v >= 1 && v < 80); if (v < SEA) sea++; top = Math.max(top, v); }
      assert.ok(sea > 250 && sea < 2400, `land${i}: ${sea} of 4096 cells are sea`); assert.ok(top > 38, `land${i} is flat`); assert.ok(w.springs.length >= 1);
      for (const s of w.springs) { assert.ok(s.x > 8 && s.x < WORLD-8 && s.y > 8 && s.y < WORLD-8); assert.ok(z[(s.y/4|0)*64 + (s.x/4|0)] > SEA+3, `land${i}: a spring by the shore`); } }
    const flat = new Float32Array(64*64*4).fill(3); assert.ok(regrid(flat, 64, 192).every(v => v === 3));
    return '24 lands';
  },
  notebook() {
    const map = f => { const a = new Float32Array(16384), b = new Float32Array(16384), c = new Float32Array(16384); for (let k = 0; k < 4096; k++) { const v = {z: 30, h: 0, q: 0, veg: 0, made: 0, ...f(k%64, k>>6)}; a.set([v.z, v.h, v.q, v.veg], k*4); b[k*4+2] = v.h > .05 ? 1 : 0; c[k*4+3] = v.made; } return {a, b, c}; };
    const run = (...maps) => { const mem = freshMemory(); let r; const all = new Set(); for (const [m, n] of maps) for (let i = 0; i < n; i++) { r = survey(m, [], mem); for (const id in r.found) all.add(id); } return all; };
    const inBox = (x, y, a, b, c, d) => x >= a && x < c && y >= b && y < d, dry = map(() => ({})), lake = map((x, y) => inBox(x, y, 20, 20, 30, 30) ? {z: 25, h: 4} : {});
    assert.equal(run([dry, 12]).size, 0); assert.ok(!run([lake, 2]).has('lake'), 'a glance is not a find'); assert.ok(run([lake, 8]).has('lake'));
    const isle = map((x, y) => inBox(x, y, 23, 23, 27, 27) ? {} : inBox(x, y, 20, 20, 30, 30) ? {z: 25, h: 4} : {}); assert.ok(run([dry, 1], [isle, 8]).has('island')); assert.ok(!run([isle, 12]).has('island'), 'an island the land came with');
    const flood = map((x, y) => inBox(x, y, 20, 20, 30, 30) ? {z: 25, h: 1.5} : inBox(x, y, 24, 10, 27, 20) ? {z: 24, h: 2, q: 9} : {}); assert.ok(run([lake, 8], [flood, 1]).has('burst')); assert.ok(!run([flood, 12]).has('burst'));
    const green = map((x, y) => inBox(x, y, 26, 26, 30, 30) ? {z: 25, h: 1} : inBox(x, y, 23, 23, 33, 33) ? {veg: 1} : {}); assert.ok(run([green, 24]).has('oasis'));
    const cut = map((x, y) => y === 30 && x > 10 && x < 40 ? {z: 20, h: 1, q: 1, made: -8} : {}); assert.ok(run([cut, 4]).has('gorge'));
    return 'lake, island, burst, oasis, gorge, and none of them where there is none';
  },
  async balance() {
    const r = await lab(() => { const s = make(makeWorld('b', 128), {lapse: 50, growth: .5, rain: .0006}); return audit(s, 24, () => s.step(240)); });
    assert.equal(r.bad, 0); assert.ok(Math.abs(r.lostWater) < r.water*1e-5, `water: ${r.lostWater}`); assert.ok(Math.abs(r.lostGround) < r.ground*2e-5, `ground: ${r.lostGround}`); return `5760 steps: ${r.lostWater.toFixed(3)} of ${r.water.toFixed(0)} water, ${r.lostGround.toFixed(2)} of ${r.ground.toFixed(0)} ground unaccounted for`;
  },
  async storm() {
    const r = await lab(() => { const s = make(makeWorld('delta', 128), {rain: .02, lapse: 60}); return audit(s, 26, k => { s.brush(0, 40, 30, [60+k*5, 120, 60+k*5, 120]); s.brush(1, 30, 60, [128, 60+k*6, 128, 60+k*6]); s.brush(3, 20, 50, [128, 150, 128, 150]); s.brush(2, 20, 60, [200, 40+k*5, 180, 40+k*5]); s.step(40); }); });
    assert.equal(r.bad, 0); assert.ok(r.fast <= 10.01, `water at ${r.fast}`); assert.ok(Math.abs(r.lostWater) < r.endWater*1e-4, `water: ${r.lostWater}`); assert.ok(Math.abs(r.lostGround) < r.endGround*1e-4, `ground: ${r.lostGround}`); return `26 blows, fastest water ${r.fast.toFixed(1)}`;
  },
  async rest() {
    const r = await lab(() => { const s = make({...makeWorld('delta', 128), springs: []}, {evap: 0}); s.step(1600); const early = books(s); s.step(1600); const late = books(s); return {early: early.fast, late: late.fast}; });
    assert.ok(r.late < .02, `a still sea moves at ${r.late}`); assert.ok(r.late <= r.early*1.05, 'and it is getting livelier'); return `at most ${r.late.toFixed(4)} units/s`;
  },
  async breach() {
    const flows = await lab(() => { const N = 128, rock = new Float32Array(N*N), loose = new Float32Array(N*N).fill(.6); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) rock[j*N+i] = 16 + (i+.5)*.14 + Math.max(0, Math.abs((j+.5)*2-128)-9)*.55;
      const s = make({N, rock, loose, springs: [{x: 238, y: 128, q: 15}]}); s.step(1200); s.brush(2, 14, 33, [140, 100, 140, 156]); const out = []; for (let t = 0; t < 32; t++) { s.step(480); const m = s.map(); let q = 0; for (let j = 20; j < 44; j++) q += m.a[(j*64+26)*4+2]*4; out.push(q); } return out; });
    const peak = Math.max(...flows), at = flows.indexOf(peak), first = flows.findIndex((q, i) => i > 3 && q > 3); assert.ok(first > 10, 'the wall leaks'); assert.ok(peak > 60, `the flood is only ${peak}`); assert.ok(at-first <= 6, `it takes ${at-first} s to let go`); assert.ok(flows.at(-1) < peak*.4); return `held ${first} s, then ${peak.toFixed(0)} against a river of 15, ${at-first} s after the first trickle`;
  },
  async falls() {
    const r = await lab(() => { const out = {}; for (const [name, lapse, steps] of [['days', 1, 7200], ['centuries', 50, 4800]]) {
      const s = make(makeWorld('delta', 128), {lapse}), X = 110, Y = 130; for (let i = 0; i < 26; i++) s.brush(0, 26, 1, [X+18, Y+6, X-18, Y+6]); for (let i = 0; i < 8; i++) s.brush(1, 9, .6, [X-3, Y+2, X, Y-14]); s.springs = [{x: X, y: Y+4, q: 12}];
      const look = () => { const A = s.read('A'), B = s.read('B'), N = s.N; let top = 0, drop = 0; for (let j = 40; j < 90; j++) for (let i = 30; i < 80; i++) { const k = (j*N+i)*4, z = B[k]+B[k+1]; top = Math.max(top, z); if (A[k] > .02) for (const d of [2, -2, 2*N, -2*N]) { const e = k+d*4; if (A[e] > .02) drop = Math.max(drop, z-B[e]-B[e+1]); } } return {top, drop}; };
      const before = look(); s.step(steps); out[name] = {before, after: look()}; } return out; });
    assert.ok(r.days.after.top > r.days.before.top*.92, `days took the summit from ${r.days.before.top} to ${r.days.after.top}`); for (const k of ['days', 'centuries']) assert.ok(r[k].after.drop > 6, `${k}: the fall is only ${r[k].after.drop} high within 4 units`);
    return `summit ${r.days.before.top.toFixed(0)} -> ${r.days.after.top.toFixed(0)}, falls ${r.days.after.drop.toFixed(0)} by the day, ${r.centuries.after.drop.toFixed(0)} after centuries`;
  },
  async page() {
    const types = {html: 'text/html', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml'}, server = createServer((q, r) => { try { const p = decodeURIComponent(q.url.split('?')[0]).slice(1); r.writeHead(200, {'content-type': types[p.split('.').pop()] || 'application/octet-stream'}); r.end(readFileSync(new URL(p, root))); } catch { r.writeHead(404); r.end(); } }); await new Promise(ok => server.listen(0, ok)); const url = `http://localhost:${server.address().port}/games/watershed.html`;
    const context = await browser.newContext({viewport: {width: 640, height: 480}}), errors = []; await context.addInitScript(() => { window.requestAnimationFrame = () => 1; if (window.name === 'none') HTMLCanvasElement.prototype.getContext = () => null; localStorage.setItem('watershed.detail', '"128"'); });
    const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text())); const ready = () => page.waitForFunction(() => window.watershed?.cam.basis && watershed.sim);
    await page.goto(url + '?seed=Ashwater'); await ready(); assert.match(page.url(), /seed=ashwater/); assert.equal(await page.textContent('#place'), 'Ashwater'); await page.evaluate(() => { watershed.budget.fixed = true; Object.assign(watershed.cam, {yaw: watershed.cam.yawTo, pitch: watershed.cam.pitchTo, zoom: 1}); watershed.setTempo(0); watershed.once(.016); watershed.reader.map = watershed.sim.map(); });
    const ground = () => page.evaluate(() => { const B = watershed.sim.read('B'); let s = 0; for (let i = 0; i < B.length; i += 4) s += B[i]+B[i+1]; return s; }), frame = () => page.evaluate(() => watershed.once(.016));
    let g = await ground(); await page.mouse.move(320, 220); await page.mouse.down(); await frame(); let after = await ground(); assert.ok(after > g+1, 'the first frame of a press moves no ground'); await page.mouse.up();
    g = after; await page.mouse.move(12, 300); await page.mouse.down(); await frame(); await page.mouse.move(60, 300); await frame(); await page.mouse.up(); after = await ground(); assert.ok(Math.abs(after-g) < 1, 'a press beside the block shapes it');
    await page.click('[data-tool=spring]'); const count = () => page.evaluate(() => watershed.sim.springs.length), n = await count(); await page.evaluate(() => watershed.once(.016)); await page.mouse.click(320, 220); assert.equal(await count(), n+1); await page.mouse.click(320, 220); assert.equal(await count(), n);
    await page.evaluate(async () => { watershed.setTempo(2); for (let i = 0; i < 12; i++) watershed.advance(.05); await watershed.keep(); }); const clock = await page.evaluate(() => { watershed.once(.001); return document.querySelector('#clock').textContent; }); await page.reload(); await ready(); await frame(); assert.equal(await page.textContent('#clock'), clock); await page.goto(url + '?seed=other'); await ready(); await frame(); assert.equal(await page.textContent('#clock'), 'Day 1');
    const drift = await page.evaluate(() => { const W = watershed, s = W.sim, N = s.N; W.setTempo(2); for (let i = 0; i < 60; i++) { W.advance(.05); W.carry(.05); } const gl = document.querySelector('canvas').getContext('webgl2'), f = gl.createFramebuffer(), T = new Float32Array(N*N*4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, W.targets.TX, 0); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, T); gl.deleteFramebuffer(f); const C = s.read('C'), A = s.read('A'); let down = 0, up = 0;
      for (let k = 0; k < N*N*4; k += 4) if (A[k] > .1 && Math.hypot(C[k], C[k+1]) > .5) (T[k]*C[k]+T[k+1]*C[k+1] > 0 ? down++ : up++); W.setTempo(1); return {down, up}; }); assert.ok(drift.down > 50 && drift.up < drift.down*.02, `the pattern runs ${drift.down} down, ${drift.up} up`);
    await page.evaluate(() => { window.name = 'none'; }); await page.reload(); await page.waitForSelector('#sorry', {state: 'visible'}); assert.match(await page.textContent('#why'), /WebGL 2/); assert.deepEqual(errors, []); server.close(); server.closeAllConnections?.(); await context.close(); return 'press, turn, spring, reload, no WebGL';
  },
};
const want = process.argv.slice(2), names = Object.keys(parts).filter(n => !want.length || want.includes(n)); assert.ok(names.length, 'no such part: ' + want);
browser = await chromium.launch(); let failed = 0; const t0 = Date.now();
await Promise.all(names.map(async n => { try { console.log(`ok   ${n}: ${await parts[n]()}`); } catch (e) { failed++; console.log(`FAIL ${n}: ${e.message}`); } }));
await browser.close(); console.log(`${names.length-failed} of ${names.length} in ${((Date.now()-t0)/1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
