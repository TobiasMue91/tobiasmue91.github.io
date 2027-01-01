#!/usr/bin/env node
// data/saves.json: which localStorage keys hold the progress of which game (and the work of which tool), so that saves/ can show them by name.
//
//   node util/saves.mjs snake            these pages, after a new one or a changed save key
//   node util/saves.mjs --all            every page, about a minute
//   node util/saves.mjs --show           prints the list, opens nothing
//
// It opens a page in Chromium, notes the keys it asks for, adds those its source names outright, and writes a key that is put
// together from parts (`liquidwar.daily.` + day) with a star at the end. What it cannot see stands in EXTRA by hand. A key missing here is not lost: it travels as
// one of the "settings and small things". `npm run test:saves` says when a page has no line or a line no longer fits its page.
import {readFileSync, writeFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), FILE = join(ROOT, 'data/saves.json');
// Tools where somebody makes or collects something. All others only remember settings, and those travel together.
export const WORK = `app_creator barcode_generator bloomplan clock cps_test cribwork css_keyframe_editor daily_quote_generator decision_wheel drawing_for_kids expense_splitter
family_tree_builder flashcard_creator fractal_viewer game_of_life hourly_rate_calculator html_table_generator html_template_generator invoice_generator javascript_snippet_runner
latex_editor learn_piano legal_finder loan_calculator markdown_converter markdown_table_generator metronome mouse_accuracy_test movie_script_generator name_generator
online_business_card_maker online_color_palette_generator online_dice_roller online_kanban_board online_notepad online_pixel_art_editor paste_table php_code_minifier physics_simulator pixel_art_animator pocket
pomodoro_timer printable_calendar quotosaurus reaction_time_trainer recipe_converter regex_tester sober_time_tracker sound_effect_generator speed_reading_trainer sports_plan_generator sudoku_solver
svg_path_editor text_to_handwriting the_gap todo_list word_explainer workout_rep_counter`.split(/\s+/);
const EXTRA = {};
// Games that keep nothing.
export const NOTHING = ['games/topple'];
// Never one page's own: the logo's switch, a key for somebody's paid account, an example in a text, the home screen's list, and names several pages use for something of theirs.
const COMMON = /^(tab\.|scribbleInn\.rooms$|gptgames_app_creator_api_config$|packing$|homescreen\.v1$|home\.|daily\.v1$|feedback\.|hideLogo$|theme$|darkMode$|favorites$|conversionHistory$|soundEnabled$|savedQuotes$|x$|__)/;
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm'};
const quote = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// What the source says a key is: the key itself, or its fixed beginning with a star.
export function pattern(key, source) {
    if (key.startsWith('kept.') || key.endsWith('*')) return key;                                    // keep.js puts its own word in front
    if (new RegExp(`['"\`]${quote(key)}['"\`]`).test(source)) return key;
    for (let n = key.length - 1; n >= 3; n--) if (new RegExp(`['"\`]${quote(key.slice(0, n))}(['"\`]|\\$\\{)`).test(source)) return key.slice(0, n) + '*';
    return key;
}
export const fits = (key, line) => line.some(p => p.endsWith('*') ? key.startsWith(p.slice(0, -1)) : p === key);

async function look(paths) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/`, browsers = [await chromium.launch(), await chromium.launch()], todo = [...paths], out = {};
    await Promise.all([0, 1, 0, 1, 0, 1].map(async i => {
        for (let path; path = todo.shift();) {
            const c = await browsers[i].newContext({viewport: {width: 390, height: 664}, hasTouch: true, serviceWorkers: 'block'});
            await c.route(u => !u.href.startsWith(base), r => r.abort());
            await c.addInitScript(() => {
                if (top !== window) return;
                const seen = window.__keys = new Set();
                for (const f of ['getItem', 'setItem']) { const o = Storage.prototype[f]; Storage.prototype[f] = function (k) { if (this === localStorage) seen.add(String(k)); return o.apply(this, arguments); }; }
            });
            const p = await c.newPage();
            p.on('dialog', d => d.dismiss().catch(() => {}));
            try {
                await p.goto(base + path + '.html', {waitUntil: 'domcontentloaded', timeout: 9000});
                await p.waitForTimeout(350);
                await p.evaluate(() => { for (const b of [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled).slice(0, 4)) try { b.click(); } catch (e) { /* its own affair */ } }).catch(() => {});
                await p.waitForTimeout(250);
                out[path] = await p.evaluate(() => [...window.__keys, ...Object.keys(localStorage)]);
            } catch (e) { console.log('did not open: ' + path); out[path] = []; }
            await c.close().catch(() => {});
        }
    }));
    await Promise.all(browsers.map(b => b.close()));
    server.close();
    return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const args = process.argv.slice(2), names = args.filter(a => !a.startsWith('--')), old = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
    if (args.includes('--show')) { for (const [k, v] of Object.entries(old)) console.log(k.padEnd(40), v.join('  ')); process.exit(0); }
    const all = ['games', 'tools'].flatMap(k => JSON.parse(readFileSync(join(ROOT, `data/${k}.json`), 'utf8')).map(e => ({id: e.id, path: e.url.slice(0, -5)}))).filter(e => e.path.startsWith('games/') || WORK.includes(e.id));
    for (const n of names) if (!all.some(e => e.id === n)) throw new Error(n + ': not a game, and not in WORK (tools that only remember settings need no line)');
    const paths = all.filter(e => args.includes('--all') || names.includes(e.id)).map(e => e.path);
    if (!paths.length) throw new Error('name a page, or --all');
    const seen = await look(paths);
    for (const path of paths) {
        const source = readFileSync(join(ROOT, path + '.html'), 'utf8');
        const said = [...source.matchAll(/localStorage\.(?:get|set)Item\(\s*(['"`])([^'"`$]{2,60})\1\s*(\+?)/g)].map(m => m[2] + (m[3] && '*'));
        for (const [, name] of source.matchAll(/localStorage\.(?:get|set)Item\(\s*([A-Z][A-Z_]+)\s*[,)]/g)) said.push(...[...source.matchAll(new RegExp(`\\b${name}\\s*=\\s*(['"])([^'"]{2,60})\\1`, 'g'))].map(m => m[2]));
        for (const [, keys] of source.matchAll(/onetab\.js" data-save="([^"]+)"/g)) said.push(...keys.split(/\s+/));
        const line = [...new Set([...seen[path], ...said].filter(k => !COMMON.test(k)).map(k => pattern(k, source)).concat(EXTRA[path] || []))];
        old[path] = line.filter(p => !line.some(q => q !== p && q.endsWith('*') && p.startsWith(q.slice(0, -1)))).sort();
        if (!old[path].length && !NOTHING.includes(path)) console.log('no key found, look at its code and at EXTRA: ' + path);
    }
    const out = Object.fromEntries(all.map(e => e.path).sort().filter(p => old[p] && old[p].length).map(p => [p, old[p]]));
    writeFileSync(FILE, '{\n' + Object.entries(out).map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') + '\n}\n');
    console.log(Object.keys(out).length + ' pages in data/saves.json');
    process.exit(0);
}
