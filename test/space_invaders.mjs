#!/usr/bin/env node
// Test suite for games/space_invaders.html (Low Moon).
//
// The rules live in the page's DOM-free <script id="core"> and are played here in Node; `page` opens the page itself.
//
//   node test/space_invaders.mjs                # everything
//   node test/space_invaders.mjs march score    # named suites only
//
// Promises
//   racks    both racks, the arcade's 11 by 5 and the upright 9 by 6, are worth 990 points and have the same floor to walk
//   march    a round of the swarm takes one step per invader left; it never leaves the field, drops only at a wall, lands on the cannon's line
//   shots    one shot of yours and three of theirs at most, one of each kind; no shot passes through an invader; an invader on top of the cannon is silent
//   score    30, 20 and 10 by rank, 300 for the ship on shot 23 and 38, one more cannon at 1500 and only one
//   bunkers  a shot takes a bite, never gives anything back; invaders walk them away
//   waves    each wave starts as low as in the arcade, with whole bunkers and the score and cannons kept
//   save     the same input gives the same game, through JSON as well; a damaged save is refused
//   balance  a player who sees and aims badly gets about as far on the upright rack as on the wide one
//   page     (Chromium) keys, finger, a reload in play, giving up, a damaged save, the old best score, sizes on a phone
import {readFileSync, existsSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(ROOT, 'games/space_invaders.html'), 'utf8');
const box = vm.createContext({});
vm.runInContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nthis.LOW = LOW;', box);
const L = box.LOW, SHAPES = ['wide', 'tall'];
const only = process.argv.slice(2), want = n => !only.length || only.includes(n);
let ok = 0, bad = 0;
const check = (pass, what, detail = '') => { if (pass) ok++; else { bad++; console.error(`FAIL ${what} ${detail}`); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rng = seed => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const idle = {dir: 0, fire: false};
const ready = (shape, change = {}) => { const s = L.start(shape); while (s.mode === 'enter') L.step(s, idle); return Object.assign(s, change); };

if (want('racks')) for (const shape of SHAPES) {
    const s = ready(shape), xs = s.aliens.map(a => a.x);
    check(s.aliens.reduce((n, a) => n + L.POINTS[a.k], 0) === 990, `${shape}: a rack is worth 990`);
    check(Math.max(...xs) + L.LANE - 6 + (6 - Math.min(...xs)) === L.SHAPES[shape].w - 12 - 40, `${shape}: 40 pixels of free floor`);
    check(Math.max(...s.aliens.map(a => a.y)) === 128, `${shape}: the first wave starts at the arcade's height`);
}

if (want('march')) for (const shape of SHAPES) for (const keep of [54, 20, 3, 1]) {
    const s = ready(shape, {lives: 1e6}), f = L.SHAPES[shape];
    s.aliens = s.aliens.slice(0, keep); s.bunkers.forEach(b => b.bits.fill(0));
    const n = s.aliens.length;
    let out = 0, badDrop = 0, moved = new Map(s.aliens.map((a, i) => [i, 0])), ticks = 0, lastY = s.aliens.map(a => a.y);
    while (s.mode !== 'over' && ticks < 2e5) {
        const before = s.aliens.map(a => [a.x, a.y]), wasDying = s.mode !== 'play';
        L.step(s, idle); ticks++;
        const changed = s.aliens.filter((a, i) => a.x !== before[i][0] || a.y !== before[i][1]).length;
        if (!wasDying && changed !== 1) badDrop++;
        for (const a of s.aliens) if (a.x < 6 || a.x + L.LANE > f.w - 6) out++;
    }
    check(!out, `${shape}, ${n} left: nobody leaves the field`, out);
    check(!badDrop, `${shape}, ${n} left: exactly one invader walks per step`, badDrop);
    check(s.why === 'landed' && Math.max(...s.aliens.map(a => a.y)) === 216, `${shape}, ${n} left: they land on the cannon's line`, s.why);
}

if (want('shots')) for (const shape of SHAPES) {
    const r = rng(5), f = L.SHAPES[shape];
    let twoOfAKind = 0, tunnelled = 0, silent = 0, kills = 0;
    for (let g = 0; g < 12; g++) {
        const s = ready(shape, {lives: 1e6}); let to = 90;
        for (let t = 0; t < 6000 && s.mode !== 'over'; t++) {
            if (t % 40 === 0) to = 8 + r() * (f.w - 16);
            const shot = s.shot && {...s.shot}, saw = s.aliens.map(a => ({...a}));
            const ev = L.step(s, {to, fire: true});
            if (new Set(s.bombs.map(b => b.k)).size !== s.bombs.length) twoOfAKind++;
            if (ev.some(e => e.e === 'kill')) kills++;
            // a shot still flying cannot have crossed an invader that stood in its way before and after the step
            if (shot && s.shot && s.shot.x === shot.x && s.shot.y < shot.y) for (const a of saw) { const now = s.aliens.find(q => q.c === a.c && q.y === a.y && q.x === a.x); if (now && shot.x >= L.laneLeft(a) && shot.x < L.laneLeft(a) + L.WIDTH[a.k] && shot.y >= a.y + 8 && s.shot.y < a.y + 8) tunnelled++; }
        }
    }
    check(!twoOfAKind, `${shape}: never two of their shots of one kind`); check(kills > 50 && !tunnelled, `${shape}: no shot passes through an invader`, tunnelled);
    const s = ready(shape); s.aliens = s.aliens.filter(a => a.c === 4 && a.y === 128); s.aliens[0].y = 208; s.x = s.aliens[0].x; s.reload = 0;
    for (let t = 0; t < 60; t++) if (L.step(s, idle).some(e => e.e === 'bomb')) silent++;
    check(!silent, `${shape}: an invader on top of the cannon does not fire`);
}

if (want('score')) for (const shape of SHAPES) {
    for (const k of [0, 1, 2]) {
        const s = ready(shape), a = s.aliens.find(q => q.k === k);
        s.aliens = [a, {...s.aliens[0], x: 26, y: 40}]; s.cur = 0; s.shot = {x: Math.round(a.x + 6), y: a.y + 11};
        L.step(s, idle);
        check(s.score === [10, 20, 30][k], `${shape}: rank ${k} is worth ${[10, 20, 30][k]}`, s.score);
    }
    const got = n => { const s = ready(shape, {fired: n}); s.saucer = {x: 90, v: .75}; s.shot = {x: 98, y: L.SHAPES[shape].saucerY + 9}; L.step(s, idle); return s.score; };
    check(got(23) === 300 && got(38) === 300 && got(24) !== 300, `${shape}: 300 on shot 23 and every 15th after`, [got(23), got(38), got(24)]);
    const s = ready(shape, {score: 1490}), hit = () => { const a = s.aliens.at(-1); s.freeze = 0; s.shot = {x: Math.round(a.x + 6), y: a.y + 11}; return L.step(s, idle); };
    const first = hit(); check(s.lives === 4 && first.some(e => e.e === 'extra'), `${shape}: one more cannon at 1500`); s.score = 2990; hit(); check(s.lives === 4, `${shape}: and only once`);
}

if (want('bunkers')) for (const shape of SHAPES) {
    const s = ready(shape, {lives: 1e6}), count = () => s.bunkers.reduce((n, b) => n + b.bits.reduce((m, r) => m + r.toString(2).replaceAll('0', '').length, 0), 0);
    let last = count(), grew = 0; const full = last;
    for (let t = 0; t < 4000 && s.mode === 'play' | s.mode === 'dying'; t++) { L.step(s, {to: s.bunkers[1].x + 11, fire: true}); const n = count(); if (n > last) grew++; last = n; }
    check(!grew && last < full, `${shape}: bunkers only ever lose`, `${full} -> ${last}`);
    s.aliens = [{x: s.bunkers[0].x, y: 196, k: 0, c: 0, f: 0}]; s.mode = 'play'; s.cur = 0; s.drop = false; s.dir = 1;
    for (let t = 0; t < 40; t++) L.step(s, {to: 170, fire: false});
    check(s.bunkers[0].bits.slice(4, 12).every(r => (r & 0x3fffc) === 0), `${shape}: an invader walks a bunker away`);
}

if (want('waves')) for (const shape of SHAPES) {
    const lows = [];
    for (let w = 1; w <= 18; w++) { const s = L.start(shape); s.wave = w; s.score = 777; s.lives = 2; L.wave(s); lows.push((Math.max(...s.aliens.map(a => a.y)) - 128) / 8); check(s.score === 777 && s.lives === 2, `${shape}: wave ${w} keeps score and cannons`); }
    check(same(lows, [0, 3, 5, 6, 6, 6, 7, 7, 7, 3, 5, 6, 6, 6, 7, 7, 7, 3]), `${shape}: how low each wave starts`, lows);
    const s = ready(shape); s.aliens = s.aliens.slice(0, 1); s.shot = {x: Math.round(s.aliens[0].x + 6), y: s.aliens[0].y + 11}; L.step(s, idle);
    check(s.mode === 'clear', `${shape}: the last invader ends the wave`);
    for (let t = 0; t < 101; t++) L.step(s, idle);
    check(s.wave === 2 && s.aliens.length === (shape === 'wide' ? 55 : 54), `${shape}: and the next one comes`);
}

// Somebody who looks now and then, aims beside it and steps out of the way if a bomb is seen.
function bot(shape, seed, {think, see, care, err}) {
    const r = rng(seed * 7919 + 1), s = L.start(shape), w = L.SHAPES[shape].w;
    let to = 90, wait = 0;
    for (let t = 0; t < 72000 && s.mode !== 'over'; t++) {
        if (--wait <= 0) {
            wait = think + Math.floor(r() * 6);
            const mid = s.x + 6.5, fall = 4 / 3, front = s.aliens.filter(a => !s.aliens.some(b => b.c === a.c && b.y > a.y));
            const meets = x => s.bombs.some(m => { if (216 - m.y > see) return false; for (let q = Math.max(0, (210 - m.y) / fall); q < (224 - m.y) / fall; q += 2) if (Math.abs(mid + Math.sign(x - mid) * Math.min(Math.abs(x - mid), 1.8 * q) - m.x) < 8) return true; return false; });
            const aim = front.map(a => a.x + 6 + (212 - a.y) / 4 / s.aliens.length * 2 * s.dir).sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid));
            const goal = (aim[Math.floor(r() * Math.min(3, aim.length))] ?? mid) + (r() - .5) * err;
            to = r() < care ? [goal, mid, mid - 12, mid + 12, mid - 24, mid + 24, mid - 40, mid + 40].filter(x => x > 8 && x < w - 8).find(x => !meets(x)) ?? goal : goal;
        }
        L.step(s, {to, fire: true});
    }
    return s;
}
if (want('save')) for (const shape of SHAPES) {
    const a = L.start(shape); let b = L.start(shape); const r = rng(9);
    for (let t = 0; t < 5000 && a.mode !== 'over'; t++) { const i = {dir: Math.floor(r() * 3) - 1, fire: r() < .7}; L.step(a, i); L.step(b, i); if (t % 371 === 0) { const c = L.mend(JSON.stringify(b)); if (!c && b.mode !== 'over') { check(false, `${shape}: a game under way is taken back`, t); break; } b = c ?? b; } }
    check(same(a, b), `${shape}: stored and taken back, the game goes on the same`);
    const s = ready(shape), text = JSON.stringify(s), broken = [null, '', '{', '[]', '5', text.slice(0, -40), text.replace('"tall"', '"x"').replace('"wide"', '"x"')];
    for (const k of ['aliens', 'bunkers', 'bombs', 'table', 'score', 'dir', 'x', 'mode', 'next']) { const c = structuredClone(s); delete c[k]; broken.push(JSON.stringify(c)); broken.push(JSON.stringify({...s, [k]: 'moon'})); }
    check(broken.every(t => L.mend(t) === null), `${shape}: a damaged save is refused`, broken.findIndex(t => L.mend(t) !== null));
    check(L.mend(JSON.stringify({...s, mode: 'over'})) === null, `${shape}: a game that is over is not taken back`);
}
if (want('balance')) {
    const mid = a => a.sort((x, y) => x - y)[a.length >> 1], skill = {think: 14, see: 60, care: .85, err: 8};
    const [wide, tall] = SHAPES.map(sh => { const g = Array.from({length: 40}, (_, i) => bot(sh, i + 1, skill)); return {score: mid(g.map(s => s.score)), acc: mid(g.map(s => s.hits / s.shots))}; });
    check(Math.abs(tall.score / wide.score - 1) < .3, 'balance: about the same score on both racks', JSON.stringify({wide, tall}));
    check(Math.abs(tall.acc - wide.acc) < .08, 'balance: about as many hits a shot', JSON.stringify({wide, tall}));
    if (process.env.VERBOSE) console.log({wide, tall});
}

