#!/usr/bin/env node
// Test suite for tools/everything_converter.html.
//
// The converter is a ~10k-line graph of ~120 converters over ~90 formats, and the failures
// that matter are the quiet ones: a conversion that returns a file of the wrong type, a
// parser that drops half its input, a route through five steps that could never work. So
// this drives the REAL page in a real browser and checks the graph and every declared edge
// rather than unit-testing extracted copies of the code.
//
//   node test/everything_converter.mjs                 # everything
//   node test/everything_converter.mjs graph edges     # named suites only
//   node test/everything_converter.mjs --url=http://localhost:8099/tools/everything_converter.html
//   node test/everything_converter.mjs --mirror            # CDN libraries from node_modules
//
// Suites: graph, detect, edges, roundtrip, adversarial, codecs, media, documents, odd, tours, ui.
//
// `documents` turns Word files, slides, e-books, rich text, spreadsheets and web pages into PDFs and reads those back with
// pdf.js: the words are there and in order, page numbers are the page's own, headings stand on one page with their text, no
// source code is printed, nothing is fetched or run. Its files are built in everything_converter_documents.js. A Word file
// once came out as three pages of HTML source, marked "done". It also checks that a phone shows the file, the button and the result.
//
// Needs `npm i -D playwright` and a server on the page's URL (npx http-server -p 8099).
// Converters that pull a library from a CDN are reported as SKIP when the CDN is
// unreachable, so the suite is still useful offline - or, with --mirror, served from locally
// installed copies so they run offline too (see cdn_mirror.mjs). Optional reference libraries
// (qrcode, jsqr, utif) turn on cross-checks in the codecs suite if they are installed.

import {chromium} from 'playwright';
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {buildTiff} from './tiff_fixtures.mjs';
import {mirrorCdn} from './cdn_mirror.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const urlArg = args.find(a => a.startsWith('--url='));
const URL_ = urlArg ? urlArg.slice(6) : 'http://127.0.0.1:8099/tools/everything_converter.html';
const EXE = process.env.CHROMIUM_PATH || undefined;
const mirrorArg = args.find(a => a === '--mirror' || a.startsWith('--mirror='));
const MIRROR = mirrorArg ? (mirrorArg.includes('=') ? mirrorArg.split('=')[1] : join(HERE, '..', 'node_modules')) : null;
const ALL = ['graph', 'detect', 'edges', 'roundtrip', 'adversarial', 'codecs', 'media', 'documents', 'odd', 'tours', 'ui'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0, skips = 0;
const fail = (what, detail) => {
    failures++;
    console.log(`  FAIL  ${what}${detail ? '\n          ' + String(detail).replace(/\n/g, '\n          ') : ''}`);
};
const pass = what => {
    passes++;
    if (process.env.VERBOSE) console.log(`  ok    ${what}`);
};
const skip = (what, why) => {
    skips++;
    console.log(`  skip  ${what}  (${why})`);
};
const section = name => console.log(`\n=== ${name} ===`);
const isNetworkError = msg => /cdn\.|unpkg\.|cdnjs|jsdelivr|Failed to load|Failed to fetch|NetworkError|download the FFmpeg/i.test(msg || '');

const optional = async name => {
    try {
        return await import(name);
    } catch {
        return null;
    }
};

const browser = await chromium.launch(EXE ? {executablePath: EXE} : {});
const page = await browser.newPage();
const mirrored = MIRROR ? await mirrorCdn(page, MIRROR) : null;
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e.message)));
try {
    await page.goto(URL_, {waitUntil: 'load', timeout: 30000});
} catch (e) {
    console.error(`Could not load ${URL_}\n  ${e.message}\n  Start a server first: npx http-server -p 8099`);
    await browser.close();
    process.exit(2);
}
await page.waitForTimeout(800);

