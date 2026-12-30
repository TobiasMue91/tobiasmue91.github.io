// Turns a folder of real documents into PDF with the Everything Converter and says which fail, take long, or lose words.
//   node .claude/skills/free-choice/probes/documents.mjs <folder> [out/]     docx, pptx, xlsx, odt, ods, rtf, epub in it and below; the PDFs go to out/ to be looked at
// The suite holds what its own dozen small documents promise; files from elsewhere find what nobody thought of. The test files of python-docx, python-pptx, openpyxl, odfpy, mammoth, docxtpl,
// EbookLib and unstructured are free and awkward: `pip download --no-binary :all: --no-deps <name>`, unpacked each into a folder of its own (untrusted: never run anything there). 143 of them take a minute.
// With LibreOffice installed (`soffice`) it does the same for the pages and prints where the numbers are far apart. Words are compared with pdftotext, if that is there. A file with nothing in it fails by right.
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {createRequire} from 'node:module';
import {serve} from './engines.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const [folder, given] = process.argv.slice(2);
if (!folder) { console.log('node documents.mjs <folder> [out/]'); process.exit(1); }
const out = given || mkdtempSync(join(tmpdir(), 'documents-')), KIND = /^\.(docx|pptx|xlsx|odt|ods|rtf|epub)$/i;
mkdirSync(join(out, 'office'), {recursive: true});
const files = readdirSync(folder, {recursive: true, withFileTypes: true}).filter(d => d.isFile() && KIND.test(extname(d.name))).map(d => join(d.parentPath || d.path, d.name)).sort();
const quiet = (cmd, ...a) => { try { return execFileSync(cmd, a, {stdio: ['ignore', 'pipe', 'ignore'], timeout: 90000}).toString(); } catch { return ''; } };
const count = pdf => +(/Pages:\s+(\d+)/.exec(quiet('pdfinfo', pdf)) || [])[1] || 0, words = pdf => quiet('pdftotext', pdf, '-').match(/[\p{L}\p{N}]{2,}/gu) || [];
const base = await serve(), browser = await chromium.launch(), said = [];

const convert = async () => {
    const reader = new FileReader(), node = inputFiles[0];
    if (node.unknown) return {error: node.unknown};
    updateFileTarget(node.id, 'application/pdf');
    const t = performance.now();
    await executeBatchChain();
    if (node.status !== 'done') return {error: node.errorMsg};
    await new Promise(go => { reader.onload = go; reader.readAsDataURL(node.convertedBlob); });
    return {ms: Math.round(performance.now() - t), notes: node.notes || [], pdf: reader.result.split(',')[1]};
};
const row = files.map((f, i) => [f, `${String(i).padStart(3, '0')}_${f.split('/').pop()}`]);
await Promise.all([0, 1, 2].map(async k => {
    let page;
    const open = async () => { await page?.close().catch(() => 0); page = await browser.newPage(); await page.goto(base + 'tools/everything_converter.html'); };
    await open();
    for (const [file, id] of row.filter((_, i) => i % 3 === k)) {
        try {
            await page.evaluate(() => resetAll());
            await page.setInputFiles('#fileInput', file);
            await page.waitForSelector('.file-card', {timeout: 8000});
            const r = await Promise.race([page.evaluate(convert), new Promise((_, no) => setTimeout(() => no(new Error('hangs for 40 s')), 40000))]);
            if (r.error) { said.push(`${id}  FAILED  ${r.error}`); continue; }
            const pdf = join(out, id + '.pdf');
            writeFileSync(pdf, Buffer.from(r.pdf, 'base64'));
            if (r.ms > 8000) said.push(`${id}  ${r.ms} ms`);
        } catch (e) { said.push(`${id}  FAILED  ${e.message.slice(0, 160)}`); await open(); }
    }
}));
await browser.close();
if (quiet('soffice', '--version')) {
    for (const [file, id] of row) copyFileSync(file, join(out, 'office', id));
    quiet('soffice', '--headless', '--convert-to', 'pdf', '--outdir', join(out, 'office'), ...row.map(r => join(out, 'office', r[1])));
    const have = new Set(readdirSync(out));
    for (const [, id] of row) {
        const theirs = join(out, 'office', id.replace(/\.[^.]+$/, '.pdf')), a = have.has(id + '.pdf') && count(join(out, id + '.pdf')), b = count(theirs);
        if (!a || !b) continue;
        const mine = new Set(words(join(out, id + '.pdf'))), all = [...new Set(words(theirs))], lost = all.filter(w => !mine.has(w));
        if (Math.abs(a - b) > Math.max(1, b * 0.25)) said.push(`${id}  ${a} pages, LibreOffice ${b}`);
        if (lost.length > Math.max(3, all.length * 0.05)) said.push(`${id}  ${lost.length} of ${all.length} words are not there: ${lost.slice(0, 8).join(' ')}`);
    }
}
console.log(said.sort().join('\n') + `\n${files.length} documents, ${said.filter(s => /FAILED/.test(s)).length} failed. PDFs in ${out}`);
process.exit();
