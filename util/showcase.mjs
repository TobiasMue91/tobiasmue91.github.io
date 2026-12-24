#!/usr/bin/env node
// The moving pictures in the showcase at the top of the homepage: plays a game, films it, and puts the pictures into the page.
//
//   node util/showcase.mjs                     # films every game of the showcase in data/home.json that has no pictures yet, then
//                                              # runs util/hub_pages.py, which writes the showcase into index.html
//   node util/showcase.mjs timberbound         # films this one again (a minute; up to a quarter of an hour for a 3D game without a graphics card)
//   node util/showcase.mjs --check timberbound # nine moments of the clip on one sheet instead, showcase_check/<id>.jpg
//
// To change what is shown, edit `showcase` in data/home.json (the first game is the big one) and run this file without a name.
// A game that is new there works without anything below: its first big button is pressed and what follows is filmed. A line in
// SHOTS plays it better. Time is held still between two pictures (util/dot/clock.js), so a slow computer films a smooth clip.
// Needs Playwright and ffmpeg. Every game gets, in img/showcase/: <id>.webp (1280x720) and <id>_s.webp (640x360), the still picture,
// which is the clip's first; <id>.webm/.mp4 for the big place and <id>_s.webm/.mp4 for a small one, silent, a few seconds.
import {execFileSync} from 'child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, statSync} from 'fs';
import {tmpdir} from 'os';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';
import {playwright} from './dot/film.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(REPO, 'img', 'showcase');
const W = 1280, H = 720, FPS = 30, MS = 1000 / 60;
const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', css: 'text/css', woff2: 'font/woff2', mp3: 'audio/mpeg'};
// Sound that costs nothing: a game may build what it likes and hears its own clock, but every node is an empty shell. With a real
// context the nodes of a minute of music would pile up to gigabytes.
const MUTE = `(() => {
const shell = () => new Proxy(function () {}, {get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : Object.hasOwn(t, k) && k !== 'prototype' && k !== 'name' && k !== 'length' ? t[k] : (t[k] = shell()), set: (t, k, v) => { if (k !== 'prototype') Object.defineProperty(t, k, {value: v, writable: true, configurable: true, enumerable: true}); return true; }, apply: () => shell()});
const buffer = (n, length, rate) => { const d = Array.from({length: n}, () => new Float32Array(length)); return {numberOfChannels: n, length, sampleRate: rate, duration: length / rate, getChannelData: i => d[i], copyToChannel() {}, copyFromChannel() {}}; };
const real = {state: () => 'running', sampleRate: () => 48000, currentTime: () => performance.now() / 1000, createBuffer: () => buffer, decodeAudioData: () => (d, ok) => { const b = buffer(2, 4800, 48000); ok && ok(b); return Promise.resolve(b); },
    ...Object.fromEntries(['resume', 'suspend', 'close', 'startRendering'].map(k => [k, () => () => Promise.resolve(buffer(2, 4800, 48000))]))};
window.AudioContext = window.webkitAudioContext = window.OfflineAudioContext = function () { const own = {}; return new Proxy(this, {get: (t, k) => real[k] ? real[k]() : k === 'then' ? undefined : (own[k] ??= shell()), set: (t, k, v) => { own[k] = v; return true; }}); };
const get = HTMLCanvasElement.prototype.getContext, gls = new Set(); HTMLCanvasElement.prototype.getContext = function (t, o) { const c = get.call(this, t, o); if (c && /webgl/.test(t)) gls.add(c); return c; };
// crowds are drawn as instances, which clock.js still draws while nobody looks
for (const f of ['drawArraysInstanced', 'drawElementsInstanced']) { const P = WebGL2RenderingContext.prototype, o = P[f]; P[f] = function (...a) { if (!window.__blind) return o.apply(this, a); }; }
window.__settle = () => { for (const g of gls) g.finish(); }; })();`;
const CLOCK = readFileSync(join(REPO, 'util/dot/clock.js'), 'utf8') + ';\n' + MUTE;
const key = (n, at, code, up) => n === at ? `dispatchEvent(new KeyboardEvent('key${up ? 'up' : 'down'}',{code:'${code}',key:'${code}',bubbles:true}));` : '';

