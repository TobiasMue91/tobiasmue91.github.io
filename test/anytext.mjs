// A text file from Excel, an old Notepad or another country opens in its own letters on every page that reads text files.
//   node test/anytext.mjs                     # everything, about 20 seconds
//   node test/anytext.mjs text_to_speech      # anytext.js itself and this page
//   SITE=/other/checkout node test/anytext.mjs   # the pages of another checkout, to see them before a change
//
// Promises: (1) anytext() finds the encoding of 25 subtitle samples (subtitles.fixtures.json, checked against Python's codecs) and of short
// lists of names, in an English browser; the few that only a browser in the file's own language gets right are in HOME; (2) UTF-8, also with
// damaged bytes, and what is not text come out as they did without it, and a file that says how it is written is believed; (3) Blobs,
// fetch() and a readAsText() that names its encoding are left alone, onload and onerror still come; (4) every page in PAGES shows "Müller"
// from a Windows-1252 file; (5) a page that calls readAsText() or .text() on a file loads anytext.js or is in OWN with a reason
// (one that decodes the bytes itself is only seen by .claude/skills/free-choice/probes/old_encoding.mjs);
// (6) a CSV these pages save starts with the mark that Excel needs.
// Not promised: a lone word in a rare language, DOS files other than Russian. Needs Playwright's Chromium. No server, no network.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, readdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const HERE = fileURLToPath(new URL('..', import.meta.url)), ROOT = process.env.SITE || HERE;
const only = process.argv.slice(2);
let failed = 0, passed = 0;
const ok = (yes, what) => { yes ? passed++ : failed++; if (!yes) console.log('FAIL ' + what); else if (process.env.VERBOSE) console.log('ok   ' + what); };

// ---------- text -> bytes, by turning the browser's own tables round ----------
const tables = {};
function encode(text, enc) {
    if (enc === 'utf-8') return new Uint8Array(Buffer.from(text));
    if (/^utf-16/.test(enc)) { const b = Buffer.from(text, 'utf16le'); return new Uint8Array(enc === 'utf-16be' ? b.swap16() : b); }
    const map = tables[enc] ||= (() => {
        const m = new Map(), d = new TextDecoder(enc), add = (...b) => { const s = d.decode(new Uint8Array(b)); if ([...s].length === 1 && s !== '\ufffd' && !m.has(s)) m.set(s, b); };
        for (let a = 0; a < 256; a++) add(a);
        if (/jis|euc|big5|gb/.test(enc)) for (let a = 0x81; a < 255; a++) for (let b = 0x40; b < 255; b++) add(a, b);
        return m;
    })();
    return new Uint8Array([...text].flatMap(c => { if (!map.has(c)) throw new Error(`no ${c} in ${enc}`); return map.get(c); }));
}

