// Hanamaru (games/brain_training.html): the rules, the marks and the reading of handwriting.
// Promises: a day is the same three sheets for everybody and two days in a row bring all six; every printed sum has the
// answer it is marked by, every missing sign is the only one that fits, nobody leaves an empty house, no clock has both hands on
// top of each other; faster and better never makes older; the reader knows digits it was not trained on, alone, in pairs and as
// signs, and leans to the player without waving wrong answers through. `page` (Chromium, own server) writes one day with a mouse.
// Run: npm run test:brain_training (about half a minute); `-- rules` skips the browser
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {execSync} from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
import {variants} from '../util/brain_training/variants.mjs';

const root = path.resolve(new URL('..', import.meta.url).pathname), page = readFileSync(path.join(root, 'games/brain_training.html'), 'utf8');
const src = page.slice(page.indexOf('const Core = '), page.indexOf('</script>', page.indexOf('const Core = ')));
const box = vm.createContext({atob}); vm.runInContext(src + ';this.C = Core', box); const C = box.C;
C.load(JSON.parse(/const NET = (\[.*?\]);/.exec(page)[1]));
let failed = 0, passed = 0; const ok = (c, what) => { if (c) passed++; else { failed++; console.error('FAIL ' + what); } };

/* ---------- days and sheets ---------- */
const shift = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); let pairsOk = true, firsts = new Set();
for (let i = 0, d = '2026-12-22'; i < 400; i++, d = shift(d, 1)) { const t = [...C.today(d)]; if (new Set(t).size !== 3 || t.join() !== [...C.today(d)].join()) pairsOk = false; if (C.dayNo(d) % 2 === 0 && new Set([...t, ...C.today(shift(d, 1))]).size !== 6) pairsOk = false; firsts.add(t.join()); }
ok(pairsOk, 'three different sheets a day, all six in two days'); ok(firsts.size === 8, 'every combination comes up: ' + firsts.size);
const bad = {}; const no = (k, c) => { if (!c) bad[k] = (bad[k] || 0) + 1; };
for (let s = 0; s < 500; s++) {
    const m = id => C.make(id, 't' + s); no('same seed, same sheet', (s > 9 || JSON.stringify(m('dots')) === JSON.stringify(m('dots'))) && JSON.stringify(m('sums')) === JSON.stringify(m('sums')));
    const a = m('sums'); no('20 sums', a.length === 20); a.forEach((q, i) => { no('sum', C.apply(q.a, q.op, q.b) === q.ans && q.ans > 0 && q.ans < 49); no('answer twice running', !i || a[i - 1].ans !== q.ans); });
    const g = m('signs'); no('16 signs', g.length === 16); for (const q of g) no('one sign fits', [...'+−×÷'].filter(o => C.apply(q.a, o, q.b) === q.c).join('') === q.ans);
    const b = m('behind'); no('13 behind', b.length === 13); b.forEach((q, i) => { no('one digit', C.apply(q.a, q.op, q.b) === q.ans && q.ans > 0 && q.ans < 10); no('neighbours differ', !i || b[i - 1].ans !== q.ans); });
    for (const h of m('visitors')) { let n = h.start; for (const v of h.moves) { no('nobody leaves an empty house', v.out <= n); n += v.in - v.out; no('fits the house', n >= 0 && n <= 10); } no('headcount', n === h.ans && h.ans < 10); }
    for (const c of m('clocks')) { no('clock', c.ans === (c.t + c.add + 720) % 720 && c.ans % 5 === 0); const h = {deg: c.ans / 2 % 360, len: .46}, x = {deg: c.ans % 60 * 6, len: .76}; no('hands apart', C.turn(h.deg, x.deg) >= 24); no('right hands', C.clockRight(h, x, c.ans) && C.clockRight(x, h, c.ans)); no('an hour off', !C.clockRight({deg: h.deg + 30, len: .46}, x, c.ans)); no('swapped hands', !C.clockRight({...h, len: .76}, {...x, len: .46}, c.ans) || C.turn(h.deg, x.deg) < 40); }
    if (s < 80) for (const r of m('dots')) r.forEach((d, k) => { no('board size', d.length === k + 3 && new Set(d.map(p => p.v)).size === d.length); for (const p of d) for (const q of d) no('dots apart', p === q || Math.hypot(p.x - q.x, p.y - q.y) > .135); });
}
ok(!Object.keys(bad).length, '500 sets of sheets: ' + JSON.stringify(bad));

