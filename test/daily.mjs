// The daily page (daily/index.html) and daily.js, which reads the save of every game with a daily round.
// Promises: the rota gives five different games a day and leaves none out; streaks and the log count one finished
// puzzle once; broken saves read as nothing; the page's list matches daily.js and the catalogue; and, in Chromium,
// every game opened with a sample of its own save accepts it, still shows the result where it has a place for it (SEES),
// and daily.js reads the same result back afterwards. That last part is what fails when a game changes its save.
// STARTS: the links open the day's round, not a menu; and every daily game links back to /daily/.
// Run: npm run test:daily (about half a minute; `node test/daily.mjs rules` skips the browser)
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {execSync} from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const read = f => readFileSync(path.join(root, f), 'utf8');
const box = vm.createContext({});
vm.runInContext(read('daily.js'), box);
const D = box.Daily;
let failed = 0, passed = 0;
const ok = (cond, what) => { if (cond) passed++; else { failed++; console.error('FAIL ' + what); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
const memory = o => ({o: {...o}, getItem(k) { return k in this.o ? this.o[k] : null; }, setItem(k, v) { this.o[k] = String(v); }});

/* ---------- sample saves: what each game stores for a day, and what daily.js should make of it ---------- */
const T = D.localKey(new Date()), U = D.utcKey(new Date());
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const lampSeed = 1000 + (((days('2026-01-01', T) * 7919) % 9000) + 9000) % 9000;
const num = +T.replace(/-/g, '');
const swatch = s => ({t: '#112233', y: '#112244', s});
const SAMPLE = {
    wordle: [{'proof.v1': {mode: 'daily', daily: {day: days('2024-01-01', T), answer: 'CRANE', rows: ['SLATE', 'CRANE'], done: true, won: true, counted: true, hard: false}, seen: {intro: true, legend: true}}}, '2/6'],
    hangman: [{lastwords: {v: 1, daily: {mode: 'daily', no: days('2026-10-01', T) + 1, word: 'CATTLE', cat: 'farm', name: 'Tom Pike', crime: 'stealing a goose', guesses: ['C', 'A', 'S', 'T', 'L', 'E']}, stats: {played: 1, won: 1, streak: 1, bestStreak: 1, lastNo: days('2026-10-01', T) + 1, marks: [0, 1, 0, 0, 0, 0, 0], bestRun: 0}}}, 'Saved, 1 miss'],
    word_search: [{'highlight.v1': {v: 1, sound: true, next: 1, solved: {['day:' + T]: {t: 187}}, progress: {}}}, '3:07'],
    mastermind: [{'mm.daily': {date: T, rows: [[0, 1, 2, 3], [1, 1, 2, 3], [4, 1, 2, 3]].map(guess => ({guess, fb: [1, 1]})), over: false, won: false}}, '3 rows'],
    lights_out: [{bedtime: {v: 1, unlocked: 1, cur: 1, best: {}, presses: [], daily: {last: T, streak: 1, done: {[T]: {m: 17, s: 2}}}, mute: false, seen: true}}, '17 moves'],
    lumenwright: [{'lumenwright.v2': {v: 2, level: 1, best: {}, seen: {}, daily: {[T]: [23, 19, 0]}, streak: 1, lastDaily: T, sound: true, labels: false, size: 'medium', tips: {}}}, '23 moves, par 19'],
    nonogram: [{'tesserae.v1': {solved: {}, cur: {}, sound: true, coach: true, dailyDone: T}}, 'Solved'],
    sudoku: [{'sudoku.v2.days': {[T]: 372}}, '6:12'],
    water_sort: [{'glassact.v1': {v: 1, at: 3, done: {1: {p: 5, c: 1}, 2: {p: 16, c: 1}}, days: {[T]: {p: 34}}, games: {}, quiet: 0, last: 't3'}}, '34 pours'],
    color_flood: [{'colorFlood.v2': {v: 2, stars: {}, best: {}, level: 1, daily: {last: T, streak: 1, results: {[T]: {moves: 27, stars: 2}}}, sound: true, seen: true}}, '27 moves ★★'],
    number_guess: [{tumbler: {muted: false, best: 3, daily: null, free: null, days: {[T]: '🟩🟨🟩🟥'}, legacy: null}}, '3 safes opened'],
    glyphgate: [{'glyphgate.v2': {best: {['daily-' + U]: 13}, runs: {}, sound: true, letters: false, deep: 0}}, '13 tests'],
    escape_the_maze: [{escape_the_maze_v2: {level: 1, best: {}, daily: {[T]: 1}, sound: true, taught: true, move: 'free', sens: 1}}, 'Escaped'],
    five_rungs: [{'fiveRungs.v1': {[U]: Object.fromEntries(['lanterns', 'ledger', 'tessera', 'rungs', 'meridian'].map((p, i) => [p, {st: i ? 'won' : 'lost', marks: [], t: 60}]))}}, '4/5 solved'],
    who_wants_to_be_a_millionaire: [{'hotSeat.v1': {v: 1, topic: '', sound: true, best: 0, runs: 1, wins: 0, top: 0, seen: [], daily: {day: T, payout: 32000, level: 9}, run: null}}, '$32,000'],
    color_guessing_game: [{'sixdigits.v1': {v: 1, days: {[T]: {r: [8.1, 7.2, 9, 6.4, 5.6].map(swatch)}}, practiceBest: 0, legacy: null}}, '36.3 points'],
    family_feud: [{'weAsked100.v1': {v: 1, sound: true, best: 0, wins: 1, losses: 0, played: 1, streak: 1, lastDay: T, daily: {day: T, score: 213, opp: 158}, seen: [], game: null}}, '213 to 158'],
    mystery_ai: [{'underTheLamp.v1': {v: 1, sound: true, cases: {}, solved: {[lampSeed]: {rank: 'Inspector', wrong: 1, day: days('2026-01-01', T)}}, streak: 1, lastDay: days('2026-01-01', T)}}, 'Inspector'],
    one_evening: [{'oneEvening.v1': {v: 1, sound: true, solved: 1, hints: {}, days: {[T]: {no: days('2026-12-21', T), won: true, tries: 2, secs: 547}}}}, 'Solved in 9:07'],
    brain_training: [{'hanamaru.v1': {v: 1, sound: true, days: {[T]: {age: 34, parts: [['sums', 31], ['clocks', 36], ['dots', 35]]}}, last: {}, best: {sums: 31}, cur: {day: T, parts: [['sums', 31], ['clocks', 36], ['dots', 35]]}}}, 'Brain age 34'],
    two_truths_one_lie: [{'twoTruths.v2': {v: 2, sound: true, best: 0, solved: 0, streak: 1, lastDay: T, daily: {day: T, results: '@results'}, seen: [], cleared: [], coached: true}}, '@results'],
    death_by_ai: [{'deathByAI.v2': {v: 2, best: 0, shows: 1, ovations: 0, streak: 1, lastDaily: T, daily: {day: T, grid: [1, 1, 1, 0], won: false}, sound: true, seen: true, earlier: 0}}, '3/7 survived'],
    yahtzee: [{'yacht.v1': {sound: true, best: 214, played: 1, daily: {date: T, game: '@yacht', done: true, score: 214}, free: null, streak: {last: T, n: 1}, learned: {}, skip: {}}}, '214 points'],
    nine_holes: [{'nineholes.v2': {rounds: 1, best: {['day-' + T]: {total: 31, par: 27, scores: [3, 3, 3, 4, 4, 3, 4, 3, 4]}}, bestAny: 31}}, '31 strokes, par 27'],
    aye_or_nay: [{['ayeOrNay.best.' + num]: 4}, '4 of 5 ayes'],
    curling: [{bonspiel: {won: 0, rink: 0, mute: 0, seen: {}, days: {[T]: {tries: [1, 2, 0], par: 3}}, match: null}}, '2 of 3 with one stone'],
    freecell: [{'gptgames.freecell.v2': {sound: true, played: 1, won: 1, best: 301, streak: 1, longest: 1, lastDaily: T, cur: null, seen: true, doneDays: {[T]: 301}}}, '5:01'],
    mahjong_solitaire: [{'smallhours.v1': {days: {[T]: {t: 252, help: 0}}, best: {moon: 252}, set: {}}}, '4:12'],
    bingo: [{['eyesdown-daily-' + num]: 1450}, '1,450 points'],
    sunset_hoops: [{['hoops3.Daily' + U]: 37}, '37 points'],
    alphabet: [{'gptgames.alphabet.v2': {v: 2, sound: true, mode: 'daily', runs: 1, best: {az: null, za: null}, hist: {az: [], za: [], daily: []}, daily: {key: T, best: {time: 14.27, cum: null, slips: 1, at: T}, streak: 1, top: 1, last: T}}}, '14.27 s'],
    2048: [{g2048: {best: 5124, bestTile: 512, daily: {[T]: 5124}, muted: false}}, '5,124 points'],
    blockdrop: [{'boogie-woogie': {v: 1, best: 0, games: 1, sound: true, music: true, lessons: {}, daily: {[T]: 8230}, streak: {last: T, n: 1}, saved: null}}, '8,230 points'],
    bubble_shooter: [{['plink:day' + num]: 6420}, '6,420 points'],
    flappy_bird: [{'fugue.v1': {v: 1, best: 0, runs: 1, daily: {key: U, best: 19, played: true}, sound: true, mode: 'daily'}}, '19 points'],
    duck_hunt: [{'flyway.v1': {best: 0, bestStop: 0, daily: {date: T, best: 7350}, mute: false, seasons: 1}}, '7,350 points'],
    moorhuhn: [{'moorhuhn.v2': {best: 1450, hunts: 1, found: {}, day: {d: T, best: 1450}, sound: true, looked: 1}}, '1,450 points'],
    emoji_puzzle_mania: [{peelAndSeek: {best: 0, daily: {[T]: 2310}, muted: false, runs: 1}}, '2,310 points'],
    peggle: [{'pegfever.v2': {power: 'guide', prog: {}, game: null, cur: 'sun', days: {[T]: {s: 287400, w: 1}}, run: null, sound: true, seen: {aim: 1, goal: 1}}}, '287,400 points'],
    blind_crest: [{'blind_crest.v3': {v: 3, days: {[T]: {t: 34207, m: 2, on: 1}}, r: {['d' + Date.parse(T) / 864e5]: {t: 34207, s: [34207], n: 1}}, seen: {gas: 1}}}, '0:34.207'],
    redshift: [{['redshift.rift.' + U]: 48.37}, '48.37 s'],
    tilt_maze: [{'tiltmaze.v2': {feel: 1, sound: true, seen: {}, best: {}, days: {[T]: {t: 84.31, at: 1}}, runs: {}, long: {}}}, '1:24'],
    downhill_dreamer: [{'downhillDreamer.v2': {best: 0, days: {[T]: 24310}, hills: {}, quilt: [0], slides: 9, runs: 2, learnt: 1, sound: true, guide: true}}, '24,310 points'],
    void_runner: [{'voidRunner.v2': {sector: 0, best: 0, daily: {day: T, best: 9120}, seen: {}, used: {}, runs: 1, mute: false}}, '9,120 points'],
    simon_says: [{simon_says_v2: {best: 0, days: {[T]: 11}}, simon_says_v2_prefs: {daily: true, mute: false}}, '11 steps'],
    chain_reaction: [{'glowtide.v1': {best: 0, bestLevel: 0, runs: 1, streak: 1, lastDay: T, daily: {day: T, level: 6, score: 900}, seen: true, legacy: 0}}, 'Level 6'],
    asteroids_3d: [{'shatterfield.v1': {best: 0, bestField: 0, daily: {date: num, score: 4310, field: 2}, mute: 0, seen: 1, runs: 1, legacy: 0}}, '4,310 points'],
    darts: [{'oche.v1': {t: 1, beaten: 1, rival: 1, games: 3, wins: 1, errs: [], speed: {}, aim: null, best: {}, daily: {day: T, done: true, won: true, darts: 5, left: 0, start: 97}, drag: true, long: false, quiet: false, game: null}}, 'Out in 5 darts'],
    jigsaw: [{'lastpiece.v1': {v: 1, n: 48, rot: false, sound: true, ed: {}, done: {}, days: {[T]: {n: 48, t: 754}}, lifted: true}}, '48 pieces in 12:34'],
    liquid_war: [{['liquidwar.daily.' + U]: 'won with 64%'}, 'Won, 64%']
};
// Where the game itself shows that result: [clicks to get there, text]
const SEES = {
    word_search: [[], 'Solved in 3:07'],
    wordle: [[], '2nd proof'],
    hangman: [[], 'Cattle'],
    five_rungs: [[], 'Out of tries'],
    escape_the_maze: [[], 'walked'],
    who_wants_to_be_a_millionaire: [[], 'Done · $32,000'],
    color_guessing_game: [[], '36.3 of 50'],
    family_feud: [[], '213 pts'],
    mystery_ai: [[], 'Solved · Inspector'],
    death_by_ai: [[], "Tonight's show · played"],
    one_evening: [[], 'in 9:07'],
    brain_training: [[], '34'],
    two_truths_one_lie: [[], "Share today's result"],
    sudoku: [[], '06:12'],
    yahtzee: [[], 'best 214'],
    nine_holes: [[], '4 over'],
    mahjong_solitaire: [['#tablesBtn'], 'Cleared in 4:12'],
    bingo: [[], 'Today: 1,450'],
    sunset_hoops: [[], '37'],
    alphabet: [[], '14.27'],
    2048: [[], '5124'],
    blockdrop: [[], 'Today 8,230'],
    flappy_bird: [[], '19'],
    emoji_puzzle_mania: [[], '2 310'],
    duck_hunt: [[], '7,350'],
    moorhuhn: [[], 'Daily hunt: 1,450'],
    tilt_maze: [[], 'Done in 1:24.3'],
    downhill_dreamer: [[], 'Best 24,310'],
    void_runner: [[], 'best 9,120'],
    peggle: [['#panels'], 'Today: 287,400'],
    blind_crest: [[], '0:34.207'],
    redshift: [[], '48.37'],
    simon_says: [[], 'Today'],
    asteroids_3d: [[], 'Tonight: 4,310'],
    chain_reaction: [[], 'level 6'],
    lights_out: [['#bStreet'], 'Asleep in 17 moves'],
    glyphgate: [['#gates'], 'Daily · ' + U + '13'],
    jigsaw: [[], '48 pieces in 12:34'],
    curling: [[], '2Your best'],
    darts: [[], 'Today: out in 5']
};
// What the link on the daily page opens for someone who has not played yet: the day's round itself, or a start
// screen on which it is the thing the main button starts. An expression for the page, true when that is so.
const STARTS = {
    wordle: "__proof.state().mode === 'daily'",
    hangman: "document.querySelector('[data-mode=daily]').getAttribute('aria-selected') === 'true'",
    word_search: "document.title.includes('Daily')",
    downhill_dreamer: "mode === 'title' && seed === DAILY",
    mastermind: "document.getElementById('mDaily').getAttribute('aria-pressed') === 'true'",
    water_sort: "G.id === 'd" + T + "'",
    nonogram: "!!JSON.parse(localStorage['tesserae.v1']).today && document.getElementById('wall').inert",
    sudoku: "S.day === '" + T + "' && !S.solved",
    number_guess: "!!__tumbler.s && __tumbler.s.seed === 'daily:" + T + "'",
    glyphgate: "document.querySelector('.info small').textContent === '" + U + "'",
    escape_the_maze: "__maze.kind === 'daily' && /today/i.test(document.getElementById('playBtn').textContent)",
    who_wants_to_be_a_millionaire: "!!__hot.S && __hot.S.daily === '" + T + "'",
    one_evening: "document.getElementById('no').textContent.startsWith('Tonight')",
    brain_training: "document.getElementById('desk').className === 'home' && brain.day === '" + T + "' && /start/.test(document.body.innerText)",
    two_truths_one_lie: "/case 1 of 10/i.test(document.body.innerText)",
    family_feud: "!!__feud.S && __feud.S.daily === '" + T + "'",
    nine_holes: "document.getElementById('tWhich').textContent.startsWith('Today')",
    yahtzee: "document.getElementById('modeText').textContent.startsWith('Daily')",
    freecell: "__fc.G.daily === true",
    mahjong_solitaire: "__mahjong.G.day === '" + T + "'",
    bingo: "document.getElementById('startSub').textContent.startsWith('Daily')",
    curling: "bonspiel.s.mode === 'daily'",
    darts: "oche.G.mode === 'daily' && oche.G.stage === 'play' && oche.G.day === '" + T + "'",
    jigsaw: "sel.key === 'day:" + T + "' && document.getElementById('hero').textContent.includes('Today')",
    blockdrop: "__bw.G.timeLimit === 120000",
    flappy_bird: "__fugue.mode === 'daily'",
    blind_crest: "__bc.mode === 'menu' && document.querySelector('#roads [aria-selected=true]').dataset.road === 'd' + Date.parse('" + T + "') / 864e5",
    peggle: "PegFever.G.mode === 'daily' && PegFever.G.id === " + num,
    moorhuhn: "/today/.test(document.getElementById('startBtn').textContent)",
    duck_hunt: "!!__flyway.game && __flyway.game.daily === true",
    tilt_maze: "G.seed === '" + T + "' && /today/i.test(document.getElementById('go').textContent)",
    simon_says: "document.querySelector('[data-m=daily]').getAttribute('aria-pressed') === 'true'"
};
const pageOf = id => read(`games/${id}.html`);
const asStore = save => Object.fromEntries(Object.entries(save).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));

/* ---------- rules ---------- */
{
    const seen = new Set();
    for (let i = 0, k = D.FIRST; i < 400; i++, k = D.shift(k, 1)) {
        const f = D.five(k).map(g => g && g.id);
        ok(f.length === 5 && f.every(Boolean) && new Set(f).size === 5, `five different games on ${k}: ${f}`);
        f.forEach(x => seen.add(x));
    }
    eq([...seen].sort(), Object.values(D.ROTA).flat().sort(), 'every game of the rota has its turn');
    ok(D.five('2026-12-01').every(Boolean), 'a clock set before the first day still gets five');
    eq(D.number(D.FIRST), 1, 'the first day is number 1');

    const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
    const word = {bedtime: JSON.stringify({daily: {done: {'2027-01-03': {m: 5, s: 3}, '2027-01-04': {m: 5, s: 3}, '2027-01-06': {m: 5, s: 3}}}})};
    let m = memory(word), st = D.state(m, at(2027, 1, 7));
    eq([st.now, st.best], [1, 2], 'a streak lives on yesterday, and past saves are counted');
    st = D.state(m, at(2027, 1, 8));
    eq([st.now, st.best], [0, 2], 'a missed day ends it');
    const before = m.o[D.KEY]; D.state(m, at(2027, 1, 8)); eq(m.o[D.KEY], before, 'reading twice changes nothing');
    delete m.o.bedtime; st = D.state(m, at(2027, 1, 8)); eq(st.best, 2, 'the log outlives the save');

    // a puzzle dated by UTC, finished once, is one day even where the dates disagree
    m = memory({'glyphgate.v2': JSON.stringify({best: {'daily-2027-01-06': 9}})});
    m.o[D.KEY] = JSON.stringify({v: 1, log: {'2027-01-05': {glyphgate: '2027-01-06'}}});
    st = D.state(m, at(2027, 1, 6)); eq(Object.keys(st.log), ['2027-01-05'], 'one finished puzzle counts for one day');

    for (const bad of ['null', '[]', '7', '"x"', '{', '{"daily":7,"days":3,"best":1,"solved":[],"log":5}', '{"daily":{"day":"' + T + '"},"log":{"2027-01-01":4}}']) {
        const all = {[D.KEY]: bad};
        for (const [save] of Object.values(SAMPLE)) for (const k in save) all[k] = bad;
        let r; try { r = D.state(memory(all), new Date()); } catch (e) { r = null; }
        ok(r && r.five.length === 5, `broken saves are survived: ${bad}`);
    }
    st = D.state(memory({}), new Date());
    ok(Object.values(st.results).every(r => r === null) && st.now === 0, 'a first visit has no results');
    ok(!/undefined|NaN/.test(D.shareText(st)), 'the share text is clean');
}

/* ---------- the page's list, the catalogue, the samples ---------- */
{
    const html = read('daily/index.html'), games = JSON.parse(read('data/games.json')), ids = D.GAMES.map(g => g.id);
    const rows = [...html.matchAll(/data-id="(\w+)"><a href="\.\.\/games\/(\w+)\.html"><img src="\.\.\/([^"]+)".*?<b>(.*?)<\/b>/g)].map(r => r.map(x => x.replace(/&amp;/g, "&")));
    eq(rows.map(r => r[1]).sort(), [...ids].sort(), 'the page lists the games of daily.js');
    for (const [, id, link, shot, name] of rows) {
        const g = games.find(x => x.id === id);
        ok(link === id && g && g.screenshot === shot && D.byId[id].name === name, `${id}: link, screenshot and name agree with the catalogue and daily.js`);
    }
    for (const m of html.matchAll(/(\d+) (?:in all|games has)/g)) eq(+m[1], ids.length, 'the count in the text');
    eq(Object.keys(SAMPLE).sort(), [...ids].sort(), 'every game has a sample save here');
    for (const id of ids) ok(/href="\.\.\/daily\/"|<related-pages compact.{0,60}daily/.test(pageOf(id)) || /toggleAttribute\('daily'/.test(pageOf(id)), `${id}: a way back to the daily page`);
}

/* ---------- each game with its own save ---------- */
if (process.argv[2] !== 'rules') {
    const require = createRequire(import.meta.url);
    let pw; try { pw = require('playwright'); } catch (e) { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
    const server = createServer((q, r) => {
        let f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
        if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html');
        if (!f.startsWith(root) || !existsSync(f)) { r.writeHead(404); return r.end(); }
        r.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream'}); r.end(readFileSync(f));
    }).listen(0);
    const base = `http://localhost:${server.address().port}/`;
    const browser = await pw.chromium.launch();
    const context = async store => {
        const c = await browser.newContext({viewport: {width: 420, height: 860}});
        await c.route(u => !u.href.startsWith(base), r => r.abort());
        await c.addInitScript(o => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in o) localStorage.setItem(k, o[k]); } }, store);
        return c;
    };
    const queue = D.GAMES.map(g => g.id);
    await Promise.all(Array.from({length: 4}, async () => {
        for (let id; (id = queue.shift());) {
            let [save, want] = SAMPLE[id];
            save = structuredClone(save);
            const c = await context(id === 'yahtzee' || id === 'two_truths_one_lie' ? {} : asStore(save)), p = await c.newPage(), errs = [];
            p.on('pageerror', e => errs.push(e.message));
            await p.goto(base + D.href(D.byId[id]), {waitUntil: 'load'});
            // two samples need parts only the game can make: a full score sheet, and the number of rounds in a file
            if (id === 'yahtzee') { save['yacht.v1'].daily.game = await p.evaluate(s => { const g = YACHT.newGame(s); g.turn = 13; return g; }, 'daily-' + T).catch(() => null); }
            if (id === 'two_truths_one_lie') { const n = +/ROUNDS = (\d+)/.exec(pageOf(id))[1]; save['twoTruths.v2'].daily.results = Array.from({length: n}, (_, i) => i > 0); want = `${n - 1}/${n}`; }
            if (id === 'yahtzee' || id === 'two_truths_one_lie') { await p.evaluate(o => { for (const k in o) localStorage.setItem(k, o[k]); }, asStore(save)); await p.reload(); }
            await p.waitForTimeout(700);
            const [clicks, text] = SEES[id] || [];
            for (const sel of clicks || []) { await p.click(sel, {timeout: 3000}).catch(e => errs.push('no ' + sel)); await p.waitForTimeout(250); }
            if (text) { const body = await p.evaluate(() => document.body.innerText); const flat = x => x.toLowerCase().replace(/\s+/g, ''); ok(flat(body).includes(flat(text)), `${id}: the game shows "${text}"`); }
            if (process.env.SHOW) console.log(`--- ${id}: ${(await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 420)}`);
            await p.goto(base + 'daily/'); // leaving also fires the game's own save-on-exit
            const got = await p.evaluate(i => { const r = Daily.state(localStorage).results[i]; return r && r.text; }, id);
            eq(got, want, `${id}: read back after the game has had the save`);
            eq(errs, [], `${id}: no errors`);
            await c.close();
        }
    }));

    /* ---------- what the links open on a first visit, and the way back ---------- */
    const starts = Object.entries(STARTS);
    await Promise.all(Array.from({length: 4}, async () => {
        for (let s; (s = starts.shift());) {
            const [id, good] = s, c = await context({}), p = await c.newPage(), errs = [];
            p.on('pageerror', e => errs.push(e.message));
            await p.goto(base + D.href(D.byId[id]), {waitUntil: 'load'});
            const there = await p.waitForFunction(good, null, {timeout: 6000}).then(() => true, () => false);
            ok(there, `${id}: the link from the daily page opens today's round`);
            eq(errs, [], `${id}: no errors on a first visit`);
            await c.close();
        }
    }));

    /* ---------- the page ---------- */
    const store = {};
    for (const id of D.five(T).map(g => g.id).slice(0, 2)) Object.assign(store, asStore(SAMPLE[id][0]));
    const c = await context(store), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + 'daily/');
    eq(await p.$$eval('#five .game', l => l.map(x => x.dataset.id)), D.five(T).map(g => g.id), 'the page shows today\'s five');
    eq(await p.$$eval('.game', l => l.length), D.GAMES.length, 'and every other game once');
    ok(/^GPTGames Daily #\d+/.test(await p.evaluate(() => Daily.shareText(Daily.state(localStorage)))), 'share text');
    for (const width of [320, 390, 768, 1280]) {
        await p.setViewportSize({width, height: 800});
        ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${width}px`);
    }
    const other = D.GAMES.find(g => g.id === 'bingo');
    await p.evaluate(k => localStorage.setItem(k, '900'), 'eyesdown-daily-' + num);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    ok((await p.textContent(`[data-id="${other.id}"] .res`)).includes('900 points'), 'a result appears on coming back to the tab');
    eq(errs, [], 'the page has no errors');
    await browser.close();
    server.close();
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
