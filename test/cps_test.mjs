// CPS Test (tools/cps_test.html): npm run test:cps [-- --core]
// Promises: a score is presses / chosen seconds, the first press included and nothing after the end; the fastest second and
// the longest pause against a slow count written here; saves of the page's first version still count; and in Chromium with every other
// host blocked: two overlapping thumbs are all counted, a hand that goes on after the end cannot lose the result, a
// swipe over the pad scrolls and starts nothing, right click and keys count by themselves, held keys count once.
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url), html = readFileSync(new URL('tools/cps_test.html', root), 'utf8');
const CPS = new Function(html.match(/\/\*core\*\/([\s\S]*?)\/\*end core\*\//)[1] + ';return CPS')();
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };
const every = (step, T) => Array.from({length: Math.ceil(T * 1000 / step)}, (_, i) => i * step);

ok('presses / seconds, ends excluded', () => {
    assert.equal(CPS.result(every(100, 5), 5).cps, 10);
    assert.deepEqual([CPS.result([0, 4999.9, 5000, 6000], 5).clicks, CPS.result([0], 60).cps, CPS.result([0], 1).cps], [2, .02, 1]);
    assert.equal(CPS.result(Array.from({length: 127}, (_, i) => i * 100), 15).cps, 8.47);
    assert.deepEqual([8, 8.8, 8.47, .02].map(CPS.fmt), ['8.0', '8.8', '8.47', '0.02']);
});
ok('fastest second, longest pause and marks per second against a slow count', () => {
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let k = 0; k < 300; k++) {
        const T = CPS.TIMES[k % 6], at = [0]; while (at.at(-1) < T * 1000) at.push(at.at(-1) + 5 + rnd() * 400);
        const r = CPS.result(at, T), inside = at.filter(t => t < T * 1000);
        assert.equal(r.peak, Math.max(...inside.map(a => inside.filter(b => b >= a && b < a + 1000).length)));
        assert.equal(r.gap, Math.round(Math.max(...inside.map((t, i) => (inside[i + 1] ?? T * 1000) - t))));
        assert.equal(CPS.perSecond(at, T).reduce((a, b) => a + b), r.clicks);
    }
});
ok('a bouncing switch is named, two fingers are not', () => {
    assert.equal(CPS.result([0, 8, 100, 109, 200], 5, ['m', 'm', 'm', 'm', 'm']).bounces, 2);
    assert.equal(CPS.result([0, 8, 100, 109], 5, [1, 2, 1, 2]).bounces, 0);
});
const OLD = JSON.stringify({history: [{id: 1742500000000, date: 'x', time: 5, clicks: 40, cps: 7.95, mode: 'Mouse'}, {id: 1, date: 'x', time: 10, clicks: 90, cps: 8.97, mode: 'Keyboard'}], bestCPS: 9.4, totalClicks: 900, totalTests: 21});
ok('saves: first version, damaged, bests by length and kind', () => {
    const s = CPS.load(OLD);
    assert.deepEqual([s.history.length, s.bestCPS, s.totalClicks, s.totalTests, s.bests], [2, 9.4, 900, 21, {'5|Mouse': 7.95, '10|Keyboard': 8.97}]);
    for (const bad of [null, '', '{', '3', 'null', '[]', '{"history":7,"bestCPS":"x","bests":3}', '{"history":[null,{"cps":"9"},{"cps":1,"clicks":1,"time":5,"mode":"<b>"}]}']) assert.deepEqual(CPS.load(bad), CPS.blank());
    const r = CPS.result(every(125, 5), 5), a = CPS.add(s, r, 'Mouse', 2e12), b = CPS.add(s, r, 'Touch', 2e12);
    assert.deepEqual([a.record, a.before, a.save.bests['5|Mouse'], b.record, b.first, a.save.totalTests], [true, 7.95, 8, false, true, 22]);
    let many = s; for (let i = 0; i < 80; i++) many = CPS.add(many, r, 'Mouse', i).save;
    assert.deepEqual([many.history.length, many.bests['10|Keyboard']], [50, 8.97]);
});

