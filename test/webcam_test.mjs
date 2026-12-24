// Webcam and mic test (tools/webcam_test.html): npm run test:webcam [-- --core]
// Promises: a voice is told from a hum, a knock and an empty room, and "good" from quiet, cut off and noisy, on signals made here;
// a covered lens, a window behind the head and a dark room are told from a good picture; every way a browser refuses a device gets
// its own reason, and the steps name the visitor's browser and system; the sentence never says "see" or "hear" without a result.
// In Chromium, with its pretend camera and microphone and every other host blocked: one tap leads to both verdicts, one missing
// device does not cost the other, "Hear yourself" plays what is on the strip and the page does not listen to itself meanwhile,
// "Turn off" and leaving stop the devices, a device pulled out or muted is said so, and nothing leaves the page.
// Not promised: that the steps still match the newest menus of browsers and systems, and anything that needs a real device.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url), html = readFileSync(new URL('tools/webcam_test.html', root), 'utf8');
const AV = new Function(html.match(/\/\*core\*\/([\s\S]*?)\/\*end core\*\//)[1] + ';return AV')();
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

// ---- sound: blocks of 50 ms at 16 kHz -------------------------------------------------------------------------------
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const amp = d => 10 ** (d / 20);
const hiss = d => Float32Array.from({length: 800}, () => (rnd() * 2 - 1) * amp(d) * Math.sqrt(3));
const tone = (d, clip = 1) => Float32Array.from({length: 800}, (_, i) => Math.max(-clip, Math.min(clip, Math.sin(i * .07) * amp(d) * Math.SQRT2)));
const add = (a, b) => a.map((x, i) => Math.max(-1, Math.min(1, x + b[i])));
// speech as a level meter sees it: syllables of 150 ms, a breath now and then
const talk = (d, room, secs = 8) => Array.from({length: secs * 20}, (_, i) => AV.block(i < 20 || i % 40 > 34 || i % 4 === 3 ? hiss(room) : add(tone(d + (i % 3) * 2 - 2), hiss(room))));
ok('a block: level of a full sine is -3 dBFS, silence is -100', () => {
    assert.ok(Math.abs(AV.block(tone(-3.01)).db + 3.01) < .1); assert.deepEqual(AV.block(new Float32Array(800)), {db: -100, peak: 0, cut: false});
    assert.equal(AV.block(tone(6)).cut, true); assert.equal(AV.block(tone(-6)).cut, false);
});
ok('voices: good, quiet, cut off, noisy', () => {
    for (const [d, room, is] of [[-20, -65, 'good'], [-30, -60, 'good'], [-15, -80, 'good'], [-46, -80, 'quiet'], [-52, -75, 'quiet'], [3, -70, 'loud'], [-22, -36, 'noisy']]) assert.equal(AV.hear(talk(d, room)).is, is, `${d} over ${room}`);
    const h = AV.hear(talk(-20, -65)); assert.ok(h.level > -23 && h.level < -17 && h.noise < -60);
});
ok('a few cut moments do not make a voice too loud', () => { const t = talk(-14, -70); for (const i of [30, 61, 90]) t[i] = AV.block(tone(6)); assert.equal(AV.hear(t).is, 'good'); });
ok('no voice: an empty room, a hum, one knock, pure silence', () => {
    const room = d => Array.from({length: 200}, () => AV.block(hiss(d)));
    assert.equal(AV.hear(room(-60)).is, 'wait'); assert.equal(AV.hear(room(-30)).is, 'wait');
    const knock = room(-60); for (const i of [90, 91, 92]) knock[i] = AV.block(tone(-10)); assert.equal(AV.hear(knock).is, 'wait');
    const zero = AV.block(new Float32Array(800)); assert.equal(AV.hear(Array(80).fill(zero)).is, 'dead'); assert.equal(AV.hear(Array(20).fill(zero)).is, 'wait'); assert.equal(AV.hear([]).is, 'wait');
});

// ---- pictures: 48 x 27, a wall, a face in the middle -----------------------------------------------------------------
const scene = (wall, face, noise = 3) => { const p = new Uint8ClampedArray(48 * 27 * 4); for (let y = 0; y < 27; y++) for (let x = 0; x < 48; x++) { const v = ((x - 24) / 7) ** 2 + ((y - 13) / 8) ** 2 < 1 ? face : wall, i = (y * 48 + x) * 4; p[i] = p[i + 1] = p[i + 2] = v + (rnd() - .5) * noise; p[i + 3] = 255; } return AV.light(p, 48, 27); };
ok('pictures: good, light behind, dark, covered, one colour, stuttering, standing still', () => {
    const cases = [[scene(180, 160), 30, 'good'], [scene(60, 140), 30, 'good'], [scene(170, 75), 30, 'good', 'dark skin in an evenly lit room'], [scene(215, 45), 30, 'good', 'very dark skin before a white wall'], [scene(90, 35), 30, 'good', 'dark skin, dim evening room'], [scene(253, 45), 30, 'behind'], [scene(40, 30), 30, 'dark'], [scene(2, 2), 30, 'black'], [scene(120, 120, 1), 30, 'flat'], [scene(180, 160), 8, 'slow'], [scene(180, 160), 0, 'still'], [scene(180, 160), null, 'good']];
    for (const [l, fps, want, why = ''] of cases) assert.equal(AV.see(l, fps), want, want + ' ' + why + JSON.stringify(l));
});

// ---- reasons and steps ---------------------------------------------------------------------------------------------
const UA = {
    winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
    winFox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:142.0) Gecko/20100101 Firefox/142.0',
    macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
    iphoneInsta: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 380.0.0.28.88',
    android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    samsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36'
};
ok('browser and system by their names', () => {
    const want = {winChrome: 'windows Chrome', winEdge: 'windows Edge', winFox: 'windows Firefox', macSafari: 'mac Safari', iphone: 'ios Safari', iphoneChrome: 'ios Chrome', android: 'android Chrome', samsung: 'android Samsung Internet'};
    for (const k in want) { const e = AV.env(UA[k]); assert.equal(`${e.os} ${e.name}`, want[k]); assert.equal(e.inApp, false); }
    assert.equal(AV.env(UA.macSafari, 5).os, 'ios', 'an iPad calls itself a Mac'); assert.equal(AV.env(UA.iphoneInsta).inApp, true);
});
ok('every refusal has its reason', () => {
    const E = (name, message = '') => ({name, message}), c = AV.cause;
    assert.deepEqual([c(E('NotAllowedError', 'Permission denied'), 'denied'), c(E('NotAllowedError', 'Permission dismissed'), 'prompt'), c(E('NotAllowedError', 'Permission denied by system'), 'granted'), c(E('NotAllowedError', ''), 'granted'), c(E('NotAllowedError', 'The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.'), 'prompt')], ['blocked', 'closed', 'system', 'system', 'blocked']);
    assert.deepEqual([c(E('NotFoundError')), c(E('OverconstrainedError')), c(E('NotReadableError', 'Could not start video source')), c(E('AbortError')), c(E('TypeError')), c(null, undefined, {api: false}), c(null, undefined, {api: false, inApp: true})], ['none', 'none', 'busy', 'busy', 'other', 'noapi', 'inapp']);
});
ok('the steps fit the browser and system, and no other', () => {
    const steps = (why, kind, ua) => { const h = AV.help(why, kind, AV.env(UA[ua])); assert.ok(h.say && h.steps.length); return h.say + ' ' + h.steps.join(' '); };
    for (const ua in UA) for (const kind of ['camera', 'microphone']) for (const why of ['closed', 'blocked', 'system', 'none', 'busy', 'inapp', 'noapi', 'other']) {
        const t = steps(why, kind, ua); assert.ok(!/undefined|\[object/.test(t), t);
        assert.ok(!(kind === 'microphone' ? /\bcamera\b/i : /\bmicrophone\b/i).test(t), `${why} ${kind} ${ua} speaks of the other device: ${t}`);
        if (!/^win/.test(ua)) assert.ok(!/Windows|Device Manager/.test(t), t);
        if (/^(iphone|android|samsung)/.test(ua) && why === 'blocked') assert.ok(!/\bclick\b|menu bar/i.test(t), t);
    }
    assert.match(steps('system', 'camera', 'winChrome'), /Privacy & security › Camera/); assert.match(steps('blocked', 'microphone', 'macSafari'), /Safari › Settings › Websites › Microphone/);
    assert.match(steps('blocked', 'camera', 'iphoneChrome'), /Settings app › Apps › Chrome/); assert.match(steps('blocked', 'camera', 'winFox'), /×/); assert.match(steps('inapp', 'camera', 'iphoneInsta'), /Safari/);
});
ok('the sentence claims only what has a result, and names what is wrong', () => {
    for (const see of [undefined, 'wait', 'yes', 'no']) for (const hear of [undefined, 'wait', 'yes', 'no']) for (const s of [undefined, 'both', 'one', 'none']) {
        const t = AV.line(see, hear, s);
        if (/Others can see|not see you\./.test(t)) assert.ok(see === 'yes' || see === 'no', `${see} ${hear}: ${t}`);
        if (/^Others can (see and )?hear/.test(t)) assert.equal(hear, 'yes', t);
        if (/^Others can see/.test(t)) assert.equal(see, 'yes', t);
        if (see === 'no') assert.match(t, /not see|neither|cannot see/); if (hear === 'no' && see && see !== 'wait') assert.match(t, /not hear|nor hear|cannot see you yet/);
    }
    assert.equal(AV.line('yes', 'yes', 'both'), 'Others can see and hear you. You can hear them.'); assert.equal(AV.line('yes', 'more'), 'Others can see you. Keep talking.'); assert.equal(AV.line('yes', 'wait', undefined, ['behind']), 'Others can see you, but your face is hard to see. Now say something.'); assert.equal(AV.line('yes', 'no'), 'Others can see you, but not hear you.');
    assert.equal(AV.line('yes', 'yes', undefined, ['behind', 'quiet']), 'Others can see and hear you, but your face is hard to see and your voice is very quiet.');
    assert.equal(AV.line('yes', 'yes', undefined, ['good']), 'Others can see and hear you.');
});
ok('refused both: the steps name both', () => { for (const ua in UA) { const t = AV.help('blocked', 'camera', AV.env(UA[ua]), true).steps.join(' '); assert.match(t, /camera/i); assert.match(t, /microphone/i, ua + t); } });

// ---- the page in Chromium --------------------------------------------------------------------------------------------
if (!process.argv.includes('--core')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const server = createServer((q, r) => { try { const p = new URL(q.url, 'http://x').pathname; r.writeHead(200, {'content-type': /js$/.test(p) ? 'text/javascript' : /json$/.test(p) ? 'application/json' : /svg$/.test(p) ? 'image/svg+xml' : 'text/html'}).end(readFileSync(new URL('.' + p, root))); } catch { r.writeHead(404).end(); } });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/`, errors = [], out = [];
    const browser = await chromium.launch({args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=user-gesture-required']});
    // The voice is made in the page: Chromium's own pretend microphone only beeps once a second.
    const VOICE = `{const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.asks=[];window.voice??=.25;navigator.mediaDevices.getUserMedia=async o=>{asks.push(Object.keys(o).sort().join('+'));
        const s=o.video?await real({video:o.video}):new MediaStream();if(o.audio){const c=new AudioContext(),g=c.createGain(),v=c.createOscillator(),d=c.createMediaStreamDestination();v.frequency.value=180;v.connect(g);g.connect(d);v.start();window.mouth=setInterval(()=>g.gain.value=Date.now()%200<150&&Date.now()%2000<1700?voice:0.0005,20);s.addTrack(window.mic=d.stream.getAudioTracks()[0])}return s}}`;
    async function open(init, o = {}) {
        const c = await browser.newContext({viewport: {width: 390, height: 664}, permissions: ['camera', 'microphone'], ...o});
        await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => { out.push(r.request().url()); return r.abort(); });
        if (init) await c.addInitScript(init);
        const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (r.method() !== 'GET') out.push(r.url()); }); await p.goto(base + 'tools/webcam_test.html');
        return Object.assign(p, {line: t => p.waitForFunction(t => document.querySelector('#line').textContent === t, t, {timeout: 15000}), say: id => p.locator(`#${id} .say`).first().innerText(), kind: async id => (await p.locator('#' + id).getAttribute('class')).replace(/card ?/, '')});
    }
    const refuse = (v, a, perm = 'prompt') => `{const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.asks=[];navigator.mediaDevices.getUserMedia=async o=>{asks.push(Object.keys(o).sort().join('+'));for(const n of [o.video&&${JSON.stringify(v)},o.audio&&${JSON.stringify(a)}])if(n)throw new DOMException(n[1]||'',n[0]);return real(o)};navigator.permissions.query=async()=>({state:'${perm}'})}`;
    const cases = {
        async 'one tap, both verdicts; hear yourself; turn off'() {
            const p = await open(VOICE); assert.equal(await p.locator('#copy').isVisible(), false);
            await p.click('#go'); await p.line('Others can see and hear you.');
            await p.waitForFunction(() => / fps$/.test(document.querySelector('#video .fact').textContent));
            assert.deepEqual([await p.kind('video'), await p.kind('audio'), await p.evaluate(() => asks)], ['ok', 'ok', ['audio+video']]);
            assert.match(await p.locator('#video .fact').innerText(), /^\d+ × \d+ · \d+ fps$/);
            const frames = await p.evaluate(() => { const c = document.querySelector('#hear').getBoundingClientRect(); return c.bottom <= innerHeight; }); assert.ok(frames, '"Hear yourself" is on a phone\'s first screen');
            const plays = await p.evaluate(() => { let peak = 0; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { const d = this.buffer.getChannelData(0); for (const x of d) peak = Math.max(peak, Math.abs(x)); window.took = {peak, secs: this.buffer.duration}; return start.apply(this, a); }; document.querySelector('#hear').click(); const before = blocks.length; return new Promise(r => setTimeout(() => r({...took, grew: blocks.length - before, text: document.querySelector('#hear').textContent}), 700)); });
            assert.ok(plays.peak > .2 && plays.secs > 1 && plays.secs <= 6, JSON.stringify(plays)); assert.equal(plays.grew, 0); assert.match(plays.text, /Stop/);
            await p.click('#hear'); assert.match(await p.locator('#hear').innerText(), /Hear yourself/);
            const pin = parseFloat(await p.evaluate(() => $('pin').style.left)); assert.ok(pin > 35 && pin < 87, 'the voice is marked where the scale says good: ' + pin); assert.equal(await p.getAttribute('#sum', 'class'), 'part', 'not green before the speakers are answered'); assert.equal(await p.locator('#them').isVisible(), true);
            const tracks = await p.evaluateHandle(() => [track.video, track.audio]); await p.click('#stop');
            assert.deepEqual(await tracks.evaluate(t => t.map(x => x.readyState)), ['ended', 'ended']); assert.match(await p.locator('#line').textContent(), /see and hear you/, 'the verdict stays');
            assert.equal(await p.locator('#go').innerText(), 'Test again');
            await p.click('#them'); await p.click('[data-heard=both]'); assert.deepEqual([await p.getAttribute('#sum', 'class'), await p.locator('#line').textContent()], ['ok', 'Others can see and hear you. You can hear them.']);
        },
        async 'the copied result holds the facts'() {
            const p = await open(VOICE); await p.context().grantPermissions(['clipboard-read', 'clipboard-write', 'camera', 'microphone']); await p.click('#go'); await p.line('Others can see and hear you.'); await p.waitForFunction(() => is.video.fps); await p.click('#copy');
            const t = await p.evaluate(() => navigator.clipboard.readText()); assert.match(t, /Camera: .*\d+ × \d+, \d+ fps/); assert.match(t, /Microphone: .*voice -\d+ dBFS/); assert.match(t, /Chrome/);
        },
        async 'the browser turns a quiet voice up: the verdict comes late, changes once and says why'() {
            const p = await open('window.voice=.006;' + VOICE); await p.evaluate(() => { window.seen = []; new MutationObserver(() => { const t = document.querySelector('#audio .say').textContent; if (seen.at(-1) !== t) seen.push(t); }).observe(document.querySelector('#audio'), {subtree: true, childList: true, characterData: true}); });
            await p.click('text=Only the mic'); await p.waitForFunction(() => is.audio.flaw === 'quiet', null, {timeout: 20000}); await p.evaluate(() => window.voice = .25); await p.waitForFunction(() => is.audio.heard === 'yes' && !is.audio.flaw, null, {timeout: 15000});
            assert.match(await p.locator('#audio .note').innerText(), /turned a quiet voice up/); assert.equal((await p.evaluate(() => seen)).filter(t => /^Your voice/.test(t)).length, 2);
        },
        async 'the copied text keeps a microphone tried before'() {
            const p = await open(VOICE); await p.context().grantPermissions(['clipboard-read', 'clipboard-write', 'camera', 'microphone']);
            await p.evaluate(() => { is.audio = {name: 'Old headset', note: 'pure silence', heard: 'no'}; return start(['audio']); }); await p.line('Others can hear you.'); await p.click('#copy');
            assert.match(await p.evaluate(() => navigator.clipboard.readText()), /Old headset - pure silence\nMicrophone: .*voice/);
        },
        async 'only the mic asks for the mic alone'() { const p = await open(VOICE); await p.click('text=Only the mic'); await p.line('Others can hear you.'); assert.deepEqual(await p.evaluate(() => asks), ['audio']); assert.equal(await p.kind('video'), ''); },
        async 'a missing camera does not cost the mic'() { const p = await open(refuse(['NotFoundError'], null)); await p.click('#go'); await p.waitForFunction(() => is.audio.heard && is.video.why); assert.equal(await p.say('video'), 'No camera was found.'); assert.deepEqual(await p.evaluate(() => [asks, !!track.audio]), [['audio+video', 'video', 'audio'].sort(), true].map((x, i) => i ? x : ['audio+video', ...(['video', 'audio'])])); },
        async 'a camera that refuses a large picture is asked for a small one'() { const p = await open(`{const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async o=>{if(o.video&&o.video!==true)throw new DOMException('Could not start video source','NotReadableError');return real(o)}}`); await p.click('#go'); await p.waitForFunction(() => is.video.seen === 'yes'); },
        async 'said no: asked once, the steps once, for both'() { const p = await open(refuse(['NotAllowedError', 'Permission denied'], ['NotAllowedError', 'Permission denied'], 'denied')); await p.click('#go'); await p.line('Others can neither see nor hear you yet.'); assert.deepEqual(await p.evaluate(() => asks), ['audio+video']); assert.match(await p.say('video'), /blocks the camera/); assert.equal(await p.locator('#video li').count(), 3); assert.equal(await p.locator('#go').isVisible(), false, 'one way to try again'); assert.equal(await p.locator('#audio li').count(), 0); await p.click('#video .note button'); await p.waitForFunction(() => asks.length === 2 && is.video.why); assert.deepEqual(await p.evaluate(() => asks), ['audio+video', 'audio+video']); assert.equal(await p.locator('#video .fact').innerText(), 'still the same'); },
        async 'no camera support at all'() { const p = await open('delete Navigator.prototype.mediaDevices'); await p.click('#go'); await p.line('Others can neither see nor hear you yet.'); assert.match(await p.say('audio'), /cannot use a microphone/); },
        async 'pulled out, and muted by the system'() {
            const p = await open(VOICE); await p.click('#go'); await p.line('Others can see and hear you.');
            await p.evaluate(() => track.video.dispatchEvent(new Event('ended'))); await p.line('Others can hear you, but not see you.'); assert.match(await p.say('video'), /unplugged/);
            await p.evaluate(() => Object.defineProperty(track.audio, 'muted', {value: true})); await p.line('Others can neither see nor hear you yet.'); assert.match(await p.say('audio'), /muted/);
        },
        async 'speakers: left, right, and the answer'() { const p = await open(); await p.click('#play'); await p.waitForSelector('#L.on'); await p.waitForSelector('#R.on'); await p.click('text=Only one'); assert.equal(await p.kind('sound'), 'warn'); await p.click('#play'); await p.click('[data-heard=both]'); assert.equal(await p.say('sound'), 'Both sides work.'); await p.click('#L'); await p.waitForSelector('#L.on'); assert.equal(await p.kind('sound'), 'ok', 'one side alone asks nothing'); },
        async 'leaving turns everything off'() { const p = await open(VOICE); await p.click('#go'); await p.line('Others can see and hear you.'); const t = await p.evaluateHandle(() => [track.video, track.audio]); await p.evaluate(() => dispatchEvent(new Event('pagehide'))); assert.deepEqual(await t.evaluate(t => t.map(x => x.readyState)), ['ended', 'ended']); }
    };
    let bad = 0; const todo = Object.entries(cases);
    await Promise.all([0, 1, 2].map(async () => { for (let c; c = todo.shift();) try { await c[1](); n++; console.log('ok', c[0]); } catch (e) { bad++; console.log('FAIL', c[0], '\n ', e.message.slice(0, 600)); } }));
    await browser.close(); server.close();
    if (errors.length) { bad++; console.log('FAIL errors on the page:', errors); }
    if (out.length) { bad++; console.log('FAIL asked another host or sent something:', out); }
    if (bad) { console.log(`${bad} failed`); process.exit(1); }
}
console.log(`${n} passed`);
