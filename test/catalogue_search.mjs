// The catalogue search (search.js), run against the real data/*.json. No dependencies, no browser.
// Promises: the page a visitor means comes first for common queries, whatever the word order or
// filler words; a typo still finds it (and is reported as fuzzy); nonsense finds nothing; every
// entry is found by its own title.
// Run: npm run test:search
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const box = vm.createContext({});
vm.runInContext(read('search.js'), box);
const all = [...JSON.parse(read('data/games.json')), ...JSON.parse(read('data/tools.json'))];
const find = q => box.CatalogueSearch.find(all, q);

let failed = 0;
const ok = (cond, what) => {
    if (cond) return;
    failed++;
    console.error('FAIL ' + what);
};

const FIRST = {
    'tetris': 'blockdrop', 'whack a mole': 'whac', 'pacman': 'scatter', '2048': '2048', 'snake': 'snake',
    'free online sudoku game': 'sudoku', 'timer': 'timer', 'json formatter': 'json_formatter',
    'image resize': 'image_resizer', 'resize image': 'image_resizer', 'image background remover': 'image_background_remover',
    'pdf merger': 'pdf_merger', 'unit converter': 'unit_converter', 'TIC TAC TOE': 'tic_tac_toe_mp'
};
for (const [q, id] of Object.entries(FIRST)) {
    const {list, fuzzy} = find(q);
    ok(list[0]?.id === id && !fuzzy, `"${q}": ${id} first, got ${list.slice(0, 3).map(x => x.id)}`);
}
for (const [q, id] of Object.entries({sudoko: 'sudoku', wrdle: 'wordle', solitare: 'solitaire', calculater: null})) {
    const {list, fuzzy} = find(q);
    ok(fuzzy && list.length && (!id || list[0].id === id), `typo "${q}": got ${list.slice(0, 3).map(x => x.id)}`);
}
ok(find('xyzzyq').list.length === 0, 'nonsense finds nothing');
ok(find('').list.length === all.length, 'an empty query is everything');
ok(find('games').list.every(x => x.type === 'game') && find('games').list.length > 100, '"games" is the games');
ok(find('card games').list.slice(0, 5).every(x => x.type === 'game'), '"card games" starts with games');
ok(!find('art').list.some(x => x.id === 'sleep_cycle_calculator'), 'three letters only match the start of a word');
for (const x of all) {
    const {list, fuzzy} = find(x.title.replace(/&amp;/g, '&'));
    ok(!fuzzy && list.some(y => y.id === x.id), `its own title finds ${x.id}`);
}

console.log(failed ? `${failed} failed` : 'catalogue search: all passed');
process.exit(failed ? 1 : 0);
