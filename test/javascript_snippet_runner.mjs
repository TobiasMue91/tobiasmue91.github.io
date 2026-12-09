#!/usr/bin/env node
// Test suite for tools/javascript_snippet_runner.html (JavaScript Snippet Runner).
//
// The runner promises that what it prints is what Node prints: values are formatted by a port
// of Node's util.inspect / util.format / console.table that lives in the page's DOM-free
// <script id="core"> block, and this suite holds that port against the real thing. Node itself
// is the reference: every expected value is computed by util.inspect, util.format or a Console
// at test time, never copied from the page. It also promises that errors land on the line the
// person wrote (not the runner's wrapper), that the last expression's value is shown only when
// that is certain, and that an endless loop is stopped instead of freezing the tab.
//
//   node test/javascript_snippet_runner.mjs                 # everything (page needs Chromium)
//   node test/javascript_snippet_runner.mjs inspect format  # named suites only
//
// Suites (no browser): inspect, fuzz, format, table, tokens, lastexpr, brackets, indent, stack.
// Suite page drives the real page in headless Chromium (require('playwright')) over a tiny
// built-in static server: live run, async logs, top-level await, error lines, syntax errors
// mid-edit, the endless-loop watchdog, promise states, share links and saved code.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import {Console} from 'console';
import {Writable} from 'stream';
import http from 'http';
import util from 'util';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PAGE = join(ROOT, 'tools', 'javascript_snippet_runner.html');
const ALL = ['inspect', 'fuzz', 'format', 'table', 'tokens', 'lastexpr', 'brackets', 'indent', 'stack', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(got === want, what, `got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
// The core runs in this realm (not a vm context) so values built here keep their prototypes.
const J = new Function('module', src + '\nreturn module.exports;')({exports: {}});

if (suites.includes('inspect')) {
  section('inspect: same text as util.inspect');
  class Foo { constructor() { this.a = 1; } }
  class ValidationError extends Error {}
  const err = (make, stack, extra) => { const e = make(); e.stack = stack; Object.assign(e, extra || {}); return e; };
  const circ = {name: 'c'}; circ.self = circ; circ.list = [circ];
  const inner = {}; inner.me = inner;
  const cases = {
    'number': 1, '-0': -0, 'NaN': NaN, 'bigint': 10n, 'string': 'hi', "string with '": "it's",
    'string with \' and "': `it's "x"`, 'string with all quotes': 'a\'b"c`d', 'control chars': 'a\nb\t\x01\x7f',
    'lone surrogate': '\ud83d', 'emoji': 'ü€😀', 'symbol': Symbol('s'), 'bare symbol': Symbol(), 'undefined': undefined,
    'null': null, 'boolean': true,
    'nested object': {a: 1, b: [1, 2, {c: 3}]}, 'beyond depth 2': {a: {b: {c: {d: 1}}}},
    'keys needing quotes': {'a-b': 1, $x: 2, _ok: 3, 2: 4, 'ü': 5, [Symbol('k')]: 6},
    'array': [1, 'two', null, undefined], 'holes': [1, , 3, , , 6], 'Array(5)': Array(5),
    '120 items': Array.from({length: 120}, (_, i) => i), 'grouped numbers': Array.from({length: 26}, (_, i) => i * 37),
    'strings that do not group': ['apple', 'banana', 'cherry', 'date', 'elderberry', 'fig', 'grape', 'honeydew'],
    'array with extra key': Object.assign([1, 2], {foo: 'x'}),
    'function': function foo() {}, 'anonymous function': (() => function () {})(), 'arrow': () => 1,
    'async function': async function af() {}, 'generator': function* g() {}, 'async generator': async function* ag() {},
    'class': class A {}, 'class extends': class B extends Array {}, 'function with props': Object.assign(function f() {}, {a: 1}),
    'Map': new Map([['a', 1], [{k: 1}, [1, 2]]]), 'Set': new Set([1, 'x', {y: 2}]), 'empty Map': new Map(), 'empty Set': new Set(),
    'Date': new Date(0), 'Invalid Date': new Date('x'), 'RegExp': /ab+c/gi,
    'class instance': new Foo(), 'empty class instance': new (class Bar {})(),
    'null prototype': Object.assign(Object.create(null), {a: 1}), 'empty null prototype': Object.create(null),
    'getters and setters': Object.defineProperties({}, {g: {get() { return 1; }, enumerable: true}, s: {set(v) {}, enumerable: true}, gs: {get() {}, set(v) {}, enumerable: true}}),
    'boxed primitives': [new Number(3), new String('ab'), new Boolean(false), Object(5n), Object(Symbol('q'))],
    'Uint8Array': new Uint8Array([1, 2, 3]), 'Float64Array': new Float64Array([1.5, -0]), 'BigInt64Array': new BigInt64Array([1n]),
    'ArrayBuffer': new Uint8Array([1, 255, 16]).buffer, 'WeakMap': new WeakMap(), 'WeakSet': new WeakSet(),
    'toStringTag': {[Symbol.toStringTag]: 'Custom'}, 'toStringTag getter': new (class T { get [Symbol.toStringTag]() { return 'Zed'; } })(),
    'long values break lines': {aaaaaaaaaaaa: 'x'.repeat(30), bbbbbbbbbbbbbb: 'y'.repeat(30), cccccccccc: 'z'.repeat(30), d: [1, 2, 3]},
    'long multi-line string in array': ['line one is long enough\nline two is also long enough for splitting it all up i think so yes very much so ok'],
    'deep arrays': [[[[1]]]], 'array of objects': [{a: 1, b: 2}, {a: 3, b: 4}],
    'thirty keys': Object.fromEntries(Array.from({length: 30}, (_, i) => ['key' + i, i])), 'Array subclass': new (class MyArr extends Array {})(),
    'Error without frames': err(() => new Error('x'), 'Error: x'), 'TypeError': err(() => new TypeError('bad'), 'TypeError: bad'),
    'Error with code': err(() => new Error('x'), 'Error: x', {code: 'E1'}), 'Error subclass': err(() => new ValidationError('v'), 'Error: v'),
    'Error with frames': err(() => new Error('boom'), 'Error: boom\n    at f (snippet.js:2:9)'),
    'Error nested in object': {e: err(() => new Error('in'), 'Error: in\n    at x (snippet.js:1:1)')},
    'Error with cause': err(() => new Error('o', {cause: 'c'}), 'Error: o'),
    'arguments': (function () { return arguments; })(1, 'a'), '20000-char string': 'x'.repeat(20000),
    'right-aligned numbers': [100000, 2, 33, 4444, 5, 66, 7, 88888, 9, 10],
    'circular': circ, 'circular inside': {a: inner},
  };
  for (const [name, v] of Object.entries(cases)) eq(J.inspect(v), util.inspect(v), name);
  // Styled output must be the same text once the style markers are stripped.
  const sample = {a: 1, s: 'x', b: [1, 2, {c: 3}]};
  const styled = J.inspect(sample, {stylize: J.marker});
  eq(J.plain(styled), util.inspect(sample), 'stylize markers strip back to plain text');
  check(styled.includes('\u0001number\u00021\u0003') && styled.includes("\u0001string\u0002'"), 'numbers and strings are marked for colour');
  // Promise states come from the runner's probe; with none the promise reads as pending.
  eq(J.inspect(Promise.resolve(5), {promiseState: () => ({state: 'fulfilled', value: 5})}), util.inspect(Promise.resolve(5)), 'fulfilled promise');
  const rej = Promise.reject(new Error('r')); rej.catch(() => {});
  const rejErr = err(() => new Error('r'), 'Error: r');
  eq(J.inspect(rej, {promiseState: () => ({state: 'rejected', value: rejErr})}), 'Promise { <rejected> [Error: r] }', 'rejected promise');
  eq(J.inspect(new Promise(() => {})), util.inspect(new Promise(() => {})), 'pending promise');
}

