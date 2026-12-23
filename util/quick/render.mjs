// Step 4: draws every frame of trailer.html and joins them with build/soundtrack.wav into build/one_quick_thing.mp4.
//
//   node util/quick/render.mjs                      the whole film
//   node util/quick/render.mjs --stills 0.5,4.2,7   only these moments, as build/look.jpg
import {execFileSync, spawn} from 'child_process';
import {createServer} from 'http';
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {join} from 'path';
import {REPO, playwright} from '../dot/film.mjs';
import {BUILD, PLAN} from './film.mjs';

const plan = JSON.parse(readFileSync(join(REPO, 'util/quick', PLAN + '.json')));
plan.length = plan.cuts.reduce((a, k) => a + k.secs, 0);
const OUT = PLAN === 'plan' ? 'one_quick_thing' : PLAN, SOUND = PLAN === 'plan' ? 'soundtrack.wav' : PLAN + '.wav';
const TYPES = {html: 'text/html', svg: 'image/svg+xml', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    try { const body = readFileSync(join(REPO, path)); r.writeHead(200, {'content-type': TYPES[path.split('.').pop()] || 'application/octet-stream'}); r.end(body); } catch (e) { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise(ok => server.once('listening', ok));
const browser = await playwright().chromium.launch({args: ['--font-render-hinting=none']});
async function open() {
    const page = await browser.newPage({viewport: {width: 1920, height: 1080}});
    page.on('pageerror', e => { console.error(e.message); process.exit(1); });
    await page.goto(`http://127.0.0.1:${server.address().port}/util/quick/trailer.html?plan=${PLAN}`);
    await page.waitForFunction('window.ready');
    return page;
}
const draw = async (page, t) => Buffer.from(await page.evaluate(async t => { await renderAt(t); return jpeg(); }, t), 'base64');

const at = process.argv.indexOf('--stills');
if (at > 0) {
    const page = await open(), dir = join(BUILD, 'look'); rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true});
    const times = process.argv[at + 1].split(',').map(Number);
    for (const [i, t] of times.entries()) writeFileSync(join(dir, String(i).padStart(3, '0') + '.jpg'), await draw(page, t));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, '%03d.jpg'), '-vf', `scale=640:-1,tile=3x${Math.ceil(times.length / 3)}`, '-frames:v', '1', join(BUILD, 'look.jpg')]);
} else {
    const total = Math.round(plan.length * plan.fps), dir = join(BUILD, 'frames'), WORKERS = 4, began = Date.now(); let next = 0;
    rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true});
    await Promise.all(Array.from({length: WORKERS}, async () => {
        const page = await open();
        while (next < total) { const from = next; next += 30; for (let n = from; n < Math.min(total, from + 30); n++) writeFileSync(join(dir, String(n).padStart(5, '0') + '.jpg'), await draw(page, n / plan.fps)); }
    }));
    console.log(`${total} frames in ${((Date.now() - began) / 1000).toFixed(0)} s`);
    await new Promise((ok, no) => spawn('ffmpeg', ['-v', 'error', '-y', '-framerate', String(plan.fps), '-i', join(dir, '%05d.jpg'), '-i', join(BUILD, SOUND), '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-crf', '21', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', join(BUILD, OUT + '.mp4')], {stdio: 'inherit'}).on('close', c => c ? no(new Error('ffmpeg ' + c)) : ok()));
    console.log(`build/${OUT}.mp4`);
}
await browser.close(); server.close();
