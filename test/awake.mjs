// The screen of a phone stays on while a page works, listens or is read, and goes dark as usual otherwise.
//   node test/awake.mjs                          # awake.js itself and every page that loads it, about a minute
//   node test/awake.mjs video_cutter overtone    # awake.js itself and named pages
//   node test/awake.mjs --online                 # with the pages' libraries from their hosts, so that jobs run to their end (slower)
//
// A phone locks itself after half a minute without a touch; an iPhone then freezes the page. awake.js (its header says how) minds that.
// Promises: (1) every page that opens a camera or microphone, encodes video or reads text from pictures loads awake.js, asks for the lock itself, or
// stands in SHORT with the reason; (2) awake.js holds the lock exactly while its tag says, also after a visit to another app, after a refusal, and
// under Safari's rule that a page must have been touched once; (3) each page holds nothing after it opened and was touched, holds
// the lock while its job runs (started here as a visitor would), and lets go when the job is done, stopped or fails.
// Without --online other hosts keep a page waiting for two seconds and then fail: that is the job, and its bad end.
// Not promised: that a real phone stays on. The lock is a stand-in here. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync, statSync, mkdtempSync, rmSync, truncateSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2), online = args.includes('--online'), names = args.filter(a => a[0] !== '-');
let failed = 0, passed = 0;
const ok = (yes, what) => { if (yes) passed++; else { failed++; console.log('FAIL ' + what); } };

