#!/usr/bin/env node
// Test suite for tools/image_to_svg_converter.html (PNG to SVG Converter).
//
// Promises: a picture of known shapes gives those shapes back, to a small part of a pixel and with about as many points as
// they have; no fringe colours at soft edges; a gradient stays one gradient; JPEG noise neither adds colours nor bends edges;
// what is written (SVG, PDF, EPS, DXF) is sound and has the size asked for; odd pictures end in a result, not in an error.
//
// The tracer (<script id="core">) runs in plain Node. The pictures are drawn here: every pixel is the mean of 64 samples of a
// formula, so the right answer is known and not measured with another tool. jpeg() puts a picture through the lossy part of
// JPEG (8x8 cosine transform, the standard's example tables, colour at half size), so no picture files are needed.
// `browser` drives the page in Chromium (Playwright) and needs a server:
//
//   node test/image_to_svg_converter.mjs                     # shapes colours jpeg letters ends knots options files odd
//   npx http-server -p 8099 & node test/image_to_svg_converter.mjs browser
//
import {readFileSync, statSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const PAGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'image_to_svg_converter.html');
const ctx = {console}; vm.runInNewContext(readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';this.V = Vectorize', ctx);
const V = ctx.V;
let pass = 0, fail = 0;
const ok = (c, what, d = '') => { if (c) pass++; else { fail++; console.log(`  FAIL  ${what} ${d}`); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, `\n        got ${JSON.stringify(a)}\n        want ${JSON.stringify(b)}`);
const near = (a, b, what, t) => ok(Math.abs(a - b) <= t, what, `got ${a}, want ${b} within ${t}`);

/* ---------- pictures ---------- */
const W = [255, 255, 255], NAVY = [20, 33, 61], RED = [214, 40, 57], NONE = [0, 0, 0, 0];
const pic = (w, h, f, n = 8) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = f(x + (i + .5) / n, y + (j + .5) / n), o = c[3] ?? 255; r += c[0] * o; g += c[1] * o; b += c[2] * o; a += o; } d.set(a ? [r / a, g / a, b / a, a / n / n] : NONE, (y * w + x) * 4); } return {w, h, d}; };
const trace = (p, o = {}, detail = 1) => V.build(V.look(new Uint8ClampedArray(p.d), p.w, p.h, {detail}, () => {}), o);
const inside = P => (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [e, f] = P[j]; if (b > y !== f > y && x < (e - a) * (y - b) / (f - b) + a) c = !c; } return c; };
const YL = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const YC = [17, 18, 24, 47, 18, 21, 26, 66, 24, 26, 56, 99, 47, 66, 99, 99]; const chroma = i => (i % 8 < 4 && i < 32 ? YC[(i >> 3) * 4 + i % 8] : 99);
const COS = Array.from({length: 8}, (_, u) => Array.from({length: 8}, (_, x) => Math.cos((2 * x + 1) * u * Math.PI / 16) * (u ? .5 : Math.SQRT1_2 / 2)));
function plane(p, w, h, q, table) { const s = q < 50 ? 5000 / q : 200 - 2 * q, o = new Float64Array(w * h); for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) { const at = (x, y) => p[Math.min(h - 1, by + y) * w + Math.min(w - 1, bx + x)] - 128, F = [];
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let t = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) t += at(x, y) * COS[u][x] * COS[v][y]; const k = Math.max(1, Math.floor((table(v * 8 + u) * s + 50) / 100)); F.push(Math.round(t / k) * k); }
  for (let y = 0; y < 8 && by + y < h; y++) for (let x = 0; x < 8 && bx + x < w; x++) { let t = 0; for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) t += F[v * 8 + u] * COS[u][x] * COS[v][y]; o[(by + y) * w + bx + x] = Math.round(t + 128); } } return o; }
function jpeg(p, q) { const {w, h, d} = p, n = w * h, Y = new Float64Array(n), cw = Math.ceil(w / 2), ch = Math.ceil(h / 2), B = new Float64Array(cw * ch), R = new Float64Array(cw * ch), N = new Float64Array(cw * ch);
  for (let i = 0; i < n; i++) { const [r, g, b] = d.slice(i * 4), c = (i / w >> 1) * cw + (i % w >> 1); Y[i] = .299 * r + .587 * g + .114 * b; B[c] += 128 + (b - Y[i]) / 1.772; R[c] += 128 + (r - Y[i]) / 1.402; N[c]++; }
  for (let i = 0; i < N.length; i++) { B[i] /= N[i]; R[i] /= N[i]; } const y = plane(Y, w, h, q, i => YL[i]), b = plane(B, cw, ch, q, chroma), r = plane(R, cw, ch, q, chroma), o = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const c = (i / w >> 1) * cw + (i % w >> 1), cb = b[c] - 128, cr = r[c] - 128; o.set([y[i] + 1.402 * cr, y[i] - .344 * cb - .714 * cr, y[i] + 1.772 * cb, 255], i * 4); } return {w, h, d: o}; }