/* ---------- marks and ages ---------- */
const marks = (n, one, two) => Array.from({length: n}, (_, i) => i < two ? 2 : i < two + one ? 1 : 0);
for (const [id, n] of [['sums', 20], ['signs', 16], ['behind', 12], ['clocks', 9]]) {
    const at = (secs, a = 0, b = 0) => C.age(id, {secs, marks: marks(n, a, b)}); let up = true; for (let s = 5; s < 300; s += 3) if (at(s + 3) < at(s) || at(s, 1) < at(s) || at(s, 0, 1) < at(s, 1)) up = false;
    ok(up, id + ': slower or worse is never younger'); ok(at(1) === 20 && at(9999) === 80, id + ': 20 to 80');
}
ok(C.age('visitors', {off: 0}) === 20 && C.age('visitors', {off: 30}) === 80 && C.age('dots', {top: 9.5}) === 20 && C.age('dots', {top: 1}) === 80, 'the ends of the other two');
ok(C.flower(marks(20, 0, 0)) === 2 && C.flower(marks(20, 1, 0)) === 1 && C.flower(marks(20, 0, 1)) === 1 && C.flower(marks(20, 8, 0)) === 0, 'who gets the flower');

/* ---------- reading ---------- */
const put = (s, k, x, y) => s.map(q => q.map(p => [p[0] * k + x, p[1] * k + y])), V = variants(4242, 3000); let one = 0, lean = 0, wave = 0, two = 0, n2 = 0;
V.forEach(([d, s], i) => { const S = put(s, 200, 300, 300); if (C.readNumber(S, 99).text === String(d)) one++; if (C.readNumber(S, d).text === String(d)) lean++; const w = (d + 1 + i % 9) % 10; if (C.readNumber(S, w).text === String(w)) wave++; });
for (let i = 0; i + 1 < V.length; i += 2) { const [a, b] = [V[i], V[i + 1]]; if (!a[0]) continue; const gap = C.box(a[1]).r - C.box(b[1]).x + .12 + i % 5 * .05, want = '' + a[0] + b[0]; n2++; if (C.readNumber([...put(a[1], 150, 100, 200), ...put(b[1], 150, 100 + gap * 150, 200)], want).text === want) two++; }
ok(one > 2900, 'single digits read: ' + one + '/3000'); ok(lean >= one, 'knowing the answer never hurts'); ok(wave < 45, 'wrong digits taken for right: ' + wave + '/3000'); ok(two / n2 > .95, 'pairs: ' + (two / n2).toFixed(3));
const L = (...p) => p.map(([x, y]) => [x * 2, y * 2]), signs = {'+': [[L([50, 10], [50, 90]), L([10, 50], [90, 52])], [L([12, 48], [88, 55]), L([54, 8], [47, 92])]], '−': [[L([10, 50], [50, 52], [90, 48])], [L([10, 60], [90, 44])]], '×': [[L([15, 15], [85, 85]), L([85, 15], [15, 85])], [L([80, 10], [20, 90]), L([20, 20], [85, 80])]], '÷': [[L([10, 50], [90, 50]), L([50, 20], [51, 21]), L([50, 80], [50, 81])], [L([50, 30], [50, 31]), L([50, 80], [51, 80])], [L([80, 10], [20, 90])]]};
for (const k in signs) signs[k].forEach((s, i) => { for (const w of '+−×÷') ok(C.readSign(s, w) === k, `sign ${k} no. ${i} asked for ${w}: ${C.readSign(s, w)}`); });

