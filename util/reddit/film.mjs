// Step 1: play the pages in shots.mjs with time held still and photograph every 1/60 s of them, 1920x1080 and no browser.
//
//   node util/reddit/film.mjs                every shot -> build/shots/<name>/0000.jpg ...
//   node util/reddit/film.mjs lantern void   only these
//   node util/reddit/film.mjs --check void   eight moments of it instead, build/check/<name>.jpg
import {execFileSync} from 'child_process';
import {copyFileSync, mkdirSync, readFileSync, rmSync} from 'fs';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';
import {REPO, playwright} from '../dot/film.mjs';
import shots from './shots.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), W = 1920, H = 1080, MS = 1000 / 60;
export const BUILD = join(HERE, 'build');
const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', css: 'text/css', woff2: 'font/woff2'};
const CLOCK = 'window.__OfflineAudioContext=window.OfflineAudioContext;' + readFileSync(join(REPO, 'util/dot/clock.js'), 'utf8') + ';\n' + readFileSync(join(REPO, 'util/quick/audio.js'), 'utf8');
// a file as it was at a commit (needs the history: a full clone, or git fetch --depth=1 origin <commit>)
const then = (rev, path) => execFileSync('git', ['show', `${rev}:${path}`], {cwd: REPO, maxBuffer: 1 << 27, stdio: ['ignore', 'pipe', 'ignore']});

async function film(browser, name, check) {
    const shot = shots[name], began = Date.now(), zoom = shot.zoom || 1.5;
    const page = await browser.newPage({viewport: {width: Math.round(W / zoom), height: Math.round(H / zoom)}, deviceScaleFactor: shot.dpr || zoom, timezoneId: 'Europe/London', locale: 'en-GB'});
    page.on('pageerror', e => console.log(name, 'page error:', e.message.slice(0, 200)));
    await page.route('https://site.test/**', route => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
        try {
            let body = shot.rev ? then(shot.rev, path) : readFileSync(join(REPO, path));
            if (path === shot.url) {
                body = body.toString().replace(/\r\n/g, '\n');
                for (const [a, b] of shot.swap || []) { if (!body.includes(a)) throw new Error(`${name}: "${a}" is not in the page any more`); body = body.replace(a, () => b); }
                body = body.replace('</head>', () => `<style>a.logo{display:none!important}*{cursor:none!important}${shot.css || ''}</style></head>`);
            }
            return route.fulfill({body, contentType: TYPES[path.split('.').pop()]});
        } catch (e) { if (path === shot.url) console.log(e.message); return route.fulfill({status: 404}); }
    });
    if (shot.store) await page.addInitScript(s => { for (const k in s) localStorage.setItem(k, s[k]); }, shot.store);
    await page.addInitScript(CLOCK);
    await page.goto('https://site.test/' + shot.url + (shot.hash || ''));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(shot.settle || 1200);
    if (shot.start) await shot.start(page);
    // a box of Contents May Vary lives in a frame of its own, with a clock of its own
    const inner = shot.inner && page.frames().find(f => f.url() === 'about:srcdoc');
    if (shot.inner && !inner) throw new Error('no box in the page');
    const all = inner ? [page, inner] : [page], box = inner || page;
    for (const f of all) await f.evaluate(() => { __hold(); window.T = 0; });
    const blind = v => Promise.all(all.map(f => f.evaluate(v => { window.__blind = v; }, v)));
    const step = async n => { if (shot.act) await shot.act(n, page); if (shot.bot) await box.evaluate(([b, n]) => (0, eval)(`(n=>{${b}})(${n})`), [shot.bot, n]); for (const f of all) await f.evaluate(ms => __frame(ms), MS); };
    await blind(true);
    for (let k = 0; shot.wait && !await box.evaluate(w => (0, eval)(w), shot.wait); k++) { if (k > 6000) throw new Error(name + ' never got ready'); await step(-9999); }
    const len = shot.len, warm = shot.warm || 0, half = shot.half || 1, at = check ? [...Array(8)].map((_, i) => Math.floor(i * (len - 1) / 7 / half) * half) : null, dir = join(BUILD, check ? 'tiles' : 'shots', name);
    rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true});
    const file = n => join(dir, String(n).padStart(4, '0') + '.jpg');
    for (let n = -warm; n < len; n++) {
        const seen = n >= 0 && n % half === 0 && (!at || at.includes(n)); // `half`: a heavy page is drawn every second (third) frame only
        if (n < 2 || half > 1 || at) await blind(!seen);
        await step(n);
        if (seen) await page.screenshot({path: file(at ? at.indexOf(n) : n), type: 'jpeg', quality: 92, scale: 'device', timeout: 90000});
        else if (n >= 0 && !at) copyFileSync(file(n - n % half), file(n));
    }
    if (check) { mkdirSync(join(BUILD, 'check'), {recursive: true}); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, '%04d.jpg'), '-vf', 'scale=480:-1,tile=4x2', '-frames:v', '1', join(BUILD, 'check', name + '.jpg')]); }
    await page.close();
    console.log(`${name}: ${len} frames in ${((Date.now() - began) / 1000).toFixed(0)} s`);
}

const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter(a => !a.startsWith('--')), queue = names.length ? names : Object.keys(shots);
await Promise.all([0, 1, 2, 3].map(async () => {
    for (let n; (n = queue.shift());) { // a browser each: the pages of one share a single graphics process, and a crash stays its own
        const browser = await playwright().chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--font-render-hinting=none', '--autoplay-policy=no-user-gesture-required']});
        await film(browser, n, check).catch(e => console.log(n, 'FAILED', e.message.split('\n')[0]));
        await browser.close();
    }
}));
