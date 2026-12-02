#!/usr/bin/env node
// Test suite for tools/image_placeholder_generator.html (Image Placeholder Generator).
//
// The page promises an image of exactly the size typed, in the format picked, that looks like its preview, from input
// as people paste it, and that links made by the old page still open what they described. The logic lives in the
// page's DOM-free <script id="core"> block, which this suite runs in Node's vm (the page hands the same text to its
// encoding worker). What checks each promise:
//   parse    one side as typed: px, spaces, thousands marks in four styles, decimals rounded and said so, other
//            scripts' digits, zero, negative, junk, empty, above 16,384; a pasted pair split; the size limits
//   color    hex of every length with and without #, CSS names against values from the CSS Color 4 table, rgb()/rgba(),
//            alpha, junk; WCAG contrast against published pairs
//   label    the size label, empty and blank text, the 1,000-character cap
//   layout   auto size with a fake font: every line inside 80 % of the width, the block inside the height, the largest
//            such size (a quarter-pixel more breaks a rule), words never broken while they fit; fixed size wraps and
//            reports overflow; tiny, huge and extreme shapes
//   svg      well-formed, sized, escaped, gradients and alpha as SVG understands them
//   links    every key the old page wrote, its odd values, the inventory's sample links; new links round-trip and
//            leave defaults out; saved settings sanitised
//   page     (Chromium, needs `npx http-server -p 8099`) on a phone: the example on arrival, typing and pasting, errors
//            by their field, every format downloaded and decoded at the right size, SVG and PNG agreeing pixel for
//            pixel away from the text, @2x, an old link, reload, undo, no console errors, no request leaving the site
//
//   npm run test:placeholder                       # or: node test/image_placeholder_generator.mjs
//   node test/image_placeholder_generator.mjs parse layout   # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['parse', 'color', 'label', 'layout', 'svg', 'links', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const URL_BASE = 'http://localhost:8099/tools/image_placeholder_generator.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v);
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);

