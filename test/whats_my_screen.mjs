#!/usr/bin/env node
// What's My Screen: is the resolution it prints the one on the monitor's box?
//
//   node test/whats_my_screen.mjs            # the sums in Node, then the page in Chromium (about 15 s)
//   node test/whats_my_screen.mjs core       # the sums alone, no browser
//
// A browser never says how many pixels a screen has. It gives screen.width and devicePixelRatio, and each engine mixes system
// scaling and browser zoom into them its own way (measured in December 2026):
//   Chrome 159    screen.width without zoom, rounded up; devicePixelRatio = scaling × zoom   -> the product is wrong when zoomed
//   Firefox 140   both with zoom, devicePixelRatio = 60 / a whole number                      -> the product is right at any zoom
// Promises: every common desktop screen at every system scale and browser zoom comes out right, a window with a docked side panel
// is right or says "probably", and what those two browsers really reported (CAPTURED) stays the test's fixed point. Also: refresh
// rate from coarse or jerky clocks, inches as people type them, ppi, bank card, and in Chromium real zoom, the mouse that settles
// it, copying, the saved diagonal, a browser that hides the screen, and that nothing is sent.
// Not promised: Safari (WebKit is not installed here); its rules come from its documentation. Phones run at sizes no list completes.
import {readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/whats_my_screen.html';
const html = readFileSync(join(ROOT, PAGE), 'utf8');
const Core = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nreturn Core;')();
let passed = 0, failed = 0;
const is = (what, got, want) => { const a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) passed++; else { failed++; console.log(`FAIL ${what}\n     got  ${a}\n     want ${b}`); } };
const near = (what, got, want, by) => Math.abs(got - want) <= by ? passed++ : (failed++, console.log(`FAIL ${what}: got ${got}, want ${want} ± ${by}`));

/* ---- what real browsers said ---- */
const CH = {engine: 'blink', os: 'windows'}, FF = {engine: 'gecko', os: 'windows'};
const CAPTURED = [ // the screen and scale the browser was started with, its zoom, its answers
    [1920, 1080, 1, 1, {...CH, sw: 1920, sh: 1080, dpr: 1, ow: 1100, oh: 600, iw: 1100, ih: 513}],
    [1920, 1080, 1, 1.25, {...CH, sw: 1920, sh: 1080, dpr: 1.25, ow: 1100, oh: 600, iw: 880, ih: 410}],
    [1920, 1080, 1.25, 1, {...CH, sw: 1536, sh: 864, dpr: 1.25, ow: 1100, oh: 600, iw: 1100, ih: 514}],
    [1920, 1080, 1.25, 1.1, {...CH, sw: 1536, sh: 864, dpr: 1.375, ow: 1100, oh: 600, iw: 1000, ih: 467}],
    [2560, 1440, 1.5, .67, {...CH, sw: 1707, sh: 960, dpr: 1.0049999952316284, ow: 1100, oh: 600, iw: 1642, ih: 766}],
    [2560, 1440, 1.5, 2 / 3, {...CH, sw: 1707, sh: 960, dpr: 1, ow: 1100, oh: 600, iw: 1650, ih: 770}],
    [3840, 2160, 2, 1.5, {...CH, sw: 1920, sh: 1080, dpr: 3, ow: 1100, oh: 600, iw: 733, ih: 342}],
    [3840, 2160, 1.75, .9, {...CH, sw: 2195, sh: 1235, dpr: 1.5749999284744263, ow: 1100, oh: 600, iw: 1222, ih: 570}],
    [1920, 1080, 1, 1, {...FF, sw: 1920, sh: 1080, dpr: 1, ow: 1280, oh: 972, iw: 1280, ih: 886}],
    [1920, 1080, 1, 1.1, {...FF, sw: 1760, sh: 990, dpr: 1.0909090909090908, ow: 1164, oh: 884, iw: 1173, ih: 812}],
    [1920, 1080, 1, null, {...FF, sw: 1280, sh: 720, dpr: 1.5, ow: 853, oh: 648, iw: 853, ih: 591}],
    [1920, 1080, 1, .67, {...FF, sw: 2880, sh: 1620, dpr: .6666666666666666, ow: 1910, oh: 1451, iw: 1920, ih: 1329}],
    [1920, 1080, 1.25, 1.1, {...FF, sw: 1408, sh: 792, dpr: 1.3636363636363635, ow: 1164, oh: 706, iw: 1173, ih: 634}],
    [1920, 1080, 1.25, null, {...FF, sw: 1024, sh: 576, dpr: 1.875, ow: 853, oh: 518, iw: 853, ih: 461}]
];
for (const [w, h, s, z, f] of CAPTURED) {
    const r = Core.resolve(f), name = `${f.engine} ${w}x${h} at ${s} zoom ${z}`;
    is(name, [r.state, r.w, r.h, r.sure], ['ok', w, h, true]);
    if (z && f.engine === 'blink') { near(name + ': zoom', r.zoom, z, .005); near(name + ': scale', r.scale, s, .001); }
}
for (const dpr of [2, 2.2222222222222223, 3, 1.3333333333333333]) { // Firefox with resistFingerprinting hands out its window as the screen
    const sw = Math.round(2400 / dpr), sh = Math.round(998 / dpr);
    is('hidden at ' + dpr, Core.resolve({...FF, sw, sh, dpr, ow: sw, oh: sh, iw: sw, ih: sh}).state, 'hidden');
}
is('Firefox in real fullscreen is not hidden', Core.resolve({...FF, sw: 1536, sh: 864, dpr: 1.25, ow: 1536, oh: 864, iw: 1536, ih: 864}).w, 1920);
for (const bad of [{sw: 0, sh: 0}, {sw: NaN, sh: 5}, {sw: undefined, sh: undefined}]) is('no screen at all', Core.resolve({...CH, dpr: 1, ow: 1, oh: 1, iw: 1, ih: 1, ...bad}).state, 'hidden');

