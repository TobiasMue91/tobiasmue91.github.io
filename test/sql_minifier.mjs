#!/usr/bin/env node
// Test suite for tools/sql_minifier.html (SQL Minifier & Formatter).
//
// The page promises that a formatted or minified query is still the same query, in whatever
// database it was written for, without asking which one. The page before this one used a library that
// read everything as plain SQL and turned != into "! =", || into "| |" and data->>'x' into
// "data - > > 'x'" under a green "formatted successfully". So the suite asks four things of the
// page's <script id="core">, which has no DOM:
//
//   exact    scripts written out with the layout they must get
//   tokens   operators, parameters, quoting and comments of nine databases come out unbroken, in
//            both modes, and formatting a formatted script changes nothing
//   about    the tables, joins and subqueries that are counted
//   page     in Chromium: live result, reload, old recent queries, a link with SQL in it, a file in
//            UTF-16, a dump of 2 MB, storage that is blocked
//   pg       PostgreSQL's own parser reads each script before and after and must see the same tree.
//            Needs npm i --no-save libpg-query. --corpus=<dir> adds every .sql file under a folder,
//            e.g. the PostgreSQL regression tests in the source package of pglast (49,254 statements,
//            15 seconds, no difference when this was written).
//
//   node test/sql_minifier.mjs [exact tokens about page pg] [--page=old.html] [--corpus=dir]

import {readFileSync, readdirSync, statSync, existsSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createServer} from 'http';
import {createRequire} from 'module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = name => (args.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'sql_minifier.html');
const picked = args.filter(a => !a.startsWith('--'));
let passes = 0, failures = 0, skips = 0;
const check = (ok, what, detail = '') => {
    if (ok) return passes++;
    failures++;
    console.log(`  FAIL  ${what}${detail ? '\n        ' + String(detail).replace(/\n/g, '\n        ') : ''}`);
};
const same = (got, want, what) => check(got === want, what, `got\n${got}\nwanted\n${want}`);

const html = readFileSync(PAGE, 'utf8');
const core = /<script id="core">([\s\S]*?)<\/script>/.exec(html);
if (!core) { console.log('no <script id="core"> in ' + PAGE); process.exit(1); }
const SQL = new Function(core[1] + ';return SQL')();
const fmt = (q, o = {}) => SQL.run(q, 'format', {keywords: 'upper', indent: '2', ...o});
const min = (q, o = {}) => SQL.run(q, 'minify', o);

