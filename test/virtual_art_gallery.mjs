#!/usr/bin/env node
// Test suite for tools/virtual_art_gallery.html (Virtual Art Gallery).
//
// The page promises that the pictures someone adds hang whole, at their true proportions and at the size they give,
// in a room built around them, in the order they chose, and that nothing they add leaves the browser. The room's
// arithmetic lives in the page's DOM-free <script id="core"> block, which this suite runs in Node's vm:
//   size     a size as people type it: units (mm, cm, m, in, ", ft, '), x × * by, either decimal separator, a
//            thousands comma, labels (h 80 x w 60), paper names (A4, Letter), one number, junk, zero, negative, too big
//   dims     the size a work hangs at: the picture's own proportions are kept; the longest side given is its longest
//            side whichever order the sides were written in; a note when the shape given differs; defaults that keep a
//            panorama or a tall strip within a wall; a half-typed size never resizes the work
//   format   lengths and width × height in the unit the person used; a label's size exactly as it was given
//   crop     the visible window: whole picture by default, every crop shape exact, zoom, pan from edge to edge, and on
//            5,000 random crops the window always inside the picture
//   layout   on 1 to 150 works of random shapes: the first facing the door, the rest round the room in order, never overlapping, never
//            past a corner or into the doorway, hung at 1.5 m centre (or 45 cm off the floor for tall ones), the room
//            tall enough, a frame's moulding never thicker than the work is tall
//   view     where you stand to see a work: inside the room, facing it, level, far enough to see it whole when the
//            room allows; walking never leaves the room
//   files    which files are taken as pictures, the plain-words reasons for the rest, titles from file names
//   migrate  the old page's localStorage gallery (artGallery_v2): every hung picture, in walking order, with its
//            title, frame colour and crop; empty frames, broken JSON and missing data ignored
//   bundle   a gallery saved into a page and read back, with "</script>" in a title; a page without a slot refused; the
//            3D engine written into a saved page in place of its import map, once, however often it is saved again
//   page     (Chromium, needs `npx http-server -p 8099`) the page at phone size: the example on arrival, pictures added
//            and hung, bad files named with reasons, edits shown live, an invalid size next to its field, undo, kept
//            over a reload, the old localStorage gallery moved in, a saved gallery file written and opened again, no
//            console errors and no request leaving the site but the 3D engine's own files
//
//   npm run test:gallery                          # or: node test/virtual_art_gallery.mjs
//   node test/virtual_art_gallery.mjs size layout # named suites only
//   node test/virtual_art_gallery.mjs --page=x.html size   # another copy of the page (to see a check fail)

