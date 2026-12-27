#!/usr/bin/env node
// No page locks the browser up while it opens. npm run test:opening
//
//   node test/opening.mjs                 # every page of the catalogue, about a minute and a half
//   node test/opening.mjs 8-ball skyline  # named pages, with the functions that take the time
//
// Promises: the script a page runs while it opens (until 0.7 s after the document is read, at phone size) stays under
// LIMIT. While script runs, nothing scrolls and no tap lands; a phone is some four times slower than the machine this was
// tuned on, so 1.5 s here is six there. Six pages had grown past that unnoticed: a texture painted with sines per
// pixel, noise asked for again at the same points or where it is multiplied by nothing, a layer drawn twice at one size.
//
// Counted is JavaScript only, by function, from Chromium's profiler. Waiting for the graphics card is left out: this
// Chromium draws WebGL in software, which says nothing about a phone. Times are scaled by a fixed piece of arithmetic
// timed first, and a page over the limit is measured again on its own before it fails, so a busy machine is no verdict.
// Requests to other hosts are blocked, except for pages named in NEEDS, which do their work only with a library.
import {readFileSync, existsSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';

// Two pages build a whole world first (6,500 trees; a million cells of sea and islands). Lower these when they learn to do
// part of it later; do not add to them for a page that could do less. Mushy Peas puts up 43,000 pieces in steps of 24 ms behind a
// drawing that a worker keeps moving; all of that now falls into the time measured here, where a third used to come after it.
const LIMIT = 1500, SLOWER = {'games/timberbound.html': 5500, 'games/lanternwind.html': 2600, 'games/mushy_peas.html': 2100};
const NEEDS = ['games/mushy_peas.html', 'games/timberbound.html', 'games/fresh_oil.html', 'games/bottom_of_the_sea.html', 'games/lanternwind.html', 'tools/virtual_art_gallery.html'];
// functions of a page that only wait for the graphics card, where the profiler books the wait on the caller
const WAITS = {'tools/window_sunlight_calculator.html': /^(settle|makeRoom|draw)$/, 'games/one_evening.html': /^(Renderer|prog|tex|portrait)$/, 'games/fresh_oil.html': /^x$/, 'games/mushy_peas.html': /^x$/};
const NATIVE = /^(\(program\)|\(idle\)|\(root\)|tex(Sub)?(Image|Storage)|readPixels|draw(Elements|Arrays)|compileShader|linkProgram|get(Program|Shader|Uniform|Active|Extension|Context|Parameter|Error)|finish|bufferData|generateMipmap|clear$)/;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), only = process.argv.slice(2);
let chromium; try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { console.log('skipped: playwright is not installed'); process.exit(0); }
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm'};
const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !extname(f) || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();

const pages = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8'))).map(e => e.url)
    .filter(u => existsSync(join(ROOT, u)) && (!only.length || only.some(o => u.endsWith(`/${o}.html`))));

// how long the same sum takes here, against the machine LIMIT was set on
const speed = async () => { const p = await browser.newPage(); const ms = await p.evaluate(() => { const go = () => { const t = performance.now(); let a = 0; for (let i = 0; i < 6e6; i++) a += Math.sin(i) * Math.exp(-i / 1e6); window.sum = a; return performance.now() - t; }; go(); return Math.min(go(), go(), go()); }); await p.close(); return ms / REFERENCE; };
const REFERENCE = 470;

async function open(url) {
    const ctx = await browser.newContext({viewport: {width: 390, height: 664}, deviceScaleFactor: 3, isMobile: true, hasTouch: true}), p = await ctx.newPage();
    p.on('dialog', d => d.dismiss().catch(() => {}));
    if (!NEEDS.includes(url)) await p.route(/^https:/, r => r.abort());
    try {
        const cdp = await ctx.newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.start');
        await p.goto(base + url, {waitUntil: 'domcontentloaded', timeout: 60000}); await p.waitForTimeout(700);
        const {profile} = await cdp.send('Profiler.stop'), at = new Map(profile.nodes.map(n => [n.id, n.callFrame])), by = {}; let ms = 0;
        profile.samples.forEach((s, i) => { const f = at.get(s), t = profile.timeDeltas[i] / 1000; if (NATIVE.test(f.functionName) || WAITS[url]?.test(f.functionName)) return; ms += t; const k = `${f.functionName || 'unnamed'}:${f.lineNumber + 1}`; by[k] = (by[k] || 0) + t; });
        return {url, ms, top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, only.length ? 6 : 3).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')};
    } catch (e) { return {url, ms: Infinity, top: e.message.split('\n')[0]}; } finally { await ctx.close(); }
}

const scale = await speed(), limit = u => (SLOWER[u] || LIMIT) * scale, queue = [...pages], seen = [];
await Promise.all(Array.from({length: only.length ? 1 : 4}, async () => { for (let u = queue.shift(); u; u = queue.shift()) seen.push(await open(u)); }));
let failed = 0;
for (let r of seen.sort((a, b) => b.ms - a.ms)) {
    if (only.length) console.log(`${Math.round(r.ms)} ms  ${r.url}  ${r.top}`);
    if (r.ms <= limit(r.url)) continue;
    r = await open(r.url);
    if (r.ms > limit(r.url)) { failed++; console.log(`  FAIL  ${r.url}: ${Math.round(r.ms)} ms of script while opening, ${Math.round(limit(r.url))} allowed here\n          ${r.top}`); }
}
await browser.close(); server.close();
console.log(`opening: ${seen.length} pages, ${failed ? failed + ' too slow' : 'none too slow'} (this machine takes ${scale.toFixed(2)} times the reference)`);
process.exit(failed || !seen.length ? 1 : 0);