// Per game, all optional: start(page) in real time; then, with time held, `warm` steps of 1/60 s nobody sees and `len` seconds of
// film, during which bot(n) gives code to run in the page before step n (n < 0 while warming up) and act(n, page) uses the mouse.
// size [w, h]: another window (16:9), with dpr to keep it sharp. crop [x, y, width]: only this part of the picture.
// sees: draw the steps nobody sees, too (a game that reckons on the graphics card; window.__shown says which steps are filmed).
export const SHOTS = {
    // a real start: through the stone arch, then down along the shore
    lanternwind: {settle: 5000, warm: 840, len: 9, css: '#hint,#msg,#message,.msg{opacity:0!important}', start: p => p.evaluate(() => document.querySelector('#play').click()),
        bot: n => key(n, 370, 'ArrowLeft') + key(n, 425, 'ArrowLeft', 1)},
    timberbound: {settle: 4000, warm: 485, len: 7, css: '#menu,#ability-bar,#objective,#achievement-banner,#toast-stack{display:none!important}', swap: [['        function fellTree(tree){', '        window.__in=s=>eval(s);function fellTree(tree){']],
        start: async p => { await p.waitForFunction(() => !document.querySelector('#play-btn').disabled, null, {timeout: 60000}); await p.evaluate(() => __in("$('play-btn').click()")); await p.waitForTimeout(500); await p.evaluate(() => __in("$('menu').classList.add('hidden');sessionStarted=true;locked=true;state.axe=2")); },
        // turns to the nearest trunk, walks up and holds the button, tree after tree
        bot: () => `window.__cut?__cut():__in(\`window.__cut=()=>{mouseDown=true;let t=window.__t;if(!t||!treePresent(t)){const far=t=>t.getWorldPosition(new THREE.Vector3()).distanceTo(player.pos),turn=t=>Math.abs(Math.atan2(Math.sin(to(t)-player.yaw),Math.cos(to(t)-player.yaw)));const to=t=>{const w=t.getWorldPosition(new THREE.Vector3()).sub(player.pos);return Math.atan2(-w.x,-w.z)};t=window.__t=trees.filter(t=>treePresent(t)&&t.userData.biome===0&&!t.userData.legendary&&far(t)<16).sort((a,b)=>far(a)+6*turn(a)-far(b)-6*turn(b))[0]}if(!t)return;const w=t.getWorldPosition(new THREE.Vector3()).sub(player.pos),yaw=Math.atan2(-w.x,-w.z),d=Math.atan2(Math.sin(yaw-player.yaw),Math.cos(yaw-player.yaw));player.yaw+=Math.max(-.045,Math.min(.045,d*.12));player.pitch+=(.1-player.pitch)*.05;keys.w=Math.hypot(w.x,w.z)>3.4&&Math.abs(d)<.5}\`)`},
    blind_crest: {warm: 60, len: 9, start: async p => { await p.waitForFunction(() => window.__bc && __bc.T); await p.evaluate(() => { const o = JSON.parse(localStorage['blind_crest.v3'] || '{}'); localStorage['blind_crest.v3'] = JSON.stringify({...o, v: 3, set: {...o.set, ghosts: 'all'}, seen: {gas: 1, steer: 1, brake: 1, drift: 1, air: 1}}); }); await p.reload(); await p.waitForFunction(() => window.__bc && __bc.T); await p.evaluate(() => { window.__bcAuto = {o: __bc.BC.SKILLS[8]}; __bc.drive('b3'); }); await p.waitForFunction(() => __bc.phase === 'drive' && __bc.run.t > 3, null, {timeout: 60000}); }},
    contents_may_vary: {inner: 1, settle: 3500, dpr: 3, crop: [445, 66, 390], warm: 200, len: 5, start: async p => { await p.click('#tGo'); await p.waitForTimeout(9000); },
        act: async (n, p) => { if (n === -200) { await p.mouse.move(600, 300); await p.mouse.down(); } if (n % 4 === 0) await p.mouse.move(640 + 70 * Math.sin(n / 50), 300); }},
    watershed: {settle: 3000, sees: 1, swap: [['paint(W, H, film ? 0 : ring)', '(window.__shown ?? true) && paint(W, H, film ? 0 : ring)']], warm: 170, len: 7, query: '?seed=glenwater', css: '#name,#side,#hint,#tray,#note,#meter{display:none!important}',
        start: p => p.evaluate(() => { watershed.setRain(1); watershed.setTempo(2); Object.assign(watershed.cam, {zoomTo: .54, pitchTo: .45, yawTo: -.46, tx: 120, ty: 114}); }), bot: n => 'watershed.cam.yawTo+=.0009'},
    mystery_ai: {settle: 2000, size: [768, 432], dpr: 5 / 3, warm: 60, len: 8, start: async p => { await p.click('#go'); await p.waitForTimeout(1500); await p.click('#bskip'); },
        act: async (n, p) => { if (n >= 120 && n % 120 === 0) await p.evaluate(k => document.querySelectorAll('#cast .chip')[k]?.click(), n / 120); }}
};

