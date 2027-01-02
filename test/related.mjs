#!/usr/bin/env node
// The suggestions under a tool and on a game's end screen: related.js, data/related.json, util/related.mjs.
//
//   node test/related.mjs                 # everything (rules, then the pages in Chromium)
//   node test/related.mjs rules           # the data only, no browser
//   node test/related.mjs wordle 2048     # named pages only (HEAVY ones, 3D worlds, take a minute or two each)
//   node test/related.mjs --shots=out/    # also save a picture of every end state, phone and desktop
//   node test/related.mjs --returning     # the same as a visitor who comes back, with the offer of homescreen.js above the links
//   node test/related.mjs --part=1/4      # every fourth page, to run it in pieces; three pieces of twelve side by side take under three minutes on 4 cores
// bottom_of_the_sea loads three.js from cdn.jsdelivr.net: where that host is out of reach it fails after a minute, and nothing is wrong with the game.
//
// Promises: data/related.json is what util/related.mjs makes of today's catalogue; every entry is suggested
// somewhere and suggests two or three others. On a page: nothing of it is seen and nothing is fetched while a
// round runs; when the round is over (or under the tool) the links are there, inside the window's width, on top
// of nothing else and under nothing else; a tap in the first moment does nothing, a later one opens the page;
// without the network the element takes no space.
import {readFileSync, mkdirSync, existsSync} from 'fs';
import {createServer} from 'http';
import {spawnSync} from 'child_process';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), only = args.filter(a => !a.startsWith('--'));
const shots = (args.find(a => a.startsWith('--shots=')) || '').slice(8);
const returning = args.includes('--returning'), piece = ((args.find(a => a.startsWith('--part=')) || '').slice(7) || '1/1').split('/').map(Number);
let passed = 0, failed = 0;
const ok = (cond, what, detail = '') => { if (cond) passed++; else { failed++; console.log('  FAIL  ' + what + (detail ? '\n          ' + detail : '')); } };

// ---------- the data ----------
const data = JSON.parse(readFileSync(join(ROOT, 'data/related.json'), 'utf8'));
const entries = ['games', 'tools'].flatMap(f => JSON.parse(readFileSync(join(ROOT, `data/${f}.json`), 'utf8')));
if (!only.length || only.includes('rules')) {
    const r = spawnSync('node', [join(ROOT, 'util/related.mjs'), '--check'], {encoding: 'utf8'});
    ok(r.status === 0, 'data/related.json is up to date', (r.stdout + r.stderr).trim());
    const suggested = new Set(Object.values(data).flatMap(d => d[3]));
    for (const e of entries) {
        const k = e.url.replace(/\.html$/, ''), d = data[k];
        ok(d && d[3].length >= 2 && d[3].length <= 3 && !d[3].includes(k) && new Set(d[3]).size === d[3].length, k + ' suggests two or three others');
        ok(suggested.has(k), k + ' is suggested somewhere');
        for (const to of d ? d[3] : []) ok(existsSync(join(ROOT, to + '.html')), `${k} -> ${to} exists`);
    }
}