if (!process.argv.includes('--core')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const server = createServer((q, r) => { try { const p = new URL(q.url, 'http://x').pathname; r.writeHead(200, {'content-type': /js$/.test(p) ? 'text/javascript' : /json$/.test(p) ? 'application/json' : 'text/html'}).end(readFileSync(new URL('.' + p, root))); } catch { r.writeHead(404).end(); } });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const U = `http://127.0.0.1:${server.address().port}/tools/cps_test.html`, browser = await chromium.launch(), errors = [];
    const PHONE = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true};
    async function open(o = {}, q = '?t=1', save) {
        const c = await browser.newContext(o); await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => r.abort());
        if (save) await c.addInitScript(s => localStorage.cpsData ??= s, save);
        const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(U + q); await p.waitForTimeout(300);
        return Object.assign(p, {big: () => p.locator('#big').innerText(), box: await p.locator('#pad').boundingBox(), hist: () => p.evaluate(() => JSON.parse(localStorage.cpsData || '{"history":[]}').history)});
    }
    const phase = p => p.locator('#pad').getAttribute('class');
    const cases = {
        async 'two overlapping thumbs are all counted, and the page does not move'() {
            const p = await open(PHONE, '?t=5'), s = await p.context().newCDPSession(p), at = (id, x) => ({id, x: p.box.x + x, y: p.box.y + 90}), send = (type, touchPoints) => s.send('Input.dispatchTouchEvent', {type, touchPoints});
            let taps = 0;
            for (const t = Date.now(); Date.now() - t < 4000;) { await send('touchStart', [at(0, 80)]); await send('touchStart', [at(0, 80), at(1, 230)]); taps += 2; await p.waitForTimeout(40); await send('touchEnd', [at(1, 230)]); await send('touchEnd', []); await p.waitForTimeout(40); }
            assert.equal(+await p.big(), taps); assert.ok(taps > 30); assert.equal(await p.evaluate(() => scrollY), 0);
            await p.waitForTimeout(1500); assert.deepEqual((await p.hist()).map(r => [r.clicks, r.mode]), [[taps, 'Touch']]);
        },
        async 'a swipe over the pad scrolls and starts nothing'() {
            const p = await open(PHONE, '?t=5'), s = await p.context().newCDPSession(p), x = 190; let y = p.box.y + 200;
            await s.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
            for (let i = 0; i < 12; i++) { y -= 15; await s.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y}]}); await p.waitForTimeout(16); }
            await s.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await p.waitForTimeout(200);
            assert.ok(await p.evaluate(() => scrollY) > 50); assert.equal(await phase(p), 'idle');
        },
        async 'a hand that goes on keeps the result, wherever it clicks'() {
            const p = await open({}), b = await p.locator('#again').boundingBox(), spots = [[p.box.x + 60, p.box.y + 60], [p.box.x + p.box.width / 2, p.box.y + p.box.height * .75], [b.x + 20, b.y + 20]];
            await p.mouse.click(...spots[0]);
            for (let i = 0, t = Date.now(); Date.now() - t < 3500; i++) { await p.mouse.click(...spots[Date.now() - t < 1000 ? 0 : i % 3]); await p.waitForTimeout(60); }
            const h = await p.hist(); assert.equal(h.length, 1); assert.equal(await phase(p), 'done'); assert.equal(await p.big(), CPS.fmt(h[0].cps));
            await p.waitForTimeout(1000); assert.doesNotMatch(await p.locator('#note').innerText(), /Not counted/);
            await p.mouse.click(...spots[0]); assert.match(await p.locator('#note').innerText(), /Not counted/); assert.equal((await p.hist()).length, 1); await p.locator('#again').click(); assert.equal(await phase(p), 'idle');
        },
        async 'right click counts by itself, also with the left button down'() {
            const p = await open({}, '?t=5'); await p.locator('[name=in][value=right]').check(); await p.mouse.move(p.box.x + 90, p.box.y + 90);
            await p.mouse.down({button: 'left'}); assert.equal(await phase(p), 'idle');
            for (let i = 0; i < 7; i++) { await p.mouse.down({button: 'right'}); await p.mouse.up({button: 'right'}); }
            assert.equal(await p.big(), '7');
        },
        async 'keys: Space straight after choosing them, held once, shortcuts left alone, Escape stops'() {
            const p = await open({}, '?t=5'); await p.locator('[name=in][value=keys]').check();
            await p.keyboard.press('Control+k'); assert.equal(await phase(p), 'idle');
            await p.keyboard.down('Space'); for (let i = 0; i < 5; i++) await p.keyboard.down('Space'); await p.keyboard.up('Space');
            for (const k of ['a', 'l', 'a', 'Space', 'ArrowDown']) await p.keyboard.press(k);
            assert.equal(await p.big(), '6'); await p.keyboard.press('Escape'); assert.match(await p.locator('#note').innerText(), /Stopped/); assert.equal((await p.hist()).length, 0);
        },
        async 'Space hammered on past the end, then Enter to go again'() {
            const p = await open({}); await p.locator('[name=in][value=keys]').check();
            for (const t = Date.now(); Date.now() - t < 2600;) { await p.keyboard.press('Space'); await p.waitForTimeout(50); }
            assert.equal((await p.hist()).length, 1); assert.equal(await phase(p), 'done'); await p.waitForTimeout(1000); await p.keyboard.press('Enter'); assert.equal(await phase(p), 'idle');
        },
        async 'an old save is listed and beaten; clear can be undone; the length is remembered'() {
            const p = await open({}, '', OLD); assert.equal(await p.locator('#best').innerText(), '7.95'); assert.equal(await p.locator('#list li').count(), 2);
            await p.locator('#clear').click(); assert.equal(await p.locator('#list li').count(), 0); await p.locator('#clear').click(); assert.equal((await p.hist()).length, 2);
            await p.locator('[name=t][value="30"]').check(); await p.reload(); assert.ok(await p.locator('[name=t][value="30"]').isChecked());
        },
    };
    let bad = 0;
    const todo = Object.entries(cases);
    await Promise.all([0, 1].map(async () => { for (let c; c = todo.shift();) try { await c[1](); n++; console.log('ok', c[0]); } catch (e) { bad++; console.log('FAIL', c[0], '\n', e.message); } }));
    await browser.close(); server.close();
    assert.deepEqual(errors, []); if (bad) process.exit(1);
}
console.log(n, 'checks passed');