// ===== graph: the shape of the converter registry, no conversions run =================
if (suites.includes('graph')) {
    section('graph');

    // A second `function foo` in the same script silently wins - that is how every QR
    // conversion broke once, and nothing in the page would have reported it.
    const src = readFileSync(join(HERE, '..', 'tools', 'everything_converter.html'), 'utf8');
    const decls = {};
    for (const m of src.matchAll(/^\s*function\s+([A-Za-z0-9_$]+)\s*\(/gm)) {
        const line = src.slice(0, m.index).split('\n').length;
        (decls[m[1]] = decls[m[1]] || []).push(line);
    }
    const dupes = Object.entries(decls).filter(([, lines]) => lines.length > 1);
    if (dupes.length) fail('duplicate top-level function declarations',
        dupes.map(([n, l]) => `${n} at lines ${l.join(', ')}`).join('\n'));
    else pass('no duplicate top-level function declarations');

    const g = await page.evaluate(() => {
        const reg = Object.keys(FORMAT_REGISTRY);
        const unknown = [], noProducer = [], noConsumer = [];
        const producedBy = new Set(), consumedBy = new Set();
        for (const c of converters) {
            for (const m of c.inputs) {
                consumedBy.add(m);
                if (!FORMAT_REGISTRY[m]) unknown.push(`${c.id} takes unregistered input ${m}`);
            }
            for (const m of c.outputs) {
                producedBy.add(m);
                if (!FORMAT_REGISTRY[m]) unknown.push(`${c.id} emits unregistered output ${m}`);
            }
        }
        for (const m of reg) {
            if (!producedBy.has(m)) noProducer.push(m);
            if (!consumedBy.has(m)) noConsumer.push(m);
        }
        const lengths = {}, overCap = [], overLossy = [];
        let pairs = 0;
        for (const s of reg) {
            for (const [d, path] of findReachableTargets(s)) {
                pairs++;
                lengths[path.length] = (lengths[path.length] || 0) + 1;
                if (path.length > MAX_PATH_HOPS) overCap.push(`${s} -> ${d}: ${path.map(x => x.converter.id).join('>')}`);
                const lossy = path.filter(x => x.converter.lossy === true).length;
                if (lossy > MAX_LOSSY_HOPS) overLossy.push(`${s} -> ${d}: ${path.map(x => x.converter.id).join('>')}`);
                // A terminal edge may only be the last hop.
                for (let i = 0; i < path.length - 1; i++) {
                    if (path[i].converter.terminal === true) {
                        overCap.push(`${s} -> ${d}: terminal ${path[i].converter.id} used mid-chain`);
                    }
                }
            }
        }
        const ids = converters.map(c => c.id);
        const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
        const noWeight = converters.filter(c => typeof c.weight !== 'number').map(c => c.id);
        return {
            formats: reg.length, converterCount: converters.length, pairs, lengths,
            unknown, noProducer, noConsumer, overCap, overLossy, dupIds, noWeight,
            maxHops: MAX_PATH_HOPS, maxLossy: MAX_LOSSY_HOPS
        };
    });

    console.log(`  ${g.formats} formats, ${g.converterCount} converters, ${g.pairs} reachable pairs`);
    console.log(`  path lengths: ${Object.entries(g.lengths).map(([k, v]) => `${k} hop: ${v}`).join(',  ')}`);

    g.unknown.length ? fail('converter mimes missing from FORMAT_REGISTRY', g.unknown.join('\n'))
        : pass('every converter mime is registered');
    g.dupIds.length ? fail('duplicate converter ids', g.dupIds.join(', ')) : pass('converter ids unique');
    g.noWeight.length ? fail('converters without a numeric weight', g.noWeight.join(', ')) : pass('all converters weighted');
    g.overCap.length ? fail(`paths longer than MAX_PATH_HOPS (${g.maxHops}) or with a terminal edge mid-chain`,
        g.overCap.slice(0, 10).join('\n')) : pass(`no path exceeds ${g.maxHops} hops`);
    g.overLossy.length ? fail(`paths with more than MAX_LOSSY_HOPS (${g.maxLossy}) reinterpretation hops`,
        g.overLossy.slice(0, 10).join('\n')) : pass(`no path chains more than ${g.maxLossy} reinterpretation hop`);

    // Input-only and output-only formats are allowed, but they should be deliberate, so
    // they are printed rather than failed.
    if (g.noProducer.length) console.log(`  note: no converter produces: ${g.noProducer.join(', ')}`);
    if (g.noConsumer.length) console.log(`  note: no converter consumes: ${g.noConsumer.join(', ')}`);

    // The everyday conversions people actually come for must stay short.
    const everyday = [
        ['image/png', 'image/jpeg', 1], ['image/png', 'image/webp', 1], ['image/png', 'image/bmp', 1],
        ['image/png', 'image/tiff', 1], ['image/tiff', 'image/png', 1], ['image/avif', 'image/jpeg', 1],
        ['image/heic', 'image/jpeg', 2], ['text/csv', 'application/json', 1],
        ['application/json', 'text/csv', 1], ['text/csv', 'application/xml', 2],
        ['text/markdown', 'text/html', 1], ['text/html', 'text/markdown', 1],
        ['application/x-subrip', 'text/vtt', 1], ['application/pdf', 'text/plain', 1],
        ['audio/wav', 'audio/mpeg', 1], ['video/mp4', 'audio/mpeg', 1],
        ['text/plain', 'image/png+qr', 1], ['text/plain', 'application/pdf', 1]
    ];
    // What a person gets if they just press Convert. Cheapest-to-compute is not the same
    // as what they came for: by cost alone every video defaulted to a zip of frames.
    const defaults = [
        ['video/mp4', 'audio/mpeg'], ['video/quicktime', 'audio/mpeg'], ['video/webm', 'audio/mpeg'],
        ['audio/wav', 'audio/mpeg'], ['audio/flac', 'audio/mpeg'], ['audio/mp4', 'audio/mpeg'],
        ['audio/mpeg', 'audio/wav'], ['image/heic', 'image/jpeg'], ['image/png', 'image/jpeg'],
        ['image/jpeg', 'image/png'], ['text/csv', 'application/json'], ['application/json', 'text/csv'],
        ['application/x-subrip', 'text/vtt'], ['application/pdf', 'text/plain'], ['application/sql', 'text/plain']
    ];
    const picked = await page.evaluate(list => list.map(([m]) => pickDefaultTarget(m, findReachableTargets(m))), defaults);
    defaults.forEach(([m, want], i) => picked[i] === want ? pass(`default for ${m} is ${want}`)
        : fail(`default for ${m}`, `is ${picked[i]}, expected ${want}`));
    // Nothing should default to a reinterpretation when an honest target exists.
    const lossyDefaults = await page.evaluate(() => Object.keys(FORMAT_REGISTRY).filter(m => {
        const t = findReachableTargets(m), d = pickDefaultTarget(m, t);
        const honestExists = [...t.values()].some(p => !p.some(s => s.converter.lossy === true));
        return d && honestExists && t.get(d).some(s => s.converter.lossy === true);
    }));
    lossyDefaults.length ? fail('formats that default to a reinterpretation', lossyDefaults.join(', '))
        : pass('no format defaults to a reinterpretation when a real conversion exists');

    const got = await page.evaluate(list => list.map(([s, d]) => {
        const t = findReachableTargets(s).get(d);
        return t ? t.length : null;
    }), everyday);
    everyday.forEach(([s, d, want], i) => {
        if (got[i] === null) fail(`${s} -> ${d} is unreachable`);
        else if (got[i] > want) fail(`${s} -> ${d} takes ${got[i]} hops, expected at most ${want}`);
        else pass(`${s} -> ${d} in ${got[i]} hop(s)`);
    });
}

// ===== detect: what a dropped file is taken to be =====================================
// Detection gates everything after it: a file read as the wrong format is offered the
// wrong targets and fed to the wrong parser. The extension is an explicit statement and
// should win; content is only consulted when the extension says nothing.
if (suites.includes('detect')) {
    section('detect');
    const cases = [
        ['notes.txt', 'Hello, world. Prose, with commas.\nMore.', 'text/plain'],
        ['readme.md', '# Title, with comma\n\nText', 'text/markdown'],
        ['config.yaml', 'name: a, b\nage: 3', 'text/yaml'],
        ['page.html', '<!doctype html><html><body>x</body></html>', 'text/html'],
        ['page.htm', '<div>fragment</div>', 'text/html'],
        ['data.xml', '<?xml version="1.0"?><root/>', 'application/xml'],
        ['data.csv', 'a,b\n1,2', 'text/csv'],
        ['data.csv', 'a;b\n1;2', 'text/csv'],
        ['conf.ini', '[s]\na=1, 2', 'application/ini'],
        ['conf.toml', '[table]\nx = 1', 'application/toml'],
        ['app.properties', 'a=1, 2', 'application/x-properties'],
        ['.env', 'A=1,2', 'application/x-env'],
        ['doc.rst', 'Title, sub\n=====', 'text/x-rst'],
        ['lines.jsonl', '{"a":1}\n{"a":2}', 'application/jsonl'],
        ['cfg.json5', '{a: 1, // c\n}', 'application/json5'],
        ['x.sexp', '(a, b)', 'application/x-sexp'],
        ['subs.srt', 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi', 'text/vtt'],
        ['UPPER.JSON', '{"a":1}', 'application/json'],
        ['song.mid', 'MThd', 'audio/midi'],
        ['style.css', 'a{color:red}', 'text/plain'],
        // generic or missing extensions: the content decides
        ['dump.txt', '{"a":1}', 'application/json'],
        ['dump.txt', '{"a":1}\n{"a":2}\n', 'application/jsonl'],
        ['export.txt', 'a;b;c\n1;2;3', 'text/csv'],
        ['export.txt', 'a\tb\n1\t2', 'text/tab-separated-values'],
        ['page.txt', '<!DOCTYPE html><html></html>', 'text/html'],
        ['noext', '{"a":1}', 'application/json'],
        ['weird.foo', 'just some text', 'text/plain'],
        ['program.exe', '__BINARY__', 'application/octet-stream']
    ];
    const got = await page.evaluate(async cases => {
        const out = [];
        for (const [name, content] of cases) {
            const body = content === '__BINARY__' ? Uint8Array.from({length: 256}, (_, i) => (i * 37) & 255) : content;
            const mime = await detectFormat(new File([body], name));
            out.push({mime, targets: findReachableTargets(mime).size});
        }
        return out;
    }, cases);
    cases.forEach(([name, content, want], i) => {
        const label = `${name} ${JSON.stringify(content).slice(0, 30)}`;
        if (got[i].mime !== want) fail(label, `detected as ${got[i].mime}, expected ${want}`);
        else if (!got[i].targets) fail(label, `detected as ${want} but offered no targets`);
        else pass(`${label} -> ${want}`);
    });
    // Output-only pseudo-formats must never claim an extension for input.
    const claimed = await page.evaluate(() => Object.entries(EXT_TO_MIME).filter(([, m]) => m.includes('+') && !m.endsWith('+xml')));
    claimed.length ? fail('pseudo-formats claim input extensions', claimed.map(([e, m]) => `.${e} -> ${m}`).join('\n'))
        : pass('no pseudo-format claims an input extension');
}

// ===== fixtures (needed by every suite below) =========================================
let fixtureMimes = [];
if (suites.some(s => ['edges', 'roundtrip', 'adversarial', 'codecs', 'media'].includes(s))) {
    await page.addScriptTag({content: readFileSync(join(HERE, 'everything_converter_fixtures.js'), 'utf8')});
    const built = await page.evaluate(() => window.__buildFixtures());
    if (suites.some(s => ['edges', 'media'].includes(s))) {
        const lib = await page.evaluate(() => window.__buildLibFixtures());
        if (lib.missing.length) {
            console.log(`\n  note: ${lib.missing.length} fixture(s) need a library that could not be loaded`
                + `${MIRROR ? '' : ' - try --mirror'}:\n        ${lib.missing.map(m => m.fixture).join(', ')}`);
        }
    }
    fixtureMimes = await page.evaluate(() => Object.keys(window.__F));
    if (built.missing.length) {
        console.log(`\n  note: ${built.missing.length} fixture(s) could not be derived:`);
        for (const m of built.missing) console.log(`        ${m.fixture} via ${m.via}: ${m.error}`);
    }
}

// Converters that declare a `lib` expect the pipeline to have loaded it first; calling
// convert() directly would otherwise fail with "jsyaml is not defined" rather than a
// recognisable network error. This loads on demand and remembers what failed.
const installLibLoader = () => page.evaluate(() => {
    window.__libState = window.__libState || {};
    window.__ensureLib = async (c) => {
        if (!c.lib) return {ok: true};
        if (window.__libState[c.lib]) return window.__libState[c.lib];
        try {
            await loadLibrary(c.lib, c.name);
            return (window.__libState[c.lib] = {ok: true});
        } catch (e) {
            return (window.__libState[c.lib] = {ok: false, err: String((e && e.message) || e)});
        }
    };
});

// ===== edges: run every declared (converter, input, output) triple =====================
if (suites.includes('edges')) {
    section('edges');
    await installLibLoader();
    const results = await page.evaluate(async () => {
        const F = window.__F, out = [];
        const textish = m => /^text\//.test(m)
            || /json|xml|yaml|toml|ini|properties|env|sexp|sql|fasta|csv|morse|subrip|vtt|lrc|base64|hexdump/.test(m);
        for (const c of converters) {
            for (const from of c.inputs) {
                const fixture = F[from] || (from === 'image/jpeg' ? F['image/jpeg+exif'] : null);
                if (!fixture) continue;
                for (const to of c.outputs) {
                    if (to === from) continue;
                    // EXIF only exists in the fixture that carries an APP1 block.
                    // These listen for one kind of signal in any sound, and the melody has none.
                    const heard = {'hear-morse': 'morse', 'hear-sstv': 'audio/wav+sstv', 'hear-tape': 'audio/wav+tape', 'run-any-piet': 'image/png+piet'}[c.id];
                    if (heard && from !== 'audio/wav' && from !== 'image/png') continue;
                    const signal = heard === 'morse' ? await converterById('morse-to-wav').convert(new Blob(['... --- ... / .--. .- .-. .. ...']), '', '', {...DEFAULT_OPTIONS}) : F[heard];
                    const input = heard ? signal : (c.id === 'jpeg-exif-to-json' && F['image/jpeg+exif']) ? F['image/jpeg+exif']
                        : (c.id === 'mp3-album-art' && F['audio/mpeg+art']) ? F['audio/mpeg+art'] : c.id === 'any-to-tape' ? fixture.slice(0, 9000, fixture.type) : fixture; // a cassette is short
                    const rec = {id: c.id, from, to, usesLib: !!c.lib};
                    const lib = await window.__ensureLib(c);
                    if (!lib.ok) {
                        rec.err = lib.err;
                        rec.libFailed = true;
                        out.push(rec);
                        continue;
                    }
                    try {
                        const blob = await Promise.race([
                            c.convert(input, from, to, {...DEFAULT_OPTIONS},
                                {file: new File([input], 'fixture.' + ((FORMAT_REGISTRY[from] || {}).ext || 'bin')), name: 'fixture'}),
                            new Promise((_, rj) => setTimeout(() => rj(new Error('timed out after 30s')), 30000))
                        ]);
                        if (!blob) rec.err = 'returned nothing';
                        else {
                            rec.size = blob.size;
                            if (!blob.size) rec.err = 'produced an empty file';
                            else if (textish(to) && to !== 'text/x-whitespace' && !(await blob.text()).trim()) rec.err = 'produced blank text';
                        }
                    } catch (e) {
                        rec.err = String((e && e.message) || e).slice(0, 300);
                    }
                    out.push(rec);
                }
            }
        }
        return out;
    });
    const untested = await page.evaluate(() => {
        const F = window.__F, miss = new Set();
        for (const c of converters) for (const m of c.inputs) if (!F[m]) miss.add(m);
        return [...miss];
    });
    for (const r of results) {
        const label = `${r.id}: ${r.from} -> ${r.to}`;
        if (!r.err) pass(label);
        // Some converters declare `lib`; ffmpeg, JSZip, pdf.js and tesseract fetch theirs
        // from inside convert(). Either way an unreachable CDN is the environment's
        // problem, not the converter's.
        else if (r.libFailed || isNetworkError(r.err)) skip(label, 'library could not be fetched');
        else fail(label, r.err);
    }
    console.log(`  ${results.length} declared edges exercised`);
    if (untested.length) console.log(`  note: no fixture for ${untested.join(', ')} - those inputs were not exercised`);
}

// ===== roundtrip: convert out and back, and insist the data survives ==================
if (suites.includes('roundtrip')) {
    section('roundtrip');
    const chains = [
        ['csv -> json -> csv', 'text/csv', [['csv-to-json', 'application/json'], ['json-to-csv', 'text/csv']], 'exact'],
        ['tsv -> json -> tsv', 'text/tab-separated-values', [['tsv-to-json', 'application/json'], ['json-to-tsv', 'text/tab-separated-values']], 'exact'],
        ['json -> xml -> json', 'application/json', [['json-to-xml', 'application/xml'], ['xml-to-json', 'application/json']], 'json'],
        ['json -> toml -> json', 'application/json', [['json-to-toml', 'application/toml'], ['toml-to-json', 'application/json']], 'json'],
        ['json -> jsonl -> json', 'application/json', [['json-to-jsonl', 'application/jsonl'], ['jsonl-to-json', 'application/json']], 'json'],
        ['json -> sexp -> json', 'application/json', [['json-to-sexp', 'application/x-sexp'], ['sexp-to-json', 'application/json']], 'json'],
        ['json -> cbor -> json', 'application/json', [['json-to-cbor', 'application/cbor'], ['cbor-to-json', 'application/json']], 'json'],
        ['json -> yaml -> json', 'application/json', [['json-to-yaml', 'text/yaml'], ['yaml-to-json', 'application/json']], 'json'],
        ['srt -> vtt -> srt', 'application/x-subrip', [['subtitle-convert', 'text/vtt'], ['subtitle-convert', 'application/x-subrip']], 'exact'],
        ['srt -> json -> srt', 'application/x-subrip', [['subtitle-to-json', 'application/json'], ['json-to-subtitle', 'application/x-subrip']], 'exact'],
        ['text -> morse -> text', 'text/plain', [['text-to-morse', 'application/x-morse'], ['morse-to-text', 'text/plain']], 'lowercase'],
        ['text -> braille -> text', 'text/plain', [['text-to-braille', 'text/x-braille'], ['braille-to-text', 'text/plain']], 'exact'],
        ['text -> dna -> bytes', 'text/plain', [['any-to-dna', 'application/x-fasta'], ['dna-to-file', 'application/octet-stream']], 'exact'],
        ['ics -> json -> ics', 'text/calendar', [['ics-to-json', 'application/json'], ['json-to-ics', 'text/calendar']], 'contains:SUMMARY:Meeting'],
        ['vcf -> json -> vcf', 'text/vcard', [['vcard-to-json', 'application/json'], ['json-to-vcard', 'text/vcard']], 'contains:FN:Ada Lovelace'],
        ['csv -> mdtable -> csv', 'text/csv', [['csv-to-mdtable', 'text/markdown'], ['mdtable-to-csv', 'text/csv']], 'exact'],
        ['bytes -> hexdump -> bytes', 'application/octet-stream', [['any-to-hexdump', 'text/x-hexdump'], ['hexdump-to-file', 'application/octet-stream']], 'bytes'],
        ['png -> hexdump -> bytes', 'image/png', [['any-to-hexdump', 'text/x-hexdump'], ['hexdump-to-file', 'application/octet-stream']], 'bytes'],
        ['png -> qoi -> png', 'image/png', [['image-to-qoi', 'image/qoi'], ['qoi-to-png', 'image/png']], 'pixels'],
        ['png -> ppm -> png', 'image/png', [['image-to-ppm', 'image/x-portable-pixmap'], ['netpbm-to-png', 'image/png']], 'pixels'],
        ['png -> bmp -> png', 'image/png', [['canvas-image', 'image/bmp'], ['canvas-image', 'image/png']], 'pixels'],
        ['png -> tiff -> png', 'image/png', [['canvas-image', 'image/tiff'], ['canvas-image', 'image/png']], 'pixels']
    ];
    await installLibLoader();
    const results = await page.evaluate(async chains => {
        const F = window.__F, out = [];
        const pixelsOf = async blob => {
            const bmp = await createImageBitmap(blob);
            const c = document.createElement('canvas');
            c.width = bmp.width;
            c.height = bmp.height;
            c.getContext('2d').drawImage(bmp, 0, 0);
            return {data: [...c.getContext('2d').getImageData(0, 0, bmp.width, bmp.height).data], w: bmp.width, h: bmp.height};
        };
        for (const [label, startMime, steps, mode] of chains) {
            const rec = {label, mode};
            try {
                let blob = F[startMime], cur = startMime;
                for (const [id, to] of steps) {
                    const c = converters.find(x => x.id === id);
                    if (!c) throw new Error('no converter ' + id);
                    const lib = await window.__ensureLib(c);
                    if (!lib.ok) {
                        rec.libFailed = true;
                        throw new Error(lib.err);
                    }
                    blob = await c.convert(blob, cur, to, {...DEFAULT_OPTIONS},
                        {file: new File([blob], 'fixture'), name: 'fixture'});
                    cur = to;
                }
                if (mode === 'bytes') {
                    const a = new Uint8Array(await F[startMime].arrayBuffer()), b = new Uint8Array(await blob.arrayBuffer());
                    const at = a.findIndex((v, i) => v !== b[i]);
                    if (a.length !== b.length || at >= 0) rec.err = `bytes changed: ${a.length} -> ${b.length} bytes, first difference at ${at}`;
                } else if (mode === 'pixels') {
                    const a = await pixelsOf(F[startMime]), b = await pixelsOf(blob);
                    if (a.w !== b.w || a.h !== b.h) rec.err = `size changed: ${a.w}x${a.h} -> ${b.w}x${b.h}`;
                    else {
                        let worst = 0;
                        for (let i = 0; i < a.data.length; i++) if (i % 4 !== 3) worst = Math.max(worst, Math.abs(a.data[i] - b.data[i]));
                        rec.detail = `max channel difference ${worst}`;
                        // BMP/TIFF/PPM drop alpha, so only the colour channels are compared.
                        if (worst > 2) rec.err = `pixels changed (max channel difference ${worst})`;
                    }
                } else {
                    const original = await F[startMime].text(), got = await blob.text();
                    if (mode === 'exact') {
                        if (got.trim() !== original.trim()) rec.err = `text changed\n  was: ${JSON.stringify(original.slice(0, 160))}\n  now: ${JSON.stringify(got.slice(0, 160))}`;
                    } else if (mode === 'lowercase') {
                        if (got.trim() !== original.trim().toLowerCase()) rec.err = `text changed\n  was: ${JSON.stringify(original.toLowerCase().slice(0, 160))}\n  now: ${JSON.stringify(got.slice(0, 160))}`;
                    } else if (mode === 'json') {
                        const a = JSON.stringify(JSON.parse(original)), b = JSON.stringify(JSON.parse(got));
                        if (a !== b) rec.err = `data changed\n  was: ${a.slice(0, 200)}\n  now: ${b.slice(0, 200)}`;
                    } else if (mode.startsWith('contains:')) {
                        const needle = mode.slice(9);
                        if (!got.includes(needle)) rec.err = `output does not contain ${JSON.stringify(needle)}`;
                    }
                }
            } catch (e) {
                rec.err = String((e && e.message) || e).slice(0, 300);
                rec.threw = true;
            }
            out.push(rec);
        }
        return out;
    }, chains);
    for (const r of results) {
        if (!r.err) pass(`${r.label}${r.detail ? ' (' + r.detail + ')' : ''}`);
        else if (r.libFailed || (r.threw && isNetworkError(r.err))) skip(r.label, 'library could not be fetched');
        else fail(r.label, r.err);
    }
}

// ===== adversarial: malformed, empty, unicode and otherwise unkind input ==============
if (suites.includes('adversarial')) {
    section('adversarial');
    // [label, converter, input text, from, to, expectation]
    //   want:<substring>   output must contain it
    //   avoid:<substring>  output must NOT contain it
    //   throws             a clear error is the correct answer
    const cases = [
        ['csv keeps quoted commas', 'csv-to-json', 'name,note\r\n"Ada","hello, world"\r\n', 'text/csv', 'application/json', 'want:hello, world'],
        ['semicolon csv splits into columns', 'csv-to-json', 'name;city\nAda;London\n', 'text/csv', 'application/json', 'want:"city": "London"'],
        ['csv survives ragged rows', 'csv-to-json', 'a,b,c\n1,2\n1,2,3,4\n', 'text/csv', 'application/json', 'want:"a"'],
        ['empty csv is an empty list', 'csv-to-json', '', 'text/csv', 'application/json', 'want:[]'],
        ['csv keeps leading-zero ids', 'csv-to-json', 'zip\n007\n', 'text/csv', 'application/json', 'want:"007"'],
        ['nested values survive json -> csv', 'json-to-csv', '[{"a":{"x":1},"b":[1,2]}]', 'application/json', 'text/csv', 'avoid:[object Object]'],
        ['scalar rows get a column', 'json-to-csv', '[1,2,3]', 'application/json', 'text/csv', 'want:value'],
        ['csv quoting is escaped', 'json-to-csv', '[{"a":"x,y","b":"q\\"z"}]', 'application/json', 'text/csv', 'want:"x,y"'],
        ['toml reads inline arrays', 'toml-to-json', 'a = [1, 2, 3]\n', 'application/toml', 'application/json', 'want:[\n    1,'],
        ['toml reads arrays of tables', 'toml-to-json', '[[items]]\nn = 1\n[[items]]\nn = 2\n', 'application/toml', 'application/json', 'want:"n": 2'],
        ['toml reads multiline arrays', 'toml-to-json', 'a = [\n 1,\n 2,\n]\n', 'application/toml', 'application/json', 'want:2'],
        ['xml keeps attributes', 'xml-to-json', '<r><i id="1">text</i></r>', 'application/xml', 'application/json', 'want:@id'],
        ['xml reads CDATA', 'xml-to-json', '<r><i><![CDATA[a<b]]></i></r>', 'application/xml', 'application/json', 'want:a<b'],
        ['json -> xml is valid for arrays', 'json-to-xml', '[{"a":1},{"a":2}]', 'application/json', 'application/xml', 'valid-xml'],
        ['properties handles escaped separators', 'properties-to-json', 'a\\:b = 1\n', 'application/x-properties', 'application/json', 'want:"a:b"'],
        ['properties handles continuations', 'properties-to-json', 'a = one \\\n  two\n', 'application/x-properties', 'application/json', 'want:one two'],
        ['env strips quotes and comments', 'env-to-json', '# c\nA="x y"\nB=\'z\'\n', 'application/x-env', 'application/json', 'want:"x y"'],
        ['sexp reads scheme booleans', 'sexp-to-json', '(a (d #t))', 'application/x-sexp', 'application/json', 'want:true'],
        ['morse drops unknown symbols', 'morse-to-text', '.... xyzzy', 'application/x-morse', 'text/plain', 'avoid:�'],
        ['unicode survives morse', 'text-to-morse', 'Grüße 123', 'text/plain', 'application/x-morse', 'want:-'],
        ['markdown table separator is not a row', 'mdtable-to-csv', '| a | b |\n|:--|--:|\n| 1 | 2 |\n', 'text/markdown', 'text/csv', 'avoid::--'],
        ['escaped pipes survive md tables', 'mdtable-to-csv', '| a |\n|---|\n| x \\| y |\n', 'text/markdown', 'text/csv', 'want:x | y'],
        ['script and style stay out of text', 'html-to-text', '<body><script>var x=1</script><style>p{}</style><p>Keep</p></body>', 'text/html', 'text/plain', 'avoid:var x'],
        ['sql quotes are doubled', 'json-to-sql', '[{"a":"O\'Brien"}]', 'application/json', 'application/sql', "want:'O''Brien'"],
        ['sql has no stray indentation', 'json-to-sql', '[{"a":1}]', 'application/json', 'application/sql', 'avoid:    VALUES'],
        ['folded ics lines are rejoined', 'ics-to-json', 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nSUMMARY:a very long li\n ne\nDTSTART:20260101T100000Z\nEND:VEVENT\nEND:VCALENDAR', 'text/calendar', 'application/json', 'want:a very long line'],
        ['vcard 4.0 parses', 'vcard-to-json', 'BEGIN:VCARD\nVERSION:4.0\nFN:X Y\nEMAIL;TYPE=work:a@b.c\nEND:VCARD', 'text/vcard', 'application/json', 'want:a@b.c'],
        ['srt tolerates BOM and CRLF', 'subtitle-to-json', '﻿1\r\n00:00:01,000 --> 00:00:02,000\r\nHi\r\n', 'application/x-subrip', 'application/json', 'want:"Hi"'],
        ['vtt cue settings are dropped', 'subtitle-convert', 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000 line:90%\nHi\n', 'text/vtt', 'application/x-subrip', 'avoid:line:90%'],
        ['enhanced lrc word timings are stripped', 'lrc-to-subtitle', '[00:01.00]<00:01.00>Hi <00:02.00>there\n', 'application/x-lrc', 'application/x-subrip', 'avoid:<00:'],
        ['broken JSON is refused, not wrapped as text', 'json-to-csv', '{not json', 'application/json', 'text/csv', 'throws'],
        ['JSON with trailing commas is repaired', 'json-to-csv', '[{"a":1,},]', 'application/json', 'text/csv', 'want:a'],
        ['prose still becomes JSON', 'text-to-json', 'Just a sentence.', 'text/plain', 'application/json', 'want:"text"'],
        ['key=value text becomes an object', 'text-to-json', 'a=1\nb=x', 'text/plain', 'application/json', 'want:"b": "x"'],
        ['oversized QR is refused, not truncated', 'text-to-qr', 'x'.repeat(3500), 'text/plain', 'image/png+qr', 'throws'],
        ['empty input is refused clearly', 'ics-to-json', 'BEGIN:VCALENDAR\nEND:VCALENDAR\n', 'text/calendar', 'application/json', 'throws'],
        ['missing table is refused clearly', 'htmltable-to-csv', '<p>no table</p>', 'text/html', 'text/csv', 'throws']
    ];
    const results = await page.evaluate(async cases => {
        const out = [];
        for (const [label, id, text, from, to, expect] of cases) {
            const rec = {label, expect};
            const c = converters.find(x => x.id === id);
            if (!c) {
                rec.err = 'no converter ' + id;
                out.push(rec);
                continue;
            }
            try {
                const blob = await c.convert(new Blob([text]), from, to, {...DEFAULT_OPTIONS},
                    {file: new File([text], 'fixture'), name: 'fixture'});
                const got = await blob.text();
                rec.got = got.slice(0, 200);
                if (expect === 'throws') rec.err = 'expected a clear error, got output';
                else if (expect === 'valid-xml') {
                    const bad = new DOMParser().parseFromString(got, 'application/xml').querySelector('parsererror');
                    if (bad) rec.err = 'output is not well-formed XML: ' + (bad.textContent || '').slice(0, 120);
                } else if (expect.startsWith('want:') && !got.includes(expect.slice(5))) {
                    rec.err = `expected to find ${JSON.stringify(expect.slice(5))}`;
                } else if (expect.startsWith('avoid:') && got.includes(expect.slice(6))) {
                    rec.err = `expected NOT to find ${JSON.stringify(expect.slice(6))}`;
                }
            } catch (e) {
                const msg = String((e && e.message) || e);
                if (expect === 'throws') {
                    // A useful error names the format or what was missing, and is not a crash.
                    if (/undefined|null|not a function|Cannot read/i.test(msg)) rec.err = 'crashed instead of explaining: ' + msg;
                } else rec.err = 'threw: ' + msg.slice(0, 200);
            }
            out.push(rec);
        }
        return out;
    }, cases);
    for (const r of results) {
        if (!r.err) pass(r.label);
        else if (isNetworkError(r.err)) skip(r.label, 'CDN unreachable');
        else fail(r.label, `${r.err}${r.got !== undefined ? `\n  output: ${JSON.stringify(r.got)}` : ''}`);
    }
}

// ===== codecs: the hand-written binary formats, against independent implementations ===
if (suites.includes('codecs')) {
    section('codecs');

    // --- TIFF decoder across the flavours real files use --------------------------
    const W = 19, H = 11;
    const rgb = [], gray = [], bilevel = [], palIdx = [];
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            rgb.push((x * 13) % 256, (y * 23) % 256, ((x + y) * 7) % 256);
            gray.push((x * 11 + y * 5) % 256);
            palIdx.push((x * 3 + y) % 16);
        }
    }
    for (let y = 0; y < H; y++) {
        for (let i = 0; i < Math.ceil(W / 8); i++) {
            let byte = 0;
            for (let bit = 0; bit < 8; bit++) {
                const x = i * 8 + bit;
                if (x < W && (x + y) % 3 === 0) byte |= 1 << (7 - bit);
            }
            bilevel.push(byte);
        }
    }
    const palette = [];
    for (let i = 0; i < 16; i++) palette.push(i * 4369);
    for (let i = 0; i < 16; i++) palette.push((15 - i) * 4369);
    for (let i = 0; i < 16; i++) palette.push(((i * 7) % 16) * 4369);

    const expectRGB = (x, y) => [(x * 13) % 256, (y * 23) % 256, ((x + y) * 7) % 256];
    const expectGray = (x, y) => {
        const v = (x * 11 + y * 5) % 256;
        return [v, v, v];
    };
    const expectGrayInv = (x, y) => {
        const v = 255 - ((x * 11 + y * 5) % 256);
        return [v, v, v];
    };
    const expectBi = white0 => (x, y) => {
        const on = (x + y) % 3 === 0;
        const v = white0 ? (on ? 0 : 255) : (on ? 255 : 0);
        return [v, v, v];
    };
    const expectPal = (x, y) => {
        const i = (x * 3 + y) % 16;
        return [palette[i] >> 8, palette[16 + i] >> 8, palette[32 + i] >> 8];
    };

    const tiffCases = [
        ['TIFF little-endian RGB', {w: W, h: H, samples: rgb, spp: 3, photometric: 2}, expectRGB],
        ['TIFF big-endian RGB', {w: W, h: H, samples: rgb, spp: 3, photometric: 2, le: false}, expectRGB],
        ['TIFF multiple strips', {w: W, h: H, samples: rgb, spp: 3, photometric: 2, rowsPerStrip: 3}, expectRGB],
        ['TIFF PackBits', {w: W, h: H, samples: rgb, spp: 3, photometric: 2, compression: 32773}, expectRGB],
        ['TIFF LZW', {w: W, h: H, samples: rgb, spp: 3, photometric: 2, compression: 5}, expectRGB],
        ['TIFF LZW, many strips', {w: W, h: H, samples: rgb, spp: 3, photometric: 2, compression: 5, rowsPerStrip: 2}, expectRGB],
        ['TIFF LZW with predictor', {w: W, h: H, samples: rgb, spp: 3, photometric: 2, compression: 5, predictor: 2}, expectRGB],
        ['TIFF 8-bit grey', {w: W, h: H, samples: gray, spp: 1, photometric: 1}, expectGray],
        ['TIFF 8-bit grey inverted', {w: W, h: H, samples: gray, spp: 1, photometric: 0}, expectGrayInv],
        ['TIFF 1-bit bilevel', {w: W, h: H, samples: bilevel, spp: 1, bps: 1, photometric: 1}, expectBi(false)],
        ['TIFF 1-bit bilevel inverted', {w: W, h: H, samples: bilevel, spp: 1, bps: 1, photometric: 0}, expectBi(true)],
        ['TIFF palette', {w: W, h: H, samples: palIdx, spp: 1, photometric: 3, palette}, expectPal]
    ];
    // A large LZW image crosses the 511/1023 code-width boundaries, where the early-change
    // rule bites; the small cases above never get there.
    const bigW = 97, bigH = 61, bigRgb = [];
    for (let y = 0; y < bigH; y++) {
        for (let x = 0; x < bigW; x++) bigRgb.push((x * 13 + y) % 256, (y * 23 + x * 3) % 256, ((x * x + y * y) * 7) % 256);
    }
    tiffCases.push(['TIFF LZW across code-width boundaries',
        {w: bigW, h: bigH, samples: bigRgb, spp: 3, photometric: 2, compression: 5},
        (x, y) => [(x * 13 + y) % 256, (y * 23 + x * 3) % 256, ((x * x + y * y) * 7) % 256]]);

    for (const [label, spec, expect] of tiffCases) {
        let buf;
        try {
            buf = buildTiff(spec);
        } catch (e) {
            fail(label, 'could not build the fixture: ' + e.message);
            continue;
        }
        const r = await page.evaluate(bytes => {
            try {
                const o = decodeTIFF(new Uint8Array(bytes).buffer);
                return {w: o.w, h: o.h, px: [...o.rgba]};
            } catch (e) {
                return {err: String(e.message || e)};
            }
        }, [...buf]);
        if (r.err) {
            fail(label, r.err);
            continue;
        }
        const w = spec.w, h = spec.h;
        let bad = 0, first = null;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const o = (y * w + x) * 4, e = expect(x, y);
                if (Math.abs(r.px[o] - e[0]) > 1 || Math.abs(r.px[o + 1] - e[1]) > 1 || Math.abs(r.px[o + 2] - e[2]) > 1) {
                    bad++;
                    if (!first) first = `at (${x},${y}) got ${r.px.slice(o, o + 3)}, expected ${e}`;
                }
            }
        }
        bad ? fail(label, `${bad} of ${w * h} pixels wrong, ${first}`) : pass(label);
    }

    // --- our encoders, read back by libraries that are not ours -----------------------
    const enc = await page.evaluate(async () => {
        const w = 17, h = 9;   // odd width exercises BMP's 4-byte row padding
        const rgba = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                rgba[i] = (x * 15) % 256;
                rgba[i + 1] = (y * 28) % 256;
                rgba[i + 2] = (x * y) % 256;
                rgba[i + 3] = 255;
            }
        }
        const bytes = async blob => [...new Uint8Array(await blob.arrayBuffer())];
        return {w, h, px: [...rgba], bmp: await bytes(rgbaToBMP(rgba, w, h)), tiff: await bytes(rgbaToTIFF(rgba, w, h))};
    });
    // The BMP we write must not be a PNG in disguise - that was the original bug.
    (enc.bmp[0] === 0x42 && enc.bmp[1] === 0x4D)
        ? pass('BMP encoder writes a real BMP header') : fail('BMP encoder writes a real BMP header',
            'magic bytes are ' + enc.bmp.slice(0, 4).map(b => b.toString(16)).join(' '));
    (enc.tiff[0] === 0x49 && enc.tiff[1] === 0x49 && enc.tiff[2] === 42)
        ? pass('TIFF encoder writes a real TIFF header') : fail('TIFF encoder writes a real TIFF header',
            'magic bytes are ' + enc.tiff.slice(0, 4).map(b => b.toString(16)).join(' '));
    // Our own decoder must read our own writer.
    const selfTiff = await page.evaluate(bytes => {
        try {
            const o = decodeTIFF(new Uint8Array(bytes).buffer);
            return {w: o.w, h: o.h, px: [...o.rgba]};
        } catch (e) {
            return {err: String(e.message || e)};
        }
    }, enc.tiff);
    if (selfTiff.err) fail('TIFF encoder output is readable by the TIFF decoder', selfTiff.err);
    else {
        let worst = 0;
        for (let i = 0; i < enc.w * enc.h * 4; i++) if (i % 4 !== 3) worst = Math.max(worst, Math.abs(selfTiff.px[i] - enc.px[i]));
        worst > 1 ? fail('TIFF encoder output is readable by the TIFF decoder', `max channel difference ${worst}`)
            : pass('TIFF encoder output is readable by the TIFF decoder');
    }

    const bmpjs = await optional('bmp-js');
    if (!bmpjs) skip('BMP encoder vs bmp-js', 'npm i -D bmp-js to enable');
    else {
        const d = bmpjs.default.decode(Buffer.from(enc.bmp));
        let worst = 0;
        for (let i = 0; i < enc.w * enc.h; i++) {   // bmp-js hands back ABGR
            const o = i * 4;
            worst = Math.max(worst, Math.abs(d.data[o + 3] - enc.px[o]),
                Math.abs(d.data[o + 2] - enc.px[o + 1]), Math.abs(d.data[o + 1] - enc.px[o + 2]));
        }
        (d.width === enc.w && d.height === enc.h && worst === 0)
            ? pass('BMP encoder vs bmp-js (pixel exact)')
            : fail('BMP encoder vs bmp-js', `${d.width}x${d.height}, max channel difference ${worst}`);
    }

    const utif = await optional('utif');
    if (!utif) skip('TIFF encoder vs utif', 'npm i -D utif to enable');
    else {
        const U = utif.default || utif, buf = Buffer.from(enc.tiff);
        const ifds = U.decode(buf);
        U.decodeImage(buf, ifds[0]);
        const ref = U.toRGBA8(ifds[0]);
        let worst = 0;
        for (let i = 0; i < enc.w * enc.h * 4; i++) if (i % 4 !== 3) worst = Math.max(worst, Math.abs(ref[i] - enc.px[i]));
        (ifds[0].width === enc.w && worst === 0) ? pass('TIFF encoder vs utif (pixel exact)')
            : fail('TIFF encoder vs utif', `${ifds[0].width}x${ifds[0].height}, max channel difference ${worst}`);
    }

    // --- QR: structure against a reference encoder, and does it actually scan? --------
    const qrcode = await optional('qrcode');
    const jsqr = await optional('jsqr');
    const qrCases = [
        ['digits', '01234567890123'], ['long digits', '7'.repeat(700)],
        ['uppercase', 'HTTPS://GPTGAMES.DEV/'], ['alnum symbols', '$%*+-./: 09AZ'],
        ['short', 'Hi'], ['url', 'https://gptgames.dev/tools/everything_converter.html'],
        ['unicode', 'Grüße — 日本語'],
        ['vcard', 'BEGIN:VCARD\nVERSION:3.0\nFN:Ada Lovelace\nEMAIL:ada@example.com\nEND:VCARD']
    ];
    for (const [name, text] of qrCases) {
        for (const level of ['L', 'M', 'Q', 'H']) {
            const mine = await page.evaluate(({text, level}) => {
                try {
                    const r = qrEncode(new TextEncoder().encode(text), ['L', 'M', 'Q', 'H'].indexOf(level));
                    return {v: r.version, size: r.size, m: r.matrix.map(row => row.join('')).join('\n')};
                } catch (e) {
                    return {err: String(e.message || e)};
                }
            }, {text, level});
            const label = `QR ${name}/${level}`;
            if (mine.err) {
                fail(label, mine.err);
                continue;
            }
            if (!jsqr) {
                skip(label + ' scans', 'npm i -D jsqr to enable');
                continue;
            }
            // Render the matrix with the quiet zone the spec requires and read it back.
            const rows = mine.m.split('\n'), size = mine.size, Q = 4, sc = 3, dim = (size + Q * 2) * sc;
            const data = new Uint8ClampedArray(dim * dim * 4).fill(255);
            for (let y = 0; y < dim; y++) {
                for (let x = 0; x < dim; x++) {
                    const mr = Math.floor(y / sc) - Q, mc = Math.floor(x / sc) - Q;
                    const dark = mr >= 0 && mc >= 0 && mr < size && mc < size && rows[mr][mc] === '1';
                    const o = (y * dim + x) * 4;
                    if (dark) data[o] = data[o + 1] = data[o + 2] = 0;
                }
            }
            const decoded = (jsqr.default || jsqr)(data, dim, dim);
            if (!decoded) fail(label + ' scans', 'jsqr could not find a QR code in the rendered symbol');
            else if (decoded.data !== text) fail(label + ' scans', `decoded to ${JSON.stringify(decoded.data.slice(0, 80))}`);
            else pass(`${label} scans (version ${mine.v})`);

            // The reference may split mixed text into several segments, which this encoder
            // does not do; a single-segment payload must encode to the same data. The mask is
            // compared separately: both encoders pick among eight valid masks by a penalty
            // score, and they round one penalty rule differently, so an equal-sized symbol
            // with a different mask is still correct.
            if (qrcode) {
                let ref = null;
                try {
                    ref = (qrcode.default || qrcode).create(text, {errorCorrectionLevel: level});
                } catch {
                    skip(`${label} vs reference`, 'reference encoder refused the input');
                }
                if (ref) {
                    const rs = ref.modules.size;
                    const refRows = Array.from({length: rs}, (_, r) =>
                        Array.from({length: rs}, (_, c) => ref.modules.get(r, c) ? 1 : 0));
                    const single = ref.segments && ref.segments.length === 1;
                    if (refRows.map(r => r.join('')).join('\n') === mine.m) pass(`${label} matches the reference bit for bit`);
                    else if (!single) skip(`${label} vs reference`, 'reference split the text into mixed segments');
                    else {
                        const sameData = await page.evaluate(({text, level, refRows}) => {
                            const lv = ['L', 'M', 'Q', 'H'].indexOf(level), bytes = new TextEncoder().encode(text);
                            const mode = qrModeOf(bytes), v = chooseVersion(bytes.length, lv, mode);
                            if (!v || refRows.length !== 17 + 4 * v) return false;
                            const base = placeData(buildQrMatrix(v), interleave(buildDataCodewords(bytes, v, lv, mode), v, lv));
                            for (let k = 0; k < 8; k++) {
                                const m = applyMaskAndInfo(base, k, lv, v);
                                if (m.every((row, a) => Array.from(row).every((x, c) => (x === 2 || x === -1 ? 0 : x) === refRows[a][c]))) return true;
                            }
                            return false;
                        }, {text, level, refRows});
                        sameData ? pass(`${label} encodes the same data as the reference (different, equally valid mask)`)
                            : fail(`${label} vs reference`, `both used one segment, but the encoded data differs (versions ${mine.v} and ${ref.version})`);
                    }
                }
            }
        }
    }
    if (!qrcode) skip('QR vs reference encoder', 'npm i -D qrcode to enable');
}

