/* Last Piece (games/jigsaw.html). No browser, no dependencies: node test/jigsaw.mjs
   Runs the page's own core ("core ... end of core") and its picture code in Node and promises:
   - the cut tiles: a random point of the sheet lies in exactly one piece, for every size and a photo's odd shapes, and
     three broken cuts put in on purpose are caught, so the check can fail;
   - a bot that lays every piece roughly right finishes, with and without turned pieces, on the board and off it, and a
     piece laid in the wrong place or with the wrong turn never joins;
   - a save comes back the same, a damaged one is refused, and a save of the page's first version (jigsaw.save.v1) keeps
     its joined pieces;
   - every scene can be built from any seed (one once looped for ever on seed 3), the same seed drawing the same thing. */
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../games/jigsaw.html', import.meta.url), 'utf8');
const js = html.match(/<script>\n([\s\S]*?)<\/script>/)[1], part = (a, b) => js.slice(js.indexOf(a), js.indexOf(b));
const Core = new Function(part('/* ---------- core', '/* ---------- end of core') + '; return Core;')();
const S = new Function(part('/* ---------- pictures', '/* ---------- patterns') + '; return {rng, scenes: {harbour, snow, bookshelf, koi, balloons, reef}};')();
let bad = 0, n = 0; const ok = (c, t) => { n++; if (!c) { bad++; console.log('FAIL', t); } };

/* ---------- the cut ---------- */
const flat = seams => { const p = []; for (const s of seams) { p.push(s[0]); if (s.length > 2) for (let i = 1; i < s.length; i += 3) { const [a, b, c, d] = [s[i - 1], s[i], s[i + 1], s[i + 2]]; for (let k = 1; k < 14; k++) { const t = k / 14, u = 1 - t; p.push([0, 1].map(q => u * u * u * a[q] + 3 * u * u * t * b[q] + 3 * u * t * t * c[q] + t * t * t * d[q])); } if (i + 3 < s.length) p.push(d); } } return p; };
const inside = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
function faults(cut, samples = 3000) {
    const R = Core.rand(5), polys = Array.from({length: cut.cols * cut.rows}, (_, i) => flat(cut.outline(i))); let f = 0;
    for (let k = 0; k < samples; k++) { const x = R() * cut.w, y = R() * cut.h, c = x / cut.cw | 0, r = y / cut.ch | 0; let hits = 0; for (let j = Math.max(0, r - 1); j <= Math.min(cut.rows - 1, r + 1); j++) for (let i = Math.max(0, c - 1); i <= Math.min(cut.cols - 1, c + 1); i++) hits += inside(polys[j * cut.cols + i], x, y); if (hits !== 1) f++; }
    return f;
}
for (const size of [12, 20, 48, 80, 130, 192, 300, 540]) for (const [w, h] of [[1200, 1500], [1560, 1170], [1990, 905]]) {
    const g = Core.grid(size, w, h); ok(Math.abs(g.cols * g.rows - size) <= size * .1, `${size} pieces on ${w}x${h}: ${g.cols * g.rows}`); ok(Math.abs(Math.log(w / g.cols / (h / g.rows))) < .36, `${size} on ${w}x${h}: pieces near square`);
    const f = faults(Core.cut({...g, seed: size * 7, w, h})); ok(f === 0, `${size} on ${w}x${h}: ${f} points in no piece or in two`);
}
{
    const o = {cols: 8, rows: 10, seed: 9, w: 1200, h: 1500}, good = Core.cut(o), other = Core.cut({...o, seed: 10}), broken = {'every piece its own seams': i => (i % 2 ? good : other).outline(i), 'a seam from the row below': i => { const l = good.outline(i); if (i + 8 < 80) l[0] = good.outline(i + 8)[0].map(([x, y]) => [x, y - 150]); return l; }, 'a tab left out': i => { const l = good.outline(i); if (i % 8 < 7) l[1] = [l[1][0], l[1].at(-1)]; return l; }};
    for (const [t, outline] of Object.entries(broken)) ok(faults({...good, outline}) > 20, 'the check notices: ' + t);
}