// ---------- anytext() on its own ----------
const source = readFileSync(join(HERE, 'anytext.js'), 'utf8');
const load = language => { const self = {navigator: {language}}; new Function('self', 'navigator', 'FileReader', 'File', source)(self, self.navigator, class { readAsText() {} }, class {}); return self.anytext; };
const SHORT = {
    'windows-1252': ['Name;Stadt\r\nMüller;Köln\r\nWeiß;Düsseldorf', 'Größe', 'Prénom;Ville\nHélène;Orléans\nFrançois;Besançon', 'cœur', 'Muñoz;Núñez;Ibáñez', 'João;São Paulo', 'Åsa;Örebro\nBjörn;Malmö',
        'rødgrød med fløde', 'città;perché;più', 'Hämäläinen;Jyväskylä', 'Þórður;Akureyri', 'Preis: 5 € – günstig', '“Quoted” – it’s fine', 'ÜBERSICHT ÄRZTE',
        '25 m²', '½ cup, ¼ tsp', '• First item\r\n• Second item', 'Résumé\n• Managed a team', '10 × 20', '5 µF ±5%', 'Nº 5', '§ 5 … ¶', '¥1200;50¢', '© 2004', '20 °C'],
    'windows-1250': ['Imię;Miasto\nPaweł;Łódź\nŚwiętosława;Gdańsk', 'Zażółć gęślą jaźń', 'Jiří;Plzeň\nŽofie;Děčín', 'Árvíztűrő tükörfúrógép', 'Željko;Čakovec', 'Ştefan;Braşov;Galaţi'],
    'windows-1254': ['Şehir;İstanbul\nIşık;Eskişehir', 'Doğan;Çağlar;Gülşen', 'İstanbul;Şişli;Doğan'], 'windows-1257': ['Šiauliai;Panevėžys\nŽemaitė;Kėdainiai', 'Jānis Bērziņš;Ķekava'],
    'windows-1251': ['Имя;Город\nИван;Москва', 'СПИСОК ТОВАРОВ', 'Юрій;Київ\nОлексій;Львів'], 'koi8-r': ['Имя;Город\nИван;Москва'], 'ibm866': ['Имя;Город\nИван;Москва'],
    'windows-1253': ['Όνομα;Πόλη\nΓιώργος;Αθήνα'], 'windows-1255': ['שם;עיר\nדוד;ירושלים'], 'windows-1256': ['الاسم;المدينة\nمحمد;القاهرة'], 'windows-874': ['ชื่อ;เมือง\nสมชาย;กรุงเทพ'],
    'shift_jis': ['名前;都市\nたなか;東京'], 'euc-jp': ['名前;都市\nたなか;東京'], 'euc-kr': ['이름;도시\n김민수;서울'], 'big5': ['姓名;城市\n王小明;臺北\n陳美麗;高雄'],
    'macintosh': ['Name;Stadt\rMüller;Köln', 'Prénom;Ville\rHélène;Orléans'],
    'utf-8': ['Müller', 'Имя', '👨‍👩‍👧', 'plain'], 'utf-16le': ['Name;Stadt\r\nMüller;Köln'], 'utf-16be': ['Name;Stadt\r\nMüller;Köln'],
};
const HOME = [['pl', 'windows-1250', 'Kraków;Poznań;Rzeszów'], ['hu-HU', 'windows-1250', 'Erdős;Kőszeg;Nyíregyháza']];
const english = load('en-US'), read = (b, f = english) => new TextDecoder(f(b)).decode(b), same = (b, want, what, f) => { const got = read(b, f); ok(got === want, `${what}: ${JSON.stringify(got.slice(0, 60))}`); };
for (const [name, [, text, hex]] of Object.entries(JSON.parse(readFileSync(join(HERE, 'test/subtitles.fixtures.json'))))) same(new Uint8Array(Buffer.from(hex, 'hex')), text, name);
for (const enc in SHORT) for (const t of SHORT[enc]) same(encode(t, enc), t, `${enc} ${JSON.stringify(t.slice(0, 20))}`);
for (const [lang, enc, t] of HOME) same(encode(t, enc), t, `${enc} in a browser set to ${lang}`, load(lang));

