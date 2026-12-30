#!/usr/bin/env node
// Sound test for games/blind_crest.html (Loose Chippings), in Chromium.
//
// The page once started its turbo sound anew in every step of the physics, 120 times a second from the first pad to the finish, and
// ran everything into a limiter that turned it up further: -10 LUFS without a pause, louder than any record. Nobody hears that in a diff.
//
//   node test/blind_crest_sound.mjs                     # three roads, about half a minute
//   node test/blind_crest_sound.mjs a3                  # named roads only
//   node test/blind_crest_sound.mjs --page=path.html    # another version of the page
//
// How: the page gets an OfflineAudioContext for its AudioContext, a bot drives 24 s, and the clock of the sound stands still for each
// frame of the game. So the result is the same on a slow machine. Levels are RMS per 0.1 s with the lows taken off, in dB below full scale.
//
//   level   - the drive lies between -32 and -18 dB, no sample reaches full scale
//   turbo   - a pad makes the car at most 6 dB louder than the second before it, and a second after the push that is over
//   shrill  - above 2 kHz lies less than a twentieth of the energy (the old page: a sixth)
//   starts  - never more than 60 new sounds a second
// Not promised: that it sounds good. That takes ears.
import {createServer} from 'http';
import {readFileSync} from 'fs';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), pa = args.find(a => a.startsWith('--page=')), PAGE = pa ? pa.slice(7) : join(ROOT, 'games', 'blind_crest.html');
const want = args.filter(a => !a.startsWith('--')), roads = want.length ? want : ['a1', 'n5', 'q3'], SECS = 24;
const server = createServer((q, r) => { const f = q.url.split('?')[0]; try { const own = f === '/games/blind_crest.html'; r.writeHead(200, {'content-type': own ? 'text/html' : f.endsWith('.json') ? 'application/json' : 'text/javascript'}).end(readFileSync(own ? PAGE : join(ROOT, f))); } catch (e) { r.writeHead(404).end(); } });
await new Promise(ok => server.listen(0, ok));
const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}); let bad = 0;
const check = (ok, text) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${text}`); };

async function listen(road) {
    const p = await b.newPage({viewport: {width: 400, height: 240}}); let broke; const error = new Promise((_, no) => broke = no); error.catch(() => {}); p.on('pageerror', broke);
    await p.addInitScript(s => {
        localStorage['blind_crest.v3'] = JSON.stringify({v: 3, set: {sound: true, ghosts: 'none'}, seen: {gas: 1, steer: 1, brake: 1, drift: 1, air: 1}});
        const O = OfflineAudioContext; window.AudioContext = window.webkitAudioContext = function () { return window.__off = new O(1, 44100 * s, 44100); };
        window.__starts = 0; for (const C of [OscillatorNode, AudioBufferSourceNode]) { const f = C.prototype.start; C.prototype.start = function (...a) { window.__starts++; return f.apply(this, a); }; }
    }, SECS);
    const work = async () => {
        await p.goto(`http://localhost:${server.address().port}/games/blind_crest.html?road=${road}`); await p.waitForFunction(() => window.__bc && __bc.stage && __bc.stage.car, null, {timeout: 60000});
        return p.evaluate(async ([road, SECS]) => {
            await __bc.drive(road); window.__bcHold = 1; window.__bcBlind = 1; window.__bcAuto = {}; dispatchEvent(new PointerEvent('pointerdown')); const A = window.__off, log = []; let i = 0;
            const next = () => { if (++i >= SECS * 60 - 2) return; A.suspend(i / 60).then(() => { const s = window.__starts; __bc.step(1 / 60); const c = __bc.run && __bc.run.car; log.push([__bc.phase === 'drive' ? 1 : 0, c && c.boost > 0 ? 1 : 0, window.__starts - s]); next(); A.resume(); }); };
            next(); const x = (await A.startRendering()).getChannelData(0); let peak = 0, lp = 0, h1 = 0, h2 = 0, h3 = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
            // one-pole filters are enough here: what lies above 120 Hz counts as level, two in a row at 2 kHz tell what is shrill
            const kl = 1 - Math.exp(-2 * Math.PI * 120 / 44100), kh = 1 - Math.exp(-2 * Math.PI * 2000 / 44100), level = [], high = [];
            for (let k = 0; k + 4410 <= x.length; k += 4410) { let e = 0, h = 0; for (let j = k; j < k + 4410; j++) { lp += (x[j] - lp) * kl; const v = x[j] - lp; h1 += (v - h1) * kh; h2 = v - h1; h3 += (h2 - h3) * kh; e += v * v; h += (h2 - h3) ** 2; } level.push(e / 4410); high.push(h / 4410); }
            return {log, level, high, peak};
        }, [road, SECS]);
    };
    const r = await Promise.race([work(), error]); await p.close(); return r;
}
await Promise.all(roads.map(async road => {
    const {log, level, high, peak} = await listen(road), dB = l => 10 * Math.log10(l.reduce((a, v) => a + v, 0) / Math.max(1, l.length) + 1e-12), of = (a, from, to) => a.slice(Math.max(0, Math.round(from / 6)), Math.round(to / 6));
    const go = log.findIndex(l => l[0]), end = log.reduce((e, l, i) => l[0] ? i : e, 0), drive = of(level, go, end), all = dB(drive);
    check(all > -32 && all < -18 && peak < 1, `${road} level: the drive lies at ${all.toFixed(1)} dB, the highest sample at ${peak.toFixed(2)}`);
    const pads = log.map((l, i) => i > go + 90 && l[1] && !log[i - 1][1] ? i : 0).filter(Boolean);
    for (const i of pads) { let j = i; while (j < log.length && log[j][1]) j++; if (j + 90 > end) continue; const before = dB(of(level, i - 60, i)), push = dB(of(level, i, j)), after = dB(of(level, j + 60, j + 90)); check(push - before < 6 && after - before < 4, `${road} turbo at ${(i / 60).toFixed(1)} s: ${(push - before).toFixed(1)} dB on top, ${(after - before).toFixed(1)} dB a second later`); }
    const share = 10 ** ((dB(of(high, go, end)) - all) / 10); check(share < .05, `${road} shrill: ${(share * 100).toFixed(1)} % above 2 kHz`);
    let most = 0; for (let i = 0; i + 60 <= log.length; i++) most = Math.max(most, log.slice(i, i + 60).reduce((a, l) => a + l[2], 0)); check(most <= 60, `${road} starts: at most ${most} new sounds in a second`);
}));
await b.close(); server.close(); console.log(bad ? `${bad} failed` : 'all fine'); process.exit(bad ? 1 : 0);
