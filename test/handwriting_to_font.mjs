// node test/handwriting_to_font.mjs [read|font|browser] — Handwriting to Font, about 40 s for all three.
//
// read     sheets with known letters are drawn, bent, shaded, blurred and tilted into a photo, then read back. Each
//          letter must lie on the one that was drawn. Also: a hidden corner mark, an empty sheet, a picture of nothing.
// font     every offset and checksum of the TTF by a small parser here; then, where Python has them, fontTools, the
//          OpenType Sanitizer and HarfBuzz (pip install fonttools opentype-sanitizer uharfbuzz; PYTHON=path picks one).
// browser  Chromium loads the font, alternates double letters and kerns; writing on the pad, reload, download.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const file = new URL('../tools/handwriting_to_font.html', import.meta.url), html = readFileSync(file, 'utf8');
const Core = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + ';return Core')();
const { PAGES, S, FW, FH, Q, PAD, UNIT } = Core;
const only = process.argv[2], run = n => !only || only === n;
const say = (...a) => console.log(' ', ...a);

/* outline -> filled bitmap by the nonzero rule, for comparing with the strokes that were drawn */
function raster(cs) {
  const m = new Uint8Array(FW*FH), ps = cs.map(k => Core.polyline(k, 8).map(([x, y]) => [x/UNIT, S.base-y/UNIT]));
  for (let y = 0; y < FH; y++) {
    const Y = (y+.5)/Q-PAD, xs = [];
    for (const p of ps) p.forEach((a, i) => { const b = p[(i+1)%p.length]; if ((a[1] > Y) !== (b[1] > Y)) xs.push([a[0]+(Y-a[1])*(b[0]-a[0])/(b[1]-a[1]), b[1] > a[1] ? 1 : -1]); });
    xs.sort((a, b) => a[0]-b[0]); let w = 0;
    for (let i = 0; i < xs.length-1; i++) { w += xs[i][1]; if (w) for (let x = Math.max(0, Math.ceil((xs[i][0]+PAD)*Q-.5)); x < Math.min(FW, (xs[i+1][0]+PAD)*Q-.5); x++) m[y*FW+x] = 1; }
  }
  return m;
}
function compare(cs, truth) {                 // overlap after sliding one onto the other, and how far it had to slide (mm)
  const a = raster(cs), b = truth.d.map(v => v > .5 ? 1 : 0), mid = m => { let x = 0, y = 0, n = 0; m.forEach((v, i) => { if (v) { x += i%FW; y += Math.floor(i/FW); n++; } }); return [x/n, y/n]; };
  const A = mid(a), B = mid(b), dx = Math.round(A[0]-B[0]), dy = Math.round(A[1]-B[1]); let same = 0, all = 0;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const p = a[(y+dy)*FW+x+dx] || 0, q = b[y*FW+x]; same += p&q; all += p|q; }
  return { iou:same/all, off:Math.hypot(A[0]-B[0], A[1]-B[1])/Q };
}
const med = a => a.sort((x, y) => x-y)[a.length>>1];
const sampleRaw = pages => { const raw = {}; for (const p of pages) for (const c of PAGES[p].cells) raw[c.id] = Core.strokesToGlyph(Core.sampleStrokes(c.ch, c.v)); return raw; };

