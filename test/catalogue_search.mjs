// The catalogue search (search.js), run against the real data/*.json. No dependencies, no browser.
// Promises: the page a visitor means comes first for common queries, whatever the word order or
// filler words; a typo still finds it (and is reported as fuzzy); nonsense finds nothing; every
// entry is found by its own title. Of the everyday queries in catalogue_queries.tsv at least 95 in 100 have a right
// page first and 97 in 100 among the first three, of the whole sentences in catalogue_sentences.tsv 75 and 80; what the site lacks is never passed off as an exact match in bulk.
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
const place = q => box.CatalogueSearch.place(q)?.url;
for (const q of ['offline games', 'Off-line', 'no wifi games', 'games without internet', 'games without Wi-Fi', 'play on a plane', 'airplane mode', 'plane'])
    ok(place(q) === 'offline/', `"${q}" asks for offline/`);
for (const q of ['wifi qr code', 'timeline', 'internet speed test', 'paper plane', 'json without comments'])
    ok(!place(q), `"${q}" does not ask for offline/`);
ok(find('xyzzyq').list.length === 0, 'nonsense finds nothing');
ok(find('').list.length === all.length, 'an empty query is everything');
ok(find('games').list.every(x => x.type === 'game') && find('games').list.length > 100, '"games" is the games');
ok(find('card games').list.slice(0, 5).every(x => x.type === 'game'), '"card games" starts with games');
ok(!find('art').list.some(x => x.id === 'sleep_cycle_calculator'), 'three letters only match the start of a word');
for (const x of all) {
    const {list, fuzzy} = find(x.title.replace(/&amp;/g, '&'));
    ok(!fuzzy && list.some(y => y.id === x.id), `its own title finds ${x.id}`);
}

function everyday(file, least, leastThree) {
    const rows = read(file).split('\n').filter(l => l && l[0] !== '#').map(l => l.split('\t'));
    const wanted = rows.filter(r => r[1] !== '-'), missed = [];
    let first = 0, three = 0;
    for (const [q, ids] of wanted) {
        for (const id of ids.split(',')) ok(all.some(x => x.id === id), `${file}: "${q}" wants ${id}, which is not in the catalogue`);
        const at = find(q).list.findIndex(x => ids.split(',').includes(x.id));
        if (at === 0) first++; else missed.push(`${q} (${ids}: ${at < 0 ? 'not found' : 'place ' + (at + 1)})`);
        if (at >= 0 && at < 3) three++;
    }
    console.log(`${file}: ${first} first, ${three} in the first three, of ${wanted.length}`);
    ok(first >= least * wanted.length && three >= leastThree * wanted.length, `${file} is below its bar; missed: ${missed.join('; ')}`);
    for (const [q] of rows.filter(r => r[1] === '-')) {
        const {list, fuzzy} = find(q);
        ok(fuzzy || list.length < 3, `"${q}" is not on the site, yet finds ${list.length}`);
    }
}
everyday('test/catalogue_queries.tsv', .95, .97);
everyday('test/catalogue_sentences.tsv', .75, .8);
ok(find('charades').list.length === 0 && find('printer').list.length === 0, 'one typo in a short word, not two');
const {list: qr} = find('make a qr code');
ok(qr[0]?.id === 'qr_generator', 'filler around an alias does not hide it');
ok(find('2 minute timer').list[0]?.id === 'timer', 'a number in the query does not hide the page');
ok(find('stop watch').list[0]?.id === 'stopwatch' && find('wordsearch').list[0]?.id === 'word_search', 'words apart or together');

console.log(failed ? `${failed} failed` : 'catalogue search: all passed');
process.exit(failed ? 1 : 0);
