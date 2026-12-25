#!/usr/bin/env node
// Test suite for tools/regex_tester.html (Regex Tester).
//
// The page promises that what it marks, says and hands out is true. Its logic is the DOM-free <script id="core"> block,
// run here in Node's vm. What checks each promise:
//   grammar  120,000 random patterns, half of them broken: the page's own reader accepts exactly what the browser's engine accepts
//   words    what it says about the usual parts, and the sentence for every common mistake with the place it points at
//   find     counts, empty matches, emoji, g and y, groups; a space at the end of a pattern counts
//   why      nothing found: how far it gets, and only cures that were tried and work
//   foreign  patterns from Python, PCRE and grep: named, and rewritten where JavaScript has the same
//   paste    /…/gi, r"…", doubled backslashes; /usr/bin/ and /api/ stay what they are
//   code     500 random and chosen patterns: the Python, PHP, Java and Go it writes is run by those languages and has to
//            find and replace what JavaScript does (a language that is not installed is left out, and said so)
//   page     (Chromium, own server) example, marks, faults, flags, replacing, code, copying, link, reload, a search that never
//            ends, 200,000 characters, no sideways scrolling, both layers of the text line for line at the same height
//
//   npm run test:regex                                   # or: node test/regex_tester.mjs
//   node test/regex_tester.mjs words why                 # named suites only
import {readFileSync, existsSync, statSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const picked = process.argv.slice(2), want_ = n => !picked.length || picked.includes(n);
let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail === undefined ? '' : '\n          ' + detail}`); } };
const eq = (got, exp, what) => check(JSON.stringify(got) === JSON.stringify(exp), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(exp)}`);
const html = readFileSync(join(ROOT, 'tools/regex_tester.html'), 'utf8');
const box = vm.createContext({RegExp, String});
vm.runInContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], box);
const Rx = box.Rx;
let seed = 11;
const rnd = n => { seed = seed * 1103515245 + 12345 & 0x7fffffff; return (seed >> 8) % n; }, pick = a => a[rnd(a.length)];

if (want_('grammar')) {
    // Pieces rather than letters, so that a third of what comes out is valid.
    const A = ['a','b','z','1','0','8','-','^','$','.','*','+','?','(',')','[',']','{','}','|','\\','/',',','=','!','<','>',':','k','c','x','u','d','w','b','B','p','P','q','&','&&','--','\\p{L}','\\u{1F600}','\\k<n>','(?<n>','(?<','(?=','(?!','(?<=','(?:','{1,2}','{2,1}','{,2}','\\x4','\\x41','\\u0041','\\ud83d\\ude00','\\1','\\2','\\cA','\\c1','\\0','[^','\\q{','😀','é',' ','\n','#','%'];
    for (const f of ['', 'u', 'v']) {
        let good = 0; const wrong = [];
        for (let i = 0; i < 40000; i++) {
            let p = '';
            for (let k = 1 + rnd(9); k; k--) p += pick(A);
            const engine = !Rx.valid(p, f); let mine = true;
            try { Rx.explain(Rx.parse(p, f), f); } catch (e) { if (!('s' in e)) throw e; mine = false; }
            good += engine;
            if (engine !== mine) wrong.push(p);
        }
        check(good > 6000 && !wrong.length, `flag "${f}": reads what the engine reads (${good} of 40000 valid)`, `${wrong.length} differ: ${JSON.stringify(wrong.slice(0, 5))}`);
    }
}

