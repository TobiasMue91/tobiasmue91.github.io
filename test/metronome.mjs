// npm run test:metronome — no dependencies or server. Run the exact clock and
// AudioWorklet shipped by tools/metronome.html, including the rendered PCM.
// Optional 'page' uses Playwright Chromium with its own local web server.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createServer } from 'node:http';

const html = readFileSync(new URL('../tools/metronome.html', import.meta.url), 'utf8');
const core = html.split('<script id="core">')[1].split('</script>')[0];
const processor = html.split('id="processor">')[1].split('</script>')[0];
const C = Function(core + '\nreturn Core')();
const base = C.restore();
const config = (patch) => ({ ...base, ...patch });
const run = { start: 120, bars: 0 };
const seq = (clock, n) => Array.from({ length: n }, () => clock.next());
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' != ' + y);

// Independent fixtures: 60 BPM = one beat per second. These are elapsed
// times from Start, including the 50 ms lead before beat one.
function clicks(settings, n) {
    let time = 0.05;
    return seq(new C.Clock(settings), n).map((e) => {
        const hz = e.level < 0 ? 0 : C.tones[settings.sound][e.level][0];
        const pair = [Math.round(time * 1000), hz];
        time += e.seconds;
        return pair;
    });
}
assert.deepEqual(clicks(base, 5), [
    [50, 1500],
    [550, 1000],
    [1050, 1000],
    [1550, 1000],
    [2050, 1500]
]);
assert.deepEqual(clicks(config({ beatsPerBar: 3, subdivision: 2, accents: [2, 0, 1] }), 7), [
    [50, 1500],
    [300, 800],
    [550, 0],
    [800, 0],
    [1050, 1000],
    [1300, 800],
    [1550, 1500]
]);
const six = seq(new C.Clock(config({ beatsPerBar: 6, bpm: 60, subdivision: 3 })), 19);
assert.deepEqual(
    six.filter((e) => e.bar).map((e) => e.beat),
    [0]
);
near(
    six.slice(0, 18).reduce((time, e) => time + e.seconds, 0.05),
    6.05
);
for (const n of [2, 3, 4, 5, 6, 7])
    for (const div of [1, 2, 3, 4])
        for (const bpm of [30, 45, 91, 120, 199, 300]) {
            const events = seq(new C.Clock({ beatsPerBar: n, subdivision: div, bpm }), n * div + 1);
            assert.equal(events.at(-1).bar, true);
            assert.equal(events.filter((e) => e.bar).length, 1);
            assert.equal(events.filter((e) => !e.sub).length, n + 1);
            near(
                events.slice(0, -1).reduce((sum, e) => sum + e.seconds, 0),
                (n * 60) / bpm
            );
        }