import {readFileSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import {deflateSync} from 'zlib';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['size', 'dims', 'format', 'crop', 'layout', 'view', 'files', 'migrate', 'bundle', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'virtual_art_gallery.html');
const URL_BASE = 'http://localhost:8099/tools/virtual_art_gallery.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const near = (got, want, what, tol = 1e-9) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const R = C.mulberry32(20261217);

/* ---------------- size ---------------- */
function sizeSuite() {
  section('size');
  const ok = (s, metres, what) => {
    const p = C.parseSize(s);
    check(p.ok && !p.empty, `parses ${J(s)}`, J(p));
    if (p.ok && p.dims) { eq(p.dims.length, metres.length, `${J(s)}: ${metres.length} side(s)`); metres.forEach((m, i) => p.dims[i] && near(p.dims[i].v, m, `${J(s)} side ${i + 1} = ${m} m`, 1e-9)); }
  };
  ok('60 x 80 cm', [0.6, 0.8]);
  ok('60×80', [0.6, 0.8]);                    // no unit: centimetres, as wall labels use
  ok('60 X 80 CM', [0.6, 0.8]);
  ok('  60x80cm  ', [0.6, 0.8]);
  ok('60 * 80', [0.6, 0.8]);
  ok('60 by 80 cm', [0.6, 0.8]);
  ok('60 80', [0.6, 0.8]);
  ok('60, 80', [0.6, 0.8]);
  ok('60 cm x 80', [0.6, 0.8]);
  ok('60 x 80 x 4 cm', [0.6, 0.8]);           // a depth is read and not used
  ok('600 x 800 mm', [0.6, 0.8]);
  ok('1,200 x 800 mm', [1.2, 0.8]);            // a thousands comma
  ok('0,6 x 0,8 m', [0.6, 0.8]);               // decimal commas
  ok('60,5 x 80', [0.605, 0.8]);
  ok('60.5 x 80', [0.605, 0.8]);
  ok('.5 m', [0.5]);
  ok('24" x 36"', [0.6096, 0.9144]);
  ok('24 x 36 in', [0.6096, 0.9144]);
  ok('24 x 36 inches', [0.6096, 0.9144]);
  ok('24″ × 36″', [0.6096, 0.9144]);
  ok("2' x 3'", [0.6096, 0.9144]);
  ok('2 ft x 3 ft', [0.6096, 0.9144]);
  ok('1.2 m', [1.2]);
  ok('1.2m', [1.2]);
  ok('80', [0.8]);
  ok('80 cm', [0.8]);
  ok('h 80 x w 60 cm', [0.8, 0.6]);
  ok('height: 80 cm, width: 60 cm', [0.8, 0.6]);
  ok('ca. 60 x 80 cm', [0.6, 0.8]);
  ok('６０ｘ８０ｃｍ', [0.6, 0.8]);              // full-width forms from a Japanese keyboard
  ok('A4', [0.21, 0.297]);
  ok('a3', [0.297, 0.42]);
  ok('A 2', [0.42, 0.594]);
  ok('Letter', [0.2159, 0.2794]);
  eq(C.parseSize('').empty, true, 'empty is no size, not an error');
  eq(C.parseSize('   ').empty, true, 'spaces are no size');
  eq(C.parseSize(null).empty, true, 'null is no size');
  for (const bad of ['abc', 'x 80', '60 x', '60 xx 80', '60 x 80 x 4 x 9', '0 x 50', '-5 cm', '60 x 0', '5000 cm', '0.05 mm',
    '60 kg', '60 80 90', '1e9', '60 x eighty']) {
    const p = C.parseSize(bad);
    check(!p.ok, `refuses ${J(bad)}`, J(p));
    if (!p.ok) check(/like 60 x 80 cm/.test(p.error) && p.error.length < 160, `${J(bad)}: says what would be accepted`, p.error);
  }
}

/* ---------------- dims ---------------- */
function dimsSuite() {
  section('dims');
  const d = (r, s) => C.workDims(r, s);
  // the picture's proportions are kept, the longest side is the longest given side
  let x = d(3 / 2, '60 x 80');
  near(x.w, 0.8, '3:2 at 60 x 80: 80 cm wide'); near(x.h, 0.8 / 1.5, '3:2 at 60 x 80: 53.3 cm high'); eq(x.note, 'proportions', 'the shape differs: noted');
  x = d(3 / 2, '80 x 60'); near(x.w, 0.8, 'order does not matter: 80 x 60 same width'); near(x.h, 0.8 / 1.5, 'same height');
  x = d(4 / 3, '60 x 80'); near(x.w, 0.8, '4:3 at 60 x 80 wide'); near(x.h, 0.6, '4:3 at 60 x 80 high'); eq(x.note, null, 'shape matches (either order): no note');
  x = d(3 / 4, '60 x 80'); near(x.w, 0.6, '3:4 portrait at 60 x 80: 60 wide'); near(x.h, 0.8, '80 high'); eq(x.note, null, 'portrait matches');
  x = d(3 / 4, '80 x 60'); near(x.w, 0.6, 'portrait written 80 x 60: still 60 wide'); near(x.h, 0.8, 'still 80 high');
  x = d(1, '50'); near(x.w, 0.5, 'one number on a square: 50 wide'); near(x.h, 0.5, '50 high'); eq(x.note, null, 'one number: nothing to differ from');
  x = d(2, '1 m'); near(x.w, 1, '2:1, longest 1 m'); near(x.h, 0.5, 'half as high');
  x = d(1 / 2, '1 m'); near(x.h, 1, '1:2, longest 1 m is the height'); near(x.w, 0.5, 'half as wide');
  x = d(4 / 3, '60 x 84'); eq(x.note, 'proportions', '5 % off: noted');
  x = d(4 / 3, '60 x 80.9'); eq(x.note, null, 'within 3 %: a measuring difference, not noted');
  x = d(297 / 210, 'A4'); near(x.w, 0.297, 'A4 landscape scan: 29.7 wide', 1e-12); near(x.h, 0.21, '21 high', 1e-12); eq(x.note, null, 'A4 is A4');
  check(x.given, 'a size given is marked given');
  // defaults
  for (const r of [1, 3 / 2, 2 / 3, 16 / 9, 9 / 16, 4, 1 / 4, 11, 1 / 11, 50, 0.02]) {
    const y = d(r, '');
    near(y.w / y.h, r, `default keeps ratio ${r}`, 1e-9);
    check(Math.max(y.w, y.h) <= 2.2 + 1e-9, `default of ratio ${r} at most 2.2 m long`, `${y.w} × ${y.h}`);
    check(!y.given, `default of ratio ${r} not marked given`);
  }
  const q = d(3 / 2, ''); check(q.w > 0.9 && q.w < 1.3, 'a 3:2 photo defaults to about a metre wide', q.w);
  // invalid: default size, flagged; nonsense ratios do not explode
  eq(d(1.5, 'junk').note, 'invalid', 'an invalid size is flagged');
  near(d(1.5, 'junk').w, q.w, 'an invalid size hangs at the default');
  for (const r of [0, -1, NaN, Infinity, undefined]) { const z = d(r, ''); check(z.w > 0 && z.h > 0 && isFinite(z.w) && isFinite(z.h), `ratio ${r} gives a usable size`, J(z)); }
}

/* ---------------- format ---------------- */
function formatSuite() {
  section('format');
  eq(C.formatDims(0.8, 0.6, 'cm'), '80 × 60 cm', 'width × height in cm');
  eq(C.formatDims(0.8, 0.5333333, 'cm'), '80 × 53 cm', 'whole centimetres from 10 up');
  eq(C.formatDims(0.065, 0.045, 'cm'), '6.5 × 4.5 cm', 'one decimal under 10 cm');
  eq(C.formatDims(0.6096, 0.9144, 'in'), '24 × 36 in', 'inches stay inches');
  eq(C.formatDims(0.6096, 0.9144, 'ft'), '24 × 36 in', 'feet written in inches');
  eq(C.formatDims(1.2, 0.8, 'm'), '1.2 × 0.8 m', 'metres');
  eq(C.formatDims(0.297, 0.21, 'mm'), '297 × 210 mm', 'millimetres');
  eq(C.formatLength(0.8, undefined), {v: 80, u: 'cm'}, 'no unit: cm');
  // a label prints the size as it was given: same order, same unit, tidied
  eq(C.formatGiven('60x80'), '60 × 80 cm', 'label: as typed, cm by default');
  eq(C.formatGiven('80 X 60 CM'), '80 × 60 cm', 'label: order kept');
  eq(C.formatGiven('24 x 36 inches'), '24 × 36 in', 'label: inches');
  eq(C.formatGiven("2' x 3'"), '24 × 36 in', 'label: feet written in inches');
  eq(C.formatGiven('0,6 x 0,8 m'), '0.6 × 0.8 m', 'label: metres');
  eq(C.formatGiven('a4'), 'A4', 'label: paper name');
  eq(C.formatGiven('1.2m'), '1.2 m', 'label: one side');
  eq(C.formatGiven('junk'), '', 'label: nothing for an invalid size');
  eq(C.formatGiven(''), '', 'label: nothing for no size');
}

/* ---------------- crop ---------------- */
function cropSuite() {
  section('crop');
  const r = (iw, ih, c) => C.cropRect(iw, ih, c);
  eq(r(3000, 2000, null), {sx: 0, sy: 0, sw: 1, sh: 1, ratio: 1.5}, 'no crop: the whole picture');
  eq(r(3000, 2000, {ratio: 1}).sw, 2000 / 3000, '1:1 of 3:2 keeps two thirds of the width');
  near(r(3000, 2000, {ratio: 1}).sx, (1 - 2 / 3) / 2, 'and is centred');
  eq(r(2000, 3000, {ratio: 1}).sh, 2000 / 3000, '1:1 of a portrait keeps two thirds of the height');
  const z = r(1000, 1000, {zoom: 2}); eq([z.sw, z.sh, z.sx, z.sy], [0.5, 0.5, 0.25, 0.25], 'zoom 2: the middle quarter');
  eq(r(1000, 1000, {zoom: 2, x: -1}).sx, 0, 'pan -1: left edge'); eq(r(1000, 1000, {zoom: 2, x: 1}).sx, 0.5, 'pan +1: right edge');
  eq(r(1000, 1000, {zoom: 2, y: 1}).sy, 0.5, 'pan +1 down: bottom edge');
  eq(r(1000, 1000, {zoom: 9}).sw, 0.25, 'zoom capped at 4');
  eq(r(1000, 1000, {zoom: 0.5}).sw, 1, 'zoom below 1 is 1: nothing smeared past the edge');
  eq(r(1000, 1000, {x: 5}).sx, 0, 'panning with nothing to pan does nothing');
  C.CROPS.forEach((cr, i) => { if (cr) near(r(4032, 3024, {ratio: cr}).ratio, cr, `crop ${C.CROP_NAMES[i]} gives that shape`); });
  for (let k = 0; k < 5000; k++) {
    const iw = 1 + Math.floor(R() * 9000), ih = 1 + Math.floor(R() * 9000);
    const c = {ratio: R() < .3 ? null : 0.05 + R() * 5, zoom: R() * 5, x: R() * 4 - 2, y: R() * 4 - 2};
    const w = r(iw, ih, c);
    const inside = w.sx >= -1e-12 && w.sy >= -1e-12 && w.sx + w.sw <= 1 + 1e-12 && w.sy + w.sh <= 1 + 1e-12 && w.sw > 0 && w.sh > 0;
    if (!inside) { check(false, 'random crop stays inside the picture', J({iw, ih, c, w})); break; }
    const shown = (w.sw * iw) / (w.sh * ih);
    if (Math.abs(shown - w.ratio) / w.ratio > 1e-9) { check(false, 'random crop shows the shape it reports', J({iw, ih, c, w, shown})); break; }
  }
  passes++;
  eq(C.shownRatio({iw: 400, ih: 200, crop: C.normCrop({})}), 2, 'shown ratio without crop');
  eq(C.shownRatio({iw: 400, ih: 200, crop: C.normCrop({ratio: 0.75})}), 0.75, 'shown ratio with crop');
}

/* ---------------- layout ---------------- */
function layoutSuite() {
  section('layout');
  const frames = Object.keys(C.FRAMES);
  const randomWorks = n => Array.from({length: n}, () => {
    const r = Math.exp((R() - .5) * 4.5); const given = R() < .4 ? `${Math.round(20 + R() * 200)} x ${Math.round(20 + R() * 200)}` : '';
    const d = C.workDims(r, given); return {w: d.w, h: d.h, frame: frames[Math.floor(R() * frames.length)]};
  });
  const along = (p, room) => p.wall === 'north' ? p.x + room.W / 2 : -p.z; // side walls: depth from the door
  let bad = 0;
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 17, 24, 25, 40, 66, 99, 150]) for (let rep = 0; rep < 12; rep++) {
    const ws = randomWorks(n), room = C.layout(ws), it = room.items;
    const fail = (what, d) => { if (bad++ < 12) check(false, `${n} works: ${what}`, d); };
    if (it.length !== n) fail('one place per work', it.length);
    if (room.W < 7 - 1e-9 || room.L < 6 - 1e-9) fail('room at least 7 × 6 m', J([room.W, room.L]));
    // the first faces the door on the end wall; then the left wall from the back to the door, the right from the door back
    if (n > 3 && it[0].wall !== 'north') fail('the first work faces the door', it[0].wall);
    const order = {north: 0, west: 1, east: 2};
    for (let i = 1; i < n; i++) {
      const a = it[i - 1], b = it[i];
      if (order[a.wall] > order[b.wall]) fail('end wall, then left, then right', `${i}: ${a.wall} then ${b.wall}`);
      if (a.wall === b.wall) {
        const ga = along(a, room), gb = along(b, room);
        const forward = a.wall === 'west' ? ga - gb : gb - ga; // the left wall walks towards the door
        if (!(forward > 0)) fail('in walking order along the wall', `${i} on ${a.wall}`);
        const gap = Math.abs(gb - ga) - (a.ow + b.ow) / 2;
        if (gap < 0.7 - 1e-9) fail('at least 70 cm between neighbours', `${i}: ${gap}`);
      }
    }
    for (const p of it) {
      const s = along(p, room), len = p.wall === 'north' ? room.W : room.L;
      const lo = s - p.ow / 2, hi = s + p.ow / 2;
      if (p.wall !== 'north' && (lo < 2.2 - 1e-6 || hi > len - 0.9 + 1e-6)) fail('side walls: clear of the doorway and the back corner', J([p.wall, lo, hi, len]));
      if (p.wall === 'north' && (lo < 0.9 - 1e-6 || hi > len - 0.9 + 1e-6)) fail('end wall: clear of both corners', J([lo, hi, len]));
      const want = Math.max(1.5, 0.45 + p.oh / 2);
      if (Math.abs(p.y - want) > 1e-9) fail('hung at 1.5 m centre, or 45 cm off the floor', J([p.y, want]));
      if (p.y + p.oh / 2 > room.H - 0.8 + 1e-9) fail('room tall enough', J([p.y + p.oh / 2, room.H]));
      if (p.border > 0.09 * Math.min(p.w, p.h) + 0.006 + 1e-12) fail('moulding thin on slim works', J(p));
      if (Math.abs(p.ow - (p.w + 2 * p.border)) > 1e-12) fail('outer size = work + moulding', J(p));
      const facing = p.wall === 'west' ? Math.PI / 2 : p.wall === 'east' ? -Math.PI / 2 : 0;
      if (p.rotY !== facing) fail('faces into the room', p.rotY);
    }
    const sides = [it.filter(p => p.wall === 'west').length, it.filter(p => p.wall === 'east').length];
    if (n > 3 && Math.abs(sides[0] - sides[1]) > 1) fail('side walls balanced', J(sides));
  }
  check(bad === 0, `layout invariants on ${21 * 12} random shows`, `${bad} failures`);
  // small shows hang on the end wall, seen on arrival
  eq(C.layout(randomWorks(3)).counts, {west: 0, north: 3, east: 0}, 'three works: all on the end wall');
  eq(C.layout(randomWorks(9)).counts.north, 1, 'nine works: the first alone on the end wall');
  eq(C.layout(randomWorks(10)).counts, {west: 5, north: 1, east: 4}, 'ten works: the first on the end wall, five left, four right');
  // a panorama on a side wall widens the room so you can step back from it
  const pano = C.layout([{w: 1, h: 1}, {w: 1, h: 1}, {w: 1, h: 1}, {w: 1, h: 1}, ...[C.workDims(8, '')].map(d => ({w: d.w, h: d.h}))].concat([{w: 1, h: 1}]));
  check(pano.W >= 2.2 * 1.9, 'a wide work on a side wall widens the room', pano.W);
  // a hundred works still make a walkable room
  const big = C.layout(randomWorks(100)); check(big.L < 150, '100 works: a hall under 150 m', big.L);
}

