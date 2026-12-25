// Which queries of test/catalogue_queries.tsv do not put a wanted page first in the homepage search? The suite only asks that most do.
//   node .claude/skills/free-choice/probes/search_miss.mjs        from the root of the repository
// Prints the place of the best wanted page (0 is first, -1 is nowhere), the query, what was wanted and what came instead.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const box = vm.createContext({}); vm.runInContext(readFileSync('search.js', 'utf8'), box);
const all = [...JSON.parse(readFileSync('data/games.json')), ...JSON.parse(readFileSync('data/tools.json'))];
let n = 0, first = 0;
for (const line of readFileSync('test/catalogue_queries.tsv', 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const [q, ids] = line.split('\t'); if (ids === '-') continue; n++;
    const got = box.CatalogueSearch.find(all, q).list.map(x => x.id), at = got.findIndex(i => ids.split(',').includes(i));
    if (at === 0) first++; else console.log(at, JSON.stringify(q), 'wants', ids, 'gets', got.slice(0, 3).join(', '));
}
console.log(`${first} of ${n} first`);