for (const [raw, want] of [
    ['  91,5  BPM  ', 92],
    ['45.5', 46],
    ['119.5', 120],
    ['1e2', 100],
    ['30', 30],
    ['300', 300],
    ['120.0 bpm', 120]
]) {
    assert.equal(C.parse(raw).value, want);
}
for (const raw of [
    '',
    '  ',
    '0',
    '0.49',
    '0.5',
    '-1',
    '29',
    '301',
    '1e9',
    '120 hz',
    '30..2',
    '十',
    '🪕',
    '9'.repeat(1e6)
]) {
    assert.ok(C.parse(raw).error);
}
assert.equal(C.parse('3.5', 'stepBars').error, 'Whole bars: 1–64');
for (const [key, [a, b]] of Object.entries(C.limits)) {
    for (const n of [a, b]) assert.equal(C.parse(String(n), key).value, n);
    for (const n of [a - 1, b + 1]) assert.ok(C.parse(String(n), key).error);
}
for (const [lo, hi, name] of [
    [30, 45, 'Grave'],
    [46, 59, 'Largo'],
    [60, 67, 'Adagio'],
    [68, 79, 'Andante'],
    [80, 97, 'Moderato'],
    [98, 111, 'Allegretto'],
    [112, 137, 'Allegro'],
    [138, 159, 'Vivace'],
    [160, 199, 'Presto'],
    [200, 300, 'Prestissimo']
]) {
    assert.equal(C.marking(lo), name);
    assert.equal(C.marking(hi), name);
}
const taps = [];
assert.deepEqual(
    [0, 400, 900, 2900, 4901].map((ms) => C.tap(taps, ms)),
    [null, 150, 133, 62, null]
);
for (let i = 0; i < 20; i++) C.tap(taps, 5000 + i * 500);
assert.equal(taps.length, 8);
assert.equal(C.tap(taps, 15000), 120);
assert.equal(C.tap(taps, 15000), null);
const random = [0.1, 0.25, 0.99];
const gap = new C.Clock(config({ gap: { on: true, percent: 25 }, subdivision: 2 }), null, () => random.shift());
assert.deepEqual(
    seq(gap, 8).map((e) => e.level),
    [2, 0, -1, -1, 1, 0, 1, 0]
);
assert.equal(random.length, 0);
const step = { ...base.trainer, stepBars: 2, stepDelta: 3, stepTarget: 125, stepOnEnd: 'hold' };
const clock = new C.Clock(config({ trainer: step }), run);
const bars = seq(clock, 25).filter((e) => e.bar);
assert.deepEqual(
    bars.map((e) => e.bpm),
    [120, 123, 123, 125, 125, 125]
);
assert.equal(bars.at(-1).action, 'hold');
assert.equal(bars.at(-1).run, null);
const ramp = { ...step, mode: 'ramp', rampStart: 121, rampEnd: 90, rampBars: 4 };
for (const end of ['stop', 'loop', 'hold']) {
    const t = { ...ramp, rampOnEnd: end };
    const c = new C.Clock(config({ trainer: t, bpm: 121 }), { start: 121, bars: 0 });
    const result = seq(c, 17).filter((e) => e.bar || !e.beat);
    assert.deepEqual(
        result.map((e) => e.bpm),
        [121, 113, 106, 98, end === 'loop' ? 121 : 90]
    );
    assert.equal(!!result.at(-1).stop, end === 'stop');
    assert.equal(!!result.at(-1).run, end === 'loop');
    const exact = { ...step, stepOnEnd: end, stepTarget: 126 };
    const last = C.train(exact, { start: 120, bars: 5 });
    assert.equal(last.bpm, end === 'loop' ? 120 : 126);
    assert.equal(last.stop === true, end === 'stop');
}
const grid = new C.Clock(config({ subdivision: 4 }));
const firstPulse = grid.next();
near(firstPulse.seconds + grid.change({ subdivision: 2 }), 0.5);
assert.equal(grid.next().beat, 1);
const seven = new C.Clock(config({ beatsPerBar: 7, accents: [2, 1, 1, 2, 0, 2, 1] }));
assert.deepEqual(
    seq(seven, 8).map((e) => e.level),
    [2, 1, 1, 2, -1, 2, 1, 2]
);
const practice = new C.Clock(
    config({ bpm: 80, trainer: { ...step, stepDelta: 7, stepBars: 1, stepTarget: 100, stepOnEnd: 'stop' } }),
    { start: 80, bars: 0 }
);
assert.deepEqual(
    seq(practice, 17)
        .filter((e) => e.bar || !e.beat)
        .map((e) => e.bpm),
    [80, 87, 94, 100, 100]
);
const edit = new C.Clock(base, run);
edit.next();
edit.change({ bpm: 145 });
assert.equal(edit.run, null);
edit.change({ beatsPerBar: 7, accents: C.pattern(7) });
assert.equal(edit.next().beat, 0);
edit.change({ subdivision: 3 });
assert.equal(edit.next().beat, 1);
assert.deepEqual(
    C.restore({ beatsPerBar: 999, volume: -1, subdivision: 0, accents: [2, 1, 1, 99], trainer: { mode: 'other' } }),
    base
);
for (const settings of [
    base,
    config({ trainer: ramp, sound: 'beep', volume: 0.25, accents: [1, 0, 2, 1], gap: { on: true, percent: 80 } })
])
    assert.deepEqual(C.restore(JSON.parse(JSON.stringify(settings))), settings);