const plain = b => new TextDecoder().decode(b), stays = (b, what) => ok(read(b) === plain(b), `${what} comes out as it always did`);
const long = encode('Müller aus Köln trinkt süßen Tee. '.repeat(20), 'utf-8');
stays(new Uint8Array(0), 'an empty file');
stays(long.slice(0, -1).with(100, 0xff), 'UTF-8 with a damaged byte');
stays(encode('Grüße, schöne Straße', 'utf-8').slice(0, 14), 'UTF-8 cut off in the middle of a letter');
const join2 = (...parts) => new Uint8Array(Buffer.concat(parts.map(p => Buffer.from(p))));
stays(join2(encode('Menu café nice day, caf', 'utf-8'), [0xc3]), 'UTF-8 with one accent, cut in the second');
stays(join2(encode('Müller sagt ', 'utf-8'), [0xe5, 0xad]), 'UTF-8 cut off in a Chinese sign');
stays(join2(encode('user=José\n', 'utf-8'), encode('user=José\n', 'windows-1252')), 'a log in two encodings');
stays(join2(encode('Müller\n' + 'x;y\n'.repeat(1e5), 'windows-1252'), encode('Köln, süß, schön', 'utf-8')), 'UTF-8 after one old line far above');
stays(join2(encode('GET /', 'utf-8'), [0xff], encode(' 404', 'utf-8')), 'a stray byte in a log');
stays(new Uint8Array(readFileSync(join(HERE, 'screenshots/screenshot_1.webp'))), 'a picture');
stays(Uint8Array.from({length: 3000}, (_, i) => i * 7919 % 251 + 1), 'noise without a zero');
stays(Uint8Array.from({length: 600}, (_, i) => i % 3 ? 0 : 200), 'numbers in a binary file');
const latin1 = t => new Uint8Array(Buffer.from(t, 'latin1')), late = latin1('x;y\n'.repeat(4e5) + 'Müller;Köln\n');
const t0 = performance.now(); same(late, 'x;y\n'.repeat(4e5) + 'Müller;Köln\n', 'letters that come after 1.6 MB');
const big = latin1('Müller;Köln;Straße 5\n'.repeat(4e5)), t1 = performance.now(); english(big); const took = performance.now() - t1;
ok(took < 1500, `8 MB take ${Math.round(took)} ms`);
for (const [head, enc, word] of [['<meta charset="iso-8859-2">', 'iso-8859-2', 'ść'], ['<meta http-equiv="Content-Type" content="text/html; charset=windows-1251">', 'windows-1251', 'Ж'],
    ['<?xml version="1.0" encoding="ISO-8859-7"?>', 'iso-8859-7', 'ώ'], ['\\usepackage[latin2]{inputenc}', 'iso-8859-2', 'ąś'], ['\\usepackage[ansinew]{inputenc}', 'windows-1252', 'ß']])
    same(encode(head + word, enc), head + word, 'a file that names ' + enc);
same(encode('<meta charset="utf-8">Müller', 'windows-1252'), '<meta charset="utf-8">Müller', 'a file that wrongly says it is UTF-8');

// ---------- the pages ----------
const PLAIN = 'Name;Stadt\r\nMüller;Köln\r\nWeiß;Düsseldorf\r\n';
const field = (selector, name, text = PLAIN) => p => p.setInputFiles(selector, {name, mimeType: 'text/plain', buffer: Buffer.from(encode(text, 'windows-1252'))});
// Stands in for the CodeMirror of two pages, which comes from another host: what the page puts into its editor goes onto the page.
const EDITOR = `(() => { const any = new Proxy(function () {}, {get: (_, k) => k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined
    : k === 'getValue' ? () => '' : k === 'setValue' ? t => document.body.append(t) : any, apply: () => any, construct: () => any}); self.CodeMirror = any; })();`;
