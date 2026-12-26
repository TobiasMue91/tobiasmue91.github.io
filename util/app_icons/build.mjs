#!/usr/bin/env node
// What a phone needs to put a page on its home screen: apps/<games|tools>/<id>.png and .webmanifest, one pair for every entry of the
// catalogue. homescreen.js hangs them into the page.
//
//   npm i --prefix /tmp/icons @iconify-json/fluent-emoji@1 @fontsource/inter@5   # once: the drawings (Microsoft, MIT) and the letters (OFL),
//                                                 # outside the repository, where npm would add another Playwright; ICONS=<folder> for another place
//   node util/app_icons/build.mjs                 # the icons that are missing or whose line has changed, and all manifests
//   node util/app_icons/build.mjs snake chess     # these icons again
//   node util/app_icons/build.mjs --sheet=out.png # also a picture of all icons, to look at
//   node util/app_icons/build.mjs --check         # is everything there and up to date? Needs nothing installed (test/homescreen.mjs asks)
//
// icons.txt has a line for every page: its address, what stands on the icon, the colour of the tile (TILES below).
//   snake            one drawing, by its name at https://icon-sets.iconify.design/fluent-emoji/
//   duck+bullseye    a large one and a small one at its corner
//   rock,scissors    two to four of one size
//   =2048            letters; also with a small drawing: =.*+speech-balloon
// Two icons may not be the same. The names under the icons are those of data/related.json, so run util/related.mjs first.
// The small copy of each line in apps/made.json tells which icons are out of date.
import {readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync} from 'fs';
import {execFileSync} from 'child_process';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '../..'), OUT = join(ROOT, 'apps'), SIZE = 512, SAVED = 384;
const args = process.argv.slice(2), check = args.includes('--check'), sheet = (args.find(a => a.startsWith('--sheet=')) || '').slice(8);
const only = args.filter(a => !a.startsWith('--'));
const read = f => readFileSync(join(ROOT, f), 'utf8');
// light, dark, and whether letters on it are dark
const TILES = {
    red: ['#ff6b5e', '#d0263c'], orange: ['#ffa03d', '#ef5b1c'], amber: ['#ffd24a', '#f59a0c', 1], lime: ['#c3e84f', '#6fb01c', 1], green: ['#3fc97a', '#0c8a50'],
    teal: ['#3bd0c0', '#0b8387'], sky: ['#7dd6ff', '#2795e6'], blue: ['#4f93ff', '#1e4fd0'], indigo: ['#7a7cf5', '#3a33ad'], violet: ['#b27bf8', '#6d2fd0'],
    pink: ['#ff8cc0', '#dd3583'], slate: ['#56657d', '#232c3d'], night: ['#34397a', '#0f1030'], cream: ['#fffaf0', '#f0dfc0', 1], sand: ['#f0d9a8', '#cfa460', 1], mint: ['#d3f7e0', '#86d9b0', 1]
};

const names = JSON.parse(read('data/related.json')), pages = ['games', 'tools'].flatMap(f => JSON.parse(read(`data/${f}.json`)).map(e => e.url.replace(/\.html$/, '')));
const lines = new Map(readFileSync(join(HERE, 'icons.txt'), 'utf8').split('\n').filter(l => l.trim() && l[0] !== '#').map(l => { const [page, what, tile] = l.trim().split(/\s+/); return [page, {what, tile}]; }));
const wrong = [], twice = new Map();
for (const p of pages) if (!lines.has(p)) wrong.push(`${p}: no line in util/app_icons/icons.txt`);
for (const [p, {what, tile}] of lines) {
    if (!pages.includes(p)) wrong.push(`${p}: in icons.txt but not in the catalogue`);
    if (!TILES[tile]) wrong.push(`${p}: no tile "${tile}", there are ${Object.keys(TILES).join(', ')}`);
    if (twice.has(what + tile)) wrong.push(`${p}: the same icon as ${twice.get(what + tile)}`);
    twice.set(what + tile, p);
}
if (wrong.length) { console.log(wrong.join('\n')); process.exit(1); }

// A game fills the screen. A tool keeps a small bar with reload and address, and an iPhone before iOS 26 opens it in Safari, where its saves and downloads are.
const manifest = p => JSON.stringify({
    name: names[p][0], short_name: names[p][0].replace(/, a Party Game$| with a Friend$|^Online | Online$/, ''),
    id: `/${p}.html`, start_url: `/${p}.html`, scope: `/${p}.html`,
    display: p.startsWith('games/') ? 'standalone' : 'minimal-ui',
    background_color: TILES[lines.get(p).tile][1],
    icons: ['any', 'maskable'].map(purpose => ({src: `/apps/${p}.png`, sizes: `${SAVED}x${SAVED}`, type: 'image/png', purpose}))
}) + '\n';
const MADE = join(OUT, 'made.json'), made = existsSync(MADE) ? JSON.parse(readFileSync(MADE, 'utf8')) : {};
const line = p => lines.get(p).what + ' ' + lines.get(p).tile, file = (p, end) => join(OUT, p + end);
const stale = pages.filter(p => made[p] !== line(p) || !existsSync(file(p, '.png')));
const old = pages.filter(p => !existsSync(file(p, '.webmanifest')) || readFileSync(file(p, '.webmanifest'), 'utf8') !== manifest(p));
const kept = existsSync(OUT) ? readdirSync(OUT, {recursive: true}).map(f => f.replace(/\\/g, '/')).filter(f => /\.(png|webmanifest)$/.test(f)) : [];
const lost = kept.filter(f => !pages.includes(f.replace(/\.[a-z]+$/, '')));
if (check) {
    for (const p of stale) console.log(`apps/${p}.png is missing or out of date`);
    for (const p of old) console.log(`apps/${p}.webmanifest is missing or out of date`);
    for (const f of lost) console.log(`apps/${f} belongs to no page`);
    const bad = stale.length + old.length + lost.length;
    console.log(bad ? 'run node util/app_icons/build.mjs' : `apps/: ${pages.length} icons and manifests are up to date`);
    process.exit(bad ? 1 : 0);
}

