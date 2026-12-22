// Step 1: play the games in shots.mjs with time held still and photograph every 1/60 s of them.
//
//   node util/dot/film.mjs                 every shot -> build/shots/<name>/0000.jpg ... and track.json
//   node util/dot/film.mjs pong hoops      only these
//   node util/dot/film.mjs --stills        the round things of the fast cut -> build/stills/
//   node util/dot/film.mjs --check pong    a contact sheet with the tracked circle drawn in, build/check/<name>.png
import {createRequire} from 'module';
import {execFileSync} from 'child_process';
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';
import shots from './shots.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..'), BUILD = join(HERE, 'build');
export function playwright() {
    for (const base of [REPO + '/', execFileSync('npm', ['root', '-g']).toString().trim() + '/']) try { return createRequire(base)('playwright'); } catch (e) { /* the next */ }
    throw new Error('Playwright not found: npm i --no-save playwright');
}
const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', css: 'text/css', woff2: 'font/woff2'};

async function film(browser, name, check) {
    const shot = shots[name], began = Date.now();
    const page = await browser.newPage({viewport: {width: 1920, height: 1080}, deviceScaleFactor: check || shot.gl ? 1 : 2});
    page.on('pageerror', e => console.log(name, 'page error:', e.message.slice(0, 200)));
    await page.route('http://site.test/**', route => {
        const path = new URL(route.request().url()).pathname.slice(1);
        try {
            let body = readFileSync(join(REPO, path));
            if (path === shot.url) {
                body = body.toString().replace(/\r\n/g, '\n');
                for (const [a, b] of shot.swap || []) { if (!body.includes(a)) throw new Error(`${name}: "${a}" is not in the page any more`); body = body.replace(a, () => b); }
                body = body.replace('</head>', () => `<style>a.logo{display:none!important}*{cursor:none!important}${shot.css || ''}</style></head>`);
            }
            return route.fulfill({body, contentType: TYPES[path.split('.').pop()]});
        } catch (e) { if (path === shot.url) console.log(e.message); return route.fulfill({status: 404}); }
    });
    await page.addInitScript({path: join(HERE, 'clock.js')});
    await page.goto('http://site.test/' + shot.url);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    if (shot.start) await shot.start(page);
    // the bot and the tracker are read as code in the page's own scope, so they can see its top-level names
    await page.evaluate(([bot, ready, track]) => {
        __hold(); window.T = 0; window.__blind = true;
        (0, eval)(`window.__bot1=()=>{${bot || ''}};window.__ready=()=>(${ready || 'true'});window.__track=()=>(${track});window.__tick=()=>{T++;__bot1();__step(1000/60)}`);
    }, [shot.bot, shot.ready, shot.track]);
    let waited = 0;
    while (!await page.evaluate(() => { for (let i = 0; i < 20; i++) { __tick(); if (__ready()) return true; } return false; })) if ((waited += 20) > 4000) throw new Error(name + ' never got ready');
    await page.evaluate(() => { window.__blind = false; });
    const len = shot.len || 100, dir = join(BUILD, 'shots', name), track = [], tiles = [];
    if (!check) { rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true}); }
    for (let n = 0; n < len; n++) {
        track.push(await page.evaluate(k => { for (let i = 0; i < k; i++) __tick(); return __track(); }, shot.speed || 1));
        if (!check) await page.screenshot({path: join(dir, String(n).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 93});
        else if (n % Math.ceil(len / 12) === 0) tiles.push([track.at(-1), (await page.screenshot({type: 'jpeg', quality: 80})).toString('base64')]);
    }
    if (check) {
        const sheet = await browser.newPage({viewport: {width: 1920, height: 810}});
        await sheet.setContent('<body style="margin:0;display:grid;grid-template-columns:repeat(4,480px)">' + tiles.map(([[x, y, r], b]) => `<svg viewBox="0 0 1920 1080" width=480 height=270><image href="data:image/jpeg;base64,${b}" width=1920 height=1080 /><circle cx=${x} cy=${y} r=${r + 6} fill=none stroke=#f0f stroke-width=7 /></svg>`).join(''));
        await sheet.waitForTimeout(300);
        mkdirSync(join(BUILD, 'check'), {recursive: true}); await sheet.screenshot({path: join(BUILD, 'check', name + '.png')}); await sheet.close();
    } else writeFileSync(join(dir, 'track.json'), JSON.stringify(track.map(t => t.map(v => +v.toFixed(2)))));
    await page.close();
    console.log(`${name}: ${len} frames in ${((Date.now() - began) / 1000).toFixed(0)} s`);
}

// The round things of the fast cut: one picture each, cut so that the thing sits in the middle at the dot's size
async function stills(browser) {
    const plan = JSON.parse(readFileSync(join(HERE, 'plan.json'))), dir = join(BUILD, 'stills'); mkdirSync(dir, {recursive: true});
    for (const [n, {url, at: [x, y, r]}] of plan.stills.entries()) {
        const page = await browser.newPage({viewport: {width: 1920, height: 1080}, deviceScaleFactor: 3}), k = r / plan.R * 1.12;
        await page.route('http://site.test/**', route => { const path = new URL(route.request().url()).pathname.slice(1); try { route.fulfill({body: readFileSync(join(REPO, path)), contentType: TYPES[path.split('.').pop()]}); } catch (e) { route.fulfill({status: 404}); } });
        await page.goto('http://site.test/' + url); await page.addStyleTag({content: 'a.logo{display:none!important}'}); await page.waitForTimeout(900);
        const whole = (await page.screenshot({type: 'jpeg', quality: 95})).toString('base64'), cut = await browser.newPage({viewport: {width: 1920, height: 1080}});
        await cut.setContent('<body style="margin:0"><canvas width=1920 height=1080 style="display:block">');
        await cut.evaluate(async ([src, x, y, k]) => { // past the page's own edge its last row and column go on
            const im = new Image(); im.src = src; await im.decode();
            const g = document.querySelector('canvas').getContext('2d'), w = 1920 / k, h = 1080 / k, x0 = 960 - x / k, y0 = 540 - y / k, far = 4000;
            const cols = [[0, 2, x0 - far, far + 1], [0, im.width, x0, w], [im.width - 2, 2, x0 + w - 1, far]], rows = [[0, 2, y0 - far, far + 1], [0, im.height, y0, h], [im.height - 2, 2, y0 + h - 1, far]];
            for (const [sx, sw, dx, dw] of cols) for (const [sy, sh, dy, dh] of rows) g.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh);
        }, ['data:image/jpeg;base64,' + whole, x, y, k]);
        await cut.screenshot({path: join(dir, n + '.png')}); await cut.close(); await page.close();
    }
    console.log(plan.stills.length + ' stills');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter(a => !a.startsWith('--'));
    const all = !names.length && !check, queue = args.includes('--stills') ? [] : names.length ? names : Object.keys(shots);
    const browser = await playwright().chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--font-render-hinting=none']});
    await Promise.all([0, 1, 2, 3].map(async () => { for (let n; (n = queue.shift());) await film(browser, n, check).catch(e => console.log(n, 'FAILED', e.message.split('\n')[0])); }));
    if (all) await stills(browser);
    await browser.close();
}