const say = (p, f = 'g') => { const r = Rx.read(p, f); return r.ok ? Rx.explain(r.ast, f).map(l => '  '.repeat(l.d) + p.slice(l.s, l.e) + ' = ' + l.text) : r.err.msg + ' @' + r.err.s + '-' + r.err.e; };
if (want_('words')) {
    eq(say('^\\d{3}-[a-z]+?$'), ['^ = the start of the text', '\\d{3} = a digit 0–9, exactly 3 times', '- = the character “-”', '[a-z]+? = one character: a–z, once or more, as few as possible', '$ = the end of the text'], 'a plain pattern');
    eq(say('^a$', 'm').filter(l => /[$^]/.test(l[0])), ['^ = the start of a line', '$ = the end of a line'], 'm changes what ^ and $ mean');
    eq(say('.', 's'), ['. = any character'], 's changes the dot');
    eq(say('\\.\\$'), ['\\.\\$ = the text “.$”'], 'an escaped dot is a dot, an escaped dollar a dollar');
    eq(say('[^a]'), ['[^a] = one character, but none of: “a”'], '^ inside [ ] is not the start');
    eq(say('(?:ab|c)?(?<n>x)\\k<n>\\1'), ['(?:ab|c)? = together, not kept as a group, optional: either “ab” or “c”', '(?<n>x) = group 1, named “n”: “x”', '\\k<n> = the same text again that group “n” took', '\\1 = the same text again that group 1 took'], 'groups and what repeats them');
    eq(say('(a|b\\d)+(?!x)'), ['(a|b\\d)+ = group 1, once or more:', '  a = either “a”', '  b\\d = or', '    b = the character “b”', '    \\d = a digit 0–9', '(?!x) = only if this does not follow: “x”'], 'alternatives, looking ahead');
    eq(say(' a'), ['\u0020a = the text “ a”'], 'a space is a character');
    eq(say('[\\s\\S]'), ['[\\s\\S] = any character, line breaks included'], '[\\s\\S]');
    eq(say('\\p{Lu}\\p{Script=Greek}', 'u'), ['\\p{Lu} = a capital letter of any alphabet', '\\p{Script=Greek} = a character of the Greek script'], 'kinds of characters');
    for (const [p, f, at, has] of [['(ab', '', '0-1', 'never closed'], ['ab)', '', '2-3', 'closes nothing'], ['[ab', '', '0-1', 'never closed'], ['*a', '', '0-1', 'nothing before it'], ['a**', '', '2-3', 'nothing before it'], ['a{3,1}', '', '1-6', 'backwards'],
        ['[z-a]', '', '1-4', 'backwards'], ['a\\', '', '1-2', 'backslash at the end'], ['a{', 'u', '1-2', 'has to be written'], ['\\-', 'u', '0-2', 'not allowed'], ['(a)\\2', 'u', '3-5', 'no group 2'], ['\\p{Foo}', 'u', '0-7', 'No such kind'], ['(?<1a>b)', '', '3-4', 'name'], ['\\k<b>(?<a>c)', '', '0-5', 'no group named'], ['a++', '', '2-3', 'never gives back'], ['(?>a)', '', '0-3', 'does not exist'], ['(?P<a>b)', '', '0-6', 'Python']])
        check(say(p, f).endsWith?.('@' + at) && say(p, f).includes(has), `${p} /${f}: fault named at ${at}`, say(p, f));
    eq(Rx.doubts(Rx.parse('[A-z][A-Z|a-z]', ''), '[A-z][A-Z|a-z]', '').map(d => [d.s, d.e]), [[1, 4], [9, 10]], '[A-z] and | inside [ ]');
    eq(Rx.doubts(Rx.parse('[a|b]', ''), '[a|b]', '').length, 0, 'a | among single characters may be meant');
    eq(Rx.doubts(Rx.parse('[😀]', ''), '[😀]', '')[0].flags, 'u', 'an emoji in [ ] without u');
    check(!!Rx.loops(Rx.parse('(a+)+$', '')) && !Rx.loops(Rx.parse('(ab)+c+', '')), 'a repeat inside a repeat is found');
}

const n = (p, f, t) => { const r = Rx.find(p, f, t, null); return [r.count, ...r.list.map(m => m.s + '-' + m.e)]; };
if (want_('find')) {
    eq(n('a ', 'g', 'a b ab a c'), [2, '0-2', '7-9'], 'the space at the end counts');
    eq(n(' ', 'g', 'a b'), [1, '1-2'], 'a pattern of one space');
    eq(n('x*', 'g', 'axb'), [3, '0-0', '1-2', '2-2', '3-3'].map((v, i) => i ? v : 4), 'empty matches count');
    eq(n('', 'gu', '😀a'), [3, '0-0', '2-2', '3-3'], 'with u an emoji is one step');
    eq(n('a', '', 'aaa'), [1, '0-1'], 'without g the first');
    eq(n('a', 'y', 'ba'), [0], 'y: only right at the start');
    eq(n('a', 'gy', 'aab a'), [2, '0-1', '1-2'], 'gy: until it does not go on');
    eq(Rx.find('(a)|(b)', 'g', 'ab', '[$1]'), {count: 2, list: [{s: 0, e: 1, g: [[0, 1], null]}, {s: 1, e: 2, g: [null, [1, 2]]}], out: '[a][]'}, 'groups that took nothing are null');
    const big = Rx.find('a', 'g', 'a'.repeat(60000), null); eq([big.count, big.list.length], [60000, Rx.KEEP], 'counts on after the list is full');
    // Against the engine's own matchAll
    let bad = 0; for (let i = 0; i < 4000; i++) { let p = '', t = ''; for (let k = 1 + rnd(5); k; k--) p += pick(['a', 'b', '.', 'a*', 'b?', '(a)', '|', '\\b', '😀', '[^a]']); for (let k = rnd(9); k; k--) t += pick(['a', 'b', ' ', '😀']); const f = pick(['g', 'gu', 'gi']); if (Rx.valid(p, f)) continue; const w = [...t.matchAll(new RegExp(p, f))].map(m => m.index + '-' + (m.index + m[0].length)); if (JSON.stringify(n(p, f, t).slice(1)) !== JSON.stringify(w)) bad++; }
    eq(bad, 0, 'the same places as matchAll, 4000 times');
}