if (suites.includes('fuzz')) {
  section('fuzz: 3000 random nested values against util.inspect');
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const words = ['a', 'bb', 'hello', 'x y', 'long-key-name', 'ü', "it's", 'σ', '0', '12', 'a\nb'];
  const gen = d => {
    const k = r();
    if (d > 4 || k < 0.35) { const p = [() => Math.floor(r() * 1000) - 300, () => r() * 100, () => words[Math.floor(r() * words.length)], () => null, () => undefined, () => r() < 0.5, () => BigInt(Math.floor(r() * 1e6)), () => 's'.repeat(Math.floor(r() * 40))]; return p[Math.floor(r() * p.length)](); }
    if (k < 0.6) return Array.from({length: Math.floor(r() * (r() < 0.2 ? 40 : 8))}, () => gen(d + 1));
    if (k < 0.85) { const o = {}; const n = Math.floor(r() * 8); for (let i = 0; i < n; i++) o[words[Math.floor(r() * words.length)] + (r() < 0.3 ? i : '')] = gen(d + 1); return o; }
    if (k < 0.92) return new Map(Array.from({length: Math.floor(r() * 5)}, () => [gen(d + 2), gen(d + 1)]));
    return new Set(Array.from({length: Math.floor(r() * 6)}, () => gen(d + 1)));
  };
  let bad = 0, first = '';
  for (let i = 0; i < 3000; i++) { const v = gen(0), w = util.inspect(v), g = J.inspect(v); if (w !== g) { if (!bad) first = `\n${w}\n--- got ---\n${g}`; bad++; } }
  check(bad === 0, `${bad} of 3000 differ`, first);
}