const html = readFileSync(join(ROOT, 'tools', 'image_placeholder_generator.html'), 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {URLSearchParams};
vm.createContext(ctx);
vm.runInContext(src, ctx);
const C = ctx.IPG;

// ---------------------------------------------------------------------------------------------------------------------
function parse() {
  const ok = (s, n, what) => { const r = C.parseDim(s); check(r.ok && r.value === n, what || `parseDim ${J(s)} = ${n}`, J(r)); };
  const no = (s, re, what) => { const r = C.parseDim(s, 'width'); check(!r.ok && (!re || re.test(r.error)), what || `parseDim ${J(s)} refused`, J(r)); };
  ok('1200', 1200); ok(' 1200 ', 1200); ok('1200px', 1200); ok('1200 px', 1200); ok('1200PX', 1200); ok('1200 pixels', 1200);
  ok('1,200', 1200); ok('1.200', 1200); ok('1 200', 1200); ok("1'200", 1200); ok('1 200', 1200); ok('1 200', 1200);
  ok('12,000', 12000); ok('16384', 16384); ok('1', 1); ok('007', 7);
  ok('１２００', 1200, 'full-width digits'); ok('١٢٠٠', 1200, 'Arabic-Indic digits'); ok('१२००', 1200, 'Devanagari digits');
  const r = C.parseDim('12.5'); check(r.ok && r.value === 13 && /rounded to 13/.test(r.note), '12.5 rounds to 13 and says so', J(r));
  const r2 = C.parseDim('99,4'); check(r2.ok && r2.value === 99 && r2.note, 'decimal comma rounds', J(r2));
  check(!C.parseDim('1200').note, 'whole number has no note');
  no('', /Enter a width/); no('   '); no('0', /at least 1/); no('0.3', /at least 1/); no('-5', /negative/); no('−5', /negative/);
  no('16385', /16,384/); no('99999999999'); no('abc', /isn't a number/); no('12x'); no('1e3'); no('12q', /“12q”/);
  no('1,2,3'); no('NaN'); no('Infinity');
  // every refusal is a short sentence
  for (const s of ['', '0', '-1', 'abc', '20000']) { const e = C.parseDim(s).error; check(e.length < 80 && !/undefined|NaN/.test(e), `short refusal for ${J(s)}`, e); }

  const pair = (s, w, h) => eq(C.parsePair(s), w ? {w, h} : null, `parsePair ${J(s)}`);
  pair('1920x1080', 1920, 1080); pair('1920 x 1080', 1920, 1080); pair('1920×1080', 1920, 1080); pair('1920 × 1080 px', 1920, 1080);
  pair('1920X1080', 1920, 1080); pair('1920*1080', 1920, 1080); pair('1920 by 1080', 1920, 1080); pair('1920,1080', 1920, 1080);
  pair('1920 1080', 1920, 1080); pair('1920px x 1080px', 1920, 1080); pair('300x250', 300, 250); pair(' 728 × 90 ', 728, 90);
  pair('1,200', null); pair('1200', null); pair('1920x', null); pair('x1080', null); pair('0x100', null); pair('abc', null);
  pair('20000x10', null);

  eq(C.checkSize(16384, 16384, 1).ok, true, '16384² fits');
  eq(C.checkSize(8192, 100, 2).ok, true, '8192 at 2× fits');
  check(!C.checkSize(8193, 100, 2).ok && /16,384/.test(C.checkSize(8193, 100, 2).error), '8193 at 2× refused');
  check(!C.checkSize(6000, 6000, 3).ok, '6000 at 3× refused');
}

// ---------------------------------------------------------------------------------------------------------------------
function color() {
  const ok = (s, hex) => { const r = C.parseColor(s); check(r.ok && r.hex === hex, `parseColor ${J(s)} = ${hex}`, J(r)); };
  const no = s => { const r = C.parseColor(s); check(!r.ok && /hex|colour/i.test(r.error), `parseColor ${J(s)} refused`, J(r)); };
  ok('#e5e7eb', '#e5e7eb'); ok('E5E7EB', '#e5e7eb'); ok(' #E5E7EB ', '#e5e7eb'); ok('#abc', '#aabbcc'); ok('abc', '#aabbcc');
  ok('ff0000', '#ff0000'); ok('#ff000080', '#ff000080'); ok('#f008', '#ff000088'); ok('#ff0000ff', '#ff0000');
  // CSS Color 4 named colours, values from the specification's table
  ok('red', '#ff0000'); ok('Teal', '#008080'); ok('rebeccapurple', '#663399'); ok('cornflowerblue', '#6495ed');
  ok('lightgoldenrodyellow', '#fafad2'); ok('dark slate gray', '#2f4f4f'); ok('grey', '#808080'); ok('papayawhip', '#ffefd5');
  ok('transparent', '#00000000');
  ok('rgb(255, 0, 0)', '#ff0000'); ok('rgb(0 128 255)', '#0080ff'); ok('rgba(0,0,0,0.5)', '#00000080'); ok('rgb(0 0 0 / 50%)', '#00000080');
  no('zzz'); no('#12'); no('#12345'); no('#gggggg'); no('rgb(300,0,0)'); no('rgba(0,0,0,2)'); no('blurple');
  check(!C.parseColor('').ok, 'empty colour refused');
  eq(C.parseColor('#11223344').rgba, [0x11, 0x22, 0x33, 0x44], 'rgba channels');
  // WCAG 2 contrast: black on white is 21, a published mid-grey pair, identical colours 1
  check(Math.abs(C.contrast('#000000', '#ffffff') - 21) < 1e-9, 'contrast black/white = 21');
  check(Math.abs(C.contrast('#777777', '#ffffff') - 4.48) < 0.01, 'contrast #777/#fff ≈ 4.48', C.contrast('#777777', '#ffffff'));
  check(C.contrast('#374151', '#e5e7eb') > 7, 'default colours read well (AAA)', C.contrast('#374151', '#e5e7eb'));
  eq(C.contrast('#123456', '#123456'), 1, 'same colour = 1');
}

// ---------------------------------------------------------------------------------------------------------------------
function label() {
  const base = Object.assign({}, C.DEFAULTS);
  eq(C.labelText(base), '1200\u00a0×\u00a0630', 'empty text shows the size, never split');
  eq(C.labelText({...base, text: '   \n  '}), '1200\u00a0×\u00a0630', 'blank text shows the size');
  eq(C.labelText({...base, w: 1, h: 16384}), '1\u00a0×\u00a016384', 'extreme size');
  eq(C.labelText({...base, text: 'Hero\r\nimage'}), 'Hero\nimage', 'CRLF becomes a line break');
  eq(C.labelText({...base, text: 'Grüße 日本 🎉'}), 'Grüße 日本 🎉', 'non-ASCII kept');
  eq(C.labelText({...base, text: 'x'.repeat(5000)}).length, C.MAX_TEXT, 'text capped');
  eq(C.fileName({...base}), 'placeholder-1200x630.png', 'file name png');
  eq(C.fileName({...base, fmt: 'jpeg'}), 'placeholder-1200x630.jpg', 'file name jpg');
  eq(C.fileName({...base, fmt: 'svg', scale: 2}), 'placeholder-1200x630@2x.svg', 'file name @2x');
  eq(C.fmtBytes(512), '512 B', 'bytes'); eq(C.fmtBytes(1536), '1.5 KB', 'KB'); eq(C.fmtBytes(5 * 1048576), '5.0 MB', 'MB');
}

// ---------------------------------------------------------------------------------------------------------------------
function layout() {
  // a fake font: every character 0.6 em wide, CJK and emoji a whole em
  const measure = (t, px) => Array.from(t).reduce((a, c) => a + (c.codePointAt(0) > 0x2e80 ? 1 : 0.6), 0) * px;
  const ok = (text, W, H) => {
    const L = C.layout(text, W, H, 'auto', measure);
    const block = L.lines.length * L.lineHeight;
    const name = `${J(text.slice(0, 20))} on ${W}×${H}`;
    check(L.lines.every(l => measure(l, L.px) <= W * 0.8 + 1e-9), `${name}: lines inside 80 % width`, J(L));
    check(block <= H * 0.62 + 1e-9, `${name}: block inside the height`, `${block} > ${H * 0.62}`);
    check(L.lines.join('').replace(/\s/g, '') === text.replace(/\s/g, ''), `${name}: no text lost`);
    return L;
  };
  // the size label grows with the image and is the largest that fits
  const a = ok('1200 × 630', 1200, 630), b = ok('300 × 250', 300, 250);
  check(a.px > b.px, 'bigger image, bigger label');
  eq(a.lines, ['1200 × 630'], 'size label on one line');
  const cap = Math.min(630 * 0.32, 1200 * 0.2, Math.sqrt(1200 * 630) * 0.16);
  check(a.px <= cap && a.px > cap - 0.5, 'label at its cap when it fits', `${a.px} vs ${cap}`);
  // maximality: a quarter pixel larger breaks one of the rules
  for (const [t, W, H] of [['Spring sale – up to 50% off everything', 728, 90], ['Hello world', 120, 600], ['日本語のテキスト', 400, 120], ['Hero', 2000, 40]]) {
    const L = ok(t, W, H);
    const px = L.px + 0.25;
    const words = t.split(/\s+/).every(w => measure(w, px) <= W * 0.8);
    const lines = C.wrapAll(t, px, W * 0.8, measure);
    const fits = words && lines.length * px * 1.2 <= H * 0.62;
    const capT = Math.min(H * 0.32, W * 0.2, Math.sqrt(W * H) * 0.16);
    check(!fits || L.px >= capT - 0.25, `${t} on ${W}×${H}: largest size`, `px ${L.px}`);
    check(L.lines.every(l => l.split(' ').every(w => t.includes(w))), `${t}: words kept whole`);
  }
  // the size label stays on one line at every shape
  for (const [W, H] of [[16000, 16000], [16000, 9000], [64, 64], [300, 250], [1080, 1920], [90, 728]]) {
    const L = C.layout(C.labelText({...C.DEFAULTS, w: W, h: H}), W, H, 'auto', measure);
    eq(L.lines.length, 1, `size label one line on ${W}×${H}`);
  }
  // long text wraps on several lines
  const long = ok('The quick brown fox jumps over the lazy dog and keeps on running', 800, 600);
  check(long.lines.length >= 2, 'long text wraps', J(long.lines));
  // explicit line breaks are kept
  eq(ok('Hero\nimage', 800, 600).lines, ['Hero', 'image'], 'line break kept');
  // a word that cannot fit at any reasonable size is broken rather than dropped
  const w = C.layout('Donaudampfschifffahrtsgesellschaft', 40, 400, 'auto', measure);
  check(w.lines.join('') === 'Donaudampfschifffahrtsgesellschaft' && w.px > 0, 'impossible word broken, nothing lost', J(w));
  // tiny and extreme images do not crash and give positive sizes
  for (const [W, H] of [[1, 1], [16384, 1], [1, 16384], [16384, 16384]]) {
    const L = C.layout(`${W} × ${H}`, W, H, 'auto', measure);
    check(L.px > 0 && isFinite(L.px) && L.lines.length >= 1, `${W}×${H} lays out`, J(L));
  }
  // fixed size: used as given, wraps, reports overflow
  const f = C.layout('1200 × 630', 1200, 630, 48, measure);
  eq([f.px, f.lines, f.fits], [48, ['1200 × 630'], true], 'fixed 48 px');
  const g = C.layout('Spring sale up to fifty percent off', 300, 50, 60, measure);
  check(g.px === 60 && !g.fits, 'fixed size too large reports overflow', J(g));
  // no text: a plain image
  const n = C.layout('', 800, 600, 'auto', measure);
  eq(n.lines, [], 'no text, no lines');
  check(!C.svg({...C.DEFAULTS}, 800, 600, n).includes('<text'), 'plain SVG has no text element');
  eq(C.readParams('?notext=1&text=hi'), {text: 'hi', notext: true}, 'notext link');
  eq(C.writeParams({...C.DEFAULTS, notext: true, text: 'hi'}), '?w=1200&h=630&notext=1', 'notext link leaves the text out');
  // baselines centre the block
  const L2 = {px: 100, lineHeight: 120, lines: ['a', 'b']};
  const ys = C.baselines(L2, 600);
  check(Math.abs((ys[0] + ys[1]) / 2 - 36 - 300) < 1e-9, 'block centred on the image', J(ys));
}

// ---------------------------------------------------------------------------------------------------------------------
function svg() {
  const measure = (t, px) => t.length * 0.6 * px;
  const st = {...C.DEFAULTS, text: 'A <b> & "c" ü 🎉'};
  const L = C.layout(C.labelText(st), 1200, 630, 'auto', measure);
  const s = C.svg(st, 1200, 630, L);
  check(s.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">'), 'svg root sized');
  check(s.replace(/<\/tspan><tspan[^>]*>/g, ' ').includes('A &lt;b&gt; &amp; &quot;c&quot; ü 🎉'), 'text escaped', s);
  check(!/<b>/.test(s), 'no injected element');
  check((s.match(/</g) || []).length === (s.match(/>/g) || []).length, 'balanced brackets');
  check(s.includes('fill="#e5e7eb"') && s.includes('fill="#374151"'), 'colours in svg');
  const g = C.svg({...st, style: 'linear', bg1: '#ff000080', bg2: '#0000ff'}, 100, 50, L);
  check(/<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="50">/.test(g), 'linear gradient corner to corner');
  check(g.includes('stop-color="#ff0000" stop-opacity="0.5"'), 'alpha as stop-opacity', g);
  const r = C.svg({...st, style: 'radial'}, 100, 50, L);
  check(/<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="50" cy="25" r="50">/.test(r), 'radial from the centre to half the long side');
  const u = C.svgDataUrl(s);
  check(u.startsWith('data:image/svg+xml,') && !/[<>#"']/.test(u.slice(19)), 'svg data URL safe in CSS url() either quote', u.slice(0, 80));
  check(decodeURIComponent(u.slice(19)) === s, 'data URL decodes back to the same SVG');
}

// ---------------------------------------------------------------------------------------------------------------------
function links() {
  const rp = s => C.readParams(s);
  // what the old page wrote on every redraw, all eight keys
  eq(rp('?w=800&h=600&bg1=%23e5e7eb&bg2=%233b82f6&txt=%23374151&text=&fs=48&gt=solid'),
    {w: 800, h: 600, bg1: '#e5e7eb', bg2: '#3b82f6', fg: '#374151', text: '', size: 48, style: 'solid'}, 'old default link');
  eq(rp('?w=1920&h=1080&bg1=%23ff0000&bg2=%230000ff&txt=%23ffffff&text=Hello+W%C3%B6rld&fs=120&gt=radial'),
    {w: 1920, h: 1080, bg1: '#ff0000', bg2: '#0000ff', fg: '#ffffff', text: 'Hello Wörld', size: 120, style: 'radial'}, 'old radial link');
  eq(rp('?gt=foo'), {}, 'unknown gradient type ignored (old page drew solid)');
  eq(rp('?fs=5').size, 5 < 4 ? 4 : 5, 'small font size kept');
  eq(rp('?fs=abc'), {}, 'junk font size ignored');
  eq(rp('?fs=500').size, 500, 'old range limit lifted');
  eq(rp('?w=0&h=-5'), {}, 'impossible sizes ignored');
  eq(rp('?w=abc&h=12x'), {}, 'junk sizes ignored');
  eq(rp('?w=3000.7&h=1e3'), {w: 3001}, 'decimal size rounded; 1e3 ignored');
  eq(rp('?bg1=zzz&txt=red'), {fg: '#ff0000'}, 'bad colour skipped, name read');
  eq(rp('?bg1=%23abc'), {bg1: '#aabbcc'}, 'short hex');
  eq(rp('?bg1=ff0000'), {bg1: '#ff0000'}, 'hex without # read (old page drew black)');
  eq(rp('?text=Gr%C3%BC%C3%9Fe+%E6%97%A5%E6%9C%AC+%F0%9F%8E%89%F0%9F%91%8D'), {text: 'Grüße 日本 🎉👍'}, 'unicode text');
  eq(rp('?fmt=jpg&scale=2'), {fmt: 'jpeg', scale: 2}, 'new keys');
  eq(rp('?fmt=gif&scale=9'), {}, 'bad new keys skipped');
  eq(rp(''), {}, 'no link');
  // new links: minimal and round-trip
  eq(C.writeParams({...C.DEFAULTS}), '?w=1200&h=630', 'default link is just the size');
  const st = {...C.DEFAULTS, w: 300, h: 250, text: 'Ad & more', bg1: '#ff0000', style: 'linear', bg2: '#0000ff80', fg: '#ffffff', size: 30, fmt: 'webp', scale: 2};
  eq(C.sanitize(C.readParams(C.writeParams(st))), st, 'link round-trips');
  // saved settings
  eq(C.sanitize(null), {...C.DEFAULTS}, 'nothing saved');
  eq(C.sanitize('junk'), {...C.DEFAULTS}, 'junk saved');
  eq(C.sanitize({w: -1, h: 'x', bg1: 'nope', style: 'zig', size: 99999, fmt: 'bmp', scale: 7}), {...C.DEFAULTS}, 'damaged saved fields');
  eq(C.sanitize({w: 10000, h: 10000, scale: 3}).scale, 1, 'saved scale that no longer fits drops to 1×');
}

// ---------------------------------------------------------------------------------------------------------------------
async function page() {
  let chromium;
  try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  skip page: playwright missing'); return; }
  try { await fetch(URL_BASE); } catch (e) { console.log('  skip page: start `npx http-server -p 8099`'); return; }
  const browser = await chromium.launch();
  const ctxB = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write']});
  const p = await ctxB.newPage();
  const errors = [], outside = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('request', r => { const u = r.url(); if (!u.startsWith('http://localhost:8099') && !/^(blob|data):/.test(u)) outside.push(u); });
  const go = async q => { await p.goto(URL_BASE + (q || '')); await p.waitForFunction(() => self.__ipg); await p.waitForTimeout(150); };
  const st = () => p.evaluate(() => self.__ipg.state());
  const download = async () => {
    await p.waitForTimeout(350);
    const [d] = await Promise.all([p.waitForEvent('download', {timeout: 30000}), p.click('#dl')]);
    const buf = readFileSync(await d.path());
    return {name: d.suggestedFilename(), buf};
  };
  const dims = buf => p.evaluate(async b64 => {
    const blob = await (await fetch('data:application/octet-stream;base64,' + b64)).blob();
    try { const bm = await createImageBitmap(blob); return [bm.width, bm.height]; } catch (e) { return null; }
  }, buf.toString('base64'));

  await go();
  await p.evaluate(() => localStorage.clear());
  await go();
  eq([await p.inputValue('#w'), await p.inputValue('#h')], ['1200', '630'], 'arrival: the worked example');
  check(/placeholder-1200x630\.png/.test(await p.textContent('#dlSub')), 'arrival: the file named on the button');
  const box = await p.locator('#dl').boundingBox();
  check(box && box.y + box.height <= 844, 'phone: Download visible without scrolling', J(box));
  const wbox = await p.locator('#w').boundingBox();
  check(wbox && wbox.y + wbox.height <= 844, 'phone: size fields visible without scrolling');

  // typing updates live; paste a pair into one box
  await p.fill('#w', '300'); await p.fill('#h', '250');
  eq([(await st()).w, (await st()).h], [300, 250], 'typed size taken');
  check((await p.textContent('#rlx')).includes('300'), 'ruler follows');
  await p.fill('#w', '1920 × 1080');
  eq([(await st()).w, (await st()).h, await p.inputValue('#w'), await p.inputValue('#h')], [1920, 1080, '1920', '1080'], 'pasted pair split into both boxes');
  // errors by their field, last good settings kept, download blocked
  await p.fill('#h', '12q');
  eq(await p.getAttribute('#h', 'aria-invalid'), 'true', 'bad height marked');
  check(/12q/.test(await p.textContent('#sizeMsg')), 'error names the input', await p.textContent('#sizeMsg'));
  check(await p.isDisabled('#dl'), 'download blocked on bad input');
  const y0 = (await p.locator('#presets').boundingBox()).y;
  await p.fill('#h', '1080');
  check(!(await p.isDisabled('#dl')) && (await p.textContent('#sizeMsg')) === '', 'error clears');
  eq((await p.locator('#presets').boundingBox()).y, y0, 'no layout jump when the error goes');
  await p.fill('#w', '20000');
  check(/16,384/.test(await p.textContent('#sizeMsg')), 'too large explained');
  await p.fill('#w', '12,5');
  eq((await st()).w, 13, 'decimal comma rounded');
  await p.fill('#w', '1920');

  // presets and undo
  await p.click('#presets .chip >> nth=0');
  eq([(await st()).w, (await st()).h], [1200, 630], 'preset taken');
  await p.click('#status button');
  eq([(await st()).w, (await st()).h], [1920, 1080], 'Undo after a preset');
  await p.click('#swap');
  eq([(await st()).w, (await st()).h], [1080, 1920], 'swap');
  await p.locator('body').click({position: {x: 5, y: 5}});
  await p.keyboard.press('Control+z');
  eq([(await st()).w, (await st()).h], [1920, 1080], 'Ctrl+Z undoes the swap');

  // every format, decoded at the right size
  for (const [fmt, label, ext] of [['png', 'PNG', 'png'], ['jpeg', 'JPG', 'jpg'], ['webp', 'WebP', 'webp']]) {
    await p.click(`#fmt button[data-v="${fmt}"]`);
    const d = await download();
    eq(d.name, `placeholder-1920x1080.${ext}`, `${label}: file name`);
    eq(await dims(d.buf), [1920, 1080], `${label}: decoded size`);
    const magic = {png: [0x89, 0x50], jpeg: [0xff, 0xd8], webp: [0x52, 0x49]}[fmt];
    eq([d.buf[0], d.buf[1]], magic, `${label}: real ${label} bytes`);
  }
  await p.click('#fmt button[data-v="svg"]');
  const sv = await download();
  check(sv.name === 'placeholder-1920x1080.svg' && sv.buf.toString().startsWith('<svg') && sv.buf.toString().includes('width="1920"'), 'SVG download');

  // SVG and PNG agree away from the text; gradients too
  await go('?w=400&h=200&gt=linear&bg1=%23ff0000&bg2=%230000ff&text=.');
  const agree = await p.evaluate(async () => {
    const st = self.__ipg.state(), pl = self.__ipg.plan();
    const png = await createImageBitmap(await self.__ipg.getBlob('png'));
    const svgText = IPG.svg(st, pl.W, pl.H, pl.L);
    const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svgText); await img.decode();
    const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d', {willReadFrequently: true});
    const at = (src, px, py) => { x.clearRect(0, 0, 400, 200); x.drawImage(src, 0, 0); return [...x.getImageData(px, py, 1, 1).data]; };
    let worst = 0;
    for (const [px, py] of [[2, 2], [397, 197], [50, 150], [350, 30], [200, 20]]) {
      const a = at(png, px, py), b = at(img, px, py);
      worst = Math.max(worst, ...a.map((v, i) => Math.abs(v - b[i])));
    }
    return {worst, corner: at(png, 0, 0), far: at(png, 399, 199)};
  });
  check(agree.worst <= 3, 'SVG and PNG agree pixel for pixel away from the text', J(agree));
  check(agree.corner[0] > 240 && agree.corner[2] < 15 && agree.far[2] > 240 && agree.far[0] < 15, 'linear gradient runs red to blue corner to corner', J(agree));

  // @2x
  await go('?w=500&h=300&scale=2');
  const d2 = await download();
  check(d2.name === 'placeholder-500x300@2x.png', '@2x name', d2.name);
  eq(await dims(d2.buf), [1000, 600], '@2x doubles the pixels');
  // JPG flattens transparency onto white
  await go('?w=10&h=10&bg1=transparent&fmt=jpg&text=%20');
  const j = await download();
  const white = await p.evaluate(async b64 => {
    const bm = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob());
    const c = new OffscreenCanvas(10, 10).getContext('2d'); c.drawImage(bm, 0, 0); return [...c.getImageData(1, 1, 1, 1).data];
  }, j.buf.toString('base64'));
  check(white.slice(0, 3).every(v => v > 245), 'transparent JPG background becomes white', J(white));

  // an old link opens what it described, and is not rewritten
  await go('?w=800&h=600&bg1=%23ff0000&bg2=%233b82f6&txt=%23ffffff&text=Old+link&fs=48&gt=solid');
  const s1 = await st();
  eq([s1.w, s1.h, s1.bg1, s1.fg, s1.text, s1.size, s1.style], [800, 600, '#ff0000', '#ffffff', 'Old link', 48, 'solid'], 'old link opened');
  check(p.url().includes('text=Old+link'), 'URL left as it came');
  // reload without a link brings back the last settings; a link ignores them
  await go();
  eq((await st()).text, 'Old link', 'last settings come back');
  await go('?w=640&h=480');
  eq([(await st()).text, (await st()).bg1], ['', '#e5e7eb'], 'a link starts from the defaults, not from saved settings');

  // copy link and data URL
  await p.click('#cpLink');
  const link = await p.evaluate(() => navigator.clipboard.readText());
  eq(link, URL_BASE + '?w=640&h=480', 'copied link');
  await p.click('#cpData');
  await p.waitForTimeout(400);
  check((await p.evaluate(() => navigator.clipboard.readText())).startsWith('data:image/png;base64,iVBOR'), 'copied PNG data URL');

  // dark mode renders, nothing broke, nothing left the site
  await p.emulateMedia({colorScheme: 'dark'});
  await go();
  eq(errors, [], 'no console errors');
  eq(outside, [], 'no request leaves the site');
  await browser.close();
}

const RUN = {parse, color, label, layout, svg, links, page};
for (const s of suites) {
  if (!RUN[s]) { console.log(`unknown suite ${s}`); process.exitCode = 2; continue; }
  const before = failures;
  await RUN[s]();
  console.log(`${failures === before ? 'ok  ' : 'FAIL'} ${s}`);
}
console.log(`\n${passes} passed, ${failures} failed`);
if (failures) process.exitCode = 1;