if (want_('why')) {
    const w = (p, f, t) => { const r = Rx.why(p, f, t); return [r.near ? r.near.pattern + ' then ' + r.near.fail : null, ...r.tries.map(x => `${x.label} ${x.count}`)]; };
    eq(w('\\d{3}-\\d{4}', 'g', 'call 555-12 now'), ['\\d{3}- then \\d{4}'], 'how far it gets');
    eq(w('hello', 'g', 'Hello HELLO'), [null, 'Ignore capitals (i) 2'], 'capitals');
    eq(w('^b$', 'g', 'a\nb\nc'), ['^ then b', 'Let ^ and $ mean each line (m) 1', 'Drop ^ and $ 1'], 'lines');
    eq(w('a.b', 'g', 'a\nb'), ['a then .', 'Let . take line breaks too (s) 1'], 'the dot and line breaks');
    eq(w('a ', 'g', 'xa'), ['a then \u0020', 'Drop the space at the end 1'], 'a space nobody saw');
    eq(w('\\\\d+', 'g', 'a 12'), [null, 'Use single backslashes 1'], 'doubled backslashes');
    eq(w('/\\d+/g', 'g', 'a 12'), [null, 'Drop the slashes around it 1'], 'typed slashes');
    eq(w('“a”', 'g', '"a"'), [null, 'Use straight quotes 1'], 'curly quotes of a phone');
    eq(w('zzz', 'g', 'abc'), [null], 'nothing to say'); eq(w('a', 'g', ''), [null], 'no text');
    eq(w('foobar', 'g', 'foo bar'), ['foo then bar'], 'letters that do not follow are given together');
    const say = (p, f, t, where = 'line') => { const n = Rx.near(p, f, t); return n && Rx.nearWords(n, t, where).map(x => x.code ? '`' + x.code + '`' : x).join(''); };
    const PW = '^(?=.*[A-Z])(?=.*\\d)(?!.*\\s)[A-Za-z\\d@$!%*?&]{8,}$';
    eq(say(PW, '', 'Winter-2026'), '`^(?=.*[A-Z])(?=.*\\d)(?!.*\\s)` fits, but `[A-Za-z\\d@$!%*?&]{8,}` needs at least 8 and gets 6: after “Winter” comes “-2026”', 'a password names the character that is refused');
    eq(say(PW, '', 'Passwort2026ß'), '`^(?=.*[A-Z])(?=.*\\d)(?!.*\\s)[A-Za-z\\d@$!%*?&]{8,}` fits “Passwort2026”, but then the line should end, and “ß” comes next', 'or the one that is left over');
    eq(say(PW, '', 'winter2026'), '`(?=.*[A-Z])` looks for something that is not in “winter2026”', 'or the condition');
    eq(say('[A-Z]{2}-\\d{4}$', 'g', 'AB-12'), '`[A-Z]{2}-` fits, but `\\d{4}` needs at least 4 and gets 2: after “12” the line ends there', 'too few');
    // (?!.*\s) sees the line break behind a password, so in one text only the last can pass
    const LIST = 'Winter2026\nSommer!99\nWinter-2026\nTest12345';
    const alone = {n: 3, of: 4, first: [1, 2, 4], runs: '\\s', pattern: PW.replace('\\s', '[^\\S\\n]'), flags: 'gm'};
    eq(Rx.why(PW, 'g', LIST).lone, alone, 'lines that pass one by one, what runs on, and a pattern that keeps to its line'); eq(Rx.lone(PW, 'gm', LIST, 1), alone, 'also with m on');
    eq(Rx.find(alone.pattern, 'gm', LIST).count, 3, 'which finds them all'); eq(Rx.lone('^a[^,]+$', 'g', 'ab\nac', 1), {n: 2, of: 2, first: [1, 2], runs: '[^,]', pattern: '^a[^,\\n]+$', flags: 'gm'}, '[^…] as well');
    eq((r => [r.line, r.at, r.fail])(Rx.why('^\\d{3}-\\d{4}$', 'g', 'Call 555-12 or\n555-1234 today').near), ['555-1234 today', 15, '$'], 'of several lines the one that gets furthest is explained');
    eq(w(PW, 'g', LIST).slice(1), ['Let ^ and $ mean each line (m) 1'], 'then dropping ^ and $ is no cure'); eq(Rx.lone('^\\d+$', 'gm', '1\n2', 2), null, 'silent if all are found');
    eq([Rx.perLine('^\\w', 'g', 'a\nb', 1), Rx.perLine('\\w', 'g', 'a\nb', 2), Rx.perLine('^\\w', 'gm', 'a\nb', 2)], [2, 0, 0], 'm would find more');
    const dots = (p, t) => Rx.realDots(p, 'g', t, Rx.find(p, 'g', t));
    eq(dots('(\\d+).(\\d+).(\\d{4})', '24.12.2026 3.1.2027 1.2.3'), {pattern: '(\\d+)\\.(\\d+)\\.(\\d{4})', many: 2}, 'dots that were meant as dots');
    eq([dots('a.c', 'abc a.c'), dots('x.*', 'x..'), dots('[.]\\.', '..')], [null, null, null], 'and those that were not');
    eq(Rx.explain(Rx.parse('[A-Z]ab', 'i'), 'i').map(r => r.text), ['one character: A–Z, capital or small', 'the text “ab”, capital or small'], 'i is part of the explanation');
}

