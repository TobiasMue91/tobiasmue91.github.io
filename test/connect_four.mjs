#!/usr/bin/env node
// Test suite for games/connect_four.html.
//
// The page's computer opponent is a search: negamax with alpha-beta, a transposition table,
// history ordering and a narrowed root window. Every one of those is a way to prune a move
// that should have been looked at, and a pruning bug does not crash - it just plays a worse
// move, which nobody can tell from the page. So this runs the page's own AI block in Node
// and checks it against things that are certain. The same goes for the judge, which tells a player after a round which disc
// decided it: a wrong answer there looks just as sure as a right one. No browser, no server.
//
//   node test/connect_four.mjs                  # everything
//   node test/connect_four.mjs search           # named suites only
//   node test/connect_four.mjs --page=path.html # run against another copy of the page
//
// Suites:
//   search   - the pruned search returns exactly what plain minimax does on random positions
//   tactics  - every level takes a win; Easy overlooks a threat now and then, the others block it, never play under the
//              opponent's winning cell when another move exists, and all answer legally
//   decider  - on played-out games: what judge.decider() calls the deciding disc, what it gave away and
//              the columns it says were better agree with a plain solver that shares no code with the page

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'games', 'connect_four.html');
const ALL = ['search', 'tactics', 'decider'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => {
    failures++;
    console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`);
};
const pass = what => {
    passes++;
    if (process.env.VERBOSE) console.log(`  ok    ${what}`);
};
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

// The AI is the page's <script id="core">; it touches no DOM.
// A plain-minimax twin is spliced in beside it so both see the same board and evaluation.
const HTML = readFileSync(PAGE, 'utf8'), OPEN = '<script id="core">', at = HTML.indexOf(OPEN);
if (at < 0) {
    console.log(`could not find ${OPEN} in ` + PAGE);
    process.exit(1);
}
const EXPORT = 'return { chooseMove };';
let src = HTML.slice(at + OPEN.length, HTML.indexOf('</script>', at));
if (!src.includes(EXPORT)) {
    console.log('the AI block no longer ends in `' + EXPORT + '`; update the test');
    process.exit(1);
}
src = src.replace(EXPORT, `
    function minimax(depth, p, ply) {
      const o = 3 - p;
      for (let c = 0; c < 7; c++) if (winningCol(c, p)) return WIN - ply;
      if (moves === 42) return 0;
      const threats = [];
      for (let c = 0; c < 7; c++) if (winningCol(c, o)) threats.push(c);
      if (threats.length > 1) return -(WIN - ply - 1);
      if (depth <= 0) return evaluate(p);
      let best = -Infinity;
      for (const c of threats.length ? threats : ORDER) {
        if (height[c] >= 6) continue;
        let v;
        if (height[c] < 5 && completes(c * 6 + height[c] + 1, o)) v = -(WIN - ply - 2);
        else { play(c, p); v = -minimax(depth - 1, o, ply + 1); unplay(c); }
        if (v > best) best = v;
      }
      return best;
    }
    return {
      chooseMove, load, minimax,
      pruned: (depth, p) => { deadline = Infinity; return negamax(depth, -Infinity, Infinity, p, 0); },
      root: (depth, p, narrow) => { deadline = Infinity; return scoreRoot(depth, p, null, narrow); }
    };`);
const {ai, AI_LEVELS, judge} = new Function(src + '\nreturn { ai, AI_LEVELS, judge };')();
const LEVELS = Object.keys(AI_LEVELS);

// --- helpers: the page's board is game.board[row][col], row 0 at the bottom ---------------
function mulberry(a) {
    return () => {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
const empty = () => Array.from({length: 6}, () => Array(7).fill(null));
const drop = (bd, c) => { for (let r = 0; r < 6; r++) if (bd[r][c] === null) return r; return -1; };
function wins(bd, p) {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++)
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
            let k = 0;
            for (; k < 4; k++) {
                const rr = r + k * dr, cc = c + k * dc;
                if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || bd[rr][cc] !== p) break;
            }
            if (k === 4) return true;
        }
    return false;
}
const other = p => p === 'red' ? 'yellow' : 'red';
// A random legal position nobody has won yet, and whose turn it is (red always starts).
function randomPosition(rnd, moves) {
    for (;;) {
        const bd = empty();
        let p = 'red', done = false;
        for (let i = 0; i < moves && !done; i++) {
            const cols = [0, 1, 2, 3, 4, 5, 6].filter(c => drop(bd, c) >= 0);
            const c = cols[Math.floor(rnd() * cols.length)];
            bd[drop(bd, c)][c] = p;
            done = wins(bd, p);
            p = other(p);
        }
        if (!done) return [bd, p];
    }
}
const legal = bd => [0, 1, 2, 3, 4, 5, 6].filter(c => drop(bd, c) >= 0);
function winsWith(bd, c, p) {
    const r = drop(bd, c);
    if (r < 0) return false;
    bd[r][c] = p;
    const w = wins(bd, p);
    bd[r][c] = null;
    return w;
}
// Does playing c let the opponent win on the very next move?
function handsOver(bd, c, p) {
    const r = drop(bd, c);
    bd[r][c] = p;
    const bad = !wins(bd, p) && legal(bd).some(k => winsWith(bd, k, other(p)));
    bd[r][c] = null;
    return bad;
}
const show = bd => bd.slice().reverse().map(row => row.map(v => v ? v[0] : '.').join('')).join('/');

// --- suites ------------------------------------------------------------------------------
function suiteSearch() {
    section('search');
    const rnd = mulberry(1);
    let n = 0, bad = 0, rootBad = 0;
    for (let t = 0; t < 400; t++) {
        const [bd, player] = randomPosition(rnd, 4 + Math.floor(rnd() * 22));
        const p = player === 'red' ? 1 : 2, depth = 1 + (t % 5);
        ai.load(bd);
        const want = ai.minimax(depth, p, 0);
        ai.load(bd);
        const got = ai.pruned(depth, p);
        n++;
        if (got !== want && bad++ < 3) fail(`alpha-beta at depth ${depth}`, `${show(bd)}: pruned ${got}, minimax ${want}`);

        // The narrowed root may leave losing moves as bounds, but the best score and every
        // move that reaches it must come back exact.
        ai.load(bd);
        const full = ai.root(depth, p, false);
        ai.load(bd);
        const narrow = ai.root(depth, p, true);
        const top = s => Math.max(...s.map(x => x.score));
        const best = s => s.filter(x => x.score === top(s)).map(x => x.col).sort().join();
        if ((top(full) !== top(narrow) || best(full) !== best(narrow)) && rootBad++ < 3)
            fail(`narrow root window at depth ${depth}`, `${show(bd)}: full ${JSON.stringify(full)} narrow ${JSON.stringify(narrow)}`);
    }
    check(bad === 0, `pruned search matches plain minimax on ${n} positions`, `${bad} mismatches`);
    check(rootBad === 0, `narrowed root finds the same best moves on ${n} positions`, `${rootBad} mismatches`);
}

function suiteTactics() {
    section('tactics');
    const rnd = mulberry(2);
    const tally = {};
    for (const level of LEVELS) tally[level] = {take: 0, block: 0, under: 0, illegal: 0, cases: 0};
    for (let t = 0; t < 250; t++) {
        const [bd, p] = randomPosition(rnd, 6 + Math.floor(rnd() * 30));
        const cols = legal(bd);
        if (!cols.length) continue;
        const winning = cols.filter(c => winsWith(bd, c, p));
        const threats = cols.filter(c => winsWith(bd, c, other(p)));
        const safe = cols.filter(c => !handsOver(bd, c, p));
        for (const level of LEVELS) {
            const c = ai.chooseMove(bd, p, level), s = tally[level];
            s.cases++;
            if (!cols.includes(c)) { s.illegal++; continue; }
            if (winning.length) { if (!winning.includes(c)) s.take++; continue; }
            if (threats.length === 1 && c !== threats[0]) s.block++;
            if (safe.length && !safe.includes(c)) s.under++;
        }
    }
    for (const level of LEVELS) {
        const s = tally[level];
        check(s.illegal === 0, `${level}: always plays a legal column (${s.cases} positions)`, `${s.illegal} illegal`);
        check(s.take === 0, `${level}: takes a win when one is on the board`, `${s.take} missed`);
        if (AI_LEVELS[level].slip) {                 // the one for beginners overlooks something now and then, and not all the time
            check(s.block > 5 && s.block < s.cases * .45, `${level}: misses a block now and then`, `${s.block} of ${s.cases}`);
            continue;
        }
        check(s.block === 0, `${level}: blocks a single threat`, `${s.block} not blocked`);
        check(s.under === 0, `${level}: never hands over a win another move would avoid`, `${s.under} times`);
    }

    // A full board but one column: the only move.
    const bd = empty();
    const fill = 'rryyrry' + 'yyrryyr' + 'rryyrry' + 'yyrryyr' + 'rryyrry' + 'yyrryy.';
    for (let i = 0; i < 42; i++) if (fill[i] !== '.') bd[Math.floor(i / 7)][i % 7] = fill[i] === 'r' ? 'red' : 'yellow';
    for (const level of LEVELS)
        check(ai.chooseMove(bd, 'yellow', level) === 6, `${level}: finds the last empty column`);
}

// A second opinion that shares nothing with the page: the board as a string, a map of what was seen, no pruning but one.
function solver() {
    const seen = new Map();
    const value = (bd, p) => {                      // 1 the side to move wins, 0 a draw, -1 it loses
        const cols = legal(bd);
        if (!cols.length) return 0;
        const key = show(bd);
        if (seen.has(key)) return seen.get(key);
        let best = cols.some(c => winsWith(bd, c, p)) ? 1 : -1;
        for (const c of best > 0 ? [] : cols) { best = Math.max(best, -after(bd, c, p, value)); if (best > 0) break; }
        seen.set(key, best);
        return best;
    };
    return value;
}
function after(bd, c, p, value) { const r = drop(bd, c); bd[r][c] = p; const v = wins(bd, p) ? -1 : value(bd, other(p)); bd[r][c] = null; return v; }

function suiteDecider() {
    section('decider');
    const rnd = mulberry(3), tally = {games: 0, drawn: 0, turn: 0, had: 0, better: 0, wins: 0, silent: 0, early: 0};
    const LATE = 28;                                // from here on the plain solver is quick enough to know everything
    for (let t = 0; t < 4000 && tally.games < 60; t++) {
        const bd = empty(), list = [], first = rnd() < .5 ? 'red' : 'yellow'; let p = first, won = null;
        while (list.length < 42 && !won) {
            const cols = legal(bd), w = cols.filter(c => winsWith(bd, c, p)), b = cols.filter(c => winsWith(bd, c, other(p))), s = cols.filter(c => !handsOver(bd, c, p));
            const from = w.length ? w : b.length ? b : s.length ? s : cols, c = from[Math.floor(rnd() * from.length)];
            bd[drop(bd, c)][c] = p; list.push(c); if (wins(bd, p)) won = p; p = other(p);
        }
        if (list.length < 30) continue;
        const value = solver(), back = bd.map(r => r.slice()), by = n => n % 2 ? other(first) : first;
        let want = null;
        for (let n = list.length - 1; n >= LATE && !want; n--) {
            const c = list[n]; let r = 5; while (back[r][c] === null) r--; back[r][c] = null;
            const q = by(n), end = !won ? 0 : won === q ? 1 : -1, had = value(back, q);
            if (had === end) continue;
            const four = legal(back).filter(k => winsWith(back, k, q));
            want = {turn: n, had, wins: four.length > 0, better: four.length ? four : legal(back).filter(k => -after(back, k, q, value) === had)};
        }
        const got = judge.decider(list, first === 'red' ? 1 : 2, won ? won === 'red' ? 1 : 2 : 0, 300);
        if (!want) { if (got.turn >= LATE) { tally.early++; fail('decider named although nothing was given away that late', `${list.join('')}: ${JSON.stringify(got)}`); } continue; }
        tally.games++; if (!won) tally.drawn++;
        const bad = k => { if (tally[k]++ < 2) fail(`decider: ${k}`, `${first} ${list.join('')}: page ${JSON.stringify(got)}, solver ${JSON.stringify(want)}`); };
        if (got.turn === undefined) { bad('silent'); continue; }
        if (got.turn !== want.turn) { bad('turn'); continue; }
        if (got.had !== want.had) bad('had');
        if (got.wins !== want.wins) bad('wins');
        if (got.better.join() !== want.better.join()) bad('better');
    }
    check(tally.games === 60 && tally.drawn > 5, `enough games with a late decider (${tally.games}, ${tally.drawn} of them drawn)`, JSON.stringify(tally));
    for (const k of ['silent', 'turn', 'had', 'wins', 'better', 'early']) check(!tally[k], `${k} agrees with the plain solver`, `${tally[k]} games`);

    // Earlier in the game the plain solver is too slow. There the judge has to agree with the computer opponent's search, which
    // shares nothing with it, with itself one disc further on, and with itself in the mirror.
    let n = 0, twin = 0, kids = 0, mirror = 0;
    for (let t = 0; t < 40; t++) {
        const len = 12 + t % 9, bd = empty(), list = [];
        while (list.length < len) {
            const p = list.length % 2 ? 'yellow' : 'red', from = legal(bd).filter(c => !winsWith(bd, c, p));
            if (!from.length) break;
            const c = from[Math.floor(rnd() * from.length)]; bd[drop(bd, c)][c] = p; list.push(c);
        }
        if (list.length < len) continue;
        n++;
        const v = judge.value(list, Infinity);
        if (len > 16) { ai.load(bd); if (Math.sign(ai.pruned(42 - len, len % 2 + 1)) !== v) twin++; }
        if (judge.value(list.map(c => 6 - c), Infinity) !== v) mirror++;
        const p = len % 2 ? 'yellow' : 'red';
        if (Math.max(...legal(bd).map(c => winsWith(bd, c, p) ? 1 : -judge.value([...list, c], Infinity))) !== v) kids++;
    }
    check(!twin, `${n} positions after 12 to 20 discs: the other search sees the same winner`, `${twin} differ`);
    check(!kids, 'and a position is worth what its best move is worth', `${kids} differ`);
    check(!mirror, 'and the same in the mirror', `${mirror} differ`);
    // no time: it says nothing rather than something wrong
    const none = judge.decider([3, 3, 2, 4], 1, 0, -1);
    check(none.known > 0 && none.turn === undefined, 'without time it names nobody', JSON.stringify(none));
    // except for what lies open: red lets yellow's three on the floor become four, or lifts it to the hole above
    const miss = judge.decider([0, 1, 6, 2, 5, 3, 6, 4], 1, 2, -1), lift = judge.decider([0, 3, 0, 4, 6, 5, 6, 3, 1, 4, 0, 5, 2, 2], 1, 2, -1);
    check(miss.turn === 6 && (miss.had !== null || miss.blocks), 'a four left open at the last disc is named', JSON.stringify(miss));
    check(lift.turn === 12 && (lift.had !== null || lift.gives) && !lift.better.includes(2), 'so is the disc that gave the hole above it', JSON.stringify(lift));
    // and where nothing could be done about the last disc, what made the trap: two fours open, one above the other, or no harmless column
    const seen = [0, 0, 0], roll = mulberry(5), put = (bd, c, p) => { bd[drop(bd, c)][c] = p; }; let wrong = 0;
    for (let g = 0; g < 4000; g++) {
        const list = [], bd = empty(); let won = null;
        while (!won && list.length < 42) {
            const p = list.length % 2 ? 'yellow' : 'red', o = p === 'red' ? 'yellow' : 'red', can = legal(bd), any = a => a[Math.floor(roll() * a.length)];
            const win = can.filter(c => winsWith(bd, c, p)), block = can.filter(c => winsWith(bd, c, o)), c = any(win.length ? win : block.length ? block : can);
            if (winsWith(bd, c, p)) won = p; put(bd, c, p); list.push(c);
        }
        if (!won) continue;
        const got = judge.decider(list, 1, won === 'red' ? 1 : 2, -1); if (!got.trap) continue;
        const b = empty(); list.slice(0, -2).forEach((c, n) => put(b, c, n % 2 ? 'yellow' : 'red'));
        const loser = won === 'red' ? 'yellow' : 'red', open = legal(b).filter(c => winsWith(b, c, won));
        const lost = legal(b).every(c => { const d = b.map(r => [...r]); put(d, c, loser); return legal(d).some(x => winsWith(d, x, won)); });
        seen[Math.min(2, got.trap.length)]++; if (!lost || open.join() !== got.trap.join()) wrong++;
    }
    check(!wrong && seen.every(n => n > 0), `a trap is one: ${seen[2]} with two fours open, ${seen[1]} with a hole above the block, ${seen[0]} with no harmless column`, `${wrong} wrong, ${seen}`);
}

const RUN = {search: suiteSearch, tactics: suiteTactics, decider: suiteDecider};
for (const s of suites) {
    if (!RUN[s]) { console.log(`unknown suite "${s}" (have: ${ALL.join(', ')})`); process.exit(1); }
    RUN[s]();
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