/* ---------- what came back ---------- */
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], at = (s, t) => { let p = s.p; while (p.length > 1) p = p.slice(1).map((q, i) => lerp(p[i], q, t)); return p[0]; };
const walk = loops => loops.flatMap(l => l.segs.flatMap(s => Array.from({length: 60}, (_, i) => at(s, i / 60))));
const corners = l => l.segs.map(s => s.p[0]);
const area = loops => Math.abs(loops.reduce((t, l) => { const P = walk([l]); return t + P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2; }, 0));
const layer = (D, hex) => D.layers.find(l => l.key === hex);
const worst = (P, f) => Math.max(...P.map(p => Math.abs(f(p)))), mean = (P, f) => P.reduce((t, p) => t + Math.abs(f(p)), 0) / P.length;
const apart = (hex, c) => Math.max(...c.map((v, i) => Math.abs(v - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16))));
const all = (D, o) => [V.toSVG(D, o), V.toPDF(D, o), V.toEPS(D, o), V.toDXF(D, o)];
const sound = (D, what) => ok(!/NaN|undefined|Infinity|null/.test(all(D, {}).join('')), `${what}: every number written is a number`);
/* distance to a polygon's outline */
const toEdge = P => p => Math.min(...P.map((a, i) => { const b = P[(i + 1) % P.length], v = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2))); return Math.hypot(p[0] - a[0] - t * v[0], p[1] - a[1] - t * v[1]); }));