/* ---------- the page: a day, written ---------- */
if (process.argv[2] !== 'rules') {
    const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch (e) { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
    const type = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml'}, srv = createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': type[path.extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)); });
    await new Promise(r => srv.listen(0, r)); const b = await pw.chromium.launch(process.env.CHROMIUM ? {executablePath: process.env.CHROMIUM} : {}), p = await b.newPage({viewport: {width: 390, height: 780}}), errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(25000);
    const until = (f, a) => p.waitForFunction(f, a, {polling: 25}), speed = n => p.evaluate(n => { brain.speed = n; }, n);
    const line = async pts => { await p.mouse.move(...pts[0]); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...q); await p.mouse.up(); };
    const write = async t => { for (const s of await p.evaluate(t => { const b = brain.Paper.el.getBoundingClientRect(), h = b.height * .5; return writeText(t, b.left + (b.width - widthOf(t, h)) / 2, b.top + b.height * .2, h, Math.random).map(s => s.filter((_, i) => i % 2 === 0 || i === s.length - 1)); }, String(t))) await line(s); };
    try {
        await p.goto('http://localhost:' + srv.address().port + '/games/brain_training.html'); await until(() => window.brain && brain.Paper.Q);
        await write(7); const N = {sums: 20, signs: 16, behind: 12, visitors: 5, clocks: 9, dots: 8}, plan = await p.evaluate(() => [...brain.Core.today(brain.day)]);
        for (const id of plan) {
            await until(id => brain.id === id && brain.busy && !document.querySelector('.tear') && !slide, id);
            for (let i = 0; i < N[id]; i++) {
                await speed(id === 'visitors' || id === 'dots' ? 6 : 1); const slip = i === 2 && N[id] > 9; await until(i => brain.Paper.Q && document.querySelector('.ruler') && Ruler.at === i, i); await p.waitForTimeout(id === 'signs' ? 330 : 20); const want = await p.evaluate(() => brain.want);
                if (id === 'dots') { const o = await p.evaluate(() => { const b = brain.Paper.el.getBoundingClientRect(); return [b.left + 2, b.top + 2]; }); for (const q of want) await p.mouse.click(o[0] + q[0], o[1] + q[1]); }
                else if (id === 'clocks') for (const [d, l] of [[want / 2 % 360, .45], [want % 60 * 6, .75]]) { const [x, y, R] = await p.evaluate(() => { const b = brain.Paper.el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.width / 2, b.width / 2]; }), a = d * Math.PI / 180; await line([0, .3, .7, 1].map(k => [x + Math.sin(a) * R * l * k, y - Math.cos(a) * R * l * k])); }
                else { if (slip) { await write(id === 'signs' ? want === '+' ? '−' : '+' : want === 7 ? 4 : 7); await p.waitForTimeout(1250); } await write(want); }
            }
            await until(() => document.querySelector('#desk').className === 'marked'); await speed(3); await until(() => document.querySelector('.go.on')); ok(await p.evaluate(id => brain.S.last[id].n0, id) === N[id] - (N[id] > 9 ? 1 : 0), id + ': marked as written, the one slip noticed'); await speed(1); await p.click('.go .stick');
        }
        await speed(3); await until(() => document.querySelector('#desk').className === 'age' && !brain.busy); ok(await p.evaluate(() => { const d = brain.S.days[brain.day]; return d && d.age >= 20 && d.parts.length === 3 && !!document.querySelector('.cal .s'); }), 'the age is kept and stamped');
        await p.reload(); await until(() => document.querySelectorAll('[data-ex]').length === 6); ok(true, 'after a reload the day is done and all six can be practised');
    } catch (e) { ok(false, 'the page: ' + e.message.split('\n')[0]); }
    ok(!errs.length, 'no errors: ' + errs); await b.close(); srv.close();
}
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