for (const p of pages) mkdirSync(dirname(file(p, '')), {recursive: true});
for (const p of old) writeFileSync(file(p, '.webmanifest'), manifest(p));
for (const f of lost) rmSync(join(OUT, f));

const todo = only.length ? pages.filter(p => only.includes(p.split('/').pop())) : stale;
if (todo.length || sheet) {
    const need = createRequire(join(ROOT, 'x.js')), stock = createRequire(join(process.env.ICONS || '/tmp/icons', 'x.js'));
    const {chromium} = need('playwright');
    const browser = await chromium.launch();
    if (todo.length) {
        const set = JSON.parse(readFileSync(stock.resolve('@iconify-json/fluent-emoji/icons.json'), 'utf8')), font = readFileSync(stock.resolve('@fontsource/inter/files/inter-latin-800-normal.woff2')).toString('base64');
        let count = 0;
        // every copy gets ids of its own, or the gradients of one drawing colour the next
        const draw = (name, size, x, y) => {
            const icon = set.icons[name] || set.icons[(set.aliases || {})[name]?.parent];
            if (!icon) throw new Error('no drawing called ' + name);
            const own = 'n' + count++ + '_';
            const body = icon.body.replace(/\bid="/g, '$&' + own).replace(/url\(#/g, '$&' + own).replace(/href="#/g, '$&' + own);
            return `<svg viewBox="0 0 32 32" style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px">${body}</svg>`;
        };
        // everything important stays inside the circle a launcher may cut out: 80% of the width
        const picture = p => {
            const {what, tile} = lines.get(p), [light, dark, ink] = TILES[tile], [main, badge] = what.startsWith('=') && !/[^=]\+/.test(what) ? [what] : what.split('+');
            let inner = '';
            if (main[0] === '=') {
                const t = main.slice(1), n = [...t.normalize('NFC')].length, size = [0, 300, 230, 176, 140, 116][n] || 100;
                inner = `<b style="font-size:${size}px;color:${ink ? '#2b2116' : '#fff'};${badge ? 'top:-34px' : ''}">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b>`;
            } else if (main.includes(',')) {
                const all = main.split(','), at = {2: [[172, 256], [340, 256]], 3: [[256, 170], [172, 322], [340, 322]], 4: [[180, 180], [332, 180], [180, 332], [332, 332]]}[all.length];
                inner = all.map((n, i) => draw(n, {2: 186, 3: 172, 4: 156}[all.length], ...at[i])).join('');
            } else inner = draw(main, badge ? 304 : 344, badge ? 236 : 256, badge ? 232 : 256);
            if (badge) inner += draw(badge, 156, 354, 358);
            return `<!DOCTYPE html><meta charset="utf-8"><style>@font-face{font-family:I;font-weight:800;src:url(data:font/woff2;base64,${font})}
*{margin:0}body{width:${SIZE}px;height:${SIZE}px;position:relative;overflow:hidden;background:linear-gradient(${light},${dark})}
svg{position:absolute;overflow:visible;filter:drop-shadow(0 7px 9px rgba(10,12,40,.3))}
b{position:absolute;inset:0;display:grid;place-items:center;font:800 100px I,"DejaVu Sans",sans-serif;letter-spacing:-.045em;text-shadow:0 6px 14px rgba(10,12,40,.22)}</style>${inner}`;
        };
        const jobs = [...todo];
        await Promise.all([0, 1, 2, 3].map(async () => {
            const page = await browser.newPage({viewport: {width: SIZE, height: SIZE}});
            for (let p = jobs.shift(); p; p = jobs.shift()) {
                await page.setContent(picture(p));
                await page.evaluate(() => document.fonts.ready);
                await page.screenshot({path: file(p, '.png')});
                made[p] = line(p);
            }
        }));
        // 200 colours are a quarter of the bytes, and nobody sees it at the size of a thumb
        execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nfor f in sys.stdin.read().split("\\n"):\n    Image.open(f).convert("RGB").resize((' + SAVED + ', ' + SAVED + '), Image.LANCZOS).quantize(200).save(f, optimize=True)'], {input: todo.map(p => file(p, '.png')).join('\n')});
        for (const p of Object.keys(made)) if (!pages.includes(p)) delete made[p];
        writeFileSync(MADE, '{\n' + Object.keys(made).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(made[k])).join(',\n') + '\n}\n');
    }
    if (sheet) {
        const page = await browser.newPage({viewport: {width: 1900, height: 900}});
        await page.setContent('<style>body{margin:12px;display:grid;grid-template-columns:repeat(20,1fr);gap:10px;font:11px sans-serif;text-align:center;background:#e9ecf2}img{width:78px;border-radius:22%;display:block;margin:auto}</style>'
            + pages.map(p => `<div><img src="data:image/png;base64,${readFileSync(file(p, '.png')).toString('base64')}">${JSON.parse(manifest(p)).short_name}</div>`).join(''));
        await page.screenshot({path: sheet, fullPage: true});
    }
    await browser.close();
}
console.log(`apps/: ${old.length} manifests and ${todo.length} icons written, ${lost.length} files removed`);