const HTML = '<p>Müller <a href="https://example.com/">Köln</a></p>', CODE = '// Müller\nvar a = "Köln";\n';
const PAGES = {
    ai_code_explainer: field('#codefile', 'a.js', CODE),
    app_creator: field('#file', 'app.html', '<!DOCTYPE html><title>Müller</title><p>Köln</p>'),
    barcode_generator: field('#file', 'liste.csv', 'code;name\r\nA-100;Müller\r\nA-101;Köln\r\n'),
    code_minifier: field('#file-input', 'a.js', CODE),
    csv_json_converter: field('#file', 'liste.csv', 'Name;Stadt\r\nMüllerin;Köln\r\n'),
    everything_converter: async p => { const t = await p.evaluate(async bytes => {
        const file = new File([new Uint8Array(bytes)], 'liste.csv', {type: 'text/csv'}), out = await findReachableTargets('text/csv').get('application/json')[0].converter.convert(file, 'text/csv', 'application/json', {});
        return out.text(); }, [...encode(PLAIN.replace(/;/g, ','), 'windows-1252')]); await p.evaluate(t => document.body.append(t), t); },
    flashcard_creator: field('input[type=file]', 'karten.csv', 'Müller;miller\r\nKöln;Cologne\r\n'),
    gptranslator: field('input[type=file]', 'brief.txt'),
    html_link_extractor: field('input[type=file]', 'seite.html', HTML),
    html_table_generator: field('#file', 'liste.csv', 'Name;Stadt\r\nMüller;Köln\r\n'),
    printable_calendar: field('#file', 'geburtstage.csv', 'Name;Datum\r\nMüller;14.03.1961\r\nKöln;02.11.1958\r\n'),
    javascript_obfuscator: field('input[type=file]', 'a.js', CODE),
    json_formatter: field('#pick', 'a.json', '[{"name":"Müller","stadt":"Köln"}]'),
    latex_editor: field('#tex-file', 'a.tex', '\\section{Müller}'),
    letter_frequency_counter: field('input[type=file]', 'a.txt'),
    markdown_converter: field('input[type=file]', 'a.md', '# Müller\n\nKöln\n'),
    online_notepad: field('#file', 'a.txt'),
    online_text_case_converter: field('input[type=file]', 'a.txt'),
    paste_to_markdown: async p => { await p.evaluate(bytes => {
        const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'seite.html', {type: 'text/html'}));
        for (const type of ['dragenter', 'dragover', 'drop']) document.querySelector('#input, textarea, [contenteditable]').dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: d})); }, [...encode(HTML, 'windows-1252')]); },
    paste_to_text: field('#fileInput', 'a.txt'),
    php_code_minifier: field('input[type=file]', 'a.php', '<?php echo "Müller Köln";'),
    reading_time_estimator: field('input[type=file]', 'a.txt'),
    sensitive_data_redactor: field('input[type=file]', 'a.txt'),
    svg_path_editor: field('#open-svg', 'karte.svg', '<svg viewBox="0 0 9 9"><path id="Müller" d="M0 0h9v9z"/><path id="Köln" d="M1 1h2"/></svg>'),
    text_to_speech: field('input[type=file]', 'a.txt', 'Müller aus Köln.'),
};
const OWN = {
    code_diff: 'reads the bytes itself', markdown_table_generator: 'reads the bytes itself',
    favicon_generator: 'an SVG', image_converter: 'an SVG', image_resizer: 'an SVG', invoice_generator: 'its own backup', online_kanban_board: 'JSON boards, always UTF-8', pdf_compressor: 'text inside a PDF',
    paste_to_download: 'a Blob from the clipboard', pixel_art_animator: 'its own project file', todo_list: 'its own backup', virtual_art_gallery: 'its own file', push_mine: 'its own backup',
    bottom_of_the_sea: 'its own save', timberbound: 'its own save',
};
const NOT_FILES = /^(r|res|response|resp)\.text\(\)$/;      // answers of fetch()

