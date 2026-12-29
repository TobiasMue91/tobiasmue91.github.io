#!/usr/bin/env node
// Test suite for tools/planet_size_comparison.html (Planet & Star Size Comparison).
//
//   npm run test:planetsize                               # or: node test/planet_size_comparison.mjs, about 20 seconds
//   node test/planet_size_comparison.mjs sizes places     # named parts only; all but the last run without a browser
//
// The page promises one scale for everything in the picture and true figures beside it.
//
//   sizes    radii against a second table (JPL's planetary and satellite parameters, read 2026-12-29; the stars' in solar radii), ranges around their values, every map there and named
//   words    numbers, units, and sentences said from the larger one, the same whichever way round, never a NaN for any pair
//   places   every choice on ten sizes of stage: one scale, nothing cut off or overlapping, close-ups with the chosen one in the middle, and a glide between them without a jump
//   shape    the shader's short cut (L, Q) against a turned ellipsoid worked out point by point: outline, surface and normal
//   model    the scale model against a hand calculation
//   links    new addresses come back as they went, those of the page before 2027 still open what they opened, damaged ones the planets
//   page     Chromium: widths measured in the pixels of the picture, tapping, pairs, slider, keys, wheel and swipe that leave the page its scrolling, sharing, a saved picture, no WebGL, no maps, a phone
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createRequire} from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/planet_size_comparison.html', html = readFileSync(join(ROOT, PAGE), 'utf8');
const K = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nreturn K;')();
const ALL = ['sizes', 'words', 'places', 'shape', 'model', 'links', 'page'], want = process.argv.slice(2).filter(a => ALL.includes(a)), parts = want.length ? want : ALL;
let pass = 0, fail = 0;
const ok = (good, what) => { if (good) pass++; else { fail++; if (fail < 40) console.log('  FAIL ' + what.slice(0, 300)); } };
const is = (got, exp, what) => ok(got === exp, `${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(exp)}`);
const near = (got, exp, tol, what) => ok(Math.abs(got - exp) <= tol, `${what}: ${got}, expected ${exp} ± ${tol}`);
const T = {};