if (suites.includes('format')) {
  section('format: console.log argument lists against util.format');
  const lists = [
    ['%s is %d years', 'Ann', 42.5], ['%i|%f|%j', '42.9px', '3.5e1', {a: [1]}], ['%s', {a: {b: 1}}], ['100%% done', 1],
    ['%s', null, 'extra', {x: 1}], ['a', 'b', 1, {c: 2}], [1, 'x', [1]], ['%d', '0x10'], ['%s', Symbol('z')], ['%s', 5n],
    ['%s', new Date(0)], ['%s', [1, [2, [3]]]], ['%%s %s'], ['trailing %'], ['%x', 1], ['%O', {a: {b: {c: {d: 1}}}}],
    ['%d', Symbol('n')], ['%i', 3.9], ['%f', 'abc'], ['no args'], [], ['%s'], ['%j', 'str'], ['a', '\n', 'b'], [{toString() { return 'custom'; }}],
    ['%s', {toString() { return 'custom'; }}],
  ];
  for (const l of lists) eq(J.formatArgs(l).text, util.format(...l), `format(${l.map(x => util.inspect(x)).join(', ')})`);
  const c = J.formatArgs(['%cRed%c plain %s', 'color: red', '', 'x']);
  eq(c.text, 'Red plain x', '%c is removed from the text');
  eq(JSON.stringify(c.css), JSON.stringify([{from: 0, to: 3, css: 'color: red'}]), '%c becomes a style run over the following text');
}

if (suites.includes('table')) {
  section('table: console.table against a Node Console');
  let buf = '';
  const con = new Console(new Writable({write(ch, e, cb) { buf += ch; cb(); }}));
  const cases = [
    [[{a: 1, b: 'x'}, {a: 2, c: [1, 2, 3, 4]}]], [[1, 'two', {a: 1}]], [{x: {v: 1}, y: {v: 2, w: 3}}],
    [new Map([['k', 1], ['j', {a: 1}]])], [new Set(['a', 2])], [[{a: 1, b: 2}, {a: 3}], ['a']],
    [[{name: 'Ada', langs: ['js', 'py', 'c', 'go']}]], [['日本', '😀x']], [[]], [{}],
  ];
  for (const cs of cases) {
    buf = ''; con.table(...cs);
    eq(J.tableText(J.tableData(cs[0], cs[1])), buf.trimEnd(), `table(${util.inspect(cs[0], {breakLength: Infinity})}${cs[1] ? ', ' + JSON.stringify(cs[1]) : ''})`);
  }
}

