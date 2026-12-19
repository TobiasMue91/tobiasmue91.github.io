#!/usr/bin/env node
// Test suite for tools/url_encoder.html (URL Encoder / Decoder).
//
// Runs the page's DOM-free <script id="core"> block in Node. A URL encoder promises that each of its four
// encode modes writes exactly what the standard it names writes: ECMAScript encodeURIComponent, encodeURI
// (except that a valid %XX already in the text is kept, never double-encoded), the WHATWG
// application/x-www-form-urlencoded serializer (checked against Node's URLSearchParams) and the RFC 3986
// unreserved set. Decoding must match decodeURIComponent wherever that succeeds, and where it throws, must
// match the WHATWG percent-decode + UTF-8 decode (checked against TextDecoder) and say where each problem is;
// by default, escapes that are not UTF-8 stay as written rather than turning into U+FFFD, so nothing is lost.
// No browser, no server.
//
//   node test/url_encoder.mjs                 # everything
//   node test/url_encoder.mjs encode decode   # named suites only
//
// Suites: vectors, encode, decode, problems, detect, breakdown, edges.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'url_encoder.html');
const ALL = ['vectors', 'encode', 'decode', 'problems', 'detect', 'breakdown', 'edges'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const enc = (s, m, o) => C.encode(s, m, o).text;
const dec = (s, o) => C.decode(s, o).text;

let seed = 11; const rnd = () => (seed = seed * 1103515245 + 12345 >>> 0) / 4294967296;
function randomText(len) {
  const pools = [[0x20, 0x7e], [0x00, 0x1f], [0xa0, 0x2ff], [0x400, 0x4ff], [0x4e00, 0x4fff], [0x1f300, 0x1f64f], [0xe000, 0xe0ff]];
  let s = '';
  for (let i = 0; i < len; i++) { const [a, b] = pools[Math.floor(rnd() * (rnd() < 0.6 ? 1 : pools.length))]; s += String.fromCodePoint(a + Math.floor(rnd() * (b - a + 1))); }
  return s;
}
// The WHATWG form serializer, as Node implements it, for one value.
const formRef = s => new URLSearchParams({x: s}).toString().slice(2);

if (suites.includes('vectors')) {
  section('vectors');
  // Hand-checked against RFC 3986 §2.1 / §2.5 (UTF-8, uppercase hex) and the WHATWG URL standard.
  eq(enc('hello world', 'component'), 'hello%20world', 'space in a query value');
  eq(enc('hello world', 'form'), 'hello+world', 'space in form data');
  eq(enc('a+b=c&d=e/f?g#h', 'component'), 'a%2Bb%3Dc%26d%3De%2Ff%3Fg%23h', 'reserved characters in a value');
  eq(enc('a+b=c&d=e/f?g#h', 'uri'), 'a+b=c&d=e/f?g#h', 'reserved characters kept in a whole URL');
  eq(enc('Grüße, 世界 🙂', 'component'), 'Gr%C3%BC%C3%9Fe%2C%20%E4%B8%96%E7%95%8C%20%F0%9F%99%82', 'UTF-8 2-, 3- and 4-byte');
  eq(enc('Grüße, 世界 🙂', 'form'), 'Gr%C3%BC%C3%9Fe%2C+%E4%B8%96%E7%95%8C+%F0%9F%99%82', 'UTF-8 in form data');
  eq(enc('Grüße, 世界 🙂', 'uri'), 'Gr%C3%BC%C3%9Fe,%20%E4%B8%96%E7%95%8C%20%F0%9F%99%82', 'comma kept in a whole URL');
  eq(enc("~!*'()-._", 'component'), "~!*'()-._", 'encodeURIComponent keeps its marks');
  eq(enc("~!*'()-._", 'form'), "%7E%21*%27%28%29-._", 'form keeps only * - . _');
  eq(enc("~!*'()-._", 'rfc3986'), "~%21%2A%27%28%29-._", 'RFC 3986 keeps only - . _ ~');
  eq(enc('https://example.com/path with space/?q=1&r=a b#frag', 'uri'), 'https://example.com/path%20with%20space/?q=1&r=a%20b#frag', 'whole URL with spaces');
  eq(enc('https://example.com/path with space/?q=1&r=a b#frag', 'component'), 'https%3A%2F%2Fexample.com%2Fpath%20with%20space%2F%3Fq%3D1%26r%3Da%20b%23frag', 'URL as a value');
  eq(enc('é', 'component'), '%C3%A9', 'precomposed é');
  eq(enc('e\u0301', 'component'), 'e%CC%81', 'decomposed é is not normalised');
  eq(enc('€', 'rfc3986'), '%E2%82%AC', 'euro sign');
  eq(enc('\u00A0', 'component'), '%C2%A0', 'no-break space is not a space');
  eq(enc('%', 'component'), '%25', 'percent sign');
  eq(enc('[::1]', 'uri'), '%5B::1%5D', 'brackets escaped like encodeURI');
  eq(dec('%E2%9C%93%20ok'), '✓ ok', 'decode check mark');
  eq(dec('a+b%2Bc'), 'a b+c', 'plus as space, %2B as plus');
  eq(dec('a+b%2Bc', {plus: false}), 'a+b+c', 'plus left alone');
  eq(dec('caf%c3%a9'), 'café', 'lowercase hex');
  eq(dec('%F0%9F%98%80'), '😀', '4-byte sequence');
  eq(dec('Grüße%20x'), 'Grüße x', 'literal non-ASCII passes through');
}

if (suites.includes('encode')) {
  section('encode');
  let bad = {component: 0, uri: 0, form: 0, rfc3986: 0, round: 0};
  for (let n = 0; n < 2000; n++) {
    const s = randomText(Math.floor(rnd() * 40));
    if (enc(s, 'component') !== encodeURIComponent(s)) bad.component++;
    if (enc(s.replace(/%/g, ''), 'uri') !== encodeURI(s.replace(/%/g, ''))) bad.uri++;
    if (enc(s, 'form') !== formRef(s)) bad.form++;
    const r = enc(s, 'rfc3986');
    if (r !== encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())) bad.rfc3986++;
    if (!/^[A-Za-z0-9\-._~%]*$/.test(r)) bad.rfc3986++;
    for (const m of C.MODES) if (dec(enc(s, m), {plus: m === 'form'}) !== s && m !== 'uri') bad.round++;
  }
  for (const k in bad) eq(bad[k], 0, `2000 random strings: ${k}`);
  // every ASCII character, one at a time
  for (let c = 0; c < 128; c++) {
    const s = String.fromCharCode(c);
    if (enc(s, 'component') !== encodeURIComponent(s)) eq(enc(s, 'component'), encodeURIComponent(s), `component ${c}`);
    if (c !== 37 && enc(s, 'uri') !== encodeURI(s)) eq(enc(s, 'uri'), encodeURI(s), `uri ${c}`);
    if (enc(s, 'form') !== formRef(s)) eq(enc(s, 'form'), formRef(s), `form ${c}`);
  }
  passes++;
  // whole-URL mode keeps escapes that are already there, and only valid ones
  eq(enc('https://x.test/a%20b c?q=%E2%9C%93&p=100%', 'uri'), 'https://x.test/a%20b%20c?q=%E2%9C%93&p=100%25', 'whole URL: keep %XX, escape a bare %');
  eq(C.encode('a%20b%zz', 'uri').kept, 1, 'kept count');
  eq(enc('a%20b', 'component'), 'a%2520b', 'query value mode does encode % (it is data)');
  // counts
  eq(C.encode('hello world', 'form').escapes, 1, 'form: + counts as a sequence');
  eq(C.encode('Grüße, 世界 🙂', 'component').escapes, 17, 'escape count');
  eq(C.encode('abc', 'component').escapes, 0, 'nothing to encode');
  // line by line
  eq(enc('a b\nc&d\r\ne', 'component', {lines: true}), 'a%20b\nc%26d\r\ne', 'each line on its own keeps line breaks');
  eq(enc('a\nb', 'component'), 'a%0Ab', 'by default a line break is %0A');
  eq(enc('a\nb', 'form', {lines: true}), 'a\nb', 'lines in form mode');
}