for (const kind of ['games', 'tools']) for (const f of readdirSync(join(ROOT, kind)).filter(f => /\.html$/.test(f) && f !== 'index.html')) {
    const id = f.slice(0, -5), html = readFileSync(join(ROOT, kind, f), 'utf8');
    if (only.length && !only.includes(id)) continue;
    const at = html.indexOf('src="../anytext.js"');
    if (at >= 0) { ok(PAGES[id], `${id} loads anytext.js and has an entry in PAGES`); const code = html.search(/<script>|<script id/); ok(code < 0 || at < code || html.slice(0, at).includes('viewport'), `${id} loads it right after its viewport tag`); continue; }
    const reads = (html.match(/\w*\.?readAsText\(|[\w)\]]+\.text\(\)/g) || []).filter(m => !NOT_FILES.test(m));
    ok(!reads.length || OWN[id] || !/type="?file|\.files\b/.test(html), `${id} reads a text file (${reads[0]}) without anytext.js: load it, or name the reason in OWN`);
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/bare') return r.writeHead(200, {'content-type': 'text/html'}).end('<meta charset="utf-8"><body><script src="/anytext.js"></script>');
    const f = join(path === '/anytext.js' ? HERE : ROOT, path);
    if (!f.startsWith(ROOT) && !f.startsWith(HERE) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
async function open(path) {
    const ctx = await browser.newContext({viewport: {width: 1200, height: 900}, acceptDownloads: true, locale: 'en-US'}), page = await ctx.newPage();
    await ctx.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => /codemirror\.min\.js/.test(r.request().url()) ? r.fulfill({contentType: 'text/javascript', body: EDITOR}) : r.abort());
    page.setDefaultTimeout(10000); page.on('dialog', d => d.accept().catch(() => {})); page.wrong = [];
    page.on('pageerror', e => page.wrong.push(e.message));
    await page.goto(base + path, {waitUntil: 'domcontentloaded'});
    return page;
}

const bare = await open('bare');
const got = await bare.evaluate(async bytes => {
    const b = new Uint8Array(bytes), file = new File([b], 'a.csv'), viaReader = (what, enc) => new Promise(go => { const r = new FileReader(); r.onload = () => go(r.result); r.onerror = () => go('error'); r.readAsText(what, enc); });
    return {text: await file.text(), reader: await viaReader(file), blob: await new Blob([b]).text(), blobReader: await viaReader(new Blob([b])), named: await viaReader(file, 'windows-1251'),
        slice: await file.slice(0, 20).text(), mark: await new File([new Uint8Array([0xef, 0xbb, 0xbf, 65])], 'x').text(), response: await new Response(file).text()};
}, [...encode(PLAIN, 'windows-1252')]);
ok(got.text === PLAIN && got.reader === PLAIN, 'file.text() and readAsText(file) agree');
ok([got.blob, got.blobReader, got.slice, got.response].every(t => t.includes('M\ufffdller')), 'Blobs and answers are left alone');
ok(got.named.includes('Mьller'), 'an encoding the page names is used');
ok(got.mark === 'A', 'the mark at the start is not part of the text');
await bare.context().close();

const jobs = Object.keys(PAGES).filter(id => !only.length || only.includes(id)).map(id => async () => {
    const p = await open(`tools/${id}.html`);
    try {
        await p.waitForTimeout(400);
        const seen = () => { const all = r => [...r.querySelectorAll('*')].map(e => (e.shadowRoot ? all(e.shadowRoot) : '') + (typeof e.value === 'string' ? e.value : '') + (e.tagName === 'IFRAME' ? e.srcdoc : '')).join('|') + r.textContent; return all(document.body); };
        const word = id === 'csv_json_converter' ? 'Müllerin' : 'Müller', count = async w => (await p.evaluate(seen)).split(w).length;
        const before = await count(word);
        await PAGES[id](p);
        let after = before; for (let i = 0; i < 20 && after <= before; i++) { await p.waitForTimeout(100); after = await count(word); }
        ok(after > before, `${id} shows ${word} from a Windows-1252 file`); ok(await count('M\ufffdller') === 1, `${id} shows no \ufffd`);
    } catch (e) { ok(false, `${id}: ${e.message.split('\n')[0]}`); }
    await p.context().close();
});
// The way out: Excel takes a CSV without the mark for its old code page.
for (const id of ['paste_table', 'html_link_extractor', 'workout_rep_counter']) if (!only.length || only.includes(id)) jobs.push(async () => {
    const html = readFileSync(join(ROOT, 'tools', id + '.html'), 'utf8'), at = html.search(/new Blob\(\[.{0,60}(C\.csv|convert\(format)|download\(.{0,20}L\.toCSV/);
    ok(at > 0 && /ufeff/.test(html.slice(at, at + 90)), `${id} saves its CSV with the mark`);
});
await Promise.all(Array.from({length: 4}, async () => { for (let j; (j = jobs.shift());) await j(); }));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