const LONG = /getUserMedia\(|VideoEncoder|ffmpeg-core|FFmpeg\(|new MediaRecorder|esseract/;
const SHORT = {
    watershed: 'films a clip of a few seconds'
};
// How a visitor starts the job of a page; `end`: how they stop it, for what does not end by itself; `reads`: awake from the start;
// `online`: cannot be started without its library. A second job of a page stands in
// a list of its own.
const file = (sel, name) => (p, f) => p.setInputFiles(sel, f[name]);
const press = sel => p => p.click(sel);
const all = (...steps) => async (p, f) => { for (const s of steps) { await s(p, f); await p.waitForTimeout(150); } };
const enabled = sel => p => p.waitForSelector(sel + ':not([disabled])', {timeout: 15000});
const PAGES = {
    'games/scribble_inn': {go: p => p.evaluate(() => partyStart(GAMES.get('fake-artist'), ['Ada', 'Sam', 'Bo'])), end: p => p.evaluate(() => local.quit())},
    'tools/video_compressor': {go: all(file('#picker', 'clip'), enabled('#compress'), press('#compress'))},
    'tools/video_to_gif_converter': {go: all(file('#file', 'clip'), enabled('#create'), press('#create'))},
    'tools/video_cutter': {go: all(file('#file', 'clip'), enabled('#save'), press('#save'))},
    'tools/video_frame_extractor': {go: all(p => p.evaluate(() => { document.querySelector('#batchGo').closest('details').open = true; }), enabled('#batchGo'), press('#batchGo'))},
    'tools/video_thumbnail_extractor': {go: all(file('#fileInput', 'clip'), p => p.waitForFunction(() => [...document.querySelectorAll('video')].some(v => v.duration > 0 && isFinite(v.duration))), p => p.evaluate(() => { document.querySelector('#interval').value = .05; }), enabled('#btnAutoExtract'), press('#btnAutoExtract'))},
    'tools/everything_converter': {go: all(file('#fileInput', 'wav'), enabled('#convertBtn'), press('#convertBtn'))},
    'tools/planet_size_comparison': {go: press('#tour'), end: press('#tour')},
    'tools/music_video_maker': {go: file('#pick', 'wav')},
    'tools/image_to_text_converter': [{go: file('#file', 'png')}, {online: true, go: (p, f) => p.setInputFiles('#file', [f.png, f.png2, f.png3]), end: async p => {
        await p.waitForFunction(() => document.querySelector('#bar').hidden, null, {timeout: 60000}); ok(await held(p) === 1, 'image_to_text_converter: held while the second picture is read');
    }}],
    'tools/image_background_remover': {go: file('#fileInput', 'png')},
    'tools/audio_pitch_shifter': {go: press('#micbtn'), end: press('#micbtn')},
    'tools/audio_normalizer': {go: file('#fileInput', 'wav')},
    'tools/audio_cutter': [{go: file('#pickFile', 'wav')}, {go: all(file('#pickFile', 'wav'), p => p.waitForSelector('#busy', {state: 'hidden'}), p => p.selectOption('#fmt', 'mp3'), enabled('#saveBtn'), press('#saveBtn'))}],
    'tools/pdf_compressor': {go: file('#file', 'pdf')},
    'tools/pdf_to_image_converter': {online: true, go: all(file('#fileInput', 'pdf'), enabled('#dlBtn'), press('#dlBtn'))},
    'tools/pdf_password_unlocker': {go: file('#picker', 'pdf')},
    'tools/image_compressor': {go: (p, f) => p.setInputFiles('#file', [f.png, f.png2, f.png3])},
    'tools/image_noise_reducer': {go: all(p => p.waitForSelector('.view[data-state=done]'), file('#imageInput', 'png'))},
    'tools/image_converter': {go: (p, f) => p.setInputFiles('#fileInput', f.many)},
    'tools/image_to_svg_converter': {go: file('#file', 'png')},
    'tools/jpg_to_pdf': {go: file('#file', 'png')},
    'tools/document_scanner': [{go: file('#file', 'png')}, {go: all(file('#file', 'png'), p => p.waitForTimeout(2500), p => p.click('#done').catch(() => {}), p => p.evaluate(() => document.querySelector('#ocr').click()))}],
    'tools/archive_tool': [{go: file('#fin', 'noise')}, {go: all(press('#tab-open'), file('#oin', 'zip'), enabled('#oall'), press('#oall'))}, {go: all(press('#tab-open'), file('#oin', 'zip'), enabled('#orepack'), press('#orepack'))}],
    'tools/app_creator': {go: all(p => p.fill('#words', 'A stopwatch with laps'), press('#go'))},
    'tools/gptranslator': {go: p => p.fill('#text', 'The ferry leaves at noon. '.repeat(20))},
    'tools/hash_generator': {go: all(press('#tabFile'), file('#fileIn', 'huge'))},
    'tools/zip_extractor': {go: all(file('#file', 'zip'), enabled('#saveall'), press('#saveall'))},
    'tools/sensitive_data_redactor': {go: all(press('#openVisualBtn'), file('#fileInput', 'png'))},
    'tools/metadata_cleaner': {go: file('#file', 'png')},
    'tools/text_to_handwriting': {go: all(p => p.fill('textarea', 'A line of handwriting that goes on. '.repeat(500)), press('#pdf'))},
    'tools/movie_script_generator': {go: all(p => p.fill('input[type=text]:visible', 'The Ferry'), press('#write'))},
    'tools/text_to_speech': {go: press('#playBtn'), end: press('#playBtn')},
    'tools/radial_spectrum_visualizer': {go: all(press('#demoBtn'), enabled('#playBtn'), p => p.evaluate(() => { const b = document.querySelector('#playBtn'); if (!b.classList.contains('playing')) b.click(); })), end: press('#playBtn')},
    'tools/online_video_editor': {go: all(press('#sample'), enabled('#export'), press('#export'), press('dialog[open] button.go'))},
    'tools/online_voice_recorder': {go: press('#recBtn'), end: press('#stopBtn')},
    'tools/online_webcam_filters': {go: press('#startBtn'), end: 'leave'},
    'tools/ascii_camera': {go: press('#camBtn'), end: press('#camBtn')},
    'tools/webcam_test': {go: press('#go'), end: press('#stop')},
    'tools/air_synth': {online: true, go: press('#goCam'), end: 'leave'},
    'tools/overtone': {go: press('#mic'), end: press('#mic')},
    'tools/pocket': {go: all(press('#go'), press('#anyway')), end: press('#stop')},
    'tools/chord_identifier': {go: press('#t-listen'), end: press('#go')},
    'tools/online_qr_code_reader': {go: press('#btnCam'), end: press('#btnCam')},
    'tools/learn_piano': {reads: 10}, 'tools/epub_reader': {reads: 10}, 'tools/recipe_converter': {reads: 15}, 'tools/online_dice_roller': {reads: 10},
    'games/bicycle_ride': {go: all(p => p.waitForFunction(() => window.YR?.mode === 'cover' && YR.loaded, null, {timeout: 60000, polling: 300}), press('#go')), end: p => p.evaluate(() => document.querySelector('#block').click())},
    'games/hummingbird': {go: all(p => p.evaluate(() => { document.querySelector('#voice').click(); }), p => p.waitForTimeout(2000), p => p.evaluate(() => start())), end: press('#pause')},
    'offline/index': {go: press('#all')}
};

const src = u => readFileSync(join(ROOT, u), 'utf8'), TAG = /<script src="\.\.\/awake\.js"([^>]*)><\/script>/;
for (const e of ['games', 'tools'].flatMap(k => JSON.parse(src(`data/${k}.json`)).map(e => ({id: e.id, url: e.url.split('?')[0]})))) {
    if (names.length && !names.includes(e.id) || !existsSync(join(ROOT, e.url))) continue;
    const s = src(e.url), own = /wakeLock/.test(s), tag = TAG.test(s);
    if (LONG.test(s)) ok(own || tag || SHORT[e.id], `${e.id}: works or listens for long, but a phone falls asleep over it: load awake.js, or give the reason in SHORT`);
    ok(!(own && tag), `${e.id}: loads awake.js and asks for the lock itself`);
    if (tag) ok(PAGES[e.url.replace('.html', '')], `${e.id}: loads awake.js and has no line in PAGES`);
    if (tag && /getUserMedia/.test(s)) ok(s.search(TAG) < s.search(/getUserMedia/), `${e.id}: awake.js comes after the page's own scripts`);
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path.startsWith('/own/')) return r.writeHead(200, {'content-type': 'text/html'}).end(own[path.slice(5)]);
    const f = join(ROOT, path);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
const page = (attrs, body = '') => `<!DOCTYPE html><meta name="viewport" content="width=device-width"><script src="/awake.js" ${attrs}></script><body>${body}<button id="b">x</button>`;
const own = {
    work: page('data-while="#busy"', '<div id="card"><p id="busy" hidden>Working</p></div>'),
    read: page('data-minutes="10"'), media: page('data-media')
};
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']});

// The lock as the standard has it: lost when the page is hidden, refused while it is. __l.rule: 'safari' wants one touch first, 'low' refuses all.
const standIn = () => {
    const l = window.__l = {held: 0, asked: 0, got: 0, rule: window.name || '', touched: false, hidden: false, locks: new Set()};
    Object.defineProperty(document, 'hidden', {get: () => l.hidden});
    Object.defineProperty(document, 'visibilityState', {get: () => l.hidden ? 'hidden' : 'visible'});
    l.hide = on => { l.hidden = on; if (on) for (const k of [...l.locks]) k.release(); document.dispatchEvent(new Event('visibilitychange')); };
    Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => {
        l.asked++;
        if (navigator.userActivation.isActive) l.touched = true;
        if (l.hidden || l.rule === 'low' || l.rule === 'safari' && !l.touched) throw new DOMException('Permission was denied', 'NotAllowedError');
        const s = new EventTarget(); s.released = false;
        s.release = async () => { if (s.released) return; s.released = true; l.locks.delete(s); l.held--; s.dispatchEvent(new Event('release')); };
        l.locks.add(s); l.held++; l.got++;
        return s;
    }}});
    // speech and recording must not depend on what this machine has
    if (window.speechSynthesis) {
        const v = [{name: 'Test', lang: 'en-US', default: true, localService: true, voiceURI: 'Test'}];
        speechSynthesis.getVoices = () => v; speechSynthesis.speak = u => setTimeout(() => u.onstart && u.onstart(new Event('start')), 20);
        speechSynthesis.cancel = speechSynthesis.pause = speechSynthesis.resume = () => {};
        Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', {get() { return this._v; }, set(x) { this._v = x; }});
    }
};
const held = p => p.evaluate(() => __l.held);
const until = async (p, want, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await held(p) === want) return true; await p.waitForTimeout(40); } return false; };
const fresh = async () => {
    const c = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true, permissions: ['microphone', 'camera']});
    await c.addInitScript(standIn);
    if (!online) await c.route(u => u.hostname !== 'localhost' && /^http/.test(u.protocol), async r => { await new Promise(go => setTimeout(go, /\.css|fonts\./.test(r.request().url()) ? 0 : 2000)); r.abort().catch(() => {}); });
    return c;
};