/* ---- every desktop screen × scale × zoom, as each browser would put it ---- */
const DESKTOP = ['1280x720', '1280x800', '1280x1024', '1366x768', '1440x900', '1600x900', '1680x1050', '1920x1080', '1920x1200', '2256x1504', '2560x1080', '2560x1440', '2560x1600', '2880x1800', '3000x2000', '3440x1440', '3840x1600', '3840x2160', '5120x1440', '5120x2880', '7680x4320'].map(s => s.split('x').map(Number));
const ZOOMS = [.5, 2 / 3, .75, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2], up = v => Math.ceil(v - 1e-9);
let cases = 0, wrong = [], doubt = 0, plainDoubt = 0;
for (const [W, H] of DESKTOP) for (const s of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
    if (W / s < 1000 || H / s < 560) continue; // nobody runs a laptop at 640 × 360
    for (const z of ZOOMS) for (const [ow, panel] of [[up(W / s), 0], [900, 0], [916, 16], [up(W / s), 420]]) {
        const sw = up(W / s), sh = up(H / s), iw = Math.floor((ow - panel) / z);
        const r = Core.resolve({...CH, sw, sh, dpr: s * z, ow, oh: 800, iw, ih: Math.floor(710 / z)});
        cases++;
        if (r.w !== W || r.h !== H) { if (r.sure) wrong.push(`${W}x${H} scale ${s} zoom ${z.toFixed(2)} window ${ow} panel ${panel}: ${r.w}x${r.h}`); else doubt++; }
        if (panel < 20 && !r.sure) plainDoubt++;
        const m = Core.resolve({...CH, sw, sh, dpr: s * z, ow, oh: 800, iw, ih: Math.floor(710 / z), pointer: z * 1.006});
        if (m.w !== W || m.h !== H || !m.sure) wrong.push(`with the mouse: ${W}x${H} scale ${s} zoom ${z.toFixed(2)}: ${m.w}x${m.h}`);
        const q = 60 / Math.max(1, Math.round(60 / (s * z))), g = Core.resolve({...FF, sw: Math.round(W / q), sh: Math.round(H / q), dpr: q, ow: 900, oh: 700, iw: 900, ih: 600});
        if (g.w !== W || g.h !== H) wrong.push(`Firefox: ${W}x${H} scale ${s} zoom ${z.toFixed(2)}: ${g.w}x${g.h}`);
    }
}
console.log(`${cases} screens, scales, zooms and windows; ${doubt} answered wrongly but as "probably"`);
is(`no wrong answer given as certain (${wrong.length})`, wrong.slice(0, 12), []);
is('an ordinary window is never in doubt', plainDoubt, 0);
if (doubt > cases * .02) { failed++; console.log('FAIL too many wrong guesses beside a docked panel'); }

