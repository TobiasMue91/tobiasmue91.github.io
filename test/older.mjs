// Pages work in a Safari older than 16.4, which knows no lookbehind in a regular expression, no ctx.roundRect and no import maps (older.js).
//   node test/older.mjs                       # everything, about 40 seconds
//   node test/older.mjs tip_calculator pong   # older.js itself and these pages
//   node test/older.mjs --fuzz=60 --seed=7    # only the matcher, for a minute, with other expressions
//
// Promises: (1) older.js's matcher for expressions with a lookbehind gives what the browser's own gives, for thousands of made-up expressions and texts, in exec, test, replace, split, match,
// matchAll and search, with every flag; (2) in every page that writes one as /…/, not one is left once older.js has rewritten its scripts, and what comes out can be read; (3) every page with a lookbehind,
// a roundRect or an import map has the line for it, as the first script of the page, and none has it for nothing; (4) roundRect draws what Chromium's own draws; (5) a browser that has everything
// does not even ask for older.js; (6) with both taken out of Chromium every page opens without an error and says what it says otherwise.
// Not promised: the five pages in 3D, whose three.js comes from elsewhere; whether Chromium without the two behaves like an old iPhone. A real old engine, WebKit of early 2022, opens the pages with
//   node .claude/skills/free-choice/probes/engines.mjs --install-old, then --safari15 --all: use it after a change to older.js.
// Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync, readdirSync} from 'node:fs';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.ROOT || fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2);
const flag = (n, or) => +(args.find(a => a.startsWith(`--${n}=`)) || `=${or}`).split('=')[1], only = args.filter(a => !a.startsWith('--')), LOOK = /\(\?<[=!]/;
let failed = 0;
const ok = (yes, what) => { if (!yes) { failed++; console.log('FAIL ' + what); } else if (process.env.VERBOSE) console.log('ok   ' + what); };

// A browser that throws at a lookbehind. As a literal it cannot be taken out of V8: (2) sees to those.
const forget = () => {
    const N = RegExp, old = s => /\(\?<[=!]/.test(s instanceof N ? s.source : String(s));
    const P = new Proxy(N, {construct(n, a, t) { if (old(a[0])) throw new SyntaxError('Invalid regular expression: invalid group specifier name'); return Reflect.construct(n, a, t === P ? n : t); }, apply: (n, me, a) => a[0] instanceof N && a[1] === undefined ? a[0] : new P(...a)});
    globalThis.RegExp = P;
    if (typeof Path2D !== 'undefined') for (const C of [CanvasRenderingContext2D, Path2D, OffscreenCanvasRenderingContext2D]) delete C.prototype.roundRect;
};

/* ---------- 1: the matcher ---------- */
const old = vm.createContext({});
vm.runInContext(`var self = globalThis, document = {querySelector: () => null}, Blob = class {}; (${forget})();`, old);
vm.runInContext(readFileSync(join(ROOT, 'older.js'), 'utf8'), old);
const everything = (re, s) => {
    const out = [];
    re.lastIndex = 0;
    for (let i = 0; i < 4; i++) { const m = re.exec(s); out.push(m && [...m], m && m.index, m && m.groups && {...m.groups}, m && m.indices && [...m.indices], re.lastIndex); if (!m) break; }
    re.lastIndex = 0; out.push(s.replace(re, '<$1$&>'), s.split(re), s.search(re), [...(s.match(re) || [])]);
    re.lastIndex = 0; out.push(re.test(s), re.global && [...s.matchAll(re)].map(m => [m.index, ...m]), String(re), re.flags);
    return JSON.stringify(out, (k, v) => v === undefined ? 'nothing' : v);
};
const theirs = vm.runInContext(`(p, f, texts) => { const re = new RegExp(p, f), all = ${everything}; return {own: re instanceof RegExp.Looking, out: texts.map(s => all(re, s))}; }`, old);
function same(p, f, texts) {
    const re = new RegExp(p, f); let got;
    try { got = theirs(p, f, texts); } catch (e) { return ok(false, `/${p}/${f} throws: ${e.message}`); }
    if (!got.own) ok(false, `/${p}/${f} did not go through the matcher`);
    texts.forEach((s, i) => { const want = everything(re, s); if (want !== got.out[i]) ok(false, `/${p}/${f} on ${JSON.stringify(s)}\n       V8 ${want.slice(0, 300)}\n     ours ${got.out[i].slice(0, 300)}`); });
}
for (const [p, f, ...texts] of [['(?<!\\\\)\\|', '', 'a|b\\|c|'], ['(?<=^|\\s)([(\\[{"]+)', 'g', '(a "b [c'], ['(?<=\\p{L})[\'’]s(?![\\p{L}\\p{N}])', 'gu', 'Zoë’s dog\'s it\'sx'], ['(?<![\\ud800-\\udbff])[\\udc00-\\udfff]', 'g', '😀 \udc00x'],
    ['(?<=(\\d)(\\w+))x', 'd', '1abx'], ['(?<=\\1(a))b', '', 'aab'], ['(?<=([ab]+)([bc]+))$', '', 'abc'], ['(?<n>a)(?<!\\k<n>a)', 'g', 'aaba'], ['(?<=a{2,3}?)b|(?<!^.*)c', 'gm', 'aab\ncaaab c'], ['(?<=\\bK)ſ', 'iu', 'kſ Ks']]) same(p, f, texts);
{
    let seed = flag('seed', 20261229), names, groups, count = 0;
    const R = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = a => a[Math.floor(R() * a.length)], until = Date.now() + 1000 * flag('fuzz', 4);
    const either = d => row(d) + (R() < .25 ? '|' + row(d) : '');
    const row = d => { let s = ''; for (let n = 1 + Math.floor(R() * 3); n--;) { const a = atom(d); s += a + (/^(?:\(\?<?[=!]|\^|\$|\\b|\\B)/.test(a) || R() > .3 ? '' : pick(['*', '+', '?', '*?', '+?', '??', '{2}', '{1,2}', '{0,3}?', '{2,}'])); } return s; };
    const atom = d => {
        const r = R();
        if (d && r < .12) { groups++; return `(${either(d - 1)})`; }
        if (d && r < .2) return `(?:${either(d - 1)})`;
        if (d && r < .32) return pick(['(?<=', '(?<!', '(?=', '(?!']) + either(d - 1) + ')';
        if (d && r < .36) { groups++; return `(?<n${names++}>${either(d - 1)})`; }
        if (r < .42) return pick(['^', '$', '\\b', '\\B']);
        if (r < .46 && groups) return '\\' + (1 + Math.floor(R() * groups));
        return pick(['a', 'b', 'c', '1', ' ', '.', '\\d', '\\w', '\\s', '\\W', '[ab]', '[^a]', '[a-c1]', '[^\\s]', 'B', 'é', '\\.', '😀', '\\p{L}', '[\\p{L}\\d]', '\\u0061', '\\n']);
    };
    const text = () => Array.from({length: Math.floor(R() * 14)}, () => pick(['a', 'b', 'c', '1', ' ', '.', 'A', 'B', 'é', 'É', '😀', '\n', '2', '_'])).join('');
    while (Date.now() < until && failed < 8) {
        names = groups = 0;
        const p = (R() < .4 ? pick(['(?<=', '(?<!']) + row(1) + ')' : '') + either(2), f = pick(['', 'g', 'gu', 'i', 'iu', 'gi', 'm', 'gm', 's', 'gy', 'd', 'dgu', 'y']);
        if (!LOOK.test(p)) continue;
        try { new RegExp(p, f); } catch (e) { continue; }
        same(p, f, [text(), text(), text()]); count++;
    }
    ok(count > 2000, `only ${count} expressions tried`);
    console.log(`${count} expressions like V8's own`);
    if (args.some(a => a.startsWith('--fuzz='))) process.exit(failed ? 1 : 0);
}

/* ---------- 2: rewriting ---------- */
// What stands between < > has to become a call, everything else has to stay as it is.
for (const code of ["// it's a comment\nx = </(?<!a)b/g>;", "/* don't / */ y(</(?<=[/])\\/x/iu>)", "a = b / c; d = </(?<=a)/>.test(e) / 2", "`${</(?<=a)b/>.exec(`}/(?<=not)/`)} /(?<=nor)/`", "return </(?<=\\/)x/>", "s = '/(?<=no)/' + \"/(?<!no)/\"", "f() / 2 / g(</(?<!\\\\)'/>)",
    "i++ / 2; j = </(?<=')\"/>", "x => </(?<=a)b/.test(x)>", "o.of / 3 / </(?<=a)/>", "{ } </(?<=a)b/>.test('b')", "k = [</(?<=a)[^\\]/]b/>, 1 /* / */ / 2]"]) {
    const want = code.replace(/<(\/.*?\/\w*)((?:\.test\(x\))?)>/g, (all, re, more) => { const [, src, f] = /^\/(.*)\/(\w*)$/.exec(re); return ` RegExp(${JSON.stringify(src)},"${f}")${more}`; }), from = code.replace(/<(\/.*?\/\w*(?:\.test\(x\))?)>/g, '$1');
    ok(old.older.rewrite(from) === want, `rewritten wrong\n       ${from}\n    as ${old.older.rewrite(from)}\n   not ${want}`);
}

/* ---------- 2 and 3: the pages ---------- */
const LATER = new Set(['html_link_extractor']);          // was being reworked in another pull request when the line came: give it data-older="regex" and take it out here
const LINE = kind => `<script data-older${kind && `="${kind}"`}>/* for Safari before 16.4, see older.js */try{RegExp('(?<=a)b');Path2D.prototype.roundRect.call}catch(e){document.write('<script src="../older.js"><\\/script>')}</script>`;
const kindOf = (id, html) => LOOK.test(html) && id !== 'regex_tester' ? 'regex' : html.includes('<script type="importmap">') && id !== 'minify' ? 'modules' : /\.roundRect\s*\(/.test(html) ? '' : null;     // in those two they are only text
const pages = ['games', 'tools'].flatMap(d => readdirSync(join(ROOT, d)).filter(f => f.endsWith('.html')).map(f => ({id: f.slice(0, -5), path: `${d}/${f}`}))).map(p => ({...p, html: readFileSync(join(ROOT, p.path), 'utf8')}));
for (const n of only) if (!pages.some(p => p.id === n)) throw new Error('no such page: ' + n);
for (const p of pages) {
    const bare = p.html.replace(/<script data-older.*<\/script>/, ''), kind = kindOf(p.id, bare), has = p.html.includes('<script data-older');
    if (kind === null || LATER.has(p.id) && !has) { ok(!has, `${p.path} has the line and nothing that needs it`); continue; }
    if (!has || !p.html.includes(LINE(kind))) { ok(false, `${p.path} needs this line right after its viewport tag: ${LINE(kind)}`); continue; }
    ok(p.html.search(/<script(?! data-older)/) > p.html.indexOf('<script data-older'), `${p.path}: another script stands before the line`);
    p.kind = kind;
    if (kind !== 'regex') continue;
    for (const [, attrs, code] of old.older.rewritePage(p.html).matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)) if (LOOK.test(code) && !/application\//.test(attrs))
        try { new vm.Script(code.replace(/\(\?<([=!])/g, '(?<*')); } catch (e) { ok(false, `${p.path}: a lookbehind is left in a /…/, or the rewritten script cannot be read: ${e.message} ${String(e.stack).split('\n')[1].slice(0, 160)}`); }     // `(?<*` harms no string and no literal but one that was left
}

/* ---------- 4 to 6: in Chromium ---------- */
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm'};
const server = createServer((q, r) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(ROOT, path);
    if (path === '/bare') return r.writeHead(200, {'content-type': 'text/html'}).end('<body>');
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
async function open(path, aged) {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 850}, serviceWorkers: 'block'}), page = await ctx.newPage();
    page.errors = []; page.asked = false;
    page.on('pageerror', e => page.errors.push(e.message)); page.on('request', r => { if (r.url().endsWith('/older.js')) page.asked = true; });
    await ctx.route(u => /^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1', r => r.abort());
    if (aged) await page.addInitScript(forget);
    await page.goto(base + path, {waitUntil: 'load', timeout: 30000}); await page.waitForTimeout(900);
    return page;
}
{
    const page = await open('bare');
    const far = await page.evaluate(async src => {
        const shapes = [[20, 20, 100, 60, 12], [20, 20, 100, 60], [20, 20, 100, 60, 0], [20, 20, 100, 60, [5]], [20, 20, 100, 60, [5, 25]], [20, 20, 100, 60, [5, 25, 40]], [20, 20, 100, 60, [30, 0, 8, 18]], [120, 20, -100, 60, [30, 0, 8, 18]], [20, 80, 100, -60, [30, 0, 8, 18]],
            [120, 80, -100, -60, [30, 0, 8, 18]], [20, 20, 100, 60, 500], [20, 20, 100, 60, [90, 10, 90, 10]], [20, 20, 100, 60, {x: 40, y: 10}], [20, 20, 100, 60, [{x: 40, y: 10}, 5, new DOMPoint(3, 25)]], [20, 20, 0, 60, 9], [20, 20, 100, NaN, 9]];
        const draw = (way, a) => {
            const c = document.createElement('canvas'), g = c.getContext('2d', {willReadFrequently: true}); c.width = 160; c.height = 110; g.lineWidth = 3; g.fillStyle = '#48c'; g.beginPath();
            if (way === 'path') { const p = new Path2D(); p.roundRect(...a); g.fill(p); g.stroke(p); } else { g.moveTo(4, 4); g.lineTo(9, 9); g.roundRect(...a); g.lineTo(150, 100); g.fill(); g.stroke(); }
            return g.getImageData(0, 0, 160, 110).data;
        };
        const run = () => shapes.flatMap(a => [draw('ctx', a), draw('path', a)]), refuse = () => [[[]], [[1, 2, 3, 4, 5]], [-1]].map(([r]) => { try { new Path2D().roundRect(0, 0, 9, 9, r); return 'took it'; } catch (e) { return e.name; } }).join();
        const want = run(), said = refuse(), native = Path2D.prototype.roundRect;
        for (const C of [CanvasRenderingContext2D, Path2D]) delete C.prototype.roundRect;
        await new Promise(go => document.body.append(Object.assign(document.createElement('script'), {src, onload: go})));
        if (Path2D.prototype.roundRect === native) return ['not replaced'];
        const got = run(), out = [];
        want.forEach((w, i) => { let n = 0; for (let k = 3; k < w.length; k += 4) if (Math.abs(w[k] - got[i][k]) > 40) n++; if (n > 2) out.push(`${JSON.stringify(shapes[i >> 1])} ${i % 2 ? 'Path2D' : 'ctx'}: ${n} pixels`); });
        if (refuse() !== said) out.push(`refuses ${refuse()}, not ${said}`);
        return out;
    }, base + 'older.js');
    ok(!far.length, 'roundRect draws something else: ' + far.join('; '));
    await page.context().close();
}
const NEEDS_WEBGL = /WebGL/i, todo = pages.filter(p => p.kind !== undefined && p.kind !== 'modules' && (!only.length || only.includes(p.id)));
const total = todo.length, words = page => page.evaluate(() => document.body.innerText.replace(/[\d:.,]+/g, '#').split(/\s+/).filter(Boolean));
await Promise.all([0, 1, 2, 3].map(async () => {
    for (let p; p = todo.shift();) try {
        const now = await open(p.path), then = await open(p.path, true);
        ok(!now.asked, `${p.path}: a browser that has everything asks for older.js`);
        ok(then.asked, `${p.path}: an old browser does not get older.js`);
        const new1 = then.errors.filter(e => !now.errors.includes(e) && !NEEDS_WEBGL.test(e));
        ok(!new1.length, `${p.path}: in an old browser ${new1.join(' | ').slice(0, 300)}`);
        ok(await then.evaluate(() => !document.querySelector('plaintext') && document.compatMode === 'CSS1Compat' && !!document.querySelector('meta[name=viewport]') && document.documentElement.lang) === await now.evaluate(() => document.documentElement.lang), `${p.path}: the page was not written again as it was`);
        if (p.kind === 'regex') { const a = await words(now), b = await words(then), n = a.filter(w => !b.includes(w)).length; ok(n <= a.length * .03, `${p.path}: ${n} of ${a.length} words are missing in an old browser: ${a.filter(w => !b.includes(w)).slice(0, 12).join(' ')}`); }
        await now.context().close(); await then.context().close();
    } catch (e) { ok(false, `${p.path}: ${e.message.split('\n')[0]}`); }
}));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : `older.js holds, ${total} pages opened`);
process.exit(failed ? 1 : 0);