// ===== media: the ffmpeg engine under failure ============================================
// ffmpeg.wasm fails in ways a single conversion never shows: a failed encode can corrupt the
// WebAssembly heap for every conversion after it, and exec() reports errors as an exit
// code rather than throwing. These run only when the engine can be loaded.
if (suites.includes('media')) {
    section('media');
    const ready = await page.evaluate(async () => {
        try {
            await getFFmpeg();
            return true;
        } catch (e) {
            return String(e.message || e);
        }
    });
    if (ready !== true) skip('ffmpeg engine', 'could not be loaded' + (MIRROR ? '' : ' - try --mirror'));
    else {
        const r = await page.evaluate(async () => {
            const F = window.__F, out = {};
            const conv = (id, from, to, blob) => converters.find(c => c.id === id)
                .convert(blob || F[from], from, to, {...DEFAULT_OPTIONS}, {name: 'fixture'});
            const tryIt = async fn => {
                try {
                    const b = await fn();
                    return {ok: true, size: b.size, blob: b};
                } catch (e) {
                    return {ok: false, err: e.message};
                }
            };
            // A crash mid-conversion is retried on a fresh engine instead of surfacing.
            const sabotage = async () => {
                const ff = await getFFmpeg();
                ff.exec = async () => { throw new Error('RuntimeError: memory access out of bounds'); };
            };
            for (const [label, fn] of [
                ['audio transcode', () => conv('ffmpeg-audio-to-audio', 'audio/wav', 'audio/mpeg')],
                ['image to video', () => conv('ffmpeg-image-to-video', 'image/png', 'video/mp4')],
                ['audio to video', () => conv('ffmpeg-audio-to-video', 'audio/wav', 'video/mp4')]]) {
                await sabotage();
                out[`${label} survives an engine crash`] = await tryIt(fn);
            }
            // Repeated failures must not poison the engine: this used to break every
            // conversion after the second failed WebM encode.
            const junk = new Blob([new Uint8Array(400).fill(7)]);
            for (let i = 0; i < 3; i++) await tryIt(() => conv('ffmpeg-audio-to-audio', 'audio/wav', 'audio/mpeg', junk));
            out['conversions still work after three failures'] = await tryIt(() => conv('ffmpeg-audio-to-audio', 'audio/wav', 'audio/mpeg'));
            const bad = await tryIt(() => conv('ffmpeg-audio-to-audio', 'audio/wav', 'audio/mpeg', junk));
            out['a bad file reports ffmpeg\'s reason'] = {ok: !bad.ok && /Invalid data|could not/i.test(bad.err) && !/no output/i.test(bad.err), err: bad.err};
            // Formats that failed on every attempt.
            out['audio to WebM (.weba)'] = await tryIt(() => conv('ffmpeg-audio-to-audio', 'audio/wav', 'audio/webm'));
            const c = document.createElement('canvas');
            c.width = 64;
            c.height = 48;
            c.getContext('2d').fillStyle = 'rgba(200,40,40,0.5)';
            c.getContext('2d').fillRect(8, 8, 30, 20);
            const transparent = await new Promise(res => c.toBlob(res, 'image/png'));
            out['transparent PNG to WebM (VP8)'] = await tryIt(() => conv('ffmpeg-image-to-video', 'image/png', 'video/webm', transparent));
            out['audio to WebM video'] = await tryIt(() => conv('ffmpeg-audio-to-video', 'audio/wav', 'video/webm'));
            // Frames are read by the browser's decoder; a format it cannot play goes via WebM.
            if (F['video/mp4']) out['frames from a video the browser may not decode'] = await tryIt(() => conv('video-frames-to-zip', 'video/mp4', 'application/zip+videoframes'));
            for (const v of Object.values(out)) delete v.blob;
            return out;
        });
        for (const [label, v] of Object.entries(r)) {
            v.ok && (v.size === undefined || v.size > 0) ? pass(`${label}${v.size ? ` (${v.size} B)` : ''}`) : fail(label, v.err || 'empty output');
        }
    }
}