/* ---------------- view ---------------- */
function viewSuite() {
  section('view');
  let bad = 0;
  for (const n of [1, 3, 9, 20, 60]) for (let rep = 0; rep < 10; rep++) {
    const ws = Array.from({length: n}, () => C.workDims(Math.exp((R() - .5) * 3), ''));
    const room = C.layout(ws.map(d => ({w: d.w, h: d.h, frame: 'white'})));
    for (const aspect of [0.46, 1, 1.6]) for (const p of room.items) {
      const v = C.viewpoint(p, room, aspect, 60);
      const fail = (w, d) => { if (bad++ < 10) check(false, `${n} works, aspect ${aspect}: ${w}`, d); };
      if (v.x < -room.W / 2 + 0.4 - 1e-9 || v.x > room.W / 2 - 0.4 + 1e-9 || v.z > -0.3 + 1e-9 || v.z < -room.L + 0.4 - 1e-9) fail('stands inside the room', J(v));
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), dx = p.x - v.x, dz = p.z - v.z;
      const cos = (fx * dx + fz * dz) / Math.hypot(dx, dz);
      if (cos < 0.999) fail('faces the work', cos);
      if (v.pitch !== 0) fail('looks level', v.pitch);
      if (v.d < 2.9 - 1e-9 && v.d < Math.min(room.W, room.L) - 0.9) fail('steps back at least 2.9 m where the room allows', v.d);
      const hfov = 2 * Math.atan(Math.tan(30 * Math.PI / 180) * aspect);
      const fits = 2 * v.d * Math.tan(hfov / 2) >= p.ow - 1e-9;
      const couldFit = 2 * (p.wall === 'north' ? room.L - 0.4 : room.W - 0.4) * Math.tan(hfov / 2) >= p.ow * 1.3;
      if (!fits && couldFit) fail('sees the whole work across', J({d: v.d, ow: p.ow}));
    }
  }
  check(bad === 0, 'viewpoints on 50 rooms × 3 screen shapes', `${bad} failures`);
  const room = C.layout([{w: 1, h: 1}]);
  eq(C.clampPos({x: 99, z: 5}, room), {x: room.W / 2 - 0.4, z: -0.3}, 'walking into the right wall and the door stops short');
  eq(C.clampPos({x: -99, z: -999}, room), {x: -room.W / 2 + 0.4, z: -room.L + 0.4}, 'and the left wall and the end wall');
  near(C.shortestAngle(0, 2 * Math.PI - 0.1), -0.1, 'turns the short way round');
  near(C.shortestAngle(3, -3), 2 * Math.PI - 3, 'turns the short way across ±π', 1e-12);
}

