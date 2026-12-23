// Step 1: use the pages in shots.mjs with time held still, and keep every 1/60 s of picture, sound and mouse.
//
//   node util/quick/film.mjs               every shot -> build/shots/<name>/0000.jpg ..., sound.wav, shot.json
//   node util/quick/film.mjs dusk void     only these
//   node util/quick/film.mjs --check dusk  a contact sheet instead, build/check/<name>.jpg
import {execFileSync} from 'child_process';
import {createHash} from 'crypto';
import {copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';
import {REPO, playwright} from '../dot/film.mjs';
import shots from './shots.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const BUILD = join(HERE, 'build'), W = 1920, H = 968, MS = 1000 / 60;
const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', css: 'text/css', woff2: 'font/woff2'};
const CLOCK = 'window.__OfflineAudioContext=window.OfflineAudioContext;' + readFileSync(join(REPO, 'util/dot/clock.js'), 'utf8') + ';\n' + readFileSync(join(HERE, 'audio.js'), 'utf8');

// the film that is made: node ... --plan reddit reads reddit.json in place of plan.json
const p = process.argv.indexOf('--plan');
export const PLAN = p > 0 ? process.argv.splice(p, 2)[1] : 'plan';
// a file as it was at a commit (needs the history: a full clone, or git fetch --depth=1 origin <commit>)
const then = (rev, path) => execFileSync('git', ['show', `${rev}:${path}`], {cwd: REPO, maxBuffer: 1 << 27, stdio: ['ignore', 'pipe', 'ignore']});

export function wav(b64) {
    const d = Buffer.from(b64, 'base64'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
    h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
    return Buffer.concat([h, d]);
}
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

export async function open(browser, name, shot, zoom = 1) {
    const page = await browser.newPage({viewport: {width: Math.round(W / zoom), height: Math.round(H / zoom)}, deviceScaleFactor: zoom, timezoneId: 'Europe/London', locale: 'en-GB'});
    page.on('pageerror', e => console.log(name, 'page error:', e.message.slice(0, 200)));
    await page.route('http://site.test/**', route => {
        let path = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)); if (path === '' || path.endsWith('/')) path += 'index.html';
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
    await page.route('https://chatgpt.tobiasmue91.workers.dev/**', answer);
    if (shot.store) await page.addInitScript(s => { for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k])); }, shot.store);
    await page.addInitScript(CLOCK);
    await page.goto('http://site.test/' + shot.url + (shot.hash || ''));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(shot.settle || 1200);
    return page;
}

// What the AI pages were really answered while this was filmed, kept so that a new take shows the same (new questions are
// asked for real: node --use-env-proxy behind a proxy)
const KEPT = join(HERE, 'replies.json'), replies = existsSync(KEPT) ? JSON.parse(readFileSync(KEPT)) : {};
async function answer(route) {
    const body = route.request().postData(), key = createHash('sha1').update(body || '').digest('hex').slice(0, 12), url = route.request().url();
    if (route.request().method() !== 'POST') return route.fulfill({status: 204, headers: {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}});
    if (!replies[key]) { const r = await fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body}); const j = await r.json(); replies[key] = {asked: JSON.parse(body).messages.at(-1).content.slice(-160), choices: j.choices.map(c => ({message: {role: 'assistant', content: c.message.content}, finish_reason: c.finish_reason}))}; writeFileSync(KEPT, JSON.stringify(replies, null, 1) + '\n'); }
    return route.fulfill({headers: {'access-control-allow-origin': '*'}, contentType: 'application/json', body: JSON.stringify(replies[key])});
}