if (suites.includes('decode')) {
  section('decode');
  let bad = 0, badPlus = 0;
  for (let n = 0; n < 2000; n++) {
    const s = randomText(Math.floor(rnd() * 40));
    const e = encodeURIComponent(s);
    if (dec(e) !== decodeURIComponent(e)) bad++;
    const f = formRef(s);
    if (dec(f) !== new URLSearchParams('x=' + f).get('x')) badPlus++;
  }
  eq(bad, 0, '2000 random strings agree with decodeURIComponent');
  eq(badPlus, 0, '2000 random form values agree with URLSearchParams');
  // random bytes: our decoder against TextDecoder (WHATWG UTF-8, replacement mode)
  let badBytes = 0;
  const td = new TextDecoder('utf-8');
  for (let n = 0; n < 3000; n++) {
    const len = Math.floor(rnd() * 12), bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = rnd() < 0.5 ? 0x80 + Math.floor(rnd() * 0x80) : Math.floor(rnd() * 256);
    const s = Array.from(bytes, b => '%' + b.toString(16).padStart(2, '0')).join('');
    if (dec(s, {plus: false, bad: 'replace'}) !== td.decode(bytes)) { if (!badBytes) console.log('   first mismatch', s); badBytes++; }
  }
  eq(badBytes, 0, '3000 random byte strings agree with TextDecoder');
  eq(C.decode('%E2%9C%93%20ok').escapes, 4, 'escape count');
  eq(C.decode('a+b+c').plus, 2, 'plus count');
  // decode marks: which output came from escapes
  eq(C.decode('a%20b+c', {marks: true}).marks, [[1, 2, 'd'], [3, 4, 'p']], 'marks for escape and plus');
  eq(C.decode('%C3%A9%C3%A9', {marks: true}).marks, [[0, 2, 'd']], 'adjacent decoded runs merge');
  // keeping a link the same link: escapes of & = ? # + % stay as written
  const L = 'https://n.test/click?u=https%3A%2F%2Fs.test%2Fsale%3Fcode%3DWINTER%2520DEAL%26ref%3Dmail&q=caf%C3%A9+x&id=88';
  const k = C.decode(L, {keep: '#&+=?%'});
  eq(k.text, 'https://n.test/click?u=https://s.test/sale%3Fcode%3DWINTER%2520DEAL%26ref%3Dmail&q=café x&id=88', 'keep set: link structure survives');
  eq(k.kept, 5, 'kept count');
  eq(C.breakdown(k.text).params.map(p => p[0]), ['u', 'q', 'id'], 'the kept result parses to the same parameters');
  eq(C.decode('a%2bb%2Bc', {keep: '+'}).text, 'a%2bb%2Bc', 'kept escapes keep their case');
  eq(C.decode('50%25%20off%2520', {keep: '%'}).text, '50% off%2520', '%25 kept only where it would form a new escape');
}