if (run('read')) {
  console.log('read');
  const cases = [
    ['slanted, half in shadow', 0, { corners:[[.2,.12],[.82,.05],[.97,.93],[.03,.8]], shadow:.5 }, .32, .12, .8, 119],
    ['upside down', 1, { corners:[[.95,.94],[.07,.9],[.04,.06],[.9,.1]] }, .32, .12, .84, 119],
    ['creased, dim and noisy', 1, { bend:3, dim:.4, noise:.03 }, .32, .12, .8, 110],
    ['blurred felt tip on its side', 0, { w:2400, h:1800, soft:2, corners:[[.9,.06],[.93,.95],[.05,.9],[.1,.05]] }, .7, .15, .84, 119],
    ['pencil', 0, {}, .3, .58, .72, 119]
  ];
  for (const [name, p, how, pen, tone, want, dots] of cases) {
    const strokes = {}, sheet = Core.drawSheet(p, 9, c => strokes[c.id] = Core.sampleStrokes(c.ch, c.v, pen), tone), r = Core.readPhoto(Core.photograph(sheet, { ...how, seed:p+3 }));
    assert.ok(r.ok, name); assert.equal(r.page, p, name+': which sheet'); assert.ok(r.dots >= dots, `${name}: ${r.dots} dots`);
    assert.deepEqual(r.empty, [], name+': lost characters');
    const got = PAGES[p].cells.map(c => ({ id:c.id, ...compare(r.glyphs[c.id], Core.strokeField(strokes[c.id])) })), iou = med(got.map(g => g.iou)), letters = got.filter(g => /^[a-zA-Z]/.test(g.id)).sort((a, b) => a.iou-b.iou);
    assert.ok(iou > want, `${name}: median overlap ${iou}`); assert.ok(letters[0].iou > .3, `${name}: ${letters[0].id} ${letters[0].iou}`); assert.ok(med(got.map(g => g.off)) < .2, name+': position');
    say(`${name}: ${r.dots}/121 dots, median overlap ${iou.toFixed(2)}, worst letter ${letters[0].id} ${letters[0].iou.toFixed(2)}`);
  }
  const place = [[.08,.07],[.9,.04],[.96,.95],[.05,.92]], blank = Core.photograph(Core.drawSheet(0, 8, c => /[ab]/.test(c.ch) ? Core.sampleStrokes(c.ch, c.v) : null), { w:1500, h:2000, corners:place });
  let r = Core.readPhoto(blank); assert.deepEqual(Object.keys(r.glyphs).sort(), ['a','a.1','b','b.1']); say('empty boxes stay empty');
  const H = Core.homography([[-6,-6],[216,-6],[216,276],[-6,276]], place.map(c => [c[0]*1500, c[1]*2000])), marks = S.marks.map(m => Core.project(H, ...m));
  for (let y = 0; y < 2000; y++) for (let x = 0; x < 1500; x++) if (Math.hypot(x-marks[2][0], y-marks[2][1]) < 60) blank.d[y*1500+x] = .3;
  r = Core.readPhoto(blank); assert.equal(r.ok, false); assert.equal(r.marks, 3);
  r = Core.readPhoto(blank, { corners:marks.map(m => [m[0]+5, m[1]-5]) }); assert.ok(r.ok && r.dots === 121 && r.glyphs['b.1']); say('a hidden corner mark is reported; corners by hand read the sheet');
  const rnd = Core.rng(5), junk = Core.img(900, 700); for (let i = 0; i < junk.d.length; i++) junk.d[i] = rnd(); assert.equal(Core.readPhoto(junk).ok, false); say('noise is not a sheet');
}

