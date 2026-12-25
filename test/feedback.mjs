#!/usr/bin/env node
// The feedback form (feedback/index.html), the links to it (related.js) and the Worker behind it (util/feedback/worker.js).
//
//   node test/feedback.mjs            # all of it, about 20 seconds
//   node test/feedback.mjs worker     # the Worker alone, no browser
//   node test/feedback.mjs --shots=out/
//
// Promises: the Worker files a note as an issue and nothing a visitor writes can do anything there (links, pictures, @names,
// fences); it answers this site alone, stops at five a minute and at the day's cap, never passes the visitor's address on and has
// its logs switched off. The page knows the game it was opened from, sends nothing before Send, then only what is on it; a note
// that did not go through, or a page the phone dropped, does not lose the text. No request ever leaves for the real Worker.
import {readFileSync, mkdirSync, existsSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2);
const shots = (args.find(a => a.startsWith('--shots=')) || '').slice(8);
let passed = 0, failed = 0;
const ok = (cond, what, detail = '') => { if (cond) passed++; else { failed++; console.log('  FAIL  ' + what + (detail ? '\n          ' + detail : '')); } };

// ---------- the Worker ----------
{
    const source = readFileSync(join(ROOT, 'util/feedback/worker.js'), 'utf8');
    const {default: worker, toIssue} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    const config = readFileSync(join(ROOT, 'util/feedback/wrangler.toml'), 'utf8');
    ok(/\[observability\]\s*enabled = false/.test(config), 'the logs, which would hold the IP address, are off');

    const a = toIssue({page: 'games/snake', kind: 'broken', text: 'It stops\r\nafter @someone ![x](https://evil.test/p.png) <!-- hidden -->', email: 'a@b.co', device: 'Phone\n# big'});
    ok(a.title === 'games/snake: It stops after @someone ![x](https://evil.test/p.png) <!-- hidden -->', 'title', a.title);
    ok(a.labels.join() === 'broken,games/snake', 'labels', a.labels.join());
    ok(a.body.includes('```text\nIt stops\nafter @someone') && a.body.includes('Reply to: `a@b.co`') && a.body.includes('```text\nPhone # big\n```'), 'body', a.body);
    const fence = toIssue({text: 'a\n```\n@out\n````\nb'}).body.match(/^(`+)text$/m)[1];
    ok(fence.length === 5, 'a note cannot close its own code block', fence);
    ok(toIssue({text: 'site'}).labels.join() === 'note,site', 'without a page it is about the site');
    for (const page of ['../x', 'games/', 'games/a b', 'games/a`b', 'other/x', 'games/' + 'x'.repeat(60), 7]) ok(toIssue({text: 'abc', page}).labels[1] === 'site', 'a made-up page is not taken: ' + page);
    ok(toIssue({text: 'abc', kind: 'toString'}).labels[0] === 'note', 'nor a made-up kind');
    for (const [q, why] of [[null, 'empty'], [{}, 'empty'], [{text: ' a '}, 'empty'], [{text: 5}, 'empty'], [{text: 'x'.repeat(3001)}, 'long'], [{text: 'abc', email: 'nope'}, 'email'], [{text: 'abc', email: 'a`@b.co'}, 'email']]) ok(toIssue(q).error === why, 'refused as ' + why, JSON.stringify(q)?.slice(0, 60));
    const long = 'word '.repeat(400).trim(), body = toIssue({text: long + '\n\n' + 'y'.repeat(250) + '\n  indented 👩‍👩‍👧 ü'}).body, lines = body.split('\n');
    ok(lines.every(l => l.length <= 96) && (body.match(/word/g) || []).length === 400 && (body.match(/y/g) || []).length >= 250 && body.includes('\n  indented 👩‍👩‍👧 ü'), 'long lines are broken, nothing is lost', String(Math.max(...lines.map(l => l.length))));

    const real = globalThis.fetch;
    let calls = [], sixtieth = [], status = 201, busy = false;
    globalThis.fetch = async (url, o = {}) => { calls.push({url, ...o}); return o.method === 'POST' ? new Response('{}', {status}) : Response.json(sixtieth); };
    const env = {GITHUB_TOKEN: 'tok', REPO: 'me/notes', PER_DAY: '60', VISITOR: {limit: async () => ({success: !busy})}};
    const send = async (note, {origin = 'https://www.gptgames.dev', method = 'POST'} = {}) => {
        calls = [];
        const r = await worker.fetch(new Request('https://feedback.test/', {method, headers: {origin, 'cf-connecting-ip': '203.0.113.9'}, body: method === 'POST' ? typeof note === 'string' ? note : JSON.stringify(note) : undefined}), env);
        return {status: r.status, cors: r.headers.get('access-control-allow-origin'), error: r.status === 204 ? '' : (await r.json()).error, posts: calls.filter(c => c.method === 'POST')};
    };
    const note = {text: 'hello there'};
    let r = await send(note);
    ok(r.status === 201 && r.posts.length === 1 && r.posts[0].url === 'https://api.github.com/repos/me/notes/issues' && r.cors === 'https://www.gptgames.dev', 'a note becomes one issue', JSON.stringify(r));
    ok(!JSON.stringify(calls).includes('203.0.113.9'), 'the visitor’s address is not passed on');
    r = await send(note, {origin: 'https://elsewhere.test'}); ok(r.status === 403 && !calls.length && !r.cors, 'another site is refused');
    r = await send(null, {method: 'OPTIONS'}); ok(r.status === 204 && r.cors, 'the browser’s question beforehand is answered');
    r = await send({...note, trap: 'x'}); ok(r.status === 200 && !calls.length, 'a robot’s note goes nowhere');
    r = await send('{'); ok(r.status === 400 && !calls.length, 'nonsense is refused');
    r = await send('"' + 'x'.repeat(30000) + '"'); ok(r.status === 413 && !calls.length, 'and so is a flood of text');
    sixtieth = [{created_at: new Date(Date.now() - 36e5).toISOString()}]; r = await send(note); ok(r.status === 429 && r.error === 'full' && !r.posts.length, 'the day’s cap holds');
    sixtieth = [{created_at: new Date(Date.now() - 9e7).toISOString()}]; r = await send(note); ok(r.status === 201, 'and is gone the day after');
    status = 401; r = await send(note); ok(r.status === 502 && r.error === 'github', 'a dead token is reported, not swallowed');
    busy = true; r = await send(note); ok(r.status === 429 && r.error === 'busy' && !calls.length, 'five a minute');
    globalThis.fetch = real;
}

// ---------- the page ----------
async function pages() {
    let chromium;
    try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  skipped: Playwright is not installed'); return; }
    if (shots) mkdirSync(shots, {recursive: true});
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png'};
    const server = createServer((q, s) => {
        const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
        if (!f.startsWith(ROOT) || !extname(f) || !existsSync(f)) { s.writeHead(404); return s.end(); }
        s.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); s.end(readFileSync(f));
    }).listen(0);
    const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
    const VIEWS = {phone: {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}, small: {viewport: {width: 320, height: 568}, isMobile: true, hasTouch: true}, sideways: {viewport: {width: 740, height: 360}, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 800}}, dark: {viewport: {width: 1280, height: 800}, colorScheme: 'dark'}};
    await Promise.all(Object.entries(VIEWS).map(async ([view, o]) => {
        const ctx = await browser.newContext({...o, deviceScaleFactor: shots ? 2 : 1}), p = await ctx.newPage(), errors = [], sent = [];
        const shot = n => shots && p.screenshot({path: join(shots, `${view}_${n}.png`), fullPage: true});
        let answer = {status: 201, body: '{"ok":true}'};
        p.setDefaultTimeout(8000);
        p.on('pageerror', e => errors.push(e.message));
        await ctx.route(u => u.hostname !== 'localhost', r => {
            if (!r.request().url().startsWith('https://feedback.')) return r.abort();
            const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type'};
            if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers: cors});
            sent.push(r.request().postDataJSON());
            return answer ? r.fulfill({...answer, headers: cors, contentType: 'application/json'}) : r.abort();
        });
        const at = what => `${view}: ${what}`;
        await p.goto(base + 'feedback/?p=games/snake');
        await p.waitForFunction(() => document.getElementById('about').value === 'games/snake');
        ok(await p.evaluate(() => /screenshots\//.test(document.getElementById('pic').src)), at('the stamp shows the game'));
        ok(await p.isHidden('#dev'), at('the device is no topic yet'));
        await p.check('[value=broken]');
        ok(await p.isVisible('#device') && !await p.isChecked('#add'), at('what would be added is shown, and is not added unasked'));
        await p.waitForTimeout(250); await shot('form');
        ok(await p.evaluate(() => { scrollTo(500, 0); return !scrollX && [...document.querySelectorAll('select,textarea,button,input:not(#trap),.kinds span')].filter(e => e.checkVisibility()).every(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= document.documentElement.clientWidth; }); }), at('everything is within the window'));
        ok(await p.evaluate(() => [...document.querySelectorAll('select,textarea,input[type=email]')].every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)), at('no field makes an iPhone zoom'));
        await p.click('#send');
        ok(!sent.length && await p.isVisible('#wrong') && await p.evaluate(() => document.activeElement.id === 'text'), at('an empty note is not sent'));
        await p.fill('#text', 'It stops after the third apple');
        ok(await p.isHidden('#wrong'), at('the complaint goes once somebody writes'));
        await p.fill('#email', 'nobody@');
        await p.click('#send');
        ok(!sent.length && await p.evaluate(() => document.activeElement.id === 'email'), at('nor one with half an address'));
        await p.reload();
        await p.waitForFunction(() => document.getElementById('about').options.length > 100);
        ok(await p.inputValue('#text') === 'It stops after the third apple' && await p.isChecked('[value=broken]') && await p.inputValue('#about') === 'games/snake', at('a reload keeps the note'));
        ok(!sent.length, at('nothing was sent before Send'));
        for (const [a, says] of [[null, 'did not go through'], [{status: 502, body: '{"error":"github"}'}, 'did not go through'], [{status: 429, body: '{"error":"full"}'}, 'tomorrow']]) {
            answer = a; sent.length = 0;
            await p.click('#send');
            await p.waitForSelector('#wrong:visible');
            ok((await p.textContent('#wrong')).includes(says) && await p.inputValue('#text') !== '' && await p.isEnabled('#send'), at('a failure says so and keeps the note: ' + says));
        }
        answer = {status: 201, body: '{"ok":true}'}; sent.length = 0;
        await p.click('#send');
        await p.waitForSelector('#thanks:visible');
        ok(sent.length === 1 && JSON.stringify(sent[0]) === JSON.stringify({page: 'games/snake', kind: 'broken', text: 'It stops after the third apple', trap: ''}), at('one note, with nothing in it that was not chosen'), JSON.stringify(sent));
        ok(await p.isHidden('#about') && await p.isHidden('#send'), at('the form is gone'));
        await p.waitForTimeout(500); await shot('sent');
        ok(await p.evaluate(() => !sessionStorage.length && !document.cookie && !localStorage.length), at('nothing stays behind in the browser'));
        await p.click('#again');
        await p.check('[value=broken]'); await p.check('#add'); await p.fill('#text', 'Again'); await p.fill('#email', 'a@b.co'); await p.click('#send');
        await p.waitForSelector('#thanks:visible');
        ok(sent.length === 2 && sent[1].email === 'a@b.co' && /\d+×\d+/.test(sent[1].device), at('address and device go along when given'), JSON.stringify(sent[1]));
        await p.goto(base + 'feedback/?p=games/no_such"><b>');
        await p.waitForFunction(() => document.getElementById('about').options.length > 100);
        ok(await p.inputValue('#about') === '', at('an unknown page counts as the whole site'));
        await shot('site');

        // the way there from a tool
        await p.goto(base + 'tools/word_counter.html');
        await p.evaluate(() => document.querySelector('related-pages').scrollIntoView({block: 'center'}));
        const link = p.locator('related-pages .say');
        await link.waitFor();
        await p.waitForTimeout(400);
        if (shots) await p.screenshot({path: join(shots, `${view}_link.png`)});
        const [tab] = await Promise.all([ctx.waitForEvent('page'), link.click()]);
        await tab.waitForFunction(() => document.getElementById('about')?.value === 'tools/word_counter');
        ok(true, at('the link under a tool names the tool'));
        ok(!errors.length, at('no script errors'), errors.join('; '));
        await ctx.close();
    }));
    await browser.close(); server.close();
}
if (!args.includes('worker')) await pages();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
