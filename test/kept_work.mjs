// What a visitor made on a tool's page is still there after a reload: tables, drawings, documents (keep.js).
//   node test/kept_work.mjs                      # every page below, about 20 seconds
//   node test/kept_work.mjs latex_editor         # named pages only
//   node test/kept_work.mjs --site=/path/to/copy # against another copy of the site
//
// Promises, for each page: an untouched visit stores nothing and shows no line; work made with the page's own controls
// comes back after a reload with its preview or output, and a line says so; "Start over" gives the page a new visitor
// sees and stays so, "Undo" brings the work back; a damaged save starts afresh; without storage, with a full one, or
// without keep.js the page still works; nothing is thrown. Extra: the LaTeX editor and the HTML table generator take
// over what their older versions stored, a shared link of the template generator wins over kept work without losing it,
// and a child's drawing survives being turned, reloaded and turned back without shrinking, or asks before it is lost.
// A page that loads keep.js and is missing here fails. Needs Playwright's Chromium, no server and no network: marked is
// stood in for by a line. Pictures and several files in the LaTeX editor: npm run test:latex.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, readdirSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site='));
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const names = args.filter(a => !a.startsWith('--'));
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/tools/`;

let passed = 0, failed = 0;
const check = (page, ok, what, detail = '') => {
    if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${page}: ${what}`); }
    else { failed++; console.error(`FAIL ${page}: ${what} ${detail}`); }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const short = v => String(JSON.stringify(v)).slice(0, 160);

const STAND_INS = [
    [/tailwindcss/, 'window.tailwind = {}'],
    [/\/marked/, 'window.marked = {parse: s => s.replace(/</g, "&lt;")}']
];

