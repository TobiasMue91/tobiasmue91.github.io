// Games on a phone held sideways, or in a low laptop window: can they be started and played there?
//   node test/sideways.mjs                  # every game in the table
//   node test/sideways.mjs hangman bingo    # named games only
//   SITE=/path/to/another/checkout node test/sideways.mjs   # the same questions put to an older version
//
// These games were laid out for a tall phone and a wide desktop. In between, at 740 by 340, the letters of Hangman, the
// boards of Wordle and Word Search and several start buttons lay below an edge that did not scroll. Each now has
// a short layout, usually side by side: @media (max-height:520px) and (min-width:560px). It asks for a width and not for
// "landscape", because a phone held upright with its keyboard open is wider than it is high.
// Promises, at two phone sizes and one laptop size and without any scrolling: the board is all in the window and large
// enough to play on, and everything needed for a turn is in the window, not covered, and big enough for a finger.
// To add a game: `taps` lead from opening the page into play (each is held to the same rule as the controls),
// `board` is [selector, least shorter side], `need` lists the controls. Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = process.env.SITE ? resolve(process.env.SITE) : fileURLToPath(new URL('..', import.meta.url));

const GAMES = {
    'wordle': {board: ['#board', 230], need: ['#kbd button']},
    'word_search': {board: ['#board', 250], need: ['#back']},
    'hangman': {board: ['#plate', 170], need: ['#keys button']},
    'checkers': {taps: ['#play'], board: ['#board', 270], need: ['#undo', '#new']},
    'connect_four': {board: ['#cols', 270], need: ['#lv button', '#undo', '#new', '#snd']},
    'water_sort': {board: ['#c', 300], need: ['#undo', '#top', '#list', '#sound']},
    'nonogram': {board: ['#board', 250], need: ['#tLay', '#tMark', '#undo', '#hintb']},
    'color_flood': {board: ['#board', 270], need: ['#sw button', '#hint', '#lv']},
    'color_guessing_game': {board: ['#field', 270], need: ['#stub', '.slider']},
    'backgammon': {taps: ['#bCpu'], board: ['#board', 210], need: []},
    'kurve': {taps: ['#start'], board: ['#marks', 270], need: ['#pause']},     // half the window steers: its pads are only drawn, and only for touch
    'icy_tower': {taps: ['#startBtn'], board: ['#cv', 200], need: []},
    'number_guess': {taps: ['.sheet .btn.gold'], board: ['#dial', 260], need: ['#dn', '#up', '.try']},
    'mystery_ai': {taps: ['#go', '#bskip'], board: ['#talk', 240], need: ['#askI', '#accB', '#cast button', '#qs button']},
    'death_by_ai': {taps: ['#bill .btn'], need: ['.slip textarea', '.slip button']},
    'family_feud': {taps: ['#bSolo'], board: ['#game .board', 90], need: ['#game .guess input', '#game .go']},
    'rock_paper_scissors': {board: ['#scene', 190], need: ['.key']},
    'crazy_eights': {wait: 3500, board: ['#discard', 60], need: ['#stock']},
    'darts': {need: ['#duo', '#puzzle']},
    'bingo': {board: ['#cards', 210], need: []},
    'mastermind': {board: ['#board', 190], need: ['#palette button', '#bDel', '#bCheck']},
    'minesweeper': {board: ['#minesweeper', 290], need: ['#minesweeper td', '#new', '#flag-mode', '#levels button', '#noguess']},
    'peggle': {board: ['#c', 300], need: ['#power', '#panels', '#mute']},
    '8-ball': {taps: ['#opps button'], board: ['#cv', 230], need: ['#power', '#spin', '#menuBtn']}
};
const SIZES = [[740, 340, true], [667, 320, true], [1093, 500, false]];
const LEAST = 24; // px, the shorter side of anything to be tapped: the least WCAG 2.2 allows

const names = process.argv.slice(2);
for (const n of names) if (!GAMES[n]) { console.error(`no such game in the table: ${n}`); process.exit(2); }
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const base = `http://127.0.0.1:${server.address().port}/games/`;

// what is wrong with the visible elements a selector finds, in words; [] if nothing
const look = ({sel, least, cover}) => {
    const all = [...document.querySelectorAll(sel)].filter(e => e.checkVisibility({visibilityProperty: true, opacityProperty: true}));
    if (!all.length) return [`${sel} is not shown`];
    const bad = [];
    for (const e of all) {
        const r = e.getBoundingClientRect(), name = all.length > 1 ? `${sel} "${(e.innerText || e.ariaLabel || '').trim().slice(0, 12)}"` : sel;
        if (Math.min(r.width, r.height) < least) bad.push(`${name} is only ${Math.round(r.width)}x${Math.round(r.height)}`);
        else if (r.left < -2 || r.top < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2) bad.push(`${name} leaves the window (${[r.left, r.top, r.right, r.bottom].map(Math.round)})`);
        else if (cover) {
            const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!h || !(e === h || e.contains(h) || h.contains(e))) bad.push(`${name} is covered by ${h ? h.id || h.className || h.tagName : 'nothing'}`);
        }
    }
    return bad;
};

let failed = 0, passed = 0, next = 0;
const browser = await chromium.launch();
const jobs = Object.keys(GAMES).filter(n => !names.length || names.includes(n)).flatMap(n => SIZES.map(s => [n, s]));
await Promise.all(Array.from({length: 4}, async () => {
    while (next < jobs.length) {
        const [name, [width, height, phone]] = jobs[next++], g = GAMES[name], bad = [];
        const ctx = await browser.newContext({viewport: {width, height}, isMobile: phone, hasTouch: phone, serviceWorkers: 'block'});
        await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
        const p = await ctx.newPage();
        // what comes in with an animation gets four seconds to be in its place
        const check = async q => {
            let r; const until = Date.now() + 4000;
            do { r = await p.evaluate(look, q); if (r.length) await p.waitForTimeout(150); } while (r.length && Date.now() < until);
            bad.push(...r); return !r.length;
        };
        try {
            await p.goto(base + name + '.html', {waitUntil: 'domcontentloaded'});
            await p.waitForTimeout(700);
            let on = true;
            for (const sel of g.taps || []) {
                if (!(on = await check({sel, least: LEAST, cover: true}))) break;
                const at = await p.evaluate(s => { const r = [...document.querySelectorAll(s)].find(e => e.checkVisibility()).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
                if (phone) await p.touchscreen.tap(...at); else await p.mouse.click(...at);
                await p.waitForTimeout(500);
            }
            if (on) {
                if (g.wait) await p.waitForTimeout(g.wait);
                if (g.board) await check({sel: g.board[0], least: g.board[1], cover: false});
                for (const sel of g.need) await check({sel, least: LEAST, cover: true});
            }
        } catch (e) { bad.push(e.message.split('\n')[0]); }
        await ctx.close();
        if (bad.length) { failed++; console.error(`FAIL ${name} at ${width}x${height}: ${bad.slice(0, 4).join('; ')}${bad.length > 4 ? `; and ${bad.length - 4} more` : ''}`); } else passed++;
    }
}));
await browser.close();
server.close();
console.log(`${passed} of ${jobs.length} game and window pairs can be played without scrolling, ${failed} failed`);
process.exit(failed ? 1 : 0);