const need = 'ÄÖÜäöüßàáâãåæçèéêëìíîïñòóôõøùúûýÿŒœŠšŽžčěřůąęłńśźżğşıİőű“”„‘’‚–—…•°«»¿¡×÷€';
const fonts = () => { const all = sampleRaw([0, 1]); return { full:Core.buildFont(all, {}, { name:'Größe Test' }), one:Core.buildFont(sampleRaw([0]), { a:{ y:90, s:1.2, l:20, r:-10 } }, { weight:30, even:1 }), tiny:Core.buildFont({ a:all.a }, {}) }; };
if (run('font')) {
  console.log('font');
  const F = fonts();
  for (const [name, f] of Object.entries(F)) {
    const b = f.bytes, v = new DataView(b.buffer), T = {}; assert.equal(v.getUint32(0), 0x10000); assert.equal(b.length%4, 0);
    let all = 0; for (let i = 0; i < b.length; i += 4) all = (all+v.getUint32(i))>>>0; assert.equal(all, 0xb1b0afba, name+': checksum of the file');
    let last = '';
    for (let i = 0; i < v.getUint16(4); i++) { const p = 12+16*i, t = String.fromCharCode(...b.subarray(p, p+4)), at = v.getUint32(p+8), n = v.getUint32(p+12); assert.ok(t > last && at%4 === 0 && at+n <= b.length, t); last = t; T[t] = [at, n]; }
    for (const t of ['OS/2','cmap','glyf','head','hhea','hmtx','loca','maxp','name','post']) assert.ok(T[t], t);
    const n = v.getUint16(T.maxp[0]+4); assert.equal(n, f.count); assert.equal(T.loca[1], 4*(n+1)); assert.equal(T.hmtx[1], 4*n);
    for (let i = 0; i < n; i++) assert.ok(v.getUint32(T.loca[0]+4*i) <= v.getUint32(T.loca[0]+4*i+4)); assert.equal(v.getUint32(T.loca[0]+4*n), T.glyf[1]);
    say(`${name}: ${n} glyphs, ${(b.length/1024).toFixed(0)} KB, ${(f.points/n).toFixed(0)} points a glyph`);
  }
  assert.ok(F.full.points/F.full.count < 80, 'outlines stay lean');
  for (const c of need) assert.ok(F.full.chars.includes(c.codePointAt(0)), 'has '+c);
  for (const c of 'äöüéñçšőæ“„–…;') assert.ok(F.one.chars.includes(c.codePointAt(0)), 'built from sheet 1: '+c);
  assert.ok(F.tiny.chars.includes(0xe4)); assert.ok(!F.tiny.chars.includes(0x62));
  const k = F.full.G, w = id => { const x = Core.box(k.get(id).cs); return x; }; assert.ok(Math.abs(w('x').y0) < 40 && Math.abs(w('x').h-Core.XH) < 60, 'x stands on the line at x-height');
  const dir = mkdtempSync(join(tmpdir(), 'htf-')), paths = Object.entries(F).map(([n, f]) => { const p = join(dir, n+'.ttf'); writeFileSync(p, f.bytes); return p; });
  const py = spawnSync(process.env.PYTHON || 'python3', ['-X', 'utf8', '-c', `
import sys,ots
from fontTools.ttLib import TTFont
import uharfbuzz as hb
for p in sys.argv[1:]:
    r=ots.sanitize(p,capture_output=True)
    assert r.returncode==0 and not r.stderr,(p,r.stderr)
    t=TTFont(p,checkChecksums=2,lazy=False)
    for k in t.keys():
        if k!='GlyphOrder': t[k]
    for g in t.getGlyphOrder(): t['glyf'][g].getCoordinates(t['glyf'])
f=hb.Font(hb.Face(hb.Blob.from_file_path(sys.argv[1])))
def sh(s,**k):
    b=hb.Buffer();b.add_str(s);b.guess_segment_properties();hb.shape(f,b,k or None)
    return [f.glyph_to_string(i.codepoint) for i in b.glyph_infos],sum(q.x_advance for q in b.glyph_positions)
assert sh('ll')[0]==['l','l.alt1'],sh('ll')
assert sh('little')[0]==['l','i','t','t.alt1','l.alt1','e'],sh('little')
assert sh('lalbl')[0][::2]==['l','l.alt1','l.alt2'],sh('lalbl')
assert sh('To')[1]<sh('To',kern=False)[1]-30 and sh('AV')[1]<sh('AV',kern=False)[1]-20
assert abs(sh('nn')[1]-sh('nn',kern=False)[1])<30
assert TTFont(sys.argv[1])['name'].getDebugName(1)=='Größe Test'
print('ok')`, ...paths], { encoding:'utf8' });
  if (/No module named/.test(py.stderr)) say('SKIPPED fontTools, OpenType Sanitizer and HarfBuzz: not installed for this Python');
  else { assert.equal(py.stdout.trim(), 'ok', py.stderr); say('fontTools, OpenType Sanitizer and HarfBuzz agree'); }
  const pdf = Buffer.from(Core.sheetPDF('letter')).toString('latin1'), at = +pdf.match(/startxref\n(\d+)/)[1]; assert.equal(pdf.slice(at, at+4), 'xref');
  pdf.slice(at).split('\n').slice(3, 10).forEach((l, i) => assert.ok(pdf.startsWith(`${i+1} 0 obj`, +l.slice(0, 10)), 'pdf object '+(i+1))); say('the PDF\'s cross-reference table is right');
}

