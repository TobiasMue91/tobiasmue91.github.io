#!/usr/bin/env node
// Test suite for tools/latex_editor.html.
//
// The editor makes two promises that nothing on the page can show to be kept: what stands on the paper
// is what a real LaTeX would print, and what it calls a problem is one. Both are judged here by pdfLaTeX
// itself. Its answers are written down in test/latex_editor_golden.json, so the suite runs without it:
//
//   print      documents of every kind the page claims to know (numbers, references, lists, tables, bibliographies in
//              ten styles, floats, reports, slides, German) print the same words, numbers and marks in the same order as pdfLaTeX
//   mistakes   227 slips people make: where pdfLaTeX stops, the page says so, and where it does not, the page is quiet.
//              A name the page does not know is only a hint, never an error (LOOSE below lists those)
//   fixes      every one-press fix makes the problem it stands beside go away, in the page's eyes
//   safe       nothing out of a document runs: no script, no javascript: link, no handler
//   endure     damaged documents (random cuts, stray marks) never throw, hang or leave the core's own marks in the text;
//              the seeds are fixed, --seed=<n> tries others
//   page       in Chromium: typing, pairs, Enter, suggestions, inserts, Fix and Ctrl+Z, templates, opening .tex/.bib/pictures/.zip,
//              saving (.tex, and a .zip that opens again), the old editor's saved documents, two-way jumps, phone, printing to A4 pages
//
//   node test/latex_editor.mjs                    # everything that can run here
//   node test/latex_editor.mjs print mistakes     # named suites only
//   node test/latex_editor.mjs --record           # ask pdfLaTeX, bibtex and biber again (TeX Live with latex-extra, science,
//                                                 # publishers, lang-german) and write the golden file; then read its diff
//
// `print` and `mistakes` need KaTeX to tell a wrong formula: npm i --no-save katex@0.19.2 (else they are skipped, not passed);
// with it the page suite gets KaTeX from there too, else from jsDelivr.

import {readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync, statSync} from 'fs';
import {fileURLToPath, pathToFileURL} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {spawnSync, spawn} from 'child_process';
import {createRequire} from 'module';
import {createServer} from 'http';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..'), GOLD = join(HERE, 'latex_editor_golden.json');
const args = process.argv.slice(2), opt = n => (args.find(a => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
const PAGE = opt('page') || join(ROOT, 'tools/latex_editor.html'), html = readFileSync(PAGE, 'utf8');
const ALL = ['print', 'mistakes', 'fixes', 'safe', 'endure', 'page'], suites = args.filter(a => !a.startsWith('--')).length ? args.filter(a => !a.startsWith('--')) : ALL;
let katex = null, modules = '';
for (const p of [process.env.KATEX, join(ROOT, 'node_modules/katex')]) if (!katex && p && existsSync(join(p, 'dist/katex.js'))) { modules = p; katex = createRequire(pathToFileURL(join(p, 'x.js')))(join(p, 'dist/katex.js')); }

let pass = 0, fail = 0;
const ok = (yes, what, more = '') => { if (yes) pass++; else { fail++; console.log(`  ✗ ${what}${more ? '\n      ' + more : ''}`); } return yes; };

const box = vm.createContext({console, URL});
vm.runInContext(/<script id="core">([\s\S]*?)<\/script>/.exec(html)[1] + ';this.LaTeX = LaTeX;', box);
const math = (tex, display) => {
    const o = {displayMode: display, strict: false, trust: false};
    const say = tex.replace(/\\tag\*\{\$\\square\$\}/, ' ').replace(/\\tag\*\{([^}]*)\}/g, ' $1 ').replace(/\\tag\{([^}]*)\}/g, ' ($1) ').replace(/\\(log|sin|cos|lim|max|min)\b/g, ' $1 ').replace(/-/g, ' ').replace(/\\begin\{array\}\{\w*\}/g, ' ').replace(/\\(left|right)\s*\./g, ' ').replace(/\\(begin|end)\{[^}]*\}|\\[a-zA-Z]+|\\[\\,;!]|[&{}$^_~]/g, ' ').replace(/</g, '&lt;');
    try { if (katex) katex.renderToString(tex, {...o, throwOnError: true}); return {html: say}; } catch (e) { return {html: say, error: e.message, pos: e.position}; }
};
const compile = (files, more) => {
    box.files = typeof files === 'string' ? {'main.tex': {text: files}} : files; box.more = {main: 'main.tex', math, paper: 'a4', now: Date.UTC(2026, 11, 25), ...more};
    return vm.runInContext('LaTeX.compile(files, more)', box, {timeout: 6000});
};
const BIB = String.raw`@string{aw = "Addison-Wesley"}
@article{knuth84, author={Donald E. Knuth}, title={Literate Programming in {WEB}}, journal={The Computer Journal}, volume=27, number=2, pages={97--111}, year=1984, month=may}
@book{lamport, author="Leslie Lamport", title="A Document Preparation System", publisher=aw, address={Reading, Massachusetts}, edition={2nd}, year=1994}
@inproceedings{vaswani, author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki}, title={Attention Is All You Need}, booktitle={Advances in Neural Information Processing Systems}, pages={5998--6008}, year={2017}}
@phdthesis{goedel, author={G{\"o}del, Kurt}, title={On the Completeness}, school={University of Vienna}, year=1929}
@misc{web, author={van Rossum, Guido and others}, title={Python Site}, howpublished={Online}, note={Accessed 2024}, year=2020}
@article{two, author={Ada Lovelace and Charles Babbage}, title={Notes: The Engine}, journal={Memoirs}, year=1843}
`;