/* ---------------- files ---------------- */
function filesSuite() {
  section('files');
  for (const [n, t] of [['a.jpg', 'image/jpeg'], ['b.png', 'image/png'], ['c.webp', 'image/webp'], ['d.gif', 'image/gif'], ['e.avif', 'image/avif'],
    ['f.svg', 'image/svg+xml'], ['g.bmp', 'image/bmp'], ['h.jpg', ''], ['IMG_1.HEIC', 'image/heic'], ['x.jxl', 'image/jxl']]) check(C.classifyFile(n, t, 1e5).ok, `takes ${n} (${t || 'no type'})`);
  for (const [n, t] of [['notes.pdf', 'application/pdf'], ['song.mp3', 'audio/mpeg'], ['clip.mov', 'video/quicktime'], ['doc', ''], ['a.txt', 'text/plain']]) {
    const c = C.classifyFile(n, t, 100); check(!c.ok, `refuses ${n}`); if (!c.ok) check(c.error.startsWith(n + ':') && /JPEG/.test(c.error), `${n}: names the file and what would do`, c.error);
  }
  const big = C.classifyFile('huge.jpg', 'image/jpeg', 300 * 1024 * 1024); check(!big.ok && /200 MB/.test(big.error), 'refuses over 200 MB', big.error);
  check(C.classifyFile('IMG_2.heic', '', 1).heic, 'a .heic without a type is known as HEIC');
  check(/HEIC/.test(C.decodeError('IMG_2.heic', {heic: true})), 'HEIC that cannot be read is explained as HEIC');
  check(/damaged/.test(C.decodeError('x.png', {})), 'other unreadable pictures: damaged or unsupported');
  const t = C.titleFromName;
  eq(t('Sunflowers at Dusk.jpg'), 'Sunflowers at Dusk', 'a real name kept as it is');
  eq(t('panorama-lake-garda.jpg'), 'Panorama lake garda', 'a file-name style name made into words');
  eq(t('my_cat_2.png'), 'My cat 2', 'underscores');
  eq(t('IMG_4821.JPG'), '', 'camera names are no title');
  eq(t('DSC01234.jpg'), '', 'DSC names');
  eq(t('PXL_20240101_120000.jpg'), '', 'Pixel names');
  eq(t('20240101_120000.jpg'), '', 'date-only names');
  eq(t('Screenshot 2024-01-01 at 12.00.00.png'), '', 'screenshots');
  eq(t('Été à Arles.jpeg'), 'Été à Arles', 'accents kept');
  eq(t('a'.repeat(200) + '.png').length, 80, 'cut to 80 characters');
}