// Web Audio §1.32: process() receives a block at currentFrame. Check both
// audio samples and the timestamps posted to the display. No wall-clock waits.
function render(rate, frames, settings) {
    const events = [];
    const context = {
        currentFrame: 0,
        sampleRate: rate,
        AudioWorkletProcessor: class {
            port = { postMessage: (e) => events.push(e) };
        },
        registerProcessor: (name, cls) => {
            context.Player = cls;
        }
    };
    runInNewContext(core + '\n' + processor, context);
    const player = new context.Player();
    const send = (data) => player.port.onmessage({ data });
    const bank = {};
    for (const sound of Object.keys(C.tones)) {
        bank[sound] = [0, 1, 2].map((n) => C.samples(sound, n, rate));
        for (const samples of bank[sound]) assert.ok(samples.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.81));
    }
    send({ bank, play: settings, id: 1 });
    const audio = new Float32Array(frames);
    for (let i = 0; i < frames; i += 128) {
        context.currentFrame = i;
        player.process([], [[audio.subarray(i, i + 128)]]);
    }
    send({ pause: true });
    const after = new Float32Array(128);
    player.process([], [[after]]);
    assert.ok(after.every((x) => x === 0));
    return { events, audio };
}
for (const rate of [44100, 48000]) {
    const { events, audio } = render(rate, rate * 60, config({ bpm: 137, subdivision: 4, volume: 0.25 }));
    assert.equal(events.length, 137);
    events.forEach((e, i) => {
        const at = Math.round(rate * (0.05 + (i * 60) / 137));
        near(e.time, at / rate);
        assert.equal(audio[at], 0);
        assert.ok(Math.abs(audio[at + 1]) > 0.001);
        assert.equal(e.beat, i % 4);
    });
    const first = rate * 0.05;
    const accent = C.samples('click', 2, rate);
    near(audio[first + 5], accent[5] * 0.25);
    for (let i = 1; i <= 3; i++) assert.ok(audio[Math.round(first + (i * rate * 15) / 137) + 1] !== 0);
    const silent = render(rate, rate, config({ volume: 0 }));
    assert.ok(silent.audio.every((x) => x === 0));
    assert.equal(silent.events.length, 2);
}
console.log('Pass: parsing, v1, meter, taps, gaps, trainers and PCM at 44.1/48 kHz');

