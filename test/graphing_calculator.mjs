#!/usr/bin/env node
// Test suite for tools/graphing_calculator.html (Graphing Calculator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises key points a stranger can trust
// without checking, so expected values are worked out by hand from the equations (x² − 4x + 3 = (x − 1)(x − 3),
// x³ − 3x has turning points at x = ±1, x² − 4 = 2x + 1 at x = 1 ± √6, ∫₀^π sin = 2, ∫₁^e 1/x = 1, Γ(1.5) = √π/2,
// ∫ e^(−x²) over the line = √π) and compared at the 4 decimals the page shows (1e-9 where the page shows more).
// It also checks the conventions people bring from school and from other graphing tools:
// - ^ binds tighter than unary minus and is right associative;
// - sin 2x = sin(2x), and log is base 10, ln is natural;
// - (−8)^(1/3) = −2 on the real line;
// - x = 3 is a vertical line;
// - an undefined letter is a slider.
// And it checks what people paste: × − ² √ π θ ≤, LaTeX from another grapher, a decimal comma, plus inputs that break
// tools: empty, whitespace, huge, deeply nested, malformed. No browser needed.
//
//   node test/graphing_calculator.mjs                # everything
//   node test/graphing_calculator.mjs points area     # named suites only
//
// Suites: parse, classify, values, deg, points, cross, area, slope, format, link, edges.
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(HERE, '..', 'tools', 'graphing_calculator.html'), 'utf8');
const ctx = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const G = ctx.module.exports;
const ALL = ['parse', 'classify', 'values', 'deg', 'points', 'cross', 'area', 'slope', 'format', 'link', 'edges'];
const picked = process.argv.slice(2);
let fails = 0, passes = 0;
const pass = () => passes++;
const fail = (m) => { fails++; console.log('  FAIL  ' + m); };
const eq = (got, want, what) => (got === want ? pass() : fail(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));
const near = (got, want, tol, what) => (got === want || Math.abs(got - want) <= tol || (Number.isNaN(want) && Number.isNaN(got)) ? pass() : fail(`${what}: got ${got}, want ${want}`));
const one = (src, opt) => G.analyze([src], opt)[0];
// value of a single y = f(x) line at x
const at = (src, x, opt) => { const r = one(src, opt); if (r.kind === 'value') return r.value; if (r.kind !== 'fx') { fail(`${src} should be y = f(x), is ${r.kind} ${r.msg || ''}`); return NaN; } return r.f(x); };
const val = (src, want, x = 2, tol = 1e-12, opt) => near(at(src, x, opt), want, tol * Math.max(1, Math.abs(want)), `${src} at x=${x}`);
const kind = (src, want, opt) => { const r = one(src, opt); eq(r.kind + (r.axis ? ':' + r.axis : '') + (r.op && r.op !== '=' ? r.op : ''), want, `kind of ${JSON.stringify(src)}${r.msg ? ' (' + r.msg + ')' : ''}`); return r; };
const bad = (src, re) => { const r = one(src); if (r.kind === 'error' && (!re || re.test(r.msg))) pass(); else fail(`${JSON.stringify(src)} should fail${re ? ' with ' + re : ''}, got ${r.kind} ${r.msg || ''}`); };
const f4 = (v) => G.fmt(v);
// key points of y = f(x) on [a, b] as the page samples them (2 samples per pixel of an 800 px window)
function points(src, a = -10, b = 10, opt) {
  const r = one(src, opt); const n = 1600, yp = (b - a) / 800;
  const s = G.sampleFx(r.f, a, b, n, yp);
  return G.interest(r.f, s.xs, s.ys, yp).filter(p => !p.more).map(p => `${p.types.join('/')}(${f4(p.x)}, ${f4(p.y)})`).join(' ');
}
function cross(s1, s2, a = -10, b = 10) {
  const f = one(s1).f, g = one(s2).f, n = 1600, yp = (b - a) / 800;
  const A = G.sampleFx(f, a, b, n, yp), B = G.sampleFx(g, a, b, n, yp);
  return G.intersect(f, g, A.xs, A.ys, B.ys, yp).map(p => `(${f4(p.x)}, ${f4(p.y)})`).join(' ');
}

