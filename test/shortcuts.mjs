// The browser's own shortcuts stay the browser's: Back, reload, find, bookmark, print, copy, zoom.
//   node test/shortcuts.mjs                  # every page of the catalogue (about a minute)
//   node test/shortcuts.mjs snake sleeve     # named pages only
//   SITE=/path/to/another/checkout node test/shortcuts.mjs
//
// A game that asks only for e.key === 'ArrowLeft' also takes Alt+Left, so its visitor cannot go back, and Ctrl+D bookmarks
// nothing because D steers. The cure is one line at the top of the page's key handler:
//   if (e.ctrlKey || e.metaKey || e.altKey) return;
// Presses every shortcut below on the page as it opens, behind its start button and after Enter and Space, and wants
// that no handler calls preventDefault(), goes fullscreen or writes to the clipboard. A page that means it stands in OWN
// with the reason. Also: the games that steer with Ctrl or Alt still can, and [ and ] typed with AltGr still arrive.
// What a page does with a shortcut without stopping it (Ctrl+C that also holds a piece) is seen only for those two
// calls; screens that take more than a button to reach are not seen. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.SITE || fileURLToPath(new URL('..', import.meta.url));
const names = process.argv.slice(2);
const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')))
    .filter(e => !names.length || names.includes(e.id)).map(e => e.url)
    .filter(u => /keydown/.test(readFileSync(join(ROOT, u), 'utf8')));