async function itself() {
    const c = await fresh(), p = await c.newPage(), bad = [];
    p.on('pageerror', e => bad.push(e.message));
    const show = on => p.evaluate(on => { document.querySelector('#busy').hidden = !on; }, on);
    await p.goto(base + 'own/work');
    ok(await held(p) === 0 && await p.evaluate(() => __l.asked) === 0, 'nothing is asked for before a touch');
    await p.click('#b'); await p.waitForTimeout(100);
    ok(await held(p) === 0 && await p.evaluate(() => __l.got) === 1, 'the first touch asks once and lets go');
    await p.click('#b'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => __l.asked) === 1, 'the second touch asks for nothing');
    await show(true); ok(await until(p, 1, 200), 'the panel is in sight: held');
    await p.evaluate(() => { document.querySelector('#card').style.display = 'none'; }); ok(await until(p, 0, 600), 'its card is put away: let go');
    await p.evaluate(() => { document.querySelector('#card').style.display = ''; }); ok(await until(p, 1, 600), 'and back: held');
    await p.evaluate(() => __l.hide(true)); ok(await held(p) === 0, 'another app: the browser takes it');
    await p.evaluate(() => __l.hide(false)); ok(await until(p, 1, 300), 'back again: held again');
    await p.evaluate(() => __l.hide(true)); await show(false); await p.evaluate(() => __l.hide(false)); await p.waitForTimeout(400);
    ok(await held(p) === 0, 'finished in the meantime: not taken again');
    await p.evaluate(async () => { const b = document.querySelector('#busy'); for (let i = 0; i < 41; i++) { b.hidden = !b.hidden; await new Promise(go => setTimeout(go, 7)); } });
    ok(await until(p, 1, 600), 'flickers and stays: held once'); await show(false); ok(await until(p, 0, 600), 'and let go');

    await p.evaluate(() => { __l.rule = 'low'; __l.asked = 0; }); await show(true); await p.waitForTimeout(2300);
    ok(await held(p) === 0 && await p.evaluate(() => __l.asked) === 1, 'refused: does not go on asking');
    await p.evaluate(() => { __l.rule = ''; }); await p.click('#b'); ok(await until(p, 1, 300), 'the next touch asks again');

    await p.evaluate(() => { window.name = 'safari'; }); await p.goto(base + 'own/work'); await show(true); await p.waitForTimeout(100);
    ok(await held(p) === 0, 'Safari, untouched: refused'); await p.click('#b'); ok(await until(p, 1, 300), 'Safari: held after a touch');
    await p.goto(base + 'own/work'); await p.click('#b'); await p.waitForTimeout(100); await show(true);
    ok(await until(p, 1, 300), 'Safari: a job that begins long after the touch');
    await p.evaluate(() => { window.name = ''; });

    await p.goto(base + 'own/media'); await p.click('#b');
    await p.evaluate(async () => { window.s = await navigator.mediaDevices.getUserMedia({audio: true, video: true}); }); ok(await until(p, 1, 300), 'microphone and camera open: held');
    await p.evaluate(() => s.getAudioTracks()[0].stop()); await p.waitForTimeout(1200); ok(await held(p) === 1, 'the camera alone: still held');
    await p.evaluate(() => s.getVideoTracks()[0].stop()); ok(await until(p, 0, 1500), 'both stopped: let go');

    const q = await c.newPage(); await q.clock.install(); await q.goto(base + 'own/read');
    const later = async s => { await q.clock.runFor(s * 1000); return q.evaluate(() => __l.held); };
    ok(await later(5) === 1, 'reading: held from the start'); ok(await later(9 * 60) === 1, 'nine minutes: held');
    await q.evaluate(() => dispatchEvent(new Event('awake'))); ok(await later(9 * 60) === 1, 'a page turned: the minutes start again');
    ok(await later(90) === 0, 'ten minutes without a touch: let go'); await q.click('#b'); ok(await later(1) === 1, 'touched again: held');

    const none = await browser.newContext(), n = await none.newPage(); n.on('pageerror', e => bad.push(e.message));
    await none.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', {value: undefined}));
    for (const k of Object.keys(own)) { await n.goto(base + 'own/' + k); await n.click('#b'); }
    ok(!bad.length, 'no error, also in a browser without the lock: ' + bad[0]);
    await none.close(); await c.close();
}

