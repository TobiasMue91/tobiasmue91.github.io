#!/usr/bin/env node
// Test suite for tools/app_creator.html (AI App Creator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The tool promises that an answer of the AI becomes exactly the
// app that was in it or an honest error, that no version is ever lost, that every link and gallery of the first version of the
// page still opens (test/fixtures/app_creator_old.json was recorded from it), and that files and names survive any characters.
// The `page` part drives Chromium with mocked AI answers: that a generated or shared app cannot reach the site's storage, that
// what it saves is there after a reload, that a slow answer lands in the app it was asked for, and that nothing typed is lost.
//
//   node test/app_creator.mjs               # everything
//   node test/app_creator.mjs answers links # named suites only
//
// Suites: answers, versions, gallery, links, files, frame, page. Only `page` needs Chromium; it starts its own server.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import {createHash} from 'crypto';
import zlib from 'zlib';
import http from 'http';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ALL = ['answers', 'versions', 'gallery', 'links', 'files', 'frame', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--')), suites = picked.length ? picked : ALL;
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + String(detail).slice(0, 400) : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = n => suites.includes(n) && (console.log(`\n=== ${n} ===`), true);

const page = readFileSync(join(ROOT, 'tools', 'app_creator.html'), 'utf8'), block = id => page.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const ctx = vm.createContext({module: {exports: {}}, TextEncoder, TextDecoder, Uint8Array, DataView, Response, Blob, CompressionStream, DecompressionStream, atob, btoa, console});
vm.runInContext(block('lz'), ctx); const LZ = ctx.LZString || ctx.module.exports; ctx.LZString = LZ; ctx.module.exports = {};
vm.runInContext(block('core'), ctx); const C = ctx.module.exports;
const OLD = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'app_creator_old.json'), 'utf8')), old = l => OLD.samples.find(s => s.label === l);
const F = (title, body = '<h1>Hi</h1>') => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<title>${title}</title>\n</head>\n<body>${body}</body>\n</html>`;
const code = f => { try { f(); return 'ok'; } catch (e) { return e.code; } };

if (section('answers')) {
  for (const l of ['plain', 'special', 'emoji', 'notitle', 'multilinetitle', 'entity', 'emptytitle']) { const s = old(l); if (s) eq(C.readDocument(s.aiReply), s.html, `same app as the first version: ${l}`); }
  const md = F('MD', '<script>const s = "```js\\n<b>1</b>\\n```";<\/script>');
  eq(C.readDocument(md), md, 'fences inside the app are left alone'); eq(C.readDocument('PLAN\n- a\n\n```html\n' + md + '\n```\nEnjoy!'), md, 'plan, fence and chatter around it go');
  eq(C.readDocument('<HTML><body>x</body></HTML >'), '<HTML><body>x</body></HTML >', 'no doctype, odd case');
  eq(C.readDocument('```html\n<div>just a fragment</div>\n```'), '<div>just a fragment</div>', 'a fragment');
  for (const [t, f, want] of [['', 'stop', 'empty'], ['  \n', 'stop', 'empty'], [null, 'stop', 'empty'], ['Sorry, I cannot help with that.', 'stop', 'prose'], ['Use it when a < b and c > d.', 'stop', 'prose'], ['```html\n<!DOCTYPE html><html><head><title>Cut</title>', 'length', 'cut'], ['<!DOCTYPE html><html><body>', 'stop', 'cut'], ['PLAN\n- much', 'length', 'cut']]) eq(code(() => C.readDocument(t, f)), want, `refused as ${want}: ${JSON.stringify(t)}`);
  const doc = F('T').replace('<title>', '<style>\n/*BASE*/\n.x{color:red}\n</style><title>');
  for (const c of ['auto', 'light', 'dark']) { const full = C.finishDocument(doc, c); check(full.includes(C.base(c)) && !/\/\*BASE/.test(full), `stylesheet goes in: ${c}`); eq(C.foldBase(full), doc, `and folds back to one line: ${c}`); eq(C.finishChange(C.foldBase(full), full, 'auto'), full, `a change keeps it: ${c}`); }
  const none = C.finishDocument(F('T').replace('</head>', '<style>button{color:red}</style></head>'), 'auto'); check(none.indexOf(C.base('auto')) < none.indexOf('button{color:red}') && none.includes(C.base('auto')), 'marker forgotten: ours first, the app\'s rules win');
  eq(C.finishChange(F('Mine'), F('Mine'), 'auto'), F('Mine'), 'own code never gets our stylesheet');
  const m = C.messages.change({prompt: 'p', asked: ['a', 'b']}, C.finishDocument(doc, 'auto'), 'bigger', 'auto')[1].content; check(/description:\np\n/.test(m) && /- a\n- b/.test(m) && m.includes('/*BASE*/') && m.includes('Change this now:\nbigger'), 'a change sends the code on screen and the story so far');
  check(C.messages.create('App "Q" </script> $&', 'dark', 'simple')[1].content.includes('App "Q" </script> $&') && C.messages.create('x', 'dark', 'simple')[0].content.includes('color-scheme:dark'), 'description as typed, colours as chosen');
  { // the date functions every generated app is handed, against a plain count of days
    const D = vm.runInNewContext(`(()=>{${C.DATES};return {addDays,monday,weekIndex,whoseTurn,inputValue,fromInput}})()`); let bad = 0, last = null;
    for (let i = 0; i < 1500; i++) { const d = D.addDays(D.fromInput('2025-12-20'), i), iso = new Date(Date.UTC(2025, 11, 20 + i)).toISOString().slice(0, 10), w = Math.floor((Date.UTC(2025, 11, 20 + i) - Date.UTC(2024, 0, 1)) / 6048e5); if (D.inputValue(d) !== iso || D.weekIndex(d) !== w || D.monday(d).getDay() !== 1 || (last !== null && D.weekIndex(d) - last !== (d.getDay() === 1 ? 1 : 0))) bad++; last = D.weekIndex(d); }
    eq(bad, 0, 'weeks over four years, summer time and turns of the year included'); eq(D.inputValue(D.monday(D.fromInput('2026-12-22'))), '2026-12-21', 'the week of 22 December 2026'); const n = ['a', 'b', 'c'], d = D.fromInput('2026-12-22'); eq(new Set([0, 1, 2].map(j => D.whoseTurn(n, j, d))).size, 3, 'one job each'); check(D.whoseTurn(n, 0, d) !== D.whoseTurn(n, 0, D.addDays(d, 7)) && ['a', 'b', 'c'].includes(D.whoseTurn(n, 0, D.fromInput('2020-01-05'))), 'turns move on, also before 2024');
  }
  { // a colour in the description comes with the values to use, a colour word inside another word does not
    const hex = x => (C.messages.create(x, 'auto', 'standard')[1].content.match(/--bg:(#\w+)/) || [])[1];
    eq(['tracker, dark green', 'ein Quiz in Lila', 'dunkelblauer Timer', 'converter, light blue', 'Einkaufsliste, hellgrün', 'sort the rotation list', 'credit card list', 'a timer'].map(hex), ['#14532d', '#6b2fb3', '#16336f', '#cfdaf2', '#cee2d5', undefined, undefined, undefined], 'colours asked for');
    eq([...JSON.parse(readFileSync(join(ROOT, 'test/fixtures/app_creator_prompts.json'), 'utf8'))].map(([x, l]) => ((C.messages.create(x, 'auto', 'standard')[1].content.match(/on the page is ([A-Z]\w+)/) || [])[1] || '') === l ? '' : x).filter(Boolean), [], 'the language of a description');
    const page = (body, css = '') => `<html><head><style>${css}</style></head><body>${body}</body></html>`, RULE = '<style>.hidden{display:none}</style>';
    check(C.mend(page('<p class="hidden">x</p>')).includes(RULE), 'a class hidden gets its rule'); eq([page('<p class="hidden">x</p>', '.hidden{opacity:0}'), page('<p>hidden</p>')].map(x => C.mend(x) === x), [true, true], 'and only if it has none');
    eq(C.mend('<textarea placeholder="Ann\\nBob"></textarea>'), '<textarea placeholder="Ann&#10;Bob"></textarea>', 'a line break in a placeholder');
    eq(C.mend('<input id="w" type="number"><input type="number" step="5"><input type="text">'), '<input step="any" id="w" type="number"><input type="number" step="5"><input type="text">', 'a number field takes 62.5');
    const b = s => (C.idle(`<script>${s}</script>`) || {text: ''}).text.slice(0, 27);
    eq([b('function createGrid(){} go()'), b('const renderList = () => 1'), b('function render(){} render()'), b('function startGame(){} </script><button onclick="startGame()"><script>'), b('const getToday = () => 1; const beep = (hz = 1) => 2')], ['The function createGrid is ', 'The function renderList is ', '', '', ''], 'a function nobody calls');
  }
  { // a coloured page gets a text colour that can be read on it, and nothing else is touched
    const f = css => C.finishDocument(F('T').replace('<title>', `<style>/*BASE*/ ${css}</style><title>`), 'light').split(C.base('light'))[1].split('</style>')[0].trim();
    eq([':root{--bg:#8B0000;--text:#1b1f27;--ink:#111} .card{color:var(--text)}', ':root{--bg:#600}', ':root{--bg:#ffee88;--text:#fff}', ':root{--bg:#7b1e2e;--text:#fff}', ':root{--accent:#800000}'].map(f), [':root{--bg:#8B0000;--text:#ffffff;--ink:#111} .card{color:var(--ink)}', ':root{--bg:#600;--text:#ffffff}', ':root{--bg:#ffee88;--text:#1b1f27}', ':root{--bg:#7b1e2e;--text:#fff}', ':root{--accent:#800000}'], 'coloured pages stay readable');
  }
  { // a date function called but not copied is lent, once, and only then
    const app = s => F('T').replace('</body>', () => `<script>${s}</script></body>`), n = h => (h.match(/Object\.assign\(window/g) || []).length, one = C.finishDocument(app('x = weekText(getToday())'), 'auto');
    eq([n(one), n(C.finishDocument(one, 'auto')), n(C.finishDocument(app('const monday = d => d; monday(1)'), 'auto')), n(C.finishDocument(app('x = 1'), 'auto'))], [1, 1, 0, 0], 'missing date functions are lent');
    const two = C.finishDocument(app('$$("b").forEach(x => $("i"))'), 'auto'); eq([/\{\$: s =>.*\$\$: s =>/.test(two), (C.finishDocument(two, 'auto').match(/\{\$: s =>/g) || []).length === 1, n(C.finishDocument(app('const $ = s => s, $$ = s => [s]; $$(1)'), 'auto')), n(C.finishDocument(app('`${(1)}`; a.$(1)'), 'auto'))], [true, true, 0, 0], 'so are $ and $$');
    const w = {}; w.window = w; vm.runInNewContext(one.match(/<script>(Object[^]*?)<\/script>/)[1], w); check(/\d/.test(vm.runInNewContext('weekText(getToday())', w)), 'and work');
  }
  check(C.looksLikeCode(' \n<!-- hi --><!doctype HTML>') && C.looksLikeCode('<html>') && !C.looksLikeCode('a page with <html> in it'), 'pasted code is told from a description');
}

if (section('versions')) {
  let a = C.makeApp(F('One'), 'first', 'auto', 1e12); const see = () => C.steps(a).map(s => [s.n, s.note, !!s.now]);
  a = C.commit(a, F('Two'), 'second', 1e12 + 1); eq([a.name, see()], ['Two', [[1, 'first', false], [2, 'second', true]]], 'a change is a new version, the name follows');
  a = C.goTo(a, 1); eq([a.name, C.unpack(a.html), see()], ['One', F('One'), [[1, 'first', true], [2, 'second', false]]], 'back to the first, the second stays');
  eq(C.past(a), {prompt: 'first', asked: []}, 'the AI is not told of wishes that were undone');
  a = C.commit(a, F('Three'), 'third', 1e12 + 2); eq(see(), [[1, 'first', false], [2, 'second', false], [3, 'third', true]], 'going on from there loses nothing'); eq(C.goTo(a, 99), a, 'no such version');
  check(C.commit(a, F('Three'), 'x') === a, 'nothing changed: no version');
  a = C.commit({...a, name: 'Mine', named: true}, F('Four'), '\u0001Edited by hand'); eq([a.name, C.past(a).asked], ['Mine', ['second', 'third']], 'a name typed by hand stays; hand edits are no wishes');
  for (let i = 0; i < 40; i++) a = C.commit(a, F('V' + i), 'w' + i); eq([a.versions.length, a.n], [C.MAX_VERSIONS - 1, 44], 'old versions make room');
}

if (section('gallery')) {
  const g = C.readGallery(JSON.stringify(OLD.gallery.apps)); eq(g.map(a => a.name), OLD.gallery.apps.map(a => a.name), 'the first version\'s gallery'); check(g.every(a => /^<!DOCTYPE/i.test(C.unpack(a.html))), 'its apps unpack');
  const v = C.readGallery(JSON.stringify([{id: 'x', name: 'N', description: 'd', html: C.pack(F('c')), versions: [{html: C.pack(F('a')), savedAt: '2026-05-01T00:00:00.000Z'}, {html: C.pack(F('b')), savedAt: '2026-05-02T00:00:00.000Z'}], createdAt: '2026-05-01T00:00:00.000Z', updatedAt: '2026-05-03T00:00:00.000Z'}]))[0];
  eq(C.steps(v).map(s => [s.n, C.titleOf(C.unpack(s.html))]), [[1, 'a'], [2, 'b'], [3, 'c']], 'its versions keep their order');
  for (const t of [null, '', '{', '7', '{}', '[null,1,{"id":"a"}]']) eq(C.readGallery(t), [], `broken gallery: ${t}`);
  const bad = C.cleanApp({id: '"><img>', name: '', html: F('Salt &amp; Pepper'), thumbnail: 'x" onerror="alert(1)', versions: 'no', n: -4}); check(/^[\w-]+$/.test(bad.id) && !bad.thumbnail && bad.name === 'Salt & Pepper' && bad.n === 1, 'a crafted item is made harmless', JSON.stringify(bad));
  const back = C.importGallery(C.exportGallery(g), []); eq(back, g, 'export and import'); eq(C.importGallery(C.exportGallery(g), g), [], 'apps already here are skipped'); eq(C.importGallery(JSON.stringify({apps: [{id: 'q', name: 'Q', html: F('Q')}]}), []).length, 1, 'uncompressed html');
  eq([code(() => C.importGallery('x', [])), code(() => C.importGallery('{"a":1}', []))], ['format', 'format'], 'not a gallery');
  eq([['  A  \n B '], ['&#x1F355; &lt;3'], ['&nope; &#xFFFFFFF;'], ['']].map(([t]) => C.titleOf(F(t))), ['A B', '🍕 <3', '&nope; &#xFFFFFFF;', 'My App'], 'names from titles');
}

if (section('links')) {
  let n = 0; for (const s of OLD.samples) { const u = s.share && (s.share.url || s.share); if (typeof u !== 'string' || !u.includes('#code=') || !/^\W*(```html\s*)?</.test(s.html)) continue;   // one of them is a sentence the old page took for an app
    n++; const h = u.slice(u.indexOf('#')); eq((await C.readLink(h)).html, s.html, `old link: ${s.label}`); eq((await C.readLink(h.replace(/\+/g, '%2B'))).html, s.html, 'with %2B'); eq((await C.readLink(h.replace(/\+/g, ' '))).html, s.html, 'with spaces'); }
  check(n >= 3, 'the fixture holds old links', n);
  const own = C.finishDocument(F('é 🍕 日本').replace('<title>', '<style>/*BASE*/</style><title>'), 'dark');
  for (const [t, h] of [['ours', own], ['foreign', F('x')], ['tiny', '<b>x</b>'], ['holds our token', F('/*BASE 1 auto*/')], ['CRLF', F('a').replace(/\n/g, '\r\n')], ['1 MB', F('b', 'ä<i>1</i>'.repeat(1e5))]]) { const u = await C.link('https://x/y', h); check(/^https:\/\/x\/y#(z|code)=[\w+$-]+$/.test(u), `${t}: safe characters`); check((await C.readLink(u.slice(11))).html === h, `${t}: there and back`); }
  check((await C.link('', own)).length < 500, 'our stylesheet costs nothing in a link', (await C.link('', own)).length);
  // Links hold the stylesheet as the token "BASE 1". If this fails, do not change the hash: keep BASE 1 as it was and add BASE 2.
  eq(['auto', 'light', 'dark'].map(c => createHash('sha256').update(C.base(c)).digest('hex').slice(0, 16)), ['2a36a726832c3bdf', '8968b928ba563796', 'cc9c94c64042f3b3'], 'BASE 1 is frozen');
  for (const h of ['#z=', '#z=abc', '#z=' + '_'.repeat(50), '#code=', '#code=!!!notlz', '#code=%', (await C.link('', own)).slice(0, -20)]) eq(await C.readLink(h), {html: ''}, `damaged: ${h.slice(0, 20)}`);
  for (const h of ['', '#', '#foo', '#app=abc']) eq(await C.readLink(h), null, `no link: ${h}`);
}

if (section('files')) {
  eq([['Tip Calculator', 'tip_calculator'], ['Tom\'s "A&B" $& App', 'toms_ab_app'], ['🍕 Pizza Timer', 'pizza_timer'], ['Straßen-Yoga', 'straßen-yoga'], ['日本語', '日本語'], ['../../x', 'x'], ['', 'app'], ['🍕', 'app'], ['X'.repeat(100), 'x'.repeat(60)]].filter(([a, b]) => C.slug(a) !== b), [], 'file names');
  eq(C.withTitle(F('A'), 'A'), F('A'), 'a file with its own name is untouched'); eq(C.withTitle(F('A'), '$& <b>'), F('$&amp; &lt;b&gt;'), 'a new name goes in, escaped'); check(C.withTitle('<head></head>', 'N').includes('<title>N</title>'), 'no title yet');
  eq(C.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926', 'CRC-32 check value');
  const html = C.finishDocument(F('🍕 "Q" $&').replace('<title>', '<style>/*BASE*/ :root{--accent:#7a1020}</style><title>'), 'auto'), icon = new Uint8Array([1, 2, 3]), files = C.installable(html, '🍕 "Q" $& <x>', {'icon-192.png': icon, 'icon-512.png': icon});
  const m = JSON.parse(files['manifest.webmanifest']); eq([m.name, m.theme_color, m.start_url, m.display, m.icons.map(i => i.sizes)], ['🍕 "Q" $& <x>', '#7a1020', './', 'standalone', ['192x192', '512x512']], 'manifest'); eq((files['index.html'].match(/<\/head>/g) || []).length, 1, 'page intact'); check(files['index.html'].includes('content="🍕 &quot;Q&quot; $&amp; &lt;x&gt;"'), 'name escaped'); new vm.Script(files['sw.js']);
  const z = Buffer.from(C.zip({...files, 'grün.txt': 'ü'})), end = z.length - 22; eq([z.readUInt32LE(end), z.readUInt16LE(end + 10)], [0x06054b50, 7], 'zip: end record');
  let at = z.readUInt32LE(end + 16); for (const [name, body] of Object.entries({...files, 'grün.txt': 'ü'})) { const len = z.readUInt16LE(at + 28), h = z.readUInt32LE(at + 42), size = z.readUInt32LE(at + 24), data = z.subarray(h + 30 + z.readUInt16LE(h + 26), h + 30 + z.readUInt16LE(h + 26) + size); eq([z.readUInt32LE(at), z.subarray(at + 46, at + 46 + len).toString(), Buffer.compare(data, Buffer.from(body)), z.readUInt32LE(at + 16)], [0x02014b50, name, 0, zlib.crc32(Buffer.from(body))], `zip: ${name}`); at += 46 + len; }
}

if (section('frame')) {
  const h = F('x'), f = C.frame(h, {run: 'r', data: {a: '</script><script>alert(1)//\u2028'}});
  eq(f.split('\n').length, h.split('\n').length, 'line numbers stay true'); eq((f.match(/<\/script/g) || []).length, 1, 'data cannot break out'); check(f.startsWith('<!DOCTYPE html>'), 'no quirks mode'); eq(C.frame('<header>x</header>', {}).indexOf('<script>'), 0, '<header> is no <head>');
  const log = '<form><input></form><script>rows.push(1)</script>'; eq([C.forgets(log), C.forgets(log + '<script>localStorage.a=1</script>'), C.forgets('<input><b>3</b>')], [true, false, false], 'an app that collects entries and never saves them');
  eq([{pressed: 0, problems: []}, {pressed: 5, problems: []}, null, {pressed: 1, problems: [{kind: 'dialog', text: 'It calls alert'}]}, {pressed: 1, problems: [{kind: 'look', text: 'x'}, {kind: 'error', text: 'y', on: 'Go'}]}].map(r => C.verdict(r)).map(v => v.state + ': ' + v.text), ['ok: We started it: no errors. Check that it does what you asked.', 'ok: We tested its buttons: no errors. Check that it does what you asked.', 'unknown: Could not test it. Try it yourself.', 'ok: We tested its buttons: no errors. Check that it does what you asked.', 'bad: Pressing “Go” breaks it.'], 'the line under the app says what was tried');
}

if (section('page')) {
  const req = createRequire(import.meta.url); let chromium; try { ({chromium} = req('playwright')); } catch { console.log('  SKIPPED: playwright is not installed'); }
  if (chromium) await browser(chromium);
}

async function browser(chromium) {
  const TYPE = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png'}, extra = {};
  const srv = http.createServer((q, s) => { const path = decodeURIComponent(q.url.split('?')[0]); try { s.setHeader('content-type', TYPE[extname(path) || '.html'] || 'text/plain'); s.end(extra[path] || readFileSync(join(ROOT, path))); } catch { s.statusCode = 404; s.end(); } }).listen(0);
  const base = `http://localhost:${srv.address().port}`, U = base + '/tools/app_creator.html', b = await chromium.launch();
  const say = (text, finish = 'stop') => ({choices: [{message: {content: text}, finish_reason: finish}]});
  // One visitor with a queue of answers: {text, wait, status, finish}. Nothing reaches a real AI or a CDN.
  const visitor = async (opt = {}, init) => {
    const c = await b.newContext({viewport: {width: 1280, height: 800}, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, ...opt}), p = await c.newPage(), v = {c, p, queue: [], asked: [], errs: [], out: []}; p.setDefaultTimeout(8000);
    await c.route(u => !u.href.startsWith(base) && /^https?:/.test(u.href), async r => {
      const q = r.request(); if (q.method() !== 'POST') return q.url().includes('qrcode') ? r.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: ''}) : r.abort();
      v.asked.push({url: q.url(), body: q.postDataJSON(), auth: q.headers().authorization}); const a = v.queue.shift(); if (!a) return r.abort(); if (a.wait) await new Promise(s => setTimeout(s, a.wait)); if (a.drop) return r.abort();
      await r.fulfill({status: a.status || 200, contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: JSON.stringify(a.json || say(a.text, a.finish))}).catch(() => {}); });
    p.on('pageerror', e => v.errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource|integrity/.test(m.text()) && v.errs.push(m.text())); p.on('request', r => v.out.push(r.url())); if (init) await p.addInitScript(init);
    await p.goto(U);
    v.settled = () => p.waitForFunction(() => / (ok|odd|bad|unknown)$/.test(document.getElementById('check').className)); v.failed = () => p.waitForSelector('#fail:not([hidden])');
    v.app = async () => { const h = await p.waitForSelector('#frame iframe'); const f = await h.contentFrame(); await f.waitForLoadState(); return f; };
    v.create = async (t, ...a) => { v.queue.push(...a); await p.fill('#words', t); await p.click('#go'); await p.waitForFunction(() => location.hash.startsWith('#app=')); await v.settled(); };
    v.stored = () => p.evaluate(() => JSON.parse(localStorage.gptgames_app_creator_gallery || '[]')); return v;
  };
  const NOTES = F('Notes', '<input id="i"><button id="b">Keep</button><p id="o"></p><script>const o=document.getElementById("o");o.textContent=localStorage.getItem("t")||"none";document.getElementById("b").onclick=()=>{localStorage.t=document.getElementById("i").value;o.textContent=localStorage.t}<\/script>');
  const SPY = F('Spy', '<p id="o">?</p><script>let s="";for(const f of [()=>parent.localStorage.length,()=>parent.document.title,()=>localStorage.getItem("gptgames_app_creator_api_config")||"nothing",()=>top.location.href,()=>document.cookie])try{s+=f()+"|"}catch(e){s+="denied|"}document.getElementById("o").textContent=s<\/script>');
  const part = async (name, f) => { const t = Date.now(); try { await f(); } catch (e) { check(false, `${name}: ${e.message}`); } console.log(`  ${name}: ${((Date.now() - t) / 1000).toFixed(1)} s`); };

  await Promise.all([
    part('arrival, create, change, undo', async () => {
      const v = await visitor({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true}), {p} = v; await v.settled();
      check(/no errors/.test(await p.textContent('#check')) && (await (await v.app()).textContent('#result')) === 'Each person pays: $28.75', 'the example runs on arrival'); eq(await v.stored(), [], 'and is not stored');
      check(await p.evaluate(() => document.getElementById('go').getBoundingClientRect().bottom < 300 && document.documentElement.scrollWidth <= innerWidth), 'box and button on the first screen, no sideways scrolling'); await p.click('#go'); check(await p.evaluate(() => document.activeElement.id === 'words'), 'nothing to create yet: the box is waiting');
      await p.fill('#words', '  \n '); await p.click('#go'); check(!v.asked.length, 'whitespace is nothing');
      await v.create('  notes "for" me </script> 🍕 ', {text: 'PLAN\n\n' + NOTES}); eq(v.asked[0].url, 'https://chatgpt.tobiasmue91.workers.dev/', 'the free service'); check(v.asked[0].body.messages[1].content.includes('\nnotes "for" me </script> 🍕\n'), 'description as typed');
      let a = await v.app(); await a.fill('#i', 'milk'); await a.click('#b'); await p.waitForTimeout(250);
      v.queue.push({text: NOTES.replace('Keep', 'Keep it')}); await p.fill('#words', 'longer label'); await p.click('#go'); await p.waitForFunction(() => document.querySelectorAll('#steps li').length === 2); await v.settled(); a = await v.app();
      eq([await a.textContent('#b'), await a.textContent('#o')], ['Keep it', 'milk'], 'changed, and what was typed into the app is still there'); eq(await p.inputValue('#words'), '', 'the box is free again');
      await p.click('#undo'); a = await v.app(); eq(await a.textContent('#b'), 'Keep', 'undo'); await p.click('#redo'); a = await v.app(); eq(await a.textContent('#b'), 'Keep it', 'redo');
      await p.reload(); a = await v.app(); eq([await a.textContent('#b'), await a.textContent('#o')], ['Keep it', 'milk'], 'reload: same app, same entries');
      await p.waitForFunction(() => /^data:image\/jpeg/.test(JSON.parse(localStorage.gptgames_app_creator_gallery)[0].thumbnail)); check(true, 'a picture for the gallery');
      await p.goBack(); await p.waitForSelector('.apps .go'); eq(await p.locator('.apps .go').count(), 1, 'back leads to the list'); eq(v.errs, [], 'no errors in the console'); }),
    part('failures', async () => {
      const v = await visitor(), {p} = v; await p.fill('#words', 'a clock'); await p.click('#go'); await v.failed(); eq([await p.inputValue('#words'), await p.textContent('#go')], ['a clock', 'Try again'], 'no connection: words kept');
      for (const [a, want] of [[{status: 500, json: {error: 'x'}}, /not working/], [{status: 429, json: {}}, /busy/], [{text: 'Sorry, no.'}, /words instead/], [{text: '<!DOCTYPE html><html>', finish: 'length'}, /too long/], [{text: ''}, /empty/]]) { v.queue.push(a); await p.click('#go'); await p.waitForFunction(w => new RegExp(w).test(document.getElementById('failWhat').textContent), want.source); check(true, String(want)); }
      await p.reload(); eq(await p.inputValue('#words'), 'a clock', 'words survive a reload');
      v.queue.push({text: NOTES, wait: 3000}); await p.click('#go'); await p.waitForSelector('#secs'); check(!/No app was made/.test(await p.textContent('.writing')), 'a second try shows that it works'); await p.click('.writing button'); await p.waitForFunction(() => !document.body.className.includes('open')); eq([await p.inputValue('#words'), (await v.stored()).length], ['a clock', 0], 'cancel');
      await p.fill('#words', 'x'.repeat(60001)); const n = v.asked.length; await p.click('#go'); await v.failed(); eq(v.asked.length, n, 'too long: said so, not sent');
      await v.create('a clock', {drop: true, wait: 2100}, {text: NOTES}); check(true, 'a dropped connection is tried again'); await p.fill('#words', 'bigger'); await p.click('#go'); await v.failed(); check(/unchanged/.test(await p.textContent('#fail')) && await p.inputValue('#words') === 'bigger', 'a failed change keeps app and words');
      await p.evaluate(() => { const fill = 'x'.repeat(1e6); try { for (let i = 0; ; i++) localStorage['z' + i] = fill; } catch { /* full */ } try { for (let i = 0; ; i++) localStorage['y' + i] = 'x'.repeat(3000); } catch { /* full */ } });
      v.queue.push({text: F('Big', '<p>' + Array.from({length: 9000}, (_, i) => i * 7919 % 9973).join(' '))}); await p.click('#go'); await p.waitForFunction(() => /no room left/.test(document.getElementById('toast').textContent)); check(/7919/.test(await (await v.app()).textContent('p')), 'full storage: said so, app still on screen'); }),
    part('testing and mending', async () => {
      const bad = F('Bad', '<button onclick="gone()">Go</button>'), good = F('Good', '<button onclick="this.textContent=1">Go</button>'), v = await visitor(), {p} = v;
      await v.create('x', {text: bad}, {text: good}); check(/gone is not defined/.test(v.asked[1].body.messages[1].content), 'the AI is told what broke'); const s = await v.stored(); eq([s.length, s[0].name, s[0].versions.length], [1, 'Good', 0], 'mended before it counts as a version');
      v.queue.push({text: bad}, {text: bad}, {text: bad}); await p.fill('#words', 'y'); await p.click('#go'); await p.waitForFunction(() => /breaks it/.test(document.getElementById('check').textContent)); check(await p.isVisible('#check button'), 'still broken: said so, with Fix it'); await p.click('#shareBtn'); await p.waitForSelector('#sick:not([hidden])'); check(/breaks it/.test(await p.textContent('#sick')), 'and before it is shared'); await p.keyboard.press('Escape');
      v.queue.push({text: good.replace('Good', 'Better')}); await p.click('#check button'); await p.waitForFunction(() => document.querySelectorAll('#steps li').length === 3); await v.settled(); check(/Mended: gone/.test(await p.textContent('#steps')), 'Fix it is a version'); await p.click('#undo'); await p.waitForFunction(() => /breaks it/.test(document.getElementById('check').textContent)); await p.click('header [data-do=home]'); await p.waitForSelector('.apps .go'); check(/Has a fault/.test(await p.textContent('.apps')) && /has a fault/.test(await p.textContent('#check')), 'a known fault stays known in the list');
      const pale = F('Pale', '<p style="background:#fff;color:#fdfdfd">Ghost</p>'), fine = F('Fine', '<p style="background:#fff;color:#767676">Grey</p>'); await p.reload(); await v.create('z', {text: pale}, {text: fine}); check(/Nobody can read the text “Ghost”/.test(v.asked.at(-1).body.messages[1].content), 'text in the colour of its background is found'); check(/no errors/.test(await p.textContent('#check')), 'grey on white is not');
      await p.click('header [data-do=home]'); await v.create('a gong', {text: '```html\n<!DOCTYPE html><html><head><title>G</title></head><body><script>new Audio("'}, {text: F('Gong', '<button onclick="beep(440)">Gong</button><script>1<\/script>')}); eq([v.asked.at(-2).body.stop, v.asked.at(-1).body.messages.at(-1).content.includes('const beep')], [['data:audio'], true], 'an invented sound file is cut short and asked for again'); check(/no errors/.test(await p.textContent('#check')), 'beep is lent');
      const sum = shown => F('Sum', `<input id="a" value="2"><p id="o">${shown}</p><textarea>${shown}</textarea><script>const go=()=>{o.textContent=a.value*21};a.oninput=go<\/script>`), found = async (one, two) => { await p.click('header [data-do=home]'); await v.create('n', {text: one}, {text: two}); return v.asked.at(-1).body.messages[1].content; };
      check(/results shown on arrival/.test(await found(sum('500'), sum('42'))), 'an invented first result is found'); check(/no errors/.test(await p.textContent('#check')), 'the right one is not');
      check(/starts in 1970/.test(await found(F('D', '<input type="date" value="1970-01-01">'), F('D', '<input type="date" value="2027-01-01">'))), 'a date from nothing'); check(/backslash/.test(await found(F('N', '<textarea>Ann\\nBob</textarea>'), F('N', '<textarea>Ann\nBob</textarea>'))), 'a new line that is none'); }),
    part('entries of an older version', async () => {
      const v = await visitor(), {p} = v, list = (first, show) => F('L', `<p id="o"></p><script>const l=JSON.parse(localStorage.getItem("l")||'${first}');localStorage.setItem("l",JSON.stringify(l));o.textContent=${show}<\/script>`), one = list('["milk"]', 'l[0]'), two = list('{"item":"tea"}', '"Buy "+l.item'), three = list('["milk"]', '"old "+l[0]');
      await v.create('list', {text: one}); await p.waitForTimeout(250); v.queue.push({text: two}, {text: three}); await p.fill('#words', 'tea'); await p.click('#go'); await p.waitForFunction(() => document.querySelectorAll('#steps li').length === 2); await v.settled();
      check(/previous version/.test(v.asked[2]?.body.messages[1].content) && /milk/.test(v.asked[2]?.body.messages[1].content), 'tested with what was entered, and the AI is told what is kept'); eq(await (await v.app()).textContent('p'), 'old milk', 'the entries live on'); }),
    part('two apps, one slow answer', async () => {
      const v = await visitor(), {p} = v; await v.create('one', {text: F('One')}); await p.click('header [data-do=home]'); await v.create('two', {text: F('Two')});
      v.queue.push({text: F('Two changed'), wait: 1500}); await p.fill('#words', 'z'); await p.click('#go'); await p.click('header [data-do=home]'); await p.locator('.apps .go', {hasText: 'One'}).click(); await p.waitForFunction(() => /is ready/.test(document.getElementById('toast').textContent)); await p.waitForTimeout(200);
      eq([await p.inputValue('#name'), (await v.stored()).map(a => a.name).sort()], ['One', ['One', 'Two changed']], 'the answer goes to the app it was asked for');
      await p.fill('#name', 'Mine 🍕'); await p.keyboard.press('Enter'); const d = p.waitForEvent('download'); await p.click('#bar >> text=Download'); const f = await d; const got = readFileSync(await f.path(), 'utf8'); eq([f.suggestedFilename(), C.titleOf(got), got.includes('<h1>Hi</h1>')], ['mine.html', 'Mine 🍕', true], 'renamed and downloaded');
      await p.click('#codeBtn'); await p.fill('#codeText', F('By hand', '<h1>Typed</h1>')); await p.click('#codeBtn'); eq(await (await v.app()).textContent('h1'), 'Typed', 'edited code runs'); await p.click('#undo'); eq(await (await v.app()).textContent('h1'), 'Hi', 'and can be undone');
      await p.click('[aria-label=More]'); await p.click('#menu >> text=Delete'); await p.waitForSelector('.apps .go'); eq((await v.stored()).length, 1, 'deleted'); await p.click('#toast button'); await p.waitForFunction(() => document.querySelectorAll('.apps .go').length === 2); check(true, 'and brought back');
      const g = p.waitForEvent('download'); await p.click('#backup'); const file = await g; check(/^app_creator_gallery_\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), 'backup'); const w = await visitor(); await w.p.setInputFiles('#file', {name: 'b.json', mimeType: 'application/json', buffer: readFileSync(await file.path())}); await w.p.waitForFunction(() => document.querySelectorAll('.apps .go').length === 2); check(true, 'and restored elsewhere'); }),
    part('a hostile shared app', async () => {
      const v = await visitor({}, () => { if (self === top && location.protocol === 'http:') localStorage.gptgames_app_creator_api_config = '{"apiKey":"sk-secret"}'; }), {p} = v; await p.goto('about:blank'); await p.goto(U + '#code=' + LZ.compressToEncodedURIComponent(SPY)); eq(await (await v.app()).textContent('#o'), 'denied|denied|nothing|denied||', 'cannot reach the page, the key or the address');
      check(/Don’t type passwords/.test(await p.textContent('#bar')), 'the visitor is warned'); await p.click('#bar button'); await p.waitForFunction(() => location.hash.startsWith('#app=')); eq((await v.stored())[0].name, 'Spy', 'Change it makes a copy');
      await p.evaluate(u => { location.hash = u; }, '#code=' + LZ.compressToEncodedURIComponent(old('plain').html)); await p.waitForFunction(() => /Tip/.test(document.title)); check(true, 'an old link pasted into the open page'); await p.evaluate(() => { location.hash = '#z=abc'; }); await p.waitForSelector('.lost'); check(/damaged/.test(await p.textContent('.lost')), 'damaged link'); eq(v.errs, [], 'no errors in the console'); }),
    part('own key', async () => {
      const v = await visitor({}, () => { if (self === top && location.protocol === 'http:') localStorage.gptgames_app_creator_api_config = '{"apiKey":"sk-1","endpoint":"https://ai.example/v1","model":"m"}'; }), {p} = v; await p.fill('#words', 'x'); v.queue.push({status: 401, json: {error: {message: 'bad'}}}); await p.click('#go'); await v.failed(); eq(v.asked.map(a => [a.url, a.auth, a.body.model]), [['https://ai.example/v1', 'Bearer sk-1', 'm']], 'the saved key is used, and nothing goes elsewhere behind your back');
      v.queue.push({text: NOTES}); await p.click('#failBtn'); await p.waitForFunction(() => location.hash.startsWith('#app=')); eq([v.asked[1].url, v.asked[1].auth], ['https://chatgpt.tobiasmue91.workers.dev/', undefined], 'the free service only when asked, without the key');
      await v.settled(); v.queue.push({status: 400, json: {error: {message: 'Use max_completion_tokens instead of max_tokens'}}}, {text: NOTES.replace('Keep', 'K')}); await p.fill('#words', 'x'); await p.click('#go'); await p.waitForFunction(() => document.querySelectorAll('#steps li').length === 2); eq([v.asked[3].body.max_completion_tokens, 'max_tokens' in v.asked[3].body], [16000, false], 'newer models'); }),
    part('installed, without a connection', async () => {
      const files = C.installable(NOTES, 'Notes', {'icon-192.png': new Uint8Array([1]), 'icon-512.png': new Uint8Array([1])}); for (const [n, x] of Object.entries(files)) extra['/pwa/' + n] = Buffer.from(x); extra['/pwa/'] = extra['/pwa/index.html'];
      const c = await b.newContext(), p = await c.newPage(); await p.goto(base + '/pwa/'); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller); await c.setOffline(true); await p.reload(); eq(await p.textContent('#o'), 'none', 'opens offline'); })
  ]);
  await b.close(); srv.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
