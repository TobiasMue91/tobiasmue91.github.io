#!/usr/bin/env node
// Test suite for tools/svg_path_editor.html (SVG Path Editor, "Pathsmith").
//
// The promises: path data is read by SVG's own grammar, arcs written the short way ("a5 5 0 0110 0") included, and a mistake
// is named with its place; an SVG that is opened looks the same after export, viewBox, colours and line ends included; flipping,
// turning, scaling, splitting a segment and optimizing change nothing they do not promise to change, whatever arcs, holes and
// open ends the path has; nothing in an opened file runs or loads anything; and work kept by the page's earlier version comes back.
// The browser is the judge: pictures are compared pixel by pixel with its own drawing and its own transforms.
//
//   node test/svg_path_editor.mjs              # everything, about 15 s
//   node test/svg_path_editor.mjs read shapes  # named suites; `read` and `write` run in Node, the others in Chromium
//   node test/svg_path_editor.mjs folder <dir> [n]   # n icons (default 200) of a folder of .svg files through open, flip, turn, optimize
//
// Suites: read, write, random, shapes, page.
import {readFileSync, readdirSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = readFileSync(join(ROOT, 'tools/svg_path_editor.html'), 'utf8');
const P = vm.runInThisContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nPathCore');
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = d => { const r = P.readPath(d); return P.serialize(r.segs) + (r.error ? ` !${r.error.at}` : ''); };

// Shapes with everything that broke before: holes, arcs, a closing line that starts a new shape, thin ellipses.
const PATHS = {
    ring: 'M12 2a10 10 0 1010 10A10 10 0 0012 2zm0 18a8 8 0 118-8 8 8 0 01-8 8z',
    house: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    leaf: 'M3 21C3 9 9 3 21 3c0 12-6 18-18 18zq6-12 14-14t2 2',
    slanted: 'M4 12a8 3 30 018-6 4 9 -20 1 1 6 9z',
    afterZ: 'M2 2h8v8h-8zl12 12v6h-6z',
    open: 'M2 20L8 8l4 6 5-11 5 17',
    tooSmall: 'M4 4a1 2 15 0116 12'
};

const SVGS = {
    icon: `<svg viewBox="0 0 24 24"><path d="${PATHS.ring}"/></svg>`,
    lucide: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 11-6.2-8.56"/><circle cx="12" cy="12" r="3"/><line x1="4" y1="4" x2="7" y2="8"/></svg>`,
    basics: `<svg viewBox="0 0 100 100"><rect x="5" y="5" width="30" height="20" rx="6"/><rect x="40" y="5" width="20" height="20" ry="30" fill="red"/><rect x="65" y="5" width="30" height="20"/><ellipse cx="25" cy="50" rx="20" ry="9" fill="#0a0"/><polygon points="60,40 90,40 75,65" fill="blue"/><polyline points="10,80 30,70 50 90 90,75" fill="none" stroke="purple" stroke-width="5"/></svg>`,
    groups: `<svg viewBox="-10 -10 120 120"><g transform="translate(20 10) rotate(20)" fill="teal" stroke="orange" stroke-width="3"><g transform="scale(2 .8) skewX(15)"><circle cx="15" cy="30" r="12" stroke="none"/><path d="M30 30a10 6 40 1112 10z" stroke="none"/></g><path d="M0 80h40" stroke-linecap="square"/></g></svg>`,
    styles: `<svg viewBox="0 0 60 60"><style>.a{fill:#e91e63;opacity:.5}#b{fill:none;stroke:#3f51b5;stroke-width:4px;stroke-dasharray:6 3}g>.c{fill:green}</style><path class="a" d="M5 5h30v30h-30z"/><path id="b" d="M10 50h45"/><g><path class="c" style="fill:gold" d="M40 5h15v15z"/></g></svg>`,
    uses: `<svg viewBox="0 0 60 30"><defs><path id="t" d="M0 0h10v10z"/><symbol id="s" viewBox="0 0 24 24"><path d="${PATHS.ring}"/></symbol></defs><use href="#t" x="4" y="5" fill="red"/><use href="#t" transform="rotate(90 30 15)" x="25" y="8"/><use href="#s" x="35" y="4" width="20" height="20" fill="navy"/></svg>`,
    hidden: `<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><path d="M1 1h9v9z"/><g display="none"><path d="M0 0h24v24z"/></g><path visibility="hidden" d="M0 0h24v24z"/><clipPath id="c"><path d="M0 0h24v24z"/></clipPath></svg>`,
    evenodd: `<svg viewBox="0 0 24 24"><path fill-rule="evenodd" fill-opacity=".6" d="M2 2h20v20H2zM6 6h12v12H6z"/></svg>`,
    offset: `<svg viewBox="100 200 50 25"><path d="M105 205h40v15h-40z" stroke="#c00" stroke-width="1.25"/></svg>`,
    nested: `<svg viewBox="0 0 100 50"><svg x="50" width="50" height="50" viewBox="0 0 10 10"><path d="M1 1h8v8z"/></svg><path d="M5 5h30v30z" fill="#555"/></svg>`,
    tiny: `<svg viewBox="0 0 1 1"><path d="M.1 .1h.8v.8h-.8zM.3 .3v.4h.4v-.4z"/></svg>`,
    prolog: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg" width="24px" height="24px"><path d="${PATHS.house}"/></svg>`
};

const suites = {
    read() {
        eq(read('M10 10a5 5 0 0110 0'), 'M10 10 A5 5 0 0 1 20 10', 'two flags and a number in one');
        eq(read('M0 0a1 1 0 00.5.5'), 'M0 0 A1 1 0 0 0 0.5 0.5', 'flags straight before a point');
        eq(read('M0 0A1,2,30,0,1,4,5'), 'M0 0 A1 2 30 0 1 4 5', 'commas everywhere');
        eq(read('m1 1 2 2 3 0'), 'M1 1 L3 3 L6 3', 'pairs after m are lines, relative ones');
        eq(read('M1 1 2 2M5 5z'), 'M1 1 L2 2 M5 5 Z', 'pairs after M, then a new shape');
        eq(read('M1.5.5-3-2+4+5L1e1 1.E0'), 'M1.5 0.5 L-3 -2 L4 5 L10 1', 'numbers that part by themselves, + and exponents');
        eq(read('M2 2h8v8h-8zl12 12'), 'M2 2 L10 2 L10 10 L2 10 Z L14 14', 'after z the pen is back at the start');
        eq(read('M0 0C1 1 2 1 3 0S5-1 6 0'), 'M0 0 C1 1 2 1 3 0 C4 -1 5 -1 6 0', 'S mirrors the handle');
        eq(read('M0 0q1 1 2 0t2 0 2 0'), 'M0 0 Q1 1 2 0 Q3 -1 4 0 Q5 1 6 0', 'T mirrors again and again');
        eq(read('M0 0L4 4S5 5 6 6'), 'M0 0 L4 4 C4 4 5 5 6 6', 'S after a line has nothing to mirror');
        eq(read('M0 0A0 5 0 0 1 9 9A5 5 0 0 1 9 9'), 'M0 0 L9 9', 'an arc without a radius is a line, one that goes nowhere is nothing');
        eq(read('M0 0L10 10 garbage 5'), 'M0 0 L10 10 !11', 'read up to the mistake, and where it is');
        eq(read('M0 0L10'), 'M0 0 !7', 'the text ends too early');
        eq(read('M0 0a5 5 0 2 0 1 1'), 'M0 0 !11', 'a flag is 0 or 1');
        eq(read('L1 1'), ' !0', 'a path begins with M');
        eq(read('M0 0z5 5'), 'M0 0 Z !5', 'numbers after z');
        eq([read(''), read('  ')], ['', ''], 'nothing is nothing');
        eq(P.bare('<path fill="red" d="M1 1h2"/>'), 'M1 1h2', 'd="…"');
        eq(P.bare(`d='M1 1h2'`), 'M1 1h2', `d='…'`);
        eq(P.bare('path("M1 1h2")'), 'M1 1h2', 'path("…")');
        eq(P.bare('"M1 1h2",'), 'M1 1h2', 'quotes and a comma');
        eq(P.bare(' M1 1h2 '), 'M1 1h2', 'bare');
    },
    write() {
        for (const [name, d] of Object.entries(PATHS)) {
            const segs = P.parsePath(d), z = P.compact(segs), back = P.readPath(z);
            check(!back.error && back.segs.length === segs.length, `${name}: compact data can be read again`, z);
            const far = Math.max(...segs.flatMap((s, i) => s.slice(1).map((v, k) => Math.abs(v - back.segs[i][k + 1]))));
            check(far < .006, `${name}: compact data is the same path`, `${far} off: ${z}`);
            check(z.length <= P.serialize(segs).length, `${name}: compact is no longer than the plain form`);
        }
        eq(P.compact(P.parsePath('M10 10a5 5 0 0110 0')), 'M10 10a5 5 0 0110 0', 'arcs are written the short way');
        eq(P.serialize(P.parsePath('M.0312 .5h.9')), 'M0.0312 0.5 L0.9312 0.5', 'a path of size 1 keeps its decimals');
        eq(P.serialize([['M', 100.126, 0], ['L', 400, 1e-9]]), 'M100.13 0 L400 0', 'a large one needs two, and never writes 1e-9');
        const tidy = d => P.serialize(P.optimize(P.parsePath(d), .5));
        eq(tidy('M0 0L10 0L20 .1L30 0V30H0zM5 5L10 5L20 5V20z'), 'M0 0 L30 0 L30 30 L0 30 Z M5 5 L20 5 L20 20 Z', 'optimize keeps every shape of a path, holes included');
        eq(tidy('M0 0h9h9a5 5 0 0110 0h9h9'), 'M0 0 L18 0 A5 5 0 0 1 28 0 L46 0', 'optimize thins lines after a curve, too');
        eq(tidy('M0 0L0 0L50 0'), 'M0 0 L50 0', 'optimize drops steps that go nowhere');
        const cut = (d, i) => P.serialize(P.without(P.parsePath(d), i));
        eq(cut('M0 0H5V5zM9 9H12V12z', 0), 'M5 0 L5 5 Z M9 9 L12 9 L12 12 Z', 'the first node hands over to the next');
        eq(cut('M0 0H5V5zM9 9H12V12z', 4), 'M0 0 L5 0 L5 5 Z M12 9 L12 12 Z', 'so does the first node of the second shape');
        eq(cut('M0 0H5V5zM9 9z', 4), 'M0 0 L5 0 L5 5 Z', 'a shape of one node goes with it');
    },
    // Random paths, judged by the browser's own geometry.
    async random() {
        await onPage(async p => {
            const bad = await p.evaluate(paths => {
                let seed = 5;
                const rnd = n => (seed = seed * 48271 % 2147483647) % n, v = () => rnd(400) / 10 - 8;
                const make = () => {
                    let d = `M${v()} ${v()}`;
                    for (let i = 0, n = 2 + rnd(7); i < n; i++) d += [() => `L${v()} ${v()}`, () => `h${v()}`, () => `c${v()} ${v()} ${v()} ${v()} ${v()} ${v()}`, () => `s${v()} ${v()} ${v()} ${v()}`, () => `q${v()} ${v()} ${v()} ${v()}`, () => `t${v()} ${v()}`,
                        () => `a${1 + rnd(15)} ${1 + rnd(15)} ${rnd(180)} ${rnd(2)}${rnd(2)}${rnd(30) - 14} ${v()}`, () => `zm${v()} ${v()}l3 4`, () => 'z'][rnd(9)]();
                    return d;
                };
                const svg = document.createElementNS(SVGNS, 'svg');
                document.body.append(svg);
                const points = d => {
                    const e = document.createElementNS(SVGNS, 'path');
                    e.setAttribute('d', d);
                    svg.append(e);
                    const L = e.getTotalLength(), a = [];
                    for (let i = 0; i <= 40; i++) { const q = e.getPointAtLength(L * (i + .37) / 41); a.push([q.x, q.y]); }
                    e.remove();
                    a.L = L;
                    return a;
                };
                const off = (a, b) => Math.max(...a.map((q, i) => Math.hypot(q[0] - b[i][0], q[1] - b[i][1])));
                const C = PathCore, bad = [], say = (what, d, by) => bad.push(`${what}, ${by.toFixed(3)} off: ${d}`);
                const list = [...Object.values(paths), ...Array.from({length: 220}, make)];
                for (const d of list) {
                    const segs = C.parsePath(d), want = points(d), near = .02 + want.L * 4e-4;
                    let o = off(want, points(C.serialize(segs, 5)));
                    if (o > near) say('read', d, o);
                    o = off(want, points(C.compact(segs, 4)));
                    if (o > near) say('compact', d, o);
                    // (Points are taken at odd lengths: right at the jump between two shapes a browser may give either end.)
                    // Turned, mirrored, stretched and skewed: each point has to land where the matrix puts it. Lengths change under the last two,
                    // so there the ends and middles of the segments are compared instead.
                    for (const m of [[.6, .8, -.8, .6, 3, 1], [-1, 0, 0, 1, 24, 0], [2, 0, 0, 2, 0, 5]]) {
                        const put = ([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
                        o = off(want.map(put), points(C.serialize(segs.map(s => C.mapSeg(s, m)), 6)));
                        if (o > near * 2) say('mapped by ' + m, d, o);
                    }
                    for (const m of [[3, 0, 0, .5, 0, 0], [1, .3, .9, -1, 0, 4]]) {
                        const e = document.createElementNS(SVGNS, 'path'), to = segs.map(s => C.mapSeg(s, m));
                        segs.forEach((s, i) => {
                            if (s[0] !== 'A') return;
                            const at = C.arcCentre(...C.penBefore(segs, i), s).at, there = to[i][0] === 'A' ? C.arcCentre(...C.penBefore(to, i), to[i]).at : null;
                            for (const t of [.25, .5, .75]) {
                                const [x, y] = at(t), w = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
                                // The same place on the curve, but not at the same t.
                                let best = Infinity;
                                if (there) for (let k = 0; k <= 300; k++) { const q = there(k / 300); best = Math.min(best, Math.hypot(q[0] - w[0], q[1] - w[1])); }
                                if (best > .35) say('arc stretched by ' + m, d, best);
                            }
                        });
                    }
                    for (let i = 1 + rnd(3); i < segs.length; i += 1 + rnd(4)) {
                        const two = C.halves(segs, i);
                        if (!two) continue;
                        const next = segs.slice();
                        next.splice(i, 1, ...two);
                        o = off(want, points(C.serialize(next, 6)));
                        if (o > near) { say('split at ' + i, d, o); break; }
                    }
                }
                svg.remove();
                return [list.length, bad];
            }, PATHS);
            check(bad[0] > 220 && !bad[1].length, `${bad[0]} paths read, written, mapped and split as the browser draws them`, `${bad[1].length} wrong\n          ${bad[1].slice(0, 6).join('\n          ')}`);
        });
    },
    // Whole SVGs: opened and exported they look the same, also flipped and turned.
    async shapes() {
        await onPage(async p => {
            for (const [name, r] of Object.entries(await throughEditor(p, Object.entries(SVGS)))) check(!r.length, `${name} looks the same`, r.join('; '));
            const look = svg => p.evaluate(async svg => {
                const trouble = await editor.importText(svg, '', true);
                return {trouble, doc: editor.doc, note: document.getElementById('import-note').textContent, paths: editor.paths.map(q => ({name: q.name, fill: q.fillOn ? q.fill : null, width: q.width, n: q.segs.length}))};
            }, svg);
            let r = await look(SVGS.lucide);
            eq([r.doc.w, r.paths.map(q => q.name), r.paths[0].fill, r.paths[0].width], [24, ['Path 1', 'Circle 2', 'Line 3'], null, 2], 'an icon of lines: names, no fill, its line width');
            const svg = await exported(p, 'svg');
            check(/viewBox="0 0 24 24"/.test(svg) && /stroke="currentColor"/.test(svg) && !/1c2024/.test(svg), 'viewBox and currentColor survive', svg);
            r = await look(SVGS.hidden);
            eq(r.paths.length, 1, 'what cannot be seen is not opened');
            r = await look(`<svg viewBox="0 0 9 9"><defs><linearGradient id="g"><stop stop-color="#ff8800"/><stop offset="1"/></linearGradient></defs><path fill="url(#g)" d="M0 0h9v9z"/><text>Hi</text></svg>`);
            check(r.paths[0].fill === '#ff8800' && /gradient/.test(r.note) && /text/.test(r.note), 'what cannot be carried over is said', JSON.stringify(r));
            r = await look('<svg viewBox="0 0 24 24" {...props}><path strokeWidth={3} stroke={"#ff0000"} fillRule="evenodd" className="x" d="M1 1h9v9z" /></svg>');
            eq([r.paths[0]?.width, (await exported(p, 'svg')).includes('evenodd')], [3, true], 'code from a React component');
            r = await look('<path d="M1 1h9v9z"/><path d="M2 2h3"/>');
            eq([r.paths.length, r.doc], [2, null], 'loose paths without an svg around them');
            r = await look('data:image/svg+xml,' + encodeURIComponent(SVGS.icon));
            eq(r.doc?.w, 24, 'a data address');
            for (const [text, want] of [['', /nothing/i], ['<svg></svg>', /no shape/i], ['hello', /begin with M/], ['<svg><symbol id="a"><path d="M0 0h1"/></symbol></svg>', /symbol/]]) {
                const before = await p.evaluate(() => editor.paths.length);
                r = await look(text);
                check(want.test(r.trouble || '') && r.paths.length === before, `refused with a reason: ${text.slice(0, 30)}`, r.trouble);
            }
            // Nothing in a file may run or call home.
            await look(`<svg viewBox="0 0 9 9" onload="top.HACK=1"><script>top.HACK=2</script><style>@import url(${origin}/evil/a.css);</style><image href="${origin}/evil/b.png" onerror="top.HACK=3"/><path id="&lt;img src=x onerror=HACK=4&gt;" d="M0 0h9v9z"/></svg>`);
            await p.waitForTimeout(300);
            eq([await p.evaluate(() => window.HACK), served.filter(u => /evil|\/x$/.test(u))], [undefined, []], 'an opened file runs and loads nothing');
        });
    },
    // The page by hand
    async page() {
        await onPage(async (p, base) => {
            const names = () => p.locator('.lname').allTextContents(), data = () => p.inputValue('#pathdata');
            await p.setInputFiles('#open-svg', {name: 'ring.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVGS.lucide)});
            await p.waitForFunction(() => document.querySelectorAll('.lname').length === 3);
            eq(await names(), ['Path 1', 'Circle 2', 'Line 3'], 'a file takes the place of the untouched example');
            check(/ring\.svg: 3 paths, picture 24 × 24/.test(await p.textContent('#import-note')), 'and says what it found', await p.textContent('#import-note'));
            const box = await p.evaluate(() => { const r = document.querySelector('#paths path').getBoundingClientRect(), s = document.getElementById('surface').getBoundingClientRect(); return r.width / Math.min(s.width, s.height); });
            check(box > .4, 'an icon fills the canvas', box);
            check(/<svg [^>]*width="24" height="24" viewBox/.test(await exported(p, 'svg')), 'the size it asks for on a page stays');
            await p.fill('#scale', '2');
            await p.click('#apply-transform');
            const svg = await exported(p, 'svg');
            check(/width="48" height="48" viewBox="0 0 48 48"/.test(svg) && /stroke-width="4"/.test(svg), 'twice the size is 48 × 48 with lines of 4', svg);
            check(/48 × 48/.test(await p.textContent('#import-note')), 'and it says so');
            await p.click('.layer:nth-child(2)');
            await p.click('[data-action=undo]');
            check(/Circle 2/.test(await p.textContent('.layer.sel')), 'undo leaves the selection alone');
            check(/viewBox="0 0 24 24"/.test(await exported(p, 'svg')), 'undo brings back the edge as well');
            check((await exported(p, 'react')).match(/<path/g).length === 3, 'React gets the whole icon');
            await p.reload();
            await p.waitForTimeout(500);
            eq([await names(), /viewBox="0 0 24 24"/.test(await exported(p, 'svg'))], [['Path 1', 'Circle 2', 'Line 3'], true], 'still there after a reload');
            // Pasted anywhere, added to what is there
            await p.evaluate(d => { const t = new DataTransfer(); t.setData('text/plain', d); document.body.dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true})); }, PATHS.house);
            await p.waitForFunction(() => document.querySelectorAll('.lname').length === 4);
            check(/added/.test(await p.textContent('#import-note')), 'a pasted path is added');
            // A mistake while typing leaves the drawing alone and is named.
            const before = await p.getAttribute('#paths path:last-child', 'd');
            await p.fill('#pathdata', 'M1 1 L5 x');
            check(await p.getAttribute('#paths path:last-child', 'd') === before && /Character 9.*“x”/.test(await p.textContent('#pathdata-help')), 'a mistake is named', await p.textContent('#pathdata-help'));
            await p.fill('#pathdata', 'M1 1 L5 5');
            check(await p.getAttribute('#paths path:last-child', 'd') === 'M1 1 L5 5' && !/Not applied/.test(await p.textContent('#pathdata-help')), 'and gone once it is right');
            // The dialog
            await p.click('#paste-svg');
            await p.fill('#import-input', 'Q1 1');
            await p.click('#import-go');
            check(await p.isVisible('#import-error') && (await names()).length === 4, 'a mistake is named in the dialog, which stays open');
            await p.fill('#import-input', 'M1 1h5v5z a1 1 0 3 0 2 0');
            await p.click('#import-go');
            check(/Character 18/.test(await p.textContent('#import-error')) && await p.evaluate(() => { const i = document.getElementById('import-input'); return i.value.slice(i.selectionStart, i.selectionEnd); }) === '3', 'the cursor stands at the mistake', await p.textContent('#import-error'));
            await p.click('#import-go');
            await p.waitForFunction(() => document.querySelectorAll('.lname').length === 5);
            eq(await data(), 'M1 1 L6 1 L6 6 Z', 'the second time the sound part is taken');
            check(/fill="#000000"[^>]*stroke="none"/.test((await exported(p, 'svg')).split('<path').pop()), 'bare data takes no colours from the example');
            await p.click('#paste-svg');
            await p.check('#import-replace');
            await p.fill('#import-input', PATHS.ring);
            await p.click('#import-go');
            await p.waitForFunction(() => document.querySelectorAll('.lname').length === 1);
            check((await data()).match(/M/g).length === 2, 'a path alone, in place of everything else');
            await p.click('[data-action=undo]');
            eq((await names()).length, 5, 'which undo takes back');
        });
        // Work kept before the page knew pictures: a bare list of paths
        await onPage(async p => {
            eq(await p.locator('.lname').allTextContents(), ['Mine', 'Path 2'], 'kept work of the earlier version comes back');
            check(/viewBox="2 2 116 116"/.test(await exported(p, 'svg')), 'and is exported with the same edge as before', await exported(p, 'svg'));
        }, () => {
            const look = {stroke: '#112233', width: 2, fill: '#00a8b5', fillOn: true, visible: true, fillRule: 'nonzero', origin: 'M10 10 L110 10'};
            const paths = [{id: 'p1', name: 'Mine', segs: [['M', 10, 10], ['L', 110, 10], ['L', 110, 110], ['Z']], ...look}, {id: 'p2', name: 'Path 2', segs: [['M', 20, 20], ['A', 9, 9, 0, 0, 1, 40, 20]], ...look}];
            localStorage.setItem('kept.svg_path_editor', JSON.stringify({v: 1, address: '', work: paths}));
        });
    }
};

async function exported(p, format) {
    return p.evaluate(f => {
        document.querySelector('[data-action=export]').click();
        document.querySelector(`.export-tab[data-format=${f}]`).click();
        const v = document.getElementById('export-output').value;
        document.getElementById('export-close').click();
        return v;
    }, format);
}

// [name, svg] pairs through open, flip, turn and "Optimized", each compared with the browser's picture; returns {name: [what differs]}
function throughEditor(p, files) {
    return p.evaluate(async files => {
        const N = 96, cv = document.createElement('canvas');
        cv.width = cv.height = N;
        const cx = cv.getContext('2d', {willReadFrequently: true}), id = s => document.getElementById(s);
        const picture = async (svg, turned) => {
            if (!/xmlns="http/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
            const doc = new DOMParser().parseFromString(svg.trim(), 'image/svg+xml').documentElement;
            if (!doc.hasAttribute('viewBox')) doc.setAttribute('viewBox', `0 0 ${parseFloat(doc.getAttribute('width'))} ${parseFloat(doc.getAttribute('height'))}`);
            doc.setAttribute('width', N);
            doc.setAttribute('height', N);
            if (turned) {
                const g = doc.ownerDocument.createElementNS(SVGNS, 'g');
                g.setAttribute('transform', turned);
                g.append(...doc.childNodes);
                doc.append(g);
            }
            const i = new Image();
            i.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(doc));
            await i.decode();
            cx.clearRect(0, 0, N, N);
            cx.drawImage(i, 0, 0, N, N);
            return cx.getImageData(0, 0, N, N).data;
        };
        const differ = (a, b) => {
            let n = 0;
            for (let i = 0; i < a.length; i += 4) if (Math.max(...[0, 1, 2].map(k => Math.abs(a[i + k] * a[i + 3] - b[i + k] * b[i + 3]) / 255), Math.abs(a[i + 3] - b[i + 3])) > 75) n++;
            return n / N / N;
        };
        const tab = f => { document.querySelector('[data-action=export]').click(); document.querySelector(`.export-tab[data-format=${f}]`).click(); const v = id('export-output').value; id('export-close').click(); return v; };
        const out = {};
        for (const [name, svg] of files) {
            const wrong = out[name] = [], see = async (what, a, b) => { const d = differ(a, await b); if (d > .006) wrong.push(`${what}: ${(d * 100).toFixed(1)} % of the pixels`); };
            const trouble = await editor.importText(svg, name, true);
            if (trouble) { wrong.push(trouble); continue; }
            const plain = tab('svg'), b = editor.doc || {x: 0, y: 0, w: 24, h: 24}, mx = b.x + b.w / 2, my = b.y + b.h / 2;
            await see('opened', await picture(svg), picture(plain));
            id('flip-h').click();
            await see('flipped', await picture(svg, `translate(${2 * mx} 0) scale(-1 1)`), picture(tab('svg')));
            id('flip-h').click();
            id('flip-v').click();
            await see('flipped upside down', await picture(svg, `translate(0 ${2 * my}) scale(1 -1)`), picture(tab('svg')));
            id('flip-v').click();
            editor.doc = {...b, over: true}; // what turns past the edge is cut there in both pictures
            id('rotate').value = 30;
            id('apply-transform').click();
            await see('turned', await picture(svg, `rotate(30 ${mx} ${my})`), picture(tab('svg')));
            id('rotate').value = -30;
            id('apply-transform').click();
            let small = tab('svg');
            for (const p of editor.paths) { editor.select(p.id); small = small.replace(`"${serialize(p.segs)}"`, `"${tab('optimized')}"`); }
            await see('optimized', await picture(plain), picture(small));
        }
        return out;
    }, files);
}

let server, browser, base, origin;
const served = []; // what the server was really asked for
async function onPage(work, before) {
    if (!browser) {
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
        server = createServer((q, r) => {
            served.push(q.url);
            try { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); } catch { r.writeHead(404).end(); }
        });
        await new Promise(go => server.listen(0, '127.0.0.1', go));
        origin = `http://127.0.0.1:${server.address().port}`;
        base = `${origin}/tools/svg_path_editor.html`;
        browser = await createRequire(import.meta.url)('playwright').chromium.launch();
    }
    const c = await browser.newContext({viewport: {width: 1200, height: 800}}), p = await c.newPage(), errors = [];
    await c.route(u => /^http/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    if (before) await p.addInitScript(before);
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(base, {waitUntil: 'domcontentloaded'});
    await p.waitForTimeout(500);
    await work(p, base);
    eq(errors, [], 'no errors on the page');
    await c.close();
}

const asked = process.argv.slice(2);
if (asked[0] === 'folder') {
    const all = readdirSync(asked[1], {recursive: true}).filter(f => f.endsWith('.svg')), n = +asked[2] || 200, step = Math.max(1, Math.floor(all.length / n));
    const files = all.filter((_, i) => i % step === 0).slice(0, n).map(f => [f, readFileSync(join(asked[1], f), 'utf8')]);
    await onPage(async p => { for (const [name, r] of Object.entries(await throughEditor(p, files))) check(!r.length, name, r.join('; ')); });
} else for (const s of asked.length ? asked : Object.keys(suites)) {
    if (!suites[s]) { console.log(`no suite "${s}"; there are ${Object.keys(suites).join(', ')}`); process.exit(1); }
    console.log(s);
    try { await suites[s](); } catch (e) { check(false, `${s} ran to its end`, e.message.split('\n')[0]); }
}
await browser?.close();
server?.close();
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