/* ---- phones, Macs, odd ones ---- */
const AN = {engine: 'blink', os: 'android'}, IOS = {engine: 'webkit', os: 'ios'}, MAC = {engine: 'webkit', os: 'mac'};
const at = f => { const r = Core.resolve(f); return [r.w, r.h, r.known]; };
for (const [sw, sh, dpr, w, h] of [[412, 915, 2.625, 1080, 2400], [360, 780, 3, 1080, 2340], [384, 832, 3.75, 1440, 3120], [412, 892, 3.5, 1440, 3120], [393, 873, 2.75, 1080, 2400], [448, 998, 3, 1344, 2992], [360, 800, 2, 720, 1600], [412, 924, 2.625, 1080, 2424]])
    is(`Android ${sw}x${sh}@${dpr}`, at({...AN, sw, sh, dpr, ow: sw, oh: sh, iw: sw, ih: sh - 130}), [w, h, true]);
is('Android held sideways', at({...AN, sw: 915, sh: 412, dpr: 2.625, ow: 915, oh: 412, iw: 863, ih: 330}), [2400, 1080, true]);
is('Android with a size on no list takes the width the page measured', at({...AN, sw: 401, sh: 873, dpr: 2.7, ow: 401, oh: 873, iw: 401, ih: 740, dp: [1081, 1998]}).slice(0, 1), [1081]);
is('a device-pixel box that ignores the ratio is not believed', at({...AN, sw: 412, sh: 915, dpr: 2.625, ow: 412, oh: 915, iw: 412, ih: 785, dp: [412, 785]}), [1080, 2400, true]);
is('iPhone 17', at({...IOS, sw: 402, sh: 874, dpr: 3, ow: 402, oh: 874, iw: 402, ih: 681}), [1206, 2622, true]);
for (const a of Core.APPLE) is('no doubt about ' + a[7], Core.resolve({...IOS, sw: a[0], sh: a[1], dpr: a[2], ow: a[0], oh: a[1], iw: a[0], ih: a[1] - 180}).exact, true);
is('iPhone 17 on its side (iOS leaves screen.width as it was)', at({...IOS, sw: 402, sh: 874, dpr: 3, ow: 750, oh: 402, iw: 750, ih: 331}), [2622, 1206, true]);
is('iPhone 8 Plus shrinks what it draws', at({...IOS, sw: 414, sh: 736, dpr: 3, ow: 414, oh: 736, iw: 414, ih: 622}), [1080, 1920, true]);
is('iPhone 13 mini or X', Core.resolve({...IOS, sw: 375, sh: 812, dpr: 3, ow: 375, oh: 812, iw: 375, ih: 635}).note, 'mini');
is('iPad Air on its side', at({...IOS, sw: 820, sh: 1180, dpr: 2, ow: 1180, oh: 820, iw: 1180, ih: 746}), [2360, 1640, true]);
for (const [w, h, ppi, inches] of [[1206, 2622, 460, 6.3], [1320, 2868, 460, 6.9]]) near('Apple’s ppi ' + w, Math.hypot(w, h) / ppi, inches, .06);
for (const m of Core.MAC) near(m[2], Math.hypot(m[0], m[1]) / m[4], m[3], .05);
for (const a of Core.APPLE) if (a[5]) near(`Apple table ${a[7]}`, Math.hypot(a[3], a[4]) / a[5], a[6], .12);
for (const [sw, sh, w, h] of [[1470, 956, 2560, 1664], [1710, 1112, 2560, 1664], [1512, 982, 3024, 1964], [1800, 1169, 3024, 1964], [1728, 1117, 3456, 2234], [1710, 1107, 2880, 1864], [1920, 1080, 3840, 2160], [2240, 1260, 4480, 2520]])
    is(`Mac ${sw}x${sh}`, at({...MAC, sw, sh, dpr: 2, ow: sw, oh: sh - 33, iw: sw, ih: sh - 160}).slice(0, 2), [w, h]);
