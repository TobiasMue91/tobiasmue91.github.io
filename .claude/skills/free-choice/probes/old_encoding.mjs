// Which tools destroy the accents of a text file that is not UTF-8? Excel's plain "CSV" on a European Windows is Windows-1252, its
// "Unicode text" UTF-16. Gives each page with a field for text files the same file in three encodings and looks for "Müller" on the page.
//   node .claude/skills/free-choice/probes/old_encoding.mjs [id ...]        # all tools, under a minute
// GARBLED is a fault, except on a page about bytes (Base64). "-" means the text is not on the page as it stands (a project file, a list of
// files, a library from another host): it says nothing. FileReader.readAsText and file.text() find UTF-16 by its mark or not at all; neither knows 1252.
// The cure is anytext.js; `npm run test:anytext` guards the pages that have it, this also finds one that decodes the bytes itself.
import {pages, each} from './site.mjs';

const text = 'Name;Stadt\nJörg Müller;Köln\nZoë Größe;Zürich\n';
const files = {utf8: Buffer.from(text), cp1252: Buffer.from(text, 'latin1'), utf16: Buffer.concat([Buffer.from([255, 254]), Buffer.from(text, 'utf16le')])};
const found = [];
await each(pages('tools', /type=["']?file/), async (page, id, open) => {
    const said = [];
    for (const [name, buffer] of Object.entries(files)) {
        await open();
        const accept = await page.evaluate(() => [...document.querySelectorAll('input[type=file]:not([webkitdirectory])')].map(e => e.accept));
        const i = accept.findIndex(a => !a || !/^(image|audio|video)/.test(a) && /text|csv|\.txt|json|html|xml|\.md|css|\.js|\.php|\.srt/.test(a));
        if (i < 0) return;
        const ending = accept[i].match(/\.(csv|txt|md|html|css|js|json|srt|xml|php|tsv)\b/)?.[1] || 'txt';
        await page.locator('input[type=file]:not([webkitdirectory])').nth(i).setInputFiles({name: 'probe.' + ending, mimeType: 'text/plain', buffer});
        await page.waitForTimeout(700);
        const seen = await page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('textarea, input:not([type=file])')].map(e => e.value)].join(' '));
        said.push(`${name} ${/Müller/.test(seen) ? 'ok' : /M.{1,3}ller/.test(seen) ? 'GARBLED' : '-'}`);
    }
    found.push(`${id}: ${said.join(', ')}`);
});
console.log(found.sort().join('\n'));
console.log(`${found.filter(f => f.includes('cp1252 GARBLED')).length} pages garble Windows-1252`);
