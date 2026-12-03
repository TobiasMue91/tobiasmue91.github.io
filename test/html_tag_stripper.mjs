#!/usr/bin/env node
// Test suite for tools/html_tag_stripper.html (HTML Tag Stripper - HTML to plain text).
//
// Runs the page's DOM-free <script id="core"> block in Node. An HTML-to-text tool promises three
// things: that it reads HTML the way a browser does (the HTML Standard's tokenizer, character
// references and tree building - so "a < b" survives and <p>a<p>b is two paragraphs), that its text
// is laid out the way a browser shows the page (the Standard's innerText algorithm: line breaks for
// blocks, two for paragraphs, tabs between table cells), and that it never chokes on what people
// paste (huge page sources, broken markup, escaped HTML, JSON strings).
//
//   node test/html_tag_stripper.mjs                    # everything, no browser needed
//   node test/html_tag_stripper.mjs entities layout    # named suites only
//   node test/html_tag_stripper.mjs --record           # re-record the innerText vectors from Chromium
//
// Suites: entities, parse, layout, innertext, options, sniff, contract, hostile.
//
// The innertext suite compares the core's 'innertext' profile with Chromium's own element.innerText,
// recorded into test/fixtures/html_tag_stripper.innertext.json. --record needs Playwright and
// Chromium; it rewrites the table and prints any case where the core and the browser disagree.