if (suites.includes('problems')) {
  section('problems');
  const P = s => C.decode(s).problems.map(p => [p.at, p.kind, p.src]);
  eq(dec('100%'), '100%', 'a trailing % is kept');
  eq(P('100%'), [[3, 'escape', '%']], 'trailing % reported at its position');
  eq(dec('%zz'), '%zz', '%zz kept as written');
  eq(P('%zz'), [[0, 'escape', '%zz']], '%zz reported');
  eq(dec('50%-off'), '50%-off', '%- kept');
  eq(dec('%E0%A4%A'), '%E0%A4%A', 'cut-off sequence and bad escape: everything kept as written');
  eq(dec('%E0%A4%A', {bad: 'replace'}), '\uFFFD%A', 'replace mode: one U+FFFD, then the bad escape');
  eq(P('%E0%A4%A'), [[0, 'utf8', '%E0%A4'], [6, 'escape', '%A']], 'both problems with positions');
  eq(dec('%C3'), '%C3', 'lone lead byte kept');
  eq(dec('%C3x'), '%C3x', 'lead byte followed by a plain character');
  eq(dec('%C3', {bad: 'replace'}), '\uFFFD', 'lone lead byte, replace mode');
  eq(dec('%E9t%E9'), '%E9t%E9', 'Latin-1 text is not UTF-8: kept');
  eq(dec('M%FCnchen%20%E9t%E9', {charset: 'latin1'}), 'München été', 'read as Latin-1 (fallback for bytes that are not UTF-8)');
  eq(dec('%80%9F%A0%FF', {charset: 'latin1'}), '\u20AC\u0178\u00A0\u00FF', 'Windows-1252 in 0x80-0x9F, ISO-8859-1 above');
  eq(dec('a%C3%A9+b', {charset: 'latin1'}), 'aé b', 'Latin-1 fallback leaves valid UTF-8 alone');
  eq(dec('Gr%C3%BC%C3%9Fe+M%FCnchen', {charset: 'latin1'}), 'Grüße München', 'mixed: UTF-8 and one stray Latin-1 byte both right');
  eq(C.decode('Gr%C3%BC%C3%9Fe+M%FCnchen', {charset: 'latin1'}).latin, 1, 'stray byte count');
  eq(C.decode('M%FCnchen', {charset: 'latin1'}).problemCount, 0, 'no problems left after the fallback');
  eq(dec('%C3%28', {charset: 'latin1'}), 'Ã(', 'broken sequence: its bytes as Latin-1, then the rest');
  eq(dec('q=Gr%C3%BC%C3%9Fe&city=M%FCnchen'), 'q=Grüße&city=M%FCnchen', 'mixed: the good part decodes, the bad byte stays');
  eq(P('%E9t%E9').map(p => p[0]), [0, 4], 'Latin-1 problem positions');
  eq(dec('%ED%A0%80', {bad: 'replace'}), '\uFFFD\uFFFD\uFFFD', 'encoded surrogate is invalid UTF-8 (as TextDecoder)');
  eq(dec('%ED%A0%80'), '%ED%A0%80', 'encoded surrogate kept as written');
  eq(dec('%C0%AF', {bad: 'replace'}), '\uFFFD\uFFFD', 'overlong encoding rejected');
  eq(dec('%F4%90%80%80', {bad: 'replace'}), '\uFFFD\uFFFD\uFFFD\uFFFD', 'beyond U+10FFFF rejected');
  eq(dec('%F0%9F%98'), '%F0%9F%98', 'emoji cut off mid-sequence kept');
  eq(C.decode('%zz'.repeat(500)).problemCount, 500, 'problem count beyond the list limit');
  eq(C.decode('%zz'.repeat(500)).problems.length, 200, 'problem list capped at 200');
  const lone = C.encode('a\uD800b', 'component');
  eq([lone.text, lone.lone], ['a%EF%BF%BDb', 1], 'unpaired surrogate encodes as U+FFFD instead of throwing');
  eq(enc('\uDC00\uD83D', 'form'), '%EF%BF%BD%EF%BF%BD', 'reversed surrogates');
}