const EXACT = [
    ['joins, conditions, CASE short and long', `select a, case when a=1 then 2 else 3 end x, count(distinct o.id) from t left join o on o.t=t.id and o.x!=2 where a between 1 and 2 and (b=1 or c=2) order by a desc nulls last limit 10 offset 5;`,
`SELECT
  a,
  CASE WHEN a = 1 THEN 2 ELSE 3 END x,
  COUNT(DISTINCT o.id)
FROM
  t
  LEFT JOIN o ON o.t = t.id
    AND o.x != 2
WHERE
  a BETWEEN 1 AND 2
  AND (b = 1 OR c = 2)
ORDER BY
  a DESC NULLS LAST
LIMIT 10 OFFSET 5;`, `select a,case when a=1 then 2 else 3 end x,count(distinct o.id) from t left join o on o.t=t.id and o.x!=2 where a between 1 and 2 and (b=1 or c=2) order by a desc nulls last limit 10 offset 5;`],
    ['WITH, a subquery, UNION ALL', `with x as (select 1) select * from x where a in (select b from c) union all select 2`,
`WITH
  x AS (
    SELECT
      1
  )
SELECT
  *
FROM
  x
WHERE
  a IN (
    SELECT
      b
    FROM
      c
  )
UNION ALL
SELECT
  2`, `with x as (select 1) select * from x where a in (select b from c) union all select 2`],
    ['CREATE TABLE and INSERT; column names keep their case', `create table t(id int primary key, date date not null, price decimal(10,2)); insert into t(id,date) values (1,'a'),(2,'O''Brien')`,
`CREATE TABLE t (
  id INT PRIMARY KEY,
  date DATE NOT NULL,
  price DECIMAL(10, 2)
);

INSERT INTO t (id, date)
VALUES
  (1, 'a'),
  (2, 'O''Brien')`, `create table t(id int primary key,date date not null,price decimal(10,2));insert into t(id,date) values (1,'a'),(2,'O''Brien')`],
    ['comments stay with what they comment on; hints survive minifying', `-- head\nselect /*+ INDEX(t) */ a, -- first\n b /* second */\nfrom t # x's\nwhere a=1`,
`-- head
SELECT /*+ INDEX(t) */
  a, -- first
  b /* second */
FROM
  t # x's
WHERE
  a = 1`, `select /*+ INDEX(t) */ a,b from t # x's\nwhere a=1`],
    ['SQL Server without semicolons, GO on its own line', `DECLARE @a int = 1\nSET @a = 2\nIF @a = 1\nBEGIN\n UPDATE #tmp SET a=@a\nEND\nGO\nselect top 10 * from [My  Table]`,
`DECLARE @a INT = 1
SET @a = 2
IF @a = 1
BEGIN
  UPDATE #tmp
  SET
    a = @a
END
GO
SELECT TOP 10
  *
FROM
  [My  Table]`, `DECLARE @a int = 1 SET @a =2 IF @a =1 BEGIN UPDATE #tmp SET a=@a END\nGO\nselect top 10 * from [My  Table]`],
    ['a MySQL procedure with DELIMITER', `DELIMITER //\nCREATE PROCEDURE p()\nBEGIN\nIF a > 1 THEN SELECT 1; ELSE SELECT 2; END IF;\nEND//\nDELIMITER ;`,
`DELIMITER //
CREATE PROCEDURE p()
BEGIN
  IF a > 1 THEN
    SELECT
      1;
  ELSE
    SELECT
      2;
  END IF;
END //
DELIMITER ;`, `DELIMITER //\nCREATE PROCEDURE p() BEGIN IF a>1 THEN SELECT 1;ELSE SELECT 2;END IF;END//\nDELIMITER ;`],
    ['one statement does not colour the next', `create function f() returns int as 'x';create table t(a int, b text);with a as (select 1) update t set a=1`,
`CREATE FUNCTION f() RETURNS INT AS 'x';

CREATE TABLE t (
  a INT,
  b TEXT
);

WITH
  a AS (
    SELECT
      1
  )
UPDATE t
SET
  a = 1`, `create function f() returns int as 'x';create table t(a int,b text);with a as (select 1) update t set a=1`],
];

function exact() {
    for (const [what, q, pretty, small] of EXACT) {
        same(fmt(q).out, pretty, what);
        same(min(q).out, small, what + ' (minified)');
    }
    same(fmt('select 1 where a=-1 and b=? and c=@v and d!=-1').out, 'SELECT\n  1\nWHERE\n  a = -1\n  AND b = ?\n  AND c = @v\n  AND d !=-1', 'signs and parameters right behind an operator (!=- could be an operator of its own)');
    same(fmt('SELECT a FROM t', {keywords: 'lower', indent: 'tab'}).out, 'select\n\ta\nfrom\n\tt', 'lower case and tabs');
    same(fmt('Select a frOm t', {keywords: 'keep', indent: '4'}).out, 'Select\n    a\nfrOm\n    t', 'case as typed, four spaces');
    same(min('select 1 -- a */ b\n, 2', {comments: true}).out, 'select 1 /* a * / b */,2', 'kept comments fit on one line');
    same(fmt('\uFEFF  \r\n ').out, '', 'nothing in, nothing out');
    same(fmt('select 1\r\n-- x\r\nfrom t').out, 'SELECT\n  1\n  -- x\nFROM\n  t', 'Windows line ends');
}

