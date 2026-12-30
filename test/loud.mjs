// A tool whose job is sound is heard on an iPhone whose silent switch is on, and keeps its microphone.
//   node test/loud.mjs                  # every tool with sound, about 15 seconds
//   node test/loud.mjs timer overtone   # named tools only
//
// Safari mutes Web Audio with the silent switch unless navigator.audioSession.type is 'playback'; under 'playback' it refuses
// the microphone and ends a running recording. loud.js (its header says how) minds both.
// Promises: (1) every tool with an AudioContext loads loud.js, sets the type itself, or stands in QUIET with the reason;
// (2) a page with loud.js is 'playback' once it makes sound, 'auto' while a microphone is asked for or open, 'playback' again
// after it; the camera changes nothing; (3) the microphone buttons work after sound was played; (4) alarms, and the reaction tests by
// ear, are 'playback' only while they need it.
// Not promised: that it is heard. Chromium has no audioSession, so it is played by a stand-in that follows the W3C draft
// and WebKit's refusal; the sound itself needs an iPhone. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const QUIET = {
    app_creator: 'a beep when the app is ready', chord_identifier: 'only listens', code_minifier: 'a click beside the work',
    decision_wheel: 'ticks beside a wheel one sees', drawing_for_kids: 'brush sounds beside the drawing', gptranslator: 'wakes the audio device before speech',
    online_dice_roller: 'knocks beside dice one sees', online_webcam_filters: 'only listens', pomodoro_timer: 'a chime people mix with their own music', sleeve: 'only decodes; plays through <audio>',
    temperature_converter: 'a click beside the work', todo_list: 'clicks and a chime beside the list', workout_rep_counter: 'beeps under the music people train to'
};
const names = process.argv.slice(2), SHARED = /<script src="\.\.\/loud\.js"><\/script>/;
const tools = JSON.parse(readFileSync(join(ROOT, 'data/tools.json'))).filter(e => !names.length || names.includes(e.id))
    .map(e => ({id: e.id, url: e.url.split('?')[0]})).filter(e => existsSync(join(ROOT, e.url)))
    .map(e => ({...e, src: readFileSync(join(ROOT, e.url), 'utf8')})).filter(e => /AudioContext/.test(e.src));
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL ' + what); } };

for (const {id, src} of tools) {
    const sets = SHARED.test(src) || /audioSession\.type\s*=/.test(src);
    check(sets || QUIET[id], `${id}: makes sound, but not on an iPhone in silent mode: load loud.js, or give the reason in QUIET`);
    check(!(sets && QUIET[id]), `${id}: stands in QUIET and sets the type`);
    if (SHARED.test(src)) check(src.search(SHARED) < src.search(/AudioContext/), `${id}: loud.js comes after the page's own sound`);
}

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://localhost:${server.address().port}/`;

const iphone = () => {
    let type = 'auto';
    const live = [], real = MediaDevices.prototype.getUserMedia;
    window.__s = {log: [], refused: 0, cut: 0, open: () => live.filter(t => t.readyState === 'live').length};
    Object.defineProperty(navigator, 'audioSession', {value: {
        get type() { return type; },
        set type(t) { if (t === type) return; type = t; __s.log.push(t); if (t === 'playback') for (const m of live) if (m.readyState === 'live') { __s.cut++; m.stop(); } }
    }});
    MediaDevices.prototype.getUserMedia = async function (want) {
        if (want.audio && type === 'playback') { __s.refused++; throw new DOMException('AudioSession category is not compatible with audio capture', 'InvalidStateError'); }
        const stream = await real.call(this, want);
        live.push(...stream.getAudioTracks());
        return stream;
    };
};