import {readFileSync, writeFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'html_tag_stripper.html');
const VECTORS = join(HERE, 'fixtures', 'html_tag_stripper.innertext.json');
const ALL = ['entities', 'parse', 'layout', 'innertext', 'options', 'sniff', 'contract', 'hostile'];
const args = process.argv.slice(2);
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(got === want, what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;
const T = (h, o) => C.convert(h, o).text;
const D = s => C.decodeEntities(s, false);
const DA = s => C.decodeEntities(s, true);

if (args.includes('--record')) {
  const require = createRequire(import.meta.url);
  let pw; try { pw = require('playwright'); } catch (e) { pw = require(join(process.execPath, '..', '..', 'lib', 'node_modules', 'playwright')); }
  const table = JSON.parse(readFileSync(VECTORS, 'utf8'));
  const b = await pw.chromium.launch(); const pg = await b.newPage();
  await pg.setContent('<!doctype html><html><body><div id=d></div></body></html>');
  for (const v of table.cases) {
    v.chromium = await pg.evaluate(h => { const d = document.getElementById('d'); d.innerHTML = h; return d.innerText; }, v.html);
    const got = T(v.html, {profile: 'innertext'});
    if (got !== v.chromium) console.log('differs', JSON.stringify(v.html), '\n  chromium', JSON.stringify(v.chromium), '\n  core    ', JSON.stringify(got), v.known ? '\n  known: ' + v.known : '');
  }
  table.recorded = 'Chromium ' + b.version();
  writeFileSync(VECTORS, JSON.stringify(table, null, 1) + '\n');
  await b.close();
  console.log(`recorded ${table.cases.length} cases with ${table.recorded}`);
  process.exit(0);
}

if (suites.includes('entities')) {
  section('entities');
  // HTML Standard, named character references (values from the spec's entities.json)
  const named = [['&amp;', '&'], ['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&apos;', "'"], ['&nbsp;', '\u00a0'],
    ['&copy;', '©'], ['&euro;', '€'], ['&hellip;', '…'], ['&mdash;', '—'], ['&rsquo;', '’'], ['&ldquo;', '“'],
    ['&NotEqualTilde;', '\u2242\u0338'], ['&fjlig;', 'fj'], ['&ThickSpace;', '\u205F\u200A'], ['&nvlt;', '<\u20D2'],
    ['&bne;', '=\u20E5'], ['&Afr;', '\u{1D504}'], ['&zwnj;', '\u200C'], ['&NewLine;', '\n'], ['&Tab;', '\t'],
    ['&CounterClockwiseContourIntegral;', '∳'], ['&DoubleLongLeftRightArrow;', '⟺'], ['&alefsym;', 'ℵ'], ['&AMP;', '&'],
    ['&dollar;', '$'], ['&verbar;', '|'], ['&semi;', ';'], ['&colon;', ':'], ['&lowbar;', '_']];
  for (const [i, o] of named) eq(D(i), o, `named ${i}`);
  // legacy names may omit the semicolon; the longest match wins and the rest stays text
  eq(D('&amp'), '&', 'legacy &amp without ;');
  eq(D('&ampx'), '&x', 'legacy prefix &ampx');
  eq(D('&notit;'), '¬it;', '&notit; is &not + "it;"');
  eq(D('&notin;'), '∉', '&notin; is its own entity');
  eq(D('&copy2024'), '©2024', 'legacy &copy before digits');
  eq(D('&copysr;'), '℗', '&copysr; beats legacy &copy');
  eq(D('&AElig'), 'Æ', 'legacy &AElig');
  eq(D('&bogus; & &; &#; &#x; &'), '&bogus; & &; &#; &#x; &', 'non-references stay as written');
  eq(D('&Amp;'), '&Amp;', 'names are case-sensitive');
  // in attribute values a legacy name followed by = or an alphanumeric is not decoded
  eq(DA('?a=1&copy=2'), '?a=1&copy=2', 'attribute: &copy= stays');
  eq(DA('?x&copyb'), '?x&copyb', 'attribute: &copyb stays');
  eq(DA('?x&copy;b'), '?x©b', 'attribute: &copy; decodes');
  eq(DA('a&amp;b'), 'a&b', 'attribute: &amp; decodes');
  eq(DA('&copy-'), '©-', 'attribute: &copy- decodes');
  // numeric references: HTML Standard, numeric character reference end state
  const numeric = [['&#65;', 'A'], ['&#x41;', 'A'], ['&#X41;', 'A'], ['&#65', 'A'], ['&#0065;', 'A'], ['&#x1F600;', '😀'],
    ['&#128512;', '😀'], ['&#0;', '\uFFFD'], ['&#x110000;', '\uFFFD'], ['&#xD800;', '\uFFFD'], ['&#xDFFF;', '\uFFFD'],
    ['&#128;', '€'], ['&#x80;', '€'], ['&#x81;', '\u0081'], ['&#150;', '–'], ['&#x9F;', 'Ÿ'], ['&#153;', '™'],
    ['&#99999999999999999999;', '\uFFFD'], ['&#x0000000041;', 'A'], ['&#10;', '\n'], ['&#xFFFE;', '\uFFFE'], ['&#x10FFFF;', '\u{10FFFF}']];
  for (const [i, o] of numeric) eq(D(i), o, `numeric ${i}`);
  eq(D('&#38;amp;'), '&amp;', 'one pass only (&#38;amp; is "&amp;")');
  eq(D('x&lt;&gt;y'), 'x<>y', 'adjacent references');
  // every name in the table resolves to something (the full 2,231-entry set is embedded)
  const names = (src.match(/var ENT_SRC = '([^']*)'/) || [])[1].split(',');
  eq(names.length, 2125, 'semicolon names in the table');
  eq((src.match(/var LEGACY_SRC = '([^']*)'/) || [])[1].split(' ').length, 106, 'legacy names in the table');
  check(names.every(p => D('&' + p.split(':')[0] + ';') !== '&' + p.split(':')[0] + ';'), 'every table name decodes');
}

if (suites.includes('parse')) {
  section('parse');
  eq(T('a < b and c > d'), 'a < b and c > d', 'a lone < is text');
  eq(T('5<6 and 1 <2'), '5<6 and 1 <2', '< before a digit or space is text');
  eq(T('x <? y ?> z'), 'x z', '<? … > is a bogus comment');
  eq(T('a <!x> b'), 'a b', '<!x> is a bogus comment');
  eq(T('a</ b>c'), 'ac', '</ followed by a space is a bogus comment');
  eq(T('a</>b'), 'ab', '</> is dropped');
  eq(T('<a title="x > y">link</a>'), 'link', '> inside a quoted attribute does not end the tag');
  eq(T("<p title='q\"'>z</p>"), 'z', 'quotes inside the other quote');
  eq(T('<div class="never closed>gone'), '', 'EOF inside a tag drops the tag');
  eq(T('text <b'), 'text', 'EOF in a tag name');
  eq(T('<DIV>Upper</DIV><Span>case</SPAN>'), 'Upper\ncase', 'tag names are case-insensitive');
  eq(T('<!-- a --> b <!-- c -- d --> e'), 'b e', 'comments');
  eq(T('x<!--->y<!-->z'), 'xyz', 'abrupt comment ends <!--> and <!--->');
  eq(T('x<!-- a --!> y'), 'x y', '--!> closes a comment');
  eq(T('x<!-- never closed'), 'x', 'unclosed comment runs to the end');
  eq(T('<!--[if mso]><p>Outlook</p><![endif]-->ok'), 'ok', 'conditional comments are comments');
  eq(T('<!DOCTYPE html><html><head><title>T</title></head><body><p>Body</p></body></html>'), 'Body', 'whole documents: head and title are not text');
  eq(T('<script>if (a < b) document.write("</div>")</script>after'), 'after', 'script is raw text up to </script>');
  eq(T('<script>x</scriptx>still</script>out'), 'out', '</scriptx> does not end a script');
  eq(T('<SCRIPT>a</SCRIPT >b'), 'b', 'case-insensitive raw text end');
  eq(T('<style>p::before{content:"<b>"}</style>ok'), 'ok', 'style is raw text');
  eq(T('<textarea><b>not bold</b> &amp;</textarea>'), '<b>not bold</b> &', 'textarea is RCDATA: tags are text, entities decode');
  eq(T('<title>a &amp; b</title>x'), 'x', 'title is hidden');
  eq(T('<xmp><b>raw</b></xmp>'), '<b>raw</b>', 'xmp is raw text');
  eq(T('<plaintext><b>raw</b></plaintext>'), '<b>raw</b></plaintext>', 'plaintext swallows the rest');
  eq(T('<p>a<p>b'), 'a\n\nb', 'a new <p> closes the open one');
  eq(T('<p>a<div>b</div>c'), 'a\n\nb\nc', 'a block closes an open <p>');
  eq(T('<ul><li>a<li>b</ul>'), '• a\n• b', '<li> closes the previous <li>');
  eq(T('<dl><dt>T<dd>D<dt>T2<dd>D2</dl>'), 'T\nD\nT2\nD2', 'dt/dd close each other');
  eq(T('<table><tr><td>a<td>b<tr><td>c<td>d</table>'), 'a\tb\nc\td', 'omitted cell and row end tags');
  eq(T('<table><td>a</td></table>'), 'a', 'a cell without a row gets one');
  eq(T('<td>orphan</td> cell'), 'orphan cell', 'cells outside a table are ignored');
  eq(T('<table>x<tr><td>a</td></tr></table>'), 'x\n\na', 'text in a table is moved before it (foster parenting)');
  eq(T('<b>1<p>2</b>3</p>'), '1\n\n23', 'misnested formatting keeps the paragraph together');
  eq(T('a</p>b'), 'a\n\nb', 'a stray </p> makes an empty paragraph');
  eq(T('<div>unclosed <b>bold'), 'unclosed bold', 'unclosed tags at EOF');
  eq(T('<div><span>a</div>b'), 'a\nb', '</div> closes through an open span');
  eq(T('<h1>x<h2>y</h1>z'), 'x\n\ny\n\nz', 'a heading closes an open heading');
  eq(T('<a href=x>one<a href=y>two</a>'), 'onetwo', 'a nested <a> closes the first');
  eq(T('<pre>\nfirst</pre>'), 'first', 'the newline right after <pre> is dropped');
  eq(T('<pre>\n\nsecond</pre>'), 'second', 'only one newline after <pre> is dropped (then trimmed)');
  eq(T('<svg><style>.a{}</style><text>chart</text></svg>visible'), 'visible', 'svg content is not text');
  eq(T('<svg><path d="M0"/></svg><p>after</p>'), 'after', 'self-closing tags in svg');
  eq(T('<svg><p>breaks out</svg>'), 'breaks out', 'an HTML tag breaks out of svg');
  eq(T('<math><mi>x</mi></math>y'), 'y', 'math content is not text');
  eq(T('p\u0000q'), 'pq', 'NUL in text is dropped');
  eq(T('<p>a\r\nb\rc</p>'), 'a b c', 'CR and CRLF are newlines');
  eq(T('<div\nclass=a\n>nl</div>'), 'nl', 'newlines inside a tag');
  eq(T('<img src=x alt="a > b">tail'), 'tail', '> in an unquoted-free attribute');
  eq(T('<p>x</p >y'), 'x\n\ny', 'space before > in an end tag');
}

if (suites.includes('layout')) {
  section('layout');
  eq(T('<p>Hello <b>world</b></p>'), 'Hello world', 'inline elements join');
  eq(T('<p>One</p><p>Two</p>'), 'One\n\nTwo', 'paragraphs are separated by a blank line');
  eq(T('<div>One</div><div>Two</div>'), 'One\nTwo', 'blocks are separated by a line break');
  eq(T('<h1>Title</h1><p>Body</p><h2>Sub</h2><div>x</div>'), 'Title\n\nBody\n\nSub\n\nx', 'headings get a blank line');
  eq(T('Line1<br>Line2<br/>Line3'), 'Line1\nLine2\nLine3', '<br> is a line break');
  eq(T('a<br><br>b'), 'a\n\nb', 'two <br> make a blank line');
  eq(T('a</br>b'), 'a\nb', '</br> is a <br>');
  eq(T('  lead <span> mid </span>  trail  '), 'lead mid trail', 'white space collapses, across elements');
  eq(T('<div>a\n   b\tc</div>'), 'a b c', 'newlines and tabs in text are spaces');
  eq(T('<span>a</span><span>b</span> <span>c</span>'), 'ab c', 'no space is invented between inline elements');
  eq(T('<div> spaced </div><div> out </div>'), 'spaced\nout', 'spaces at line edges go');
  eq(T('<p>a&nbsp;&nbsp;b</p>'), 'a b', '&nbsp; becomes an ordinary space');
  eq(T('<pre>  code\n    indented</pre>'), '  code\n    indented', '<pre> keeps its spaces, including the first line');
  eq(T('<pre>x\n\n\n\ny</pre>'), 'x\n\ny', 'runs of blank lines shrink to one');
  eq(T('<ul><li>Apple</li><li>Banana</li></ul>'), '• Apple\n• Banana', 'bullets for list items');
  eq(T('<ol><li>a</li><li>b</li></ol>'), '1. a\n2. b', 'numbers for ordered lists');
  eq(T('<ol start="9"><li>a<li>b</ol>'), '9. a\n10. b', 'ol start');
  eq(T('<ol reversed><li>a<li>b<li>c</ol>'), '3. a\n2. b\n1. c', 'ol reversed');
  eq(T('<ol><li>a<li value="7">b<li>c</ol>'), '1. a\n7. b\n8. c', 'li value');
  eq(T('<ol type="a"><li>x<li>y</ol>'), 'a. x\nb. y', 'ol type a');
  eq(T('<ol type="I" start="4"><li>x</ol>'), 'IV. x', 'ol type I');
  eq(T('<ul><li>one<ul><li>sub<ul><li>deep</li></ul></li></ul></li><li>two</li></ul>'), '• one\n  ◦ sub\n    ▪ deep\n• two', 'nested lists indent');
  eq(T('<p>Intro</p><ul><li>x</li></ul><p>Outro</p>'), 'Intro\n\n• x\n\nOutro', 'a list is its own paragraph');
  eq(T('<li>loose</li><li>loose2</li>'), '• loose\n• loose2', 'list items without a list');
  eq(T('<table><tr><th>Item</th><th>Qty</th></tr><tr><td>Mug</td><td>2</td></tr></table>'), 'Item\tQty\nMug\t2', 'tables: tabs between cells, a line per row');
  eq(T('<table><tr><td> a </td><td></td><td>c</td></tr></table>'), 'a\t\tc', 'empty cells keep their column');
  eq(T('<table><thead><tr><th>H</th></tr></thead><tbody><tr><td>1</td></tr></tbody><tfoot><tr><td>F</td></tr></tfoot></table>'), 'H\n1\nF', 'thead, tbody, tfoot rows');
  eq(T('<table><caption>Cap</caption><tr><td>a</td></tr></table>'), 'Cap\na', 'caption');
  eq(T('<p>before</p><table><tr><td>a</td></tr></table><p>after</p>'), 'before\n\na\n\nafter', 'a table is its own paragraph');
  eq(T('<blockquote>q</blockquote>after'), 'q\n\nafter', 'blockquote');
  eq(T('<script>alert(1)</script>Visible<style>p{color:red}</style>'), 'Visible', 'scripts and styles go');
  eq(T('<div hidden>no</div>yes'), 'yes', 'hidden attribute');
  eq(T('<template><p>t</p></template>v'), 'v', 'template content');
  eq(T('<noscript>enable JS</noscript>ok'), 'ok', 'noscript');
  eq(T('<select><option>A<option>B</select>x'), 'x', 'select options are not text');
  eq(T('<details><summary>Q</summary>Answer</details>'), 'Q\nAnswer', 'closed details still give their text');
  eq(T('<video>Your browser…</video><audio>no</audio><canvas>c</canvas><iframe>i</iframe>ok'), 'ok', 'media fallback content');
  eq(T('<p>Ünïcödé 日本語 <img src=x alt="a pic"></p>'), 'Ünïcödé 日本語', 'non-ASCII text; images give nothing by default');
  eq(T('<ruby>漢<rp>(</rp><rt>kan</rt><rp>)</rp></ruby>'), '漢kan', 'ruby: rp is not shown');
  eq(T('<button>Go</button> now'), 'Go now', 'button text');
  eq(T('<a href="https://example.com">link</a>'), 'link', 'links give their text');
  eq(T('<div><div><p>deep</p></div></div>more'), 'deep\n\nmore', 'nested blocks do not stack line breaks');
  eq(T('<p></p><p></p>a'), 'a', 'empty paragraphs leave nothing');
  eq(T(''), '', 'empty');
  eq(T('   \n  '), '', 'white space only');
  eq(T('plain text, no tags'), 'plain text, no tags', 'plain text passes through');
  eq(T('<p>tab\there</p>'), 'tab here', 'a tab in text is a space');
}

if (suites.includes('innertext')) {
  section('innertext');
  const table = JSON.parse(readFileSync(VECTORS, 'utf8'));
  let n = 0;
  for (const v of table.cases) {
    const got = T(v.html, {profile: 'innertext'});
    if (v.known) continue; // documented difference, see the fixture
    n++;
    eq(got, v.chromium, `innerText of ${JSON.stringify(v.html).slice(0, 70)}`);
  }
  check(n >= 70, `at least 70 browser-recorded vectors (${n})`);
}

if (suites.includes('options')) {
  section('options');
  const a = '<p>See <a href="https://example.com/x?a=1&amp;b=2">the docs</a>, <a href="#top">top</a>, <a href="https://e.com">https://e.com</a> and <a href="mailto:me@e.com">me@e.com</a>.</p>';
  eq(T(a, {links: true}), 'See the docs (https://example.com/x?a=1&b=2), top, https://e.com and me@e.com.', 'link URLs: decoded href, no in-page anchors, no repeats');
  eq(T('<a href="/rel">rel</a> <a href="javascript:void(0)">js</a> <a>none</a>', {links: true}), 'rel (/rel) js none', 'relative hrefs as written; javascript: and missing hrefs skipped');
  eq(T('<a href="x"><img src=i alt=""></a>', {links: true}), '', 'a link with no text adds nothing');
  eq(T('<p>Logo <img src=x alt="ACME Inc"> here <img src=y alt=""></p>', {alt: true}), 'Logo [ACME Inc] here', 'alt text in brackets; empty alt skipped');
  eq(T('<p>One</p><p>Two</p><ul><li>a</li><li>b</li></ul><table><tr><td>c</td><td>d</td></tr></table>', {layout: 'line'}), 'One Two • a • b c d', 'one line');
  eq(T('<pre>a\n  b</pre>', {layout: 'line'}), 'a b', 'one line flattens <pre> too');
  eq(T('&lt;p&gt;Hello &amp;amp; bye&lt;/p&gt;&lt;p&gt;Two&lt;/p&gt;', {input: 'escaped'}), 'Hello & bye\n\nTwo', 'escaped HTML is unescaped, then stripped');
  eq(T('Use &amp;lt;b&amp;gt; for bold', {input: 'escaped'}), 'Use <b> for bold', 'double-encoded text');
  eq(T('"<p>Hello<\\/p>\\n<p>\\"Quoted\\" \\u00e9<\\/p>"', {input: 'json'}), 'Hello\n\n"Quoted" é', 'a JSON string literal');
  eq(T('<p>Hi<\\/p>\\n<p>there<\\/p>', {input: 'json'}), 'Hi\n\nthere', 'a JSON string without quotes');
  eq(T('<p>a "quote" \\x</p>', {input: 'json'}), 'a "quote" \\x', 'unparseable JSON falls back gracefully');
  const strike = '<p>Now <s>€159.00</s> €129.00, <del>old</del><ins>new</ins> <strike>x</strike></p>';
  eq(T(strike), 'Now €129.00, new', 'struck-out text (<s>, <del>, <strike>) is dropped by default');
  eq(T(strike, {struck: 'keep'}), 'Now €159.00 €129.00, oldnew x', 'struck-out text kept');
  eq(T(strike, {struck: 'mark'}), 'Now ~~€159.00~~ €129.00, ~~old~~new ~~x~~', 'struck-out text marked');
  eq(T('<p>a <s> b </s> c</p>'), 'a c', 'dropping struck text leaves one space');
  eq(C.convert(strike).stats.struck, 3, 'struck-out passages counted');
  eq(T(strike, {profile: 'innertext'}), 'Now €159.00 €129.00, oldnew x', 'the innertext profile keeps them, as browsers do');
  const r = C.convert('<!-- c --><script>a</script><style>b</style><p>x &amp; y</p>');
  eq(JSON.stringify(r.stats), JSON.stringify({tags: 3, scripts: 1, styles: 1, comments: 1, entities: 1, struck: 0}), 'removed counts');
  eq(C.words(' two  words\n'), 2, 'word count');
  eq(C.words(''), 0, 'word count empty');
}

if (suites.includes('sniff')) {
  section('sniff');
  eq(C.sniff('<p>plain</p>'), 'html', 'html');
  eq(C.sniff('just text'), 'html', 'text counts as html');
  eq(C.sniff('&lt;p&gt;Hello&lt;/p&gt; &lt;b&gt;x&lt;/b&gt;'), 'escaped', 'escaped html');
  eq(C.sniff('<p>Use &lt;b&gt; for bold and &lt;i&gt; for italics</p><p>ok</p><p>more</p><p>and</p>'), 'html', 'html that talks about tags');
  eq(C.sniff('"<p>Hi<\\/p>\\n<p>x<\\/p>"'), 'json', 'json string');
  eq(C.sniff('{"body": "\\u003cp\\u003eHi\\u003c/p\\u003e \\u003cb\\u003e"}'), 'json', 'json with \\u003c');
  eq(C.sniff('<p>a \\n literal once</p>'), 'html', 'one stray backslash is not json');
}

if (suites.includes('contract')) {
  section('contract');
  // The previous page's outputs for the same inputs (recorded before the remake). Where the new page
  // differs on purpose, the reason is given and the old value kept for reference.
  const cases = [
    ['<p>Hello <b>world</b></p>', 'Hello world'],
    ['<p>One</p><p>Two</p>', 'One\n\nTwo', 'old: "One\\nTwo" - paragraphs now keep the blank line a browser shows'],
    ['Line1<br>Line2<br/>Line3', 'Line1\nLine2\nLine3'],
    ['<ul><li>Apple</li><li>Banana</li></ul>', '• Apple\n• Banana'],
    ['<script>alert(1)</script>Visible<style>p{color:red}</style>', 'Visible'],
    ['Fish &amp; chips &lt;3 &nbsp;&copy; &#8364; &#x1F600;', 'Fish & chips <3 © € 😀'],
    ['a < b and c > d', 'a < b and c > d'],
    ['<!-- comment -->Text<div   class="x">  spaced   out  </div>', 'Text\nspaced out'],
    ['<a href="https://example.com">link</a>', 'link'],
    ['<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>', 'A\tB\nC\tD'],
    ['', ''], ['   \n  ', ''],
    ['<p>Ünïcödé 日本語 <img src=x alt="a pic"></p>', 'Ünïcödé 日本語'],
    ['<pre>  code\n    indented</pre>', '  code\n    indented', 'old: "code\\n    indented" - the old page trimmed the first line of <pre>'],
    ['<div>unclosed <b>bold', 'unclosed bold'],
  ];
  for (const [i, o, why] of cases) eq(T(i), o, `${JSON.stringify(i).slice(0, 60)}${why ? ' (' + why + ')' : ''}`);
  eq(T('<a href="https://example.com">link</a>', {links: true}), 'link (https://example.com)', 'link URLs on');
  eq(T('<p>One</p><p>Two</p>', {layout: 'line'}), 'One Two', 'one line (old: line breaks off / normalize on)');
  eq(T('<ul><li>Apple</li><li>Banana</li></ul>', {layout: 'line'}), '• Apple • Banana', 'one line keeps bullets');
  eq(T('<p>A <a href="#">hash</a> <a href="/rel">rel</a></p>', {links: true}), 'A hash rel (/rel)', 'links: # skipped');
  eq(T('<h1>T</h1>\n\n<p>p1</p>\n\n\n<div><div><p>deep</p></div></div>'), 'T\n\np1\n\ndeep', 'old: "T\\np1\\ndeep"');
  eq(T('Fish &amp;lt;b&amp;gt; double', {input: 'escaped'}), 'Fish <b> double', 'double-encoded: old "decode entities" on');
  eq(T('Fish &amp;lt;b&amp;gt; double'), 'Fish &lt;b&gt; double', 'double-encoded: read once by default (old default decoded twice)');
}

if (suites.includes('hostile')) {
  section('hostile');
  eq(T(null), '', 'null');
  eq(T(undefined), '', 'undefined');
  eq(T(42), '42', 'a number');
  const deep = '<div>'.repeat(20000) + 'x' + '</div>'.repeat(20000);
  eq(T(deep), 'x', '20,000 nested divs (depth capped at 512 like browsers)');
  eq(T('<b>'.repeat(50000) + 'y'), 'y', '50,000 unclosed <b>');
  eq(T('<'.repeat(100000)).length, 100000, '100,000 <');
  eq(T('&'.repeat(100000)).length, 100000, '100,000 &');
  eq(T('<!--' + '-'.repeat(100000)), '', 'a comment of dashes');
  eq(T('<a ' + 'x=1 '.repeat(50000) + '>z'), 'z', '50,000 attributes');
  eq(T('<a href="' + 'x'.repeat(200000)), '', 'an attribute that never ends');
  const big = ('<tr><td>cell &amp; more</td><td>2</td></tr>').repeat(60000);
  let t0 = Date.now();
  const bigOut = T('<table>' + big + '</table>');
  const ms = Date.now() - t0;
  eq(bigOut.split('\n').length, 60000, '60,000-row table (2.5 MB) gives 60,000 lines');
  check(ms < 5000, `60,000-row table in ${ms} ms`);
  const pageish = ('<div class="card"><h3>Title &mdash; x</h3><p>Some <em>text</em> here.</p><script>var a = "<p>";</script></div>\n').repeat(50000);
  t0 = Date.now();
  const r = C.convert(pageish);
  check(Date.now() - t0 < 5000, `5 MB page in ${Date.now() - t0} ms`);
  eq(r.stats.scripts, 50000, 'all scripts counted in a 5 MB page');
  let progress = 0;
  C.convert(pageish, {onProgress: f => { progress = Math.max(progress, f); }});
  check(progress > 0.9 && progress < 1, `progress reported (${progress.toFixed(2)})`);
  eq(T('\uFEFF<p>bom</p>'), 'bom', 'a leading byte-order mark is dropped, as browsers do');
  eq(T('<p>zero\u200Bwidth</p>'), 'zero\u200Bwidth', 'other invisible characters are kept');
  eq(T('<p>\u{1F468}\u200D\u{1F469}\u200D\u{1F467} family</p>'), '\u{1F468}\u200D\u{1F469}\u200D\u{1F467} family', 'emoji ZWJ sequence intact');
  eq(T('<p dir="rtl">مرحبا بالعالم</p>'), 'مرحبا بالعالم', 'right-to-left text');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
