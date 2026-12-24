#!/usr/bin/env node
// The moving pictures in the showcase at the top of the homepage: plays a game, films it, and puts the pictures into the page.
//
//   node util/showcase.mjs                     # films every game of the showcase in data/home.json that lacks pictures, then
//                                              # runs util/hub_pages.py, which writes the showcase into index.html
//   node util/showcase.mjs --days              # which six stand there on which of the next 14 days
//   node util/showcase.mjs timberbound         # films this one again (a minute; up to a quarter of an hour for a 3D game without a graphics card)
//   node util/showcase.mjs --check timberbound # nine moments of the clip on one sheet instead, showcase_check/<id>.jpg
//
// To change what is shown, edit `showcase` in data/home.json and run this file without a name. There are six places, the first is
// the big one; each has a list of games of one kind and shows the next of them every day.
// A game that is new there works without anything else: its first big button is pressed and what follows is filmed. A line in
// util/showcase_shots.mjs plays it better. Time is held still between two pictures (util/dot/clock.js), so a slow computer films a
// smooth clip. Needs Playwright and ffmpeg. Every game gets, in img/showcase/, <id>_s.webp (640x360), the still picture, which is
// the clip's first; one for a small place also <id>_s.webm/.mp4, silent, a few seconds; one for the big place instead <id>.webp
// (1280x720) and <id>.webm/.mp4.
import {execFileSync} from 'child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync} from 'fs';
import {tmpdir} from 'os';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';
import {playwright} from './dot/film.mjs';
import SHOTS from './showcase_shots.mjs';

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
        if (shot.init) await page.addInitScript(shot.init);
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
            for (let k = 0; k < (shot.speed || 1); k++) bundle.push(shot.bot ? `{const t=window.__n=(window.__n||0)+1;${shot.bot(n) || ''}}` : '');
            if (show || bundle.length >= 30) await flush();
            if (show) { await page.screenshot({path: file, type: 'jpeg', quality: 95, timeout: 90000, ...shot.crop && {clip: {x: shot.crop[0], y: shot.crop[1], width: shot.crop[2], height: shot.crop[2] * 9 / 16}}}); seen.push(file); for (const f of all) await f.evaluate(sees => { window.__blind = !sees; window.__shown = false; }, !!shot.sees); }
        }
        if (shot.begin && !check) {
            const from = Math.round(shot.begin * FPS), name = i => join(dir, String(i).padStart(4, '0') + '.jpg');
            seen.forEach((f, i) => renameSync(f, f + '_')); seen.forEach((f, i) => renameSync(f + '_', name((i - from + seen.length) % seen.length)));
        }
        return seen.length;
    } finally { await browser.close(); }
}

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);

// what a game needs for its place: the big one has a still for phones, too
const files = big => big ? ['_s.webp', '.webp', '.webm', '.mp4'] : ['_s.webp', '_s.webm', '_s.mp4'];

function encode(id, dir, big) {
    const src = ['-framerate', String(FPS), '-i', join(dir, '%04d.jpg')], out = n => join(OUT, id + n);
    mkdirSync(OUT, {recursive: true});
    const still = (suffix, w) => ffmpeg('-i', join(dir, '0000.jpg'), '-vf', `scale=${w}:-2:flags=lanczos`, '-c:v', 'libwebp', '-quality', '80', '-compression_level', '6', out(suffix + '.webp'));
    still('_s', 640);
    if (big) still('', 1280);
    const suffix = big ? '' : '_s', crf = big ? 24 : 26, size = ['-an', '-vf', `scale=${big ? 960 : 480}:-2:flags=lanczos,format=yuv420p`];
    ffmpeg(...src, ...size, '-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryslow', '-crf', String(crf), '-movflags', '+faststart', out(suffix + '.mp4'));
    ffmpeg(...src, ...size, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(crf + 15), '-row-mt', '1', '-cpu-used', '1', out(suffix + '.webm'));
    return files(big).map(s => `${s} ${(statSync(out(s)).size / 1024).toFixed(0)} KB`).join(', ');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter(a => !a.startsWith('--'));
    const places = JSON.parse(readFileSync(join(REPO, 'data/home.json'), 'utf8')).showcase.map(p => p.games.map(g => g.id));
    const big = id => places[0].includes(id);
    if (args.includes('--days')) {
        // the same sum as in index.html: the days since 1970, by the local calendar
        const today = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
        for (let d = today; d < today + 14; d++) console.log(new Date(d * 864e5).toISOString().slice(0, 10), places.map(ids => ids[d % ids.length]).join(', '));
        process.exit();
    }
    const queue = names.length ? names : places.flat().filter(id => check || files(big(id)).some(f => !existsSync(join(OUT, id + f))));
    // one after the other: a 3D game drawn without a graphics card takes every core and gigabytes of memory for itself
    for (const id of queue) {
        const dir = join(tmpdir(), `showcase_${process.pid}_${id}`), began = Date.now();
        rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true});
        try {
            const n = await film(id, SHOTS[id] || {}, {check, dir});
            if (check) { mkdirSync('showcase_check', {recursive: true}); ffmpeg('-i', join(dir, '%04d.jpg'), '-vf', 'scale=640:360,tile=3x3:padding=4', '-frames:v', '1', '-update', '1', join('showcase_check', id + '.jpg')); }
            console.log(`${id}: ${n} pictures in ${((Date.now() - began) / 1000).toFixed(0)} s${check ? '' : '; ' + encode(id, dir, big(id))}`);
        } catch (e) { console.log(id, 'FAILED', e.message.split('\n')[0]); process.exitCode = 1; }
        rmSync(dir, {recursive: true, force: true});
    }
    const needed = new Set(places.flat().flatMap(id => files(big(id)).map(f => id + f))), spare = readdirSync(OUT).filter(f => !needed.has(f));
    if (!check && spare.length) console.log('no longer shown, can be deleted:', spare.join(' '));
    if (!check) execFileSync('python3', [join(REPO, 'util/hub_pages.py')], {stdio: 'inherit'});
}