async function film(browser, name, check) {
    const shot = shots[name], began = Date.now(), Z = shot.zoom || 1.5, page = await open(browser, name, shot, Z);
    // the mouse: real events in the page, and its path for the film to draw a pointer on
    const at = {x: shot.from?.[0] ?? W / Z / 2, y: shot.from?.[1] ?? H / Z * .6, down: 0};
    const m = {
        page, at, js: (f, a) => page.evaluate(f, a),
        async move(x, y) { at.x = x; at.y = y; if (y >= 0) await page.mouse.move(x, y); },
        async down() { at.down = 1; await page.mouse.down(); }, async up() { at.down = 0; await page.mouse.up(); },
        // on frame n of a way that leaves [x, y] at frame a and arrives at frame b
        async go(n, a, b, to) { if (n === a) m.start = [at.x, at.y]; if (n < a || n > b || !m.start) return; const k = ease((n - a) / (b - a)); await m.move(m.start[0] + (to[0] - m.start[0]) * k, m.start[1] + (to[1] - m.start[1]) * k); },
        async click(n, a) { if (n === a) await m.down(); if (n === a + 6) await m.up(); },
        async type(n, a, text, per = 2) { const k = (n - a) / per; if (k >= 0 && k < text.length && Number.isInteger(k)) await page.keyboard.type(text[k]); },
        async mid(sel) { const r = await page.locator(sel).first().boundingBox(); if (!r) throw new Error('nowhere: ' + sel); return [r.x + r.width / 2, r.y + r.height / 2]; },
    };
    if (shot.start) await shot.start(page, m);
    // a box of Contents May Vary lives in a frame of its own, with a clock of its own
    const inner = shot.inner && page.frames().find(f => f.url() === 'about:srcdoc'), box = inner || page;
    if (shot.inner && !inner) throw new Error('no box in the page');
    if (inner) await inner.evaluate(() => { __hold(); window.T = 0; });
    await page.evaluate(() => { __hold(); window.__blind = true; window.T = 0; });
    let waited = 0;
    if (shot.wait) while (!await page.evaluate(w => (0, eval)(w), shot.wait)) { if (shot.bot) await page.evaluate(b => (0, eval)(`(n=>{${b}})(-9999)`), shot.bot); await page.evaluate(ms => __frame(ms), MS); if (++waited > 4000) throw new Error(name + ' never got ready'); }
    const warm = shot.warm || 0, len = shot.len, every = Math.ceil(len / 12), tiles = [], mouse = [], dir = join(BUILD, 'shots', name);
    if (!check) { rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true}); }
    for (let n = -warm; n < len; n++) {
        if (n === 0) await page.evaluate(() => { window.__blind = false; });
        const skip = shot.half && n >= 0 && n % 2; // a heavy page is drawn 30 times a second
        if (shot.half) await page.evaluate(b => { window.__blind = b; }, n < 0 || !!skip);
        for (let k = 0; k < (shot.speed || 1); k++) { if (shot.act && k === 0) await shot.act(n, m); if (shot.bot) await page.evaluate(([b, n]) => (0, eval)(`(n=>{${b}})(${n})`), [shot.bot, n]); await page.evaluate(ms => __frame(ms), MS); if (inner) await inner.evaluate(ms => __frame(ms), MS); }
        if (n < 0) continue;
        mouse.push([Math.round(at.x * Z), Math.round(at.y * Z), at.down]);
        if (skip && !check) copyFileSync(join(dir, String(n - 1).padStart(4, '0') + '.jpg'), join(dir, String(n).padStart(4, '0') + '.jpg'));
        else if (!check) await page.screenshot({path: join(dir, String(n).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 93, scale: 'device'});
        else if (n % every === 0) tiles.push([n, at.x * Z, at.y * Z, (await page.screenshot({type: 'jpeg', quality: 80})).toString('base64')]);
    }
    const S = shot.speed || 1, [snd, peak, ctxs] = await box.evaluate(([a, b, ms]) => __sound(a, b, ms), [waited + warm * S, waited + (warm + len) * S, MS]);
    if (check) {
        const sheet = await browser.newPage({viewport: {width: 1920, height: Math.ceil(tiles.length / 3) * 323}});
        await sheet.setContent('<body style="margin:0;display:grid;grid-template-columns:repeat(3,640px)">' + tiles.map(([n, x, y, b]) => `<svg viewBox="0 0 ${W} ${H}" width=640 height=323><image href="data:image/jpeg;base64,${b}" width=${W} height=${H} /><circle cx=${x} cy=${y} r=14 fill=none stroke=#f0f stroke-width=7 /><text x=20 y=60 font-size=50 fill=#f0f>${n}</text></svg>`).join(''));
        await sheet.waitForTimeout(400); mkdirSync(join(BUILD, 'check'), {recursive: true}); await sheet.screenshot({path: join(BUILD, 'check', name + '.jpg'), type: 'jpeg', quality: 85}); await sheet.close();
        writeFileSync(join(BUILD, 'check', name + '.wav'), wav(snd));
    } else { writeFileSync(join(dir, 'sound.wav'), wav(snd)); writeFileSync(join(dir, 'shot.json'), JSON.stringify({len, mouse})); }
    await page.close();
    console.log(`${name}: ${len} frames in ${((Date.now() - began) / 1000).toFixed(0)} s, ${ctxs} sound, peak ${peak.toFixed(2)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter(a => !a.startsWith('--')), queue = names.length ? names : Object.keys(shots);
    // a browser each: the pages of one share a single graphics process
    await Promise.all([0, 1, 2, 3].map(async () => {
        const browser = await playwright().chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--font-render-hinting=none', '--autoplay-policy=no-user-gesture-required']});
        for (let n; (n = queue.shift());) await film(browser, n, check).catch(e => console.log(n, 'FAILED', e.message.split('\n')[0]));
        await browser.close();
    }));
}