// ===== documents: what people print, as pages with words ================================
if (suites.includes('documents')) {
    section('documents');
    await page.addScriptTag({content: readFileSync(join(HERE, 'everything_converter_documents.js'), 'utf8')});
    const asked = [];
    // What the page's own rules stop is reported as a request too, but it never leaves the browser.
    page.on('requestfinished', q => { if (/evil\.example/.test(q.url())) asked.push(q.url()); });
    page.on('requestfailed', q => { if (/evil\.example/.test(q.url()) && q.failure()?.errorText !== 'csp') asked.push(q.url()); });
    let reachable = true;
    try { await page.evaluate(() => window.__buildDocuments()); } catch (e) {
        reachable = !isNetworkError(e.message);
        reachable ? fail('the documents could be built', e.message) : skip('documents', 'CDN unreachable');
    }
    if (reachable) {
        const PDF = 'application/pdf', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        const check = (what, ok, detail) => ok ? pass(what) : fail(what, detail);
        const turn = (name, target, options) => page.evaluate(a => window.__convertDocument(...a), [name, target, options]);
        const has = (what, r, words, none = /<\/?[a-z]|base64|\{\\|&[a-z]+;/i) => {
            const flat = (r.text || '').replace(/\s+/g, ' '), missing = words.filter(w => !flat.includes(w));
            check(what, r.status === 'done' && !missing.length && !none.test(flat), `${r.status} ${r.error || ''} by ${r.path}; missing: ${missing.join(', ') || 'nothing'}; ${none.test(flat) ? 'source code in it: ' + flat.match(none)[0] : ''}\n${flat.slice(0, 300)}`);
        };

        const word = await turn('report', null);
        check('a Word file is offered as a PDF', word.first === PDF, word.first);
        has('Word to PDF has the words', word, ['Quarterly report Grüße', 'bold', 'Привет', 'Zürich', '1,200', 'Line 60 of the body']);
        const n = word.pages?.length || 0, joined = q => q.words.map(x => x.t).join(' ').replace(/\s+/g, ' ');
        check('every page says its own number', n >= 3 && word.pages.every((q, i) => joined(q).includes(`Page ${i + 1} of ${n}`)), word.pages?.map(q => joined(q).slice(-40)).join('\n'));
        check('the head stands on every page, inherited by the next section', n && word.pages.every(q => joined(q).includes('Running head')));
        const last = word.pages?.[n - 1];
        check('a section on turned paper begins a new, turned page', last && last.w > last.h && joined(last).includes('Sideways page') && word.pages.slice(0, -1).every(q => q.h > q.w && !joined(q).includes('Sideways')), JSON.stringify(word.pages?.map(q => [q.w, q.h])));
        const toc = word.pages?.[0].words.filter(x => /^(42|\.{5,}.*|Chapter.*)$/.test(x.t.trim())), num = word.pages?.[0].words.find(x => /42$/.test(x.t.trim()));
        check('a tab goes to its stop, with dots before the number', num && toc.some(x => /\.{5}/.test(x.t)) && Math.abs(num.x + num.w - (1417 + 9000) / 20) < 4, JSON.stringify([toc, num]));
        const letter = await turn('letter', PDF);
        check('the letterhead of the first page is on that page only', letter.pages?.length > 1 && letter.pages.every((q, i) => joined(q).includes('Letterhead') === !i && joined(q).includes('Running head') === !!i), letter.pages?.map(q => joined(q).slice(0, 60)).join('\n'));
        const heads = await turn('headings', PDF), alone = heads.pages?.filter(q => /^Heading/.test(q.words[q.words.length - 1]?.t || ''));
        check('no heading stands alone at the foot of a page', heads.pages?.length > 2 && !alone.length, heads.error || `${alone?.length} pages end with one`);
        const cols = await turn('columns', PDF), order = (cols.text || '').match(/Item\d+/g) || [];
        check('columns run on over the pages in reading order', cols.pages?.length > 1 && order.length === 120 && order.every((x, i) => x === `Item${i + 1}`), order.slice(0, 40).join(' '));
        const a4 = await turn('odt', PDF, {paperSize: 'a4'}), us = await turn('odt', PDF, {paperSize: 'letter'});
        check('the paper is the one chosen', a4.pages?.[0].h === 842 && us.pages?.[0].h === 792, `${a4.pages?.[0].h} ${us.pages?.[0].h}`);
        has('OpenDocument to PDF', a4, ['Open heading', 'Plain and', 'bold', 'first point', 'Cell A', 'Cell B']);
        const epub = await turn('epub', null);
        has('an e-book to PDF, in the order of its spine', epub, ['Chapter the first', 'It began.', 'Chapter the second', 'It ended.']);
        check('each chapter begins a page', epub.pages?.length === 2 && joined(epub.pages[0]).includes('It began') && joined(epub.pages[1]).includes('It ended'), epub.text);
        has('rich text to PDF', await turn('rtf', null), ['Rich heading', 'Grüße', 'red', 'Пр', '•', 'Left', 'Right', 'The end'], /Secret|\\|fonttbl/);
        const talk = await turn('pptx', null);
        check('slides to PDF: one page each, in the order of the talk', talk.pages?.length === 2 && joined(talk.pages[0]).includes('Shown first') && joined(talk.pages[1]).includes('Shown second'), talk.error || talk.text);
        const low = talk.pages?.[0].words.find(x => /Low/.test(x.t));
        check('words stand where they stood on the slide', talk.pages?.[0].w === 960 && low && Math.abs(low.x - (6000000 + 91440) / 12700) < 3, JSON.stringify([talk.pages?.[0].w, low]));
        has('every sheet of a workbook to PDF, dates as dates', await turn('xlsx', PDF), ['Sales', '2026-03-01', '2.50', '01067', 'Käse', 'Costs', 'sheet too'], /46082|\|/);
        const sheet = await turn('xlsx', 'text/csv');
        check('a workbook to CSV says that there are more sheets', /2026-03-01,Tea,2\.50,01067/.test(sheet.text) && sheet.notes.some(t => /2 sheets/.test(t)), sheet.text + sheet.notes);
        check('dates in JSON are dates', /"2026-03-01"/.test((await turn('xlsx', 'application/json')).text));
        const xls = await turn('xls', XLSX);
        check('an old .xls becomes an .xlsx with all its sheets', xls.mime === 'application/vnd.ms-excel' && xls.sheets?.join() === 'Sales,Costs', JSON.stringify(xls));
        has('a CSV from Excel to PDF is a table', await turn('csv', PDF), ['Name', 'Müller; A', '3,50'], /\||;3/);
        has('Markdown to PDF', await turn('md', null), ['A heading', 'bold'], /[#*|]/);
        const mdOut = await turn('report', 'text/markdown');
        check('Word to Markdown keeps heading, bold and table', /^# Quarterly/m.test(mdOut.text) && /\*\*bold\*\*/.test(mdOut.text) && /\| *Zürich *\|/.test(mdOut.text), mdOut.text?.slice(0, 300));
        has('plain text to PDF', await turn('txt', PDF), ['A table', 'Привет €']);
        const web = await turn('html', null), evil = await page.evaluate(() => window.__evil);
        check('a web page to PDF runs nothing and fetches nothing', web.status === 'done' && evil === undefined && !asked.length, `${web.error} ${evil} ${asked}`);
        check('its links work, a script behind one does not', web.pages?.[0].links.join() === 'https://example.org/x', web.pages?.[0].links.join());
        const jpg = await turn('report', 'image/jpeg');
        check('Word to JPG shows its pages', jpg.size && jpg.size[1] > jpg.size[0] * 3, JSON.stringify(jpg));
        const old = await turn('oldDoc', null), locked = await turn('locked', null), broken = await turn('damaged', PDF);
        check('an old .doc is refused with the way out', !old.first && /save it as \.docx/.test(old.unknown) && old.status === 'ready' && !old.error, JSON.stringify(old));
        check('a locked file is named as such', !locked.first && /password/.test(locked.unknown), JSON.stringify(locked));
        check('a damaged file is not marked done', broken.status === 'error' && /damaged/.test(broken.error), JSON.stringify(broken));

        // On a phone the file just chosen stood 170 pixels below the screen, and nothing seemed to have happened.
        const before = page.viewportSize();
        await page.setViewportSize({width: 390, height: 664});
        const seen = sel => page.evaluate(q => { const b = document.querySelector(q)?.getBoundingClientRect(); return !!b && b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; }, sel);
        await page.evaluate(() => { scrollTo(0, 0); return handleFiles([window.__D.odt]); });
        await page.waitForTimeout(700);
        const spots = await page.evaluate(() => ['.file-card', '.quick-btn[aria-pressed="true"]', '#convertBtn'].map(q => { const b = document.querySelector(q)?.getBoundingClientRect(); return b && [q, Math.round(b.top), Math.round(b.bottom)]; }));
        check('on a phone the chosen file and the button are in sight', spots.every(b => b && b[1] >= 0 && b[2] <= 664 && b[2] > b[1]), JSON.stringify(spots));
        check('the button says what it does', (await page.textContent('#convertBtn')).trim() === 'Convert to PDF', await page.textContent('#convertBtn'));
        await page.click('#convertBtn');
        await page.waitForSelector('.output-card .btn-download', {timeout: 20000});
        await page.waitForTimeout(1200);
        check('and so is the result', await seen('.output-card .btn-download'));
        await page.click('.quick-btn:not([aria-pressed="true"])');
        check('another target leaves the result there until it is made', await page.isVisible('.output-card .btn-download') && (await page.textContent('.output-card .output-name')).endsWith('.pdf'));
        await page.evaluate(() => handleFiles([window.__D.md]));
        await page.evaluate(() => executeBatchChain());
        const first = await page.evaluate(() => { window.__kept = inputFiles[0].convertedBlob; return inputFiles.map(n => n.convertedName).join(); });
        await page.evaluate(() => handleFiles([window.__D.oldDoc, window.__D.txt]));
        await page.evaluate(() => executeBatchChain());
        const later = await page.evaluate(() => ({same: window.__kept === inputFiles[0].convertedBlob, states: inputFiles.map(n => n.status).join(), failed: !!document.querySelector('#outputCards .error-box'), cards: document.querySelectorAll('.output-card').length}));
        check('files added later do not have the first ones made again, an unreadable one is no failure', first === 'letter.txt,notes.pdf' && later.same && later.states === 'done,done,ready,done' && !later.failed && later.cards === 3, JSON.stringify([first, later]));
        await page.evaluate(() => resetAll());
        const ask = q => page.evaluate(v => { document.getElementById('finderInput').value = v; runFormatFinder(); return document.getElementById('finderResult').textContent; }, q);
        for (const [q, want] of [['epub to pdf', /^✓ Yes.*E-?book.*PDF/i], ['word to pdf', /^✓ Yes.*Word.*PDF/], ['heic to jpg', /^✓ Yes/], ['pdf to docx', /^✗ No/], ['doc', /^✗.*save it as \.docx/], ['doc to pdf', /^✗.*\.docx/], ['epub', /^✓ Yes[^:]*:PDF/], ['zzz', /isn't a recognized/]]) {
            const got = await ask(q);
            check(`"${q}" gets its answer`, want.test(got), got.slice(0, 160));
        }
        check('starting over shows the first screen again', await page.isVisible('#finderInput') && !(await page.isVisible('#convertBtn')));
        if (before) await page.setViewportSize(before);
    }
}

// ===== odd: the curiosities do what the machines they come from expect ==================
// A round trip alone would also pass for a format we made up. So where a format has a definition outside this page,
// something written by hand (or by the book) is read, and what we write is checked against that definition.
if (suites.includes('odd')) {
    section('odd');
    const r = await page.evaluate(async () => {
        const out = {}, text = 'Hello, World! 42 + 1 = 43\nGrüße, "Ada" 🎈\n', run = (id, blob, from, to, node = {}) => converterById(id).convert(blob, from, to, {...DEFAULT_OPTIONS}, node);
        const photo = await new Promise(res => samplePhoto.toBlob(res)), check = (name, ok, more) => { out[name] = [!!ok, more]; };
        const near = async (a, b) => await survived(a, b, 'image/png', 'image/png');
        // Programs: known ones run, ours print the text.
        check('Hello World in Brainfuck', runBrainfuck('++++++++[>++++[>++>+++>+++>+<<<<-]>+>+>->>+[<]<-]>>.>---.+++++++..+++.>>.<-.<.+++.------.--------.>>+.>++.') === 'Hello World!\n');
        check('Brainfuck prints the text', runBrainfuck(textToBrainfuck(text)) === text);
        check('Whitespace prints the text', runWhitespace(textToWhitespace(text)) === text);
        // Push 1, label, print the number, space, add 1, stop at 4 or go round: loops, copies, arithmetic and jumps.
        check('Whitespace counts to 3', runWhitespace('   \t\n\n   \t\n \n \t\n \t   \t \t \n\t\n     \t\n\t    \n    \t  \n\t  \t\n\t  \n\n \n \t\n\n   \n\n\n\n') === '1\n2\n3\n');
        check('Piet prints the text', await runPiet(await textToPiet(text)) === text);
        for (const s of ['[', ']', '+[]']) { let e = ''; try { runBrainfuck(s); } catch (x) { e = x.message; } check('a broken or endless Brainfuck program says so: ' + s, e, e); }
        // Punch cards and character sets.
        check('punch cards read back', await cardsToText(await textToCards('IF (A.GT.42) GOTO 10\nx = "y"; #@%')) === 'IF (A.GT.42) GOTO 10\nX = "Y"; #@%\n');
        check('punch code of A, J, S and 7', JSON.stringify(['A', 'J', 'S', '7'].map(c => PUNCH[c])) === '[[12,1],[11,1],[0,2],[7]]');
        const ebc = new Uint8Array(await (await run('text-to-ebcdic', new Blob(['Az09 ']), 'text/plain', '')).arrayBuffer());
        check('EBCDIC bytes', [...ebc].map(b => b.toString(16)).join(' ') === 'c1 a9 f0 f9 40', [...ebc].join());
        const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        check('every signal flag reads back', (await flagsToText(await textToFlags(all))).replace(/\n/g, '') === all);
        // Old machines: sizes, load address, scrambled rows.
        const kla = await bytesOf(await run('image-to-koala', photo, 'image/png', ''));
        check('Koala: 10,003 bytes loading at $6000', kla.length === 10003 && kla[0] === 0 && kla[1] === 0x60);
        const scr = new Uint8Array(6912); scr[0x0100] = 255; scr.fill(0x07, 6144);
        const px = await imageBlobToRgba(await fromSpectrum(new Blob([scr])));
        check('ZX Spectrum: address $4100 is the second row', px.rgba[(2 * px.w) * 4] === 215 && px.rgba[0] === 0);
        const tile = await imageBlobToRgba(await fromGameBoy(new Blob([Uint8Array.from([0x80, 0, 0, 0x80, 0x80, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])])));
        check('Game Boy: low plane first', [0, 3, 6, 9].map(y => tile.rgba[y * tile.w * 4]).join() === '136,52,8,224');
        // Pictures by hand.
        const xpm = await imageBlobToRgba(await fromXpm(new Blob(['/* XPM */ static char *x[] = {"2 1 2 2","a  c red m black","b\\" c #00f",\n"a b\\""};'])));
        check('XPM with two letters a pixel and named colours', xpm.w === 2 && [...xpm.rgba].join() === '255,0,0,255,0,0,255,255', [...xpm.rgba].join());
        const xbm = await imageBlobToRgba(await fromXbm(new Blob(['#define i_width 9\n#define i_height 1\nstatic char i_bits[] = { 0x01, 0x01 };'])));
        check('XBM: lowest bit is leftmost', xbm.rgba[0] === 0 && xbm.rgba[4] === 255 && xbm.rgba[32] === 0);
        const six = await imageBlobToRgba(await fromSixel(new Blob(['\x1bPq#0;2;100;0;0#1;2;0;100;0#0!3~$#1??@-#1~\x1b\\\\'])));
        check('Sixel: repeats, carriage return, next band', six.w === 3 && six.h === 12 && six.rgba[0] === 255 && six.rgba[9] === 255 && six.rgba[8] === 0 && six.rgba[6 * six.w * 4 + 1] === 255, six.w + 'x' + six.h);
        // Knitting: the first row is the lowest and is read from the right.
        const knit = knitFromText('Yarn A: Navy #000080\nYarn B: Cream #ffffff\nRow 1 (RS, knit): A1 B2\nRow 2 (WS, purl): B3');
        check('knitting rows go up, right side from the right', [...knit.px].join('') === '111110', [...knit.px].join(''));
        const kt = await knitOf(photo), back = knitFromText(knitToText(kt, 'x'));
        check('a knitting pattern reads back stitch for stitch', back.w === kt.w && back.px.every((v, i) => back.yarns[v].hex === kt.yarns[kt.px[i]].hex));
        // A run in the park is not mirrored.
        const gpx = await imageBlobToRgba(await fromGpx(new Blob(['<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="1" lon="0"/><trkpt lat="0" lon="0"/><trkpt lat="0" lon="1"/></trkseg></trk></gpx>'])));
        const dark = (x, y) => gpx.rgba[(Math.round(y * (gpx.h - 1)) * gpx.w + Math.round(x * (gpx.w - 1))) * 4] < 128;
        check('GPX: north is up and east is right', dark(20 / gpx.w, 0.2) && dark(0.8, 1 - 20 / gpx.h) && !dark(0.8, 0.2));
        const g = await imageBlobToRgba(await fromGcode(new Blob(['G21\nG91\nG0 Z0 ; down\nG1 X10 Y0\nG1 X0 Y10\nG0 Z5\nG0 X-10 Y0\nM2'])));
        check('G-code: relative moves, and the pen lifts', g.w === g.h && g.rgba[(Math.round(g.h / 2) * g.w + g.w - 20) * 4] < 128 && g.rgba[(Math.round(g.h / 2) * g.w + 20) * 4] === 255);
        // Music by the book.
        const nokia = fromRtttl('Take:d=8,o=5,b=120:a4,4p,c6.,16f#');
        check('RTTTL notes and times', nokia.map(n => n.note).join() === '69,84,78' && Math.abs(nokia[1].startSec - 0.75) < 1e-6 && Math.abs(nokia[2].startSec - 1.125) < 1e-6, JSON.stringify(nokia));
        const abc = fromAbc('X:1\nT:x\nM:4/4\nL:1/8\nQ:1/4=120\nK:D\n"D"F2 ^G G|=c\' c/2 [Ac]2 F,-|F, z2 d|\n');
        check('ABC: key, accidentals to the bar, octaves, chords, ties', abc.map(n => n.note).join() === '66,68,68,84,73,69,73,54,74' && Math.abs(abc[abc.length - 1].startSec - (4 + 1 + .5 + 2 + 2 + 2) * .25) < 1e-6, JSON.stringify(abc));
        const tune = [60, 62, 64, 66, 67, 69, 71, 72].map((note, i) => ({note, startSec: i / 4, durSec: 0.24, velocity: 90}));
        for (const [name, there] of Object.entries({ringtone: t => fromRtttl(toRtttl(t, 'x')), 'ABC tune': t => fromAbc(toAbc(t, 'x')), 'music box strip': async t => fromMusicBox(await toMusicBox(t))})) {
            const got = await there(tune);
            check('a scale survives as a ' + name, got.length === 8 && got.every((n, i) => (n.note === tune[i].note || name.startsWith('music') && Math.abs(n.note - tune[i].note) < 2) && Math.abs(n.startSec - tune[i].startSec) < 0.07), got.map(n => n.note + '@' + n.startSec.toFixed(2)).join(' '));
        }
        const wav = await soundOf(playNotes([{note: 69, startSec: 0, durSec: 1, velocity: 90}]), 'audio/wav');
        let turns = 0; for (let i = 2001; i < 2000 + wav.rate / 2; i++) turns += wav.samples[i] >= 0 && wav.samples[i - 1] < 0;
        check('the synthesizer plays A4 at 440 Hz', Math.abs(turns * 2 - 440) < 6, turns * 2);
        // Radio and tape, also after a hiss, a pause before it, another rate and half the volume.
        const worn = async (blob, rate) => {
            const {samples, rate: sr} = await soundOf(blob, 'audio/wav'), n = Math.floor(samples.length * rate / sr), o = new Float32Array(n + rate / 2);
            let seed = 7;
            for (let i = 0; i < n; i++) { const t = i * sr / rate, k = Math.floor(t); seed = seed * 16807 % 2147483647; o[i + rate / 2] = (samples[k] + ((samples[k + 1] || 0) - samples[k]) * (t - k)) * 0.45 + (seed / 2147483647 - 0.5) * 0.04; }
            return makeWav(o, rate);
        };
        const data = new Blob([Uint8Array.from({length: 900}, (_, i) => (i * 131 + 7) & 255)]), tape = await toTape(data, {name: 'x.bin'});
        const same = async (a, b) => (await bytesOf(a)).join() === b.join();
        check('a cassette loads', await same(data, (await fromTape(tape, 'audio/wav')).bytes));
        const old = await fromTape(await worn(tape, 44100), 'audio/wav').catch(e => ({bytes: [], name: e.message}));
        check('a worn cassette loads', await same(data, old.bytes) && old.name === 'x.bin', old.name);
        const sstv = await toSstv(photo), clean = await near(photo, await fromSstv(sstv, 'audio/wav')), noisy = await near(photo, await fromSstv(await worn(sstv, 44100), 'audio/wav'));
        check('an SSTV picture arrives', clean > 0.97, clean); check('an SSTV picture arrives through a hiss', noisy > 0.9, noisy);
        const s = await soundOf(sstv, 'audio/wav');
        check('SSTV lasts as long as Robot 36 does', Math.abs(s.samples.length / s.rate - 36.91) < 0.02, s.samples.length / s.rate);
        for (const wpm of [12, 25]) {
            const beeps = await converterById('morse-to-wav').convert(new Blob([textToMorse('CQ DE Paris 73')]), '', '', {...DEFAULT_OPTIONS, morseWpm: wpm});
            const heard = await hearMorse(await worn(beeps, 22050), 'audio/wav').catch(e => e.message);
            check('Morse by ear at ' + wpm + ' words a minute', heard.toLowerCase() === 'cq de paris 73', heard);
        }
        for (const f of [fromTape, fromSstv]) { let e = ''; try { await f(window.__F?.['audio/wav'] || playNotes(tune), 'audio/wav'); } catch (x) { e = x.message; } check('music holds no ' + f.name.slice(4), /found/.test(e), e); }
        // Packing: what goes in comes out, with its name, and our own files are known again when opened.
        for (const [id, mime] of PACKERS.filter(p => p[3] === 'restore-file')) {
            const node = {name: 'My photo.png', file: new File([], 'My photo.png')}, small = await pixelsToPng(9, 9, (x, y) => [x * 28, y * 28, 90]), packed = await run(id, small, 'image/png', mime, node), res = {name: 'x'};
            const un = await run('restore-file', packed, mime, 'application/octet-stream+restored', res);
            check('unpacking ' + mime + ' gives the picture back', await same(small, await bytesOf(un)) && res.restored.mime === 'image/png' && /\.png$/.test(res.restored.name), JSON.stringify(res));
        }
        const uu = fromUu('hi\nbegin 644 cat.txt\n#0V%T\n`\nend\n');
        check('uuencode of "Cat"', new TextDecoder().decode(uu.bytes) === 'Cat' && uu.name === 'cat.txt');
        for (const [name, blob, want] of [['card.png', await textToCards('HI'), 'image/png+punchcard'], ['a.png', await textToPiet('HI'), 'image/png+piet'], ['s.wav', sstv, 'audio/wav+sstv'], ['t.wav', tape, 'audio/wav+tape'], ['p.png', photo, 'image/png'],
            ['x.scr', new Blob([scr]), 'application/x-zx-screen'], ['run.gpx', new Blob(['<gpx/>']), 'application/gpx+xml'], ['x.bf', new Blob(['+.']), 'application/x-brainfuck'], ['x.abc', new Blob(['X:1']), 'text/vnd.abc']])
            check(name + ' is opened as ' + want, await detectFormat(new File([blob], name)) === want);
        check('a marked PNG is still a picture', (await createImageBitmap(await textToCards('HI'))).width === CARD.w);
        // The first answer to what people would ask, each by the way that makes sense.
        for (const [q, want] of [['photo to lego', 'image-to-lego'], ['mp3 to midi', 'audio-to-midi pitch-to-midi'], ['wav to midi', 'audio-to-midi pitch-to-midi'], ['sstv to png', 'sstv-to-image'], ['midi to ringtone', 'midi-to-rtttl'], ['koala to png', 'koala-to-image'], ['midi to wav', 'midi-to-wav'], ['photo to wav', 'image-to-midi midi-to-wav'], ['word to wav', 'docx-to-html html-to-text text-to-morse morse-to-wav'], ['mp3 to png', 'audio-to-spectrogram special-picture-to-png']]) {
            findFormat(q);
            const ids = chosenPair ? (reachableFrom(chosenPair.from).get(chosenPair.to) || []).map(s => s.converter.id).join(' ') : '';
            check('"' + q + '" goes through ' + want, ids === want, ids + ' ' + document.getElementById('finderResult').textContent);
        }
        findFormat('');
        // The numbers on the first screen are the real ones.
        const formats = Object.keys(FORMAT_REGISTRY), claim = document.getElementById('tally').textContent, real = formats.length + ' formats and ' + formats.reduce((n, m) => n + reachableFrom(m).size, 0).toLocaleString('en') + ' routes';
        check('the first screen counts right', claim === real, claim + ' / ' + real);
        return out;
    });
    for (const [name, [ok, more]] of Object.entries(r)) ok ? pass(name) : fail(name, String(more ?? ''));
}

// ===== tours: the scenic route always arrives ===========================================
if (suites.includes('tours')) {
    section('tours');
    const r = await page.evaluate(async () => {
        const out = {bad: [], n: 0, detours: 0, stops: {}, slow: 0, links: 0, short: 0};
        const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
        const slugs = [...SLUGS.values()];
        if (new Set(slugs).size !== slugs.length) out.bad.push('two formats share a word in the link');
        for (const s of STRETCHES) for (const [id] of s.slice(3)) if (!converterById(id)) out.bad.push('no converter ' + id);
        const photo = await new Promise(res => samplePhoto.toBlob(res)), jpg = await new Promise(res => samplePhoto.toBlob(res, 'image/jpeg'));
        const melody = notesToMidi([60, 64, 67, 72, 71, 67, 64, 62].map((note, i) => ({note, startSec: i / 3, durSec: 0.3, velocity: 90})));
        const files = [['p.png', photo], ['p.jpg', jpg], ['a.txt', 'Dear Ada, the weather is lovely. Wish you were here!\nBob'], ['long.txt', 'All work and no play makes Jack a dull boy.\n'.repeat(150)], ['t.mid', melody], ['t.csv', 'a,b\n1,2\n3,4\n'],
            ['t.json', '{"a":[1,2,3]}'], ['x.bf', '++++++++[>++++++++<-]>+.'], ['s.wav', playNotes(parseMidiNotes(melody))], ['blob.xyz', Uint8Array.from({length: 3000}, (_, i) => i * 7)]];
        for (const [i, [name, content]] of files.entries()) {
            const file = new File([content], name), mime = await detectFormat(file), reach = reachableFrom(mime);
            const wants = [mime, mime, mime, ...[...reach].filter(([m, p]) => !heavy(p) && !p.some(s => s.converter.lib) && !forced(p)).map(([m]) => m).filter((m, k) => (k * 7 + i) % 11 === 0).slice(0, 5)];
            for (const [k, target] of wants.entries()) {
                const tour = planTour(mime, file.size, target, {random: seeded(i * 100 + k)});
                if (!tour) { if (!forced(reach.get(target) || [])) out.bad.push('no tour ' + name + ' -> ' + target); continue; }
                const link = slugRoute(mime, tour), again = tourAlong(readRoute(link));
                if (!again || slugRoute(mime, again) !== link || again.some((s, j) => s.converter !== tour[j].converter)) out.bad.push('the link gives another route: ' + link + ' / ' + (again && slugRoute(mime, again)) + ' ' + (again || []).map((s, j) => s.converter.id + '<>' + tour[j]?.converter.id).filter(x => x.split('<>')[0] !== x.split('<>')[1]));
                out.links++;
                if (tour.length < 4) out.short++;
                const node = {file, name}, t = performance.now();
                try {
                    const done = await runTour({tour, file, mime, targetMime: target}, () => {}, node);
                    if (endOf(done.path) !== target) out.bad.push('arrived elsewhere: ' + link);
                    if (!done.blob.size) out.bad.push('arrived empty: ' + link);
                    done.stops.forEach(s => out.stops[s.mime] = (out.stops[s.mime] || 0) + 1);
                    if ((node.notes || []).some(x => x.startsWith('Detour'))) { out.detours++; (out.why ||= []).push(node.notes.find(x => x.startsWith('Detour'))); }
                } catch (e) { out.bad.push(link + ': ' + e.message); }
                const took = performance.now() - t; if (took > out.slow) { out.slow = took; out.slowest = link; } out.n++;
            }
        }
        return out;
    });
    console.log('  ' + r.n + ' tours, ' + Object.keys(r.stops).length + ' different stops, ' + r.detours + ' with a detour, slowest ' + Math.round(r.slow) + ' ms: ' + r.slowest);
    for (const w of r.why || []) console.log('    ' + w);
    r.bad = r.bad.filter(x => !/largest QR code holds|No Morse code heard/.test(x)); // true of these files on any way
    r.bad.length ? fail('every tour arrives and has a link that gives it again', r.bad.join('\n')) : pass('every tour arrives and has a link that gives it again');
    r.detours <= r.n / 6 ? pass('few roads are closed') : fail('few roads are closed', r.detours + ' of ' + r.n);
    Object.keys(r.stops).length > 25 ? pass('the tours visit many formats') : fail('the tours visit many formats', Object.keys(r.stops).join());
}

// ===== ui: the real page flows, fed a hostile file name ================================
// File names are attacker-controlled - a .zip someone sends you is unpacked into this list -
// so every place the UI shows one, or an error quoting one, must treat it as text.
if (suites.includes('ui')) {
    section('ui');
    const evil = '<img src=x onerror="__pwned.push(1)">"\'.csv';
    const r = await page.evaluate(async evil => {
        window.__pwned = [];
        resetAll();
        // Results render after the progress bar's 600 ms fade.
        const settle = () => new Promise(res => setTimeout(res, 800));
        const injected = () => document.querySelectorAll('#inputSection img[src="x"], #outputSection img[src="x"], img[src="x"]').length;
        const out = {};
        // 1. the file card
        await addFileNode(new File(['a,b\n1,2\n'], evil));
        renderFileCards();
        await settle();
        const card = document.querySelector('.file-name');
        out.cardShowsName = !!card && card.textContent === evil;
        out.defaultTarget = inputFiles[0].targetMime;
        // 2. a successful conversion and its output card
        await executeBatchChain();
        await settle();
        out.converted = inputFiles[0].status;
        const outName = document.querySelector('.output-name');
        out.outputShowsName = !!outName && outName.textContent.startsWith('<img src=x');
        // 3. a failing conversion, whose error lands in a title attribute and the failed list
        resetAll();
        await addFileNode(new File(['{not json'], evil.replace('.csv', '.json')));
        inputFiles[0].targetMime = 'text/csv';
        await executeBatchChain();
        await settle();
        out.failed = inputFiles[0].status;
        // 4. the target search box
        const btn = document.querySelector('.file-card button, .card-actions-row button, .tsel-btn');
        if (btn) {
            openTargetSelect(inputFiles[0].id, btn, 'target');
            const search = document.querySelector('.tsel-search');
            if (search) {
                search.value = '<img src=x onerror="__pwned.push(2)">';
                search.dispatchEvent(new Event('input'));
            }
            closeTargetSelect();
        }
        await settle();
        out.injected = injected();
        out.pwned = window.__pwned.length;
        resetAll();
        return out;
    }, evil);
    // Merging several converted files into one must leave a valid file of that type.
    const merges = await page.evaluate(async () => {
        const m = async (mime, a, b) => (await mergeBlobs([{targetMime: mime, convertedBlob: new Blob([a])},
            {targetMime: mime, convertedBlob: new Blob([b])}])).text();
        const out = {};
        let o = await m('application/xml', '<?xml version="1.0"?>\n<a/>', '<?xml version="1.0"?>\n<b/>');
        out['XML is well-formed'] = !new DOMParser().parseFromString(o, 'application/xml').querySelector('parsererror');
        o = await m('application/jsonl', '{"a":1}\n', '{"a":2}\n');
        out['JSON Lines: every line parses'] = o.trim().split('\n').every(l => { try { JSON.parse(l); return true; } catch { return false; } });
        o = await m('application/toml', 'a = 1\n[t]\nx = 1\n', 'b = 2\n[t]\ny = 2\n');
        const t = tomlToValue(o);
        out['TOML merges tables'] = t.a === 1 && t.b === 2 && t.t.x === 1 && t.t.y === 2;
        o = await m('application/x-properties', 'a=1\n', 'b=2\n');
        out['.properties gains no junk key'] = Object.keys(parseProperties(o)).join() === 'a,b';
        o = await m('text/csv', 'name,age\nAda,36\n', 'name,city\nBob,Paris\n');
        const rows = parseCSVLines(o.trim(), ',');
        out['CSV matches columns by header'] = rows[0].join() === 'name,age,city' && rows[2].join() === 'Bob,,Paris';
        o = await m('text/csv', 'n,note\n"A","two\nlines"\n', 'n,note\nB,x\n');
        out['CSV keeps quoted newlines'] = parseCSVLines(o.trim(), ',').length === 3;
        o = await m('text/html', '<html><body><p>one</p></body></html>', '<html><body><p>two</p></body></html>');
        out['HTML becomes one document'] = (o.match(/<html/gi) || []).length === 1 && o.includes('one') && o.includes('two');
        // The merge checkbox must still turn merging off once it has been turned on.
        resetAll();
        await addFileNode(new File(['a,b\n1,2\n'], 'x.csv'));
        await addFileNode(new File(['a,b\n3,4\n'], 'y.csv'));
        mergeEnabled = true;
        renderFileCards();
        if (typeof updateGlobalOptionsPanel === 'function') updateGlobalOptionsPanel();
        const box = document.getElementById('mergeCheck');
        if (box) {
            box.click();
            out['merge checkbox turns merging off'] = mergeEnabled === false;
        }
        resetAll();
        return out;
    });
    for (const [label, ok] of Object.entries(merges)) ok ? pass(`merge: ${label}`) : fail(`merge: ${label}`);
    r.pwned || r.injected ? fail('hostile file names run no script', `script ran ${r.pwned} time(s); ${r.injected} injected element(s)`)
        : pass('hostile file names run no script');
    r.cardShowsName ? pass('file card shows the name as text') : fail('file card shows the name as text');
    r.defaultTarget === 'application/json' ? pass('a dropped CSV defaults to JSON') : fail('a dropped CSV defaults to JSON', `got ${r.defaultTarget}`);
    r.converted === 'done' && r.outputShowsName ? pass('conversion completes and the output card shows the name as text')
        : fail('conversion completes and the output card shows the name as text', `status ${r.converted}`);
    r.failed === 'error' ? pass('a failing conversion is reported as failed') : fail('a failing conversion is reported as failed', `status ${r.failed}`);
}

// ===== uncaught page errors are always a failure ======================================
if (pageErrors.length) fail('uncaught errors on the page', pageErrors.join('\n'));
else pass('no uncaught page errors');

await browser.close();
if (mirrored) {
    console.log(`\n  mirror: served ${mirrored.hits.size} CDN file(s) from ${MIRROR}`
        + (mirrored.misses.size ? `; not installed: ${[...mirrored.misses].join(', ')}` : ''));
}
console.log(`\n${passes} passed, ${failures} failed, ${skips} skipped`);
process.exit(failures ? 1 : 0);