is('Mac 4K drawn as 5K says so', Core.resolve({...MAC, sw: 2560, sh: 1440, dpr: 2, ow: 1200, oh: 900, iw: 1200, ih: 800}).note, 'mac4k');
const sz = Core.resolve({...MAC, sw: 1512, sh: 982, dpr: 2, ow: 1200, oh: 900, iw: 960, ih: 640}); is('Safari zoom shows in the window alone', [sz.w, sz.zoom, sz.perCss], [3024, 1.25, 2.5]);
is('Chrome on a zoomed Mac', at({...CH, os: 'mac', sw: 1470, sh: 956, dpr: 2.2, ow: 1470, oh: 923, iw: 1336, ih: 725}), [2560, 1664, false]);
is('5120 × 1440', at({...CH, sw: 5120, sh: 1440, dpr: 1, ow: 5120, oh: 1400, iw: 5120, ih: 1300}), [5120, 1440, true]);
is('1080 × 1081 is left alone', at({...CH, sw: 1080, sh: 1081, dpr: 1, ow: 1080, oh: 1081, iw: 1080, ih: 1081}), [1080, 1081, false]);
is('1537 × 865 at 125% cannot come from 1920', Core.resolve({...CH, sw: 1537, sh: 865, dpr: 1.25, ow: 1537, oh: 865, iw: 1537, ih: 865}).exact, false);

/* ---- ratio, refresh, inches, card, devices ---- */
for (const [w, h, r] of [[1920, 1080, '16:9'], [1366, 768, '16:9'], [2560, 1600, '16:10'], [3440, 1440, '21:9'], [2560, 1080, '21:9'], [5120, 1440, '32:9'], [3840, 1600, '24:10'], [2256, 1504, '3:2'], [1280, 1024, '5:4'], [1024, 768, '4:3'], [1080, 2400, '20:9'], [1206, 2622, '19.5:9'], [2560, 1664, '20:13'], [3024, 1964, '1.54:1']]) is(`ratio ${w}x${h}`, Core.ratioOf(w, h), r);
const clock = (hz, round, wobble = 0, miss = 0, n = 240) => { // the times of n frames as a browser stamps them
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, t = [];
    for (let i = 0, k = 0; i < n; i++, k += rnd() < miss ? 2 : 1) { const v = k * 1000 / hz + (rnd() - .5) * wobble; t.push(round ? Math.round(v / round) * round : v); }
    return t.slice(1).map((v, i) => v - t[i]);
};
for (const [hz, want] of [[59.94, 60], [60, 60], [30, 30], [50, 50], [74.97, 75], [90, 90], [119.88, 120], [143.98, 144], [164.9, 165], [170, 170], [179.9, 180], [239.76, 240], [359.8, 360], [63, 63], [100, 100]]) {
    is(`${hz} Hz, fine clock`, Core.refresh(clock(hz, .1)).hz, want); is(`${hz} Hz, clock in whole ms`, Core.refresh(clock(hz, 1)).hz, want);
    is(`${hz} Hz, every tenth frame missed`, Core.refresh(clock(hz, .1, 0, .1)).hz, want); is(`${hz} Hz, uneven frames`, Core.refresh(clock(hz, .1, 1000 / hz * .3)).hz, want);
}
is('too few frames', Core.refresh(clock(60, .1, 0, 0, 20)), null); is('no frames', Core.refresh([]), null);
for (const [t, v] of [['15.6', 15.6], ['15,6', 15.6], [' 27" ', 27], ['27″', 27], ['24 inches', 24], ['39.6 cm', 15.59], ['39,6cm', 15.59], ['396 mm', 15.59], ['15 1/2', 15.5], ['32 Zoll', 32], ['55-inch', 55], ['.', NaN], ['', NaN], ['   ', NaN], ['0', NaN], ['-5', NaN], ['0.6', NaN], ['1080', NaN], ['fifteen', NaN], ['1e3', NaN], ['15.6.1', NaN], ['１５', NaN], ['9'.repeat(1000), NaN]])
    Number.isNaN(v) ? is(`"${t.slice(0, 20)}" is refused`, Number.isNaN(Core.inches(t)), true) : near(`"${t}"`, Core.inches(t), v, .005);