if (want_('foreign')) {
    const c = (p, f = 'g') => { const r = Rx.convert(p, f); return r && r.pattern + ' /' + r.flags; };
    eq(c('(?i)\\A(?P<a>[[:alpha:]_]+)=(?P=a)\\Z'), '^(?<a>[a-zA-Z_]+)=\\k<a>$ /gi', 'Python and POSIX');
    eq(c('(?x) \\d+  # digits\n [ #] \\ x'), '\\d+[ #]\\ x /g', 'x: spaces and comments go, not inside [ ]');
    eq(c('\\Qa.b(\\E+\\h\\R'), 'a\\.b\\(+[ \\t](?:\\r\\n|\\n|\\r) /g', 'PCRE');
    eq(c("(?'q'a)\\g{1}\\x{41}"), '(?<q>a)\\1\\u0041 /g', 'more PCRE');
    for (const p of ['(?>a)b', 'a++', '(?R)', '\\K', '(?(1)a|b)']) check(Rx.foreign(p).length > 0 && !c(p), p + ': named, not rewritten');
    for (const p of ['\\d+', '\\\\A', '[+*]+', '(?<a>b)', '(?:a)+', '\\++', 'a+?', '(?i:a)', '[\\]+]+']) eq(Rx.foreign(p), [], p + ' is JavaScript');
}

if (want_('paste')) {
    const u = s => { const r = Rx.unwrap(s); return r && [r.pattern, r.flags]; };
    eq(u('/\\d+\\/x/gi'), ['\\d+\\/x', 'gi'], '/…/gi'); eq(u(' /[/]/;'), ['[/]', ''], 'a slash inside [ ]');
    eq(u('r"\\d+"'), ['\\d+', null], 'r"…"'); eq(u("re.compile(r'\\w')"), ['\\w', null], 're.compile');
    eq(u('"\\\\d+\\\\.\\""'), ['\\d+\\."', null], 'a string with doubled backslashes');
    for (const s of ['/usr/bin/', '\\d+', '"a"', '//', 'a/b/g', '"[^"]*"']) eq(u(s), null, s + ' stays');
    eq(Rx.template('$1$10$$$&$<n>$<x>$7a', 1, [undefined, 'n']), [{n: 1}, {n: 1}, '0$', {n: 0}, {n: 1, name: 'n'}, '$7a'], 'what a replacement is made of');
    const d = (r, p) => Rx.replacementDoubts(r, Rx.parse(p, '')).map(x => x.fix || x.msg);
    eq(d('\\1-$0', '(a)'), ['$1-$0', '\\1-$&'], '\\1 and $0'); eq(d('$2', '(a)').length, 1, 'no group 2'); eq(d('$1 $$2', '(a)'), [], '$$2 is a dollar and a 2');
}