if (suites.includes('tokens')) {
  section('tokens: the highlighter and every analysis share one tokenizer');
  const kinds = s => J.tokenize(s).filter(t => t.type !== 'ws').map(t => t.type + ':' + s.slice(t.s, t.e));
  eq(kinds('a / b / c').join(' '), 'id:a punct:/ id:b punct:/ id:c', 'division after identifiers');
  eq(kinds('x = /a\\/b[/]/g.test(y)').slice(2, 3).join(), 'regex:/a\\/b[/]/g', 'regex with escaped slash and class');
  eq(kinds('return /re/').join(' '), 'kw:return regex:/re/', 'regex after return');
  eq(kinds('`a ${b + `c ${d}`} e`').join(' '), 'tpl:`a ${ id:b punct:+ tpl:`c ${ id:d tpl:}` tpl:} e`', 'nested template literals');
  eq(kinds('"a\\"b" \'c\'').join(' '), 'str:"a\\"b" str:\'c\'', 'strings with escapes');
  eq(kinds('0x1F 1_000 1.5e-3 10n .5').join(' '), 'num:0x1F num:1_000 num:1.5e-3 num:10n num:.5', 'number forms');
  eq(kinds('a?.b ?? c').join(' '), 'id:a punct:?. id:b punct:?? id:c', 'optional chaining');
  eq(kinds('obj.class').join(' '), 'id:obj punct:. id:class', 'a keyword after a dot is a property');
  eq(kinds('// c\n/* d */').join(' '), 'comment:// c comment:/* d */', 'comments');
  const big = 'const x = [1, "two", `t${3}`];\n'.repeat(20000);
  const t0 = performance.now(); J.tokenize(big); const ms = performance.now() - t0;
  check(ms < 1500, `600 kB tokenizes in ${ms.toFixed(0)} ms`);
  eq(J.tokenize('"unterminated').length, 1, 'an unterminated string is one token');
}

if (suites.includes('lastexpr')) {
  section('lastexpr: the last line\'s value is returned only when that is certain');
  const B = x => 'return __box(' + x + ')';
  const cases = [
    ['1+1', B('1+1')], ['const x=1\nx*2', 'const x=1\n' + B('x*2')], ['[3,1,10].sort()', B('[3,1,10].sort()')],
    ['foo()\n(bar)', B('foo()\n(bar)')], ['a\n-b', B('a\n-b')], ['let a=1;\nawait p\na', 'let a=1;\nawait p\n' + B('a')],
    ['function f(){}\nf', 'function f(){}\n' + B('f')], ['x = {a:1}\nfoo', 'x = {a:1}\n' + B('foo')], ['obj.a\n.b', B('obj.a\n.b')],
    ['x // trailing comment', B('x') + ' // trailing comment'], ['await fetch(u)', B('await fetch(u)')],
    ['typeof x', B('typeof x')], ['new Date(0)', B('new Date(0)')], ['for (;;) {}\nx', 'for (;;) {}\n' + B('x')],
    ['if (a) b', null], ['x=1\nif(x) y', null], ['while(x)\n y', null], ['label: x', null], ['const y = 2', null],
    ['{ a: 1 }', null], ['x = 1;\n', B('x = 1') + ';\n'], ['', null], ['// only a comment', null], ['a(\n', null],
    ['for (const v of xs)\n  v', null], ['do x()\nwhile (y)', null], ['console.log(1)', B('console.log(1)')],
    ['a, b /* c */', B('a, b') + ' /* c */'],
  ];
  for (const [inp, want] of cases) { const r = J.lastExpression(inp); eq(r ? r.code : null, want, JSON.stringify(inp)); }
}

