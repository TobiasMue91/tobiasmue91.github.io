// Step 3: draws every frame of trailer.html and joins them with build/soundtrack.wav into build/ai_made_this.mp4.
//
//   node util/reddit/render.mjs                      the whole film
//   node util/reddit/render.mjs --stills 0.5,4.2,7   only these moments, as build/look.jpg
import {execFileSync, spawn} from 'child_process';
import {createServer} from 'http';
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {join} from 'path';
import {REPO, playwright} from '../dot/film.mjs';
const BUILD = join(REPO, 'util/reddit/build');

const plan = JSON.parse(readFileSync(join(REPO, 'util/reddit/plan.json')));
plan.length = plan.beats * 60 / plan.bpm;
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
    await page.goto(`http://127.0.0.1:${server.address().port}/util/reddit/trailer.html`);
    await page.waitForFunction('window.ready');
    return page;
}
for (const [kind, name] of [['games', 'GAMES'], ['tools', 'TOOLS']]) {
    const have = Math.floor(JSON.parse(readFileSync(join(REPO, `data/${kind}.json`))).length / 10) * 10, said = +new RegExp(`(\\d+)\\+\\* ${name}`).exec(JSON.stringify(plan.say))[1];
    if (have !== said) throw new Error(`plan.json says ${said}+ ${kind}, the catalogue has ${have}+`);
}
const twice = plan.cuts.map(c => c.shot).filter((s, i, all) => all.indexOf(s) < i);
if (twice.length) throw new Error('shown twice: ' + twice);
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
    await new Promise((ok, no) => spawn('ffmpeg', ['-v', 'error', '-y', '-framerate', String(plan.fps), '-i', join(dir, '%05d.jpg'), '-i', join(BUILD, 'soundtrack.wav'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', join(BUILD, 'ai_made_this.mp4')], {stdio: 'inherit'}).on('close', c => c ? no(new Error('ffmpeg ' + c)) : ok()));
    console.log('build/ai_made_this.mp4');
}
await browser.close(); server.close();