if (want_('code')) {
    const cp = {spawnSync}, fs = {writeFileSync}, has = c => { const r = spawnSync(c, [c === 'go' ? 'version' : '--version']); if (r.error) console.log(`  left out: ${c} is not installed`); return !r.error; };
    eq(Rx.code('a/b[/]\n', 'g', 'js', null).code, 'const matches = [...text.matchAll(/a\\/b[\\/]\\n/g)];', 'JavaScript: slashes and line breaks');
    eq(Rx.code("a'", '', 'js', "x'\\n").code, "const result = text.replace(/a'/, 'x\\'\\n');", 'JavaScript: quotes in the replacement');
    check(/lookaround|look-ahead/.test(Rx.code('(?=a)', '', 'go', null).none) && /p\{/.test(Rx.code('\\p{L}', 'u', 'python', null).none), 'says what a language cannot do');
    function atom(d){const k=rnd(d>2?9:14);
     if(k<4)return pick(['a','b','ab','1','-','\\.','_',' ','"',"'",'/','`','~','#','\\\\','\\$','{','@','<']);
     return [()=>pick(['\\d','\\w','\\s','\\D','\\W','\\S','.','\\n','\\t','\\x41','\\u0062']),()=>pick(['[a-c]','[^a]','[\\w.-]','[^\\d\\s]','[-a]','[a\\]]','["\'`]','[a-z0-9_]','[/\\\\]','[&&|~]','[[]','[^]','[$^]']),()=>pick(['a','b','1']),()=>pick(['\\b','\\B','^','$']),()=>pick(['é','😀','ß']),
     ()=>'('+alt(d+1)+')',()=>'(?:'+alt(d+1)+')',()=>pick(['(?=','(?!'])+alt(d+1)+')',()=>pick(['(?<=','(?<!'])+pick(['a','ab','\\d','a|b','a|ab','\\w+'])+')',()=>'('+pick(['a','b','\\d','[ab]'])+')'+pick(['','x','.'])+'\\'+(1+rnd(2))][k-4]();}
    function seq(d){let s='';for(let i=0,n=1+rnd(4);i<n;i++){let a=atom(d);if(!/^(\\b|\\B|\^|\$|\(\?[=!<])/.test(a)&&rnd(3)==0&&!/\\\d$/.test(a))a+=pick(['*','+','?','{2}','{1,3}','{2,}','*?','+?','??','{1,2}?']);s+=a}return s}
    function alt(d){let s=seq(d);while(rnd(4)==0)s+='|'+seq(d);return s}
    const texts=['ab a1b-2_ ABab"\'/`~#\\$x{1}@<aab>  b.b','aab\nab1 a.b\n\n1a-1b\taa','bab😀é1 éa ß~~ b😀b','a','  aaa111bbb&&||[[]]^^ 12:34',"it's \"a\" `b` \\a\\b/a/b"];
    const hand=['(\\d{4})-(\\d\\d)','(?<y>\\d+)[:-](?<m_x>\\d+)','(?<q>["\'`]).*?\\k<q>','a{,2}','x{1}','[^]+?b','\\bab\\b','(a)|(b)','(?:(a)|b)+','^a|b$','\\p{L}+','\\p{Lu}','\\p{Script=Latin}+','[\\p{L}\\d]+'];
    const dir = mkdtempSync(join(tmpdir(), 'rx-'));
    const cases=[];const N=500;
    for(let i=0;cases.length<N&&i<N*30;i++){const p=i<hand.length?hand[i]:alt(0);const flags=(rnd(5)?'g':'')+(rnd(3)?'':'i')+(rnd(3)?'':'m')+(rnd(4)?'':'s')+(/[^\x00-\x7f]|p\{/.test(p)||rnd(3)==0?'u':'');
     const F=[...'gimsuy'].filter(x=>flags.includes(x)).join('');if(!Rx.read(p,F).ok)continue;const ast=Rx.parse(p,F);
     const repl=rnd(2)?null:pick(['<$&>','[$1]','$1$2','$2-$1\\n','$$1 "x"','\\\\$&\'`','$10','${1}','x$&0','\\$1','$1é\\t','@$&%d'])+(ast.names[1]?'$<'+ast.names[1]+'>':'');
     cases.push({p,F,repl,text:texts[rnd(texts.length)]});}
        const run=(cmd,args,o={})=>cp.spawnSync(cmd,args,{encoding:'utf8',maxBuffer:1e9,cwd:dir,...o});
    const lists={};for(const L of ['python','php','java','go'])lists[L]=cases.map((k,i)=>({...k,i,r:Rx.code(k.p,k.F,L,k.repl)}));
    const usable=k=>k.r.code&&!k.r.notes.some(n=>/empty matches|inside a repeat|alike/.test(n))&&!(/😀/.test(k.text)&&!k.F.includes('u'))&&!(k.r.notes.length&&/[^\x00-\x7f]/.test(k.text)&&/\\[wWdDbB]/.test(k.p));
    const want=k=>{const g=k.F.includes('g');if(k.repl!==null)return k.text.replace(new RegExp(k.p,k.F),Rx.unescape(k.repl));const m=g?[...k.text.matchAll(new RegExp(k.p,k.F))].map(m=>m[0]):[(k.text.match(new RegExp(k.p,k.F))||[''])[0]];return m};
    function judge(L, out, err) {
            const got = new Map(out.split('\n').filter(l => l[0] === '[').map(l => JSON.parse(l)));
            const bad = [], run = lists[L].filter(usable);
            for (const k of run) if (JSON.stringify(got.get(k.i)) !== JSON.stringify(want(k))) bad.push(`${k.p} /${k.F} ${JSON.stringify(k.repl)} in ${JSON.stringify(k.text)}: want ${JSON.stringify(want(k))}, got ${JSON.stringify(got.get(k.i))}\n          ${k.r.code}`);
            check(run.length > 120 && !bad.length, `${L}: ${run.length} pieces of code find and replace what JavaScript does`, (bad.length + ' differ. ' + bad.slice(0, 3).join('\n          ') + (bad.length ? err.slice(0, 400) : '')));
        }
    const J=JSON.stringify;
    if (has('python3')) {const py='import json\n'+lists.python.filter(usable).map(k=>`text=json.loads(${J(J(k.text))})\ntry:\n${k.r.code.split('\n').map(l=>' '+l).join('\n')}\n v=${k.repl!==null?'result':k.F.includes('g')?'matches':'[match.group() if match else ""]'}\nexcept Exception as e: v="ERR "+str(e)\nprint(json.dumps([${k.i},v]))`).join('\n');fs.writeFileSync(dir+'/t.py',py);const r=run('python3',['-I','t.py']);judge('python',r.stdout,r.stderr)}
    if (has('php')) {const b=s=>`base64_decode('${Buffer.from(s).toString('base64')}')`;const ph='<?php\n'+lists.php.filter(usable).map(k=>`$text=${b(k.text)};$matches=[[]];$match=[];$result=null;\n${k.r.code}\necho json_encode([${k.i},${k.repl!==null?'$result':k.F.includes('g')?'$matches[0]':'[$match[0] ?? ""]'}], JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE),"\\n";`).join('\n');fs.writeFileSync(dir+'/t.php',ph);const r=run('php',['t.php']);judge('php',r.stdout,r.stdout.split('\n').filter(l=>l[0]!=='[').join('\n'))}
    const js=s=>'"'+[...s].map(c=>c==='\n'?'\\n':c==='\t'?'\\t':/["\\]/.test(c)?'\\'+c:c).join('')+'"';
    if (has('javac')) {const ja='import java.util.*;import java.util.regex.*;\npublic class T{static String q(String s){StringBuilder b=new StringBuilder("\\"");for(char c:s.toCharArray()){if(c<32||c>126||c==34||c==92)b.append(String.format("\\\\u%04x",(int)c));else b.append(c);}return b+"\\"";}\n'+lists.java.filter(usable).map(k=>`static void f${k.i}(){String v;String text=${js(k.text)};try{${k.r.code}\n${k.repl!==null?'v=q(result);':k.F.includes('g')?'StringJoiner j=new StringJoiner(",","[","]");for(String m:matches)j.add(q(m));v=j.toString();':'v="["+q(found?matcher.group():"")+"]";'}}catch(Exception e){v=q("ERR "+e);}System.out.println("[${k.i},"+v+"]");}`).join('\n')+'\npublic static void main(String[] a){'+lists.java.filter(usable).map(k=>`f${k.i}();`).join('')+'}}';fs.writeFileSync(dir+'/T.java',ja);const r=run('javac',['-encoding','UTF-8','T.java']);const q=run('java',['-Dfile.encoding=UTF-8','T']);judge('java',q.stdout,r.stderr+q.stderr)}
    if (has('go')) {const go='package main\nimport ("encoding/json";"fmt";"regexp")\nfunc p(i int,v any){b,_:=json.Marshal([]any{i,v});fmt.Println(string(b))}\n'+lists.go.filter(usable).map(k=>`func f${k.i}(){defer func(){if e:=recover();e!=nil{p(${k.i},fmt.Sprint("ERR ",e))}}()\ntext:=${js(k.text)}\n${k.r.code}\n${k.repl!==null?`p(${k.i},result)`:k.F.includes('g')?`if matches==nil{matches=[]string{}}\np(${k.i},matches)`:`p(${k.i},[]string{match})`}}`).join('\n')+'\nfunc main(){'+lists.go.filter(usable).map(k=>`f${k.i}()`).join(';')+'}';fs.writeFileSync(dir+'/main.go',go);const r=run('go',['run','main.go'],{env:{...process.env,GOFLAGS:'',GO111MODULE:'off'}});judge('go',r.stdout,r.stderr)}
    rmSync(dir, {recursive: true});
}

if (want_('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const URL_ = `http://127.0.0.1:${server.address().port}/tools/regex_tester.html`, browser = await chromium.launch(), errors = [];
    const open = async (vp = {width: 1280, height: 800}, hash = '') => {
        const c = await browser.newContext({viewport: vp, isMobile: vp.width < 500, hasTouch: vp.width < 500, permissions: ['clipboard-read', 'clipboard-write']}), p = await c.newPage();
        await c.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => r.abort());
        p.on('pageerror', e => errors.push(e.message));
        await p.goto(URL_ + hash); await p.waitForFunction(() => document.querySelector('#status strong')?.textContent);
        return p;
    };
    const status = p => p.textContent('#status strong'), marks = p => p.$$eval('#text-back mark', l => l.map(m => m.textContent)), clip = p => p.evaluate(() => navigator.clipboard.readText());
    const notes = p => p.innerText('#notes');
    const until = async (p, s) => { try { await p.waitForFunction(s => document.querySelector('#status strong')?.textContent.startsWith(s), s, {timeout: 4000}); } catch { check(false, `waited for “${s}”`, await status(p)); } };

    await Promise.all([
        (async () => {
            const p = await open(); await until(p, '2 matches');
            eq(await marks(p), ['anna.berg@example.com', 'help@shop.example.org'], 'the example is marked on arrival');
            eq(await p.$$eval('#matches-list tr:first-child td', l => l.map(e => e.textContent)), ['1', 'anna.berg@example.com', 'anna.berg', 'example.com', '11–32'], 'a row with its groups');
            await p.click('#regex'); await p.waitForTimeout(80); await p.keyboard.type('a '); await p.fill('#test-text', 'a b ab a c'); await until(p, '2 matches');
            eq([await p.inputValue('#regex'), await marks(p)], ['a ', ['a ', 'a ']], 'typing replaces the example, and the space at the end counts');
            check(await p.locator('#pat-back .sp').count() === 1, 'the space is in sight');
            await p.fill('#regex', '/api/'); await p.fill('#test-text', '/api/ api'); await until(p, '1 match');
            eq([await p.inputValue('#regex'), await marks(p)], ['/api/', ['/api/']], 'slashes that are typed stay');
            await p.fill('#regex', '(ab'); await until(p, 'This “(”'); eq([await marks(p), await p.locator('#pat-back .err').textContent()], [[], '('], 'a fault is underlined, no old marks stay');
            await p.fill('#regex', 'x*'); await p.fill('#test-text', 'axb'); await until(p, '4 matches'); check(await p.locator('#text-back mark.z').count() === 3, 'empty matches are drawn');
            await p.fill('#regex', '\\d+'); await p.fill('#test-text', 'no 12, 345'); await p.fill('#regex', '\\d+$'); await until(p, '1 match'); await p.fill('#regex', 'NO'); await until(p, 'No match');
            await p.click('text=Ignore capitals (i)'); await until(p, '1 match'); check(/Undo/.test(await notes(p)), 'a cure can be taken back'); await p.click('#notes >> text=Undo'); await until(p, 'No match');
            await p.fill('#test-text', 'in 555-12'); await p.fill('#regex', '\\d{3}-\\d{4}'); await p.waitForSelector('mark.near'); eq(await marks(p), ['555-12'], 'the place where it stops is marked'); check(/needs at least 4 and gets 2/.test(await notes(p)), 'and named');
            await p.fill('#test-text', 'ab-1\nab-22\nxy-333'); await p.fill('#regex', '^[a-z]+-\\d{2,}$'); await until(p, 'No match'); await p.waitForSelector('#notes >> text=Let ^ and $'); await p.click('#notes >> text=Let ^ and $'); await until(p, '2 matches');
            await p.evaluate(() => { const f = document.getElementById('test-text'); f.focus(); f.setSelectionRange(2, 2); f.dispatchEvent(new Event('click', {bubbles: true})); }); await p.waitForSelector('#line >> text=Line 1:'); check(/needs at least 2 and gets 1/.test(await p.innerText('#line')), 'a line that is left out says why', await p.innerText('#line'));
            await p.fill('#test-text', 'v 1.2 3.4'); await p.fill('#regex', '\\d.\\d'); await until(p, '2 matches'); await p.click('text=Make it a real dot'); eq(await p.inputValue('#regex'), '\\d\\.\\d', 'a real dot on demand');
        })(),
        (async () => {   // pasting, copying, code, replacing
            const p = await open(); const paste = async s => { await p.evaluate(s => navigator.clipboard.writeText(s), s); await p.click('#regex'); await p.keyboard.press('Control+a'); await p.keyboard.press('Control+v'); await p.waitForTimeout(150); };
            await paste('/(HELP|tom)\\b/i\n'); eq([await p.inputValue('#regex'), await p.textContent('#fl')], ['(HELP|tom)\\b', 'i'], '/…/i pasted'); await until(p, '1 match'); check(/g is off/.test(await p.textContent('#status')), 'says why it is only one');
            await p.click('#notes >> text=Undo'); eq([await p.inputValue('#regex'), await p.textContent('#fl')], ['/(HELP|tom)\\b/i', 'g'], 'and taken literally on demand');
            await paste('(?i)(?P<n>HELP|reilly)'); await p.click('text=Rewrite for JavaScript'); await until(p, '2 matches'); eq([await p.inputValue('#regex'), await p.textContent('#fl')], ['(?<n>HELP|reilly)', 'gi'], 'Python’s way rewritten');
            await p.click('#copy-list'); await p.waitForTimeout(100); eq(await clip(p), 'help\nReilly', 'copy matches'); await p.click('#copy-groups'); await p.waitForTimeout(100); eq(await clip(p), 'help\nReilly', 'copy the groups alone'); await p.click('#copy-table'); await p.waitForTimeout(100); eq(await clip(p), 'Match\tn\nhelp\thelp\nReilly\tReilly', 'copy with groups');
            await p.click('#t-replace'); await p.fill('#replacement-text', '<$<n>>\\n'); await p.waitForFunction(() => document.querySelector('#replace-output').textContent.includes('<help>\n@')); await p.click('#copy-out'); await p.waitForTimeout(100); check((await clip(p)).includes('<help>\n@shop'), 'replace and copy');
            await p.fill('#replacement-text', '\\1'); await p.click('text=Change it'); eq(await p.inputValue('#replacement-text'), '$1', '\\1 becomes $1');
            await p.click('#t-code'); await p.click('[data-lang=python]'); check((await p.textContent('#code')).includes('pattern.sub(r"\\g<1>", text)'), 'Python code');
            await p.click('#link'); await p.waitForTimeout(100); const link = await clip(p); check(link.includes('#p='), 'a link', link);
            const q = await open(undefined, '#' + link.split('#')[1]); await until(q, '2 matches'); eq([await q.inputValue('#regex'), await q.textContent('#fl'), await q.inputValue('#replacement-text'), (await q.inputValue('#test-text')).length], [await p.inputValue('#regex'), 'gi', '$1', (await p.inputValue('#test-text')).length], 'the link brings all of it');
            await p.reload(); await until(p, '2 matches'); eq([await p.inputValue('#regex'), await p.inputValue('#replacement-text')], ['(?<n>HELP|reilly)', '$1'], 'still there after a reload');
            // Ctrl+C is the browser's: a marked piece, not the whole text
            await p.click('#t-matches'); await p.evaluate(() => { document.activeElement.blur(); getSelection().selectAllChildren(document.querySelector('#matches-list td.m')); }); await p.keyboard.press('Control+c'); await p.waitForTimeout(100); eq((await clip(p)).trim(), 'help', 'Ctrl+C copies what is marked');
        })(),
        (async () => {   // a search without an end, and a large text
            const p = await open(); await p.fill('#test-text', 'a'.repeat(40) + 'b'); await p.fill('#regex', '(a+)+$'); await until(p, 'Stopped'); check((await notes(p)).includes('(a+)+'), 'names the repeat inside the repeat', await notes(p));
            await p.fill('#regex', 'a+'); await until(p, '1 match');
            // Playwright's fill() types it line by line, which takes any text area a minute
            await p.evaluate(() => { const f = document.getElementById('test-text'); f.value = 'word 12 and more\n'.repeat(12000); f.dispatchEvent(new Event('input', {bubbles: true})); }); await until(p, '12,000 matches'); const t = Date.now(); await p.fill('#regex', '\\w+'); await until(p, '48,000 matches'); check(Date.now() - t < 2500, `200,000 characters answered in ${Date.now() - t} ms`); check(await p.locator('#text-back mark').count() <= 2000, 'marks are limited');
        })(),
        (async () => {   // a phone: size, both layers in step
            const p = await open({width: 390, height: 664});
            for (const t of ['Lines with a problem', 'Commas for thousands', 'IP address (IPv4)', 'E-mail address']) {
                await p.selectOption('#examples', {label: t}); await p.waitForTimeout(250);
                const m = await p.evaluate(() => ['regex', 'test-text'].map(i => { const f = document.getElementById(i); return [f.scrollHeight - f.clientHeight, f.scrollHeight - f.previousElementSibling.scrollHeight]; }).concat([[document.documentElement.scrollWidth - innerWidth]]));
                eq(m, [[0, 0], [0, 0], [0]], t + ': both layers equally high, nothing sticks out');
            }
            for (const o of await p.$$eval('#examples option', l => l.map(o => o.value).filter(Boolean))) { await p.selectOption('#examples', o); await p.waitForTimeout(120); check(/^\d+ match/.test(await status(p)), 'example ' + o + ' finds something', await status(p)); }
            const top = await p.evaluate(() => document.querySelector('#big').getBoundingClientRect().top + scrollY); check(top < 420, 'the text begins on a phone’s first screen', top);
        })()
    ]).catch(e => check(false, 'the page', e.message.slice(0, 400)));
    eq(errors, [], 'no errors');
    await browser.close(); server.close();
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
