#!/usr/bin/env node
// The offer to put a page on the home screen: homescreen.js, apps/ (util/app_icons/build.mjs), the element in related.js and on the pages without it.
//
//   node test/homescreen.mjs                  # everything, under a minute
//   node test/homescreen.mjs rules            # icons, manifests and markup only, no browser
//   node test/homescreen.mjs offer            # when it comes and when it stays away
//   node test/homescreen.mjs places sleeve    # the pages that carry the element themselves, all or the named ones
//   node test/homescreen.mjs --shots=out/     # also save a picture of every place
//
// Promises: every entry has an icon and a manifest, up to date, and its page loads the script; Chromium reads the manifest without complaint.
// Nothing is offered on the first day, nor to a browser that cannot do it, nor inside the installed app; from the second day on it is, the
// browser's own dialog opens once per event, the cross and an installation end it for good, an iPhone and Firefox on Android get the steps. On the full-screen tools the
// offer is inside the window and under nothing. Whether the end screens of the games have room for it is asked by `node test/related.mjs --returning`.
// Not checked: the installation itself, and Safari.
import {readFileSync, existsSync, statSync, mkdirSync} from 'fs';
import {createServer} from 'http';
import {spawnSync} from 'child_process';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), PARTS = ['rules', 'offer', 'places'];
const shots = (args.find(a => a.startsWith('--shots=')) || '').slice(8), parts = args.filter(a => PARTS.includes(a)), only = args.filter(a => a[0] !== '-' && !PARTS.includes(a));
const part = p => parts.length ? parts.includes(p) : only.length ? p === 'places' : true;
let passed = 0, failed = 0;
const ok = (yes, what, more = '') => { if (yes) passed++; else { failed++; console.log('FAIL ' + what + (more ? '\n     ' + more : '')); } };
const pages = ['games', 'tools'].flatMap(f => JSON.parse(readFileSync(join(ROOT, `data/${f}.json`), 'utf8')).map(e => e.url.slice(0, -5)));
const source = Object.fromEntries(pages.map(p => [p, readFileSync(join(ROOT, p + '.html'), 'utf8')]));
const own = pages.filter(p => !/<script[^>]+related\.js/.test(source[p]));

