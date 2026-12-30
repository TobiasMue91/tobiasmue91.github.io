#!/usr/bin/env node
// Shadow test for games/blind_crest.html (Loose Chippings), in Chromium.
//
// The page once left the hills out of its shadow maps and dropped trees by their distance from the car: trees behind a cliff threw
// their shadows through it, and the shadows beside the car turned into others within a few metres. The road and the country stand still and so
// does the sun, so a point of them that lies in the shade must lie in the shade wherever the car is.
//
//   node test/blind_crest_shadows.mjs                     # four roads, about half a minute
//   node test/blind_crest_shadows.mjs b5 a2               # named roads only
//   node test/blind_crest_shadows.mjs --page=path.html    # another version of the page
//
// How: the page is served with a paint that shows nothing but light and shade, on the ground and the tar alone. The car is set down every
// 3 m along the road; points within 90 m that stay in the picture are looked up in each of two pictures, unless they lie on the edge of a shadow.
//
//   steady  - fewer than 1 in 400 points change between light and shade over 3 m, and nowhere more than 1 in 50
//   source  - where a ray to the sun meets a hill on its way (on the height grid itself) the picture is dark; on the old page two points of three were lit
import {createServer} from 'http';
import {readFileSync} from 'fs';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), pa = args.find(a => a.startsWith('--page=')), PAGE = pa ? pa.slice(7) : join(ROOT, 'games', 'blind_crest.html');
const want = args.filter(a => !a.startsWith('--')), roads = want.length ? want : ['b5', 'q3', 'a5'];
let html = readFileSync(PAGE, 'utf8'); const swap = (a, b) => { const n = html.split(a).length - 1; if (!n) { console.log('the page has no ' + a.slice(0, 60) + ': this test needs to learn how it paints now'); process.exit(1); } html = html.split(a).join(b); };
// light and shade straight to the picture: no tone, no air, no bloom, no leaves and no posts in the way
swap('void main(){ if(gapAt(vP)) discard; vec3 n=normalize(vN);', 'void main(){ if(vC.a<.45||vC.a>.55) discard; vec3 n=normalize(vN);');
swap('r+=uLight*spark*sh*1.6; } o=vec4(tone(air(r,vP)),1.); }', 'r+=uLight*spark*sh*1.6; } o=vec4(vec3(sh),1.); }');
swap("*uNight*step(vK.x,.5)*1.6; r+=uNight*lamps(vP,n)*step(vK.x,.5)*(line(au,W-1.,.08)+line(u,0.,.09)*dash(s,9.,4.))*.25;\n o=vec4(tone(air(r,vP)),1.); }", "*uNight*step(vK.x,.5)*1.6; o=vec4(vec3(sh),1.); }");
swap('if(uBare>.5){ o=vec4(1.); return; }', 'if(uBare>.5){ o=vec4(1.); return; } discard;');
swap('float low=mix(.10,.34,uNight); return ao*mix(', 'float low=.1; return mix(');
const srv = createServer((q, a) => { const p = q.url.split('?')[0]; if (p === '/games/blind_crest.html') { a.setHeader('content-type', 'text/html'); return a.end(html); } try { const b = readFileSync(join(ROOT, p)); a.setHeader('content-type', p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); a.end(b); } catch (e) { a.statusCode = 404; a.end(); } }).listen(0);
await new Promise(f => srv.on('listening', f));
const b = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}); let bad = 0;
async function road(id) {
    const p = await b.newPage({viewport: {width: 640, height: 360}}), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:/, r => r.abort());
    await p.addInitScript(() => { localStorage['blind_crest.v3'] = JSON.stringify({v: 3, set: {sound: false, ghosts: 'none'}, seen: {gas: 1, steer: 1, brake: 1, drift: 1, air: 1}}); });
    await p.goto(`http://localhost:${srv.address().port}/games/blind_crest.html?road=${id}`); await p.waitForFunction(() => window.__bc && __bc.stage && __bc.stage.car && __bc.stage.world, null, {timeout: 60000});
    const r = await p.evaluate(async id => {
        await __bc.drive(id); window.__bcHold = 1; Stage.tier = 1; Stage.scale = 1; const {T, BC, stage, cam} = __bc, gl = stage.gl, L = T.land, sl = Math.hypot(...LOOKS[__bc.road.series.look].sun), S = LOOKS[__bc.road.series.look].sun.map(v => v / sl);
        // the flattened picture before it is developed: read from the framebuffer the last pass takes it from, after a draw. The canvas itself has film and bloom on it
        const blit = gl.blitFramebuffer.bind(gl); let grab = null; const w0 = 640, h0 = 360, px = new Float32Array(w0 * h0 * 4);
        gl.blitFramebuffer = (...a) => { blit(...a); if (a[8] === gl.COLOR_BUFFER_BIT && grab) { const d = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), q = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, d); gl.readPixels(0, 0, w0, h0, gl.RGBA, gl.FLOAT, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, q); } };
        // a hill in the way of the light? and is the point in sight?
        const free = (a, d, far) => { for (let t = 1.5; t < far; t += 1.5) if (BC.landY(L, a[0] + d[0] * t, a[2] + d[2] * t) > a[1] + d[1] * t + (far > 400 ? 1.2 : -.05)) return false; return true; };
        const shot = k => { BC.place(T, __bc.run.car, k); window.__bcBlind = 1; cam.cold = true; __bc.step(1 / 60); window.__bcBlind = 0; grab = 1; __bc.step(1e-5); grab = null; const X = M4.mul(M4.persp(cam.fov, w0 / h0, .25, 2600, [0, 0]), M4.look(cam.eye, cam.at, cam.up)); return {X, eye: cam.eye.slice(), px: px.slice(), car: [T.px[k], T.pz[k]]}; };
        const seen = (s, q) => { const X = s.X, w = X[3] * q[0] + X[7] * q[1] + X[11] * q[2] + X[15]; if (w < 3) return null; const x = (X[0] * q[0] + X[4] * q[1] + X[8] * q[2] + X[12]) / w, y = (X[1] * q[0] + X[5] * q[1] + X[9] * q[2] + X[13]) / w; if (Math.abs(x) > .97 || Math.abs(y) > .97 || Math.hypot(q[0] - s.car[0], q[2] - s.car[1]) < 11) return null;
            const d = [s.eye[0] - q[0], s.eye[1] - q[1], s.eye[2] - q[2]], l = Math.hypot(...d); if (!free(q, d.map(v => v / l), l - 1)) return null; const i = Math.floor((y * .5 + .5) * h0) * w0 + Math.floor((x * .5 + .5) * w0), v = s.px[i * 4];
            for (const o of [-2, 2, -w0, w0, -1, 1, -2 * w0, 2 * w0]) if (Math.abs(s.px[(i + o) * 4] - v) > .2) return null; return v; }; // on the edge of a shadow a point may be on either side
        window.__bcBlind = 1; for (let i = 0; i < 200 && __bc.phase !== 'drive'; i++) __bc.step(1 / 60); // the car stands still until the lights are green
        const rnd = BC.rng(5), end = T.gates[T.gates.length - 1].i; let n = 0, flip = 0, worst = 0, worstAt = 0, hidden = 0, lit = 0, total = 0, dark = 0;
        for (let part = 0; part < 5; part++) { let last = null; const from = T.start + Math.floor((end - T.start - 40) * part / 5);
            for (let k = 0; k < 6; k++) { const i = from + k * 2; if (T.flag[i] & 9) { last = null; continue; } const s = shot(i); let m = 0, f = 0;
                for (let j = 0; j < 500; j++) { const a = Math.min(T.n - 2, i + (rnd() * 56 | 0)); if (T.flag[a] & 9 || !T.grounded[a]) continue; const u = (rnd() - .5) * (j % 2 ? 2 * T.hw[a] - 1 : 90), x = T.px[a] + T.rx[a] * u, z = T.pz[a] + T.rz[a] * u, tar = Math.abs(u) < T.hw[a]; if (!tar && (Math.abs(u) < T.hw[a] + 4 || BC.landY(L, x, z) < T.py[a] - 2)) continue; /* the edge of the road may hide what lies below it */ const q = [x, tar ? T.py[a] + T.ry[a] * u : BC.landY(L, x, z), z];
                    const v = seen(s, q); if (v === null || v > 1.2) continue; total++; if (v < .4) dark++; if (!free([q[0], q[1] + .3, q[2]], S, 500)) { hidden++; if (v > .7) lit++; }
                    const o = last && seen(last, q); if (o === null || o === undefined || o > 1.2) continue; m++; if (Math.abs(v - o) > .6) f++; }
                if (m > 60) { n += m; flip += f; if (f / m > worst) { worst = f / m; worstAt = i; } } last = s; } }
        return {moved: __bc.phase === 'drive' && Math.hypot(__bc.shown.x - T.px[T.start], __bc.shown.z - T.pz[T.start]) > 100, n, flip, worst: +worst.toFixed(3), worstAt, hidden, lit, dark: +(dark / total).toFixed(2), gl: gl.getError()};
    }, id); await p.close();
    const ok = r.moved && r.n > 500 && r.flip < r.n / 400 && r.worst < .02, ok2 = r.lit <= r.hidden * .04; if (!ok || !ok2 || errs.length || r.gl) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${id} steady: ${r.flip} of ${r.n} points change, at worst ${(r.worst * 100).toFixed(1)} % (sample ${r.worstAt}); ${Math.round(r.dark * 100)} % in the shade\n${ok2 ? 'ok  ' : 'FAIL'}  ${id} source: ${r.lit} of ${r.hidden} points behind a hill are lit${errs.length ? '\nFAIL  ' + errs.join(' | ') : ''}${r.gl ? '\nFAIL  GL error ' + r.gl : ''}`);
}
await Promise.all(roads.map(id => road(id).catch(e => { bad++; console.log('FAIL  ' + id + ': ' + String(e).slice(0, 400)); }))); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