// make: work done as a visitor does it. see: what the visitor then sees, output included.
const PAGES = {
    barcode_generator: {
        async make(p) { await p.fill('#src', 'A-1\tMug\nA-2\tBowl'); await p.fill('#copies', '3'); await p.click('#colChecks input'); },
        see: () => [document.getElementById('src').value, document.getElementById('cap').textContent, document.getElementById('colChecks').querySelectorAll('input:checked').length],
        has: s => s[0].endsWith('Bowl') && s[1].startsWith('6 labels') && s[2] === 0,
        damaged: {src: 'A-1', f: [1, 2], off: []}
    },
    printable_calendar: {
        async make(p) { await p.fill('#text', 'Mum 14 March 1961'); await p.waitForTimeout(300); await p.click('[data-v=year]'); },
        see: () => [document.getElementById('text').value, [...document.querySelectorAll('#view text')].map(t => t.textContent).join(' ').slice(0, 30), document.getElementById('view').textContent.includes('Mum (')],
        has: s => s[0].includes('Mum') && s[2],
        damaged: {text: 7, layout: 'week'}
    },
    sudoku_solver: {
        async make(p) { await p.locator('.c').first().click(); for (const k of '53') await p.click(`#pad button:text-is("${k}")`); await p.click('#pad [aria-label="Next square"]'); await p.click('#pad button:text-is("7")'); },
        see: () => [[...document.querySelectorAll('.c')].map(e => e.textContent || '.').join(''), document.getElementById('say').textContent],
        has: s => s[0].startsWith('53.7.') && s[1].startsWith('3 clues'),
        damaged: {v: '5'.repeat(80), k: '1'.repeat(80), at: 0, view: '', ex: false}
    },
    loan_calculator: {
        async make(p) { await p.fill('#amount', '180000'); await p.fill('#rate', '3.9'); await p.click('#more summary'); await p.fill('#xm', '150'); },
        see: () => [document.getElementById('amount').value.replace(/\D/g, ''), document.getElementById('big').textContent, document.getElementById('facts').textContent],
        has: s => s[0] === '180000' && s[2].includes('sooner'),
        damaged: {mode: 'steal', cur: 'USD'}
    },
    markdown_table_generator: {
        async make(p) {
            await p.click('[data-row="3"][data-col="2"]'); await p.keyboard.press('Enter'); await p.click('summary'); await p.click('[data-do="col+"]');
            await p.fill('[data-row="0"][data-col="0"]', 'Fruit'); await p.fill('[data-row="4"][data-col="3"]', 'a | b');
            await p.click('[data-al="right"]');
        },
        see: () => [document.getElementById('md').value, [...document.querySelectorAll('#grid textarea')].map(e => e.value)],
        has: s => s[0].includes('Fruit') && s[0].includes('a \\| b') && s[1].length === 20,
        damaged: {rows: [['a'], ['b', 'c']], aligned: ['left']}
    },
    html_table_generator: {
        async make(p) {
            await p.click('#live .e[data-r="1"][data-c="0"]'); await p.keyboard.press('Control+a'); await p.keyboard.type('Plum');
            await p.click('#designs >> text=Bold');
            await p.waitForTimeout(500);
        },
        see: () => [document.querySelector('#live table').innerText, document.getElementById('code').textContent, document.querySelector('#designs [aria-pressed=true]').dataset.d],
        has: s => s[0].includes('Plum') && s[1].includes('Plum') && s[2] === 'Bold',
        damaged: ['x']
    },
    paste_table: {
        async make(p) {
            await p.click('[data-act="start"]');
            await p.click('[data-r="0"][data-c="0"]'); await p.keyboard.type('Fruit');
            await p.click('[data-r="1"][data-c="0"]'); await p.keyboard.type('<b>Plum');
            await p.selectOption('#format', 'json').catch(() => {});
            await p.waitForTimeout(250);
        },
        see: () => [[...document.querySelectorAll('#table-preview [data-c]')].map(e => e.textContent), document.getElementById('text-output').value, document.getElementById('format').value],
        has: s => s[0].includes('<b>Plum') && s[1].includes('Plum'),
        damaged: {grid: [['a'], 7]}
    },
    text_to_handwriting: {
        async make(p) {
            await p.fill('#text', 'Dear Anna,\n\nsee you in May.'); await p.click('[data-id=Kalam]');
            await p.click('#inks button:nth-child(4)'); await p.click('#papers [data-id=grid]'); await p.uncheck('#margin');
            await p.fill('#size', '4.4'); await p.waitForTimeout(400);
        },
        see: () => { let h = 0; for (const c of document.getElementById('page').toDataURL()) h = h * 31 + c.charCodeAt(0) | 0;
            return [document.getElementById('text').value, [...document.querySelectorAll('[aria-pressed=true]')].map(e => e.dataset.id), document.getElementById('vSize').textContent, document.getElementById('margin').checked, document.getElementById('status').textContent, h]; },
        has: s => s[0].startsWith('Dear Anna') && s[1].includes('#9b2c24') && s[2] === '4.4 mm' && !s[3],
        random: true,   // each visit writes the letter in another hand, so only the text is compared after starting over
        damaged: {fields: 3}
    },
    svg_path_editor: {
        async make(p) {
            await p.click('#generate-shape'); await p.fill('#stroke-hex', '#123456'); await p.keyboard.press('Tab');
            await p.waitForTimeout(600);
        },
        see: () => [[...document.querySelectorAll('#paths path')].map(e => e.getAttribute('d')), document.getElementById('layers').textContent.replace(/\s+/g, ' ')],
        has: s => s[0].length >= 2,
        damaged: [{id: 'p1', segs: [['M', null, 3]]}]
    },
    html_template_generator: {
        async make(p) {
            await p.selectOption('#preset', {index: 2}); await p.fill('#brand', 'Plum & Sons'); await p.fill('#radius', '3');
            await p.waitForTimeout(500);
        },
        see: () => [document.getElementById('brand').value, document.getElementById('preset').value, document.getElementById('radiusVal').textContent, document.getElementById('sourceCode').textContent],
        has: s => s[3].includes('Plum &'),
        damaged: '%%%'
    },
    regex_tester: {
        async make(p) {
            await p.fill('#regex', '(p)lum'); await p.fill('#test-text', 'a Plum, a plum'); await p.click('#t-replace'); await p.fill('#replacement-text', '$1ear');
            await p.click('.flag-button[data-flag="i"]'); await p.waitForTimeout(600);
        },
        see: () => [document.getElementById('regex').value, document.getElementById('test-text').value, document.getElementById('replacement-text').value,
            [...document.querySelectorAll('.flag-button.active')].map(e => e.dataset.flag), document.getElementById('matches-list').textContent, document.getElementById('replace-output').textContent],
        has: s => s[3].includes('i') && s[4].includes('Plum'),
        damaged: {fields: {}, flags: 5}
    },
    css_keyframe_editor: {
        async make(p) {
            await p.click('#presets button:has(span[data-n=bounce])'); await p.click('#track button >> nth=1'); await p.fill('#v-transform-0', '-3rem'); await p.keyboard.press('Enter');
            await p.fill('#dur', '2'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
        },
        see: () => [document.getElementById('code').value, document.getElementById('dur').value, [...document.querySelectorAll('#track button')].map(b => b.textContent)],
        has: s => s[0].includes('translateY(-3rem)') && s[0].includes('bounce 2s') && s[2].length === 3,
        damaged: {css: 'body { color: red }'}
    },
    latex_editor: {
        async make(p) { await p.evaluate(() => { const t = document.getElementById('typed'); t.value = '\\section{Plums} are $x^2$'; t.dispatchEvent(new Event('input', {bubbles: true})); }); await p.waitForTimeout(1000); },
        see: () => [document.getElementById('typed').value, document.getElementById('preview').textContent.trim().slice(0, 40)],
        has: s => s[0].includes('Plums') && s[1].includes('Plums'),
        settle: 1100,
        damaged: {a: 1}
    },
    drawing_for_kids: {
        async make(p) {
            if (await p.locator('#onboard-go').isVisible()) { await p.click('#onboard-go'); await p.waitForTimeout(400); }
            await stroke(p, 200, 200); await stroke(p, 300, 420);
        },
        see: () => inkBox(),
        has: s => s && s[2] > 100,
        silent: true,   // full screen for a child: no line of text, the bin starts afresh
        async fresh(p) { await p.evaluate(() => { handleClear(); handleClear(); }); await p.keyboard.press('Shift'); },
        damaged: 'data:text/html,x'
    }
};
async function stroke(p, x, y) {
    await p.mouse.move(x, y); await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(x + i * 18, y + (i % 2) * 24);
    await p.mouse.up(); await p.waitForTimeout(150);
}
// Where there is ink on the child's sheet, in screen pixels: left, top, width, height.
const INK = `window.inkBox = () => { const c = document.querySelector('#canvas-container canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 1e9, b = 1e9, e = -1, f = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] + d[i + 1] + d[i + 2] < 700) { a = Math.min(a, x); b = Math.min(b, y); e = Math.max(e, x); f = Math.max(f, y); } }
    return e < 0 ? null : [a, b, e - a, f - b]; }`;

const listed = readdirSync(join(ROOT, 'tools')).filter(f => f.endsWith('.html') && /src="[^"]*keep\.js"/.test(readFileSync(join(ROOT, 'tools', f), 'utf8'))).map(f => f.slice(0, -5));
for (const f of listed) if (!PAGES[f]) check(f, false, 'loads keep.js but has no entry in this suite');

const browser = await chromium.launch();
async function visit(name, opts = {}) {
    const c = await browser.newContext({viewport: opts.size || {width: 1200, height: 900}, acceptDownloads: false});
    await c.route(u => u.hostname !== '127.0.0.1', r => { const s = STAND_INS.find(([re]) => re.test(r.request().url())); return s ? r.fulfill({contentType: 'text/javascript', body: s[1]}) : r.abort(); });
    if (opts.noKeep) await c.route('**/keep.js', r => r.abort());
    await c.addInitScript(INK);
    if (opts.init) await c.addInitScript(opts.init);
    const p = await c.newPage(), errors = [], asked = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => { asked.push(d.type()); d.accept().catch(() => {}); });
    const P = PAGES[name], settle = () => p.waitForTimeout(P.settle || 450);
    return {p, c, errors, asked, settle,
        open: async (h = '') => { await p.goto('about:blank'); await p.goto(base + name + '.html' + h, {waitUntil: 'load'}); await settle(); },
        reload: async () => { await p.reload({waitUntil: 'load'}); await settle(); },
        see: () => p.evaluate(P.see), line: () => p.evaluate(() => document.querySelector('kept-work')?.textContent || ''),
        stored: () => p.evaluate(k => localStorage.getItem('kept.' + k), name)};
}