const C = {ctrlKey: true}, M = {metaKey: true}, A = {altKey: true};
const KEYS = [
    ['Alt+Left', 'ArrowLeft', A], ['Alt+Right', 'ArrowRight', A], ['Cmd+Left', 'ArrowLeft', M], ['Cmd+Right', 'ArrowRight', M], ['Cmd+[', '[', M],
    ['Ctrl+R', 'r', C], ['Cmd+R', 'r', M], ['F5', 'F5', {}], ['Ctrl+F', 'f', C], ['Cmd+F', 'f', M], ['Ctrl+D', 'd', C], ['Cmd+D', 'd', M],
    ['Ctrl+P', 'p', C], ['Ctrl+C', 'c', C], ['Cmd+C', 'c', M], ['Ctrl+S', 's', C], ['Ctrl+T', 't', C], ['Ctrl+W', 'w', C], ['Cmd+W', 'w', M],
    ['Ctrl+L', 'l', C], ['Ctrl++', '+', C], ['Ctrl+-', '-', C], ['Ctrl+0', '0', C], ['F11', 'F11', {}], ['F12', 'F12', {}]
];
// Taken on purpose. Saving, copying the result and duplicating are what these keys mean in an editor; a page's own
// search stands in for Ctrl+F where the browser's cannot see the text. Nothing may take Back, reload or zoom.
const OWN = {
    'tools/keyboard_tester.html': KEYS.map(k => k[0]),                 // shows which keys arrive
    'tools/ascii_camera.html': ['Ctrl+C', 'Cmd+C', 'Ctrl+S'],
    'tools/binary_to_text_converter.html': ['Ctrl+S'],
    'tools/epub_reader.html': ['Ctrl+F', 'Cmd+F'],                     // searches the whole book, not the open page
    'tools/html_table_generator.html': ['Ctrl+D', 'Cmd+D', 'Ctrl+C', 'Cmd+C'],
    'tools/html_tag_stripper.html': ['Ctrl+S'],
    'tools/image_cropper.html': ['Cmd+Left', 'Cmd+Right'],             // turns the photo; Cmd+[ still goes back
    'tools/image_editor.html': ['Ctrl+S'],
    'tools/invoice_generator.html': ['Ctrl+S'],
    'tools/number_to_words_converter.html': ['Ctrl+C', 'Cmd+C'],
    'tools/online_notepad.html': ['Ctrl+F', 'Cmd+F', 'Ctrl+S'],
    'tools/online_pixel_art_editor.html': ['Ctrl+C', 'Cmd+C', 'Ctrl+S'],
    'tools/online_video_editor.html': ['Ctrl+D', 'Cmd+D'],
    'tools/paste_to_markdown.html': ['Ctrl+D', 'Cmd+D', 'Ctrl+P', 'Ctrl+S'],
    'tools/pdf_sign.html': ['Ctrl+S'],
    'tools/photo_filter_editor.html': ['Ctrl+S'],
    'tools/php_code_minifier.html': ['Ctrl+S'],
    'tools/pixel_art_animator.html': ['Alt+Left', 'Alt+Right', 'Ctrl+S', 'Ctrl+C', 'Cmd+C'],   // moves the frame, as its help says
    'tools/regex_tester.html': ['Ctrl+S'],
    'tools/sleeve.html': ['Ctrl+F', 'Cmd+F', 'Ctrl+S'],
    'tools/sound_effect_generator.html': ['Ctrl+S'],
    'tools/svg_path_editor.html': ['Ctrl+C', 'Cmd+C']
};

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`;

const setup = () => {
    window.__did = [];
    Element.prototype.requestFullscreen = function () { window.__did.push('fullscreen'); return Promise.resolve(); };
    if (navigator.clipboard) navigator.clipboard.writeText = navigator.clipboard.write = () => { window.__did.push('clipboard'); return Promise.resolve(); };
    const CODE = {'[': 'BracketLeft', ']': 'BracketRight', '+': 'Equal', '-': 'Minus', ' ': 'Space'};
    window.__key = (type, key, mods = {}, code) => {
        code = code || CODE[key] || (/^[a-z]$/.test(key) ? 'Key' + key.toUpperCase() : /^\d$/.test(key) ? 'Digit' + key : key);
        const e = new KeyboardEvent(type, {key, code, bubbles: true, cancelable: true, composed: true, ...mods});
        (document.activeElement || document.body).dispatchEvent(e);
        return e.defaultPrevented;
    };
    window.__press = (key, mods, code) => { const p = window.__key('keydown', key, mods, code); window.__key('keyup', key, mods, code); return p; };
    window.__probe = KEYS => {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        const bad = [];
        for (const [name, key, mods] of KEYS) {
            window.__did.length = 0;
            const held = window.__press(key, mods);
            if (held) bad.push([name, 'taken']); else if (window.__did.length) bad.push([name, window.__did[0]]);
        }
        return bad;
    };
};

let failed = 0, next = 0;
const fail = s => { failed++; console.error('FAIL ' + s); };
const browser = await chromium.launch();
async function open(url) {
    const c = await browser.newContext({viewport: {width: 1280, height: 800}});
    await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    await c.addInitScript(setup);
    const g = await c.newPage();
    g.setDefaultTimeout(20000);
    g.on('dialog', d => d.dismiss().catch(() => {}));
    await g.goto(base + url, {waitUntil: 'domcontentloaded'});
    await g.waitForTimeout(400);
    return g;
}
async function look(url) {
    const g = await open(url), bad = new Map();
    const probe = async where => { for (const [name, how] of await g.evaluate(k => window.__probe(k), KEYS)) if (!(OWN[url] || []).includes(name) && !bad.has(name)) bad.set(name, `${name} ${how} (${where})`); };
    await probe('on opening');
    const start = await g.evaluate(() => {
        const b = [...document.querySelectorAll('button,.btn,[role=button]')].find(x => x.checkVisibility() && /^\W*(start|play|begin|new game|let.?s|go\b|enter|deal|continue|tee|throw|hunt)/i.test(x.textContent.trim()));
        if (b) b.click();
        return !!b;
    });
    if (start) { await g.waitForTimeout(500); await probe('after the start button'); }
    if (url.startsWith('games/')) for (const [key, name] of [['Enter', 'Enter'], [' ', 'Space']]) {
        await g.evaluate(k => window.__press(k), key);
        await g.waitForTimeout(250);
        await probe('after ' + name);
    }
    if (bad.size) fail(`${url}: ${[...bad.values()].join(', ')}`);
    await g.context().close();
}
await Promise.all(Array.from({length: 6}, async () => {
    while (next < pages.length) { const url = pages[next++]; await look(url).catch(e => fail(`${url}: ${e.message.split('\n')[0]}`)); }
}));

// ---- Ctrl, Alt and AltGr where they are the game's own keys
const own = {
    'games/blockdrop.html': async g => {
        await g.evaluate(() => { do __bw.start('marathon'); while (__bw.G.queue[0] === 'O' || __bw.G.cur && __bw.G.cur.k === 'O'); });   // the square shows no turn
        await g.waitForFunction(() => __bw.state === 'play' && __bw.G.cur);
        const r = await g.evaluate(() => {
            const at = () => [__bw.G.cur.r, __bw.G.cur.x], was = at();
            const kept = [__key('keydown', 'Control', {ctrlKey: true}, 'ControlLeft'), __key('keydown', 'ArrowLeft', {ctrlKey: true})];
            __key('keyup', 'ArrowLeft', {ctrlKey: true}); __key('keyup', 'Control', {}, 'ControlLeft');
            return {piece: __bw.G.cur.k, was, now: at(), kept};
        });
        return r.now[0] !== r.was[0] && r.now[1] < r.was[1] && r.kept.every(Boolean) || `Ctrl and left gave ${JSON.stringify(r)}`;
    },
    'games/kurve.html': async g => {
        const r = await g.evaluate(() => {
            join(1); join(3); go(); // Yellow (left Ctrl, left Alt) and Green (arrows)
            __key('keydown', 'Control', {ctrlKey: true}, 'ControlLeft');
            const kept = __key('keydown', 'ArrowLeft', {ctrlKey: true}), cmd = __key('keydown', 'ArrowLeft', {metaKey: true});
            const left = players.map(p => +!!p.left).join('');
            phase = 'gameover'; // the last round ends under their hands
            const late = __key('keydown', 'ArrowLeft', {ctrlKey: true});
            __key('keyup', 'Control', {}, 'ControlLeft'); __key('keydown', 'Alt', {altKey: true}, 'AltLeft');
            return [left, kept, cmd, late, __key('keydown', 'ArrowLeft', {altKey: true})].join();
        });
        return r === '11,true,false,true,false' || `Yellow and Green together gave ${r}`;
    },
    'games/tilt_maze.html': async g => {
        const r = await g.evaluate(() => {
            const at = sensIdx, m = {ctrlKey: true, altKey: true};
            __press(']', m); __press('[', m); __press('[', m); const down = sensIdx; __press(']', m);
            return [at, down, sensIdx];
        });
        return r[1] === Math.max(0, r[0] - 1) && r[2] === r[1] + 1 || `AltGr brackets gave ${r}`;
    }
};
for (const [url, test] of Object.entries(own)) {
    if (!pages.includes(url)) continue;
    const g = await open(url), r = await test(g).catch(e => e.message.split('\n')[0]);
    if (r !== true) fail(`${url}: ${r}`);
    await g.context().close();
}

await browser.close();
server.close();
if (failed) { console.error(`${failed} of ${pages.length} pages with keys take a shortcut of the browser`); process.exit(1); }
console.log(`ok: ${pages.length} pages with keys leave the browser its shortcuts`);
