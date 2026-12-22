// node test/document_scanner.mjs [core|browser] — Document Scanner, about a minute for both.
//
// core     a page with known marks is photographed by a pinhole camera written here (tilt, desk, shadow, curl, a corner out of
//          the picture) and must be found, measured, flattened and cleaned: corners, true proportions, paper format, white
//          paper, grey print and pale boxes still there, which way up. The fax code is read back by a decoder written here
//          from ITU-T T.6, the PDF by a small parser here (every offset and length, the invisible words).
// browser  Chromium: the example, a scan, dragging and undo, a reload, wrong and broken files, the size limit, the saved file,
//          a photo without paper, the keyboard, and that a scan sends nothing over the network.
//
// Measured while it was built, on photos that cannot be committed: 42 of 44 phone pictures of cards from MIDV-500 found with a
// median corner error of 0.5 % of the card, and 10 of 10 photos of papers and receipts from jscanify's test folder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { deflateSync, crc32 } from 'node:zlib';

const html = readFileSync(new URL('../tools/document_scanner.html', import.meta.url), 'utf8');
const Scan = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1]+';return Scan')();
const only = process.argv[2], run = n => !only || only === n, say = (...a) => console.log(' ', ...a);
const rnd = s => () => { s = s+0x6D2B79F5|0; let t = Math.imul(s^s >>> 15, 1|s); t = t+Math.imul(t^t >>> 7, 61|t)^t; return ((t^t >>> 14) >>> 0)/4294967296; };
const near = (a, b, e, m) => assert.ok(Math.abs(a-b) <= e, `${m}: ${a}, wanted ${b} ± ${e}`);