if (suites.includes('detect')) {
  section('detect');
  eq(C.detect('hello world'), 'encode', 'plain text');
  eq(C.detect('https://example.com/a b'), 'encode', 'URL with a space');
  eq(C.detect('hello%20world'), 'decode', 'has an escape');
  eq(C.detect('q=caf%C3%A9+cr%C3%A8me'), 'decode', 'form data');
  eq(C.detect('100% sure'), 'encode', 'a percent sign in prose');
  eq(C.detect('50%25 off'), 'decode', 'an escaped percent sign');
  eq(C.detect('Price: 10%E9'), 'encode', 'escape-like but not UTF-8');
  eq(C.detect('q=Gr%C3%BC%C3%9Fe&city=M%FCnchen'), 'decode', 'mostly UTF-8 with one Latin-1 byte is still encoded');
  eq(C.detect('  addr=Stra%DFe+des+17.+Juni+%2C+Berlin  '), 'decode', 'short Latin-1 form data with stray outer spaces');
  eq(C.detect('caf%E9'), 'decode', 'one Latin-1 escape, no spaces');
  eq(C.detect(''), 'encode', 'empty');
  eq(C.looksTwice('a%2520b'), true, 'twice-encoded space');
  eq(C.looksTwice('a%20b'), false, 'once-encoded');
  eq(dec(dec('https%253A%252F%252Fx.test')), 'https://x.test', 'two decodes undo two encodes');
}