// ---------- the pages: how to get each to the end of a round ----------
const until = (p, f, arg, ms = 25000) => p.waitForFunction(f, arg, {timeout: ms});
const GAMES = {
    // the page of the exercises, there once the day's three sheets are done
    brain_training: async p => { await until(p, () => window.brain && brain.Paper.Q); await p.evaluate(() => { brain.S.days[brain.day] = {age: 34, parts: []}; brain.home(false); }); },
    spider_solitaire: async p => {
        await until(p, () => window.__spider && !__spider.busy);
        await p.evaluate(async () => { const X = __spider; X.start(1, 4); while (X.busy) await new Promise(q => setTimeout(q, 30)); for (const m of X.K.search(X.S, {width: 14}).line) { while (X.busy) await new Promise(q => setTimeout(q, 15)); X.doMove(m); } });
        await until(p, () => document.querySelector('#veil.on'));
    },
    mahjong_solitaire: async p => {
        await until(p, () => window.__mahjong);
        await p.evaluate(() => { for (const m of Core.wayFrom(__mahjong.L, __mahjong.on, 3000)) __mahjong.take(...m); });
        await until(p, () => document.querySelector('#end.on'));
    },
    hangman: async p => {
        await until(p, () => document.querySelector('.keys button'));
        for (const l of 'qxzjvkwybgfpmcudhlnrsoitea') { if (await p.evaluate(() => !!document.querySelector('.deck.done'))) break; await p.keyboard.press(l); await p.waitForTimeout(350); }
        await until(p, () => document.querySelector('.deck.done'));
    },
    everywhere: async p => {
        await until(p, () => document.querySelector('#lines select'));
        await p.evaluate(() => { const s = [...document.querySelectorAll('#lines select')].at(-1); s.value = [...s.options].find(o => /step|forward/i.test(o.text)).value; s.dispatchEvent(new Event('change')); document.getElementById('run').click(); });
        await until(p, () => !document.getElementById('onward').hidden);
    },
    // games without an end have them in the pause menu, here opened the way a player does
    bottom_of_the_sea: async p => {
        await until(p, () => !document.getElementById('title').classList.contains('hidden'), null, 60000);
        await p.evaluate(() => document.getElementById('play').click()); await p.waitForTimeout(1500);
        await p.evaluate(() => document.getElementById('menuBtn').click());
    },
    cul_de_slash: async p => {
        await until(p, () => window.K && document.getElementById('go').checkVisibility(), null, 60000);
        await p.evaluate(() => { K.V.free = true; document.getElementById('go').click(); }); await p.waitForTimeout(800);
        await p.evaluate(() => document.getElementById('bPause').click());
    },
    mushy_peas: async p => {
        await until(p, () => !document.getElementById('play').disabled, null, 90000);
        await p.evaluate(() => { PEASVIEW.V.noLock = true; document.getElementById('play').click(); }); await p.waitForTimeout(800);
        await p.evaluate(() => document.getElementById('menuB').click());
    },
    gulp: async p => {
        await until(p, () => document.getElementById('say').textContent); await p.evaluate(() => document.getElementById('menu').click());
    },
    contents_may_vary: async p => {
        await until(p, () => !document.getElementById('title').hidden);
        await p.evaluate(() => document.getElementById('tGo').click());
        await until(p, () => !document.getElementById('menuBtn').hidden);
        await p.evaluate(() => document.getElementById('menuBtn').click());
        await until(p, () => !document.getElementById('menu').hidden);
    },
    timberbound: async p => {
        await until(p, () => !document.getElementById('play-btn').disabled, null, 60000);
        await p.evaluate(() => document.getElementById('play-btn').click());
        if (await p.evaluate(() => matchMedia('(pointer:coarse)').matches)) await p.locator('#mobile-pause').dispatchEvent('pointerdown');
        else { await until(p, () => document.pointerLockElement, null, 60000); await p.waitForTimeout(500); await p.evaluate(() => document.exitPointerLock()); }
        await until(p, () => !document.getElementById('menu').classList.contains('hidden'), null, 60000);
    },
    webcraft: async p => {
        await until(p, () => window.LANTERN && LANTERN.state === 'title', null, 60000);
        await p.evaluate(() => document.getElementById('go').click()); await p.waitForTimeout(1500);
        // on a desktop the way a player pauses: Escape gives the mouse back, and that pauses the game
        if (await p.evaluate(() => !!document.pointerLockElement)) await p.evaluate(() => document.exitPointerLock());
        else await p.evaluate(() => LANTERN.forceState('pause'));
        await until(p, () => LANTERN.state === 'pause' && !document.pointerLockElement);
    },
    lanternwind: async p => {
        await until(p, () => { const b = document.getElementById('play'); return b && b.checkVisibility() && !b.disabled; }, null, 60000);
        await p.evaluate(() => document.getElementById('play').click()); await p.waitForTimeout(2500);
        await p.keyboard.press('Escape');
        await until(p, () => !document.getElementById('pause').classList.contains('hidden'));
    },
    // the calendar one saves is the end of the year; it opens on the road, too
    bicycle_ride: async p => { await until(p, () => window.YR && YR.mode === 'cover', null, 90000); await p.evaluate(() => { document.getElementById('go').click(); YR.sim(80); document.getElementById('block').click(); }); await until(p, () => YR.mode === 'pages'); },
    // a toy without an end: the links are in the dialog for a new land
    watershed: async p => { await until(p, () => window.watershed && watershed.cam.basis); await p.evaluate(() => document.querySelector('#bMore').click()); },
    '2048': async p => {
        await p.evaluate(() => { for (let i = 0; i < 9000 && !__g2048.game.over; i++) __g2048.tryMove(['left', 'down', 'right', 'up'][i % 4]); });
        await until(p, () => document.querySelector('.veil.show'));
    },
    minesweeper: async p => {
        await p.click('td[data-i="40"]');
        await p.evaluate(() => { for (let i = 0; i < game.N; i++) if (!game.mine[i] && !game.state[i]) primary(i); });
        await until(p, () => !document.getElementById('card').hidden);
    },
    color_flood: async p => {
        for (let i = 0; i < 40 && await p.evaluate(() => document.getElementById('card').hidden); i++) {
            const inks = p.locator('.sw:not(.off):not(.cur)');
            if (await p.evaluate(() => !document.getElementById('app').dataset.over)) await inks.nth(i % 2).click({timeout: 1500}).catch(() => {});
            await p.waitForTimeout(350);
        }
        await until(p, () => !document.getElementById('card').hidden);
    },
    family_feud: async p => {
        // the last round of a game against the house, reading the answers off the board
        await p.locator('#bSolo, .go:visible, .big:visible').first().click();
        await p.evaluate(() => { const s = __feud.S; s.rounds[3] = s.rounds[0]; s.r = 3; });
        for (let i = 0; i < 60 && await p.evaluate(() => document.getElementById('end').hidden); i++) {
            await p.evaluate(() => {
                const next = document.getElementById('nextB'), inp = document.getElementById('inp');
                if (next && !next.hidden) return next.click();
                if (inp && inp.offsetParent) { inp.value = __feud.S.rounds[3].a[window.__n = ((window.__n ?? -1) + 1) % __feud.S.rounds[3].a.length].name; (inp.form || inp.closest('form')).requestSubmit(); }
            });
            await p.waitForTimeout(400);
        }
        await until(p, () => !document.getElementById('end').hidden);
    },
    number_guess: async p => {
        await p.click('#free');
        for (let i = 0; i < 40 && !await p.evaluate(() => document.querySelector('.door.ended .sheet.show')); i++) {
            await p.evaluate(() => { const t = document.getElementById('try'); if (!t.disabled && !document.querySelector('.door.ended')) t.click(); });
            await p.waitForTimeout(500);
        }
        await until(p, () => document.querySelector('.door.ended .sheet.show'));
    },
    flappy_bird: async p => {
        await p.mouse.click(180, 280);
        await until(p, () => document.querySelector('#card.show'));
    },
    wordle: async p => {
        for (const w of ['CRANE', 'MOIST', 'BULKY', 'FADED', 'GHOST', 'WHIPS']) {
            const rows = () => p.evaluate(() => ((JSON.parse(localStorage.getItem('proof.v1') || '{}').daily || {}).rows || []).length);
            for (const before = await rows(); await rows() === before && await p.evaluate(() => document.getElementById('stats').hidden);) {
                for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace');      // letters are dropped while a row still turns
                await p.keyboard.type(w); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
            }
        }
        await until(p, () => !document.getElementById('stats').hidden);
    }
};
// Games that only need one of their own functions called: [a function in the same scope, how a round starts (a selector to
// click, or code), what ends it]. The page is served with one line put in front of that function, so the code runs where the
// game's own variables are. The end screen is the game's own, with its real contents.
const ENDS = {
    '8-ball': ['showOver', "start({mode: 'cpu', level: 'regular'})", "G.S.winner = 0; G.S.reason = 'eight'; showOver()"],
    artillery: ['setScreen', '#goCpu', 'M.winner = 0; finish()'],
    asteroids: ['gameOver', '#launch', 'gameOver()'],
    asteroids_3d: ['startRun', '#play', "S.hull = 0; S.phase = 'over'; S.events.push({type: 'over', field: 1, score: 1200})"],
    aye_or_nay: ['finish', '', 'finish()'],
    backgammon: ['doOver', '#bCpu', "S.result = {winner: 0, kind: 'single', mult: 1}; doOver(runId)"],
    bingo: ['finish', '#goAlt', 'finish()'],
    blobby_volley: ['showOver', '#play', 'setTimeout(showOver)'],
    bubble_shooter: ['gameOver', '#sNew', 'gameOver()'],
    catchcircle: ['show', 'start()', "game.lives = 0; game.over = true; onEvents([{type: 'over'}])"],
    checkers: ['finish', '#play', "finish({winner: C.RED, why: 'moves'})"],
    color_guessing_game: ['showSheet', '', "(function go() { if (document.querySelector('.sheet')) return; document.getElementById('stub').click(); setTimeout(go, 250); })()"],
    connect_four: ['finish', "level('human')", '[0, 1, 0, 1, 0, 1, 0].forEach(c => drop(c))'],
    emoji_horde_survival: ['finish', '#play', 'finish()'],
    emoji_puzzle_mania: ['end', '#modeBtn', 'end(performance.now())'],
    escapement: ['gameOver', '#go', 'gameOver({score: 10, parts: 1})'],
    fathom: ['die', 'start()', 'die()'],
    frogger: ['gameOver', 'begin()', "G.state = 'over'; gameOver()"],
    icy_tower: ['gameOver', '#startBtn', 'gameOver()'],
    jigsaw: ['checkWin', "document.getElementById('go').click()", 'setTimeout(checkWin, 2500)'],
    jump: ['showResults', 'startRun()', 'showResults(false)'],
    kurve: ['finish', '#start', 'M.scores[3] = 40; finish()'],
    liquid_war: ['finish', "document.getElementById('bPlay').click(); liquidWar.begin()", 'liquidWar.end(0)'],
    living_rps: ['finish', "choose(0)", 'finish(0)'],
    ludo: ['finish', '#newBtn', 'g.winner = 0; g.places = [0, 1, 2, 3].filter(s => g.seats[s]); finish()'],
    mastermind: ['showEnd', '', 'showEnd()'],
    menagerie: ['won', '#go', 'winner = beasts[0]; crossed()'],
    mini_tower_defense: ['gameOver', '#introGo', 'g.over = true; gameOver()'],
    missile_command: ['gameOver', '', 'gameOver()'],
    monkeytype: ['showResult', '', 'test.start = performance.now() - 40000'],
    moorhuhn: ['', '#startBtn', 'endHunt()'],
    // the other holes are still being dealt by a worker; one that is there stands in for them
    nine_holes: ['endRound', '#bPlay', "(function go() { const h = course.holes.find(Boolean); if (!h) return setTimeout(go, 100); course.holes = course.holes.map(x => x || h); G.scores = [2, 3, 2, 1, 4, 3, 2, 2, 3]; endRound(); })()"],
    obstacle_dodge: ['die', 'start()', 'die({})'],
    pong: ['finish', '#playBtn', 'finish(0)'],
    rack: ['newGame', "$('howOv').hidden = true; newGame(7, [{name: 'You', kind: 'h'}, {name: 'Computer', kind: 1}])", 'setTimeout(() => finish(0), 1500)'],
    reversi: ['finish', 'begin(1, E)', 'finish()'],
    skyline: ['endRun', 'startBuild()', 'endRun()'],
    snake: ['gameOver', 'startRun()', 'gameOver()'],
    space_invaders: ['finish', 'begin()', "S.score = 1230; finish('landed')"],
    stack_tower: ['showOver', '', "(function go() { if (document.querySelector('#over.show')) return; press(); setTimeout(go, 60); })()"],
    sudoku: ['checkWin', '', 'S.grid = S.solution.slice(); checkWin()'],
    suika: ['gameOver', '', 'gameOver()'],
    tic_tac_toe_mp: ['matchOver', '#bCpu', "matchOver({winner: G.me, score: {x: 3, o: 1}})"],
    tilt_maze: ['showEnd', '#go', 'showEnd({total: 83, splits: [12, 14, 17, 18, 22], falls: [[], [3], [], [], []], old: null, better: true})'],
    two_truths_one_lie: ['finishRun', "startRun({kind: 'daily', label: 'File', seed: 7})", 'run.results = run.cases.map((c, i) => i % 3 > 0); finishRun()'],
    water_sort: ['book', '', 'book(true)'],
    void: ['showResult', 'startRun(false)', 'showResult()'],
    void_runner: ['showOver', 'begin(false)', "S.dead = 'block'; showOver()"],
    whac: ['finish', 'start()', 'finish()'],
    who_wants_to_be_a_millionaire: ['finish', '#go', 'finish()'],
    word_rain: ['endRun', '#play', 'endRun(false)'],
    chess: ['resign', '', "finish({over: true, result: '0-1', reason: 'resign', winner: G.you ^ 1})"],
    duck_hunt: ['overCard', 'start(false)', 'overCard({hits: 3, quota: 6, stop: 0})'],
    one_evening: ['endCard', '', 'endCard(true)'],
    mystery_ai: ['ending', 'brief(1234)', 'ending(false)'],
    fresh_oil: ['finish', '#go', 'G.players.forEach(p => p.rolls = Array(20).fill(4)); finish()'],
    curling: ['result', "enter('match'); newMatch(0)", 'setTimeout(() => { M.score = [2, 5]; M.ends = [[2, 5]]; result(); }, 1500)'],
    darts: ['finish', '', "newGame('pub'); G.stage = 'play'; setTimeout(() => { G.left = [0, 40]; G.n = [6, 6]; G.stage = 'over'; finish(0, 0, -166); }, 400)"],
    death_by_ai: ['setAfter', 'startShow(null)', 'setTimeout(() => setAfter(false), 4000)'],
    alphabet: ['showSheet', '', "'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c, i) => setTimeout(() => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: c, code: 'Key' + c.toUpperCase(), bubbles: true})), i * 60))"],
    shopfloor: ['showEnd', '', 'g.clock = 400; g.splits = [40, 90, 150, 220, 300, 400]; g.order = 5; g.over = true; showEnd()'],
    yahtzee: ['showEnd', "document.getElementById('mFree').click()", 'showEnd()'],
    worms: ['endCard', '#startBtn', "S.worms.forEach(w => { if (w.t) { w.hp = 0; w.alive = false; } }); S.phase = 'settle'; S.ph = 0"],
    scribble_inn: ['playFrame', "partyStart(GAMES.get('fake-artist'), ['Ada', 'Sam', 'Bo'])", "while (local.state.phase !== 'end') local.state = Fake.push(local.state); at = ''; GAMES.get('fake-artist').show(Fake.view(local.state, 0))"],
    alibi: ['flyToMeter', '', "G = {st: A.start(1234, ['Ada', 'Bo'])}; while (!A.done(G.st)) G.st = A.answer(G.st, 0, 1).state; verdict(true)"],
    blackjack: ['broke', '', 'broke()'],
    blind_crest: ['report', '', '__bc.result(20000)'],
    breakout: ['gameOver', 'newGame(0)', 'gameOver()'],
    chain_reaction: ['finishLevel', "startRun('free')", 'setTimeout(() => { G.sim.caught = 0; G.run.lights = 1; finishLevel(); }, 500)'],
    crazy_eights: ['handOver', '', 'M.h.over = true; M.h.out = 0; M.over = true; M.winners = [0]; M.scores = [20, 104, 60, 40]; M.h.penalties = [0, 30, 12, 9]; handOver(++GEN)'],
    downhill_dreamer: ['endGame', '#startBtn', 'endGame()'],
    emoji_match_three: ['lost', 'begin(3)', 'lost()'],
    escape_the_maze: ['showResults', "startMaze('level', 1)", 'S.finalTime = 40; showResults()'],
    freecell: ['win', '', 'win()'],
    getting_up_here: ['startFromTitle', "startFromTitle('new')", "summit(); summitT = 7"],
    glyphgate: ['result', '', 'run.guess = run.law; run.won = true; result()'],
    hummingbird: ['finish', 'start()', 'finish()'],
    lights_out: ['win', "startLevel('tonight', {})", 'win()'],
    nonogram: ['confetti', '', 'S.cracks = 0; solve()'],
    peggle: ['lose', '', "G.s.balls = 0; G.over = 'lost'; lose()"],
    procession: ['endView', "newRun('test')", "run.phase = 'lost'; run.fight = 2; endView()"],
    qix: ['finishRun', 'newRun()', 'finishRun()'],
    redshift: ['panel', 'start(true)', 'state.time = 60; state.index = 30; panel(true)'],
    rock_paper_scissors: ['showCard', '', "state.phase = 'card'; showCard({score: [2, 5], winner: 'them'}, false, false)"],
    // two phones and a server are needed for a real match; the sheet is opened as render() opens it
    rock_paper_scissors_mp: ['setSay', "show('game')", "$('rTitle').textContent = 'You win!'; $('sheet').classList.add('on')"],
    solitaire: ['win', '', 'S.found = [0, 1, 2, 3].map(i => Array.from({length: 13}, (_, k) => i * 13 + k)); win()'],
    sunset_hoops: ['finish', '', 'finish()'],
    typing_game: ['finish', '', "race.start = performance.now() - 30000; __regatta.type([...race.text].join('')); if (!res) finish(performance.now())"],
    word_search: ['finishPuzzle', '', 'finishPuzzle(true)'],
    // on the start screen, once a hunt is over and Done was pressed: paws hit the end card
    animals: ['endHunt', '#go', "endHunt(); setTimeout(() => document.getElementById('done').click(), 1800)"],
    ball_bouncing: ['setPaused', '', 'setPaused(true)'],
    blockdrop: ['onOver', "start('marathon')", 'setTimeout(() => { G.over = true; onOver({}, performance.now()); }, 1800)'],
    bubble_break: ['show', '', "show('sPause')"],
    dead_letter: ['enter', '', "map = Object.fromEntries(p.letters.map(a => [a, a])); render()"],
    deep_miner: ['', '', '__wick.relics()'],
    doodling: ['openBook', '', 'openBook()'],
    emoji_horde: ['openSheet', '#vgo', "openSheet('settings')"],
    firefly_jar: ['pause', '#begin', 'pause()'],
    fishing: ['', '', "document.getElementById('mbtn').click()"],
    five_rungs: ['renderResult', "VIEW.page = 'puzzle'; VIEW.id = PUZZLES[0].id; render()", "renderResult(PUZZLES[0], document.querySelector('.stage'), {st: 'won', marks: ['g', 'g', 'r', 'g']})"],
    fling: ['showResult', 'startLevel(0)', 'showResult(true)'],
    interactive_buddy: ['openSheet', '', 'openSheet()'],
    lumenwright: ['openSheet', '', "openSheet('menu')"],
    memory_match: ['setPaused', '', 'setPaused(true)'],
    mind_meter: ['showResult', 'openTest(TESTS[0].id); startRun()', 'showResult(TESTS[0].id, 300)'],
    pingu_throw: ['finish', 'press()', "setTimeout(() => { S.contact = {dy: .1, ms: 12}; S.dist = 181.4; finish(); }, 400)"],
    pulseforge: ['finish', '#strike', 'finish()'],
    push_mine: ['endSet', "startSet('tap')", 'game.set.reps = 12; endSet()'],
    rubiks_cube: ['side', "__rubik.startLevel('easy')", "(function go() { __rubik.mode === 'play' ? solved() : setTimeout(go, 100); })()"],
    scatter: ['hud', '', "game.state = 'over'; hud()"],
    selfsame: ['showWin', '#tBegin', 'showWin(2, 19, false)'],
    simon_says: ['fail', '#hub', 'setTimeout(() => { S.score = 4; fail(0, 1, 0, 4); }, 1500)'],
    sprocket: ['finish', '#play', 'finish()'],
    strata: ['list', '', 'list(true)'],
    time_travel_agency: ['finale', '', 'finale()'],
    topple: ['toLobby', '#go', 'setTimeout(toLobby, 1500)'],
    tower_of_hanoi: ['win', '', 'win(0)']
};
for (const [id, [, start, end]] of Object.entries(ENDS)) GAMES[id] = async p => {
    const run = code => p.evaluate(s => { (window.__in || (0, eval))(s); }, code);
    if (start.startsWith('#')) await p.locator(start).click({force: true}); else if (start) await run(start);
    await p.waitForTimeout(600);
    await run(end);
    await until(p, () => [...document.querySelectorAll('related-pages')].some(e => e.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})));
    await p.waitForTimeout(600);
};
// every tool page that has the element; a few are looked at in all three windows, the rest on a phone and a desktop
const FULL = ['animal_size_comparison', 'opposite_finder', 'paste_to_download', 'fractal_viewer_3d'];
const TOOLS = entries.filter(e => e.url.startsWith('tools/') && readFileSync(join(ROOT, e.url), 'utf8').includes('<related-pages')).map(e => e.url.slice(6, -5));
const OPEN = {fractal_viewer_3d: async p => {
    await p.evaluate(() => document.getElementById('helpModal').classList.add('show')); await p.locator('#helpModal related-pages').waitFor();
}, drawing_for_kids: async p => { await p.locator('#pages [data-page=""]').click(); await p.locator('#do-more').click(); await p.locator('#more summary').click(); }};   // out of a small child's way

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png'};
// 3D worlds that draw one or two frames a second without a graphics card: one at a time and with patience
const HEAVY = ['cul_de_slash', 'bicycle_ride', 'mushy_peas', 'moorhuhn', 'timberbound', 'lanternwind', 'webcraft', 'bottom_of_the_sea'];
const SIDEWAYS = ['timberbound']; // asks for the phone to be turned
const VIEWS = {phone: {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}, small: {viewport: {width: 360, height: 640}, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 800}}};