if (suites.includes('brackets')) {
  section('brackets: syntax errors that the parser would blame on the runner\'s wrapper');
  const cases = [
    ['users.find(u => u.id === ', 1, "'(' here is never closed"], ['function f() {\n  return 1;\n', 1, "'{' here is never closed"],
    ['x = 1\n}\n', 2, 'nothing to close'], ['const s = "abc', 1, 'Unterminated string'], ['a = `x ${1}', 1, 'Unterminated template'],
    ['/* hi', 1, 'Unterminated comment'], ['a = [1,\n2,\n', 1, "'[' here is never closed"], ['x +\n\n', 1, 'Unexpected end of input'],
  ];
  for (const [inp, line, msg] of cases) { const r = J.bracketIssue(inp); check(r.line === line && r.msg.includes(msg), JSON.stringify(inp), JSON.stringify(r)); }
}

if (suites.includes('indent')) {
  section('indent: Fix indentation re-indents by bracket depth and leaves text alone');
  eq(J.reindent('if (a) {\n      b();\n  }'), 'if (a) {\n  b();\n}', 'the old Format flattened this; now it nests');
  eq(J.reindent('const o = {\na: [\n1,\n2\n],\n};'), 'const o = {\n  a: [\n    1,\n    2\n  ],\n};', 'objects and arrays');
  eq(J.reindent('const t = `\n   keep\n      me`;\nx'), 'const t = `\n   keep\n      me`;\nx', 'template literal lines are untouched');
  eq(J.reindent('s = "{"\ny'), 's = "{"\ny', 'a brace in a string opens nothing');
  eq(J.reindent('f(() => {\nreturn 1;\n});'), 'f(() => {\n    return 1;\n});', 'two openers on one line indent twice (by depth)');
  eq(J.reindent('  \n\t\n'), '\n\n', 'blank lines become empty');
}

if (suites.includes('stack')) {
  section('stack: frames map from the run\'s script to the person\'s own lines');
  const url = 'blob:http://x/abc', ins = {line: 0, col: 0, len: 0, firstCol: 31};
  const chrome = `Error: boom\n    at f (${url}:105:9)\n    at __snippet (${url}:103:7)\n    at ${url}:101:5\n    at __go (${url}:50:1)`;
  const fr = J.parseStack(chrome, url, 100, ins);
  eq(JSON.stringify(fr.map(f => [f.fn, f.line, f.col])), JSON.stringify([['f', 5, 9], ['', 3, 7]]), 'Chrome frames: runtime and wrapper frames dropped');
  const gecko = `f@${url}:105:9\n__snippet@${url}:103:7\n@${url}:101:5`;
  eq(JSON.stringify(J.parseStack(gecko, url, 100, ins).map(f => [f.fn, f.line, f.col])), JSON.stringify([['f', 5, 9], ['', 3, 7]]), 'Firefox frames');
  eq(JSON.stringify(J.parseStack(`at ${url}:101:40`, url, 100, ins)[0]), JSON.stringify({line: 1, col: 9, fn: ''}), 'line 1 columns lose the wrapper prefix');
  const ins2 = {line: 4, col: 1, len: 13, firstCol: 31};
  eq(J.parseStack(`at ${url}:104:18`, url, 100, ins2)[0].col, 5, 'columns after the inserted return shift back');
  const e = new Error('m'); e.stack = chrome;
  eq(J.nodeStack(e, url, 100, ins), 'Error: m\n    at f (snippet.js:5:9)\n    at snippet.js:3:7', 'Node-style stack text');
}

if (suites.includes('page')) {
  section('page: the real page in headless Chromium');
  let chromium;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { console.log('  SKIP  playwright is not installed'); }
  if (chromium) await pageSuite(chromium);
}