/* ---------- laying pieces ---------- */
function solve({cols, rows, rot, off, seed}) {
    const p = Core.Puzzle.fresh({cols, rows, w: 1200, h: 1500, seed, rot}), R = Core.rand(seed + 1), order = p.tray.slice(), e = p.tol * .6; let last = 0;
    for (const i of order) {
        const m = p.mid(i), l = p.lay(i, m[0] + off + (R() - .5) * e, m[1] + off + (R() - .5) * e); while (l.a) p.rotate(l); // turning keeps the middle where it is
        p.settle(l); ok(p.joined >= last, 'joins never go back'); last = p.joined;
    }
    return p;
}
for (const [cols, rows] of [[3, 4], [8, 10], [20, 27]]) for (const rot of [false, true]) for (const off of [0, 4000]) { const p = solve({cols, rows, rot, off, seed: cols + off}); ok(p.done && p.joined === p.n - 1 && !p.lumps.length && !p.tray.length, `${cols}x${rows} ${rot ? 'turned ' : ''}${off ? 'beside' : 'in'} the frame is finished`); }
{
    const p = Core.Puzzle.fresh({cols: 8, rows: 10, w: 1200, h: 1500, seed: 3, rot: true}); p.trayTurn.fill(0); const at = (i, x, y) => p.lay(i, p.mid(i)[0] + x, p.mid(i)[1] + y);
    let l = at(0, 0, 0); p.rotate(l); let r = p.settle(l); ok(!r.home && !r.joins, 'a turned piece in its place stays loose'); l = at(1, 0, 0); r = p.settle(l); ok(r.home && p.board.has(1), 'an upright one goes home');
    l = at(40, 3000, 0); p.settle(l); let k = at(41, 3000 + p.tol * 1.2, 0); r = p.settle(k); ok(!r.joins && p.lumps.includes(k), 'too far off does not join'); k.x = l.x + 5; k.y = l.y - 5; const [lx, ly] = [l.x, l.y]; r = p.settle(k); ok(r.joins === 1 && k.ids.length === 2 && k.x === lx && k.y === ly && Math.abs(r.dx - 5) < 1e-9, 'the piece put down moves, the one lying there does not');
    ok(!p.toTray(k), 'joined pieces do not go back into the tray'); l = at(77, 5000, 0); const c = p.centre(l); for (let i = 0; i < 4; i++) { p.rotate(l); const d = p.centre(l); ok(Math.hypot(d[0] - c[0], d[1] - c[1]) < 1e-6, 'turning is about the middle'); } ok(l.a === 0, 'four turns are none');

    /* ---------- saves ---------- */
    const s = JSON.parse(JSON.stringify(p.save())), q = Core.Puzzle.load(s); ok(q && JSON.stringify(q.save()) === JSON.stringify(s), 'a save comes back the same');
    const spoil = f => { const t = JSON.parse(JSON.stringify(s)); f(t); return Core.Puzzle.load(t); };
    ok(!spoil(t => t.t.pop()), 'a piece missing'); ok(!spoil(t => t.t.push(t.t[0])), 'a piece twice'); ok(!spoil(t => t.b.push(999)), 'a piece that is not there'); ok(!spoil(t => t.l[0][0] = null), 'a lump without a place'); ok(!spoil(t => delete t.l), 'no lumps'); ok(!Core.Puzzle.load(null) && !Core.Puzzle.load({v: 9}), 'nothing at all');
}
{ // jigsaw.save.v1 as the first version wrote it: 10 x 8 on its 1033 x 775 sheet, three pieces joined, one of the lumps turned
    const groups = Array.from({length: 80}, (_, i) => i).filter(i => i > 2).map(i => ({o: [i * 9 - 500, 900], a: i === 40 ? 1 : 0, z: i, p: [i]})); groups.push({o: [460, -67], a: 0, z: 99, p: [0, 1, 2]});
    const p = Core.fromOld({v: 1, cols: 10, rows: 8, rot: true, seed: 5, elapsed: 60, groups}, 1560, 1170); ok(p && p.n === 80, 'an old save opens'); const l = p && p.of[0]; ok(l && l === p.of[2] && l.ids.length === 3, 'its joined pieces are still joined'); ok(p && p.of[40].a === 1, 'its turned piece is still turned'); ok(p && Math.abs(l.x / 460 - 1560 / 1033) < .02, 'and lies where it lay');
    ok(Core.fromOld({cols: 10, rows: 8, groups: []}, 1560, 1170) === null, 'an old save without pieces is refused');
}

/* ---------- scenes ---------- */
for (const [k, make] of Object.entries(S.scenes)) { for (let s = 1; s <= 300; s++) make(S.rng(s)); const log = () => { const c = [], g = new Proxy({}, {get: (o, p) => p in o ? o[p] : (...a) => { c.push(p + a.map(v => typeof v === 'number' ? v.toFixed(2) : '').join()); return new Proxy({}, {get: () => () => {}}); }, set: (o, p, v) => { o[p] = v; return true; }}); const x = make(S.rng(7)); x.bg(g); x.movers(g, 0); return c.join('|'); }; const a = log(); ok(a.length > 5000 && a === log(), `${k}: the same seed draws the same picture`); }
console.log(bad ? `${bad} of ${n} checks failed` : `jigsaw: ${n} checks passed`); process.exit(bad ? 1 : 0);