async function run(name) {
    const P = PAGES[name], ok = (...a) => check(name, ...a);
    const first = s => P.random ? [s[0], s[2]] : s;
    const all = await Promise.all([
        async () => {
            const v = await visit(name), {p} = v;
            await v.open();
            const fresh = await v.see();
            await p.keyboard.press('Shift'); await p.waitForTimeout(600);
            await v.reload();
            ok(await v.stored() === null && !await v.line(), 'an untouched visit stores nothing');
            ok(same(first(await v.see()), first(fresh)), 'and looks the same the next time');
            await P.make(p);
            const made = await v.see();
            ok(P.has(made), 'the work is on the page', short(made));
            await v.reload();
            let now = await v.see();
            ok(same(now, made), 'it is all there after a reload', `${short(made)} -> ${short(now)}`);
            if (!P.silent) ok(/is back/.test(await v.line()), 'and a line says so', await v.line());
            await v.reload(); now = await v.see();
            ok(same(now, made), 'and after a second one');
            if (P.fresh) await P.fresh(p); else await p.click('kept-work button');
            await v.settle(); now = await v.see();
            ok(same(first(now), first(fresh)), 'starting over gives the page a new visitor sees', `${short(fresh)} -> ${short(now)}`);
            if (!P.fresh) {
                await p.click('kept-work button'); await v.settle();
                ok(same(await v.see(), made), 'and can be undone');
                await p.click('kept-work button'); await v.settle();
            }
            await p.waitForTimeout(600); await v.reload();
            ok(same(first(await v.see()), first(fresh)) && await v.stored() === null, 'a fresh start stays fresh');
            // Work that is hidden the moment it is made, before the half second is over.
            await P.make(p); await p.evaluate(() => dispatchEvent(new Event('pagehide')));
            ok(!!await v.stored(), 'leaving the page saves at once');
            ok(!v.errors.length, 'nothing is thrown', v.errors[0]);
            ok(!v.asked.length, 'no dialog asks anything', v.asked.join());
            await v.c.close();
        },
        async () => {
            for (const bad of ['{', JSON.stringify({v: 1, address: '', work: P.damaged}), JSON.stringify({v: 9})]) {
                const v = await visit(name);
                await v.open(); const fresh = await v.see();
                await v.p.evaluate(([k, b]) => localStorage.setItem('kept.' + k, b), [name, bad]);
                await v.reload();
                ok(same(first(await v.see()), first(fresh)) && !v.errors.length && !await v.line(), 'a damaged save starts afresh', bad.slice(0, 40) + ' ' + (v.errors[0] || ''));
                await v.c.close();
            }
        },
        async () => {
            const no = 'const no = () => { throw new DOMException("no", "QuotaExceededError"); };';
            for (const [what, o] of [['a full storage', {init: no + 'Storage.prototype.setItem = no;'}], ['without keep.js', {noKeep: true}]]) {
                const v = await visit(name, o);
                await v.open(); await P.make(v.p); await v.p.waitForTimeout(600);
                // Drawing for Kids stores that its welcome was seen, which is not what is asked here.
                const thrown = v.errors.filter(e => !(name === 'drawing_for_kids' && e === 'no'));
                ok(P.has(await v.see()) && !thrown.length, `works with ${what}`, thrown[0] || short(await v.see()));
                await v.c.close();
            }
        }
    ].map(f => f().catch(e => ok(false, 'ran to the end', e.message.split('\n')[0]))));
    await EXTRA[name]?.(ok);
    return all;
}

