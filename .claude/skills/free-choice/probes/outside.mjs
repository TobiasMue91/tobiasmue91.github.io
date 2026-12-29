// Do the services other people run for this site still answer? Every suite here keeps other hosts out, so a relay or a library that goes stays unnoticed.
//   node .claude/skills/free-choice/probes/outside.mjs          about a minute; needs the network
// 1. every address of a library, font package or data file written in a page or script; 2. the relays of readpage.js, three pages each, one after another.
// Of pages that put an address together from parts only the parts are seen. A 401 or 403 may mean this container and not the visitor: look again before believing it,
// and Microlink gives one connection five pages a day, so "all its free pages" is a sign of life.
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {execFile} from 'node:child_process';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const files = ['', 'games', 'tools', 'daily', 'offline', 'saves', 'feedback'].flatMap(d => readdirSync(join(ROOT, d)).filter(f => /\.(html|js)$/.test(f)).map(f => join(d, f)));
const curl = (...a) => new Promise(done => execFile('curl', ['-sL', ...a], {maxBuffer: 1 << 28}, (_, out) => done(out || '')));        // curl, because Node's fetch does not go through this container's proxy
const HOSTS = /https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|www\.gstatic\.com|cdn\.tailwindcss\.com|storage\.googleapis\.com|commondatastorage\.googleapis\.com|huggingface\.co|raw\.githubusercontent\.com|js-dos\.com|picsum\.photos|code\.jquery\.com)\/[^\s"'`<>)\\,;$]+(\$?)/g;
const seen = new Map();
for (const f of files) for (const m of readFileSync(join(ROOT, f), 'utf8').matchAll(HOSTS)) if (!m[1] && /\.\w+$|@[\d.]+$/.test(m[0]) && !/\.$/.test(m[0])) seen.set(m[0], [...(seen.get(m[0]) || []), f]);
const todo = [...seen], dead = [];
await Promise.all(Array.from({length: 12}, async () => {
    for (let e; e = todo.shift();) { const code = await curl('-m', '12', '-o', '/dev/null', '-w', '%{http_code}', e[0]); if (code !== '200') dead.push(`${code} ${e[0]}  (${[...new Set(e[1])].join(', ')})`); }
}));
console.log(`${seen.size} libraries and files, ${dead.length} without an answer`); dead.forEach(d => console.log('   ' + d));

for (const [, name, wait, base] of readFileSync(join(ROOT, 'readpage.js'), 'utf8').matchAll(/name: '(\w+)', wait: (\d+), url: u => '([^']+)'/g)) for (const page of ['https://example.com/', 'https://www.gptgames.dev/games/', 'https://www.python.org/']) {
    const out = await curl('-m', String(wait / 1000), '-H', 'Origin: https://www.gptgames.dev', '-w', '\n%{http_code} %{time_total}s', base + encodeURIComponent(page)), end = out.trimEnd().split('\n').pop();
    console.log(`${name}: ${end} ${page} ${/^200/.test(end) ? (out.match(/<a\s/g) || []).length + ' links' : out.slice(0, 120).replace(/\s+/g, ' ')}`);
}