// Each piece has to be found again, letter for letter, in the formatted and the minified script.
const KEEP = [
    ["select data->>'x', a::text from t where j@>'{\"a\":1}' and x#>>'{a}'='b' and a<->b<5 and a?|array['k'] and a ? 'k'", ['->>', '::', '@>', '#>>', '<->', '?|', "? 'k'"]],
    ['select 1 where a!=1 and b<>2 and c<=>3 and d||e=f and g>=1 and h<=2 and i&&j and k<<2>0', ['!=', '<>', '<=>', '||', '>=', '<=', '&&', '<<']],
    ['select @v, @@rowcount, :id, $1, ?, %s, %(name)s, &sub, ${x}, {{ ref("a  b") }}', ['@v', '@@rowcount', ':id', '$1', '?', '%s', '%(name)s', '&sub', '${x}', '{{ ref("a  b") }}']],
    ["select N'x  y', E'a\\'  b', U&'\\0041  b', X'1F', q'[it's  ok]', 'O''  Brien' from dual", ["N'x  y'", "E'a\\'  b'", "U&'\\0041  b'", "X'1F'", "q'[it's  ok]'", "'O''  Brien'"]],
    ["select 'it\\'s  me', x from t", ["'it\\'s  me'"]],
    ["select 'C:\\', 'D:\\  x\\' from t", ["'C:\\'", "'D:\\  x\\'"]],
    ['select `a  b`, "c  d", [e  f], [2020  Sales], [x]]  y] from [dbo].[t]', ['`a  b`', '"c  d"', '[e  f]', '[2020  Sales]', '[x]]  y]', '[dbo].[t]']],
    ['create function f() returns int as $body$ begin\n  return  1; -- it\'s\nend $body$ language plpgsql', ["$body$ begin\n  return  1; -- it's\nend $body$"]],
    ["COPY t (a) FROM stdin;\n1\tone  two\n\\.\n\\connect other\nselect 1", ['\n1\tone  two\n\\.\n', '\n\\connect other\n']],
    ["select 'a'\n'b', count (*), 1e-5, .5, 0xFF, 1.5E+3, x[1:2], a:b.c, a - -1, 'root'@'localhost'", ["count (*)", '1e-5', '.5', '0xFF', '1.5E+3', 'x[1:2]', 'a:b.c', 'a - -1', "'root'@'localhost'"]],
    ["select 5--1 from t\n, b where x=:'v' and y=:\"w\" and z=:id", ['5--1 from t\n', ":'v'", ':"w"', ':id']],
    ['select * from @ns.%tab/path/to/f.json.gz where a=@b/2', ['@ns.%tab/path/to/f.json.gz', '@b/2']],
    ['/*!40101 SET NAMES utf8 */; select /* a /* b */ c */ 1', ['/*!40101 SET NAMES utf8 */']],
    ["select 1 from t where x = '-- no  comment' and y = '/* none  */'", ["'-- no  comment'", "'/* none  */'"]],
];
const idem = new Set([...KEEP.map(k => k[0]), ...EXACT.map(e => e[1])]);

function tokens() {
    for (const [q, pieces] of KEEP) for (const [mode, r] of [['format', fmt(q)], ['minify', min(q)]]) {
        check(r.kept, `${mode} hands out its own result: ${q}`);
        for (const p of pieces) check(r.out.toLowerCase().includes(p.toLowerCase()), `${mode} keeps ${JSON.stringify(p)}`, r.out);
    }
    for (const q of idem) { const once = fmt(q).out; same(fmt(once).out, once, 'formatting twice changes nothing: ' + q); }
    const split = /'a'\n\s*'b'/;
    check(split.test(fmt("select 'a'\n'b'").out) && split.test(min("select 'a'\n'b'").out), "'a' newline 'b' keeps its newline");
    // what has to be reported instead of guessed
    const p = (q, line, what) => { const r = fmt(q); check(r.problems[0] && r.problems[0].line === line && r.problems[0].what.includes(what), `says what is open: ${q}`, JSON.stringify(r.problems)); };
    p("select 1\nfrom t where (a = 1", 2, 'the (');
    p("select 1\n, 'abc from t", 2, "starts with '");
    p('select 1)\n', 1, 'has no (');
    p('select 1 /* x\n', 1, 'comment');
    check(!fmt("select 1").problems.length, 'nothing to report about a sound query');
    // a word that would become a client command on a line of its own: returned as typed
    const go = fmt('SELECT go');
    check(!go.kept && go.out === 'SELECT go', 'a result that reads differently is not handed out');
}

