// Sound comes back after a call, a locked phone or another app (resound.js; its header says how).
//   node test/resound.mjs                  # resound.js by itself, then every page with sound, about a minute
//   node test/resound.mjs snake metronome  # by itself, then the named pages
//   node test/resound.mjs --alone          # only resound.js by itself, a few seconds
//
// An iPhone puts a page's AudioContext into the state "interrupted" when it takes the sound away, and mostly leaves it there until
// the page calls resume(). Before resound.js 115 of the 127 pages a bot got to sound stayed silent for good.
// Promises: (1) a page's own `if (state === 'suspended') resume()` works then, a look or a touch does it for pages without that line,
// also when the call was still going on at the first touch; a clock that stands still in the state "running" is started again; what the
// page suspended stays suspended, with quiet.js as well; of the sounds sent off meanwhile only endless ones and the one of the waking tap
// are heard. (2) every page that makes an AudioContext loads the file, none asks for "interrupted" with === , and none suspends its sound only while it runs. (3) on every page
// whose sound a bot gets going in a few taps, more taps bring it back after an interruption.
// Not promised: that a real iPhone behaves as the stand-in here does, which follows WebKit's bug reports: no browser in a container
// can be interrupted. Pages the bot does not get to sound are counted, not checked. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const names = process.argv.slice(2).filter(a => !a.startsWith('--')), ALONE = process.argv.includes('--alone');
const read = f => readFileSync(join(ROOT, f), 'utf8');
let failed = 0;
const fail = m => { failed++; console.log('FAIL ' + m); };

const pages = ['games', 'tools'].flatMap(k => JSON.parse(read(`data/${k}.json`)))
    .map(e => ({id: e.id, url: e.url.split('?')[0]})).map(e => ({...e, src: read(e.url)})).filter(e => /AudioContext/.test(e.src));
