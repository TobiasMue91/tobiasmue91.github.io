// Step 3 of the Synonym Finder data: cut the example's words out of data/synonyms.txt and put them into the page
// (<script id="seed">), so tools/synonym_finder.html shows a result before anything is loaded.
//   node util/synonyms/seed.mjs
import {readFileSync, writeFileSync} from 'fs';
const root = new URL('../../', import.meta.url), page = new URL('tools/synonym_finder.html', root);
const WORDS = ['important', 'decision'];
const html = readFileSync(page, 'utf8'), data = readFileSync(new URL('data/synonyms.txt', root), 'utf8');
const m = {exports: {}}; new Function('module', html.match(/<script id="core">([\s\S]*?)<\/script>/)[1])(m);
const D = m.exports.create(); D.add(data);
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', raw = new Map(D.words.map(w => [w.slice(1), w]));
const varint = n => { let s = A[n & 31]; for (n >>= 5; n; n >>= 5) s = A[32 + (n & 31)] + s; return s; };
const words = [], num = w => { let i = words.indexOf(raw.get(w)); if (i < 0) i = words.push(raw.get(w)) - 1; return varint(i); };
const heads = WORDS.map(h => { const e = D.entry(h); return ['H', h, e.count, ...e.senses.map(s => s.pos + [0, 1, 2].map(b => s.words.filter(w => w.band === b).map(w => num(w.word)).join('')).join('.') + ':' + s.def)].join('\t'); });
const seed = 'W\t' + words.join('|') + '\n' + heads.join('\n');
writeFileSync(page, html.replace(/(<script id="seed" type="text\/plain">)[\s\S]*?(<\/script>)/, (_, a, b) => a + '\n' + seed + '\n' + b));
console.log(seed.length, 'bytes of example');
