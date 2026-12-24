// Reaction Time Trainer (tools/reaction_time_trainer.html): npm run test:reaction [-- --core]
// Promises: averages, warm-up, sessions and times of day by hand-counted examples; a save of the page's first version is kept, marked and never
// compared, because it timed clicks until the button was let go; and in Chromium with every other host blocked: a finger can start and
// react (for months a tap did nothing), how long a press is held changes nothing, a swipe scrolls and starts nothing, a press
// before the signal is a false start, nothing on the screen gives the tone away, no press is no result, a held key counts once, Space after
// choosing a signal starts the test, a hidden tab pauses it, a reload goes on with the session, and two tabs keep each other's tries.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url), html = readFileSync(new URL('tools/reaction_time_trainer.html', root), 'utf8');
const RT = new Function(html.match(/\/\*core\*\/([\s\S]*?)\/\*end core\*\//)[1] + ';return RT')();
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };
const T0 = new Date(2026, 11, 20, 9).getTime(), HOUR = 3600e3;
const made = (at, times, o = {}) => ({id: at, mode: 'color', startedAt: new Date(at).toISOString(), v: 2, ...o,
    trials: times.map((t, i) => ({time: t || 0, falseStart: !t, timestamp: new Date(at + i * 4000).toISOString()}))});

ok('what a press is worth', () => assert.deepEqual([-20, 0, 99, 100, 3000, 3001].map(RT.judge), ['early', 'early', 'early', 'ok', 'ok', 'missed']));
ok('average, best and warm-up; a false start is in none of them', () => {
    assert.deepEqual(RT.sum(made(T0, [300, 0, 200])), {n: 2, early: 1, last: 200, avg: 250, best: 200, warm: 0, base: 250});
    // running means of three: 400, 300, 233.3 (-22 %), 216.7 (-7 %): settled at the fifth, so the first three were warm-up
    const s = RT.sum(made(T0, [600, 400, 200, 300, 200, 150]));
    assert.deepEqual([s.warm, s.base, s.avg], [3, 217, 308]);
    assert.equal(RT.warmup([250, 250, 250, 250]), 0); assert.equal(RT.warmup([250, 250, 250, 250, 250]), 1);
    assert.deepEqual([RT.sum(made(T0, [0])).base, RT.sum(made(T0, [0])).best], [null, null]);
});
ok('a session ends with a pause of three minutes or another signal, and never goes on in an old one', () => {
    const s = made(T0, [250, 260]), end = T0 + 4000, same = (list, mode, at) => RT.sessionFor(list, mode, at) === s;
    assert.ok(same([s], 'color', end + RT.GAP)); assert.ok(!same([s], 'color', end + RT.GAP + 1)); assert.ok(!same([s], 'sound', end + 1000));
    assert.ok(!same([s], 'color', T0 - 1));        // a clock that was set back
    delete s.v; assert.ok(!same([s], 'color', end + 1000));
    assert.equal(RT.sessionFor([], 'shape', T0).v, 2);
});
ok('only sessions with the same signal, timed the same way, are compared', () => {
    const five = [250, 250, 250, 250, 250], list = [made(T0, [120, ...five], {v: undefined}), made(T0 + HOUR, five), made(T0 + 2 * HOUR, [150, ...five], {mode: 'sound'}), made(T0 + 3 * HOUR, [240])], now = made(T0 + 5 * HOUR, five);
    assert.equal(RT.bestBefore([...list, now], now), 240); assert.equal(RT.before([...list, now], now), list[1]);
    assert.equal(RT.bestBefore([list[0], now], now), Infinity);
});
ok('time of day: two periods with two sessions each, named by the local hour', () => {
    const at = (h, ms) => made(new Date(2026, 11, h, h).getTime(), Array(5).fill(ms)), list = [at(5, 200), at(6, 240), at(11, 260), at(12, 280), at(17, 290)];
    assert.deepEqual(RT.patterns(list, 'color').rows.map(r => [r.name, r.ms, r.n]), [['Morning', 250, 2], ['Afternoon', 285, 2], ['Evening', null, 0], ['Night', null, 1]]);
    assert.equal(RT.patterns(list, 'color').best.name, 'Morning');
    assert.equal(RT.patterns(list.slice(1), 'color'), null); assert.equal(RT.patterns([...list.slice(0, 4), at(18, 290)], 'color'), null); assert.equal(RT.patterns(Array(6).fill(at(7, 250)), 'color'), null); assert.equal(RT.patterns(list, 'shape'), null);
});
ok('a damaged save loses the damaged part only', () => {
    for (const raw of [null, '', '{', '{}', '5', 'null']) assert.deepEqual(RT.parse(raw), []);
    const good = made(T0, [250]);
    assert.deepEqual(RT.parse(JSON.stringify([null, {}, {...good, startedAt: 'x'}, {...good, trials: [null, {time: '<b>'}, {time: -1}, ...good.trials]}, {...good, trials: []}])), [good]);
    assert.equal(RT.parse(JSON.stringify([{...good, mode: '<img>'}]))[0].mode, 'color');
});
ok('the wait fields: bounds, empty, the wrong way round', () => assert.deepEqual([['', ''], ['100', '99999'], ['5000', '2000'], ['1500.4', 'x'], [8000, 8000], [1500, 1000, 'max']].map(a => RT.waits(...a)),
    [[1500, 4000], [500, 10000], [5000, 5500], [1500, 4000], [8000, 8500], [500, 1000]]));

if (!process.argv.includes('--core')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const server = createServer((q, r) => { try { const f = new URL('.' + new URL(q.url, 'http://x').pathname, root); r.writeHead(200, {'content-type': f.pathname.endsWith('.js') ? 'text/javascript' : f.pathname.endsWith('.json') ? 'application/json' : 'text/html'}).end(readFileSync(f)); } catch { r.writeHead(404).end(); } });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/reaction_time_trainer.html`, browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
    const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true}, DESK = {viewport: {width: 1280, height: 800}}, contexts = [];
    // Notes when the signal reached the screen and when the finger went down, by its own listeners
    const watch = () => {
        window.__at = {}; addEventListener('pointerdown', e => __at.down = e.timeStamp, true); addEventListener('keydown', e => { if (!e.repeat) __at.down = e.timeStamp; }, true);
        document.addEventListener('DOMContentLoaded', () => { const a = document.getElementById('area'); new MutationObserver(() => { if (a.dataset.state === 'active' && !__at.on) { __at.on = 1; requestAnimationFrame(t => __at.shown = t); } if (a.dataset.state !== 'active') __at.on = 0; }).observe(a, {attributes: true}); });
    };
    async function open(how, saved, settings = {min: 500, max: 1000}) {
        const c = await browser.newContext(how); contexts.push(c);
        await c.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort()); await c.addInitScript(watch);
        await c.addInitScript(([s, set]) => { if (!localStorage.reaction_settings) localStorage.reaction_settings = JSON.stringify(set); if (s && !localStorage.reaction_sessions) localStorage.reaction_sessions = s; }, [saved && JSON.stringify(saved), settings]);
        const p = await c.newPage(); p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); await p.goto(url); return ready(p);
    }
    async function ready(p) {
        const b = await p.locator('#area').boundingBox(); p.x = b.x + b.width / 2; p.y = b.y + b.height / 2;
        p.state = () => p.evaluate(() => area.dataset.state); p.text = id => p.locator('#' + id).innerText(); p.saved = () => p.evaluate(() => JSON.parse(localStorage.reaction_sessions || '[]'));
        p.until = s => p.waitForFunction(s => area.dataset.state === s, s, {timeout: 8000, polling: 5});
        return p;
    }
    // Starts, waits for the signal, presses after `after` ms and holds for `hold` ms; returns [shown time, true time]
    async function round(p, press, after = 200) { await press(0); await p.until('active'); await p.waitForTimeout(after); await press(1); const r = [parseInt(await p.text('main-text')), await p.evaluate(() => __at.down - __at.shown)]; return r; }
    const near = ([shown, real]) => assert.ok(Math.abs(shown - real) <= 3, `shown ${shown} ms, really ${real.toFixed(1)}`);
    const mouse = (p, hold) => async timed => { await p.mouse.move(p.x, p.y); await p.mouse.down(); if (timed) await p.waitForTimeout(hold); await p.mouse.up(); };
    const finger = async (p, hold) => { const s = await p.context().newCDPSession(p), send = (type, touchPoints) => s.send('Input.dispatchTouchEvent', {type, touchPoints}); return async timed => { await send('touchStart', [{x: p.x, y: p.y}]); if (timed) await p.waitForTimeout(hold); await send('touchEnd', []); }; };

    const cases = {
        async 'a finger starts and reacts, however long it stays down'() {
            const p = await open(PHONE); assert.match(await p.text('main-text'), /Tap/);
            for (const hold of [0, 150, 400]) near(await round(p, await finger(p, hold)));
            await p.waitForTimeout(400); assert.equal(await p.state(), 'idle'); assert.equal((await p.saved())[0].trials.length, 3);
        },
        async 'a mouse is timed on the press, not on letting go'() {
            const p = await open(DESK); for (const hold of [0, 100, 300]) near(await round(p, mouse(p, hold)));
            await p.waitForTimeout(300); assert.equal(await p.state(), 'idle'); assert.equal((await p.saved())[0].v, 2);
            await p.mouse.click(p.x, p.y, {button: 'right'}); assert.equal(await p.state(), 'idle');
        },
        async 'Space: straight after choosing a signal, held down it counts once'() {
            const p = await open(DESK); await p.locator('[data-mode=shape]').click();
            const key = async timed => { await p.keyboard.down('Space'); if (timed) for (let i = 0; i < 6; i++) await p.keyboard.down('Space'); await p.keyboard.up('Space'); };
            near(await round(p, key)); await p.waitForTimeout(300); assert.equal(await p.state(), 'idle'); assert.equal((await p.saved())[0].mode, 'shape');
            await p.locator('[data-mode=color]').focus(); await p.keyboard.press('Space'); assert.equal(await p.state(), 'idle'); assert.equal(await p.locator('[data-mode=color]').getAttribute('aria-pressed'), 'true');
        },
        async 'a swipe over the box scrolls and starts nothing'() {
            const p = await open(PHONE), s = await p.context().newCDPSession(p); let y = p.y + 60;
            await s.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: p.x, y}]});
            for (let i = 0; i < 12; i++) { y -= 15; await s.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: p.x, y}]}); await p.waitForTimeout(16); }
            await s.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await p.waitForTimeout(200);
            assert.ok(await p.evaluate(() => scrollY) > 50); assert.equal(await p.text('main-text'), 'Tap to start');
        },
        async 'too early is a false start, and the next try waits for a press; a press at the signal is a guess'() {
            const p = await open(DESK, null, {min: 1500, max: 2000}), press = mouse(p, 0);
            await press(0); await p.waitForTimeout(150); await press(1); assert.equal(await p.state(), 'early'); assert.equal(await p.text('avg'), '–');
            await press(1); assert.equal(await p.state(), 'early'); await p.waitForTimeout(900); assert.match(await p.text('sub-text'), /try again/); assert.equal(await p.state(), 'early'); await press(0); await p.until('active'); await p.evaluate(() => area.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true})));
            assert.match(await p.text('sub-text'), /guess/); assert.deepEqual((await p.saved())[0].trials.map(t => t.falseStart), [true, true]);
        },
        async 'the tone: nothing on the screen gives it away, and it is timed'() {
            const p = await open(DESK), look = () => p.evaluate(() => { const c = getComputedStyle(area); return [area.innerText, c.backgroundColor, c.color, area.children.length].join(); });
            await p.locator('[data-mode=sound]').click(); await mouse(p, 0)(0); await p.waitForTimeout(60); const still = await look(); await p.until('active'); assert.equal(await look(), still);
            await p.waitForTimeout(250); await mouse(p, 0)(1); const ms = parseInt(await p.text('main-text')); assert.ok(ms > 150 && ms < 420, ms);
        },
        async 'no press is no result; a hidden tab pauses; another signal ends the wait'() {
            const p = await open(DESK); await mouse(p, 0)(0); await p.until('active'); await p.until('idle'); assert.equal(await p.text('main-text'), 'No press'); assert.equal((await p.saved()).length, 0);
            await mouse(p, 0)(0); await p.evaluate(() => { Object.defineProperty(document, 'hidden', {value: true}); document.dispatchEvent(new Event('visibilitychange')); });
            assert.equal(await p.text('main-text'), 'Paused'); await p.waitForTimeout(1200); assert.equal(await p.state(), 'idle');
            await mouse(p, 0)(0); await p.locator('[data-mode=shape]').click(); await p.waitForTimeout(1200); assert.equal(await p.state(), 'idle');
        },
        async 'a reload goes on with the session, and two tabs keep each other\'s tries'() {
            const p = await open(DESK); await round(p, mouse(p, 0)); await p.reload(); await ready(p); assert.match(await p.text('last'), /\d+ ms/);
            const q = await ready(await p.context().newPage().then(async q => { await q.goto(url); return q; }));
            await round(q, mouse(q, 0)); await round(p, mouse(p, 0)); const s = await q.saved(); assert.equal(s.length, 1); assert.equal(s[0].trials.length, 3);
        },
        async 'an old save is listed, marked and not beaten; newer sessions give progress and times of day'() {
            const five = ms => [ms, ms, ms, ms, ms], old = [made(T0 - HOUR, [310, 0, 330], {v: undefined}), ...[260, 255, 250, 245, 240].map((ms, i) => made(T0 + [0, 24, 30, 48, 54][i] * HOUR, five(ms)))];
            const p = await open(PHONE, old); assert.equal(await p.locator('#log details').count(), 6); assert.match(await p.locator('#log').innerText(), /320 ms\*/); assert.ok(await p.locator('#old-note').isVisible());
            assert.match(await p.text('progress-text'), /20 ms faster than the first/); assert.equal(await p.locator('#progress circle').count(), 5); assert.ok(await p.locator('#patterns').isVisible());
            await p.locator('#log summary').first().tap(); assert.ok(await p.locator('#log details[open] svg').isVisible()); await p.evaluate(() => scrollTo(0, 0));
            await round(p, await finger(p, 0), 110); assert.equal(await p.locator('#new-best').isVisible(), parseInt(await p.text('main-text')) < 240); assert.equal((await p.saved()).length, 7);
            assert.ok(await p.locator('#log details[open]').count() === 1); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        },
    };
    let bad = 0; const todo = Object.entries(cases);
    await Promise.all([0, 1, 2].map(async () => { for (let c; c = todo.shift();) try { await c[1](); n++; console.log('ok', c[0]); } catch (e) { bad++; console.log('FAIL', c[0], '\n', e.message.slice(0, 600)); } }));
    const errors = (await Promise.all(contexts.flatMap(c => c.pages()).map(p => p.errors || []))).flat(); if (errors.length) { bad++; console.log('FAIL errors on the page', errors); }
    await browser.close(); server.close();
    if (bad) process.exitCode = 1;
}
console.log(`${n} checks passed`);