const type = p => p.evaluate(() => navigator.audioSession.type);
const until = (p, want) => p.waitForFunction(w => navigator.audioSession.type === w, want, {timeout: 6000, polling: 50}).then(() => true, () => false);
const sound = p => p.evaluate(() => { new AudioContext(); });
const click = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
// Sound first, then the page's own microphone button: it must open, and stay open.
const mic = (on, off) => async (p, id) => {
    await sound(p); await click(p, on);
    check(await p.waitForFunction(() => __s.open(), null, {timeout: 6000}).then(() => true, () => false), `${id}: the microphone does not open after sound was played`);
    await p.waitForTimeout(300);
    check(await type(p) === 'auto', `${id}: '${await type(p)}' while the microphone is open`);
    if (off) { await click(p, off); check(await until(p, 'playback'), `${id}: not 'playback' again after the microphone`); }
};
const plays = sel => async (p, id) => { await click(p, sel); check(await until(p, 'playback'), `${id}: its Play button does not make it 'playback'`); };
const byEar = area => async (p, id) => {
    const start = () => p.locator(area).click({position: {x: 30, y: 30}});
    await start(); await p.waitForTimeout(150);
    check(await type(p) === 'auto', `${id}: 'playback' in the test by eye`);
    await p.reload({waitUntil: 'load'}); await click(p, '[data-mode=sound]'); await start();
    check(await until(p, 'playback'), `${id}: not 'playback' in the test by ear`);
};
const own = {
    focus_noise: plays('#play'), metronome: plays('#play'),
    overtone: mic('#mic', '#mic'), radial_spectrum_visualizer: mic('#micBtn'), audio_pitch_shifter: mic('#micbtn', '#micbtn'),
    everything_converter: mic('#recordBtn', '#recordBtn'), pocket: mic('#go'), online_voice_recorder: mic('#recBtn', '#stopBtn'),
    async timer(p, id) {
        await p.fill('#len', '2s'); await click(p, '#start'); await p.waitForTimeout(400);
        check(await type(p) === 'auto', `${id}: 'playback' before the alarm rings`);
        check(await until(p, 'playback'), `${id}: the alarm is not 'playback'`);
        await click(p, '#pause'); check(await until(p, 'auto'), `${id}: still 'playback' after the alarm was stopped`);
    },
    async clock(p, id) {
        await click(p, '#test'); check(await type(p) === 'playback', `${id}: Test sound is not 'playback'`);
        check(await until(p, 'auto'), `${id}: still 'playback' after Test sound`);
    },
    reaction_time_trainer: byEar('#area'), the_gap: byEar('#surface')
};

const browser = await chromium.launch({args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']});
const todo = tools.filter(t => SHARED.test(t.src) || own[t.id]);
const seen = todo.length;
await Promise.all(Array.from({length: 4}, async () => {
    for (let t; t = todo.shift();) {
        const context = await browser.newContext({viewport: {width: 390, height: 780}}), p = await context.newPage(), errors = [];
        await context.addInitScript(iphone);
        await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== 'localhost', r => r.abort());
        try {
            await p.goto(base + t.url, {waitUntil: 'load', timeout: 20000});
            p.on('pageerror', e => errors.push(e.message));
            if (own[t.id]) await own[t.id](p, t.id);
            if (SHARED.test(t.src)) {
                await p.goto(base + t.url, {waitUntil: 'load', timeout: 20000});
                const r = await p.evaluate(async () => {
                    const s = navigator.audioSession, out = {};
                    new AudioContext(); out.sound = s.type;
                    const cam = await navigator.mediaDevices.getUserMedia({video: true}); out.camera = s.type; cam.getTracks().forEach(x => x.stop());
                    const a = navigator.mediaDevices.getUserMedia({audio: true}); out.asked = s.type;
                    const one = await a, two = await navigator.mediaDevices.getUserMedia({audio: true}); out.open = s.type;
                    one.getTracks().forEach(x => x.stop()); new AudioContext(); out.half = s.type;
                    two.getTracks().forEach(x => x.stop()); out.after = s.type;
                    return out;
                });
                check(JSON.stringify(Object.values(r)) === '["playback","playback","auto","auto","auto","playback"]', `${t.id}: ${JSON.stringify(r)}`);
            }
            const s = await p.evaluate(() => [__s.refused, __s.cut]);
            check(!s[0] && !s[1], `${t.id}: microphone refused ${s[0]} times, cut off ${s[1]} times`);
            check(!errors.length, `${t.id}: ${errors[0]}`);
        } catch (e) { check(false, `${t.id}: ${e.message.split('\n')[0]}`); }
        await context.close();
    }
}));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : `ok: ${tools.length} tools with sound, ${seen} tried in the browser`);
process.exit(failed ? 1 : 0);