function about() {
    const is = (q, want) => { const {tables, joins, subqueries, statements} = SQL.about(q); same(JSON.stringify([tables, joins, subqueries, statements]), JSON.stringify(want), 'about: ' + q); };
    is("with c as (select 1 from raw) select * from c join \"My T\" x on 1=1, db.other o where a in (select id from z) -- from nowhere", [['raw', 'My T', 'other', 'z'], 1, 1, 1]);
    is("select extract(year from d), 'from x' from t where a is distinct from b; delete from t; insert into u(a) values (1); update v set a=1", [['t', 'u', 'v'], 0, 0, 4]);
}

function serve() {
    const types = {html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp'};
    const s = createServer((q, a) => {
        const path = decodeURIComponent(q.url.split(/[?#]/)[0]);
        const f = path === '/tools/sql_minifier.html' ? PAGE : join(ROOT, path);
        if (!existsSync(f) || statSync(f).isDirectory()) { a.writeHead(404); return a.end(); }
        a.writeHead(200, {'content-type': types[f.split('.').pop()] || 'application/octet-stream'});
        a.end(readFileSync(f));
    });
    return new Promise(done => s.listen(0, '127.0.0.1', () => done(s)));
}

async function page() {
    let chromium;
    try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch {
        try { ({chromium} = await import('playwright')); } catch { skips++; return console.log('  skip  page (Playwright is not installed)'); }
    }
    const server = await serve(), url = `http://127.0.0.1:${server.address().port}/tools/sql_minifier.html`;
    const b = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
    const errors = [], asked = [];
    const open = async (hash = '', init) => {
        const c = await b.newContext({viewport: {width: 360, height: 740}, permissions: ['clipboard-read', 'clipboard-write']});
        if (init) await c.addInitScript(init);
        const p = await c.newPage();
        p.on('pageerror', e => errors.push(e.message));
        p.on('dialog', d => { if (/^Replace your SQL with/.test(d.message())) { asked.push(d.message()); return asked.length % 2 ? d.dismiss() : d.accept(); } errors.push('dialog ' + d.message()); d.dismiss(); });     // first a no, then a yes
        await p.goto(url + hash);
        return p;
    };
    const out = p => p.locator('#output').innerText();
    const until = (p, text) => p.waitForFunction(t => document.getElementById('output').textContent.includes(t), text, {timeout: 15000}).then(() => true, () => false);
    await Promise.all([
        (async () => {
            const p = await open();
            check((await out(p)).startsWith('SELECT\n  u.id'), 'the page opens with a worked example');
            check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling at 360 px');
            await p.fill('#input', 'select a from t where b!=1');
            check(await until(p, 'b != 1'), 'the result follows the typing');
            await p.click('#copy');
            same(await p.evaluate(() => navigator.clipboard.readText()), 'SELECT\n  a\nFROM\n  t\nWHERE\n  b != 1', 'Copy');
            check(await p.locator('#recent li').count() === 1, 'a copied query is listed under Recent');
            await p.click('#clear');
            await p.click('#clear');
            check(await p.inputValue('#input') === 'select a from t where b!=1', 'Clear can be taken back');
            await p.click('#minify');
            same(await out(p), 'select a from t where b!=1', 'Minify');
            await p.reload();
            same(await p.inputValue('#input'), 'select a from t where b!=1', 'a reload keeps the text');
            same(await out(p), 'select a from t where b!=1', 'and the mode');
            await p.fill('#input', 'select (1');
            await p.waitForSelector('#foot.bad');
            check(/Line 1/.test(await p.locator('#state').innerText()), 'an open bracket is reported with its line');
            await p.fill('#input', 'select 1\nfrom t\nwhere (id in (1,2) and x = 1');
            await p.waitForTimeout(200);
            await p.click('#jump');
            same(await p.evaluate(() => { const i = document.getElementById('input'); return i.value.slice(0, i.selectionStart).length + i.value.slice(i.selectionStart, i.selectionEnd); }), '22(', 'and selected in the text');
        })(),
        (async () => {
            // the list the page before this one wrote, and one entry that tried to be markup
            const p = await open('', () => localStorage.setItem('sqlRecentQueries', JSON.stringify([{preview: 'select <img src=x onerror=alert(1)>', full: 'select 42 from old', timestamp: 1700000000000}])));
            await p.click('#recent .load');
            check(await until(p, '42'), 'recent queries of the old page load');
            await p.locator('#file').setInputFiles({name: 'no.sql', mimeType: '', buffer: Buffer.from('select 13')});
            await p.waitForTimeout(200);
            check(asked.join() === 'Replace your SQL with no.sql?' && await p.inputValue("#input") === "select 42 from old", 'a file asks before it replaces typed SQL, and a no keeps it');
            await p.locator('#file').setInputFiles({name: 'ssms.sql', mimeType: '', buffer: Buffer.from('\uFEFFselect N\'ü\' from [T]', 'utf16le')});
            check(await until(p, "N'ü'"), 'a UTF-16 file from Management Studio');
            const row = "INSERT INTO `t` VALUES (1,'O\\'Brien','x; y'),(2,NULL,'-- z');\n";
            await p.locator('#file').setInputFiles({name: 'dump.sql', mimeType: '', buffer: Buffer.from(row.repeat(33000) + 'select 77 from last_one;')});
            check(await until(p, 'last_one'), 'a dump of 2 MB, in the background');
        })(),
        (async () => {
            const p = await open('#' + encodeURIComponent("select '<img src=x onerror=alert(1)>' from t"));
            check(await until(p, '<img src=x onerror=alert(1)>'), 'a link with SQL after the #');
            await p.click('#copy');
            check(await p.locator('#recent img, #output img').count() === 0, 'SQL never becomes markup');
        })(),
        (async () => {
            const p = await open('', () => { for (const s of ['localStorage', 'sessionStorage']) Object.defineProperty(window, s, {get() { throw new Error('blocked'); }}); });
            await p.fill('#input', 'select 9');
            check(await until(p, '9'), 'works with storage blocked');
            errors.splice(0, errors.length, ...errors.filter(e => e !== 'blocked'));
        })(),
    ]);
    check(!errors.length, 'no page errors', errors.join('\n'));
    await b.close();
    server.close();
}

async function pg() {
    let lib;
    try { lib = await import('libpg-query'); await lib.loadModule(); } catch { skips++; return console.log('  skip  pg (npm i --no-save libpg-query)'); }
    const noise = /^(.*location|stmt_len|(rexpr_)?list_(start|end))$/;      // where a node stood, not what it is
    const tree = q => { try { return JSON.stringify(lib.parseSync(q), (k, v) => noise.test(k) ? undefined : v); } catch { return null; } };
    const list = [...EXACT.map(e => e[1]), ...KEEP.map(k => k[0])];
    const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.sql') ? [join(d, e.name)] : []);
    for (const f of arg('corpus') ? walk(arg('corpus')) : []) {
        let one = '';
        for (const t of SQL.read(readFileSync(f, 'utf8').replace(/\r/g, '')).toks) {
            if (t.t === 'client') { one = ''; continue; }
            one += t.ws + t.s;
            if (t.t === 'semi') { list.push(one); one = ''; }
        }
    }
    let read = 0;
    for (const q of list) {
        const before = tree(q);
        if (!before) continue;
        read++;
        for (const r of [fmt(q), fmt(q, {keywords: 'lower', indent: 'tab'}), min(q), min(q, {comments: true})])
            if (!r.kept || tree(r.out) !== before) { check(false, 'PostgreSQL reads it differently', q + '\n=>\n' + r.out); break; }
    }
    check(read > 5, 'PostgreSQL could read some of the scripts');
    console.log(`  ${read} statements read by PostgreSQL's parser`);
}

const SUITES = {exact, tokens, about, page, pg};
for (const name of picked.length ? picked : Object.keys(SUITES)) {
    if (!SUITES[name]) { console.log('no suite called ' + name); process.exit(1); }
    console.log(`=== ${name} ===`);
    await SUITES[name]();
}
console.log(`\n${passes} passed, ${failures} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(failures ? 1 : 0);