T.sizes = () => {
    const km = {mercury: 2439.4, venus: 6051.8, earth: 6371.0084, mars: 3389.5, jupiter: 69911, saturn: 58232, uranus: 25362, neptune: 24622, pluto: 1188.3, ceres: 469.7, moon: 1737.4, phobos: 11.08, io: 1821.49, europa: 1560.8,
        ganymede: 2631.2, callisto: 2410.3, mimas: 198.2, enceladus: 252.1, rhea: 763.5, iapetus: 734.3, titan: 2574.76, titania: 788.9, triton: 1352.6, charon: 606, vesta: 261.4, bennu: .245, eris: 1163, makemake: 715};
    for (const [id, r] of Object.entries(km)) near(K.by[id].r / r, 1, .0025, id + ' against the second table');
    const suns = {sun: 1, proxima: .154, sirius: 1.714, vega: 2.57, pollux: 8.97, arcturus: 25.4, aldebaran: 45.1, polaris: 46.27, r136a1: 42.7, antares: 680, betelgeuse: 764, uyscuti: 909, vycma: 1420, wohg64: 1540, siriusb: .0081};
    for (const [id, r] of Object.entries(suns)) near(K.by[id].r / K.RSUN / r, 1, .015, id + ' in Suns');
    near(K.by.sgra.r, 1.2268e7, 1e5, 'Sagittarius A*: 2GM/c² of 4.154 million Suns');
    is(new Set(K.O.map(o => o.id)).size, K.O.length, 'ids once each');
    for (const o of K.O) {
        ok(o.r > 0 && o.n && o.t && o.s && K.GROUPS.includes(o.g) && /^#[0-9a-f]{6}$/.test(o.c), o.id + ' is complete');
        ok(!o.lo || o.lo <= o.r && o.r <= o.hi, o.id + ': its value lies in its range');
        if (o.x) near(Math.cbrt(o.x[0] * o.x[1] * o.x[2]), 1, .012, o.id + ': the drawn shape has the volume of its mean radius');
        if (o.k === 'map') { const f = join(ROOT, `tools/img/planets/${o.id}.webp`); ok(existsSync(f) && statSync(f).size > 8000 && statSync(f).size < 130000, o.id + ': its map is there and not too large'); }
    }
    ok(K.O.every((o, i) => !i || K.O[i - 1].r <= o.r), 'in order of size');
    const said = +html.match(/The surfaces of (\d+) worlds are maps/)[1]; is(said, K.O.filter(o => o.k === 'map').length, 'the number of mapped worlds in the text');
    for (const p of K.PRESETS) { ok(p.o.every(x => K.by[x]) && p.o.includes(p.a) && K.by[p.b], p.n + ' names bodies that exist'); if (p.order === 'sun') ok(p.o.every(x => K.ord(K.by[x]) >= 0), p.n + ' can be sorted from the Sun'); }
};

T.words = () => {
    for (const [x, s] of [[10.97, '11'], [3.667, '3.67'], [109.2, '109'], [1321.3, '1,321'], [1.3e6, '1.3 million'], [999999, '1 million'], [2.2e16, '22 quadrillion'], [6e19, '60,000 quadrillion'], [.273, '0.27'], [1, '1'], [99.96, '100'], [100, '100'], [0, '0'], [.00005, '0.00005']]) is(K.num(x), s, 'num ' + x);
    const j = K.by.jupiter, e = K.by.earth, m = K.by.moon;
    is(K.across(j.r), '139,822 km', 'Jupiter in km'); is(K.across(j.r, 'mi'), '86,881 mi', 'in miles'); is(K.across(j.r, 'earth'), '11 Earths', 'in Earths'); is(K.across(e.r, 'earth'), '1 Earth', 'one Earth'); is(K.across(K.by.bennu.r), '490 m', 'Bennu in metres'); is(K.across(K.by.bennu.r, 'mi'), '1,608 ft', 'Bennu in feet');
    is(K.say(j, e).main, 'Jupiter is 11 times as wide as Earth.', 'Jupiter and Earth'); is(K.say(j, e).more, 'By volume, 1,321 Earths would fit inside.', 'by volume');
    is(K.say(m, e).main, 'Earth is 3.67 times as wide as the Moon.', 'said from the larger one'); is(K.say(e, K.by.venus).main, 'Earth is only 5% wider than Venus.', 'nearly the same'); is(K.say(K.by.sun, e).main, 'The Sun is 109 times as wide as Earth.', 'the Sun');
    is(K.say(e, e).more, 'A jet at 900 km/h would take 44 hours to fly around it once.', 'one alone'); is(K.say(K.by.uyscuti, K.by.sun).main, 'UY Scuti is 760 to 1,700 times as wide as the Sun.', 'a doubtful size is said as a range'); ok(/Nobody knows this well: 1\.05 to 2\.38 billion km for UY Scuti\.$/.test(K.say(K.by.uyscuti, K.by.sun).more), 'and says so');
    const bet = K.say(K.by.st218, K.by.uyscuti); ok(/for Stephenson 2-18, .*for UY Scuti, so it could be the other way round\.$/.test(bet.more) && bet.main === 'Stephenson 2-18 is probably larger than UY Scuti: 0.87 to 2.8 times as wide.', 'two doubtful sizes that overlap: ' + bet.more); ok(!/other way/.test(K.say(K.by.ton618, K.by.sun).more) && !/volume/.test(K.say(K.by.ton618, K.by.sun).more), 'a black hole is far larger, and nothing is worked out from a size nobody knows');
    for (const a of K.O) for (const b of K.O) for (const u of ['km', 'mi', 'earth', 'sun']) { const s = K.say(a, b, u), t = K.say(b, a, u), all = s.main + s.more; if (/NaN|undefined|Infinity|  /.test(all) || s.main !== t.main || !/\.$/.test(all)) ok(false, `${a.id} and ${b.id} in ${u}: ${all}`); }
    pass++;
    is(K.fit(j, e).n, 11, '11 Earths across Jupiter (10.97)'); is(K.fit(e, m).n, 3, '3 Moons across Earth (3.67)'); is(K.fit(K.by.sun, e).n, 109, '109 across the Sun'); is(K.fit(e, e).n, 0, 'none across itself');
};

const lab = o => 20 + 7.2 * Math.max(o.n.length, 9), STAGES = [[390, 292], [360, 270], [320, 270], [414, 380], [768, 560], [740, 232], [1024, 430], [1280, 448], [1920, 604], [2560, 640]];
T.places = () => {
    const sets = [...K.PRESETS.map(p => p.o), ['earth'], ['earth', 'moon'], ['bennu', 'ton618'], ['saturn', 'haumea', 'phobos']];
    for (const [w, h] of STAGES) for (const ids of sets) for (const order of ids.every(x => K.ord(K.by[x]) >= 0) ? ['size', 'sun'] : ['size']) {
        const list = K.arrange(ids, order), p = K.poster(list, w, h, lab), what = `${ids.length > 5 ? ids.length + ' bodies' : ids} on ${w}x${h}`;
        if (ids.length > 30) continue;                                                  // the tour, always seen close up
        const at = list.map(o => ({o, ...p.at.get(o.id)}));
        ok(at.every(b => Math.abs(b.r / b.o.r / p.s - 1) < 1e-9), what + ': one scale');
        ok(at.every(b => b.x - b.r * K.W(b.o) >= -1 && b.x + b.r * K.W(b.o) <= w + 1 && b.y - b.r * K.HALF(b.o) >= 0 && b.y + b.r * K.HALF(b.o) + 34 <= h + 1), what + ': all of it on the stage, names too');
        ok(at.every((a, i) => at.every((b, j) => j <= i || Math.abs(a.y - b.y) >= 30 && (([u, d]) => d.y - Math.max(d.r * K.HALF(d.o), 7) >= u.y + Math.max(u.r * K.HALF(u.o), 5) + 34)(a.y < b.y ? [a, b] : [b, a]) || Math.abs(a.x - b.x) >= Math.max(a.r * K.W(a.o), lab(a.o) / 2) + Math.max(b.r * K.W(b.o), lab(b.o) / 2))), what + ': none on another, nor on its name');
        for (let i = 0; i < list.length; i++) { const c = K.closeup(list, i, w, h, lab), b = c.at.get(list[i].id); if (Math.abs(b.x - w / 2) > .01 || b.y - b.r * K.HALF(list[i]) < 0 || b.y + b.r * K.HALF(list[i]) > h - 20 || 2 * b.r < Math.min(w, h) * .28) ok(false, `${what}: ${list[i].id} close up`); }
        // glides without a jump: the chosen body between the two views, and the scale along the line
        const a = list[list.length >> 1].id, q = K.closeup(list, list.length >> 1, w, h, lab); let was = null, jump = '';
        for (let m = 0; m <= 1.0001; m += .02) { const b = K.blend(p, q, Math.min(1, m), a).at.get(a); if (was && (Math.abs(b.x - was.x) > w * .04 || Math.abs(Math.log(b.r / was.r)) > Math.abs(Math.log(q.s / p.s)) * .021 + 1e-9)) jump = jump || m.toFixed(2); was = b; }
        ok(!jump, `${what}: ${a} jumps at ${jump}`);
        for (let f = 0; f < list.length - 1; f += .25) { const s = K.closeup(list, f, w, h, lab).s, t = K.closeup(list, f + .25, w, h, lab).s; if (!(s > 0 && t > 0) || order === 'size' && t > s * 1.12) ok(false, `${what}: scale at ${f}`); }
        pass++;
    }
};

T.shape = () => {
    for (const id of ['earth', 'saturn', 'uranus', 'haumea', 'phobos', 'pluto']) for (const spin of [0, 1, 2.5]) {
        const o = K.by[id], {L: [a, b, c, d, e, f], Q, pole} = K.shape(o, spin), ax = o.x || [1, 1, 1], mul = v => { const s = Q.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]); return [a * s[0], b * s[0] + c * s[1], d * s[0] + e * s[1] + f * s[2], s]; };
        let out = 0, rim = 0, bad = 0;
        for (let i = 0; i < 4000; i++) {
            const z = 1 - 2 * (i + .5) / 4000, t = i * 2.399963, v = [Math.sqrt(1 - z * z) * Math.cos(t), Math.sqrt(1 - z * z) * Math.sin(t), z], [x, y, w, s] = mul(v);
            const m = Math.hypot(x / a, (y - b * x / a) / c); if (m > 1 + 1e-9) out++; rim = Math.max(rim, m);
            const P = [x, y, w], n = [s[0] / a - s[1] * b / (a * c) + s[2] * (b * e - c * d) / (a * c * f), s[1] / c - s[2] * e / (c * f), s[2] / f];      // as in the shader
            const near = [v[0] + 1e-5 * v[1], v[1] - 1e-5 * v[0], v[2]], l = Math.hypot(...near), Pn = mul(near.map(k => k / l)); if (Math.abs((Pn[0] - P[0]) * n[0] + (Pn[1] - P[1]) * n[1] + (Pn[2] - P[2]) * n[2]) > 1e-8) bad++;
        }
        ok(!out && rim > .995, `${id}: the outline holds every point and touches some (${out}, ${rim})`); ok(!bad, `${id}: ${bad} normals not upright on the surface`);
        near(a * c * f, ax[0] * ax[1] * ax[2], 1e-9, id + ': its volume'); near(Math.hypot(...pole), 1, 1e-9, id + ': its pole');
    }
    const e = K.shape(K.by.moon, 0); near(e.Q[2][0], 1, .02, 'the Moon shows its near side at spin 0');
};

