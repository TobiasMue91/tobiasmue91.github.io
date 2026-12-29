// What the probes here share: the list of pages, a server for the repository, and a few pages open side by side.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'};
const names = process.argv.slice(2).filter(a => !a.startsWith('--'));

// Paths of catalogue pages: the kind asked for (or --tools), only those whose source matches, only the named ones.
export function pages(kind = process.argv.includes('--tools') ? 'tools' : 'games', source = /./) {
    const of = k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`))).map(e => ({id: e.id, path: (e.url || `${k}/${e.id}.html`).split('?')[0]}));
    const all = names.length ? [...of('games'), ...of('tools')].filter(e => names.includes(e.id)) : of(kind);
    for (const n of names) if (!all.some(e => e.id === n)) throw new Error('not in the catalogue: ' + n);
    return all.filter(e => existsSync(join(ROOT, e.path)) && source.test(readFileSync(join(ROOT, e.path), 'utf8')));
}

// Runs look(page, id, open) on every page, five at a time, each in a browser profile of its own (`as`: its window, a desktop's if left out). Other hosts are blocked.
export async function each(list, look, as = {viewport: {width: 1280, height: 800}}) {
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch(), todo = [...list], failed = [];
    await Promise.all(Array.from({length: 5}, async () => {
        for (let e; e = todo.shift();) {
            const context = await browser.newContext(as), page = await context.newPage();
            await context.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
            const open = async () => { await page.goto(base + e.path, {waitUntil: 'domcontentloaded', timeout: 15000}); await page.waitForTimeout(400); };
            try { await open(); await look(page, e.id, open); } catch (x) { failed.push(`${e.id} (${x.message.split('\n')[0].slice(0, 80)})`); }
            await context.close().catch(() => {});
        }
    }));
    await browser.close(); server.close();
    if (failed.length) console.log(`could not be looked at: ${failed.join(', ')}`);
}
