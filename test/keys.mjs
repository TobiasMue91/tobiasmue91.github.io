// On a phone the number pad can type what a field takes: a minus, a colon, 5 ft 11 (keys.js, its header says how).
//   node test/keys.mjs [id ...]        about 30 seconds; needs Playwright's Chromium, no server
//
// An iPhone's pad for inputmode="numeric" is ten digits, for "decimal" the digits and one decimal sign, and there is no way to another keyboard.
// Promises: (1) every field in TABLE offers its keys on a touch screen, whole and on the screen, beside the field and not on it, and typing with them and the
// digits alone leads to the value and to what the page makes of it; the field keeps the cursor; (2) no page asks for a number pad in a field whose own example, value or label
// shows a minus, a colon or a slash between digits, without giving the key; (3) with a mouse there is no bar; (4) in a dialog, near an edge, after a scroll and for a field
// that goes away the bar behaves. Not promised: that an iPhone keeps its keyboard up while the bar is tapped; that needs the phone.
import {createServer} from 'node:http';
import {readFileSync, readdirSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
let failed = 0, passed = 0;
const check = (ok, what) => { if (ok) passed++; else { failed++; console.log('FAIL ' + what); } };

// ---------- (2) by the source ----------
// Pages that solve it with a button of their own
const OWN = {random_number_generator: 'a ± beside From and To', temperature_converter: 'a ± beside the number'};
// Fields that show such a sign and need no key for it
const FINE = {};
const only = process.argv.slice(2);
for (const dir of ['games', 'tools']) for (const file of readdirSync(join(ROOT, dir)).filter(f => f.endsWith('.html'))) {
    const src = readFileSync(join(ROOT, dir, file), 'utf8'), id = file.slice(0, -5);
    for (const [tag] of src.matchAll(/<(?:input|textarea)\b[^>]*inputmode=["']?(?:numeric|decimal)[^>]*>/g)) {
        const shown = [...tag.matchAll(/(?:placeholder|value|aria-label|title)="([^"]*)"/g)].map(m => m[1]).join(' ');
        const sign = /\d:\d|\b[hm]+:[ms]{1,2}\b/.test(shown) ? ':' : /(^|\s)[-−]\d/.test(shown) ? '-' : /\d\/\d/.test(shown) ? '/' : '';
        if (sign && !OWN[id] && !FINE[id]) check(new RegExp(`data-keys="[^"]*${sign}`).test(tag), `${dir}/${file}: shows "${shown}", but a phone's number pad has no ${sign}: ${tag.slice(0, 110)}`);
    }
    const loads = src.includes('<script src="../keys.js" defer></script>'), uses = /data-keys=|dataset\.keys/.test(src);
    check(loads === uses, `${dir}/${file}: ${loads ? 'loads keys.js without a field for it' : 'has data-keys but does not load keys.js'}`);
}

// ---------- (1) by touch ----------
// page: [field, what is tapped in turn (a digit or . is the pad's, anything else the bar's), the value then, a check of the page, what to do first]
const file = (input, path, then = '') => async p => {
    await p.setInputFiles(input, join(ROOT, path)); await p.waitForTimeout(900); if (then) await p.evaluate(then);
};
const FILM = 'tools/video_frame_extractor/example.mp4';
const text = sel => `document.querySelector(${JSON.stringify(sel)}).textContent`;
const WINDOW = `document.querySelector('#zWin').click()`;
const TABLE = {
    bmi_calculator: [
        ['#height', '5 ft 1 1', '5ft11', `/5′11″/.test(document.body.innerText)`, `document.querySelector('[name=units][value=us]').click()`],
        ['#weight', '1 1 st 4', '11st4', `/71\\.7 kg/.test(document.body.innerText)`, `document.querySelector('[name=units][value=uk]').click()`],
        ['#age', '9 yr 6', '9yr6', `!/Type an age/.test(document.body.innerText)`]],
    text_shadow_generator: [['#x', '- 8', '-8', `/text-shadow:[^;]*-8px/.test(document.body.innerText.replace(/\\s+/g, ' '))`], ['#y', '8 -', '-8']],
    graphing_calculator: [['#wx1', '2 π', '2π', `(document.querySelector('#winOk').click(), !document.querySelector('#winDlg').open)`, WINDOW], ['#wx0', '3 -', '-3', `true`, WINDOW]],
    css_filter_playground: [['#n-hue-rotate', '- 4 5', '-45', `/hue-rotate\\(-45deg\\)/.test(document.body.innerText + [...document.querySelectorAll('textarea,input')].map(e => e.value).join())`]],
    css_unit_converter: [['#val', '- 1 . 5', '-1.5', `document.querySelector('#val').getAttribute('aria-invalid') !== 'true'`]],
    css_gradient_generator: [['input.num.p', '- 1 0', '-10', `/-10%/.test(document.body.innerText + [...document.querySelectorAll('textarea,input')].map(e => e.value).join())`], ['#angle', '- 9 0', '-90']],
    percentage_calculator: [['[data-f=a]', '- 8 0', '-80', `!document.querySelector('[data-f=a]').matches('[aria-invalid=true]')`]],
    file_renamer: [['#step', '- 1', '-1', `!/\\S/.test(${text('#startErr')})`]],
    invoice_generator: [['[data-f=price]', '- 9 5', '-95', `/[-−]\\D{0,3}95/.test(document.body.innerText)`]],
    number_converter: [['#num', '- 5', '-5', `true`, `document.querySelector('.chip[data-from="10"]').click()`]],
    image_cropper: [['#customRatio', '5 : 7', '5:7', `!/\\S/.test(${text('#ratioErr')})`, file('#fileInput', 'screenshots/screenshot_300.webp', `document.querySelector('[data-k=custom]').click()`)]],
    video_compressor: [['#start', '0 : 0 1', '0:01', `document.querySelector('#start').getAttribute('aria-invalid') !== 'true'`, file('#picker', FILM)]],
    video_to_gif_converter: [['#start', '0 : 0 1', '0:01', `document.querySelector('#start').getAttribute('aria-invalid') === 'false'`, file('input[type=file]', FILM)]],
    video_frame_extractor: [['#where', '0 : 0 1', '0:01', `true`, file('#file', FILM)]],
    time_lapse_creator: [['#from', '0 : 0 1', '0:01', `!/\\S/.test(${text('#trimErr')})`, file('#fileVideo', FILM)], ['#len', '1 : 3 0', '1:30', `!/\\S/.test(${text('#lenErr')})`]],
    pomodoro_timer: [['#len-short', '1 : 3 0', '1:30', `!/\\S/.test(${text('#planmsg')}) || !document.querySelector('#planmsg').classList.contains('err')`]],
    workout_rep_counter: [['#in-rest', '1 : 3 0', '1:30', `!/Enter a time/.test(${text('#h-rest')})`, `document.querySelector('#planBtn').click()`]],
    animal_age_calculator: [['#age', '3 yr 6 mo', '3yr6mo', `/3½|3\\.5|3 years?,? (and )?6 months?/.test(${text('#msg')} + document.body.innerText)`]]
};

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
const PLAY = `<!doctype html><meta name="viewport" content="width=device-width"><style>button{position:fixed;display:none!important}body{margin:0;height:3000px}</style><div id="lid" style="position:fixed;top:0;left:0;right:0;height:90px;z-index:3;background:#ccc;pointer-events:none"></div><script src="/keys.js" defer></script>
<input id="top" inputmode="decimal" data-keys="- : /" style="position:absolute;top:2px;right:2px;width:60px"><input id="mid" inputmode="decimal" data-keys="-" maxlength="4" style="position:absolute;top:400px;left:9px">
<input id="none" inputmode="decimal" style="position:absolute;top:500px"><input id="off" readonly data-keys="-" style="position:absolute;top:560px">
<dialog><input id="in" inputmode="decimal" data-keys=":"></dialog><script>self.outside = 0; for (const t of ['pointerdown', 'mousedown', 'click']) document.addEventListener(t, () => outside++);</script>`;
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(ROOT, path);
    if (path === '/play') return r.writeHead(200, {'content-type': 'text/html'}).end(PLAY);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
const open = async (path, touch = true) => {
    const c = await browser.newContext(touch ? {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true} : {viewport: {width: 1280, height: 800}});
    await c.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    const p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + path, {waitUntil: 'load', timeout: 20000}); await p.waitForTimeout(250);
    return {p, errors, done: () => c.close()};
};
const BAR = `document.getElementById('missing-keys')`;
// Where the bar is: its box, and whether a tap in the middle of each key lands on it
const seen = p => p.evaluate(`(() => { const b = ${BAR}; if (!b) return null; const r = b.getBoundingClientRect(), f = document.activeElement.getBoundingClientRect();
    return {in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, off: r.bottom <= f.top || r.top >= f.bottom || r.right <= f.left || r.left >= f.right, near: Math.max(f.top - r.bottom, r.top - f.bottom, f.left - r.right, r.left - f.right), seen: getComputedStyle(b).visibility !== 'hidden',
        keys: [...b.shadowRoot.querySelectorAll('button')].map(k => { const q = k.getBoundingClientRect(); return {key: k.dataset.key, w: q.width, h: q.height, x: q.x + q.width / 2, y: q.y + q.height / 2, hit: document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2) === b}; })}; })()`);
const tap = async (p, key) => {
    const s = await seen(p), k = s?.keys.find(k => k.key === key);
    if (!k) throw new Error(`no key ${key}`);
    await p.touchscreen.tap(k.x, k.y); await p.waitForTimeout(40);
};

const jobs = Object.entries(TABLE).filter(([id]) => !only.length || only.includes(id)).flatMap(([id, rows]) => rows.map(row => async () => {
    const [sel, taps, want, page, first] = row, name = `${id} ${sel}`, {p, errors, done} = await open(`tools/${id}.html`);
    try {
        if (first) { await (typeof first === 'string' ? p.evaluate(first) : first(p)); await p.waitForTimeout(100); }
        await p.evaluate(s => { const e = document.querySelector(s); for (let x = e; x; x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; e.scrollIntoView({block: 'center'}); }, sel);
        await p.waitForTimeout(80);
        await p.tap(sel, {timeout: 3000});                         // as a visitor does: a field that is not to be seen fails here
        await p.evaluate(s => document.querySelector(s).select(), sel);
        await p.waitForTimeout(80);
        const s = await seen(p);
        check(s && s.in && s.off && s.near < 14, `${name}: the bar is ${s ? 'not beside the field: ' + JSON.stringify({in: s.in, off: s.off, near: s.near}) : 'missing'}`);
        check(s?.keys.every(k => k.hit && k.w >= 44 && k.h >= 44), `${name}: a key is covered or too small`);
        for (const t of taps.split(' ')) { if (/^[\d.]$/.test(t)) await p.keyboard.type(t); else await tap(p, t); }
        const now = await p.evaluate(s => ({value: document.querySelector(s).value, kept: document.activeElement === document.querySelector(s)}), sel);
        check(now.value === want, `${name}: ${taps} gives "${now.value}", not "${want}"`);
        check(now.kept, `${name}: the field lost the cursor`);
        await p.waitForTimeout(250);
        if (page) check(await p.evaluate(page), `${name}: the page does not take ${want}`);
        await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(220);
        check(!await seen(p).catch(() => null), `${name}: the bar stays after the field is left`);
        check(!errors.length, `${name}: ${errors[0]}`);
    } catch (e) { check(false, `${name}: ${e.message.split('\n')[0]}`); }
    await done();
}));

if (!only.length) jobs.push(async () => {
    const {p, done} = await open('play');
    const focus = async s => { await p.evaluate(s => document.querySelector(s).focus(), s); await p.waitForTimeout(60); return seen(p); };
    const value = s => p.evaluate(s => { const e = document.querySelector(s); return [e.value, e.selectionStart, e.selectionEnd].join(); }, s);
    let s = await focus('#top');
    check(s.in && s.off && s.keys.length === 3 && s.keys.every(k => k.hit), 'play: at the top right corner the bar stands below the field, whole');
    await p.evaluate(() => { document.querySelector('#lid').style.pointerEvents = ''; });
    s = await focus('#mid'); check(s.keys.length === 1 && s.in, 'play: the next field brings its own keys');
    await p.keyboard.type('12'); await tap(p, '-'); check(await value('#mid') === '-12,3,3', 'play: ± puts the minus in front and leaves the cursor: ' + await value('#mid'));
    await tap(p, '-'); check(await value('#mid') === '12,2,2', 'play: ± takes it away again');
    await p.evaluate(() => { document.querySelector('#mid').value = '\u221212'; }); await tap(p, '-'); check((await value('#mid')).startsWith('12,'), 'play: a typographic minus is a minus');
    await p.evaluate(() => document.querySelector('#mid').select()); await tap(p, '-'); check(await value('#mid') === '-12,1,3', 'play: with everything marked the digits stay marked behind the sign: ' + await value('#mid'));
    await p.keyboard.type('5'); check(await value('#mid') === '-5,2,2', 'play: and typing replaces them, not the sign');
    check(await p.evaluate('outside') === 0, 'play: the page hears nothing of the taps');
    await p.evaluate(() => { self.heard = []; const e = document.querySelector('#mid'); for (const t of ['input', 'change']) e.addEventListener(t, () => heard.push(t + e.value)); e.blur(); heard.length = 0; e.value = '7'; e.focus(); });
    await p.waitForTimeout(60); await tap(p, '-'); await p.evaluate(() => document.querySelector('#mid').blur()); check(await p.evaluate('heard.join()') === 'input-7,change-7', 'play: a field left after nothing but ± says change once: ' + await p.evaluate('heard.join()'));
    await p.evaluate(() => { heard.length = 0; }); await focus('#mid'); await tap(p, '-'); await p.keyboard.type('1'); await p.evaluate(() => document.querySelector('#mid').blur());
    check((await p.evaluate('heard')).filter(x => /^change/.test(x)).length === 1, 'play: and once after digits, too: ' + await p.evaluate('heard.join()'));
    await focus('#mid'); await p.evaluate(() => scrollTo(0, 370)); await p.waitForTimeout(80); s = await seen(p); check(!s.seen, 'play: under a bar of the page the keys go with their field');
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(80); s = await seen(p); check(s.seen && s.in, 'play: and come back with it');
    await p.evaluate(() => scrollBy(0, 120)); await p.waitForTimeout(80); s = await seen(p); check(s.near < 10, 'play: the bar goes along when the page scrolls');
    check(!await focus('#none') && !await focus('#off'), 'play: no bar without keys or on a field that cannot be written in');
    await p.evaluate(() => document.querySelector('dialog').showModal()); s = await focus('#in'); check(s?.keys[0].hit, 'play: in a dialog the bar can be tapped');
    await tap(p, ':'); check((await value('#in')).startsWith(':'), 'play: and types there');
    await p.evaluate(() => { document.querySelector('#in').dataset.keys = '/'; document.querySelector('#in').dispatchEvent(new Event('keyschange')); }); s = await seen(p); check(s?.keys[0].key === '/', 'play: keyschange brings other keys');
    await p.evaluate(() => document.querySelector('dialog').remove()); await p.waitForTimeout(250); check(!await seen(p), 'play: the bar goes with its field');
    await done();
    const m = await open('play', false); await m.p.evaluate(() => document.querySelector('#mid').focus()); await m.p.waitForTimeout(60);
    check(!await seen(m.p), 'play: with a mouse there is no bar'); await m.done();
});
await Promise.all(Array.from({length: 4}, async () => { for (let j; j = jobs.shift();) await j(); }));
await browser.close(); server.close();
console.log(failed ? `${failed} failed, ${passed} passed` : `ok, ${passed} checks`);
process.exit(failed ? 1 : 0);