T.model = () => {
    const m = K.model(K.by.sun, K.by.earth, 10); near(m.size, 1092, 1, 'Earth a pea of 1 cm: the Sun 1.09 m'); is(m.far, 0, 'the Sun stands where it stands');
    near(K.model(K.by.earth, K.by.earth, 10).far, 117400, 200, 'and Earth 117 m away'); near(K.model(K.by.moon, K.by.earth, 10).far, 301.7, 1, 'the Moon 30 cm from Earth'); near(K.model(K.by.neptune, K.by.earth, 10).far / 1e6, 3.54, .01, 'Neptune 3.5 km');
    for (const [t, u, v] of [['1,2', 'm', 1200], ['1,2 m', 'cm', 1200], ['1.2m', 'cm', 1200], ['120', 'cm', 1200], [' 120 cm ', 'm', 1200], ['1,200 mm', 'cm', 1200], ['12', 'in', 304.8], ["1'", 'cm', 304.8], ['.5', 'cm', 5], [',5', 'cm', 5], ['', 'cm', 0], ['0', 'cm', 0], ['-3', 'cm', 0], ['ball', 'cm', 0], ['1.2.3', 'cm', 0], ['1e9', 'cm', 0]]) near(K.mm(t, u), v, 1e-9, `"${t}" with ${u}`);
    for (const o of K.O.filter(o => o.g === 'Moons')) ok(K.HOME[o.id] && o.t.endsWith(K.by[K.HOME[o.id][0]].n) || o.id === 'moon', o.n + ' has a home'); is(K.arrange(['neptune', 'moon', 'mars', 'sun', 'earth', 'titan', 'saturn'], 'sun').map(o => o.id).join(), 'sun,earth,moon,mars,saturn,titan,neptune', 'moons follow their planets on the way out');
    near(K.model(K.by.earth, K.by.sun, 1200).size, 10.99, .02, 'the Sun 1.2 m: Earth 1.1 cm'); near(K.model(K.by.titan, K.by.earth, 10).far, 958.9, 1, 'Titan from Saturn');
    for (const [mm, s] of [[.004, 'under 0.01 mm'], [.35, '0.35 mm'], [4.4, '4.4 mm'], [16, '1.6 cm'], [240, '24 cm'], [1092, '1.1 m'], [117400, '117 m'], [3.54e6, '3.54 km']]) is(K.length(mm), s, 'length');
    is(K.like(5.2), 'a peppercorn', 'like a peppercorn'); is(K.like(220), 'a football', 'like a football'); is(K.like(1e9), null, 'like nothing'); is(K.like(1e-5), null, 'nor that');
};

