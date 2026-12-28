// The catalogue search (search.js), run against the real data/*.json. No dependencies, no browser.
// Promises: the page a visitor means comes first for common queries, whatever the word order or
// filler words; a typo still finds it (and is reported as fuzzy); nonsense finds nothing; every
// entry is found by its own title. Of the everyday queries in catalogue_queries.tsv at least 95 in 100 have a right
// page first and 97 in 100 among the first three, of the whole sentences in catalogue_sentences.tsv 75 and 80; what the site lacks is never passed off as an exact match in bulk.
// All of that holds with the names alone and with data/search_words.json, which pages load for who searches; every phrase in there finds
// its page. catalogue_blind.tsv says how the search does on words nobody tuned it to: 83 in 100 first, 88 among the first three.
// Run: npm run test:search
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const box = vm.createContext({});
vm.runInContext(read('search.js'), box);
const all = [...JSON.parse(read('data/games.json')), ...JSON.parse(read('data/tools.json'))];
const find = q => box.CatalogueSearch.find(all, q);
const learnt = JSON.parse(read('data/search_words.json'));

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
for (const q of ['transfer', 'new phone', 'Move my saves', 'backup', 'back up my games', 'transfer progress', 'play on another device', 'my progress', 'savegame', 'lost my streak', 'import save games'])
    ok(place(q) === 'saves/', `"${q}" asks for saves/`);
for (const q of ['save as pdf', 'file transfer', 'progress bar', 'new computer games', 'another browser game', 'score keeper', 'save video', 'import csv', 'move the box game', 'sync subtitles', 'copy text'])
    ok(!place(q), `"${q}" does not ask for saves/`);
for (const f of ['queries', 'sentences', 'blind']) for (const l of read(`test/catalogue_${f}.tsv`).split('\n'))
    if (l && l[0] !== '#') ok(place(l.split('\t')[0]) !== 'saves/', `"${l.split('\t')[0]}" asks for a page of the catalogue, not for saves/`);
ok(find('xyzzyq').list.length === 0, 'nonsense finds nothing');
ok(find('').list.length === all.length, 'an empty query is everything');
ok(find('games').list.every(x => x.type === 'game') && find('games').list.length > 100, '"games" is the games');
ok(find('card games').list.slice(0, 5).every(x => x.type === 'game'), '"card games" starts with games');
ok(!find('art').list.some(x => x.id === 'sleep_cycle_calculator'), 'three letters only match the start of a word');
for (const x of all) {
    const {list, fuzzy} = find(x.title.replace(/&amp;/g, '&'));
    ok(!fuzzy && list.some(y => y.id === x.id), `its own title finds ${x.id}`);
}

// `honest`: how many of the queries the site cannot serve must not get an exact match in bulk; without it, all of them.
function everyday(file, least, leastThree, honest) {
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
    const lacking = rows.filter(r => r[1] === '-'), passedOff = lacking.filter(([q]) => { const {list, fuzzy} = find(q); return !fuzzy && list.length > 2; }).map(r => r[0]);
    ok(honest ? passedOff.length <= (1 - honest) * lacking.length : !passedOff.length, `${file}: not on the site, yet found in bulk: ${passedOff.join('; ')}`);
}
everyday('test/catalogue_queries.tsv', .95, .97);
everyday('test/catalogue_sentences.tsv', .75, .8);
// And once more as a visitor has it a moment after the first letter, with data/search_words.json.
box.CatalogueSearch.learn(learnt);
everyday('test/catalogue_queries.tsv', .95, .97);
everyday('test/catalogue_sentences.tsv', .83, .89);
everyday('test/catalogue_blind.tsv', .83, .88, .8);
for (const x of all) ok(learnt[x.id], `data/search_words.json has no line for ${x.id}: what do people say who want this page?`);
for (const [id, list] of Object.entries(learnt)) {
    ok(all.some(x => x.id === id), `data/search_words.json: ${id} is not in the catalogue`);
    for (const p of list.split(',')) ok(find(p).list.some(x => x.id === id), `data/search_words.json: "${p.trim()}" does not find ${id}`);
}
for (const [q, id] of Object.entries({'pdf to jpg': 'pdf_to_image_converter', 'jpg to pdf': 'jpg_to_pdf', 'json to csv': 'csv_json_converter', 'solitaire': 'solitaire',
    'rotate video': 'online_video_editor', 'join two pdfs': 'pdf_merger', 'turn a photo into a drawing': 'image_to_sketch_converter'}))
    ok(find(q).list[0]?.id === id, `"${q}": ${id} first, got ${find(q).list.slice(0, 3).map(x => x.id)}`);
for (const q of ['convert png to jpg', 'svg to png', 'convert heic to jpg'])
    ok(['image_converter', 'everything_converter'].includes(find(q).list[0]?.id), `"${q}" is a job for a picture converter, got ${find(q).list[0]?.id}`);
ok(find('charades').list.length === 0 && find('printer').list.length === 0, 'one typo in a short word, not two');
const {list: qr} = find('make a qr code');
ok(qr[0]?.id === 'qr_generator', 'filler around an alias does not hide it');
ok(find('2 minute timer').list[0]?.id === 'timer', 'a number in the query does not hide the page');
ok(find('stop watch').list[0]?.id === 'stopwatch' && find('wordsearch').list[0]?.id === 'word_search', 'words apart or together');

console.log(failed ? `${failed} failed` : 'catalogue search: all passed');
process.exit(failed ? 1 : 0);