export async function film(id, shot, {check, moments = 9, dir} = {}) {
    const browser = await playwright().chromium.launch({
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--font-render-hinting=none', '--autoplay-policy=no-user-gesture-required'],
        proxy: process.env.HTTPS_PROXY ? {server: process.env.HTTPS_PROXY, bypass: 'site.test'} : undefined
    });
    try {
        const page = await browser.newPage({viewport: shot.size ? {width: shot.size[0], height: shot.size[1]} : {width: W, height: H}, deviceScaleFactor: shot.dpr || 1, locale: 'en-GB', timezoneId: 'Europe/London', ignoreHTTPSErrors: true});
        const url = `games/${id}.html`;
        page.on('pageerror', e => console.log(id, 'page error:', e.message.slice(0, 200)));
        await page.route('https://site.test/**', route => {
            const path = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
            try {
                let body = readFileSync(join(REPO, path));
                if (path === url) {
                    body = body.toString();
                    for (const [a, b] of shot.swap || []) { if (!body.includes(a)) throw new Error(`${id}: "${a}" is not in the page any more`); body = body.replace(a, () => b); }
                    body = body.replace('</head>', () => `<style>a.logo{display:none!important}*{cursor:none!important}${shot.css || ''}</style></head>`);
                }
                return route.fulfill({body, contentType: TYPES[path.split('.').pop()] || 'application/octet-stream'});
            } catch (e) { if (path === url) console.log(e.message); return route.fulfill({status: 404}); }
        });
        await page.addInitScript(CLOCK);
        await page.goto(`https://site.test/${url}${shot.query || ''}`, {timeout: 90000});
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(shot.settle || 1500);
        if (shot.start) await shot.start(page);
        else await page.locator('button:visible').filter({hasText: /play|start|begin|go|new/i}).first().click({timeout: 5000}).catch(() => {});
        // a game inside a frame of its own (a box of Contents May Vary) has a clock of its own
        const inner = shot.inner && page.frames().find(f => f !== page.mainFrame());
        const all = inner ? [page.mainFrame(), inner] : [page.mainFrame()];
        for (const f of all) await f.evaluate(() => __hold());
        // steps are handed over in bundles as long as nobody looks and no mouse is wanted
        let bundle = [];
        const flush = async () => {
            const steps = bundle; bundle = [];
            if (inner) for (const code of steps) { if (code) await inner.evaluate(code); for (const f of all) await f.evaluate(ms => { __step(ms); __settle(); }, MS); }
            else if (steps.length) await page.evaluate(([steps, ms]) => { for (const code of steps) { if (code) (0, eval)(code); __step(ms); __settle(); } }, [steps, MS]);
        };
        const warm = shot.warm || 0, len = Math.round((shot.len || 6) * 60), every = 60 / FPS, seen = [];
        const want = check ? new Set([...Array(moments)].map((_, i) => Math.floor(i * (len - 1) / (moments - 1) / every) * every)) : null;
        for (let n = -warm; n < len; n++) {
            const show = n >= 0 && n % every === 0 && (!want || want.has(n)), file = join(dir, String(seen.length).padStart(4, '0') + '.jpg');
            if (show || shot.act) await flush();
            if (shot.act) await shot.act(n, page);
            if (show || n === -warm) for (const f of all) await f.evaluate(([v, sees]) => { window.__blind = !v && !sees; window.__shown = v; }, [show, !!shot.sees]);
            bundle.push(shot.bot && shot.bot(n) || '');
            if (show || bundle.length === 30) await flush();
            if (show) { await page.screenshot({path: file, type: 'jpeg', quality: 95, timeout: 90000, ...shot.crop && {clip: {x: shot.crop[0], y: shot.crop[1], width: shot.crop[2], height: shot.crop[2] * 9 / 16}}}); seen.push(file); for (const f of all) await f.evaluate(sees => { window.__blind = !sees; window.__shown = false; }, !!shot.sees); }
        }
        return seen.length;
    } finally { await browser.close(); }
}

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);