T.links = () => {
    const d = K.read(''); is(d.o.join(), K.PLANETS.join(), 'without an address: the planets'); is(K.write(d), '', 'which need none'); is(K.write(K.read('?u=mi')), '?u=mi', 'but keep their unit');
    const old = K.read('?o=mercury,earth,sun,uyscuti&f=earth&u=mi'); is([old.o.join(), old.a, old.view, old.order, old.unit, old.b].join('|'), 'mercury,earth,sun,uyscuti|earth|one|size|mi|earth', 'an old address: close up, by size');
    is(K.read('?o=sun,earth').a, 'sun', 'without f the largest, as before');
    for (const x of 'bennu phobos ns enceladus vesta ceres charon makemake haumea titania eris pluto triton europa moon io callisto mercury titan ganymede mars siriusb venus earth neptune uranus saturn jupiter trappist1 proxima sun alphacena sirius vega pollux sgra arcturus polaris r136a1 aldebaran rigel antares betelgeuse uyscuti vycma st218 m87'.split(' ')) ok(K.by[x], x + ' of the old page is still there');
    for (const bad of ['?o=', '?o=nix,&f=earth', '?o=%00&u=furlong', '?f=earth', '?o=__proto__,constructor']) is(K.read(bad).o.join(), K.PLANETS.join(), bad);
    is(K.read('?o=earth,earth,moon').o.length, 2, 'a body named twice');
    { const m = K.read('?m=sun:1200'); is(m.ref + m.size + m.o.length, 'sun12008', 'a link to a model of the planets'); is(K.write(m), '?m=sun:1200', 'and back'); is(K.write(K.read('?m=sun:1200:20')) + K.read('?m=sun:1200:7').room, '?m=sun:1200:200', 'and distances squeezed into a room'); for (const bad of ['?m=sun', '?m=mars:9:20', '?m=sun:-1', '?m=sun:NaN', '?m=:']) is(K.read(bad).ref + K.read(bad).size, 'earth220', bad); }
    for (const p of K.PRESETS) for (const view of ['all', 'one']) for (const unit of ['km', 'sun']) { const st = {o: p.o, a: p.a, b: p.b, view, order: p.order || 'size', unit}, r = K.read(K.write(st)); ok(r.o.slice().sort().join() === st.o.slice().sort().join() && ['a', 'b', 'view', 'order', 'unit'].every(k => r[k] === st[k]), `${p.n}, ${view}, ${unit} comes back: ${K.write(st)}`); }
};