if (run('browser')) {
  console.log('browser');
  const { createRequire } = await import('node:module'); let chromium; try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/')('playwright')); }
  const server = createServer((q, r) => { if (q.url.startsWith('/tools/handwriting')) { r.setHeader('content-type', 'text/html'); r.end(html); } else { r.statusCode = 404; r.end(); } }).listen(0), url = `http://localhost:${server.address().port}/tools/handwriting_to_font.html`;
  const browser = await chromium.launch();
  try {
    for (const [name, viewport] of [['desktop', { width:1280, height:900 }], ['phone', { width:390, height:844 }]]) {
      const page = await browser.newPage({ viewport }), errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(url); await page.waitForSelector('h1.hand');
      if (name === 'desktop') {
        const w = await page.evaluate(async bytes => { const f = new FontFace('T', new Uint8Array(bytes)); await f.load(); document.fonts.add(f);
          const m = (t, s = '') => { const e = document.createElement('span'); e.style.cssText = `font:200px T;position:absolute;white-space:pre;${s}`; e.textContent = t; document.body.append(e); const v = e.getBoundingClientRect().width; e.remove(); return v; };
          return { kern:m('To', 'font-kerning:none')-m('To'), alt:Math.abs(m('nn', 'font-feature-settings:"calt" 0;font-kerning:none')-m('nn', 'font-kerning:none')) }; }, [...fonts().full.bytes]);
        assert.ok(w.kern > 5 && w.alt > .5, JSON.stringify(w)); say('Chromium loads the font, kerns To and alternates nn');
      }
      await page.click('#tabScreen'); const pad = page.locator('#pad'); await pad.scrollIntoViewIfNeeded(); const b = await pad.boundingBox(), cols = name === 'phone' ? 2 : 4, z = b.width/cols/S.cw;
      for (const [i, ch] of ['a', 'b'].entries()) for (const s of Core.sampleStrokes(ch)) { const at = p => [b.x+(i*S.cw+p[0])*z, b.y+p[1]*z]; await page.mouse.move(...at(s[0])); await page.mouse.down(); for (let k = 3; k < s.length; k += 3) await page.mouse.move(...at(s[k])); await page.mouse.up(); }
      await page.waitForFunction(() => HTF.font && HTF.font.chars.includes(98)); assert.deepEqual(await page.evaluate(() => Object.keys(HTF.state.raw)), ['a', 'b']);
      const off = await page.evaluate(() => Core.box(HTF.state.raw.a)), truth = Core.box(Core.strokesToGlyph(Core.sampleStrokes('a'))); assert.ok(Math.abs(off.x0-truth.x0) < 80 && Math.abs(off.h-truth.h) < 100, 'written where the pen was');
      await page.reload(); await page.waitForFunction(() => HTF.font); assert.equal(await page.evaluate(() => Object.keys(HTF.state.raw).length), 2);
      await page.fill('#name', 'Zoë 1'); const [d] = await Promise.all([page.waitForEvent('download'), page.click('#save')]); assert.equal(d.suggestedFilename(), 'Zoe1.ttf');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling'); assert.deepEqual(errors, []);
      say(name+': writing, reload and download'); await page.close();
    }
  } finally { await browser.close(); server.close(); }
}
console.log('Handwriting to Font checks passed');