/* ---------------- migrate ---------------- */
function migrateSuite() {
  section('migrate');
  const px = 'data:image/png;base64,iVBORw0KGgo=';
  const old = {roomLen: 16, frames: [
    {side: 'right', zPos: -2, imageData: px + 'R2', title: 'Right near', frameColor: 'gold', fw: 1.5, fh: 1.2, scale: 1, offX: 0, offY: 0},
    {side: 'left', zPos: -5, imageData: px + 'L5', title: '  Left far ', frameColor: 'walnut', fw: 1.2, fh: 1.2, scale: 2, offX: 0.25, offY: 0},
    {side: 'left', zPos: -2, imageData: px + 'L2', title: 'Left near', frameColor: 'none', fw: 1.5, fh: 1.2, scale: 1, offX: 0, offY: 0},
    {side: 'right', zPos: -5, imageData: null, title: 'empty', frameColor: 'dark', fw: 1.5, fh: 1.2},
    {side: 'left', zPos: -8, imageData: 'not a data url', title: 'broken'},
    {side: 'right', zPos: -8, imageData: px + 'R8', title: '', frameColor: 'purple', fw: 1.8, fh: 0.849},
  ]};
  const m = C.migrateV2(JSON.stringify(old));
  eq(m.map(x => x.title), ['Left near', 'Left far', 'Right near', ''], 'every hung picture, left wall front to back, then the right');
  eq(m.map(x => x.frame), ['none', 'walnut', 'gold', 'white'], 'frame colours kept; an unknown one becomes the default');
  eq(m[0].data, px + 'L2', 'the picture data travels with it');
  near(m[1].crop.ratio, 1, 'the old frame shape becomes the crop');
  eq(m[1].crop.zoom, 2, 'the old zoom kept');
  check(m[1].crop.x !== 0, 'the old pan kept');
  near(m[3].crop.ratio, 1.8 / 0.849, 'a squeezed old frame keeps the shape it showed', 1e-12);
  eq(C.migrateV2('{broken'), [], 'broken JSON: nothing');
  eq(C.migrateV2('null'), [], 'null: nothing');
  eq(C.migrateV2('{"frames":"x"}'), [], 'frames not a list: nothing');
  eq(C.migrateV2(JSON.stringify({frames: [{side: 'left', zPos: -2, imageData: null}]})), [], 'only empty frames: nothing');
}