function encode(id, dir) {
    const src = ['-framerate', String(FPS), '-i', join(dir, '%04d.jpg')], out = n => join(OUT, id + n);
    mkdirSync(OUT, {recursive: true});
    for (const [suffix, w, still, crf] of [['', 960, 1280, 24], ['_s', 480, 640, 26]]) {
        ffmpeg('-i', join(dir, '0000.jpg'), '-vf', `scale=${still}:-2:flags=lanczos`, '-c:v', 'libwebp', '-quality', '80', '-compression_level', '6', out(suffix + '.webp'));
        const size = ['-an', '-vf', `scale=${w}:-2:flags=lanczos,format=yuv420p`];
        ffmpeg(...src, ...size, '-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryslow', '-crf', String(crf), '-movflags', '+faststart', out(suffix + '.mp4'));
        ffmpeg(...src, ...size, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(crf + 15), '-row-mt', '1', '-cpu-used', '1', out(suffix + '.webm'));
    }
    return ['.webp', '.webm', '.mp4', '_s.webp', '_s.webm', '_s.mp4'].map(s => `${s} ${(statSync(out(s)).size / 1024).toFixed(0)} KB`).join(', ');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter(a => !a.startsWith('--'));
    const shown = JSON.parse(readFileSync(join(REPO, 'data/home.json'), 'utf8')).showcase.map(g => g.id);
    const queue = names.length ? names : shown.filter(id => check || !existsSync(join(OUT, id + '.webm')));
    // one after the other: a 3D game drawn without a graphics card takes every core and gigabytes of memory for itself
    for (const id of queue) {
        const dir = join(tmpdir(), `showcase_${process.pid}_${id}`), began = Date.now();
        rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true});
        try {
            const n = await film(id, SHOTS[id] || {}, {check, dir});
            if (check) { mkdirSync('showcase_check', {recursive: true}); ffmpeg('-i', join(dir, '%04d.jpg'), '-vf', 'scale=640:360,tile=3x3:padding=4', '-frames:v', '1', '-update', '1', join('showcase_check', id + '.jpg')); }
            console.log(`${id}: ${n} pictures in ${((Date.now() - began) / 1000).toFixed(0)} s${check ? '' : '; ' + encode(id, dir)}`);
        } catch (e) { console.log(id, 'FAILED', e.message.split('\n')[0]); process.exitCode = 1; }
        rmSync(dir, {recursive: true, force: true});
    }
    if (!check) execFileSync('python3', [join(REPO, 'util/hub_pages.py')], {stdio: 'inherit'});
}