/* ---- a printed page, 4 px per mm: words with ascenders and descenders, a grey bar, pale boxes, blue ink ---- */
function page(mw = 210, mh = 297, seed = 1) {
  const S = 4, w = Math.round(mw*S), h = Math.round(mh*S), d = new Float32Array(w*h*3).fill(.86), R = rnd(seed), marks = { bar:[20, 60, mw-20, 68], pale:[20, 80, mw-20, 88], ink:[20, 100, 60, 104] };
  const box = (x0, y0, x1, y1, c) => { for (let y = Math.max(0, Math.round(y0*S)); y < Math.min(h, Math.round(y1*S)); y++) for (let x = Math.max(0, Math.round(x0*S)); x < Math.min(w, Math.round(x1*S)); x++) d.set(c, (y*w+x)*3); };
  if (mh > 120) { box(...marks.bar, [.62, .62, .62]); for (let x = 20; x < mw-24; x += 7) { const p = [.68, .68, .68]; box(x, 80, x+7, 80.5, p); box(x, 87.5, x+7, 88, p); box(x, 80, x+.5, 88, p); } box(...marks.ink, [.05, .1, .5]); }
  for (let y = mh > 120 ? 114 : 12; y < mh-14; y += 7.4) for (let x = 20; x < mw-24;) { const n = 2+(R()*7|0); for (let i = 0; i < n && x < mw-22; i++, x += 1.6+R()*.9) {   // proportional, like real print
      const up = R() < .3, dn = !up && R() < .12; box(x, y, x+.5, y+2.4, [.06, .06, .06]); box(x+.9, y, x+1.35, y+2.4, [.06, .06, .06]); box(x, y+(R() < .5 ? 0 : 1.9), x+1.35, y+(R() < .5 ? .5 : 2.4), [.06, .06, .06]); if (up) box(x, y-1.3, x+.5, y, [.06, .06, .06]); if (dn) box(x+.9, y+2.4, x+1.35, y+3.6, [.06, .06, .06]); } x += 2.2; }
  return { w, h, d, mw, mh, marks };
}
/* ---- a camera: f in picture diagonals, the sheet turned by rx, ry, rz and pushed away by dist mm ---- */
function shoot(pg, { W = 1200, H = 1600, f = .68, rx = 0, ry = 0, rz = 0, dist = 380, dx = 0, dy = 0, desk = [.25, .16, .1], grain = .012, shadow = 0, curl = 0, lamp = [1, .95, .84], seed = 3, stripes = .15 } = {}) {
  const F = f*Math.hypot(W, H), c = Math.cos, s = Math.sin, R = rnd(seed), rot = (x, y) => { [x, y] = [x*c(rz)-y*s(rz), x*s(rz)+y*c(rz)]; let z = 0; [y, z] = [y*c(rx), y*s(rx)]; [x, z] = [x*c(ry)+z*s(ry), -x*s(ry)+z*c(ry)]; return [x+dx, y+dy, z+dist]; };
  const put = (x, y) => { const p = rot(x-pg.mw/2, y-pg.mh/2); return [F*p[0]/p[2]+W/2, F*p[1]/p[2]+H/2]; }, quad = [put(0, 0), put(pg.mw, 0), put(pg.mw, pg.mh), put(0, pg.mh)], G = Scan.homography(quad, [[0, 0], [1, 0], [1, 1], [0, 1]]), d = new Uint8ClampedArray(W*H*4);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    let [u, v] = Scan.project(G, x+.5, y+.5); v /= 1+curl*4*u*(1-u); const cx = Math.min(u, 1-u)*pg.mw, cy = Math.min(v, 1-v)*pg.mh, on = u >= 0 && u < 1 && v >= 0 && v < 1 && !(pg.mh < 60 && cx < 3.18 && cy < 3.18 && Math.hypot(3.18-cx, 3.18-cy) > 3.18), sh = shadow ? 1-shadow/(1+Math.exp(-(x+y*.4-W*.95)/16)) : 1, light = (1.05-.3*x/W-.15*y/H)*sh, i = on ? ((v*pg.h|0)*pg.w+(u*pg.w|0))*3 : 0, wood = 1+stripes*s(y*.09+3*s(x*.004)), g = (R()+R()+R()-1.5)*grain*2;
    for (let e = 0; e < 3; e++) d[o+e] = 255*Math.min(1, (Math.pow(Math.max(0, (on ? pg.d[i+e] : desk[e]*wood)*light*lamp[e]), .4545)+g)); d[o+3] = 255;
  }
  return { w:W, h:H, d, quad };
}
const off = (got, want) => Math.min(...[0, 1, 2, 3].map(k => Math.max(...got.map((p, i) => Scan.dist(p, want[(i+k)%4])))))/Math.sqrt(Math.abs(Scan.areaOf(want)));
const mean = (p, [x0, y0, x1, y1], mw, mh, e) => { let s = 0, n = 0; for (let y = Math.round(y0/mh*p.h); y < y1/mh*p.h; y++) for (let x = Math.round(x0/mw*p.w); x < x1/mw*p.w; x++) { const i = (y*p.w+x)*4; s += e === undefined ? (p.d[i]+p.d[i+1]+p.d[i+2])/3 : p.d[i+e]; n++; } return s/n; };

/* ---- T.6 decoder ---- */
function decodeG4(b, w, h, codes) {
  let at = 0; const bit = () => b[at >> 3] >> (7-(at++&7))&1, sym = t => { let s = ''; while (s.length < 14) { s += bit(); if (s in t) return t[s]; } throw new Error('no code '+s); };
  const run = c => { let n = 0, v; do n += v = sym(codes[c]); while (v >= 64); return n; }, out = new Uint8Array(w*h); let ref = new Uint8Array(w);
  const next = (a, c) => { let x = a+1; while (x < w && !(ref[x] !== c && (x ? ref[x-1] : 0) === c)) x++; return Math.min(x, w); };      // b1: first change on the line above, right of a0, to the other colour
  const M = { '0001':'P', '001':'H', '1':0, '011':1, '000011':2, '0000011':3, '010':-1, '000010':-2, '0000010':-3 };
  for (let y = 0; y < h; y++) {
    const row = new Uint8Array(w); let a = -1, c = 0;
    while (a < w) { const m = sym(M), b1 = next(a, c); let e; if (m === 'P') { e = b1; while (e < w && ref[e] !== c) e++; if (c) row.fill(1, Math.max(0, a), e); a = e; } else if (m === 'H') { const r1 = run(c), r2 = run(c^1), s = Math.max(0, a); if (c) row.fill(1, s, s+r1); else row.fill(1, s+r1, s+r1+r2); a = s+r1+r2; } else { e = b1+m; if (c) row.fill(1, Math.max(0, a), e); a = e; c ^= 1; } }
    out.set(row, y*w); ref = row;
  }
  return out;
}