if (process.argv.includes('page')) {
    const { chromium } = await import('playwright');
    const server = createServer((req, res) => {
        const files = { '/tools/metronome.html': html, '/related.js': '' };
        res.setHeader('content-type', req.url.endsWith('.js') ? 'application/javascript' : 'text/html');
        res.end(files[req.url] || '');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const errors = [],
            url = 'http://127.0.0.1:' + server.address().port + '/tools/metronome.html';
        page.setDefaultTimeout(4500);
        page.on('pageerror', (e) => errors.push(String(e)));
        page.on('request', (req) => {
            if (
                !req.url().startsWith('blob:') &&
                ![url, url.replace('tools/metronome.html', 'related.js')].includes(req.url())
            )
                errors.push(req.url());
        });
        await page.addInitScript(() => {
            const Worklet = window.AudioWorkletNode;
            window.AudioWorkletNode = class extends Worklet {
                constructor(...args) {
                    super(...args);
                    window.beats = [];
                    this.port.addEventListener('message', (e) => window.beats.push(e.data));
                }
            };
        });
        await page.goto(url);
        const value = (id) => page.inputValue('#' + id);
        const saved = () => page.evaluate(() => JSON.parse(localStorage['metronome.v1']));
        const tempo = async (raw) => {
            await page.fill('#bpm', raw);
            await page.press('#bpm', 'Enter');
        };
        assert.equal(await value('bpm'), '120');
        await page.click('#play');
        await page.waitForFunction(() => window.beats?.length >= 2);
        // Keep the main thread busy beyond the original look-ahead window.
        await page.evaluate(() => {
            const until = performance.now() + 900;
            while (performance.now() < until) {}
        });
        await page.waitForFunction(() => document.querySelector('#bars').textContent === '1');
        const times = await page.evaluate(() => window.beats.slice(0, 5).map((e) => e.time));
        assert.equal(times.length, 5);
        times.forEach((time, i) => near(time - times[0], i * 0.5));
        await page.click('#play');
        const paused = await page.textContent('#time');
        await page.waitForTimeout(1100);
        assert.equal(await page.textContent('#time'), paused);
        await page.click('#reset');
        assert.equal(await page.textContent('#time'), '00:00');
        assert.equal(await page.textContent('#bars'), '0');
        await tempo(' 91,5 bpm ');
        assert.equal(await value('bpm'), '92');
        await tempo('320');
        assert.ok(await page.isDisabled('#play'));
        await page.reload();
        assert.equal(await value('bpm'), '320');
        await page.click('#correct');
        assert.equal(await value('bpm'), '300');
        await page.selectOption('#meter', '7');
        await page.selectOption('#sub', '3');
        await page.click('#presets');
        await page.check('#keep');
        await page.click('[data-tempo="90"]');
        assert.equal(await value('meter'), '7');
        assert.equal(await value('sub'), '3');
        assert.equal(await value('bpm'), '90');
        await page.uncheck('#keep');
        await page.click('[data-tempo="140"]');
        assert.deepEqual((await saved()).accents, [2, 1, 1, 1]);
        assert.equal(await value('sub'), '1');
        await page.click('.pad:nth-child(1)');
        await page.click('.pad:nth-child(2)');
        await page.click('.pad:nth-child(2)');
        await page.click('.pad:nth-child(3)');
        await page.click('[data-tempo="140"]');
        assert.deepEqual((await saved()).accents, [1, 0, 2, 1]);
        await page.selectOption('#sound', 'wood');
        await page.locator('#volume').fill('50');
        assert.equal((await saved()).volume, 0.25);
        await page.reload();
        assert.equal(await value('sound'), 'wood');
        assert.equal(await value('volume'), '50');
        assert.equal(await page.locator('.mute').count(), 1);
        await page.keyboard.press('2');
        await page.keyboard.press('Shift+ArrowUp');
        assert.equal(await value('bpm'), '145');
        await page.keyboard.press('m');
        assert.equal((await saved()).gap.on, true);
        await page.keyboard.press('?');
        await page.waitForSelector('dialog[open]');
        await page.keyboard.press('Escape');
        await page.click('#practice');
        await page.selectOption('#mode', 'ramp');
        await page.fill('#rampStart', '300');
        await page.fill('#rampEnd', '240');
        await page.fill('#rampBars', '2');
        await page.click('#train');
        await page.waitForFunction(() => document.querySelector('#bpm').value === '240');
        assert.equal(await page.innerText('#play'), 'Start');
        assert.equal(await page.innerText('#bars'), '2');
        await page.reload();
        assert.equal(await page.innerText('#play'), 'Start');
        assert.equal(await value('rampEnd'), '240');
        await tempo('280');
        await page.click('#practice');
        await page.selectOption('#mode', 'step');
        await page.fill('#stepDelta', '15');
        await page.fill('#stepBars', '1');
        await page.fill('#stepTarget', '300');
        await page.click('#train');
        await page.waitForFunction(() => document.querySelector('#trainingInfo').textContent === 'Finished at 300 BPM');
        assert.equal(await page.innerText('#train'), 'Repeat from 280 BPM');
        await page.click('#train');
        assert.equal(await value('bpm'), '280');
        await page.click('#play');
        assert.deepEqual(errors, []);
        console.log(
            'Pass: phone, actual AudioWorklet under load, pause/reset, drafts, presets, accents, settings, shortcuts and live ramp'
        );
    } finally {
        await browser?.close();
        server.close();
    }
}
