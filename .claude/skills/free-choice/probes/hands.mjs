// Phones and a desktop for a tester who may only look and tap: a subagent that is to find its way through the site as a visitor does.
//
//   node .claude/skills/free-choice/probes/hands.mjs old=iphone new=android desk=desktop icon=app    # keeps running; stop it with Ctrl+C or its process id
//   curl -s 'localhost:8123/old/open?url=gptgames.dev'        # every answer names a fresh screenshot
//
// Each name is a browser of its own, on this checkout under the site's real address (absolute links stay in it, the clipboard works). `app` is an iPhone's app from the home
// screen. `old=iphone:seed.json` starts with that localStorage ({"key": "value"}). --out=<dir> takes the pictures and saved files (a folder in the system's temp directory otherwise), --port=8123.
// Commands: shot | open?url= | tap?x=&y= | drag?path=x,y,x,y,... (a finger that stays down along these points) | scroll?dy= | type?text= | key?name=Enter | back | clipboard | sendclipboard?to=<name> (a chat) | pickfile (the newest file saved on any of them, in an open file dialog)
// Give the tester these lines and the task, nothing about how the page is meant to work, and ask where they hesitated. In #796 two of them, with two tasks each,
// took under five minutes apiece and named a dozen things to mend that no script had seen.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, mkdirSync, mkdtempSync} from 'node:fs';
import {join, extname, basename} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright'), ROOT = fileURLToPath(new URL('../../../..', import.meta.url)), SITE = 'https://www.gptgames.dev/', args = process.argv.slice(2);
const flag = (n, or) => (args.find(a => a.startsWith(`--${n}=`)) || `--${n}=${or}`).slice(n.length + 3), OUT = flag('out', '') || mkdtempSync(join(tmpdir(), 'hands-')), PORT = +flag('port', 8123);
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.webm': 'video/webm', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.xml': 'text/xml'};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', phone = {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true};
const KINDS = {iphone: {...phone, userAgent: IPHONE}, app: {...phone, userAgent: IPHONE}, desktop: {viewport: {width: 1280, height: 800}},
    android: {...phone, userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'}};
mkdirSync(OUT, {recursive: true});
const all = {}, files = [];
await Promise.all(args.filter(a => !a.startsWith('--')).map(async a => {
    const [, name, kind, seed] = a.match(/^(\w+)=(\w+)(?::(.+))?$/) || [];
    if (!KINDS[kind]) throw new Error(`${a}: name=${Object.keys(KINDS).join('|')}, and :file.json for what it has stored`);
    // a browser each, because the clipboard is the browser's
    const c = await (await chromium.launch()).newContext({...KINDS[kind], serviceWorkers: 'block', ignoreHTTPSErrors: true, permissions: ['clipboard-read', 'clipboard-write']}), me = all[name] = {n: 0, said: []};
    await c.route(u => /(^|\.)gptgames\.dev$/.test(u.hostname), r => {
        let f = join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
        if (f.startsWith(ROOT) && existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
        const there = f.startsWith(ROOT) && existsSync(f);
        return r.fulfill({status: there ? 200 : 404, contentType: TYPES[extname(there ? f : '.html')] || 'application/octet-stream', body: readFileSync(there ? f : join(ROOT, '404.html'))});
    });
    if (kind === 'app') await c.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
    c.on('page', p => {
        me.page = p;
        p.on('dialog', d => { me.said.push('the browser asked, and was told yes: ' + d.message()); d.accept().catch(() => {}); });
        p.on('download', async d => { const f = join(OUT, basename(d.suggestedFilename())); await d.saveAs(f); files.push(f); me.said.push('saved: ' + basename(f)); });
        p.on('filechooser', f => { me.choose = f; me.said.push('a file dialog is open: pickfile'); });
        p.on('close', () => { me.page = c.pages().at(-1); });
    });
    const p = await c.newPage();
    if (seed) { await p.goto(SITE + 'robots.txt'); await p.evaluate(o => { for (const k in o) localStorage.setItem(k, o[k]); }, JSON.parse(readFileSync(seed, 'utf8'))); }
    await p.goto(SITE + 'robots.txt'); await p.goto('about:blank');
}));

const clip = p => p.evaluate(() => navigator.clipboard.readText()).catch(() => '');
const DO = {
    async open({page}, q) { const u = (q.get('url') || '').replace(/^(https?:\/\/)?(www\.)?/, ''); if (!/^gptgames\.dev(\/|$)/.test(u)) return 'only gptgames.dev'; await page.goto('https://www.' + u, {waitUntil: 'load', timeout: 20000}); },
    async tap({page}, q) { const at = [+q.get('x'), +q.get('y')]; await (page.viewportSize().width < 1000 ? page.touchscreen.tap(...at) : page.mouse.click(...at)); },
    async drag({page}, q) {
        const n = (q.get('path') || '').split(',').map(Number), at = n.slice(1).flatMap((y, i) => i % 2 ? [] : [[n[i], y]]), way = [at[0]];
        for (let i = 1; i < at.length; i++) for (let k = 1; k <= 8; k++) way.push([0, 1].map(j => at[i - 1][j] + (at[i][j] - at[i - 1][j]) * k / 8));
        if (page.viewportSize().width >= 1000) { await page.mouse.move(...at[0]); await page.mouse.down(); for (const p of way) await page.mouse.move(...p); return page.mouse.up(); }
        const s = await page.context().newCDPSession(page), send = (type, p) => s.send('Input.dispatchTouchEvent', {type, touchPoints: p ? [{x: p[0], y: p[1]}] : []});
        await send('touchStart', at[0]); for (const p of way.slice(1)) await send('touchMove', p); await send('touchEnd'); await s.detach();
    },
    async scroll({page}, q) { const {width, height} = page.viewportSize(); await page.mouse.move(width / 2, height / 2); await page.mouse.wheel(0, +q.get('dy')); },
    async type({page}, q) { await page.keyboard.type(q.get('text') || ''); },
    async key({page}, q) { await page.keyboard.press(q.get('name')); },
    async back({page}) { await page.goBack(); },
    async clipboard({page}) { return 'copied last: ' + (await clip(page)).slice(0, 400); },
    async sendclipboard({page}, q) { const to = all[q.get('to')], t = await clip(page); if (!to) return 'to whom?'; await to.page.bringToFront(); await to.page.evaluate(t => navigator.clipboard.writeText(t), t); return `the text reached ${q.get('to')} and is copied there`; },
    async pickfile(me) { if (!me.choose) return 'no file dialog is open'; if (!files.length) return 'nothing was saved yet'; await me.choose.setFiles(files.at(-1)); me.choose = null; return 'chosen: ' + basename(files.at(-1)); },
    async shot() { /* the picture comes anyway */ }
};
createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), [, name, what] = u.pathname.split('/'), me = all[name], lines = [];
    if (!me || !DO[what]) return r.end(`names: ${Object.keys(all).join(' ')}\ncommands: ${Object.keys(DO).join(' ')}\n`);
    try { lines.push(await DO[what](me, u.searchParams)); } catch (e) { lines.push('that failed: ' + e.message.split('\n')[0].slice(0, 200)); }
    await new Promise(go => setTimeout(go, 900));
    try { const f = join(OUT, `${name}_${++me.n}.png`); await me.page.screenshot({path: f}); lines.push('screen: ' + f); } catch (e) { lines.push('no picture: ' + e.message.split('\n')[0]); }
    r.end([...lines, ...me.said.splice(0)].filter(Boolean).join('\n') + '\n');
}).listen(PORT, '127.0.0.1', () => console.log(`ready on localhost:${PORT}, pictures in ${OUT}`));