async function pages() {
    let chromium;
    try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch (e) { console.log('  skipped: Playwright is not installed'); return; }
    if (shots) mkdirSync(shots, {recursive: true});
    const server = createServer((q, s) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !extname(f) || !existsSync(f)) { s.writeHead(404); return s.end(); }
        s.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}); s.end(readFileSync(f));
    }).listen(0);
    const base = `http://localhost:${server.address().port}/`;
    const browser = await chromium.launch();
    for (const e of entries) if (e.url.startsWith('games/') && readFileSync(join(ROOT, e.url), 'utf8').includes('<related-pages')) ok(!!GAMES[e.url.slice(6, -5)], e.url + ': has a way to its end screen in GAMES or ENDS');
    const ids = new Set(), jobs = [...Object.keys(GAMES).map(id => ['games', id]), ...TOOLS.map(id => ['tools', id])]
        .filter(([, id]) => !only.length || only.includes(id)).flatMap(j => Object.keys(VIEWS).map(v => [...j, v]))
        .filter(([dir, id, v]) => dir === 'games' || FULL.includes(id) || only.length || v !== 'small')
        .filter(([, id, v]) => !['asteroids_3d', 'death_by_ai'].includes(id) || v !== 'small') // no room for it there, the page leaves it out
        .filter(([, id]) => { ids.add(id); return ([...ids].indexOf(id) + 1) % piece[1] === piece[0] % piece[1]; });
    let done = 0; const total = jobs.length;
    const worker = async jobs => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
            const [dir, id, view] = job, what = `${id} (${view})`;
            const {width, height} = VIEWS[view].viewport, turned = SIDEWAYS.includes(id) && view !== 'desktop' && {viewport: {width: height, height: width}}, slow = HEAVY.includes(id) ? 90000 : 0;
            const ctx = await browser.newContext({...VIEWS[view], ...turned, ...(id === 'family_feud' && {reducedMotion: 'reduce'}), deviceScaleFactor: shots && !slow ? 2 : 1});
            const p = await ctx.newPage(), errors = [];
            p.setDefaultTimeout(slow || 25000);
            if (dir === 'games' && ENDS[id]) await p.route(`**/games/${id}.html`, r => {
                const page = readFileSync(join(ROOT, `games/${id}.html`), 'utf8'), at = ENDS[id][0] ? page.search(new RegExp(`(async )?function ${ENDS[id][0]}\\s*\\(`)) : 0;
                if (at < 0) throw new Error(`${id} has no function ${ENDS[id][0]}`);
                r.fulfill({contentType: 'text/html; charset=utf-8', body: at ? page.slice(0, at) + ';window.__in = s => eval(s);' + page.slice(at) : page});
            });
            if (returning) await p.addInitScript(k => {
                if (top !== window) return;
                localStorage['homescreen.v1'] = JSON.stringify({[k]: '2026-01-02'});
                customElements.whenDefined('home-screen').then(() => dispatchEvent(new Event('beforeinstallprompt', {cancelable: true})));
            }, `${dir}/${id}`);
            let fetched = 0;
            p.on('pageerror', e => errors.push(e.message));
            p.on('request', r => { if (r.url().endsWith('related.json')) fetched++; });
            try {
                await p.goto(base + `${dir}/${id}.html`, {waitUntil: 'load'});
                await p.waitForTimeout(700);
                if (dir === 'games') {
                    ok(!fetched && !await p.evaluate(() => [...document.querySelectorAll('related-pages')].some(e => { const b = e.getBoundingClientRect(); return e.checkVisibility({checkOpacity: true, checkVisibilityCSS: true}) && b.height && b.bottom > 0 && b.top < innerHeight; })), what + ': nothing of it before the round is over');
                    // looks all the time and not once a frame: a 3D game without a graphics card draws less than one a second, and the moment the links appear was missed
                    await p.evaluate(() => { (function look() {
                        const n = [...document.querySelectorAll('related-pages')].map(e => e.shadowRoot && e.shadowRoot.querySelector('nav')).find(n => n && n.querySelector('a'));
                        if (n) window.__early = getComputedStyle(n).pointerEvents; else setTimeout(look, 20);
                    })(); });
                    await GAMES[id](p);
                    ok(await p.evaluate(() => !!document.querySelector('related-pages:not([hidden])')), what + ': the end screen has its slot');
                } else if (OPEN[id]) await OPEN[id](p);
                const el = p.locator('related-pages:visible').last();
                await el.evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'}));
                await p.waitForTimeout(1300);
                // a 3D game without a graphics card is slow to notice them: wait for the links themselves, then for them to wake
                if (dir === 'games') { await until(p, () => window.__early).catch(() => {}); const early = await p.evaluate(() => window.__early); ok(early === 'none', what + ': the links wait a moment before they can be tapped', String(early)); }
                if (shots) await p.screenshot({path: join(shots, `${id}_${view}.png`)});
                if (id === 'stack_tower') {
                    // a card that is only faded out: its links must not catch the taps of the next round
                    await p.evaluate(() => window.__in('press()')); await p.waitForTimeout(1200);
                    ok(await p.evaluate(() => !document.querySelector('related-pages').shadowRoot.querySelector('nav').classList.contains('ready')), what + ': the links sleep in the next round');
                    await GAMES[id](p); await p.waitForTimeout(1300);
                }
                if (id === 'nonogram' && view === 'phone') {
                    // the next picture, the first one big enough for the close-up and its message: tools and clock are back, the links gone
                    await p.evaluate(() => window.__in('openPuzzle(PI.reduce((a, b) => b.w > a.w ? b : a))')); await p.waitForTimeout(1500);
                    ok(await p.evaluate(() => !document.getElementById('dock').classList.contains('won') && document.getElementById('onward').hidden && !document.getElementById('tm').textContent.endsWith('00:00')), what + ': the next picture has its tools and a running clock');
                    await GAMES[id](p); await p.waitForTimeout(1300);
                }
                if (dir === 'games') await el.evaluate(async e => { for (let i = 0; i < 100 && !e.shadowRoot.querySelector('nav.ready'); i++) await new Promise(q => setTimeout(q, 100)); });
                const last = el.locator('li a').last();
                // Playwright's own scroll and click wait for frames in which nothing moves, and a heavy page has hardly any
                if (returning && !turned) {
                    const offer = el.locator('home-screen'), there = await offer.waitFor({timeout: slow || 5000}).then(() => true, () => false);
                    ok(there, what + ': the offer for the home screen is there');
                    const wrong = there && await offer.evaluate(h => [...h.shadowRoot.querySelectorAll('button')].flatMap(b => {
                        b.scrollIntoView({block: 'center', behavior: 'instant'});
                        const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                        return [r.left < 0 || r.right > document.documentElement.clientWidth + 1 ? 'outside the window' : '', hit !== h.getRootNode().host ? 'covered by ' + (hit && hit.outerHTML.slice(0, 80)) : ''].filter(Boolean);
                    }));
                    ok(there && !wrong.length, what + ': the offer is in the window and on top', (wrong || []).join(' | '));
                }
                const show = () => slow ? last.evaluate(a => a.scrollIntoView({block: 'center', behavior: 'instant'})) : last.scrollIntoViewIfNeeded();
                await show();
                const r = await el.evaluate(e => {
                    const out = [], w = document.documentElement.clientWidth;
                    for (const a of e.shadowRoot.querySelectorAll('a')) {
                        if (!a.offsetParent) continue;
                        a.scrollIntoView({block: 'center', behavior: 'instant'}); // clear of a bar pinned to the bottom, if the page leaves room for it
                        const b = a.getBoundingClientRect();
                        if (b.left < 0 || b.right > w + 1) out.push('outside the window: ' + a.textContent);
                        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
                        if (hit !== e) out.push('covered by ' + (hit && hit.outerHTML.slice(0, 80)) + ': ' + a.textContent);
                        if (a.scrollWidth > a.clientWidth + 1 && a.closest('li')) out.push('text runs over: ' + a.textContent);
                    }
                    return {out, n: e.shadowRoot.querySelectorAll('li').length};
                });
                ok(r.n >= 2 && r.n <= 3, what + ': two or three suggestions', String(r.n));
                ok(!r.out.length, what + ': every link is in the window and on top', r.out.join('\n          '));
                await p.mouse.move(150, 300); await p.mouse.wheel(300, 0); await p.waitForTimeout(120);
                ok(!await p.evaluate(() => scrollX), what + ': no sideways scrolling');
                await show();
                const press = async () => { if (!slow) return last.click(); const b = await last.evaluate(a => { const b = a.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }); await p.mouse.click(...b); };
                await Promise.all([p.waitForURL(u => !u.pathname.includes('/' + id + '.html'), {timeout: slow || 20000, waitUntil: 'commit'}), press()]);
                ok(true, what);
                if (view === 'phone') {
                    // the same page without the file: no gap, no error
                    const alone = await browser.newContext({...VIEWS[view], serviceWorkers: 'block'}), q = await alone.newPage(); // a worker would fetch past the block
                    await q.route('**/related.json', x => x.abort());
                    await q.goto(base + `${dir}/${id}.html`, {waitUntil: 'load'});
                    if (dir === 'tools') {
                        if (OPEN[id]) await OPEN[id](q);
                        await q.evaluate(() => [...document.querySelectorAll('related-pages')].at(-1).scrollIntoView());
                        await until(q, () => { const e = [...document.querySelectorAll('related-pages')].at(-1); return e.hidden && !e.offsetHeight; }).then(() => ok(true, what), () => ok(false, what + ': no space without the network'));
                    }
                    await alone.close();
                }
            } catch (e) { ok(false, what + ' ran', String(e.message || e).split('\n').slice(0, 4).join(' ')); }
            ok(!errors.length, what + ': no script errors', errors.join(' | '));
            await ctx.close();
            if (++done % 20 === 0 && done < total) process.stderr.write(`  ${done} of ${total} looked at, last ${what}\n`); // whole it runs for minutes, and silence looked like standing still
        }
    };
    const light = jobs.filter(([, id]) => !HEAVY.includes(id));
    await Promise.all([light, light, light, light].map(worker));
    await worker(jobs.filter(([, id]) => HEAVY.includes(id)));
    await browser.close();
    server.close();
}
if (!only.length || only.some(a => a !== 'rules')) await pages();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