for (const e of pages) {
    if (!/<script[^>]+src="[./]*(related|resound)\.js"/.test(e.src)) fail(`${e.id}: makes an AudioContext and loads neither related.js nor resound.js`);
    if (/state\s*===?\s*['"]interrupted/.test(e.src) && !/['"]suspended/.test(e.src)) fail(`${e.id}: asks for "interrupted", which reads "suspended" with resound.js`);
    if (/state\s*===?\s*['"]running['"]\)\s*[\w.]+\.suspend\(/.test(e.src)) fail(`${e.id}: suspends its sound only if it is running, which it is not during a call (resound.js would wake it)`);
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/blank' || path === '/blank-quiet') return r.writeHead(200, {'content-type': 'text/html'}).end(`<body>${path === '/blank' ? '' : '<script src="/quiet.js"></script>'}<script src="/resound.js"></script>`);
    const f = join(ROOT, path);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, ok));
const base = `http://localhost:${server.address().port}/`;

// The stand-in. __cut() takes the sound of every running context away as WebKit does; __line = false: the call is still going on, resume() is refused.
const stage = () => {
    for (const GL of [WebGLRenderingContext, WebGL2RenderingContext]) for (const f of Object.getOwnPropertyNames(GL.prototype)) if (/^(draw(Arrays|Elements|Range)|clear$)/.test(f)) GL.prototype[f] = () => {};
    const P = BaseAudioContext.prototype, A = AudioContext.prototype, state = Object.getOwnPropertyDescriptor(P, 'state').get, resume = A.resume, suspend = A.suspend, connect = AudioNode.prototype.connect;
    const cut = new Set(), all = new Set(), frozen = new Set();
    let hidden = false;
    window.__line = true; window.__slow = 0;
    Object.defineProperty(P, 'state', {configurable: true, enumerable: true, get() { return frozen.has(this) ? 'running' : cut.has(this) ? 'interrupted' : state.call(this); }});
    A.resume = function () {
        if (cut.has(this) && !window.__line) return Promise.reject(new DOMException('interrupted', 'InvalidStateError'));
        kept.delete(this);
        const go = () => { cut.delete(this); return resume.call(this); };
        return window.__slow ? new Promise(ok => setTimeout(ok, window.__slow)).then(go) : go();
    };
    A.suspend = function () { frozen.delete(this); kept.add(this); return suspend.call(this); };
    AudioNode.prototype.connect = function (to, ...rest) {
        const c = this.context;
        const live = A.isPrototypeOf(c);
        if (live) all.add(c);
        if (live && to instanceof AudioDestinationNode) {
            if (!c.__ear) { c.__ear = c.createAnalyser(); c.__ear.fftSize = 2048; }
            connect.call(this, c.__ear);
        }
        return connect.call(this, to, ...rest);
    };
    window.__cut = async () => { const now = [...all].filter(c => state.call(c) === 'running'); for (const c of now) { cut.add(c); await suspend.call(c); c.dispatchEvent(new Event('statechange')); } return now.length; };
    const kept = new Set();
    window.__give = async c => { cut.delete(c); if (!kept.has(c)) await resume.call(c); };   // the browser ends the interruption itself, but not for a context the page suspended
    window.__silent = () => [...cut].filter(c => !kept.has(c)).length;   // what the page has stopped itself is its own affair
    window.__raw = c => cut.has(c) ? 'interrupted' : state.call(c);
    // running by its own account, and nothing moves until it is suspended and resumed
    window.__freeze = async c => { await suspend.call(c); frozen.add(c); };
    Object.defineProperty(Document.prototype, 'hidden', {get: () => hidden});
    Object.defineProperty(Document.prototype, 'visibilityState', {get: () => hidden ? 'hidden' : 'visible'});
    window.__hide = v => { hidden = v; document.dispatchEvent(new Event('visibilitychange', {bubbles: true})); };
    window.__level = async (c, ms) => { let top = 0; const b = new Float32Array(2048); for (const end = performance.now() + ms; performance.now() < end;) { await new Promise(ok => setTimeout(ok, 15)); if (state.call(c) === 'running') { c.__ear.getFloatTimeDomainData(b); for (const x of b) top = Math.max(top, Math.abs(x)); } } return top; };
};

const browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio']});

const alone = async (path, name, want, act) => {
    const p = await browser.newPage();
    await p.addInitScript(stage);
    await p.goto(base + path);
    await p.evaluate(() => {
        window.rest = ms => new Promise(ok => setTimeout(ok, ms));
        window.made = async () => { const c = new AudioContext(), g = c.createGain(); g.gain.value = 0; g.connect(c.destination); await c.resume(); await rest(60); return c; };
        window.beep = (c, vol, length) => { const o = c.createOscillator(), g = c.createGain(); g.gain.value = vol; o.connect(g).connect(c.destination); o.start(); if (length) o.stop(c.currentTime + length); return o; };
        window.tap = () => document.body.click();
    });
    const got = await p.evaluate(act).catch(e => e.message.split('\n')[0]);
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
    await p.close();
};
await Promise.all([
    alone('blank', 'the page\'s own line', ['suspended', 'running'], async () => {
        const c = await made(); await __cut();
        const was = c.state; if (c.state === 'suspended') c.resume(); await rest(100);
        return [was, __raw(c)];
    }),
    alone('blank', 'a touch, on a page without that line', 'running', async () => { const c = await made(); await __cut(); tap(); await rest(100); return __raw(c); }),
    alone('blank', 'coming back into sight', ['interrupted', 'running'], async () => {
        const c = await made(); __hide(true); await __cut(); tap(); await rest(50);
        const away = __raw(c); __hide(false); await rest(100);
        return [away, __raw(c)];
    }),
    alone('blank', 'a touch while the call goes on, one after it', ['interrupted', 'running'], async () => {
        const c = await made(); await __cut(); __line = false; tap(); await rest(100);
        const during = __raw(c); __line = true; tap(); await rest(100);
        return [during, __raw(c)];
    }),
    alone('blank', 'suspended by the page', ['suspended', 'suspended', 'running'], async () => {
        const c = await made(); await c.suspend(); __hide(true); __hide(false); tap(); await rest(100);
        const muted = __raw(c); await c.resume(); await rest(50); c.suspend(); await __cut(); tap(); await rest(100);
        const again = __raw(c); await c.resume(); await rest(50);
        return [muted, again, __raw(c)];
    }),
    alone('blank', 'a context never started is not started by a touch', 'suspended', async () => {
        const c = new AudioContext(); await c.suspend(); c.createGain().connect(c.destination); tap(); await rest(100); return __raw(c);
    }),
    alone('blank', 'a clock that stands still', true, async () => {
        const c = await made(), t = (await __freeze(c), c.currentTime);
        __hide(true); __hide(false); await rest(700);
        return c.currentTime > t;
    }),
    alone('blank', 'a clock that runs is left alone', 0, async () => {
        const c = await made(); let n = 0; c.addEventListener('statechange', () => n++);
        __hide(true); __hide(false); tap(); await rest(600); return n;
    }),
    alone('blank', 'sound that is computed, not played, is left alone', ['suspended', 24000], async () => {
        const c = new OfflineAudioContext(1, 24000, 24000), o = c.createOscillator(); o.connect(c.destination); o.start();
        tap(); await rest(50);
        const was = c.state; return [was, (await c.startRendering()).length];
    }),
    alone('blank', 'thirty sounds sent off during a call', {burst: false, tap: true, drone: true}, async () => {
        const c = await made(); await __cut(); __line = false;
        for (let i = 0; i < 30; i++) beep(c, .03, .3);
        await rest(600); __line = true; tap();
        const burst = await __level(c, 250) > .01;
        await __cut(); await rest(500); beep(c, .2, .3); if (c.state === 'suspended') c.resume();
        const heard = await __level(c, 200) > .1;
        await rest(300); await __cut(); beep(c, .2); await rest(600); tap();
        return {burst, tap: heard, drone: await __level(c, 200) > .1};
    }),
    alone('blank', 'sounds started right after a resume() that takes 700 ms', [true, true], async () => {
        const sample = c => { const b = c.createBuffer(1, 72000, 24000), s = c.createBufferSource(); b.getChannelData(0).fill(.5); s.buffer = b; s.connect(c.destination); s.start(); };
        const c = await made(); __slow = 700;
        await c.suspend(); c.resume(); sample(c); await rest(500); tap(); await rest(400);
        const mine = await __level(c, 100) > .1;
        const d = await made(); await rest(700); await __cut(); if (d.state === 'suspended') d.resume(); sample(d); await rest(500); tap(); await rest(400);
        return [mine, await __level(d, 100) > .1];
    }),
    alone('blank', 'an alarm set during a call for later', true, async () => {
        const c = await made(); await __cut();
        const o = c.createOscillator(); o.connect(c.destination); o.start(c.currentTime + 1); o.stop(c.currentTime + 3);
        await rest(600); tap(); await rest(1200); return await __level(c, 100) > .1;
    }),
    alone('blank', 'given back by the browser itself', {burst: false, state: 'running'}, async () => {
        const c = await made(); await __cut(); for (let i = 0; i < 30; i++) beep(c, .03, .3);
        await rest(600); await __give(c); await rest(60);   // the page hears of it a moment after the first of them
        return {burst: await __level(c, 250) > .01, state: __raw(c)};
    }),
    alone('blank-quiet', 'interrupted first, hidden after: quiet.js holds it', ['suspended', 'running'], async () => {
        const c = await made(); await __cut(); await rest(50); __hide(true); await rest(50); await __give(c); await rest(50);
        const away = __raw(c); __hide(false); await rest(100); return [away, __raw(c)];
    }),
    alone('blank-quiet', 'together with quiet.js', ['running', 'suspended', 'running'], async () => {
        const c = await made(), off = await made(); await off.suspend();
        __hide(true); await __cut(); await rest(100); __hide(false); await rest(100);
        const a = __raw(c), b = __raw(off);
        await __cut(); __hide(true); await rest(50); __hide(false); await rest(50); tap(); await rest(100);
        return [a, b, __raw(c)];
    }),
]);
console.log('resound.js by itself: ' + (failed ? 'see above' : 'ok'));

const press = () => {
    const e = [...document.querySelectorAll('button,[role=button],a.btn,.btn')].find(e => {
        const r = e.getBoundingClientRect();
        if (r.width < 30 || r.top < 0 || r.bottom > innerHeight) return false;
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return top && e.contains(top) && /^\W*(play|start|begin|new game|tap|continue|let|ok|got it|drive|launch|solo|easy|quick|deal|roll|spin|test)/i.test(e.innerText || '');
    });
    const r = e && e.getBoundingClientRect();
    return r && [r.x + r.width / 2, r.y + r.height / 2];
};
let i = 0, back = 0;
const unheard = [], list = ALONE ? [] : pages.filter(e => !names.length || names.includes(e.id));
const visit = async e => {
    const c = await browser.newContext({viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true});
    try {
        await c.addInitScript(stage);
        const p = await c.newPage();
        p.setDefaultTimeout(15000);
        p.on('dialog', d => d.dismiss().catch(() => {}));
        await p.route(u => u.hostname !== 'localhost', r => r.abort());
        await p.goto(base + e.url, {waitUntil: 'domcontentloaded'});
        await p.waitForTimeout(500);
        let seed = 7;
        const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const poke = async n => { for (let k = 0; k < n; k++) { await p.touchscreen.tap(50 + rnd() * 290, 120 + rnd() * 480); await p.waitForTimeout(90); } };
        for (let k = 0; k < 2; k++) { const at = await p.evaluate(press); if (at) await p.touchscreen.tap(...at); await p.waitForTimeout(300); }
        await poke(8);
        if (!await p.evaluate(() => __cut())) return unheard.push(e.id);
        await poke(6);
        if (await p.evaluate(() => __silent())) fail(`${e.id}: silent for good after an interruption`); else back++;
    } finally { await c.close().catch(() => {}); }
};
await Promise.all(Array.from({length: 12}, async () => {
    while (i < list.length) { const e = list[i++]; await visit(e).catch(() => visit(e)).catch(x => fail(`${e.id}: ${x.message.split('\n')[0]}`)); }
}));
await browser.close();
server.close();
if (list.length) console.log(`${back} of ${list.length} pages with sound sound again; not reached by the bot: ${unheard.length}${names.length ? ' ' + unheard.join(' ') : ''}`);
if (list.length > 100 && back < 100) fail(`the bot got only ${back} pages to sound, too few to mean anything`);
console.log(failed ? `${failed} failed` : 'ok');
process.exit(failed ? 1 : 0);
