// A game nobody is looking at is silent: background tab, locked phone, another app in front.
//   node test/quiet.mjs                  # every game with sound, about a minute
//   node test/quiet.mjs jump moorhuhn    # named games only, with their levels
//
// A hidden page draws no frames but its audio clock runs on, so a game that only pauses itself leaves its wind, engine
// or music on. quiet.js (its header says how) stops the clock; a page may do the same with its own ctx.suspend().
// Promises: (1) quiet.js stops and restarts what was playing, leaves alone what was off, and holds when the tab is hidden
// again at once; (2) every game with a looping source has quiet.js or a suspend(); (3) no game whose sound a bot
// gets going in a few clicks goes on sounding once hidden, and with quiet.js every audio clock is back on return.
// Not promised: sounds the bot does not reach (it only presses start), and single sounds after hiding, such as a
// computer opponent's move. Hidden is simulated: headless Chromium has no background tabs, so document.hidden, its event and
// the stopped frames are faked while sound and timers are real. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const names = process.argv.slice(2);
const read = f => readFileSync(join(ROOT, f), 'utf8');
const games = JSON.parse(read('data/games.json')).filter(e => !names.length || names.includes(e.id))
    .map(e => ({id: e.id, url: e.url, src: read(e.url)})).filter(g => /AudioContext/.test(g.src));
let failed = 0;
const fail = m => { failed++; console.log('FAIL ' + m); };

const LOOP = /\.loop\s*=\s*(true|!0)/, OWN = /\.suspend\(/, SHARED = /<script src="\.\.\/quiet\.js"><\/script>/;
for (const g of games) if (LOOP.test(g.src) && !OWN.test(g.src) && !SHARED.test(g.src)) fail(`${g.id}: a looping sound, and nothing stops it when the page is hidden`);

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path === '/blank') { r.writeHead(200, {'content-type': 'text/html'}).end('<script src="/quiet.js"></script>'); return; }
    const f = join(ROOT, path);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, ok));
const base = `http://localhost:${server.address().port}/`;

const stage = () => {
    const ctxs = [], waiting = [], connect = AudioNode.prototype.connect, raf = requestAnimationFrame.bind(window);
    let hidden = false;
    // This suite only listens, and without a graphics card one 3D game holds up all the others.
    for (const GL of [WebGLRenderingContext, WebGL2RenderingContext]) for (const f of Object.getOwnPropertyNames(GL.prototype)) if (/^(draw(Arrays|Elements|Range)|clear$)/.test(f)) GL.prototype[f] = () => {};
    AudioNode.prototype.connect = function (to, ...rest) {
        const c = this.context;
        if (to instanceof AudioDestinationNode && !(c instanceof OfflineAudioContext)) {
            if (!c.__ear) { c.__ear = c.createAnalyser(); c.__ear.fftSize = 32768; ctxs.push(c); }
            connect.call(this, c.__ear);
        }
        return connect.call(this, to, ...rest);
    };
    Object.defineProperty(Document.prototype, 'hidden', {get: () => hidden});
    Object.defineProperty(Document.prototype, 'visibilityState', {get: () => hidden ? 'hidden' : 'visible'});
    window.requestAnimationFrame = f => raf(t => hidden ? waiting.push(f) : f(t));
    window.__hide = v => {
        hidden = v;
        document.dispatchEvent(new Event('visibilitychange', {bubbles: true}));
        if (!v) waiting.splice(0).forEach(f => raf(f));
    };
    window.__states = () => ctxs.map(c => c.state).join();
    window.__level = () => Math.max(0, ...ctxs.filter(c => c.state === 'running').map(c => {
        const b = new Float32Array(32768);
        c.__ear.getFloatTimeDomainData(b);
        return Math.sqrt(b.reduce((s, x) => s + x * x, 0) / b.length);
    }));
};
const press = () => {
    const seen = [...document.querySelectorAll('button,[role=button],a.btn,.btn')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.top < innerHeight && getComputedStyle(e).visibility !== 'hidden'; });
    seen.find(e => /^\W*(play|start|begin|new game|go|ride|drop|launch|enter|let|continue|open|solo|1 player|one player|ready|next|got it|ok)\b/i.test(e.innerText))?.click();
};

const browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio']});

{   // (1) quiet.js by itself
    const p = await browser.newPage();
    await p.addInitScript(stage);
    await p.goto(base + 'blank');
    const got = await p.evaluate(async () => {
        const rest = ms => new Promise(ok => setTimeout(ok, ms)), on = new AudioContext(), off = new AudioContext(), out = {};
        const now = () => on.state + ' ' + off.state;
        await on.resume(); await off.suspend();
        out.before = now();
        __hide(true); await rest(300); out.hidden = now();
        __hide(false); await rest(300); out.back = now();
        __hide(true); await rest(300); __hide(false); __hide(true); await rest(500); out.flicker = now();
        __hide(false); await rest(300); out.backAgain = now();
        await on.suspend(); document.body.click(); await rest(300); out.muted = now();
        return out;
    });
    const want = {before: 'running suspended', hidden: 'suspended suspended', back: 'running suspended', flicker: 'suspended suspended', backAgain: 'running suspended', muted: 'suspended suspended'};
    for (const k in want) if (got[k] !== want[k]) fail(`quiet.js, ${k}: ${got[k]} instead of ${want[k]}`);
    await p.close();
}

const CDN = /<script[^>]+src="https?:|from ['"]https?:|importmap/;
let i = 0, heard = 0;
const visit = async g => {
    const t0 = Date.now();
    const c = await browser.newContext({viewport: {width: 480, height: 420}});
    try {
        await c.addInitScript(stage);
        const p = await c.newPage();
        if (!CDN.test(g.src)) await p.route(u => u.hostname !== 'localhost', r => r.abort());   // fonts and analytics only cost time
        p.setDefaultTimeout(20000);
        p.on('dialog', d => d.dismiss().catch(() => {}));
        await p.goto(base + g.url, {waitUntil: 'domcontentloaded'});
        await p.waitForTimeout(600);
        let loud = 0;
        for (let k = 0; k < 4; k++) {
            if (k < 3) { await p.evaluate(press); await p.mouse.click(240, 210); await p.keyboard.press('Space'); await p.keyboard.press('Enter'); }
            await p.waitForTimeout(500);
            loud = Math.max(loud, await p.evaluate(() => __level()));
        }
        const before = await p.evaluate(() => { const s = __states(); __hide(true); return s; });
        await p.waitForTimeout(1800);
        const after = [];
        for (let k = 0; k < 4; k++) { after.push(await p.evaluate(() => __level())); await p.waitForTimeout(500); }
        await p.evaluate(() => __hide(false));
        await p.waitForTimeout(400);
        const back = await p.evaluate(() => __states());
        if (loud > 1e-4) heard++;
        if (names.length) console.log(g.id, 'playing', loud.toFixed(4), 'hidden', after.map(x => x.toFixed(4)).join(' '), 'clock', before, '->', back);
        if (Math.min(...after) > 1e-4) fail(`${g.id}: still sounding seconds after it was hidden (${after.map(x => x.toFixed(4)).join(' ')})`);
        if (SHARED.test(g.src) && before !== back) fail(`${g.id}: the audio clock was ${before} and is ${back} on return`);
    } finally { if (process.env.TIMES) console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3) + ' s ' + g.id); await c.close().catch(() => {}); }
};
await Promise.all(Array.from({length: 14}, async () => {
    while (i < games.length) {
        const g = games[i++];
        await visit(g).catch(() => visit(g)).catch(e => fail(`${g.id}: ${e.message.split('\n')[0]}`));
    }
}));
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : `ok - ${games.length} games with sound, ${heard} of them heard by the bot, none after hiding`);
process.exit(failed ? 1 : 0);