async function pageSuite(chromium) {
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
  const server = http.createServer((req, res) => {
    const path = join(ROOT, decodeURIComponent(req.url.split(/[?#]/)[0]));
    if (!path.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    try { const body = readFileSync(path); res.writeHead(200, {'content-type': types[extname(path)] || 'application/octet-stream'}); res.end(body); }
    catch (e) { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/tools/javascript_snippet_runner.html`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (!r.url().startsWith(`http://localhost:${server.address().port}/`) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) requests.push(r.url()); });
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.JSRunner && JSRunner.entries().some(e => e.level === 'result'), null, {timeout: 5000});
    const ex = await page.evaluate(() => JSRunner.text());
    check(ex.includes('Total: 67.49') && ex.includes('→ [ 1, 10, 2, 9 ]') && ex.includes('Top-level await works too'), 'the worked example runs on arrival', ex);

    const runCode = async (code, wait = 700) => {
      await page.evaluate(c => { const t = document.getElementById('code'); t.focus(); t.select(); document.execCommand('insertText', false, c); }, code);
      await page.waitForTimeout(wait);
      return page.evaluate(() => JSRunner.text());
    };
    eq(await runCode('console.log({a:1,b:[1,2,{c:3}]})'), '{ a: 1, b: [ 1, 2, { c: 3 } ] }', 'live run as you type, Node formatting');
    eq(await runCode('1+1'), '→ 2', 'a bare expression shows its value');
    eq(await runCode('const p = Promise.resolve(5); p.then(v => console.log(v)); p'), '5\n→ Promise { 5 }', 'async logs are captured (the old page lost them)');
    eq(await runCode('await new Promise(r => setTimeout(r, 100)); console.log("after")'), 'after', 'top-level await');
    eq(await runCode('console.log(Promise.resolve(42), new Promise(() => {}))'), 'Promise { 42 } Promise { <pending> }', 'promise states');
    eq(await runCode('const o = {}; o.self = o; console.log(o)'), '<ref *1> { self: [Circular *1] }', 'circular objects');
    eq(await runCode('console.log("<b>bold</b>")'), '<b>bold</b>', 'markup in strings is text');
    check(await page.evaluate(() => !document.querySelector('#out b')), 'no element was injected into the output');
    eq(await runCode('let x = 1\nconsole.log(x)'), '1', 'a fresh scope each run (first)');
    eq(await runCode('let x = 1\nconsole.log(x) '), '1', 'a fresh scope each run (no redeclaration error)');

    const thrown = await runCode('function area(r) {\n  return Math.PI * r ** 2;\n}\nfor (const s of [1, -3]) {\n  if (s < 0) throw new RangeError(`bad radius ${s}`);\n  console.log(area(s));\n}');
    eq(thrown, '3.141592653589793\nUncaught RangeError: bad radius -3\n    at snippet.js:5:20', 'runtime error: Node-style stack on the person\'s line');
    eq(await page.evaluate(() => JSRunner.marks().err), 5, 'the editor marks line 5');

    await runCode('console.log(1)\nconst a = [1, 2,\nconsole.log(a)', 900);
    const syn = await page.evaluate(() => ({m: JSRunner.marks(), status: document.getElementById('statusTxt').textContent, stale: document.getElementById('out').classList.contains('stale')}));
    check(syn.m.err === 2 && syn.m.pend && /Unfinished code · line 2/.test(syn.status) && syn.stale, 'while typing, unfinished code is pending (not an error) and the last run stays, faded', JSON.stringify(syn));
    await page.evaluate(() => JSRunner.run(true)); await page.waitForTimeout(500);
    const syn1 = await page.evaluate(() => ({m: JSRunner.marks(), status: document.getElementById('statusTxt').textContent}));
    check(!syn1.m.pend && /Syntax error · line 2/.test(syn1.status), 'a deliberate Run reports the syntax error', JSON.stringify(syn1));
    await runCode('users.find(u => u.id === ', 900);
    const syn2 = await page.evaluate(() => [...document.querySelectorAll('#out .row.pending')].map(r => r.textContent).join('|'));
    check(/never closed/.test(syn2) && !/line 2\b/.test(syn2), 'unfinished code blames the open bracket, not the runner\'s wrapper', syn2);
    await runCode('const x = 1;\nx +', 900);
    eq(await page.evaluate(() => JSRunner.marks().err), 2, 'an unfinished last line is blamed on that line');

    const t0 = Date.now();
    await runCode('while (true) {}', 3500);
    const loop = await page.evaluate(() => JSRunner.text());
    check(/Stopped after 3 s/.test(loop) && Date.now() - t0 < 6000, 'an endless loop is stopped and the tab stays responsive', loop);
    eq(await runCode('console.log("still alive")'), 'still alive', 'the next run works after a stop');

    const many = await runCode('for (let i = 0; i < 5000; i++) console.log(i)', 1500);
    check(many.split('\n').length <= 1501 && /Output paused after 1500 entries/.test(many), 'output is capped instead of flooding the page');
    eq(await runCode('for (let i = 0; i < 3; i++) console.log("same")'), 'same\nsame\nsame', 'repeats collapse on screen but copy in full');
    check(await page.evaluate(() => document.querySelector('#out .rep').textContent === '×3'), 'a repeat counter shows ×3');
    eq(await runCode('console.log(document.title)'), 'Uncaught ReferenceError: document is not defined\n    at snippet.js:1:13', 'no page in the worker');
    check(await page.evaluate(() => /no document, window or DOM/.test(document.getElementById('out').textContent)), 'and the output says why');
    eq(await runCode('console.table([{a: 1}, {a: 2, b: "x"}])'), '┌─────────┬───┬─────┐\n│ (index) │ a │ b   │\n├─────────┼───┼─────┤\n│ 0       │ 1 │     │\n│ 1       │ 2 │ \'x\' │\n└─────────┴───┴─────┘', 'console.table copies as Node prints it');
    check(await page.evaluate(() => document.querySelectorAll('#out table.ct td').length === 6), 'and shows as a table');
    eq(await runCode('console.count(); console.count(); console.assert(1 === 2, "nope"); console.group("G"); console.log("in"); console.groupEnd()'),
      'default: 1\ndefault: 2\n[error] Assertion failed: nope\nG\n  in', 'count, assert and group');
    eq(await runCode('setTimeout(() => { throw new Error("later") }, 50)', 600), '→ 1\nUncaught Error: later\n    at snippet.js:1:26', 'errors in timers are caught with their line');
    eq(await runCode('Promise.reject(new TypeError("nope"))', 600), '→ Promise {\n  <rejected> TypeError: nope\n      at snippet.js:1:16\n}\nUncaught (in promise) TypeError: nope\n    at snippet.js:1:16', 'a returned promise is shown as one, and its rejection reported as unhandled');
    eq(await runCode('fetch === undefined ? 0 : new Promise(() => {})', 600), '→ Promise { <pending> }', 'a pending promise as the last value');

    // Saved code and share links
    await runCode('console.log("saved " + 6 * 7)');
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForTimeout(900);
    eq(await page.evaluate(() => JSRunner.text()), 'saved 42', 'the code survives a reload (localStorage jsrunner_code)');
    const old = await browser.newContext();
    await old.addInitScript(() => { if (!sessionStorage.seeded) { localStorage.setItem('jsrunner_code', 'console.log("from the old page")'); sessionStorage.seeded = 1; } });
    const op = await old.newPage();
    await op.goto(url); await op.waitForTimeout(900);
    eq(await op.evaluate(() => JSRunner.text()), 'from the old page', 'code saved by the old page loads');
    await op.click('#shareBtn').catch(() => {});
    await op.waitForTimeout(400);
    const hash = await op.evaluate(() => location.hash);
    await old.close();
    check(/^#z=[A-Za-z0-9_-]+$/.test(hash), 'Link puts the compressed code in the hash', hash);
    const p2 = await ctx.newPage();
    await p2.evaluate(() => localStorage.setItem('jsrunner_code', 'console.log("other")')).catch(() => {});
    await p2.goto(url + hash); await p2.waitForTimeout(900);
    eq(await p2.evaluate(() => JSRunner.text()), 'from the old page', 'a shared link opens with its code');
    await p2.close();
    check(requests.length === 0, 'no request leaves the page\'s own origin', requests.join(', '));
    check(errors.length === 0, 'no console errors', errors.join(' | '));
  } finally {
    await browser.close();
    server.close();
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