// Pictures large enough to take a moment, a sound, a short film, a PDF and a ZIP, made here.
const dir = mkdtempSync(join(tmpdir(), 'awake-')), files = {};
async function fixtures() {
    const p = await (await browser.newContext()).newPage();
    await p.goto(base + 'own/read');
    const made = await p.evaluate(async () => {
        const url = b => new Promise(go => { const r = new FileReader(); r.onload = () => go(r.result.split(',')[1]); r.readAsDataURL(b); });
        const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = 1600; cv.height = 1200;
        const paint = t => { for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${(i * 47 + t * 90) % 360} 70% ${30 + i % 50}%)`; x.fillRect(i * 137 % 1600, i * 211 % 1200, 90, 70); } x.fillStyle = '#fff'; x.fillRect(200, 300, 1200, 300); x.fillStyle = '#000'; x.font = '120px sans-serif'; x.fillText('HELLO 12345', 260, 480); };
        paint(0); const png = await url(await new Promise(go => cv.toBlob(go)));
        cv.width = 320; cv.height = 240; x.scale(.2, .2);
        const rec = new MediaRecorder(cv.captureStream(25), {mimeType: 'video/webm;codecs=vp8'}), parts = []; rec.ondataavailable = e => parts.push(e.data); rec.start();
        for (let i = 0; i < 50; i++) { paint(i / 25); await new Promise(go => setTimeout(go, 40)); }
        await new Promise(go => { rec.onstop = go; rec.stop(); });
        return {png, clip: await url(new Blob(parts))};
    });
    const put = (k, name, body) => { files[k] = join(dir, name); writeFileSync(files[k], body); };
    const png = Buffer.from(made.png, 'base64');
    put('png', 'a.png', png); put('png2', 'b.png', png); put('png3', 'c.png', png); files.many = Array.from({length: 15}, (_, i) => { put('_', `p${i}.png`, png); return files._; }); put('clip', 'clip.webm', Buffer.from(made.clip, 'base64'));
    const noise = randomBytes(4e7); put('noise', 'noise.bin', noise); put('huge', 'huge.bin', ''); truncateSync(files.huge, 8e7);
    const n = 44100 * 20, wav = Buffer.alloc(44 + n * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(88200, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) wav.writeInt16LE(9000 * Math.sin(i / 16) * Math.sin(i / 9000), 44 + i * 2);
    put('wav', 'tone.wav', wav);
    const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>', '<</Length 43>>stream\nBT /F 24 Tf 40 150 Td (Hello, world) Tj ET\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
    let pdf = '%PDF-1.4\n'; const at = objs.map((o, i) => { const a = pdf.length; pdf += `${i + 1} 0 obj${o}endobj\n`; return a; }), x = pdf.length;
    pdf += `xref\n0 6\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
    put('pdf', 'a.pdf', pdf);
    // a ZIP of three stored files
    const T = Array.from({length: 256}, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; return c >>> 0; });
    let crc = -1; for (const b of noise) crc = T[(crc ^ b) & 255] ^ crc >>> 8; crc = ~crc >>> 0;
    const local = [], central = []; let off = 0;
    for (const name of ['a.bin', 'b.bin', 'c.bin']) {
        const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(noise.length, 18); h.writeUInt32LE(noise.length, 22); h.writeUInt16LE(5, 26);
        const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt32LE(crc, 16); d.writeUInt32LE(noise.length, 20); d.writeUInt32LE(noise.length, 24); d.writeUInt16LE(5, 28); d.writeUInt32LE(off, 42);
        local.push(h, Buffer.from(name), noise); central.push(d, Buffer.from(name)); off += 35 + noise.length;
    }
    const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(3, 8); e.writeUInt16LE(3, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
    put('zip', 'a.zip', Buffer.concat([...local, cd, e]));
    await p.context().close();
}

async function visit(key, how) {
    if (how.online && !online) return;
    const c = await fresh(), p = await c.newPage(), id = key.split('/').pop().replace('index', 'offline');
    p.on('dialog', d => d.accept().catch(() => {}));
    try {
        await p.goto(base + key + '.html', {waitUntil: online ? 'load' : 'domcontentloaded', timeout: 30000});
        await p.waitForTimeout(online ? 1500 : 500);
        if (how.reads) { ok(await until(p, 1, 1500), `${id}: awake while it is read`); return; }
        await p.keyboard.press('Shift'); await p.waitForTimeout(300);
        ok(await until(p, 0, 9000), `${id}: holds the screen on with nothing to do`);
        const got = await p.evaluate(() => __l.got);
        await how.go(p, files);
        let was = false; for (const t = Date.now(); !was && Date.now() - t < 9000;) { was = await p.evaluate(n => __l.got > n, got); if (!was) await p.waitForTimeout(60); }
        ok(was, `${id}: the screen may go dark over its job`);
        if (!was) return;
        if (how.end === 'leave') { ok(await held(p) === 1, `${id}: held while it listens`); return; }
        if (how.end) { await p.waitForTimeout(700); ok(await held(p) === 1, `${id}: held until it is stopped`); await how.end(p, files); }
        ok(await until(p, 0, online ? 60000 : 20000), `${id}: goes on holding the screen after its job`);
    } catch (e) { ok(false, `${id}: could not be used (${e.message.split('\n')[0].slice(0, 160)})`); }
    finally { await c.close().catch(() => {}); }
}

try {
    await Promise.all([itself(), fixtures()]);
    const todo = Object.entries(PAGES).flatMap(([k, jobs]) => [jobs].flat().map(j => [k, j])).filter(([k]) => !names.length || names.includes(k.split('/').pop().replace('index', 'offline')));
    await Promise.all(Array.from({length: 4}, async () => { for (let e; e = todo.shift();) await visit(...e); }));
} finally { await browser.close(); server.close(); rmSync(dir, {recursive: true, force: true}); }
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