if (part('rules')) {
    const r = spawnSync('node', [join(ROOT, 'util/app_icons/build.mjs'), '--check'], {encoding: 'utf8'});
    ok(r.status === 0, 'apps/ is up to date', (r.stdout + r.stderr).trim());
    for (const p of pages) {
        const png = join(ROOT, 'apps', p + '.png');
        if (!existsSync(png)) continue;
        const b = readFileSync(png);
        ok(b.readUInt32BE(16) === 384 && b.readUInt32BE(20) === 384 && b.length < 60000, p + ': the icon is 384 pixels wide and under 60 KB', `${b.readUInt32BE(16)} × ${b.readUInt32BE(20)}, ${b.length} bytes`);
        ok(!/<head[\s\S]*?<link[^>]+rel="(manifest|apple-touch-icon)"[\s\S]*?<\/head>/.test(source[p].replace(/<script[\s\S]*?<\/script>/g, '')), p + ': no manifest or touch icon of its own, homescreen.js brings them');
    }
    for (const p of own) ok(/<script src="(\.\.\/)+homescreen\.js" defer><\/script>/.test(source[p]) && source[p].includes('<home-screen'), p + ': has no related.js, so it loads homescreen.js and has a <home-screen>');
}

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png'};
const PHONE = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true};
const IPHONE = {...PHONE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'};
// a visitor who was here before, and a browser that would install: what Chrome does on https and Chromium without a window does not
const before = keys => localStorage.homescreen_seed || (localStorage.homescreen_seed = 1, localStorage['homescreen.v1'] = JSON.stringify(Object.fromEntries(keys.map(k => [k, '2026-01-02']))));
const chrome = answer => customElements.whenDefined('home-screen').then(() => {
    window.__asked = 0;
    const e = new Event('beforeinstallprompt', {cancelable: true});
    e.prompt = async () => { window.__asked++; };
    e.userChoice = Promise.resolve({outcome: answer});
    dispatchEvent(e);
    window.__held = e.defaultPrevented;
});
// How each full-screen tool is brought to where the offer stands
const click = (...all) => async p => { for (const s of all) { await p.locator(s).first().click(); await p.waitForTimeout(400); } };
const OPEN = {
    'tools/online_notepad': async p => { if (await p.evaluate(() => innerWidth < 700)) await p.locator('button:has-text("Notes")').first().click(); await p.waitForTimeout(400); },
    'tools/paste_to_markdown': click('button:has-text("Options")'),
    'tools/javascript_snippet_runner': click('#menu summary'),
    'tools/online_kanban_board': click('#status'),
    'tools/pixel_art_animator': click('#fileBtn, [aria-controls="fileMenu"]'),
    'tools/virtual_art_gallery': p => p.evaluate(() => document.getElementById('worksPanel').classList.add('on')),   // its room needs three.js
    'tools/drawing_for_kids': async p => { await p.locator('button:has-text("Start Drawing")').click(); await p.waitForTimeout(500); await p.evaluate(() => openPanel('actions')); await p.waitForTimeout(500); }
};

if (part('offer') || part('places')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const server = createServer((q, s) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return s.writeHead(404).end();
        s.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    }).listen(0);
    await new Promise(go => server.on('listening', go));
    const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
    if (shots) mkdirSync(shots, {recursive: true});
    const visit = async (page, view, {back = true, answer} = {}) => {
        const ctx = await browser.newContext({...view, deviceScaleFactor: shots ? 2 : 1}), p = await ctx.newPage(), errors = [];
        p.setDefaultTimeout(6000);
        p.on('pageerror', e => { if (/homescreen\.js/.test(e.stack)) errors.push(e.message); });   // libraries from other hosts are not here
        p.on('console', m => { if (/Refused|violates/.test(m.text())) errors.push(m.text()); });
        await p.route(u => !u.href.startsWith(base), r => r.abort());
        if (back) await p.addInitScript(before, [page]);
        if (answer) await p.addInitScript(chrome, answer);
        await p.goto(base + page + '.html', {waitUntil: 'load'});
        await p.waitForFunction(() => window.customElements.get('home-screen'));
        return {p, errors, end: () => ctx.close()};
    };
    const low = p => p.evaluate(() => { const e = document.querySelector('related-pages'); if (e) e.scrollIntoView({behavior: 'instant'}); });
    const row = p => p.locator('home-screen .row');
    const there = p => row(p).first().waitFor({timeout: 5000}).then(() => true, () => false);
    // the links under it are there, so it would be there as well
    const away = async p => { await p.locator('related-pages nav.on').waitFor(); await p.waitForTimeout(400); return !await row(p).count() || !await row(p).first().isVisible(); };
    const kept = p => p.evaluate(() => JSON.parse(localStorage['homescreen.v1'] || '{}'));
    const TOOL = 'tools/bmi_calculator';

    const OFFER = {
        async 'first day'() {
            const {p, end} = await visit(TOOL, PHONE, {back: false, answer: 'accepted'});
            await low(p);
            ok(await away(p), 'nothing is offered on the first visit');
            ok(await p.evaluate(() => window.__held), 'the browser is kept from offering it by itself');
            const d = await kept(p);
            ok(/^\d{4}-\d\d-\d\d$/.test(d[TOOL]), 'the first day is written down', JSON.stringify(d));
            await p.reload({waitUntil: 'load'}); await low(p);
            ok(await away(p) && (await kept(p))[TOOL] === d[TOOL], 'nor on a second visit the same day');
            const m = await (await p.context().newCDPSession(p)).send('Page.getAppManifest');
            ok(m.url.endsWith(`/apps/${TOOL}.webmanifest`) && !m.errors.length && JSON.parse(m.data).start_url === `/${TOOL}.html`, 'Chromium reads the manifest', JSON.stringify(m.errors));
            ok(await p.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]').href).then(h => h.endsWith(`/apps/${TOOL}.png`)), 'an iPhone finds the icon');
            await end();
        },
        async 'Chrome'() {
            const {p, errors, end} = await visit(TOOL, PHONE, {answer: 'accepted'});
            await low(p);
            ok(await there(p), 'it is offered on a later day');
            const text = await p.locator('home-screen strong').textContent();
            ok(text === 'Add BMI Calculator to your home screen', 'it names the page', text);
            ok(await p.evaluate(() => { const r = document.querySelector('related-pages').shadowRoot, a = r.querySelector('home-screen').getBoundingClientRect(), b = r.querySelector('.head').getBoundingClientRect(); return a.bottom <= b.top; }), 'it stands above the related tools');
            await p.locator('home-screen .add').click();
            await p.waitForTimeout(200);
            ok(await p.evaluate(() => window.__asked) === 1, 'a tap opens the browser’s dialog');
            ok(!await row(p).isVisible() && (await kept(p))[TOOL] === 0, 'once installed it is gone for good');
            ok(!errors.length, 'no script errors', errors.join(' | '));
            await end();
        },
        async 'cancelled'() {
            const {p, end} = await visit(TOOL, {viewport: {width: 1280, height: 800}}, {answer: 'dismissed'});
            await low(p); await there(p);
            ok(/^Install BMI Calculator as an app$/.test(await p.locator('home-screen strong').textContent()), 'a desktop has no home screen: other words');
            await p.locator('home-screen .add').click(); await p.waitForTimeout(200);
            ok(!await row(p).isVisible() && (await kept(p))[TOOL] !== 0, 'cancelled in the dialog: gone for now, offered again another time');
            await end();
        },
        async 'the cross'() {
            const {p, end} = await visit(TOOL, PHONE, {answer: 'accepted'});
            await low(p); await there(p);
            await p.locator('home-screen .no').click();
            ok(!await row(p).isVisible() && await p.evaluate(() => window.__asked) === 0, 'the cross takes it away and opens nothing');
            await p.reload({waitUntil: 'load'}); await low(p);
            ok(await away(p) && (await kept(p))[TOOL] === 0, 'and it does not come back');
            const next = async (page, crosses) => {
                await p.evaluate(([k, n]) => localStorage['homescreen.v1'] = JSON.stringify({...JSON.parse(localStorage['homescreen.v1']), [k]: '2026-01-02', crosses: n}), [page, crosses]);
                await p.goto(base + page + '.html', {waitUntil: 'load'}); await p.waitForFunction(() => window.customElements.get('home-screen')); await low(p);
            };
            ok((await kept(p)).crosses === 1, 'the cross is counted');
            await next('tools/loan_calculator', 2);
            ok(await there(p), 'after two crosses another page still offers it');
            await p.locator('home-screen .no').click();
            await next('tools/percentage_calculator', (await kept(p)).crosses);
            ok(await away(p) && (await kept(p)).crosses === 3, 'after the third no page does');
            await end();
        },
        async 'no way to install'() {
            const {p, end} = await visit(TOOL, PHONE);
            await low(p);
            ok(await away(p), 'a browser that cannot do it offers nothing');
            await end();
            const q = await visit(TOOL, {...IPHONE, userAgent: IPHONE.userAgent.replace(/ Safari\/.*/, ' Instagram 300.0')});
            await low(q.p);
            ok(await away(q.p), 'nor does the browser inside another app on an iPhone');
            await q.end();
            const f = await visit(TOOL, {viewport: {width: 1280, height: 800}, userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'});
            await low(f.p);
            ok(await away(f.p), 'nor does Firefox on a computer');
            await f.end();
        },
        async 'installed'() {
            const ctx = await browser.newContext(PHONE), p = await ctx.newPage();
            await p.addInitScript(before, [TOOL]);
            await p.addInitScript(chrome, 'accepted');
            await p.addInitScript(() => { const real = matchMedia; window.matchMedia = q => /minimal-ui/.test(q) ? {matches: true} : real.call(window, q); });
            await p.goto(base + TOOL + '.html', {waitUntil: 'load'}); await low(p);
            ok(await away(p), 'inside the installed app nothing is offered');
            await ctx.close();
        },
        async 'iPhone'() {
            const {p, errors, end} = await visit(TOOL, IPHONE);
            await low(p);
            ok(await there(p), 'an iPhone is offered it, too');
            await p.locator('home-screen .add').click();
            const box = p.locator('home-screen dialog');
            ok(await box.isVisible() && await box.locator('li').count() === 3, 'and gets the three steps');
            if (shots) await p.screenshot({path: join(shots, 'iphone_steps.png')});
            await p.keyboard.press('Escape'); await p.waitForTimeout(150);
            ok(!await box.count() && await row(p).isVisible(), 'closed without "Got it" the offer stays');
            await p.locator('home-screen .add').click();
            await box.locator('.ok').click();
            ok(!await row(p).isVisible() && (await kept(p))[TOOL] === 0, 'after "Got it" it is gone');
            ok(!errors.length, 'no script errors', errors.join(' | '));
            await end();
        },
        async 'Firefox on Android'() {
            const {p, errors, end} = await visit(TOOL, {...PHONE, userAgent: 'Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0'});
            await low(p);
            ok(await there(p), 'Firefox on Android is offered it, too');
            await p.locator('home-screen .add').click();
            const box = p.locator('home-screen dialog');
            ok(await box.isVisible() && /Add app to Home screen/.test(await box.locator('ol').textContent()) && !/Share/.test(await box.textContent()), 'and gets the steps of its own menu');
            if (shots) await p.screenshot({path: join(shots, 'firefox_steps.png')});
            await box.locator('.ok').click();
            ok(!await row(p).isVisible() && (await kept(p))[TOOL] === 0, 'after "Got it" it is gone there as well');
            ok(!errors.length, 'no script errors', errors.join(' | '));
            await end();
        }
    };
    const jobs = part('offer') ? Object.entries(OFFER).map(([name, f]) => [name, f]) : [];
    if (part('places')) for (const page of own) if (!only.length || only.includes(page.split('/').pop())) for (const [name, view] of [['phone', PHONE], ['small', {...PHONE, viewport: {width: 360, height: 640}}], ['desktop', {viewport: {width: 1280, height: 800}}]]) jobs.push([`${page} (${name})`, async () => {
        const {p, errors, end} = await visit(page, view, {answer: 'accepted'}), what = `${page} (${name})`;
        await p.waitForTimeout(500);
        if (OPEN[page]) await OPEN[page](p);
        const e = p.locator('home-screen:visible').first();
        ok(await e.waitFor({timeout: 4000}).then(() => true, () => false), what + ': it is there');
        await e.evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'}));
        await p.waitForTimeout(150);
        const out = await e.evaluate(e => [...e.shadowRoot.querySelectorAll('button')].flatMap(b => {
            const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return [r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1 ? 'outside the window' : '', hit !== e ? 'covered by ' + (hit && hit.outerHTML.slice(0, 90)) : '', r.height < 34 ? 'too low: ' + r.height : ''].filter(Boolean);
        }));
        ok(!out.length, what + ': inside the window and on top', out.join(' | '));
        if (shots) await p.screenshot({path: join(shots, `${page.split('/').pop()}_${name}.png`)});
        await p.locator('home-screen:visible .add').first().click({timeout: 4000});
        await p.waitForTimeout(100);
        ok(await p.evaluate(() => window.__asked) === 1, what + ': a tap opens the dialog');
        ok(!errors.length, what + ': no script errors', errors.join(' | '));
        await end();
    }]);
    await Promise.all([0, 1, 2, 3].map(async () => {
        for (let j = jobs.shift(); j; j = jobs.shift()) try { await j[1](); } catch (e) { ok(false, j[0] + ' ran', String(e.message || e).split('\n').slice(0, 3).join(' ')); }
    }));
    await browser.close();
    server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