near('61 with the unit on cm', Core.inches('61', 'cm'), 24.016, .001); near('the written unit wins', Core.inches('24 in', 'cm'), 24, 0);
for (const [w, h, d, ppi, a, b] of [[1920, 1080, 24, 91.79, 20.92, 11.77], [2560, 1440, 27, 108.79, 23.53, 13.24], [3840, 2160, 27, 163.18, 23.53, 13.24], [1920, 1080, 15.6, 141.21, 13.6, 7.65]]) { const s = Core.size(w, h, d); near(`${d}" ${w}: ppi`, s.ppi, ppi, .01); near('width', s.wide, a, .01); near('height', s.high, b, .01); }
near('a card 309.3 px wide on a 24-inch 1080p screen', Core.byCard({w: 1920, h: 1080, perCss: 1, toPanel: 1}, 309.34, 85.6), 24, .01);
near('a card on a Mac that shrinks its picture', Core.byCard(Core.resolve({...MAC, sw: 1470, sh: 956, dpr: 2, ow: 1470, oh: 900, iw: 1470, ih: 800}), 435, 85.6), 13.6, .1);
is('breakpoints', [320, 639, 640, 767, 768, 1023, 1024, 1279, 1280, 1535, 1536, 5120].map(Core.breakpoint), ['base', 'base', 'sm', 'sm', 'md', 'md', 'lg', 'lg', 'xl', 'xl', '2xl', '2xl']);
const dev = n => Core.DEVICES.find(d => d[0].startsWith(n));
is('a window under the menu bar of a Mac', Core.offset(33, 33, 923, 956, 1607, 2560 / 1470).toFixed(1), '57.5');
is('a window at the top of a second screen on the right', Core.offset(1920, 1920, 1920, 1920, 1000, 1), 0);
is('100 further in', Core.offset(2020, 1920, 1920, 1920, 1000, 1), 100);
is('a taskbar on the left', Core.offset(60, 60, 1860, 1920, 1000, 1), 60);
is('half off the right edge stays on the drawing', Core.offset(1500, 0, 1920, 1920, 1000, 1), 920);
is('same as the device', Core.compare(1920, 1080, 1, [1920, 1080], dev('Desktop 1080p')).exact, true);
const pix = Core.compare(402, 681, 3, [402, 874], dev('Pixel 8'));
is('an iPhone beside a Pixel 8: page against page, screen against screen', [pix.exact, pix.text, pix.rows], [false, 'Web pages are 10 px narrower here and get the same breakpoint.', [['Page width', '402 px', '412 px'], ['Breakpoint', 'base', 'base'], ['Pixel ratio', '3', '2.625'], ['Screen, CSS px', '402 × 874', '412 × 915']]]);
is('unlike the device', Core.compare(700, 500, 1, null, dev('Pixel 8')).text, 'Web pages are 288 px wider here and get another breakpoint.');