T.page = async () => {
    const {chromium} = createRequire(import.meta.url)('playwright'), TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/${PAGE}`, browser = await chromium.launch(), D = {viewport: {width: 1280, height: 800}}, M = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true};
    const open = async (q, as, before) => {
        const c = await browser.newContext({reducedMotion: 'reduce', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...as}), p = await c.newPage(); p.errors = [];
        p.on('pageerror', e => p.errors.push(e.message)); await c.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
        if (before) await before(p, c); await p.goto(base + q, {waitUntil: 'load'}); await p.waitForFunction(() => window.PLANETS && PLANETS.state.place); await p.waitForTimeout(350); return p;
    };
    const st = p => p.evaluate(() => ({...PLANETS.state.st, zoomed: PLANETS.state.zoomed, gl: PLANETS.state.gl, say: document.getElementById('say').innerText}));
    // Width of what is drawn along a row of pixels of a screenshot, around x: read in the page itself.
    const wide = async (p, id) => {
        const b = await p.evaluate(id => { const s = document.getElementById('stage').getBoundingClientRect(), q = PLANETS.state.place.at.get(id); return {x: s.left + q.x, y: s.top + q.y, r: q.r}; }, id);
        const png = (await p.screenshot()).toString('base64');
        return {...b, px: await p.evaluate(async ([png, x, y]) => {
            const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
            const d = g.getImageData(0, Math.round(y), c.width, 1).data, on = i => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 9; let l = Math.round(x), r = l; while (l > 0 && on(l - 1)) l--; while (r < c.width - 1 && on(r + 1)) r++; return r - l + 1;
        }, [png, b.x, b.y])};
    };
    const jobs = [
        async () => {
            const p = await open('?o=jupiter,uranus,neptune,venus,earth&f=venus&b=venus&v=all', D); await p.click('#line').catch(() => {}); await p.waitForTimeout(200); const g = {};
            for (const id of ['jupiter', 'uranus', 'neptune', 'earth']) g[id] = await wide(p, id);
            near(g.jupiter.px / (2 * g.jupiter.r), 1.0226, .025, 'Jupiter is as wide in the picture as at its equator'); near(g.neptune.px / g.uranus.px, 24.62 / 25.0, .06, 'Neptune against Uranus in pixels'); near(g.jupiter.px / g.earth.px, 11.22, .6, 'Jupiter against Earth in pixels');
            ok((await st(p)).gl, 'drawn by WebGL'); is(p.errors.join(), '', 'no errors'); await p.context().close();
        },
        async () => {
            const p = await open('', D); let s = await st(p); is(s.say.split('\n')[0], 'Jupiter is 11 times as wide as Earth.', 'the first sentence'); is(new URL(p.url()).search, '', 'no address of its own on arrival');
            const tap = async id => { const b = await p.evaluate(id => { const s = document.getElementById('stage').getBoundingClientRect(), q = PLANETS.state.place.at.get(id); return [s.left + q.x, s.top + q.y]; }, id); await p.mouse.click(...b); await p.waitForTimeout(80); };
            await tap('mars'); s = await st(p); is(s.a + s.view, 'marsall', 'a click on small Mars takes it, and leaves the view'); ok(/Earth is 1\.88/.test(s.say), 'and says how big it is');
            await p.click('#look'); await p.waitForTimeout(100); s = await st(p); is(s.view, 'one', 'zoomed in'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(80); is((await st(p)).a, 'jupiter', 'the right arrow goes on'); await p.click('#prev'); await p.waitForTimeout(80); is((await st(p)).a, 'mars', 'the button back');
            await p.waitForTimeout(250); const url = p.url(); ok(/f=mars/.test(url), 'the address follows'); await p.click('#link'); is(await p.evaluate(() => navigator.clipboard.readText()), url, 'and is what "Copy link" copies');
            await p.selectOption('#a', 'betelgeuse'); await p.waitForTimeout(100); s = await st(p); is(s.o.join(), 'betelgeuse,earth', 'two chosen in the question stand alone'); await p.selectOption('#b', 'sun'); await p.waitForTimeout(100); ok(/^Betelgeuse is 640 to 880 times as wide as the Sun/.test((await st(p)).say), 'and are compared');
            await p.click('#swap'); await p.waitForTimeout(100); s = await st(p); is(s.a + s.b, 'sunbetelgeuse', 'swapped'); ok(/^Betelgeuse is 640 to 880/.test(s.say), 'the sentence stays');
            await p.click('#picks button:nth-child(3)'); await p.waitForTimeout(100); is((await st(p)).o.length, 12, 'the moons'); await p.selectOption('#unit', 'mi'); ok(/2,159 mi/.test(await p.innerText('#tb')), 'the Moon in miles');
            await p.click('summary'); await p.click('#groups button[data-id=sun]'); await p.waitForTimeout(80); is((await st(p)).a, 'sun', 'the Sun added by hand'); await p.click('#groups button[data-id=sun]'); await p.waitForTimeout(80); ok(!(await st(p)).o.includes('sun'), 'and taken out');
            is(p.errors.join(), '', 'no errors'); await p.context().close();
        },
        async () => {
            const p = await open('?o=earth,sun&f=earth&v=all', D); await p.selectOption('#msize', 'own'); await p.fill('#mcm', '1'); const t = await p.innerText('#tb'); ok(/1\.1 m/.test(t) && /117 m/.test(t), 'Earth 1 cm: the Sun 1.1 m wide and 117 m away: ' + t);
            await p.fill('#mcm', ''); ok(!/NaN|Infinity/.test(await p.innerText('#tb')) && await p.isVisible('#bad'), 'an empty size leaves blanks and says what to type');
            await p.selectOption('#mref', 'sun'); await p.selectOption('#mu', 'm'); await p.fill('#mcm', '1,2'); await p.click('#link2'); const u = await p.evaluate(() => navigator.clipboard.readText()); ok(/m=sun:1200#model$/.test(u), 'the link takes the model along: ' + u);
            { await p.selectOption('#mroom', '20'); const t = await p.innerText('#tb'); ok(/18\.8 m/.test(t) && /fits into 20 m, the Sun included/.test(await p.innerText('#room')), 'squeezed into 20 m, with the 1.2 m of the Sun: ' + t);
              await p.selectOption('#mroom', '5'); await p.fill('#mcm', '4'); ok(/Not squeezed: the Sun alone would be 4 m wide/.test(await p.innerText('#room')), 'a Sun as large as the room says so'); await p.fill('#mcm', '1,2'); await p.selectOption('#mroom', '0'); }
            { const q = await open(new URL(u).search + '#model', D); ok(await q.evaluate(() => document.getElementById('model').getBoundingClientRect().top) < 300, 'at the list'); is(await q.innerText('#tb'), await p.innerText('#tb'), 'and brings back the same list'); is(await q.inputValue('#mcm') + await q.inputValue('#mu') + await q.inputValue('#mref'), '1.2msun', 'and the same fields'); await q.context().close(); }
            const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]), buf = readFileSync(await d.path()); is(d.suggestedFilename(), 'planet-size-comparison.png', 'the picture'); ok(buf.length > 20000 && buf.readUInt32BE(16) === 1800, `is one of the stage, large enough to send (${buf.length} bytes, ${buf.readUInt32BE(16)} wide)`);
            const lit = await p.evaluate(async b => { const im = new Image(); im.src = 'data:image/png;base64,' + b; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const q = g.getImageData(0, 0, c.width, c.height - 64).data; let n = 0; for (let i = 0; i < q.length; i += 4) if (q[i] > 200) n++; return n; }, buf.toString('base64')); ok(lit > 20000, 'with the Sun in it');
            await p.evaluate(() => scrollTo(0, 0)); const s = await p.locator('#stage').boundingBox(); await p.mouse.move(640, s.y + s.height / 2); await p.mouse.wheel(0, 300); await p.waitForTimeout(200); ok(await p.evaluate(() => scrollY) > 100, 'the wheel over the picture scrolls the page'); await p.context().close();
        },
        async () => {
            const p = await open('?o=mercury,earth,jupiter&f=earth', M), c = await p.context().newCDPSession(p), b = await p.locator('#stage').boundingBox();
            const swipe = async (dx, dy) => { const x = 200, y = b.y + b.height / 2; await c.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]}); for (let i = 1; i <= 8; i++) { await c.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + dx * i / 8, y: y + dy * i / 8}]}); await p.waitForTimeout(16); } await c.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await p.waitForTimeout(150); };
            await swipe(-130, 0); is((await st(p)).a, 'jupiter', 'a swipe to the left goes on by one'); await swipe(0, -120); ok(await p.evaluate(() => scrollY) > 30, 'a swipe upwards scrolls the page'); is((await st(p)).a, 'jupiter', 'and changes nothing');
            ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no wider than the phone'); is(p.errors.join(), '', 'no errors'); await p.context().close();
        },
        async () => {                                     // what a tester ran into: a headline about a body that had gone, a picture thrown away by the question above it
            const p = await open('?o=uyscuti,st218&f=st218&b=uyscuti&v=all', M); const chip = async id => { await p.click(`#groups button[data-id=${id}]`); await p.waitForTimeout(60); }; await p.click('summary');
            for (const id of ['sun', 'ton618', 'uyscuti', 'st218', 'earth']) await chip(id); let s = await st(p); is(s.o.slice().sort().join(), 'earth,sun,ton618', 'three by hand'); ok(/^TON 618 is .* as Earth/.test(s.say), 'the sentence is about two of them: ' + s.say);
            await p.selectOption('#a', 'ton618'); await p.selectOption('#b', 'sun'); await p.waitForTimeout(250); s = await st(p); is(s.o.length, 3, 'the question above keeps what was put together by hand'); ok(/^TON 618 is 170,000 to 280,000 times as wide as the Sun/.test(s.say), s.say);
            await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); const b = await p.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(), q = PLANETS.state.place.at.get('sun'); return [s.left + q.x, s.top + q.y]; }); await p.touchscreen.tap(...b); await p.waitForTimeout(80); s = await st(p); is(s.a + s.b, 'sunton618', 'a tap on the other one turns the question round, it is not compared with itself');
            is(p.errors.join(), '', 'no errors'); await p.context().close();
        },
        async () => {                                     // a browser without WebGL 2, and one that cannot build the shader
            for (const [how, hack] of [['no WebGL 2', () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; }], ['a shader that fails', () => { WebGL2RenderingContext.prototype.getShaderParameter = () => false; }]]) {
                const p = await open('?o=earth,neptune,sun&f=neptune&b=neptune', D, q => q.addInitScript(hack)); const w = await wide(p, 'neptune'); ok(!(await st(p)).gl && w.px > 100, `${how}: drawn plainly (${w.px} px)`); is(p.errors.join(), '', how + ': no errors'); await p.context().close();
            }
        },
        async () => { const p = await open('?o=moon,earth&f=earth&v=all', D, (q, c) => c.route(/planets\/.*webp/, r => r.abort())); const w = await wide(p, 'moon'); ok(w.px > 60, 'without its map the Moon is there in its colour'); is(p.errors.join(), '', 'no errors'); await p.context().close(); },
        async () => { const p = await open('', {...D, reducedMotion: 'no-preference'}); await p.click('#picks button:last-child'); await p.waitForTimeout(5200); const s = await st(p); ok(s.view === 'one' && s.a !== 'bennu' && s.o.length === K.O.length, 'the tour starts by itself and moves on: ' + s.a); await p.click('#tour'); await p.waitForTimeout(200); const a = (await st(p)).a; await p.waitForTimeout(2200); is((await st(p)).a, a, 'and stops'); is(p.errors.join(), '', 'no errors'); await p.context().close(); },
    ];
    await Promise.all([0, 1, 2].map(async () => { for (let j; j = jobs.shift();) try { await j(); } catch (e) { ok(false, e.message.split('\n').slice(0, 3).join(' ')); } }));
    await browser.close(); server.close();
};

for (const n of parts) { const a = pass, b = fail; await T[n](); console.log(`${n.padEnd(8)} ${pass - a} passed${fail > b ? `, ${fail - b} FAILED` : ''}`); }
console.log(fail ? `\n${fail} of ${pass + fail} failed` : `\nall ${pass} passed`);
process.exit(fail ? 1 : 0);
