// npm run test:voicerecorder — online_voice_recorder.html, in Playwright's Chromium, no server.
// Watch the input tracks directly. Stop, R and Stop & save (also from Pause) must end
// every track before playback, without losing the recording. A cancelled request, late permission,
// interrupted countdown or failed encoder must not leave the microphone open. No real device is used.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const {chromium} = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']});
const errors = [];

async function open(width, height) {
    const p = await browser.newPage({viewport: {width, height}, hasTouch: true, reducedMotion: 'reduce'});
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== 'http://localhost') return route.abort();
        return route.fulfill({path: fileURLToPath(new URL('..' + url.pathname, import.meta.url))});
    });
    await p.addInitScript(() => {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.inputs = [];
        navigator.mediaDevices.getUserMedia = async constraints => {
            const stream = await get(constraints);
            inputs.push(...stream.getAudioTracks());
            return stream;
        };
    });
    await p.goto('http://localhost/tools/online_voice_recorder.html');
    return p;
}

const start = async p => {
    await p.tap('#recBtn');
    await p.waitForSelector('#chipRec:visible');
    assert.equal(await p.evaluate(() => inputs.filter(t => t.readyState === 'live').length), 1);
};
const off = async p => {
    assert.equal(await p.evaluate(() => inputs.filter(t => t.readyState === 'live').length), 0, 'live microphone after Stop');
    assert.equal(await p.locator('#chipMic:visible, #chipRec:visible, #countdown:visible').count(), 0);
    assert.ok(await p.isEnabled('#recBtn') && await p.isDisabled('#stopBtn'));
    assert.equal(await p.getAttribute('#clipBtn', 'data-on'), 'false');
    assert.notEqual(await p.getAttribute('#hint', 'data-tone'), 'warn');
};
const saved = (p, n) => p.waitForFunction(n => document.querySelectorAll('#takeList li').length === n &&
    !document.querySelector('#playBtn').disabled, n);

async function record() {
    const p = await open(390, 664);
    const playY = async () => (await p.locator('#playBtn').boundingBox()).y;
    const y = await playY();
    await start(p);
    await p.waitForTimeout(1400);
    assert.equal(await playY(), y, 'transport moved during capture');
    await p.tap('#stopBtn');
    await off(p);
    await saved(p, 1);
    assert.equal(await playY(), y, 'transport moved after Stop');
    await p.tap('#playBtn');
    assert.equal(await p.getAttribute('#meter', 'aria-label'), 'Playback level');
    await off(p);
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#wavBtn')]);
    const wav = readFileSync(await download.path());
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.ok(wav.length > 44 && wav.subarray(44).some(b => b !== 0), 'WAV has no sound');

    await start(p);
    await p.waitForTimeout(800);
    await p.tap('#pauseBtn');
    assert.equal(await p.evaluate(() => inputs[1].readyState), 'live');
    await p.getByRole('button', {name: /stop & save/i}).tap();
    await off(p);
    await saved(p, 2);
    await p.reload();
    await p.waitForSelector('#takeList li:nth-child(2)');
    await p.click('.take-play');
    await p.waitForSelector('#playBtn:enabled');
    assert.equal(await p.evaluate(() => inputs.length), 0);
    await p.close();
}

async function cancel() {
    const p = await open(1280, 800);
    await p.evaluate(() => {
        const devices = navigator.mediaDevices, get = devices.getUserMedia;
        devices.getUserMedia = c => new Promise(resolve => {
            window.grant = () => resolve(get(c));
            devices.getUserMedia = get;
        });
    });
    await p.click('#recBtn');
    assert.ok(await p.isDisabled('#recBtn'));
    await p.click('#stopBtn');
    await p.evaluate(() => grant());
    await p.waitForFunction(() => inputs.length === 1 && inputs[0].readyState === 'ended');
    await off(p);

    await p.evaluate(() => document.querySelector('#swCount').click());
    await p.click('#recBtn');
    await p.waitForSelector('#countdown:visible');
    await p.keyboard.press('Escape');
    await off(p);
    await p.waitForTimeout(1400);
    assert.equal(await p.locator('#takeList li').count(), 0);
    await p.evaluate(() => document.querySelector('#swCount').click());
    await start(p);
    await p.waitForTimeout(800);
    await p.keyboard.press('r');
    await off(p);
    await saved(p, 1);

    // A disconnected track finishes the take, including its last block of samples.
    await start(p);
    await p.waitForTimeout(800);
    await p.evaluate(() => {
        const input = inputs[inputs.length - 1];
        input.stop();
        input.dispatchEvent(new Event('ended'));
    });
    await off(p);
    await saved(p, 2);

    await p.evaluate(() => { MediaRecorder.prototype.start = () => { throw new Error('test failure'); }; });
    await p.click('#recBtn');
    await p.getByText(/Recording could not start/).waitFor();
    await off(p);
    assert.equal(await p.locator('#takeList li').count(), 2);

    await p.evaluate(() => {
        window.prompts = 0;
        navigator.mediaDevices.getUserMedia = async () => {
            prompts++;
            throw new DOMException('Denied', 'NotAllowedError');
        };
    });
    await p.click('#recBtn');
    await p.getByText(/Microphone blocked/i).waitFor();
    assert.equal(await p.evaluate(() => prompts), 1, 'asked again after refusal');
    await off(p);
    await p.close();
}

try {
    await record();
    await cancel();
    assert.deepEqual(errors, []);
    console.log('Voice Recorder: input tracks, playback, export, saved takes, cancellation and errors passed');
} finally {
    await browser.close();
}