const EXTRA = {
    async paste_table(ok) {
        const v = await visit('paste_table'); await v.open(); await PAGES.paste_table.make(v.p); await v.reload();
        await v.p.click('#clear-btn'); await v.p.waitForTimeout(650);
        ok(!await v.line(), 'a cleared table is no longer said to be back');
        await v.c.close();
    },
    async latex_editor(ok) {
        const v = await visit('latex_editor'); await v.open(); const fresh = await v.see();
        await v.p.evaluate(() => localStorage.setItem('latexeditor_autosave', 'My thesis')); await v.reload();
        ok((await v.see())[0] === 'My thesis' && !v.asked.length, 'takes over the older autosave without a question');
        ok(await v.p.evaluate(() => localStorage.getItem('latexeditor_autosave')) === null && !!await v.stored(), 'which has moved then');
        await v.c.close();
        const w = await visit('latex_editor'); await w.open();
        await w.p.evaluate(t => localStorage.setItem('latexeditor_autosave', t), fresh[0]); await w.reload();
        ok(!await w.line() && await w.p.evaluate(() => localStorage.getItem('latexeditor_autosave')) === null, 'an autosaved example is not called yours');
        await w.c.close();
        const x = await visit('latex_editor', {init: 'const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith("kept.")) throw new DOMException("no", "QuotaExceededError"); put.call(this, k, v); };'});
        await x.open(); await x.p.evaluate(() => localStorage.setItem('latexeditor_autosave', 'My thesis')); await x.reload();
        ok(await x.p.evaluate(() => localStorage.getItem('latexeditor_autosave')) === 'My thesis', 'and stays where it was if there is no room to move it');
        await x.c.close();
    },
    async html_table_generator(ok) {
        const v = await visit('html_table_generator'); await v.open();
        await v.p.evaluate(() => localStorage.setItem('tableGenerator-state', JSON.stringify({rows: 4, cols: 6, cellWidth: 133, striped: true, borderColor: '#ff0000', contentType: 'empty', captionText: 'Plums', caption: true})));
        await v.reload();
        const s = await v.p.evaluate(() => { const code = document.getElementById('code').textContent; return [document.querySelectorAll('#live thead th').length, code.includes('width: 133px'), code.includes('1px solid #ff0000'), document.querySelectorAll('#live tbody tr').length, document.querySelector('#live caption')?.textContent.trim()]; });
        ok(same(s, [6, true, true, 4, 'Plums']), 'takes over the settings of the older version, table included', short(s));
        await v.c.close();
    },
    async html_template_generator(ok) {
        const a = await visit('html_template_generator'); await a.open(); await a.p.fill('#brand', 'From a friend');
        await a.p.click('#shareBtn'); const link = await a.p.evaluate(() => location.hash);
        await a.p.fill('#brand', 'Changed after sharing'); await a.p.waitForTimeout(700); await a.reload();
        ok((await a.see())[0] === 'Changed after sharing', 'work goes on after its link was copied', (await a.see())[0]);
        await a.c.close();
        const v = await visit('html_template_generator'); await v.open(); await v.p.fill('#brand', 'My own'); await v.p.waitForTimeout(700);
        await v.open(link);
        ok((await v.see())[0] === 'From a friend', 'a shared link shows what was shared');
        await v.p.click('kept-work button'); await v.settle();
        ok((await v.see())[0] === 'My own', 'and the own work is one tap away');
        await v.c.close();
    },
    async drawing_for_kids(ok) {
        const v = await visit('drawing_for_kids', {size: {width: 400, height: 800}}); await v.open(); await PAGES.drawing_for_kids.make(v.p); await v.p.waitForTimeout(700);
        const made = await v.see();
        for (const size of [{width: 800, height: 400}, {width: 400, height: 800}, {width: 800, height: 400}, {width: 400, height: 800}]) {
            await v.open('?' + size.width); await v.p.setViewportSize(size); await v.reload(); await v.p.keyboard.press('Shift'); await v.p.waitForTimeout(600);
        }
        const now = await v.see();
        ok(!!now && now.every((n, i) => Math.abs(n - made[i]) <= 2), 'a drawing turned and reloaded again and again keeps its size', `${made} -> ${now}`);
        await v.c.close();
        const u = await visit('drawing_for_kids'); await u.open(); await PAGES.drawing_for_kids.make(u.p); await u.reload();
        const back = await u.see();
        await u.p.evaluate(() => doUndo()); await u.p.waitForTimeout(200);
        ok(same(await u.see(), back), 'undo does not wipe the picture that came back');
        await stroke(u.p, 700, 200); await u.p.click('#btn-undo'); await u.p.waitForTimeout(300);
        ok(same(await u.see(), back), 'but takes back what was added to it');
        const bin = u.p.locator('#btn-clear');
        await u.p.click('#btn-actions');
        await u.p.waitForTimeout(400);
        const b = await bin.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await u.p.mouse.click(x, y); await u.p.waitForTimeout(400); await u.p.mouse.click(x, y); await u.p.waitForTimeout(700); await u.reload();
        ok(await u.see() === null, 'two taps on the bin throw it away for good');
        await u.c.close();
        const f = await visit('drawing_for_kids', {init: 'const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith("kept.")) throw new DOMException("no", "QuotaExceededError"); put.call(this, k, v); };'});
        await f.open(); await PAGES.drawing_for_kids.make(f.p); await f.p.waitForTimeout(700); await f.p.reload();
        ok(f.asked.includes('beforeunload'), 'a drawing that could not be kept is not dropped without a question');
        await f.c.close();
    }
};

const todo = (names.length ? names : Object.keys(PAGES)).slice();
for (const n of todo) if (!PAGES[n]) { console.error('no such page here: ' + n); process.exit(1); }
await Promise.all([0, 1, 2, 3].map(async () => { let n; while (n = todo.shift()) await run(n).catch(e => check(n, false, 'ran to the end', e.message.split('\n')[0])); }));
await browser.close(); server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