const T = {
  parse() {
    val('2x+1', 5); val('2 x + 1', 5); val('x(x+1)', 6); val('(x+1)(x-1)', 3); val('2(x)', 4); val('3x^2', 12);
    val('-x^2', -4); val('(-x)^2', 4); val('2^3^2', 512, 0); val('2^-x', 0.25); val('x^-1', 0.5); val('-2^2', -4, 0);
    val('sin x', Math.sin(2)); val('sin 2x', Math.sin(4)); val('sin x cos x', Math.sin(2) * Math.cos(2)); val('sinx', Math.sin(2));
    val('sin(x)^2', Math.sin(2) ** 2); val('sin^2 x', Math.sin(2) ** 2); val('sin^-1(x/4)', Math.asin(0.5)); val('2sin(x)', 2 * Math.sin(2));
    val('ln x / 2', Math.log(2) / 2); val('log(x)', Math.log10(2)); val('ln(x)', Math.log(2)); val('log_2(x)', 1); val('log2(x)', 1);
    val('log(x, 2)', 1); val('log_{10}(100x)', Math.log10(200)); val('log10(x)', Math.log10(2)); val('exp(x)', Math.exp(2));
    val('e^x', Math.exp(2)); val('2e', 2 * Math.E, 0); val('pi x', 2 * Math.PI); val('pix', 2 * Math.PI); val('2pi', 2 * Math.PI);
    val('xx', 4); val('x x', 4); val('|x - 5|', 3); val('|x|-|x - 5|', -1); val('||x|-5|', 3); val('abs(x)', 2);
    val('sqrt x', Math.SQRT2); val('sqrt(x)+1', Math.SQRT2 + 1); val('cbrt(-8)', -2, 0); val('nthroot(x,2)', Math.SQRT2); val('nthRoot(-8,3)', -2, 0);
    val('x!', 2); val('3!', 6, 0); val('0.5!', Math.sqrt(Math.PI) / 2, 0, 1e-12); val('(x+1)!', 6);
    val('floor(x/3)', 0); val('ceil(x/3)', 1); val('round(2.5)', 3, 0); val('round(-2.5)', -3, 0); val('sign(-x)', -1);
    val('mod(-7, 3)', 2, 0); val('mod(7, -3)', -2, 0); val('min(x, 1, 3)', 1); val('max(x, 1, 3)', 3); val('gcd(12, 18)', 6, 0); val('lcm(4, 6)', 12, 0);
    val('1e3x', 2000); val('1.5e-3', 0.0015, 0); val('.5x', 1); val('x/2/2', 0.5); val('x/2x', 2);
    val('atan2(1, 1)', Math.PI / 4, 0); val('arctan(x)', Math.atan(2)); val('asinh(x)', Math.asinh(2)); val('sec(x)', 1 / Math.cos(2));
    val('phi', (1 + Math.sqrt(5)) / 2, 0); val('tau', 2 * Math.PI, 0); val('PI', Math.PI, 0); val('E', Math.E, 0);
  },
  classify() {
    kind('x^2', 'fx:x'); kind('y = x^2', 'fx:x'); kind('x^2 = y', 'fx:x'); kind('f(x) = x^2', 'fx:x'); kind('y=5', 'fx:x');
    kind('x = 3', 'fx:y'); kind('x = y^2 - 2', 'fx:y'); kind('3 = x', 'fx:y');
    kind('y < x^2', 'fx:x<'); kind('y >= 2x + 1', 'fx:x>='); kind('x^2 > y', 'fx:x<'); kind('x > 1', 'fx:y>'); kind('y ≤ x', 'fx:x<=');
    kind('x^2 + y^2 = 9', 'implicit'); kind('xy = 1', 'implicit'); kind('x^2 + y^2 < 4', 'implicit<'); kind('sin(x) = cos(y)', 'implicit');
    kind('r = 2sin(θ)', 'polar'); kind('r = theta', 'polar'); kind('(cos t, sin t)', 'param'); kind('(t, t^2)', 'param');
    kind('(1, 2)', 'point'); kind('(1+1, 2^3)', 'point'); kind('a = 3', 'slider'); kind('a = -2.5', 'slider');
    kind('2 + 3*4', 'value'); kind('pi', 'value'); kind('', 'empty'); kind('   ', 'empty');
    // lines that depend on each other
    const L = G.analyze(['a = 2', 'b = a + 1', 'y = a x^2 + b', 'f(x) = x^2', 'g(x) = f(x) + 1', 'g(3)', 'h(u) = u + a', 'h(1)', "f'(x)"]);
    eq(L.map(r => r.kind).join(' '), 'slider define fx fx fx value fndef value error', 'definitions across lines');
    near(L[1].value, 3, 0, 'b = a + 1'); near(L[2].f(2), 11, 0, 'a x^2 + b'); near(L[5].value, 10, 0, 'g(3)'); near(L[7].value, 3, 0, 'h(1)');
    // a letter with no value offers a slider
    const m = G.analyze(['a x^2 + b x'])[0]; eq(m.kind + ' ' + (m.missing || []).join(','), 'error a,b', 'missing letters');
    eq(G.analyze(['m x'])[0].missing.join(), 'm', 'missing m');
    // cycles and duplicates are errors, not hangs
    eq(G.analyze(['a = b', 'b = a'])[0].kind, 'error', 'a = b, b = a');
    eq(G.analyze(['f(x) = f(x) + 1', 'f(2)'])[1].kind, 'error', 'self-referencing function');
    eq(G.analyze(['a = 1', 'a = 2'])[1].kind, 'error', 'a defined twice');
    bad('y', /= 0/); bad('sin(θ)', /r =/); bad('3 = 4', /no x or y/); bad('(x, 2)', /t/);
  },
  values() {
    val('sqrt(-x)', Math.SQRT2, -2); near(at('sqrt(-x)', 1), NaN, 0, 'sqrt(-1) is a gap'); near(at('ln(x)', -1), NaN, 0, 'ln(-1)');
    near(at('1/x', 0), Infinity, 0, '1/0'); near(at('arcsin(x)', 2), NaN, 0, 'asin(2)');
    // real odd roots of negative numbers; even roots are undefined
    val('x^(1/3)', -2, -8); val('x^(2/3)', 4, -8, 1e-12); val('x^(-1/3)', -0.5, -8); near(at('x^(1/2)', -4), NaN, 0, '(-4)^(1/2)');
    val('x^0.2', -Math.pow(32, 0.2), -32); near(at('x^0.25', -16), NaN, 0, '(-16)^(1/4)'); near(at('x^pi', -2), NaN, 0, '(-2)^π');
    val('x^2', 4, -2); val('x^3', -8, -2); val('0^0 + x', 3, 2); val('tan(x)', Math.tan(1), 1);
    val('x^2 - 4x + 3', 0, 1); val('x^2 - 4x + 3', 0, 3); val('x^2 - 4x + 3', -1, 2);
  },
  deg() {
    const D = {deg: true};
    val('sin(x)', 0.5, 30, 1e-12, D); val('cos(x)', 0, 90, 1e-15, D); val('tan(x)', 1, 45, 1e-12, D); near(at('tan(x)', 90, D), NaN, 0, 'tan 90° undefined');
    val('arcsin(x)', 30, 0.5, 1e-12, D); val('arctan(x)', 45, 1, 1e-12, D); val('sin(x)', Math.sin(30), 30);
    // ° and deg work in radian mode too
    near(one('sin(30°)').value, 0.5, 1e-15, 'sin(30°) in radians mode'); near(one('sin(30 deg)').value, 0.5, 1e-15, 'sin(30 deg)');
    near(one('sin(30°)', D).value, 0.5, 1e-15, 'sin(30°) in degree mode');
    eq(points('sin(x)', 0, 360, D), 'root/yint(0, 0) max(90, 1) root(180, 0) min(270, −1) root(360, 0)', 'degree sine on [0, 360], zeros at both ends');
    near(one('sinh(1)', D).value, Math.sinh(1), 0, 'hyperbolic functions ignore the angle unit');
  },
  points() {
    eq(points('x^2 - 4x + 3'), 'yint(0, 3) root(1, 0) min(2, −1) root(3, 0)', 'x² − 4x + 3');
    eq(points('x^2'), 'root/min/yint(0, 0)', 'x² touches the axis: zero and minimum at once');
    eq(points('x^3 - 3x'), 'root(−1.7321, 0) max(−1, 2) root/yint(0, 0) min(1, −2) root(1.7321, 0)', 'x³ − 3x');
    eq(points('(x - 1)^2'), 'yint(0, 1) root/min(1, 0)', '(x − 1)² double root');
    eq(points('x^4 - 4x^2 + 3'), 'root(−1.7321, 0) min(−1.4142, −1) root(−1, 0) max/yint(0, 3) root(1, 0) min(1.4142, −1) root(1.7321, 0)', 'quartic');
    eq(points('sqrt(4 - x^2)'), 'root(−2, 0) max/yint(0, 2) root(2, 0)', 'semicircle reaches the axis');
    eq(points('1/x'), '', '1/x: a pole is not a zero');
    eq(points('tan(x)', -4, 4), 'root(−3.1416, 0) root/yint(0, 0) root(3.1416, 0)', 'tan: zeros only, no fake zeros at the asymptotes');
    eq(points('floor(x)', -3, 3), 'yint(0, 0)', 'a flat run of zeros is not a list of zeros');
    eq(points('e^x'), 'yint(0, 1)', 'e^x'); eq(points('ln(x)'), 'root(1, 0)', 'ln x');
    eq(points('abs(x) - 1'), 'root(−1, 0) min/yint(0, −1) root(1, 0)', '|x| − 1 corner minimum');
    eq(points('sin(x)', -4, 4), 'root(−3.1416, 0) min(−1.5708, −1) root/yint(0, 0) max(1.5708, 1) root(3.1416, 0)', 'sin');
    eq(points('x^2 + 1'), 'min/yint(0, 1)', 'no real zeros');
    eq(points('y = 5'), 'yint(0, 5)', 'a horizontal line has no turning points');
  },
  cross() {
    eq(cross('x^2 - 4', '2x + 1'), '(−1.4495, −1.899) (3.4495, 7.899)', 'x² − 4 = 2x + 1 at 1 ± √6');
    eq(cross('x^2', '2x - 1'), '(1, 1)', 'tangent line touches once');
    eq(cross('x^2 - 4x + 3', '2x - 3'), '(1.2679, −0.4641) (4.7321, 6.4641)', 'the worked example: 3 ± √3');
    eq(cross('1/x', 'y = 0'), '', '1/x never meets y = 0');
    eq(cross('tan(x)', 'y = 1', -4, 4), '(−2.3562, 1) (0.7854, 1) (3.927, 1)', 'tan x = 1');
    eq(cross('x', 'x + 1'), '', 'parallel lines');
  },
  area() {
    const I = (s, a, b) => G.integrate(one(s).f, a, b);
    const A = (s, a, b, want, tol = 1e-9) => { const r = I(s, a, b); r.ok ? near(r.value, want, tol, `∫ ${s} from ${a} to ${b}`) : fail(`∫ ${s} from ${a} to ${b}: ${r.why}`); };
    A('sin(x)', 0, Math.PI, 2); A('x^2', 0, 1, 1 / 3); A('2x + 1', 0, 2, 6); A('1/x', 1, Math.E, 1); A('x^2', 1, 0, -1 / 3);
    A('sqrt(1 - x^2)', -1, 1, Math.PI / 2, 1e-7); A('floor(x)', 0, 3, 3); A('abs(x)', -1, 2, 2.5); A('e^(-x^2)', -10, 10, Math.sqrt(Math.PI));
    A('sin(x)/x', 0, 1, 0.946083070367183, 1e-9); A('x^3', -2, 2, 0); A('5', 3, 3, 0); A('sign(x)', -1, 2, 1);
    const u = I('1/x', -1, 1); eq(u.ok, false, '∫ 1/x across 0 is undefined');
    const v = I('sqrt(x)', -1, 1); eq(v.ok, false, '∫ sqrt(x) from −1 is undefined');
    eq(G.integrate(one('x').f, NaN, 1).ok, false, 'a limit that is not a number');
  },
  slope() {
    const S = (s, x, want, tol = 1e-7) => near(G.slope(one(s).f, x), want, tol, `slope of ${s} at ${x}`);
    S('x^2', 3, 6); S('sin(x)', 0, 1); S('e^x', 1, Math.E); S('ln(x)', 2, 0.5); S('x^3 - 3x', 1, 0); S('sqrt(x)', 1, 0.5); S('5x - 2', -100, 5);
    near(G.slope(one('abs(x)').f, 0), NaN, 0, 'a corner has no slope');
  },
  format() {
    const F = (v, want, o) => eq(G.fmt(v, o), want, `fmt(${v})`);
    F(0, '0'); F(-0, '0'); F(1e-11, '0'); F(Math.SQRT2, '1.4142'); F(-2.5, '−2.5'); F(2.00004, '2'); F(2.00005, '2.0001');
    F(0.99999999, '1'); F(123456.789, '123456.789'); F(1e12, '1×10¹²'); F(-1.5e-7, '−1.5×10⁻⁷'); F(0.0000123, '1.23×10⁻⁵');
    F(NaN, 'undefined'); F(Infinity, '∞'); F(-Infinity, '−∞'); F(-2.5, '-2.5', {ascii: true}); F(1e12, '1e12', {ascii: true});
    F(1 / 3, '0.333333', {dp: 6}); F(14, '14', {dp: 10});
    eq(G.niceStep(20, 10), 2, 'step for 20 over 10'); eq(G.niceStep(1, 10), 0.1, 'step for 1'); eq(G.niceStep(700, 7), 100, 'step for 700');
    eq(G.tickLabel(0.30000000000000004, 0.1), '0.3', 'tick 0.3'); eq(G.tickLabel(-4, 2), '−4', 'tick −4'); eq(G.tickLabel(2e6, 1e6), '2×10⁶', 'tick 2e6');
  },
  link() {
    const st = {lines: ['y = x^2 & 1', 'a = 2', 'r = 3cos(2θ)', '(1, 2)'], view: {cx: 1.5, cy: -2, scale: 37.5}, deg: true};
    const back = G.decodeState(G.encodeState(st));
    eq(JSON.stringify(back.lines), JSON.stringify(st.lines), 'equations survive a link');
    eq(JSON.stringify(back.view), JSON.stringify(st.view), 'view survives a link'); eq(back.deg, true, 'degree mode survives a link');
    eq(G.decodeState(''), null, 'empty hash'); eq(G.decodeState('#nothing'), null, 'unrelated hash');
    eq(G.decodeState('#e=%E0%A4%A').lines.length, 1, 'broken escape does not throw');
    eq(G.decodeState('#e=x&v=1,2,-5').view, undefined, 'negative scale is ignored');
  },
  edges() {
    // what people paste
    val('x²−3x', -2); val('x³', 8); val('2×x', 4); val('6÷x', 3); val('√x', Math.SQRT2); val('√(x+2)', 2); val('πx', 2 * Math.PI);
    val('x**2', 4); val('y = 2,5x', 5); val('y = 1,5x² + 2', 8); val('max(x,3)', 3); kind('(1,5)', 'point');
    val('\\frac{1}{2}x^{2}', 2); val('\\sin\\left(x\\right)', Math.sin(2)); val('\\sqrt{x}', Math.SQRT2); val('2\\cdot x', 4); val('[x+1]*2', 6);
    kind('y ≥ x²', 'fx:x>='); kind('r = 2 sin(2θ)', 'polar'); kind('x² + y² = 9', 'implicit'); val('  y = x  ', 2); val('y = x =', 2); val('2 + 3 =', 5); val('f(x) = 2x³ − 3x² − 12x + 1 ,', -19); val('x = 3;', 3); val('y = x^2:', 4);
    // errors say what is wrong, near where it is
    bad('x^', /missing after “\^”/); bad('sin(x', /not closed/); bad('x)', /without a matching/); bad('2x +', /missing/);
    bad('1.2.3', /two decimal points/); bad('x # 2', /not something/); bad('()', /Empty/); bad('y = x; y = 2x', /own line/);
    bad('x = y = 2', /one =/); bad('|x', /not closed/); bad('x ≠ 2', /≠/); bad('sin()', /Empty|argument/); bad('mod(x)', /takes 2/);
    eq(one('x^').incomplete, true, 'x^ is marked as still being typed');
    // huge and deep input fails with a message, quickly
    let t = Date.now();
    bad('('.repeat(300) + 'x' + ')'.repeat(300), /nested/);
    bad('x+'.repeat(6000) + '1', /too long/);
    const big = Array.from({length: 1200}, (_, i) => `${i % 9 + 1}x^${i % 4}`).join(' + ');
    eq(one(big).kind, 'fx', 'an 8 000 character polynomial still plots');
    if (Date.now() - t > 1500) fail(`huge inputs took ${Date.now() - t} ms`); else pass();
    // a sampled curve never connects across an asymptote and reaches the edge of its domain
    const tan = G.sampleFx(one('tan(x)').f, -4, 4, 800, 0.01);
    eq(tan.pieces.length, 3, 'tan on [−4, 4] is three separate pieces');
    const sq = G.sampleFx(one('sqrt(x)').f, -1, 1, 7, 0.01);
    near(sq.pieces[0][0], 0, 1e-9, 'sqrt starts at x = 0 exactly');
    const fl = G.sampleFx(one('floor(x)').f, -2, 2, 400, 0.01);
    eq(fl.pieces.filter(p => p[p.length - 2] - p[0] > 0.5).length, 4, 'floor on [−2, 2] is four steps with no risers');
    eq(fl.pieces.every(p => { for (let k = 3; k < p.length; k += 2) if (Math.abs(p[k] - p[k - 2]) > 0.5) return false; return true; }), true, 'no riser joins two steps');
    // implicit circle: every segment end lies on the circle
    const segs = G.contour(one('x^2 + y^2 = 9').F, -5, 5, -5, 5, 400, 400);
    let worst = 0; for (let k = 0; k < segs.length; k += 2) worst = Math.max(worst, Math.abs(Math.hypot(segs[k], segs[k + 1]) - 3));
    if (segs.length > 400 && worst < 0.02) pass(); else fail(`circle contour: ${segs.length / 4} segments, worst radius error ${worst}`);
    // the hyperbola xy = 1 is not joined across its asymptotes
    const hyp = G.contour(one('xy = 1').F, -5, 5, -5, 5, 400, 400);
    let off = 0; for (let k = 0; k < hyp.length; k += 2) off = Math.max(off, Math.abs(hyp[k] * hyp[k + 1] - 1));
    if (off < 0.1) pass(); else fail(`xy = 1 contour strays to |xy − 1| = ${off}`);
  }
};
for (const name of ALL) {
  if (picked.length && !picked.includes(name)) continue;
  const before = fails;
  T[name]();
  console.log(`${fails === before ? 'ok  ' : 'FAIL'} ${name}`);
}
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
