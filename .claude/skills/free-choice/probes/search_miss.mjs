// Which queries of test/catalogue_queries.tsv do not put a wanted page first in the homepage search? The suite only asks that most do.
//   node .claude/skills/free-choice/probes/search_miss.mjs [file.tsv]        from the root of the repository
// To measure the search and not one's own word list: let a helper who may not open search.js, data/search_words.json, test/ or this folder write 200 queries
// before it sees the catalogue, then name the pages that serve each (query, tab, ids or -), and give that file here. Keep a second set sealed until the end (#780).
// Prints the place of the best wanted page (0 is first, -1 is nowhere), the query, what was wanted and what came instead.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const box = vm.createContext({}); vm.runInContext(readFileSync('search.js', 'utf8'), box);
box.CatalogueSearch.learn(JSON.parse(readFileSync('data/search_words.json')));
const all = [...JSON.parse(readFileSync('data/games.json')), ...JSON.parse(readFileSync('data/tools.json'))];
let n = 0, first = 0;
for (const line of readFileSync(process.argv[2] || 'test/catalogue_queries.tsv', 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const [q, ids] = line.split('\t'); if (ids === '-') continue; n++;
    const got = box.CatalogueSearch.find(all, q).list.map(x => x.id), at = got.findIndex(i => ids.split(',').includes(i));
    if (at === 0) first++; else console.log(at, JSON.stringify(q), 'wants', ids, 'gets', got.slice(0, 3).join(', '));
}
console.log(`${first} of ${n} first`);