if (run('core')) {
  console.log('geometry');
  const q = [[100, 80], [900, 140], [870, 1100], [60, 1010]], H = Scan.homography([[0, 0], [1, 0], [1, 1], [0, 1]], q), I = Scan.homography(q, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const [x, y] of [[0, 0], [1, 1], [.3, .7]]) { const p = Scan.project(I, ...Scan.project(H, x, y)); near(p[0], x, 1e-9, 'there and back'); near(p[1], y, 1e-9, 'there and back'); }
  assert.deepEqual(Scan.order([q[2], q[3], q[0], q[1]]), q);
  let t = { quad:q, bend:[[1, 1], null, null, null] }; t = Scan.turnPage(t.quad, t.bend, 1); assert.deepEqual(t.quad[0], q[3], 'after a quarter clockwise the old bottom left is top left'); assert.deepEqual(t.bend[1], [1, 1]); t = Scan.turnPage(t.quad, t.bend, 3); assert.deepEqual(t.quad, q);
  // true proportions from the corners alone, at every tilt people use
  let n = 0, worst = 0; const names = { a4:[210, 297], letter:[215.9, 279.4], card:[85.6, 53.98] };
  for (const k in names) for (const rx of [-.6, -.35, .3, .55]) for (const ry of [-.35, 0, .25]) for (const rz of [-.5, 0, .1]) {
    const [mw, mh] = names[k], D = k === 'card' ? 150 : 420, W = 1200, HH = 1600, F = .68*2000, c = Math.cos, s = Math.sin;
    const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { let x = a*mw/2, y = b*mh/2, z; [x, y] = [x*c(rz)-y*s(rz), x*s(rz)+y*c(rz)]; [y, z] = [y*c(rx), y*s(rx)]; [x, z] = [x*c(ry)+z*s(ry), -x*s(ry)+z*c(ry)]; return [F*x/(z+D)+W/2, F*y/(z+D)+HH/2]; });
    const r = Scan.aspect(Q, W, HH), e = Math.abs(Math.log(r/(mh/mw))); worst = Math.max(worst, e); assert.ok(e < .01, `${k} ${rx} ${ry} ${rz}: ${r}`); assert.equal(Scan.guessPaper(r, false, k === 'card'), k); n++;
  }
  say(`${n} poses: proportions right within ${(worst*100).toFixed(2)} %, format always recognised`);
  assert.equal(Scan.guessPaper(3.2), null, 'a receipt is no A4'); assert.equal(Scan.guessPaper(1.48), null, 'nor is one that is nearly as wide'); assert.equal(Scan.guessPaper(1.594, false, false), null, 'a 5 × 8 inch pad has the shape of a card, but not its corners');
  assert.deepEqual(Scan.pageSize(1.4, 'a4'), [210, 297]); assert.deepEqual(Scan.pageSize(.7, 'a4'), [297, 210]); const rec = Scan.pageSize(4, null); near(rec[1], 297, .01, 'a receipt fits the sheet'); near(rec[1]/rec[0], 4, 1e-9, 'and keeps its shape');

  console.log('from photo to page');
  const a4 = page(), letter = page(215.9, 279.4, 5), card = page(85.6, 53.98, 7);
  const scenes = [['tilted on wood, warm lamp', a4, { rx:-.5, ry:.12, rz:-.08 }, 'a4'], ['hard shadow across it', a4, { rx:-.35, rz:.06, shadow:.5 }, 'a4'], ['US Letter, turned', letter, { rx:-.3, ry:-.25, rz:.35, dist:400 }, 'letter'],
    ['white paper on a pale desk', a4, { rx:-.3, rz:.1, desk:[.66, .64, .6], stripes:.03 }, 'a4'], ['a card, round corners', card, { rx:-.3, rz:.15, dist:190 }, 'card'], ['lying sideways', a4, { rx:-.35, rz:Math.PI/2+.05, dist:470 }, 'a4'], ['a corner outside the picture', a4, { rx:-.4, ry:.1, rz:-.1, dist:330, dx:-24 }, 'a4'], ['noisy, dim', a4, { rx:-.45, rz:-.05, grain:.03, lamp:[.4, .36, .26] }, 'a4']];
  for (const [name, pg, how, paper] of scenes) {
    const ph = shoot(pg, how), r = Scan.find(ph), e = off(r.quad, ph.quad); assert.ok(e < (/outside/.test(name) ? .02 : .008), `${name}: corners off by ${(e*100).toFixed(2)} %`); assert.ok(r.sure > .35, name+': unsure');
    const ratio = Scan.aspect(r.quad, ph.w, ph.h); assert.equal(r.round, pg === card, name+': round corners'); assert.equal(Scan.guessPaper(ratio, false, r.round), paper, `${name}: ${ratio}`); say(`${name}: corners within ${(e*100).toFixed(2)} %, ${paper}`);
    if (pg === card) { const c = Scan.develop(ph, { ...r, look:'photo', mm:[85.6, 53.98] }), at = (x, y) => [...c.d.slice((Math.round(y)*c.w+Math.round(x))*4, (Math.round(y)*c.w+Math.round(x))*4+3)]; for (const [x, y] of [[4, 4], [c.w-5, 4], [4, c.h-5], [c.w-5, c.h-5]]) assert.deepEqual(at(x, y), [255, 255, 255], 'no table at the corners of a card'); assert.ok(at(c.w/2, 20)[2] < 250); }
    if (pg === a4 && !/sideways|outside/.test(name)) {
      const mm = [210, 297], c = Scan.develop(ph, { ...r, look:'clean', mm }), blank = [[22, 20, 90, 50], [120, 20, 188, 50], [120, 285, 188, 293]].map(b => mean(c, b, ...mm)), bar = mean(c, [40, 62, 170, 66], ...mm);
      assert.ok(Math.min(...blank) > (/noisy/.test(name) ? 243 : 249), `${name}: paper is ${blank.map(Math.round)}`); assert.ok(bar > 140 && bar < 225, `${name}: the grey bar came out as ${bar}`);
      if (!/noisy/.test(name)) { let low = 255; for (let x = 40; x < 47; x += .15) low = Math.min(low, mean(c, [x, 82, x+.4, 86], ...mm)); assert.ok(low < 247, `${name}: the pale boxes are gone (${low})`); }
      const run = []; for (let x = 22; x < 186; x += 8) run.push(mean(c, [x, 62, x+6, 66], ...mm)); assert.ok(Math.max(...run)-Math.min(...run) < (/noisy/.test(name) ? 30 : 16), `${name}: the shadow is still on the grey bar: ${run.map(Math.round)}`);
      const ink = [0, 2].map(k => mean(c, [25, 101, 55, 103], ...mm, k)); assert.ok(ink[1]-ink[0] > 60, `${name}: blue ink is ${ink}`);
      const b = Scan.develop(ph, { ...r, look:'bw', mm }), dark = (y0, y1) => { let s = 0, m = 0; for (let y = Math.round(y0/297*b.h); y < y1/297*b.h; y++) for (let x = Math.round(.1*b.w); x < .9*b.w; x++) { s += b.bits[y*b.w+x]; m++; } return s/m; };
      assert.ok(dark(20, 50) < .0005, name+': specks'); assert.ok(dark(120, 270) > .06, name+': text is gone');
    }
  }
  { const ph = shoot(a4, { rx:-.3, rz:.05, curl:.03, dist:400 }), r = Scan.find(ph); assert.ok(r.bend[2], 'the curled edge is seen'); assert.deepEqual([r.bend[1], r.bend[3]], [null, null]); assert.ok(off(r.quad, ph.quad) < .01, 'corners of a curled sheet '+off(r.quad, ph.quad));
    const c = Scan.develop(ph, { ...r, look:'clean', mm:[210, 297] }); for (const x of [30, 105, 180]) assert.ok(mean(c, [x-5, 292, x+5, 296], 210, 297) > 245, 'no table under the curl at '+x); say('curled lower edge: followed and laid flat'); }
  { // writing right up to the edge, and an outline that takes in some table: the table goes, the writing stays
    const pg = page(210, 297, 4), put = (x0, y0, x1, y1) => { for (let y = y0*4|0; y < y1*4; y++) for (let x = x0*4|0; x < x1*4; x++) pg.d.fill(.05, (y*pg.w+x)*3, (y*pg.w+x)*3+3); }, ys = [130, 160, 190, 220]; for (const y of ys) { put(198, y, 199, y+6); put(201, y, 202, y+6); put(204, y, 208, y+1); put(207, y, 208, y+6); }
    const ph = shoot(pg, { rx:-.3, rz:.04, dist:400 }), q = ph.quad.map((v, i) => i === 1 || i === 2 ? [v[0]+9, v[1]] : v), bend = [null, null, null, null], c = Scan.develop(ph, { quad:q, bend, look:'clean', mm:[210, 297] }), raw = Scan.develop(ph, { quad:q, bend, look:'photo', mm:[210, 297] });
    const right = (o, y, t) => { let n = 0; const Y = Math.round((y+4)/297*o.h); for (let x = Math.round(.93*o.w); x < o.w; x++) if (o.d[(Y*o.w+x)*4] < t) n++; return n; }; for (const y of ys) { const strokes = right(c, y, 128); assert.ok(strokes > c.w*3*.0036, `writing at the edge at ${y} mm: ${strokes} px of ink left`); }
    for (const y of [112, 146, 176, 206]) assert.equal(right(c, y-4+.5, 128) > 12, false, 'table left at '+y); assert.ok(right(raw, 142, 128) > 5, 'there was table to remove'); say('writing at the very edge stays, the table beside it goes'); }
  { let W = 700, H = 900; const R = rnd(1), d = new Uint8ClampedArray(W*H*4); for (let i = 0; i < W*H; i++) { const v = 150+(i%W)*.05+R()*8; d.set([v, v*.95, v*.85, 255], i*4); } const r = Scan.find({ w:W, h:H, d }); assert.ok(r.sure < .35, 'a wall is not a page'); assert.equal(r.quad.length, 4); }
  for (const [w, h] of [[1, 1], [8, 8], [3000, 9], [40, 40]]) for (const v of [0, 128, 255]) { const p = { w, h, d:new Uint8ClampedArray(w*h*4).fill(v) }, r = Scan.find(p); for (const look of ['clean', 'bw', 'photo']) { const o = Scan.develop(p, { ...r, look, mm:[210, 297], most:4e4 }); assert.equal(o.d.length, o.w*o.h*4); } }
  say('no paper, tiny and blank pictures: no crash, no false find');
  const up = [0, 1, 2, 3].map(k => { const p = page(210, 297, 11), W = p.w, HH = p.h, b = new Uint8Array(W*HH); for (let i = 0; i < W*HH; i++) b[i] = p.d[i*3] < .3 ? 1 : 0; const t = k&1 ? { w:HH, h:W } : { w:W, h:HH }, o = new Uint8Array(W*HH); for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const [X, Y] = [[x, y], [HH-1-y, x], [W-1-x, HH-1-y], [y, W-1-x]][k]; o[Y*t.w+X] = b[y*W+x]; } return Scan.uprightTurn({ ...t, bits:o }); });
  assert.deepEqual(up, [0, 3, 2, 1], 'turned by 0, 1, 2, 3 quarters'); assert.equal(Scan.uprightTurn({ w:500, h:700, bits:new Uint8Array(350000) }), 0); say('sideways and upside down pages stand up');

  console.log('fax code');
  assert.equal(Buffer.from(Scan.encodeG4({ w:1, h:1, bits:new Uint8Array(1) })).toString('hex'), '80080080');       // V0, then the end mark, by hand
  const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], list = k => src.match(new RegExp(`const ${k} = '([01 ]+)'`))[1].split(' '), codes = [['WT', 'WM'], ['BT', 'BM']].map(([a, b]) => { const o = {}; list(a).forEach((c, i) => o[c] = i); list(b).forEach((c, i) => o[c] = 64*(i+1)); list('XM').forEach((c, i) => o[c] = 1792+64*i); return o; });
  // the published tables are prefix codes: a slip in a digit nearly always breaks that
  for (const c of codes) { const k = Object.keys(c).sort(); assert.equal(k.length, 104); for (let i = 1; i < k.length; i++) assert.ok(!k[i].startsWith(k[i-1]), k[i]); }
  const R = rnd(9); let ratio = 0;
  for (const [w, h, kind] of [[1, 5, 0], [9, 4, 1], [6000, 6, 0], [6000, 3, 2], [401, 300, 0], [128, 90, 1], [700, 200, 3]]) {
    const b = new Uint8Array(w*h); for (let y = 0; y < h; y++) for (let x = 0, c = kind === 2 ? y&1 : 0; x < w; c ^= 1) { let n = kind === 1 ? 1+(R()*3|0) : kind === 2 ? w : 1+(R()**4*w|0); if (kind === 3 && y && R() < .8) while (n-- && x < w) { b[y*w+x] = b[(y-1)*w+x]; x++; } else while (n-- && x < w) b[y*w+x++] = c; }
    const z = Scan.encodeG4({ w, h, bits:b }); assert.deepEqual(decodeG4(z, w, h, codes), b, `${w}×${h}`); ratio += z.length;
  }
  say('seven bitmaps come back to the bit');

  console.log('PDF');
  const words = [{ t:'Grüße', x:10, y:10, w:30, h:6 }, { t:'Привет(\\)', x:10, y:20, w:30, h:6 }, { t:'日本', x:10, y:30, w:20, h:6 }], g4 = Scan.encodeG4({ w:9, h:4, bits:new Uint8Array(36).fill(1) });
  const pdf = Buffer.from(Scan.makePdf([{ w:210, h:297, images:[{ kind:'g4', bytes:g4, pw:9, ph:4, x:0, y:0, w:210, h:297 }], words }, { w:215.9, h:279.4, images:[{ kind:'jpeg', bytes:new Uint8Array([255, 216, 255, 217]), pw:1, ph:1, x:10, y:10, w:85.6, h:53.98 }], words:[] }], { title:'Tax (2026) — ü' })), txt = pdf.toString('latin1');
  const xref = +txt.match(/startxref\n(\d+)\n%%EOF\n$/)[1]; assert.equal(txt.slice(xref, xref+4), 'xref'); const rows = [...txt.slice(xref).matchAll(/^(\d{10}) (\d{5}) (.) $/gm)]; assert.equal(rows.length, +txt.match(/\/Size (\d+)/)[1]); rows.slice(1).forEach((r, i) => assert.ok(txt.slice(+r[1]).startsWith(`${i+1} 0 obj\n`), 'object '+(i+1)));
  for (const m of txt.matchAll(/\/Length (\d+)>>\nstream\n/g)) assert.equal(txt.slice(m.index+m[0].length+ +m[1], m.index+m[0].length+ +m[1]+11), '\nendstream\n'.slice(0, 11), 'stream length');
  assert.deepEqual([...txt.matchAll(/MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => [+m[1], +m[2]]), [[595.276, 841.89], [612, 792]]); assert.equal(txt.match(/\/Title <FEFF([0-9A-F]+)>/i)[1].match(/.{4}/g).map(h => String.fromCharCode(parseInt(h, 16))).join(''), 'Tax (2026) — ü');
  { const map = {}; for (const m of txt.matchAll(/<([0-9a-f]{2})> <([0-9a-f]+)>\n/g)) map[m[1]] = m[2].match(/.{4}/g).map(h => String.fromCharCode(parseInt(h, 16))).join(''); assert.equal([...txt.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => m[1].match(/../g).map(c => map[c]).join('')).join(' '), words.map(w => w.t).join(' '), 'the invisible words'); }
  say('offsets, lengths, page sizes, title and words');
}