// ---------- pdfLaTeX ----------
// Set so that its words can be compared: no page numbers, no hyphens, letters that can be read back.
const PLAIN = '\\usepackage[T1]{fontenc}\\usepackage{lmodern}\\input{glyphtounicode}\\pdfgentounicode=1 \\year=2026 \\month=12 \\day=25 \\AtBeginDocument{\\pagenumbering{gobble}\\hyphenpenalty10000 \\exhyphenpenalty10000 \\sloppy}\n';
async function tex(src, {plain = true, bib = ''} = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'latex-')), run = (c, a) => new Promise(r => { const p = spawn(c, a, {cwd: dir, stdio: 'ignore'}), t = setTimeout(() => p.kill(), 40000); p.on('close', () => { clearTimeout(t); r(); }); p.on('error', e => { throw e; }); });
    writeFileSync(join(dir, 'main.tex'), plain ? src.replace(/^(\\documentclass.*)$/m, '$1\n' + PLAIN) : src);
    writeFileSync(join(dir, 'refs.bib'), BIB);
    const go = () => run('pdflatex', ['-interaction=nonstopmode', 'main']);
    await go();
    if (bib) await run(bib, ['main']);
    if (plain) { await go(); await go(); }
    const log = existsSync(join(dir, 'main.log')) ? readFileSync(join(dir, 'main.log'), 'latin1') : '';
    let text = '';
    if (plain) { spawnSync('pdftotext', ['-raw', '-enc', 'UTF-8', 'main.pdf', 'out.txt'], {cwd: dir}); text = readFileSync(join(dir, 'out.txt'), 'utf8'); }
    rmSync(dir, {recursive: true});
    return {text, error: (/^!(?!  ==>).*$/m.exec(log) || [''])[0], lost: /undefined (references|citations)|multiply.defined/.test(log)};
}
// Only what is printed counts, not the blanks between; the signs inside formulas are KaTeX's business.
const squeeze = s => s.normalize('NFKC').replace(/▶/g, '•').replace(/\u0338=?|[^\p{L}\p{N}!-~\s“”‘’„–—§©£•…′]|[\u0370-\u03ff]/gu, '').replace(/(?:\. ?){4,}/g, '').replace(/−/g, '-').replace(/[′']/g, '’').replace(/\s|\u00ad|\u200b/g, '');
const printed = r => squeeze(r.blocks.join('\n').replace(/<[^>]*>/g, m => /^<\/?(sup|sub|a|i|b|span)/.test(m) ? '' : ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));

// ---------- the cases ----------
const cases = readFileSync(join(HERE, 'latex_editor_cases.txt'), 'utf8').replace(/^#.*\n/gm, '').split(/^== /m).slice(1).map(c => { const [, name, bib, body] = /^(\S+) ?(\S*)\n([\s\S]*)$/.exec(c); return {name, bib, tex: body.trimEnd() + '\n'}; });
const documents = cases.filter(c => c.name !== 'mistakes'), mistakes = [];
{ let cur = ''; for (const l of cases.find(c => c.name === 'mistakes').tex.trimEnd().split('\n')) { cur += (cur ? '\n' : '') + l; const m = /^([\s\S]*)\|\|([^|]*)$/.exec(cur); if (m) { mistakes.push({src: m[1], pre: m[2], tex: `\\documentclass{article}\n${m[2] ? m[2] + '\n' : ''}\\begin{document}\n${m[1]}\n\\end{document}\n`}); cur = ''; } } }
// The page's own example and templates have to be flawless LaTeX.
const own = vm.runInNewContext(/\/\/ -+ examples -+\n([\s\S]*?)\/\/ -+ the document:/.exec(html)[1] + ';[["Example", "", EXAMPLE], ...TEMPLATES]', {});
for (const [name, , t] of own) documents.push({name: 'page: ' + name, bib: '', tex: t.replace(/\\sqrt/g, '\\overline').replace(/\\(left|right)([()])/g, '$2').replace(/\\(int|sum|lim)(_\{[^}]*\}|_.)?(\^\{[^}]*\}|\^.)?/g, '').replace(/\\begin\{cases\}/g, '\\begin{array}{ll}').replace(/\\end\{cases\}/g, '\\end{array}')});      // a PDF spells roots, tall brackets and the limits of a sum in an order of its own

if (args.includes('--record')) {
    const work = [...documents.map(d => async () => [d.name, squeeze((await tex(d.tex, {bib: d.bib})).text), (await tex(d.tex, {plain: false})).error]), ...mistakes.map((m, i) => async () => { const r = await tex(m.tex, {plain: false}); return [i, r.error || (r.lost ? 'lost' : '')]; })];
    const out = {documents: {}, mistakes: {}};
    let k = 0;
    await Promise.all(Array.from({length: 4}, async () => { while (k < work.length) { const [n, a, e] = await work[k++](); if (typeof n === 'string') { out.documents[n] = a; if (e) console.log(`${n}: ${e}`); } else out.mistakes[mistakes[n].src + '||' + mistakes[n].pre] = a; } }));
    const sort = (o, keys) => Object.fromEntries(keys.map(x => [x, o[x]]));
    writeFileSync(GOLD, JSON.stringify({documents: sort(out.documents, documents.map(d => d.name)), mistakes: sort(out.mistakes, mistakes.map(m => m.src + '||' + m.pre))}, null, 1) + '\n');
    console.log(`asked pdfLaTeX for ${documents.length} documents and ${mistakes.length} mistakes`);
    process.exit(0);
}
const gold = JSON.parse(readFileSync(GOLD, 'utf8'));
const bibs = {'refs.bib': {text: BIB}};

// Where the page says less than pdfLaTeX: a name, a file or a counter that one of the visitor's own packages may bring is only hinted at;
// the rest are rare slips it does not notice.
const LOOSE = Object.fromEntries([
    ...[String.raw`\foo{x}||`, String.raw`$\undefinedthing$||`, String.raw`\includegraphics{x}||`, String.raw`\begin{foo}x\end{foo}||`, String.raw`\renewcommand{\zzz}{x}||`, String.raw`\zz||`, String.raw`\R||`, String.raw`\begin||`,
        String.raw`\includegraphics[width=5cm]{nofile}||\usepackage{graphicx}`, String.raw`\input{nofile}||`, String.raw`\setcounter{foo}{1}||`].map(k => [k, 'hint']),
    [String.raw`\newtheorem{th}{T}\begin{th}a\end{th}||`, 'an environment named like an accent'],
    [String.raw`$\begin{array}{c}a&b\end{array}$||`, 'KaTeX takes more columns than announced'], [String.raw`\textwidth||`, 'a length printed as text'], [String.raw`\vspace{a}||`, 'no length'],
    [String.raw`\begin{minipage}a\end{minipage}||`, 'the width forgotten'], [String.raw`\begin{subfigure}{3cm}a\end{subfigure}||\usepackage{subcaption}`, 'outside of a figure']
]);

const SUITES = {
    print() {
        for (const d of documents) {
            const r = compile({'main.tex': {text: d.tex}, ...bibs}), mine = printed(r), his = gold.documents[d.name];
            if (his === undefined) { ok(false, `${d.name} is not in the golden file: --record`); continue; }
            let i = 0;
            while (i < mine.length && mine[i] === his[i]) i++;
            ok(mine === his, `${d.name} prints what pdfLaTeX prints`, `page:  …${mine.slice(Math.max(0, i - 25), i + 60)}\n      LaTeX: …${his.slice(Math.max(0, i - 25), i + 60)}`);
            const wrong = r.problems.filter(p => p.kind === 'error');
            ok(!wrong.length, `${d.name} has no false alarm`, wrong.slice(0, 3).map(p => p.line + ': ' + p.msg).join(' | '));
        }
    },
    mistakes() {
        for (const m of mistakes) {
            const key = m.src + '||' + m.pre, his = gold.mistakes[key], r = compile(m.tex), errors = r.problems.filter(p => p.kind === 'error');
            if (his === undefined) { ok(false, `${key} is not in the golden file: --record`); continue; }
            const stops = !!his && his !== 'lost', said = r.problems.map(p => `${p.kind}: ${p.msg}`).join(' | ') || 'nothing';
            if (LOOSE[key] === 'hint') ok(!errors.length && r.problems.length, `${key}: a hint, not an error`, said);
            else if (LOOSE[key]) ok(stops && !errors.length, `${key}: known to go unsaid (${LOOSE[key]}); if it is said now, take it off the list`, said);
            else if (his === 'lost') ok(r.problems.length, `${key}: a lost reference is said`, said);
            else ok(stops === !!errors.length, `${key}: ${stops ? 'stops' : 'does not stop'} pdfLaTeX`, `LaTeX: ${his || 'no error'}\n      page:  ${said}`);
        }
    },
    fixes() {
        let n = 0;
        for (const m of mistakes) {
            const r = compile(m.tex);
            for (const p of r.problems) if (p.fix) {
                n++;
                const f = p.fix, t = m.tex.slice(0, f.from) + f.text + m.tex.slice(f.to), again = compile(t);
                ok(f.file === 'main.tex' && again.problems.length < r.problems.length, `"${f.label}" mends ${JSON.stringify(m.src)}`, `was: ${p.msg}\n      now: ${again.problems.map(x => x.msg).join(' | ')}`);
            }
        }
        ok(n > 25, 'and there are many of them', String(n));
    },
    safe() {
        const run = String.raw`\href{javascript:alert(1)}{a} \url{javascript:alert(2)} \href{data:text/html,<script>alert(3)</script>}{b} <img src=x onerror=alert(4)> \textbf{<script>alert(5)</script>} \verb|<svg onload=alert(6)>| \textcolor{red;background:url(//x.y)}{c} \includegraphics{"onerror="alert(7)} \label{"><b onclick=alert(8)>}\ref{"><b onclick=alert(8)>} \href{https://x.y/"onmouseover="alert(9)}{d} \begin{itemize}\item[<i onclick=1>] x\end{itemize}`;
        const page = compile({'main.tex': {text: `\\documentclass{article}\\title{<script>1</script>}\\begin{document}\\maketitle ${run}\n\\section{<img src=x onerror=1>}\\cite{"><u onclick=1>}\\bibliography{refs}\\begin{lstlisting}\n<script>x</script>\n\\end{lstlisting}\\end{document}`}, 'refs.bib': {text: '@misc{"><u onclick=1>, title={<script>1</script>}, url={javascript:alert(1)}, author={<b onclick=1>}}'}}).blocks.join('');
        const tags = page.match(/<[a-z][^>]*>/gi) || [];
        ok(!tags.some(t => /^<(script|iframe|object|embed|style|link|base|form)/i.test(t)), 'no tag that runs or loads', tags.find(t => /^<(script|iframe|style)/i.test(t)));
        ok(!tags.some(t => /\son\w+\s*=/i.test(t.replace(/"[^"]*"/g, '""'))), 'no handler', tags.find(t => /\son\w+\s*=/i.test(t.replace(/"[^"]*"/g, '""'))));
        ok(!/(href|src)="\s*(javascript|data:text|vbscript)/i.test(page), 'no link that runs');
        ok(!/url\(/i.test((page.match(/style="[^"]*"/g) || []).join('')), 'no address in a style');
    },
    endure() {
        // a macro that calls itself and leaves an open formula behind each time once held the page for minutes; compile() gives up after 6 s
        { let r = null; try { r = compile('\\documentclass{article}\\newcommand{\\b}[2]{\\b{#1}\\[{#2}#2}\\begin{document}\\b{x}y\\end{document}'); } catch { /* said below */ } ok(r && r.problems.some(p => p.kind === 'error'), 'a macro without an end is cut short and said'); }
        let seed = +opt('seed') || 1, slow = 0;
        const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }, any = a => a[Math.floor(rnd() * a.length)];
        const bits = ['{', '}', '$', '$$', '\\', '&', '#', '%', '^', '_', '~', '[', ']', '\\begin{', '\\end{', '\\begin{tabular}{c}', '\\end{document}', '\\item', '\\\\', '\n\n', '\\def\\a{\\a}\\a', '\\newcommand{\\b}[2]{\\b{#1}{#2}#2}\\b{x}', '"', '\\[', '\\]', '\\verb|', '\\left(', '\\label{', '\\cite{', 'é', '😀', '\0', '\ud800', '\\newcommand', '\\if', '\\else', '\\fi', '\\input{main}'];
        const whole = ['', ' ', '\n\n\n', '{'.repeat(5000), '\\begin{itemize}'.repeat(400), '$', '\\', 'just words, no LaTeX at all', '\ufeff\\documentclass{article}\r\n\\begin{document}\r\nWindows\r\n\\end{document}\r\n', 'a '.repeat(200000), '\\def\\a{\\a\\a}\\a', '\\def\\a{\\b}\\def\\b{\\a}\\a', 'x\n\n'.repeat(20000)];
        for (let i = 0; i < 1500 + whole.length; i++) {
            let d = i < whole.length ? whole[i] : any(documents).tex;
            if (i >= whole.length) for (let k = 1 + Math.floor(rnd() * 4); k--;) { const p = Math.floor(rnd() * d.length), w = rnd(), q = Math.floor(rnd() * d.length); d = w < .25 ? d.slice(0, p) : w < .55 ? d.slice(0, p) + d.slice(p + 1 + Math.floor(rnd() * 6)) : w < .9 ? d.slice(0, p) + any(bits) + d.slice(p) : d.slice(0, p) + d.slice(q, q + 200) + d.slice(p); }
            const t = Date.now();
            let r = null, why = '';
            try { r = compile({'main.tex': {text: d}, 'refs.bib': {text: rnd() < .2 ? BIB.slice(0, Math.floor(rnd() * BIB.length)) : BIB}}, i < whole.length ? {} : {math: tex => ({html: ''})}); } catch (e) { why = e.message; }
            if (Date.now() - t > 2500) slow++;
            const h = r ? r.blocks.join('') : '';
            if (!r || /[\ue000-\ue004]/.test(h) || /undefined|\[object/.test(h)) ok(false, `document ${i}`, (why || h.match(/.{0,60}([\ue000-\ue004]|undefined|\[object).{0,60}/s)[0]) + '\n' + JSON.stringify(d.slice(0, 300))); else pass++;
        }
        ok(!slow, 'none takes longer than 2.5 seconds', String(slow));
        const w = compile('just words, no LaTeX at all');
        ok(/just words/.test(w.blocks.join('')) && !w.problems.some(p => p.kind === 'error' && !/document/.test(p.msg)), 'plain words are shown as they are');
    },
    async page() {
        let chromium;
        try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { return console.log('  (page: skipped, Playwright is not here)'); }
        const TYPES = {html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', woff2: 'font/woff2', txt: 'text/plain'};
        const server = createServer((q, r) => { const p = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream'}); r.end(p === join(ROOT, 'tools/latex_editor.html') ? readFileSync(PAGE) : readFileSync(p)); });
        await new Promise(f => server.listen(0, f));
        const at = `http://localhost:${server.address().port}/tools/latex_editor.html`, b = await chromium.launch(), dir = mkdtempSync(join(tmpdir(), 'latex-'));
        const visit = async (o = {}, before) => {
            const c = await b.newContext({viewport: {width: 1280, height: 800}, acceptDownloads: true, ...o.context}), p = await c.newPage(), wrong = [];
            p.on('pageerror', e => wrong.push(e.message));
            await p.route(/^https:/, r => {
                const u = r.request().url(), f = !o.offline && modules && /katex@0\.19\.2\/(.*)/.exec(u);
                if (f && existsSync(join(modules, f[1]))) return r.fulfill({body: readFileSync(join(modules, f[1])), contentType: TYPES[u.split('.').pop()] || 'application/octet-stream', headers: {'access-control-allow-origin': '*'}});
                return !modules && !o.offline && /jsdelivr/.test(u) ? r.continue() : r.abort();
            });
            if (before) { await p.goto(at.replace(/tools.*/, 'robots.txt')); await p.evaluate(before); }
            await p.goto(at, {waitUntil: 'domcontentloaded'});
            if (!o.offline) await p.waitForFunction(() => window.katex && document.querySelector('#preview .katex'), null, {timeout: 15000});
            const v = {c, p, wrong, src: () => p.inputValue('#typed'), paper: () => p.evaluate(() => document.getElementById('preview').innerText), state: () => p.textContent('#state'),
                async set(t) { await p.evaluate(t => { const T = document.getElementById('typed'); T.focus(); T.value = t; T.setSelectionRange(t.length, t.length); T.dispatchEvent(new Event('input', {bubbles: true})); }, t); await p.waitForTimeout(250); },
                async drop(files) { await p.setInputFiles('#tex-file', files.map(([name, body, mimeType = 'text/plain']) => ({name, mimeType, buffer: Buffer.from(body)}))); await p.waitForTimeout(500); },
                async saved(act) { const [d] = await Promise.all([p.waitForEvent('download'), act()]); const f = join(dir, d.suggestedFilename()); await d.saveAs(f); return [d.suggestedFilename(), readFileSync(f)]; }};
            return v;
        };
        const doc = body => `\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}\n`, PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAFCAYAAAB8ZH1oAAAAFElEQVR4nGNk+M/wnwEPYMInOVQVAACcoQQGQ7JyJQAAAABJRU5ErkJggg==', 'base64');
        const jobs = {
            async typing() {
                const v = await visit(), {p} = v;
                ok(await v.state() === 'No problems', 'the example has no problems', await v.state());
                if (katex) {
                    // pdfLaTeX squeezes nine of these terms onto its line of 345 points and reports eleven as 41 points too wide; ten (7 points) is within the tolerance
                    const sum = (n, e) => `\\begin{${e}} y = ${Array(n).fill('a^2+b_1').join('+')} \\end{${e}}`, long = async s => { await v.set(doc(s)); await p.waitForTimeout(900); return /wider than the text/.test(await p.textContent('#list')); };
                    ok(!await long(sum(9, 'equation')) && await long(sum(11, 'equation')), 'a formula that runs into the margin is said, one that LaTeX squeezes in is not');
                    await v.set('\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n\\begin{multline} a \\\\ b \\\\ c \\end{multline}\n\\end{document}'); await p.waitForTimeout(600);
                    const x = await p.evaluate(() => [...document.querySelectorAll('.ml .katex-base')].map(e => e.getBoundingClientRect().left));
                    ok(x.length === 3 && x[1] - x[0] > 100 && x[2] - x[1] > 100, 'multline: left, middle, right', x.join());
                }
                await v.set(''); await p.keyboard.type('\\begin{itemize'); await p.keyboard.type('}');
                ok(await v.src() === '\\begin{itemize}', 'a } typed over the one the page put there', await v.src());
                await p.keyboard.press('Enter'); await p.keyboard.type('one $x^2$');
                ok(await v.src() === '\\begin{itemize}\n  \\item one $x^2$\n\\end{itemize}', 'Enter closes the environment and starts an item', JSON.stringify(await v.src()));
                await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('two'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('after');
                ok(await v.src() === '\\begin{itemize}\n  \\item one $x^2$\n  \\item two\n\\end{itemize}\nafter', 'Enter gives the next item, and on an empty one leaves the list', JSON.stringify(await v.src()));
                await v.set(''); await p.keyboard.type('\\begin{itemize}\n\\item one\n\\begin{enumerate}\n\\item in\n\\end{enumerate}\n\\item two\n\\end{itemize}\nafter'); await p.waitForTimeout(30);
                ok(await v.src() === '\\begin{itemize}\n  \\item one\n  \\begin{enumerate}\n    \\item in\n  \\end{enumerate}\n  \\item two\n\\end{itemize}\nafter', 'somebody who types every \\item and \\end gets each of them once', JSON.stringify(await v.src()));
                await v.set('$'); await p.keyboard.type('x$'); ok(await v.src() === '$x$', 'a $ that ends a formula is not doubled', await v.src());
                await v.set(''); await p.click('#chips [aria-label="Fraction"]'); await p.keyboard.type('a}{b}');
                ok(await v.src() === '$\\frac{a}{b}$', 'braces typed over an inserted fraction step on', await v.src());
                await v.set('\\'); await p.keyboard.type('secti'); await p.waitForTimeout(60); await p.keyboard.press('Tab'); await p.keyboard.type('Plums');
                ok(await v.src() === '\\section{Plums}', 'Tab takes the first suggestion', await v.src());
                await v.set(doc('\\section{A}\\label{sec:plum}\nSee \\ref{sec')); const t = await v.src(); await p.evaluate(n => document.getElementById('typed').setSelectionRange(n, n), t.indexOf('\\ref{sec') + 8); await p.waitForTimeout(80);
                ok((await p.textContent('#chips')).includes('sec:plum'), 'a label is offered inside \\ref{');
                await v.set('say it loudly'); await p.evaluate(() => document.getElementById('typed').setSelectionRange(7, 13)); await p.keyboard.press('Control+b');
                ok(await v.src() === 'say it \\textbf{loudly}', 'Ctrl+B wraps what is selected', await v.src());
                await p.keyboard.press('Control+z');
                ok(await v.src() === 'say it loudly', 'and Ctrl+Z takes it back', await v.src());
                for (const n of ['Bold', 'Section', 'Fraction', 'Integral', 'Cases', 'Aligned equations', 'Bulleted list', 'Numbered list', 'Table', 'Gather', 'Matrix', 'Footnote']) {
                    await v.set('\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\nx \n\\end{document}'); await p.evaluate(() => { const T = document.getElementById('typed'), i = T.value.indexOf('x ') + 2; T.setSelectionRange(i, i); }); await p.waitForTimeout(60);
                    const chip = p.locator('#chips button', {hasText: ''}).and(p.locator(`[aria-label="${n}"]`)).or(p.locator('#chips button', {hasText: new RegExp(`^${n}$`)})).first();
                    await chip.click(); await p.keyboard.type("n"); await p.waitForTimeout(250);
                    const src = await v.src();
                    ok(/^x /m.test(src) && src.length > 74 && !compile(src).problems.some(q => q.kind === 'error'), `the ${n} button puts in what LaTeX takes`, JSON.stringify(src.slice(60)));
                }
                ok(!v.wrong.length, 'typing throws nothing', v.wrong[0]); await v.c.close();
            },
            async mending() {
                const v = await visit(), {p} = v;
                await v.set(doc('Only 50% of a_b.\n\n\\begin{itemize}\n\\item a\n\\end{itemise}')); await p.waitForTimeout(900);
                ok(/problem/.test(await v.state()), 'problems are counted', await v.state());
                const first = await v.src();
                await p.locator('#list li', {hasText: 'itemise'}).locator('.fix').click(); await p.waitForTimeout(200);
                ok((await v.src()).includes('\\end{itemize}') && await p.locator('#list li', {hasText: 'itemise'}).count() === 0, 'Fix mends the source and the line goes');
                await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
                ok(await v.src() === first, 'Ctrl+Z takes the fix back');
                await p.locator('#list li', {hasText: '%'}).locator('.go').click();
                ok(await p.evaluate(() => { const T = document.getElementById('typed'); return T.value.slice(0, T.selectionStart).split('\n').length; }) === 3, 'a problem leads to its line');
                await v.c.close();
            },
            async jumps() {
                const v = await visit(), {p} = v;
                await v.set(doc(Array.from({length: 80}, (_, i) => `\\section{Part ${i}}\nWords of part ${i}.\n`).join('\n')));
                await p.evaluate(() => { document.getElementById('desk').scrollTop = 0; const h = [...document.querySelectorAll('#preview .bk')].find(e => /Part 60$/.test(e.textContent.trim())); h.scrollIntoView(); });
                await p.locator('#preview .bk', {hasText: /Part 60$/}).dblclick(); await p.waitForTimeout(150);
                ok(await p.evaluate(() => { const T = document.getElementById('typed'); return T.value.slice(T.selectionStart).startsWith('\\section{Part 60}'); }), 'a double click on the page finds the source');
                await p.evaluate(() => { const T = document.getElementById('typed'), i = T.value.indexOf('Words of part 5.'); T.setSelectionRange(i, i); }); await p.waitForTimeout(150);
                ok(await p.evaluate(() => { const d = document.getElementById('desk').getBoundingClientRect(), e = document.querySelector('#preview .bk.on').getBoundingClientRect(); return e.top >= d.top - 2 && e.bottom <= d.bottom + 2; }), 'and the caret brings its place on the page into sight');
                await v.c.close();
            },
            async files() {
                const v = await visit(), {p} = v;
                await v.drop([['paper.tex', doc('\\input{part} \\cite{ada}\n\\includegraphics[width=2cm]{dot}\n\\bibliographystyle{plain}\\bibliography{refs}').replace('\\begin', '\\usepackage{graphicx}\n\\begin')]]);
                ok((await v.src()).includes('\\input{part}') && /part\.tex is not here/.test(await p.evaluate(() => { document.getElementById('more').click(); return document.getElementById('list').textContent; })), 'an opened file says which parts it lacks');
                await v.drop([['part.tex', 'Out of the other file.'], ['refs.bib', '@book{ada, author={Ada Lovelace}, title={Notes}, publisher={Taylor}, year=1843}'], ['dot.png', PNG, 'image/png']]);
                const s = (await v.paper()).replace(/\s+/g, ' ');
                ok(/Out of the other file\. \[1\]/.test(s) && /Ada Lovelace\. Notes\. Taylor, 1843/.test(s), 'which join it once they are opened', s);
                ok(await p.evaluate(() => { const i = document.querySelector('#preview img'); return i && i.naturalWidth === 10; }), 'a picture too');
                ok(await v.state() === 'No problems', 'and nothing is left to say', await v.state());
                const [name, zip] = await v.saved(() => p.click('#save'));
                ok(/\.zip$/.test(name) && zip.readUInt32LE(0) === 0x04034b50, 'several files are saved as a .zip', name);
                await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(900);
                ok(/Out of the other file/.test(await v.paper()) && await p.evaluate(() => !!document.querySelector('#preview img')?.naturalWidth), 'a reload brings all of it back, the picture too');
                await v.c.close();
                const w = await visit(); await w.p.setInputFiles('#tex-file', {name: 'all.zip', mimeType: 'application/zip', buffer: zip}); await w.p.waitForTimeout(600);
                ok(/Out of the other file\. \[1\]/.test(await w.paper()) && await w.p.evaluate(() => !!document.querySelector('#preview img')?.naturalWidth), 'the .zip opens again as it was');
                ok(!w.wrong.length && !v.wrong.length, 'files throw nothing', [...v.wrong, ...w.wrong][0]);
                await w.drop([['notes.docx', 'PK']]); ok(/could not be opened/.test(await w.p.textContent('#toast')), 'a file it cannot take is named');
                await w.c.close();
                const u = await visit(); await u.set(doc('\\maketitle Hello').replace('\\begin', '\\title{My Report: One}\n\\begin'));
                const [n, tex] = await u.saved(() => u.p.keyboard.press('Control+s'));
                ok(n === 'my_report_one.tex' && tex.toString() === await u.src(), 'Ctrl+S saves the .tex under its title', n);
                await u.c.close();
            },
            async kept() {
                const v = await visit(), {p} = v;
                await v.set(doc('Plums')); await p.waitForTimeout(800); await p.reload(); await p.waitForTimeout(500);
                ok((await v.src()) === doc('Plums'), 'what was written is there after a reload');
                await p.click('#new'); await p.click('#menu button:has-text("Letter")'); await p.waitForTimeout(300);
                ok((await v.src()).includes('{letter}'), 'a template opens');
                await p.click('#toast button'); await p.waitForTimeout(200);
                ok((await v.src()) === doc('Plums'), 'and Undo brings the old document back');
                await v.c.close();
                const o = await visit({}, () => { localStorage.setItem('latexeditor_content', '\\section{Older thesis} $x$'); });
                await o.p.click('#new'); await o.p.click('#menu button:has-text("Your saved document")'); await o.p.waitForTimeout(300);
                ok(/Older thesis/.test(await o.paper()) && await o.p.evaluate(() => localStorage.getItem('latexeditor_content')) !== null, 'what the older editor had saved can be opened, and stays');
                await o.c.close();
            },
            async bare() {
                const v = await visit({offline: true});
                await v.p.waitForTimeout(400);
                ok(/The question/.test(await v.paper()) && /\\sqrt/.test(await v.paper()) && !v.wrong.length, 'without KaTeX the text is there and formulas stand as their source', v.wrong[0]);
                ok(await v.state() === 'No problems', 'and are not called wrong', await v.state());
                await v.c.close();
            },
            async phone() {
                const v = await visit({context: {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true, deviceScaleFactor: 1}}), {p} = v;
                ok(await p.evaluate(() => document.documentElement.scrollWidth) === 390, 'nothing sticks out on a phone');
                const lines = await p.evaluate(() => { const e = document.querySelector('.ed').getBoundingClientRect(), d = document.getElementById('marks').children; return [...d].filter(x => { const r = x.getBoundingClientRect(); return r.top >= e.top && r.bottom <= e.bottom; }).length; });
                ok(lines >= 8, 'at least eight lines of source are in sight', String(lines));
                await v.set(doc('a')); await p.tap('#chips button:has-text("\\\\")');
                ok(/\\$/.test((await v.src()).trimEnd()), 'the key row types a backslash', JSON.stringify((await v.src()).slice(-20)));
                await v.set(doc('Words ')); await p.evaluate(() => { const T = document.getElementById('typed'), i = T.value.indexOf('Words ') + 6; T.setSelectionRange(i, i); }); await p.waitForTimeout(400);
                const row = () => p.evaluate(() => Math.round(document.getElementById('chips').getBoundingClientRect().top)), before = await row();
                await p.keyboard.type('\\begin{eq'); await p.waitForTimeout(2600);
                ok(await row() === before && await p.evaluate(() => document.body.classList.contains('typing')), 'the row of buttons stays where it is when a problem turns up', `${before} ${await row()}`);
                await p.tap('#done'); await p.waitForTimeout(300);
                ok(await p.isVisible('#pdf') && await p.locator('#list li').count() === 1, 'Done brings the buttons and the problems back', await p.evaluate(() => document.getElementById('say').innerText + '|' + document.body.className + '|' + document.activeElement.id));
                for (const [id, box, last] of [['#pdf', '#pdfbox', '#print'], ['#help', '#helpbox', '[data-close]']]) {
                    await p.tap(id); const r = await p.evaluate(([b, l]) => [...document.querySelectorAll(b + ' .row button')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.right <= innerWidth && r.bottom <= innerHeight]; }), [box, last]);
                    ok(r.length && r.every(x => x[0] >= 60 && x[1] >= 36 && x[2]), `every button of ${box} is there to be tapped`, JSON.stringify(r)); await p.keyboard.press('Escape');
                }
                await p.evaluate(() => scrollTo(0, 500)); await p.waitForTimeout(100); await p.reload(); await p.waitForTimeout(500);
                ok(await p.evaluate(() => scrollY) === 0, 'a reload opens at the top, where the editor is', String(await p.evaluate(() => scrollY)));
                await v.c.close();
            },
            async again() {
                const v = await visit(), {p} = v;
                await v.set(doc('The file my_file_name.txt')); await p.waitForTimeout(1900); await p.click('#list .fix'); await p.waitForTimeout(100); await p.click('#list .fix'); await p.waitForTimeout(100);
                ok((await v.src()).includes('my\\_file\\_name') && await v.state() === 'No problems', 'one button mends the same slip twice on a line', await v.src());
                await v.set('one\ntwo\nthree'); await p.evaluate(() => document.getElementById('typed').setSelectionRange(1, 6)); await p.keyboard.press('Control+/');
                ok(await v.src() === '% one\n% two\nthree', 'Ctrl+/ comments the selected lines', await v.src()); await p.keyboard.press('Control+/');
                ok(await v.src() === 'one\ntwo\nthree', 'and takes the marks away again', await v.src());
                await v.c.close();
            },
            async paper() {
                const v = await visit(), {p} = v;
                await p.click('#pdf'); const note = await p.textContent('#pdfnote'); await p.click('#paper'); await p.waitForTimeout(200);
                ok(note !== await p.textContent('#pdfnote') && /^\\documentclass\[(a4|letter)paper,11pt\]/.test(await v.src()), 'the paper can be changed before printing, in the source', (await v.src()).slice(0, 50)); await p.keyboard.press('Escape');
                await v.set(doc(Array.from({length: 12}, (_, i) => `\\section{Part ${i}}\n${'Words that fill the lines of a page. '.repeat(40)}\n`).join('\n')).replace('{article}', '[a4paper]{article}'));
                await p.emulateMedia({media: 'print'});
                const pdf = (await p.pdf({preferCSSPageSize: true})).toString('latin1'), box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(pdf), n = (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
                ok(box && Math.abs(box[1] - 595) < 2 && Math.abs(box[2] - 842) < 2, 'the PDF is A4 when the document says so', box && box[0]);
                ok(n >= 3 && n <= 8, 'and has as many pages as the text needs', String(n));
                ok(await p.evaluate(() => ['header', '.ed', '#say', '#chips'].every(s => { const e = document.querySelector(s); return !e || !e.getClientRects().length; })), 'without the editor around it');
                await v.c.close();
            }
        };
        const only = opt('only').split(',').filter(Boolean);
        await Promise.all(Object.entries(jobs).filter(([n]) => !only.length || only.includes(n)).map(async ([n, f]) => { try { await f(); } catch (e) { ok(false, `${n} broke off`, e.message.split('\n').slice(0, 3).join(' ')); } }));
        await b.close(); server.close(); rmSync(dir, {recursive: true});
    },
};
for (const s of suites) {
    const t = Date.now(), p = pass, f = fail;
    if (!SUITES[s]) { console.log(`no suite ${s}`); fail++; continue; }
    if (!katex && /print|mistakes/.test(s)) { console.log(`${s}: skipped, needs npm i --no-save katex@0.19.2`); continue; }
    await SUITES[s]();
    console.log(`${s}: ${pass - p} passed, ${fail - f} failed (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