const T = {
  shapes() {
    let D = trace(pic(128, 120, (x, y) => Math.hypot(x - 64.2, y - 61.7) < 40.3 ? NAVY : W)); const o = layer(D, '#14213d').loops[0].oval;
    ok(o, 'a circle is known as a circle'); near(o.c[0], 64.2, 'its centre, x', .02); near(o.c[1], 61.7, 'its centre, y', .02); near(o.rx, 40.3, 'its radius', .03); ok(/A40\.3 40\.3/.test(V.toSVG(D, {})), 'and written as arcs of that radius');
    const spin = (x, y, a) => [70 + x * Math.cos(a) - y * Math.sin(a), 60 + x * Math.sin(a) + y * Math.cos(a)], box = [[-40, -22], [40, -22], [40, 22], [-40, 22]].map(([x, y]) => spin(x, y, .3)), R = inside(box);
    D = trace(pic(140, 120, (x, y) => R(x, y) ? NAVY : W)); let L = layer(D, '#14213d').loops; eq([L.length, L[0].segs.length], [1, 4], 'a turned rectangle has four points');
    for (const c of box) ok(corners(L[0]).some(p => Math.hypot(p[0] - c[0], p[1] - c[1]) < .15), 'and they are its corners', JSON.stringify(corners(L[0])));
    const star = Array.from({length: 10}, (_, i) => { const r = i % 2 ? 22 : 54, a = i * Math.PI / 5 - Math.PI / 2 + .1; return [70 + r * Math.cos(a), 70 + r * Math.sin(a)]; }), S = inside(star); D = trace(pic(140, 140, (x, y) => S(x, y) ? RED : W)); L = layer(D, '#d62839').loops;
    ok(L[0].segs.length <= 12, 'a star of ten corners takes at most twelve points', L[0].segs.length); ok(worst(walk(L), toEdge(star)) < .4, 'none of its outline is .4 pixels off', worst(walk(L), toEdge(star)));
    const e = (x, y) => (x - 60) ** 2 / 45.5 ** 2 + (y - 50) ** 2 / 28.2 ** 2; D = trace(pic(120, 100, (x, y) => e(x, y) < 1 ? NAVY : W)); const v = layer(D, '#14213d').loops[0].oval; ok(v, 'an ellipse is known as one'); near(Math.max(v.rx, v.ry), 45.5, 'its long axis', .05); near(Math.min(v.rx, v.ry), 28.2, 'its short axis', .05);
    D = trace(pic(100, 100, (x, y) => { const r = Math.hypot(x - 50, y - 50); return r < 40 && r > 25 ? NAVY : W; }), {layers: 'cut'}); near(area([layer(D, '#14213d').loops[0]]), Math.PI * 1600, 'a ring: the outer circle', 12); eq(layer(D, '#14213d').loops.length, 2, 'and its hole');
    // side by side means side by side: the areas of all shapes add up to the picture, with nothing between them and nothing twice
    const three = pic(120, 90, (x, y) => Math.hypot(x - 50, y - 45) < 28 ? NAVY : x + y * .4 > 70 ? RED : W); D = trace(three, {layers: 'cut'}); near(D.layers.reduce((t, l) => t + area(l.loops), 0), 120 * 90, 'shapes side by side cover the picture once', 1.5);
  },
  colours() {
    let D = trace(pic(120, 90, (x, y) => Math.hypot(x - 50, y - 45) < 28 ? NAVY : x + y * .4 > 70 ? RED : W)); eq(D.colours.map(c => c.key).sort(), ['#14213d', '#d62839', '#ffffff'], 'three colours give three, and none of the mixtures at their edges');
    D = trace(pic(120, 90, (x, y) => Math.hypot(x - 60, y - 45) < 30 ? RED : NONE)); eq([D.colours.length, D.colours[0].hex, D.layers.length], [1, '#d62839', 1], 'on nothing: one colour, no white behind it, no fringe'); ok(D.clear, 'and the file stays see-through');
    D = trace(pic(80, 80, (x, y) => Math.hypot(x - 40, y - 40) < 25 ? [...RED, 128] : NONE)); near(D.layers[0].paint.op, .5, 'half see-through stays half see-through', .02);
    const mix = t => NAVY.map((v, i) => v + ([230, 120, 60][i] - v) * t); D = trace(pic(160, 120, (x, y) => Math.hypot(x - 80, y - 60) < 50 ? mix((y - 10) / 100) : W)); const g = D.layers.find(l => l.paint.grad);
    ok(g && g.paint.grad.kind === 'linear' && D.layers.length === 2, 'a gradient is one shape with a gradient', D.layers.map(l => l.key).join(' ')); if (g) { const q = g.paint.grad; near(Math.sin(Math.atan2(q.b[0] - q.a[0], q.b[1] - q.a[1])), 0, 'which runs straight down', .03); ok(/<linearGradient/.test(V.toSVG(D, {})) && /ShadingType 2/.test(V.toPDF(D, {})), 'in the SVG and in the PDF'); }
  },
  jpeg() {
    const cream = [248, 244, 235], orange = [226, 87, 30], green = [32, 58, 44], legs = [[0, -40], [36, 30], [-36, 30]].map(([x, y]) => [70 + x, 66 + y]), A = inside(legs);
    const src = pic(220, 140, (x, y) => A(x, y) ? orange : Math.hypot(x - 158, y - 66) < 38.5 ? green : y > 122 && y < 124.2 && x > 20 && x < 200 ? orange : cream), D = trace(jpeg(src, 60));
    eq(D.colours.length, 3, 'three colours after JPEG at quality 60: no more, no fewer'); for (const [n, c] of [['cream', cream], ['orange', orange], ['green', green]]) ok(D.colours.some(k => apart(k.hex, c) <= 7), `${n} is found again`, D.colours.map(c => c.hex).join(' '));
    const G = D.layers.find(l => apart(l.key.slice(0, 7), green) <= 7).loops, O = D.layers.find(l => apart(l.key.slice(0, 7), orange) <= 7).loops, big = O.slice().sort((a, b) => area([b]) - area([a]))[0], bar = O.find(l => l !== big);
    ok(mean(walk(G), p => Math.hypot(p[0] - 158, p[1] - 66) - 38.5) < .12, 'the circle is .12 pixels off on average at most', mean(walk(G), p => Math.hypot(p[0] - 158, p[1] - 66) - 38.5)); ok(mean(walk([big]), toEdge(legs)) < .2, 'the triangle .2', mean(walk([big]), toEdge(legs))); ok(big.segs.length <= 7, 'with at most seven points', big.segs.length);
    ok(bar, 'a line two pixels thick keeps its colour'); if (bar) { const y = walk([bar]).map(p => p[1]); near(Math.max(...y) - Math.min(...y), 2.2, 'and its thickness', .7); }
    // 1.5 pixel strokes at quality 62, as in the small print of a logo
    const E = jpeg(pic(150, 60, (x, y) => (x > 20 && x < 21.6 || x > 20 && x < 32 && (y > 20 && y < 21.6 || y > 28.4 && y < 30)) && y > 20 && y < 40 || (x > 60 && x < 74 && y > 20 && y < 21.6 || x > 66.2 && x < 67.8 && y > 20 && y < 40) ? orange : cream), 62), F = trace(E);
    const o = F.layers.filter(l => apart(l.key.slice(0, 7), orange) < 40); eq([o.length, o[0] && o[0].loops.length], [1, 2], 'thin letters: an F and a T, both in one orange'); if (o[0]) near(area(o[0].loops), 1.6 * 20 + 10.4 * 3.2 + 14 * 1.6 + 1.6 * 18.4, 'with as much ink as they had', 22);
  },
  options() {
    const p = pic(120, 90, (x, y) => { const r = Math.hypot(x - 60, y - 45); return r < 12 ? W : r < 30 ? RED : x > 100 && y > 10 && y < 80 ? NAVY : W; }), D = trace(p); eq(D.ground, '#ffffff', 'white is the background');
    let E = trace(p, {ground: 'around'}); near(area(layer(E, '#ffffff').loops), Math.PI * 144, 'removed outside only: the white of the eye stays', 8); E = trace(p, {ground: 'all'}); ok(!layer(E, '#ffffff'), 'removed everywhere'); near(area(layer(E, '#d62839').loops), Math.PI * (900 - 144), 'the eye is a hole', 12);
    E = trace(p, {gone: ['#d62839']}); eq([!!layer(E, '#d62839'), E.colours.find(c => c.key === '#d62839').on], [false, false], 'a colour taken out is gone, and can be put back'); ok(/#00aa77/.test(V.toSVG(D, {swap: {'#d62839': '#00aa77'}})) && !/#d62839/.test(V.toSVG(D, {swap: {'#d62839': '#00aa77'}})), 'a colour changed is written changed');
    eq(trace(p, {colours: 2}).colours.length, 2, 'two colours when two are asked for'); const dots = pic(160, 120, (x, y) => Math.hypot(x - 80, y - 60) < 40 || Math.hypot(x - 14, y - 14) < 1.2 ? NAVY : W); ok(trace(dots, {}, 2).shapes > trace(dots, {}, 0).shapes, 'Fine keeps the speck that Simple leaves out');
  },
  files() {
    const D = trace(pic(128, 120, (x, y) => Math.hypot(x - 64, y - 60) < 40 ? NAVY : W)), [svg, pdf, eps, dxf] = all(D, {width: 100, unit: 'mm'});
    ok(/^<svg [^>]*width="100mm" height="93\.75mm" viewBox="0 0 128 120"/.test(svg), 'SVG: 100 mm wide', svg.slice(0, 140)); ok(/viewBox="0 0 128 120"/.test(V.toSVG(D, {})) && !/mm"/.test(V.toSVG(D, {})), 'SVG: in pixels without a size');
    ok(/MediaBox\[0 0 283\.46 265\.75\]/.test(pdf), 'PDF: 100 mm are 283.46 points'); const x = +pdf.match(/startxref\n(\d+)/)[1]; eq(pdf.slice(x, x + 4), 'xref', 'PDF: startxref points at the table');
    const bad = pdf.slice(x).split('\n').slice(3).filter(l => / n\s*$/.test(l)).findIndex((l, i) => !pdf.startsWith(`${i + 1} 0 obj`, +l.slice(0, 10))); eq(bad, -1, 'PDF: every object is where the table says'); const m = pdf.match(/Length (\d+)>>\nstream\n([\s\S]*?)\n?endstream/); near(m[2].length, +m[1], 'PDF: the stream is as long as it says', 1);
    ok(/%%BoundingBox: 0 0 284 266/.test(eps) && /%%HiResBoundingBox: 0 0 283\.465 265\.748/.test(eps) && /showpage\s+%%EOF\s*$/.test(eps), 'EPS: box and end');
    const n = dxf.trim().split('\n').map(s => s.trim()); ok(n.length % 2 === 0 && n[n.length - 1] === 'EOF', 'DXF: pairs of code and value, and an end'); eq(n[n.indexOf('$INSUNITS') + 2], '4', 'DXF: in millimetres'); const xs = []; for (let i = 0; i < n.length; i += 2) if (n[i] === '0' && n[i + 1] === 'VERTEX') xs.push(+n[i + 5]); near(Math.max(...xs), 100, 'DXF: 100 wide', .01);
    ok(all(D, {}).every(t => /^[\x00-\x7f]*$/.test(t)), 'plain ASCII in all four');
  },
  odd() {
    let s = 5; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, one = (w, h, f) => pic(w, h, f, 1), run = (n, p, f, o) => { try { const D = trace(p, o); sound(D, n); ok(f(D), n, `${D.shapes} shapes, ${D.nodes} points, ${D.colours.length} colours`); } catch (e) { ok(false, n, e.stack.split('\n').slice(0, 2).join(' ')); } };
    run('one flat colour', one(50, 40, () => RED), D => D.shapes === 1 && D.nodes === 4); run('a single pixel', one(1, 1, () => RED), D => D.shapes === 1); run('nothing but transparency', one(30, 30, () => NONE), D => D.layers.length === 0);
    run('one row of pixels', one(200, 1, x => x % 20 < 10 ? NAVY : W), D => D.shapes >= 10); run('one column of pixels', one(1, 300, (x, y) => y < 150 ? NAVY : W), D => D.shapes === 2); run('two by two', one(2, 2, (x, y) => (x ^ y) & 1 ? NAVY : W), () => true);
    run('a chessboard', one(64, 64, (x, y) => (x >> 3) + (y >> 3) & 1 ? NAVY : W), D => D.colours.length === 2); run('noise', one(70, 70, () => [rnd() * 255, rnd() * 255, rnd() * 255]), D => D.nodes > 10); run('all colours removed', one(20, 20, x => x < 10 ? NAVY : W), D => D.layers.length === 0, {gone: ['#14213d', '#ffffff']});
    const icon = one(24, 24, (x, y) => (x >> 2) + (y >> 2) & 1 && x < 20 ? NAVY : W); run('pixel art keeps its right angles', icon, D => D.layers.every(l => l.loops.every(o => o.segs.every(s => s.p.length === 2 && (Math.abs(s.p[0][0] - s.p[1][0]) < 1e-6 || Math.abs(s.p[0][1] - s.p[1][1]) < 1e-6)))));
  },
  letters() { // a serif M with hairlines, in a JPEG, once lost its left leg: every stroke has to be in the result, all in one piece
    const cream = [248, 244, 235], green = [32, 58, 44], orange = [226, 87, 30], quad = (x0, y0, x1, y1, w) => inside([[x0, y0], [x0 + w, y0], [x1 + w, y1], [x1, y1]]);
    for (const s of [1, 1.2]) for (const q of [55, 62, 80]) { const at = (x, y) => [20 + x * s, 20 + y * s], S = [quad(...at(5, 0), ...at(5, 26), 2 * s), quad(...at(5, 0), ...at(15, 22), 6 * s), quad(...at(26, 0), ...at(16, 22), 2.2 * s), quad(...at(26, 0), ...at(26, 26), 6 * s), quad(...at(1, 24), ...at(1, 26), 10 * s), quad(...at(22, 24), ...at(22, 26), 14 * s), quad(...at(1, 0), ...at(1, 2), 8 * s), quad(...at(26, 0), ...at(26, 2), 10 * s)];
      const D = trace(jpeg(pic(130, 70, (x, y) => S.some(f => f(x, y)) ? green : Math.hypot(x - 98, y - 34) < 18 ? orange : cream), q)), l = D.layers.filter(l => apart(l.key.slice(0, 7), green) < 30);
      const P = l[0] ? l[0].loops.map(o => inside(walk([o]))) : [], ink = (x, y) => P.filter(f => f(x, y)).length % 2 === 1, spots = [[6, 8], [6, 13], [6, 19], [21.6, 12], [24.3, 6.5], [12, 11], [29, 13], [3, 25]].filter(([x, y]) => !ink(...at(x, y)));
      eq([l.length, spots], [1, []], `an M of ${Math.round(26 * s)} pixels at quality ${q}: every stroke is there`); }
  },
  ends() { // the feet of a serif are cut off straight, the ends of a pen stroke are round: the pixels decide, not a taste
    const feet = [[20, 20], [52, 20], [52, 24], [41, 24], [41, 56], [52, 56], [52, 60], [20, 60], [20, 56], [31, 56], [31, 24], [20, 24]].map(([x, y]) => [x + .3, y + .4]), I = inside(feet);
    for (const [q, off, most] of [[0, .35, 16], [75, .8, 22]]) { const src = pic(80, 80, (x, y) => I(x, y) ? NAVY : W), D = trace(q ? jpeg(src, q) : src), l = D.layers.find(l => apart(l.key.slice(0, 7), NAVY) < 12).loops[0], C = corners(l);
      ok(feet.every(p => C.some(c => Math.hypot(p[0] - c[0], p[1] - c[1]) < off)), `an I with 4 pixel serifs${q ? ' in a JPEG' : ''}: all twelve corners are corners`, JSON.stringify(C.map(c => c.map(v => +v.toFixed(1))))); ok(C.length <= most, `and there are at most ${most}`, C.length); }
    const pen = p => { const t = Math.max(0, Math.min(1, ((p[0] - 20) * 60 + (p[1] - 30) * 20) / 4000)); return Math.hypot(p[0] - 20 - t * 60, p[1] - 30 - t * 20); }, D = trace(pic(100, 80, (x, y) => pen([x, y]) < 3 ? NAVY : W)); ok(worst(walk(layer(D, '#14213d').loops), p => pen(p) - 3) < .3, 'a pen stroke 6 pixels wide keeps its round ends', worst(walk(layer(D, '#14213d').loops), p => pen(p) - 3));
  },
  knots() { // where strokes of several colours run together no outline may cross itself: a cutter would follow it
    const cream = [248, 244, 235], green = [32, 58, 44], orange = [226, 87, 30], gold = [250, 180, 35], rod = (p, x0, y0, x1, y1, r) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((p[0] - x0) * dx + (p[1] - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - x0 - t * dx, p[1] - y0 - t * dy) < r; };
    const wheel = (p, cx, cy) => { const d = Math.hypot(p[0] - cx, p[1] - cy); if (Math.abs(d - 34) < 2.6) return true; for (let k = 0; k < 12; k++) if (rod(p, cx, cy, cx + 34 * Math.cos(k * Math.PI / 6 + .1), cy + 34 * Math.sin(k * Math.PI / 6 + .1), .8)) return true; return false; };
    for (const q of [55, 70, 85]) { const D = trace(jpeg(pic(200, 110, (x, y) => { const p = [x, y]; return Math.hypot(x - 100, y - 62) < 6 ? gold : Math.hypot(x - 100, y - 62) < 9 ? green : rod(p, 45, 62, 100, 62, 3.5) || rod(p, 45, 62, 70, 22, 3.5) || rod(p, 70, 22, 98, 60, 3.5) || rod(p, 70, 22, 130, 22, 3.5) || rod(p, 130, 22, 150, 62, 3.5) ? orange : wheel(p, 45, 62) || wheel(p, 150, 62) ? green : cream; }), q));
      let n = 0; const X = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
      for (const l of D.layers) for (const o of l.loops) { const P = o.segs.flatMap(s => s.t === 'L' ? [s.p[0]] : Array.from({length: 8}, (_, i) => at(s, i / 8))), m = P.length; for (let i = 0; i < m; i++) for (let k = i + 2; k < m; k++) { if (!i && k === m - 1) continue; const a = P[i], b = P[(i + 1) % m], c = P[k], d = P[(k + 1) % m]; if (X(a, b, c) * X(a, b, d) < -1e-9 && X(c, d, a) * X(c, d, b) < -1e-9) n++; } }
      eq(n, 0, `two wheels and a frame, quality ${q}: no outline crosses itself`); }
  },
  async browser() {
    const {chromium} = createRequire(import.meta.url)('playwright'), b = await chromium.launch({env: {...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8'}}), U = (process.env.BASE || 'http://localhost:8099') + '/tools/image_to_svg_converter.html';
    const png = p => { const c = createRequire(import.meta.url)('zlib'), t = []; const crc = u => { let x = ~0; for (const v of u) { x ^= v; for (let k = 0; k < 8; k++) x = x & 1 ? x >>> 1 ^ 0xEDB88320 : x >>> 1; } return ~x >>> 0; }, part = (n, d) => { const l = Buffer.alloc(4), e = Buffer.alloc(4), q = Buffer.concat([Buffer.from(n), d]); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(q)); t.push(l, q, e); };
      const I = Buffer.alloc(13); I.writeUInt32BE(p.w); I.writeUInt32BE(p.h, 4); I[8] = 8; I[9] = 6; const raw = Buffer.alloc((p.w * 4 + 1) * p.h); for (let y = 0; y < p.h; y++) Buffer.from(p.d.buffer).copy(raw, y * (p.w * 4 + 1) + 1, y * p.w * 4, (y + 1) * p.w * 4); part('IHDR', I); part('IDAT', c.deflateSync(raw)); part('IEND', Buffer.alloc(0)); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...t]); };
    const logo = {name: 'Müller & Söhne.png', mimeType: 'image/png', buffer: png(pic(160, 120, (x, y) => Math.hypot(x - 60, y - 60) < 35 ? NAVY : x > 110 && x < 140 && y > 30 && y < 90 ? RED : W))};
    await Promise.all([[1280, 800, false], [390, 844, true]].map(async ([width, height, isMobile]) => {
      const n = isMobile ? 'phone' : 'desktop', c = await b.newContext({viewport: {width, height}, isMobile, hasTouch: isMobile, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write']}), p = await c.newPage(), errors = [], calls = [];
      p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); p.on('request', r => { if (!r.url().startsWith(new URL(U).origin) && !/^(data|blob):/.test(r.url()) || r.method() !== 'GET') calls.push(r.url()); });
      const ready = () => p.waitForFunction(() => document.querySelector('#busy').hidden && document.querySelector('#facts').textContent, null, {timeout: 30000}), chips = () => p.$$eval('#chips .chip', l => l.map(e => e.title)), get = async s => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(s)]); return [d.suggestedFilename(), readFileSync(await d.path(), 'latin1')]; };
      await p.goto(U); await ready(); ok(await p.isVisible('#open') && !await p.isVisible('#save'), `${n}: arrives with a traced example`); const box = await p.locator('#open').boundingBox(); ok(box.y + box.height < height, `${n}: the button to open is on the first screen`);
      await p.setInputFiles('#file', logo); await p.waitForFunction(() => document.querySelector('#name').textContent === 'Müller & Söhne.png'); await ready(); eq((await chips()).sort(), ['#14213d', '#d62839', '#ffffff'], `${n}: three swatches`);
      let [f, t] = await get('#save'); eq(f, 'Müller & Söhne.svg', `${n}: the file keeps its name`); ok(t.startsWith('<svg') && (t.match(/<path/g) || []).length === 3, `${n}: an SVG of three shapes`); [f, t] = await get('#also [data-as=pdf]'); ok(/\.pdf$/.test(f) && t.startsWith('%PDF'), `${n}: a PDF`); [f, t] = await get('#also [data-as=eps]'); ok(t.startsWith('%!PS'), `${n}: an EPS`); [f, t] = await get('#also [data-as=dxf]'); ok(/EOF\s*$/.test(t), `${n}: a DXF`); [f, t] = await get('#also [data-as=png]'); ok(t.slice(1, 4) === 'PNG', `${n}: a PNG`);
      await p.click('#chips [title="#d62839"]'); await p.click('#edit >> text=Delete'); await ready(); await p.waitForFunction(() => document.querySelector('#chips .off')); [f, t] = await get('#save'); ok(!/d62839/.test(t), `${n}: a colour removed is not in the file`); await p.click('#undo'); await p.waitForFunction(() => !document.querySelector('#chips .off')); await ready(); [f, t] = await get('#save'); ok(/d62839/.test(t), `${n}: undo brings it back`);
      if (!await p.isVisible('.hex')) await p.click('#chips [title="#d62839"]'); await p.fill('.hex', 'dark blue'); await p.press('.hex', 'Enter'); ok(await p.inputValue('.hex') === '#00008b', `${n}: a colour may be named`); await p.fill('.hex', 'grellowish'); await p.press('.hex', 'Enter'); ok(/dark blue/.test(await p.textContent('#edit')), `${n}: a name nobody knows is explained at the field`); await p.fill('.hex', '00AA77'); ok(await p.waitForFunction(() => document.querySelector('#chips [aria-pressed=true]').style.background === 'rgb(0, 170, 119)'), `${n}: a colour code typed is taken at once`); [f, t] = await get('#save'); ok(/#00aa77/.test(t) && !/d62839/.test(t), `${n}: and written to the file`); await p.click('#undo'); await ready();
      await p.click('label:has([value=around])'); await p.click('#save', {noWaitAfter: true, trial: true}); { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); ok(!/ffffff/.test(readFileSync(await d.path(), 'latin1')), `${n}: a file asked for while a change is still being traced has that change`); } await p.waitForTimeout(100); await ready(); await p.waitForFunction(() => document.querySelector('#chips .off')); [f, t] = await get('#save'); ok(!/ffffff/.test(t), `${n}: background removed`);
      await p.setInputFiles('#file', {name: 'Angebot.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK nothing')}); await p.waitForSelector('#bad:not([hidden])'); ok(/not a picture/.test(await p.textContent('#bad')) && (await p.textContent('#name')) === logo.name, `${n}: a wrong file is named, and the picture stays`); await p.click('#bad button'); ok(!await p.isVisible('#bad'), `${n}: the message can be sent away`);
      await p.click('#cut summary'); await p.fill('#width', '12,5'); await p.selectOption('#unit', 'cm'); await p.fill('#width', '12,5'); [f, t] = await get('#save'); const H = +(t.match(/width="12\.5cm" height="([\d.]+)cm"/) || [])[1]; ok(H > 7.5 && H < 7.75, `${n}: a size with a decimal comma is that of the logo, without the empty edges`, t.slice(0, 120));
      await p.click('label:has(#trim)'); [f, t] = await get('#save'); ok(/width="12\.5cm" height="9\.375cm"/.test(t), `${n}: or that of the whole picture`, t.slice(0, 120)); await p.click('label:has(#trim)'); await p.fill('#width', 'abc'); ok(/number/.test(await p.textContent('#height')), `${n}: letters are answered`); await p.fill('#width', '12,5');
      await p.waitForTimeout(500); await p.reload(); await p.waitForFunction(() => document.querySelector('#name').textContent); await ready(); ok((await p.textContent('#name')) === logo.name && await p.isChecked('[value=around]') && (await p.inputValue('#width')) === '12,5', `${n}: a reload keeps the picture and what was set`);
      await p.click('#forget'); await p.waitForTimeout(200); await p.reload(); await ready(); ok(await p.isVisible('#open'), `${n}: forgotten when asked to`); eq([errors, calls], [[], []], `${n}: no errors, and nothing is sent`); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n}: nothing sticks out sideways`); await c.close();
    }));
    { // ink on a photographed sheet loses the sheet unasked, and gets it back with a tap; a DXF is made for the cutter whatever the setting
      const c = await b.newContext({reducedMotion: 'reduce', acceptDownloads: true}), p = await c.newPage(), get = async s => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(s)]); return readFileSync(await d.path(), 'latin1'); }; await p.goto(U); await p.waitForFunction(() => document.querySelector('#facts').textContent);
      const wave = (x, y) => Math.abs(y - 70 - 30 * Math.sin(x / 14)) < 3.4 && x > 30 && x < 210, sheet = jpeg(pic(240, 140, (x, y) => wave(x, y) ? [36, 38, 60] : [226 - x * .22 - y * .1, 222 - x * .22 - y * .1, 212 - x * .22 - y * .1]), 70); await p.setInputFiles('#file', {name: 'ink.png', mimeType: 'image/png', buffer: png(sheet)});
      const put = p.locator('#note button', {hasText: 'Put it back'}); await put.waitFor(); let t = await get('#save'); ok((t.match(/<path/g) || []).length === 1 && !/Gradient/.test(t), 'a signature on paper is only the ink', t.slice(0, 300)); await put.click(); await p.locator('#note button', {hasText: 'Remove the paper'}).waitFor(); t = await get('#save'); ok(/Gradient/.test(t), 'the paper can be put back');
      await p.setInputFiles('#file', logo); await p.waitForFunction(() => document.querySelector('#name').textContent.startsWith('Müller') && document.querySelector('#busy').hidden && document.querySelector('#facts').textContent); const A = await get('#also [data-as=dxf]'), S = await get('#save'); await p.click('#cut summary'); await p.click('label:has([value=cut])'); await p.waitForFunction(() => /exactly/.test(document.querySelector('#why').textContent) && document.querySelector('#busy').hidden); await p.waitForTimeout(600); const B = await get('#also [data-as=dxf]'), R = await get('#save'); ok(A === B && S !== R, 'a DXF is the same, cut exactly, with either setting'); await c.close();
    }
    { // the slow case can be stopped, and leaves what was there
      const c = await b.newContext({reducedMotion: 'reduce'}), p = await c.newPage(); await p.goto(U); await p.waitForFunction(() => document.querySelector('#facts').textContent); await p.setInputFiles('#file', logo); await p.waitForFunction(() => document.querySelector('#name').textContent && document.querySelector('#busy').hidden && document.querySelector('#facts').textContent);
      let s = 9; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; await p.setInputFiles('#file', {name: 'noise.png', mimeType: 'image/png', buffer: png(pic(700, 700, () => [rnd() * 255, rnd() * 255, rnd() * 255], 1))}); await p.waitForSelector('#busy:not([hidden])'); await p.click('#stop'); ok((await p.textContent('#name')) === logo.name && await p.isEnabled('#save'), 'Cancel gives the picture before back'); await c.close();
    }
    await b.close();
  },
};
const size = statSync(PAGE).size; ok(size < 200e3, 'the page stays under 200 KB', size);
const want = process.argv.slice(2), t0 = Date.now();
for (const k of want.length ? want : Object.keys(T).filter(k => k !== 'browser')) { if (!T[k]) { console.log('no such suite: ' + k); process.exit(1); } console.log(k); await T[k](); }
console.log(`${pass} passed, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(1)} s`); process.exit(fail ? 1 : 0);