if (run('browser')) {
  console.log('browser');
  const { chromium } = await import('playwright').catch(() => import(process.env.PLAYWRIGHT || '/opt/node22/lib/node_modules/playwright/index.mjs'));
  const png = p => { const raw = Buffer.alloc((p.w*3+1)*p.h); for (let y = 0, o = 0; y < p.h; y++) { raw[o++] = 0; for (let x = 0; x < p.w; x++) { const i = (y*p.w+x)*4; raw[o++] = p.d[i]; raw[o++] = p.d[i+1]; raw[o++] = p.d[i+2]; } } const part = (t, b) => { const c = Buffer.concat([Buffer.from(t), b]), l = Buffer.alloc(4), s = Buffer.alloc(4); l.writeUInt32BE(b.length); s.writeUInt32BE(crc32(c)); return Buffer.concat([l, c, s]); }, h = Buffer.alloc(13); h.writeUInt32BE(p.w, 0); h.writeUInt32BE(p.h, 4); h.set([8, 2, 0, 0, 0], 8); return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', h), part('IDAT', deflateSync(raw, { level:1 })), part('IEND', Buffer.alloc(0))]); };
  const file = (name, how, pg) => ({ name, mimeType:'image/png', buffer:png(shoot(pg || page(), how)) }), A = file('a.png', { rx:-.4, rz:-.06, shadow:.4 }), B = file('b.png', { rx:-.3, rz:.08, dist:190 }, page(85.6, 53.98, 7));
  const wall = file('wall.png', { dist:4000, dx:9000, stripes:0 });
  const server = createServer((q, r) => { try { const f = new URL('..'+new URL(q.url, 'http://x').pathname, import.meta.url); r.setHeader('content-type', /html$/.test(f.pathname) ? 'text/html; charset=utf-8' : /js$/.test(f.pathname) ? 'text/javascript' : /json$/.test(f.pathname) ? 'application/json' : 'application/octet-stream'); r.end(readFileSync(f)); } catch { r.statusCode = 404; r.end(); } }).listen(0); await new Promise(r => server.once('listening', r)); const base = `http://localhost:${server.address().port}/tools/document_scanner.html`;
  const b = await chromium.launch();
  const open = async (o = {}) => { const c = await b.newContext({ viewport:{ width:1280, height:800 }, acceptDownloads:true, locale:'de-DE', ...o }), p = await c.newPage(); p.setDefaultTimeout(15000); p.faults = []; p.on('pageerror', e => p.faults.push(e.message)); p.sent = []; await p.route(u => !u.href.startsWith('http://localhost'), r => { p.sent.push(r.request().url()); return r.abort(); }); await p.goto(base); await idle(p); return p; };
  const idle = p => p.waitForFunction(() => document.getElementById('busy').hidden && document.getElementById('fly').hidden && !document.getElementById('sheet').hidden && !document.querySelector('#sheet.soft') && !document.querySelector('#work:not([hidden]) #pdf:disabled'));
  const give = async (p, f) => { await p.setInputFiles('#file', f); await p.waitForTimeout(80); await idle(p); }, word = p => p.textContent('#pdfWord'), src = p => p.$eval('#sheet img', e => e.src), pagesOf = p => p.locator('.tile:not(.add)').count();
  await Promise.all([
    (async () => {
      const p = await open(); assert.ok(await p.isVisible('#start')); assert.match(await p.$eval('#paper', e => e.selectedOptions[0].textContent), /A4 · 210 × 297 mm/);
      const before = p.sent.length; await give(p, A); assert.match(await word(p), /Save PDF · \d+ KB/); assert.equal(await p.inputValue('#paper'), 'a4');
      await give(p, B); assert.equal(await pagesOf(p), 2); assert.equal(await p.inputValue('#paper'), 'card'); assert.ok(await p.isChecked('[value=photo]'), 'a card is not bleached'); assert.equal(p.sent.length, before, 'a scan sends nothing: '+p.sent.slice(before));
      const s0 = await src(p), g = await p.locator('.grip:not(.mid)').first().boundingBox(); await p.mouse.move(g.x+24, g.y+24); await p.mouse.down(); await p.mouse.move(g.x+70, g.y+60, { steps:5 }); await p.mouse.up(); await p.waitForTimeout(100); await idle(p); assert.notEqual(await src(p), s0, 'dragging a corner changes the scan');
      await p.click('#undo'); await p.waitForTimeout(100); await idle(p); assert.equal(await src(p), s0, 'undo brings it back');
      await p.locator('.grip:not(.mid)').nth(1).focus(); await p.keyboard.press('Shift+ArrowLeft'); await p.waitForTimeout(700); await idle(p); assert.notEqual(await src(p), s0, 'arrow keys move a corner'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); await idle(p); assert.equal(await src(p), s0);
      await p.fill('#name', ' Tax: 2026/1?.pdf '); await p.keyboard.press('Tab'); await p.click('[value=bw]'); await p.waitForTimeout(80); await idle(p);
      const [d] = await Promise.all([p.waitForEvent('download'), p.click('#pdf')]); assert.equal(d.suggestedFilename(), 'Tax- 2026-1-.pdf'); const pdf = readFileSync(await d.path()); assert.equal((pdf.toString('latin1').match(/CCITTFaxDecode/g) || []).length, 2); assert.ok(pdf.length < 2e5, 'two black and white pages in '+pdf.length);
      await p.waitForTimeout(300); await p.reload(); await idle(p); assert.equal(await pagesOf(p), 2, 'a reload keeps the pages'); assert.equal(await p.inputValue('#name'), ' Tax: 2026/1?.pdf '); assert.ok(await p.isChecked('[value=bw]')); assert.match(await word(p), /2 pages/);
      await p.click('[value=clean]'); await p.waitForTimeout(80); await idle(p); await p.evaluate(() => document.getElementById('more').open = true); await p.selectOption('#limit', '.2'); await p.waitForFunction(() => /^(Now|\d+ KB, fits)/.test(document.getElementById('limitWord').textContent)); assert.ok(+(await word(p)).match(/(\d+) KB/)[1] <= 200);
      assert.ok(await p.isHidden('#both'), 'only offered when every page is a card'); await p.click('#cards'); assert.match(await word(p), /1 sheet/); const [c] = await Promise.all([p.waitForEvent('download'), p.click('#pdf')]), one = readFileSync(await c.path()).toString('latin1'); assert.match(one, /\/Count 1\//); assert.match(one, /242\.646 0 0 153\.014/, 'a card is 85.6 × 53.98 mm');
      await p.selectOption('#paper', 'letter'); const [l] = await Promise.all([p.waitForEvent('download'), p.click('#pdf')]); assert.match(readFileSync(await l.path()).toString('latin1'), /MediaBox\[0 0 612 792\]/, 'the sheet for two sides can be Letter'); await p.click('#clear'); await p.waitForTimeout(200); await idle(p); assert.ok(await p.isVisible('#start')); await p.click('#note .link'); await p.waitForTimeout(200); await idle(p); assert.equal(await pagesOf(p), 2, 'even deleting everything can be undone');
      await p.click('#clear'); await p.waitForTimeout(300); await p.reload(); await idle(p); assert.ok(await p.isVisible('#start'), 'deleted pages do not come back'); assert.deepEqual(p.faults, []); say('scan, drag, undo, keys, reload, limit, card sheet, delete');
    })(),
    (async () => {
      const p = await open({ viewport:{ width:390, height:664 }, hasTouch:true, isMobile:true, deviceScaleFactor:2 }); await p.setInputFiles('#file', [{ name:'notes.docx', mimeType:'application/msword', buffer:Buffer.from('x') }]); assert.match(await p.textContent('#note'), /“notes\.docx” is not a photo/); assert.ok(await p.isVisible('#start'));
      await p.setInputFiles('#file', [{ name:'half.jpg', mimeType:'image/jpeg', buffer:Buffer.from('ffd8ffe000104a46', 'hex') }]); await p.waitForFunction(() => /could not be opened/.test(document.getElementById('note').textContent)); await idle(p); assert.ok(await p.isVisible('#start'), 'back to the example');
      await p.setInputFiles('#file', wall); await p.waitForFunction(() => !document.getElementById('ask').hidden); assert.ok(await p.isVisible('#photoPane'), 'on a phone the photo comes up when the edges are unclear'); await p.click('#whole'); await p.waitForTimeout(100); await idle(p); assert.ok(await p.isHidden('#ask')); assert.ok(await p.isVisible('#mat')); assert.match(await word(p), /Save PDF ·/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling'); assert.deepEqual(p.faults, []); say('wrong file, broken file, no edges, phone width');
    })()
  ]);
  await b.close(); server.close();
}
console.log('ok');