if (want('page')) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/games/space_invaders.html`, browser = await chromium.launch();
    const open = async (phone, stored = {}) => {
        const c = await browser.newContext(phone ? {viewport: {width: 390, height: 664}, hasTouch: true, isMobile: true} : {viewport: {width: 1280, height: 800}}), p = await c.newPage();
        await p.goto(url.replace('space_invaders.html', 'none')).catch(() => {});
        await p.evaluate(o => { for (const k in o) localStorage.setItem(k, o[k]); }, stored);
        p.on('pageerror', e => check(false, 'page: no error', e.message));
        await p.goto(url); return p;
    };
    const now = p => p.evaluate(() => ({phase, x: S.x, score: S.score, wave: S.wave, lives: S.lives, n: S.aliens.length, shots: S.shots, shape: S.shape, mode: S.mode, best: document.getElementById('best').textContent}));
    const running = p => p.waitForFunction(() => S.mode === 'play', null, {timeout: 8000});
    await Promise.all([(async () => {
        const p = await open(false, {'si-hi': '1230', 'si-sound': 'off'});
        check((await now(p)).best === '1230' && await p.evaluate(() => loud === false), 'page: best score and sound setting of the old page are kept');
        const wrong = await p.evaluate(() => { const no = []; for (const k of [0, 1, 2]) for (const f of [0, 1]) {
            const c = pic(k, f, '#123456'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            if (c.width !== ART[k][f][0].length || ART[k][f].some((r, y) => [...r].some((ch, x) => (ch === '#') !== d[(y * c.width + x) * 4 + 3] > 0))) no.push([k, f]);
            if (LOW.laneLeft({x: 7, k}) % 1) no.push([k, 'between two pixels']);
        } return no.join(' '); });
        check(!wrong, 'page: every invader keeps its own shape in both poses, on whole pixels', wrong);
        await p.keyboard.press('Space'); check((await now(p)).phase === 'play' && (await now(p)).shape === 'wide', 'page: Space starts, a wide window gets the arcade rack');
        await running(p); const a = await now(p);
        await p.keyboard.down('ArrowRight'); await p.keyboard.down('Space'); await p.waitForTimeout(700); await p.keyboard.up('ArrowRight'); await p.keyboard.up('Space');
        const b = await now(p); check(b.x > a.x + 20 && b.shots >= 1, 'page: keys steer and fire', JSON.stringify([a.x, b.x, b.shots]));
        await p.keyboard.press('KeyP'); check((await now(p)).phase === 'pause', 'page: P pauses'); await p.keyboard.press('KeyP'); check((await now(p)).phase === 'play', 'page: and goes on');
        await p.evaluate(() => { S.score = 450; S.lives = 2; S.aliens.length = 30; S.cur = 0; });
        await p.waitForTimeout(200); await p.reload(); await p.reload();
        check(await p.locator('#start').textContent() === 'Go on' && /450/.test(await p.locator('#keys').textContent()), 'page: after two reloads the title offers to go on');
        await p.click('#start'); const c = await now(p); check(c.score >= 450 && c.score < 520 && c.lives <= 2 && c.n > 25 && c.n <= 30, 'page: with the same game', JSON.stringify(c));
        await p.click('#pauseB'); await p.click('#quit'); check(await p.locator('#over.on').count() === 1, 'page: a game can be given up');
        await p.reload(); check(await p.locator('#start').textContent() === 'Play' && await p.locator('#fresh').isHidden(), 'page: and does not come back');
    })(), (async () => {
        const p = await open(true); await p.tap('#start'); await running(p);
        const s = await now(p); check(s.shape === 'tall', 'page: a phone held upright gets the upright rack');
        const size = await p.evaluate(() => ({one: 11 * view.scale, field: view.w * view.h / innerWidth / innerHeight, end: view.y + view.h}));
        check(size.one >= 21 && size.field > .7 && size.end < 600, 'page: which fills it and leaves room for a thumb', JSON.stringify(size));
        const touch = (type, x) => p.evaluate(([type, x]) => document.getElementById('screen').dispatchEvent(new PointerEvent(type, {pointerId: 7, pointerType: 'touch', clientX: x, clientY: 610, bubbles: true})), [type, x]);
        await touch('pointerdown', 200); await touch('pointermove', 130); await p.waitForTimeout(900); const e = await now(p);
        check(e.x < s.x - 30 && e.shots >= 1, 'page: a finger drags the cannon and fires', JSON.stringify([s.x, e.x, e.shots])); await touch('pointerup', 130);
        const box = await p.locator('#pauseB').boundingBox(); check(box.width >= 44 && box.x + box.width <= 390, 'page: pause is a finger wide');
        await p.setViewportSize({width: 740, height: 340}); await p.waitForTimeout(100);
        check(await p.evaluate(() => view.x >= 0 && view.y >= 0 && view.y + view.h <= innerHeight), 'page: turned, the whole field is still there');
        await p.evaluate(() => { S.aliens.length = 0; S.mode = 'clear'; S.timer = 1; }); await p.waitForTimeout(300); check((await now(p)).shape === 'wide', 'page: and the next wave has the wide rack');
        await p.evaluate(() => { S.lives = 0; S.mode = 'dying'; S.timer = 1; }); await p.waitForSelector('#over.on'); await p.waitForTimeout(500);
        for (const id of ['#again', '#why']) { const b = await p.locator(id).boundingBox(); check(b.y >= 0 && b.y + b.height <= 340, `page: sideways ${id} is in the window`, JSON.stringify(b)); }
        await p.tap('#again'); check((await now(p)).phase === 'play' && (await now(p)).score === 0, 'page: play again plays again');
    })(), (async () => {
        for (const v of ['{', '{"shape":"wide"}', 'null']) { const p = await open(false, {'si-run': v, 'si-hi': 'x'}); await p.keyboard.press('Enter'); await p.waitForTimeout(100); const s = await now(p); check(s.phase === 'play' && s.score === 0, 'page: a damaged save starts a new game', v); await p.context().close(); }
    })()]);
    await browser.close(); server.close();
}
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