/* ---- the page ---- */
if (process.argv[2] !== 'core') {
    let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { console.log('the page itself: skipped, playwright is not installed'); }
    if (chromium) await browser(chromium);
}
async function browser(chromium) {
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'text/plain'}); r.end(readFileSync(f)); });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}/${PAGE}`, big = p => p.locator('#big').innerText().then(t => t.replace(/\s+/g, ' ').trim());
    const watch = (p, asked) => { p.on('pageerror', e => { failed++; console.log('FAIL page error: ' + e.message); }); p.on('request', q => { const u = new URL(q.url()); if (u.hostname !== '127.0.0.1' && u.protocol !== 'data:') asked.push(q.url()); }); };
    const asked = [];
    // a real Chromium with a real screen, system scale and browser zoom
    const real = async (W, H, s, z, panel) => {
        const dir = mkdtempSync(join(tmpdir(), 'screen-')); mkdirSync(join(dir, 'Default'), {recursive: true});
        writeFileSync(join(dir, 'Default/Preferences'), JSON.stringify({partition: {default_zoom_level: {x: Math.log(z) / Math.log(1.2)}}}));
        const c = await chromium.launchPersistentContext(dir, {channel: 'chromium', headless: true, viewport: null, args: [`--force-device-scale-factor=${s}`, `--screen-info={${W}x${H} devicePixelRatio=${s}}`, '--window-size=1000,640', '--window-position=20,20']});
        const p = c.pages()[0]; watch(p, asked); await p.goto(url); await p.waitForTimeout(500);
        is(`real Chromium, ${W}x${H} at ${s}, zoom ${z.toFixed(2)}`, [await big(p), await p.locator('#zoom').innerText()], [`${W} × ${H}`, Math.round(z * 100) + '%']);
        await p.mouse.move(20, 60); await p.mouse.move(200, 90); await p.mouse.move(560, 200); await p.waitForTimeout(150);
        is('  and after the mouse has crossed the page', await big(p), `${W} × ${H}`);
        await c.close(); rmSync(dir, {recursive: true, force: true});
    };
    const b = await chromium.launch();
    const open = async (o = {}, say) => { const c = await b.newContext({viewport: {width: 1280, height: 720}, screen: {width: 1920, height: 1080}, ...o}), p = await c.newPage(); watch(p, asked); if (say) await p.addInitScript(say); await p.goto(url + '?w=100&theme=dark&target=3#x'); await p.waitForTimeout(150); return p; };
    await Promise.all([
        real(1920, 1080, 1, 1.25), real(1920, 1080, 1.25, 1.1), real(2560, 1440, 1.5, 2 / 3), real(3840, 2160, 2, 1),
        (async () => { // copying, keys, the diagonal kept over a reload
            const p = await open({permissions: ['clipboard-read', 'clipboard-write']}), clip = () => p.evaluate(() => navigator.clipboard.readText());
            const title = await p.title();
            await p.click('#copyRes'); is('copy resolution', await clip(), '1920 × 1080');
            await p.waitForFunction(() => /\d/.test(document.getElementById('hz').textContent), null, {timeout: 8000});
            await p.keyboard.press('c'); await p.waitForTimeout(100); const all = await clip();
            for (const want of ['Screen resolution: 1920 × 1080 (Full HD, 1080p), 16:9', 'Page area, viewport (CSS px): 1280 × 720', 'Device pixel ratio: 1\n', 'Browser zoom: 100%', 'Breakpoint: xl', 'Color gamut:', 'HDR:', 'Color depth: 24-bit', 'Touch points: 0', 'Language: en-US', 'Network: online', 'User agent: Mozilla']) is('report has ' + want.trim(), all.includes(want), true);
            is('report has the rate', /Refresh rate: \d+ Hz/.test(all), true);
            await p.fill('#diag', '15,6"'); is('ppi', (await p.locator('#sizeOut').innerText()).includes('141 ppi'), true);
            await p.fill('#diag', '39,6 cm'); is('typed cm moves the list', await p.inputValue('#unit'), 'cm'); is('and still says inches', (await p.locator('#sizeOut').innerText()).includes('at 15.6″ or 39.6 cm'), true); await p.fill('#diag', '15.6 in'); await p.selectOption('#unit', 'cm'); is('in cm', await p.inputValue('#diag'), '39.6'); is('ppi stays', (await p.locator('#sizeOut').innerText()).includes('141 ppi'), true);
            await p.fill('#diag', '39.6 kg'); await p.locator('#diag').blur(); is('refused beside the field', (await p.locator('#diagErr').innerText()).includes('centimetres'), true); is('what was typed stays', await p.inputValue('#diag'), '39.6 kg');
            await p.reload(); is('the diagonal is there tomorrow', await p.inputValue('#diag'), '39.6');
            await p.selectOption('#unit', 'in'); await p.fill('#diag', ''); await p.click('#cardOpen'); await p.locator('#cardW').fill('309'); await p.click('#cardDone'); is('measured with a card', await p.inputValue('#diag'), '24');
            await p.selectOption('#dev', {label: 'Desktop 1080p, 1920 × 1080'}); is('compared', await p.locator('#devOut').innerText(), 'Web pages are 640 px narrower here and get another breakpoint.');
            const was = await p.evaluate(() => document.documentElement.dataset.theme); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('t'); is('t turns the lights', await p.evaluate(() => document.documentElement.dataset.theme) !== was, true);
            await p.keyboard.press('f'); await p.waitForTimeout(300); is('f goes fullscreen', await p.evaluate(() => !!document.fullscreenElement), true);
            is('the title stays', await p.title(), title); await p.context().close();
        })(),
        (async () => { // what changes while the page is open
            const p = await open(); await p.setViewportSize({width: 700, height: 500}); await p.waitForTimeout(200);
            is('the viewport follows', [await p.locator('#vp').innerText(), await p.locator('#bp').innerText()], ['700 × 500 CSS px', 'sm']);
            const s = await p.context().newCDPSession(p); await s.send('Emulation.setDeviceMetricsOverride', {width: 700, height: 500, deviceScaleFactor: 2, mobile: false, screenWidth: 1920, screenHeight: 1080}); await p.waitForTimeout(700);
            is('a new pixel ratio is seen without a resize', await p.locator('#dpr').innerText(), '2'); is('and so is the screen', await big(p), '3840 × 2160');
            await p.context().setOffline(true); await p.waitForTimeout(150); is('offline', (await p.locator('#rest2').evaluate(e => e.textContent)).includes('offline'), true); await p.context().close();
        })(),
        (async () => { // copying forbidden: the text is laid out to take by hand, also by key
            const p = await open({}, () => { Object.defineProperty(navigator, 'clipboard', {get: () => undefined}); document.execCommand = () => false; });
            await p.keyboard.press('c'); await p.waitForTimeout(100); is('copy by hand', (await p.inputValue('#hand')).startsWith('My screen'), true); is('all of it selected', await p.evaluate(() => { const h = document.getElementById('hand'); return h.selectionEnd - h.selectionStart === h.value.length && document.activeElement === h; }), true); await p.context().close();
        })(),
        (async () => { // a private browser; storage that throws
            const p = await open({userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0', viewport: {width: 1200, height: 600}, screen: {width: 1200, height: 600}}, () => { Object.defineProperty(window, 'devicePixelRatio', {get: () => 2}); for (const [k, v] of [['outerWidth', 1200], ['outerHeight', 600]]) Object.defineProperty(window, k, {get: () => v}); Object.defineProperty(window, 'localStorage', {get() { throw new Error('blocked'); }}); });
            is('hidden is said, not guessed', [await big(p), await p.locator('#copyRes').isVisible(), await p.locator('#fig').isVisible()], ['Your browser hides your screen size', false, false]); await p.context().close();
        })(),
        ...[[390, 664, 3, 390, 844], [320, 568, 2, 320, 568], [844, 390, 3, 390, 844], [412, 785, 2.625, 412, 915]].map(async ([width, height, deviceScaleFactor, sw, sh]) => {
            const p = await open({viewport: {width, height}, screen: {width: sw, height: sh}, deviceScaleFactor, hasTouch: true, isMobile: true, userAgent: sw === 412 ? 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
            is(`phone ${width}: nothing wider than the screen`, await p.evaluate(() => document.documentElement.scrollWidth), width);
            is(`phone ${width}: the answer stands on the first screen`, await p.locator('#big').evaluate(e => e.getBoundingClientRect().bottom < innerHeight), true);
            if (width === 390) is('iPhone', await big(p), '1170 × 2532'); if (width === 844) is('iPhone sideways', await big(p), '2532 × 1170'); if (width === 412) is('Pixel', await big(p), '1080 × 2400'); await p.context().close();
        })
    ]);
    is('nothing goes to another server', asked, []);
    await b.close(); server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