/* ---------------- bundle ---------------- */
function bundleSuite() {
  section('bundle');
  const page = '<html><body><script type="application/json" id="gallery-bundle"></script><script id="core">x</script></body></html>';
  eq(C.readBundle(page), null, 'an empty slot is no gallery');
  const g = {v: 3, id: 'g1', name: 'Room </script><b>', works: [{id: 'a', title: 'Ends </script> here', data: 'data:image/jpeg;base64,AAA'}]};
  const out = C.writeBundle(page, g);
  eq(C.readBundle(out), g, 'written and read back unchanged');
  eq((out.match(/<\/script>/g) || []).length, 2, 'no title can end the script early');
  const again = C.writeBundle(out, {v: 3, id: 'g2', name: 'Second', works: []});
  eq(C.readBundle(again).name, 'Second', 'saving a saved page replaces its gallery');
  check(again.includes('<script id="core">x</script>'), 'and leaves the rest of the page alone');
  let threw = false; try { C.writeBundle('<html></html>', g); } catch (e) { threw = true; } check(threw, 'a page without a slot is refused');
  eq(C.readBundle(html), null, 'the published page carries no gallery');
  // the engine goes into a saved page, so it opens without a network
  const withMap = '<head><script type="importmap">{"imports":{"three":"https://cdn/three.module.js"}}</script></head><body><script id="core">/<script type="importmap">/</script></body>';
  const e1 = C.embedEngine(withMap, 'export const A = "</script>";', 'export * from "./three.core.js";');
  check(!/cdn\//.test(e1), 'the import map to the network is gone');
  check(e1.includes('id="three-core-src">export const A = "<\\/script>";'), 'the engine is inside, unable to end its script early');
  check(e1.includes('<script id="core">/<script type="importmap">/</script>'), 'the page’s own script text is left alone');
  const ran = e1.replace('</head>', '<script type="importmap">{"imports":{"three":"blob:null/1"}}</script></head>');
  const e2 = C.embedEngine(ran, 'B', 'C');
  eq((e2.match(/id="three-src"/g) || []).length, 1, 'saving a saved page keeps one copy of the engine');
  check(!e2.includes('blob:null/1'), 'and drops the import map its loader made while it ran');
  let t2 = false; try { C.embedEngine('<html></html>', 'a', 'b'); } catch (e) { t2 = true; } check(t2, 'a page without an import map is refused');
  eq(C.slug('Summer Show — Été 2026!'), 'summer-show-ete-2026', 'file names from exhibition names');
  eq(C.slug('???'), 'gallery', 'a name with no letters');
}

/* ---------------- page ---------------- */
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function png(w, h, rgb) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = rgb[0] ^ (x & 16 ? 40 : 0); raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2] ^ (y & 16 ? 40 : 0); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
async function pageSuite() {
  section('page');
  let chromium; try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { console.log('  skipped: Playwright not installed'); return; }
  try { const r = await fetch(URL_BASE); if (!r.ok) throw 0; } catch (e) { console.log('  skipped: no server on :8099 (npx http-server -p 8099)'); return; }
  const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, acceptDownloads: true});
  const page = await ctx.newPage();
  const errors = [], leaks = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!/^(http:\/\/localhost:8099\/|data:|blob:)/.test(u) && !u.startsWith('https://cdn.jsdelivr.net/npm/three@')) leaks.push(u); });
  const G = expr => page.evaluate(expr);
  const ready = () => page.waitForSelector('body[data-ready]', {timeout: 30000});
  await page.goto(URL_BASE); await ready();
  eq(await G(() => window.__gallery.works.length), 9, 'the example exhibition is up on arrival');
  check(/Example/.test(await page.textContent('#sub')), 'and says it is the example');
  check(await page.isVisible('#addBtn'), 'the add button is on screen');
  eq(await G(async () => (await window.__gallery.store.keys('images')).length), 0, 'the example stores nothing');

  // add pictures, with two that are not
  const files = [
    {name: 'Harbour at Dawn.png', mimeType: 'image/png', buffer: png(300, 200, [40, 90, 160])},
    {name: 'IMG_0001.png', mimeType: 'image/png', buffer: png(200, 300, [200, 120, 40])},
    {name: 'strip.png', mimeType: 'image/png', buffer: png(800, 40, [20, 160, 90])},
    {name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n')},
    {name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a png at all')},
  ];
  await page.setInputFiles('#fileIn', files);
  await page.waitForFunction(() => document.getElementById('statusBtn').textContent === 'Close', null, {timeout: 30000});
  const ws = await G(() => window.__gallery.works.map(w => ({title: w.title, iw: w.iw, ih: w.ih, ex: !!w.example})));
  eq(ws.map(w => w.title), ['Harbour at Dawn', '', 'Strip'], 'three pictures hung in the order chosen, the example taken down');
  eq(ws.map(w => [w.iw, w.ih]), [[300, 200], [200, 300], [800, 40]], 'at their own pixel sizes');
  const errText = await page.textContent('#statusErrs');
  check(/notes\.pdf/.test(errText) && /broken\.png/.test(errText), 'both bad files named', errText);
  check(/Hung 3 pictures\. 2 files couldn’t be hung/.test(await page.textContent('#statusText')), 'with a count of what did and did not hang');
  const room = await G(() => { const r = window.__gallery.room; return {n: r.items.length, ratio: r.items.map(i => i.w / i.h)}; });
  eq(room.n, 3, 'three places in the room');
  near(room.ratio[2], 20, 'the strip hangs whole, at 20:1', 1e-9);
  eq(await G(async () => (await window.__gallery.store.keys('images')).length), 3, 'three pictures stored in this browser');

  // edit: live card, size error by its field, undo
  await page.click('#statusBtn');
  await G(() => window.__gallery.goTo(0));
  await page.click('#card'); await page.waitForTimeout(400);
  await page.fill('#fArtist', 'R. Okafor'); await page.fill('#fSize', '60 x 80');
  await page.waitForTimeout(500);
  check(/R\. Okafor/.test(await page.textContent('#cardM')), 'the card shows the artist as it is typed');
  check(/80 × 53 cm/.test(await page.textContent('#cardM')), 'a size of another shape: the label gives what hangs, never a portrait size under a landscape picture', await page.textContent('#cardM'));
  check(/80 cm wide/.test(await page.textContent('#sizeNote')), 'the size note says how it hangs', await page.textContent('#sizeNote'));
  check(await page.isVisible('#sizeCrop'), 'a 3:2 picture given 60 × 80 is offered the crop to that shape');
  const before = await G(() => window.__gallery.room.items[0].w);
  await page.fill('#fSize', '60 x ninety'); await page.waitForTimeout(400);
  eq(await page.getAttribute('#fSize', 'aria-invalid'), 'true', 'an invalid size marks its field');
  check(/like 60 x 80 cm/.test(await page.textContent('#sizeNote')), 'and says what would be accepted, next to it');
  near(await G(() => window.__gallery.room.items[0].w), before, 'a half-typed size does not resize the work', 1e-9);
  await page.fill('#fSize', '60 x 80'); await page.waitForTimeout(300);
  await page.click('#removeBtn'); await page.waitForTimeout(300);
  eq(await G(() => window.__gallery.works.length), 2, 'taken down');
  await page.click('#toastUndo'); await page.waitForTimeout(300);
  eq(await G(() => window.__gallery.works.map(w => w.artist)), ['R. Okafor', '', ''], 'undo hangs it again with its details');

  // kept over a reload
  await page.waitForTimeout(600);
  await page.reload(); await ready();
  eq(await G(() => window.__gallery.works.map(w => [w.title, w.artist, w.size])), [['Harbour at Dawn', 'R. Okafor', '60 x 80'], ['', '', ''], ['Strip', '', '']], 'kept over a reload');

  // save as a file and open it again
  await page.click('#saveBtn');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
  check(/\.html$/.test(dl.suggestedFilename()), 'the gallery is saved as an .html file', dl.suggestedFilename());
  const saved = readFileSync(await dl.path(), 'utf8');
  const b = C.readBundle(saved);
  check(b && b.works.length === 3 && b.works.every(w => /^data:image\//.test(w.data)), 'with all three pictures inside it');
  check(saved.includes('<script id="core">'), 'and the whole page around them');
  await G(async () => { window.__gallery.works.splice(0); });
  await page.setInputFiles('#openIn', {name: 'saved.html', mimeType: 'text/html', buffer: Buffer.from(saved)});
  await page.waitForFunction(() => window.__gallery.works.length === 3, null, {timeout: 20000});
  eq(await G(() => window.__gallery.works.map(w => w.title)), ['Harbour at Dawn', '', 'Strip'], 'a saved file opens again');
  await page.setInputFiles('#openIn', {name: 'other.html', mimeType: 'text/html', buffer: Buffer.from('<html></html>')});
  await page.waitForTimeout(300);
  check(/isn’t a gallery/.test(await page.textContent('#toastText')), 'another html file is refused in plain words');

  // the saved file works on its own: open it from disk
  const p2 = await ctx.newPage(); const e2 = [], net = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.route(/^https?:/, r => { net.push(r.request().url()); r.abort(); });
  const local = join(tmpdir(), `gallery-test-${process.pid}.html`); writeFileSync(local, saved); // the download has no extension
  await p2.goto('file://' + local); await p2.waitForSelector('body[data-ready]', {timeout: 30000});
  eq(await p2.evaluate(() => window.__gallery.works.length), 3, 'the saved file opens from disk with its gallery');
  eq(e2, [], 'without errors'); eq(net, [], 'and without a network: the 3D engine is inside the file'); await p2.close();

  // the old page's gallery moves in
  const ctx2 = await browser.newContext({viewport: {width: 390, height: 844}});
  const p3 = await ctx2.newPage();
  await p3.goto(URL_BASE + '?blank'); await p3.waitForSelector('body[data-ready]');
  const dataUrl = 'data:image/png;base64,' + png(120, 80, [180, 40, 40]).toString('base64');
  await p3.evaluate(d => localStorage.setItem('artGallery_v2', JSON.stringify({roomLen: 10, frames: [
    {side: 'left', zPos: -2, imageData: d, title: 'Old one', frameColor: 'gold', fw: 1.5, fh: 1.2, scale: 1, offX: 0, offY: 0},
    {side: 'right', zPos: -2, imageData: null, title: '', frameColor: 'dark', fw: 1.5, fh: 1.2}]})), dataUrl);
  await p3.reload(); await p3.waitForSelector('body[data-ready]');
  eq(await p3.evaluate(() => window.__gallery.works.map(w => [w.title, w.frame])), [['Old one', 'gold']], 'the old gallery moves into the new room');
  check(await p3.evaluate(() => localStorage.getItem('artGallery_v2') !== null), 'and the old data is left where it was');
  await p3.evaluate(() => { window.__gallery.works.length; });
  await p3.reload(); await p3.waitForSelector('body[data-ready]');
  eq(await p3.evaluate(() => window.__gallery.works.length), 1, 'moved only once');
  await ctx2.close();

  eq(errors, [], 'no console errors');
  eq(leaks, [], 'no request leaves the site but the 3D engine');
  await browser.close();
}

const RUN = {size: sizeSuite, dims: dimsSuite, format: formatSuite, crop: cropSuite, layout: layoutSuite, view: viewSuite,
  files: filesSuite, migrate: migrateSuite, bundle: bundleSuite, page: pageSuite};
for (const s of suites) await RUN[s]();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