if (suites.includes('breakdown')) {
  section('breakdown');
  const b = C.breakdown('https://shop.example.com/search?q=caf%C3%A9+cr%C3%A8me&sort=price%3Aasc&next=https%3A%2F%2Fexample.org%2Fdone%3Fid%3D42%26lang%3Dde');
  eq([b.scheme, b.host, b.port, b.path], ['https', 'shop.example.com', '', '/search'], 'scheme, host, path');
  eq(b.params, [['q', 'café crème'], ['sort', 'price:asc'], ['next', 'https://example.org/done?id=42&lang=de']], 'params decoded one by one');
  eq(b.fragment, null, 'no fragment');
  const c = C.breakdown('  http://u%40x:pw@[::1]:8080/a%2Fb/c?flag&e=&x=1#sec%20two ');
  eq([c.user, c.host, c.port, c.path, c.fragment], ['u@x:pw', '[::1]', '8080', '/a/b/c', 'sec two'], 'userinfo, IPv6 host, port, fragment');
  eq(c.params, [['flag', null], ['e', ''], ['x', '1']], 'flag without value and empty value');
  eq(C.breakdown('a=1&b=two+words').params, [['a', '1'], ['b', 'two words']], 'bare query string');
  eq(C.breakdown('?x=%2B').params, [['x', '+']], 'query starting with ?');
  eq(C.breakdown('just some text'), null, 'prose is not a link');
  eq(C.breakdown('a=b'), null, 'a single a=b is not a query string');
  eq(C.breakdown('https://a.test/x\nhttps://b.test'), null, 'several lines are not one link');
  eq(new URLSearchParams('a=1&a=2&b=%20').toString(), 'a=1&a=2&b=+', 'sanity: Node URLSearchParams');
  eq(C.breakdown('https://a.test/?a=1&a=2').params, [['a', '1'], ['a', '2']], 'repeated keys kept in order');
  eq(C.breakdown('https://a.test/?c=M%FCnchen', {charset: 'latin1'}).params, [['c', 'München']], 'Latin-1 values');
  const inner = C.breakdown('https://n.test/click?u=https%3A%2F%2Fshop.test%2Fsale%3Fcode%3DWINTER%2520DEAL%26ref%3Dmail&id=88');
  eq(inner.params[0], ['u', 'https://shop.test/sale?code=WINTER%20DEAL&ref=mail'], 'nested link decoded once');
  eq(C.breakdown(inner.params[0][1]).params, [['code', 'WINTER DEAL'], ['ref', 'mail']], 'its own parameters decode the rest');
}

if (suites.includes('edges')) {
  section('edges');
  eq(enc('', 'component'), '', 'empty encode');
  eq(dec(''), '', 'empty decode');
  eq(enc('   ', 'component'), '%20%20%20', 'spaces only');
  eq(enc('   ', 'form'), '+++', 'spaces only, form');
  eq(enc('\t', 'component'), '%09', 'tab');
  eq(dec('%00'), '\u0000', 'NUL decodes');
  eq(C.utf8Length('aé€😀'), 10, 'UTF-8 length');
  eq(C.utf8Length('\uD800'), 3, 'UTF-8 length of an unpaired surrogate (as U+FFFD)');
  const big = randomText(300000);
  let t = Date.now(); const e = C.encode(big, 'component').text; const te = Date.now() - t;
  check(e === encodeURIComponent(big), '300k characters encode correctly');
  t = Date.now(); const d = C.decode(e).text; const tdc = Date.now() - t;
  check(d === big, '300k characters round-trip');
  check(te < 3000 && tdc < 3000, `300k characters in ${te} + ${tdc} ms`);
  let ticks = 0; C.encode('x'.repeat(300000), 'component', {onProgress: () => ticks++});
  check(ticks >= 3, `progress reported (${ticks} ticks)`);
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
