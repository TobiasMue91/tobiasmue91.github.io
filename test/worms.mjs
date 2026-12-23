// Worms: the rules a change to the look can break without anyone noticing, and a match that outlives a reload.
//   node test/worms.mjs                    # everything, about 30 s
//   node test/worms.mjs --bots             # only the computer matches, with a table by weapon
//   node test/worms.mjs --site=/path/to/copy
//
// Promises: dynamite and mines burn as long as they say; a tap lands where the finger is, on 1x, 2x and 3x screens; a hill
// is never cut off flat, and a seed always grows the same ground; the computer rarely blows itself up, never stands idle
// and brings a match to an end; wind bends a rocket and leaves a grenade alone; a worm climbs 8 px and not 12; an air
// strike lands on its mark in any wind; a match comes back exactly as it was, even with a shell in the air, and plays on;
// a finished or given-up match does not come back, a damaged save starts afresh; it plays without storage; the end card
// says who won and leads on; on a phone the thumbs' buttons are all on the screen.
// The page's own clock is stopped (no requestAnimationFrame) and turned by hand, and its dice are loaded, so neither a slow
// machine nor luck changes the outcome.
// Needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const {chromium} = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site=')), botsOnly = args.includes('--bots');
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
const server = createServer((q, r) => {
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
});
await new Promise(go => server.listen(0, '127.0.0.1', go));
const url = `http://127.0.0.1:${server.address().port}/games/worms.html`;

let passed = 0, failed = 0;
const check = (ok, what, detail = '') => {
    if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${what} ${detail}`); }
    else { failed++; console.error(`FAIL ${what} ${detail}`); }
};
const browser = await chromium.launch();

async function open(opts = {}, {query = '', init} = {}) {
    const ctx = await browser.newContext(opts), p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => check(false, 'no script error', e.message));
    await ctx.route(/fonts\.g/, r => r.abort());
    await p.addInitScript(() => { window.requestAnimationFrame = () => 0; let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
    if (init) await p.addInitScript(init);
    p.go = q => p.goto(url + q, {waitUntil: 'domcontentloaded'}).then(() => p.evaluate(() => {
        window.run = (n, until) => { let i = 0; while (i < n && !(until && until())) { tick(); i++; } return i; };
        // a match between people on a garden of your choice, with the worm whose turn it is standing on flat ground
        window.flat = (seed = 'flat') => {
            setup = {teams: [{cpu: false, level: 'normal'}, {cpu: false, level: 'normal'}], worms: 2, time: 45};
            document.getElementById('seedIn').value = seed;
            startMatch();
            for (let y = 0; y < WH; y++) mask.fill(y >= 500 && y < SEA ? 1 : 0, y * WW, y * WW + WW);
            worms.forEach((w, i) => { w.x = [1200, 300, 2100, 2200][i]; w.y = 500; w.state = 'stand'; w.grounded = true; });
            crates = []; active = worms[0]; cur = 0; wind = 0; active.face = 1;
        };
    }));
    await p.go(query);
    return p;
}

const jobs = {
    async fuses() {
        const p = await open();
        const r = await p.evaluate(() => {
            const o = {};
            for (const id of ['dynamite', 'grenade']) {
                flat(); teams[0].weapon = id; active.aim = -.8;
                fireWeapon(.5);
                o[id] = run(900, () => !ents.length);
            }
            flat(); teams[0].weapon = 'mine'; fireWeapon(1);
            run(30); active.x -= 200; run(600);
            o.mineWaits = ents.length === 1 && ents[0].rest && worms[0].hp === 100;
            worms[2].x = ents[0].x + 10;
            o.mine = run(300, () => !ents.length);
            o.hurt = worms[2].hp;
            return o;
        });
        check(r.dynamite > 280 && r.dynamite < 320, 'dynamite burns for five seconds', r.dynamite + ' frames');
        check(r.grenade > 170 && r.grenade < 190, 'a grenade burns for its three seconds', r.grenade + ' frames');
        check(r.mineWaits, 'a mine lies still until somebody comes near');
        check(r.mine > 30 && r.mine < 80 && r.hurt < 80, 'and then goes off', JSON.stringify(r));
        await p.context().close();
    },
    async physics() {
        const p = await open();
        const r = await p.evaluate(() => {
            const o = {};
            const land = (id, w) => { flat(); wind = w; teams[0].weapon = id; active.aim = -.8; fireWeapon(.8); let x = 0; run(id === 'grenade' ? 60 : 400, () => { if (ents[0]) x = ents[0].x; return !ents.length; }); return x; };
            o.rocket = Math.abs(land('bazooka', 1) - land('bazooka', -1));
            o.grenade = Math.abs(land('grenade', 1) - land('grenade', -1));
            for (const h of [8, 12]) {
                flat();
                for (let y = 500 - h; y < 500; y++) mask.fill(1, y * WW + 1230, y * WW + 1330);
                for (let i = 0; i < 70; i++) walkStep(active, 1);
                o['step' + h] = active.x > 1240;
            }
            o.strike = [-1, 0, 1].flatMap(w => [400, 1900].map(x => {
                flat(); wind = w; worms[1].x = 1100; worms.forEach((v, i) => v.x = 1150 + i * 25);
                teams[0].weapon = 'airstrike'; aimTarget = {x, y: 500}; fireWeapon(1);
                const hits = [], ex = explode; let n = 0;
                const xs = new Map(); run(900, () => { ents.forEach(e => e.kind !== 'plane' && xs.set(e, e.x)); return !ents.length; });
                return Math.round([...xs.values()].reduce((a, b) => a + b, 0) / xs.size - x);
            }));
            flat(); worms[2].x = active.x + 20; teams[0].weapon = 'fire_punch'; fireWeapon(1); run(60);
            o.punch = worms[2].hp;
            flat(); worms[2].x = active.x + 120; active.aim = 0; teams[0].weapon = 'shotgun'; shotsLeft = 2; fireWeapon(1);
            o.second = phase === 'aim'; run(5); fireWeapon(1); run(5); o.gun = worms[2].hp; o.over = phase === 'fired';
            flat(); teams[0].weapon = 'homing'; aimTarget = null; fireWeapon(1); o.homing = phase;
            return o;
        });
        check(r.rocket > 80, 'wind bends a rocket', r.rocket.toFixed() + ' px');
        check(r.grenade < 1, 'and leaves a grenade alone', r.grenade + ' px');
        check(r.step8 && !r.step12, 'a worm climbs 8 px without jumping, and not 12');
        check(r.strike.every(d => Math.abs(d) < 30), 'an air strike lands on its mark in any wind', r.strike.join(' '));
        check(r.punch === 70, 'a fire punch takes 30', r.punch);
        check(r.second && r.gun === 50 && r.over, 'a shotgun has two barrels', JSON.stringify([r.second, r.gun, r.over]));
        check(r.homing === 'aim', 'a homing missile wants a target before it is spent');
        await p.context().close();
    },
    async taps() {
        await Promise.all([1, 2, 3].map(async dpr => {
            const p = await open({viewport: {width: 390, height: 844}, deviceScaleFactor: dpr, hasTouch: true, isMobile: true});
            const r = await p.evaluate(() => {
                flat(); teams[0].weapon = 'teleport'; run(5); draw();
                const c = document.getElementById('c');
                for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, {pointerId: 1, clientX: 300, clientY: 250, bubbles: true}));
                const s = toScreen(aimTarget.x, aimTarget.y), real = c.width / innerWidth;   // where the drawing puts that spot
                return {x: s.x * DPR / real, y: s.y * DPR / real};
            });
            check(Math.abs(r.x - 300) < 1 && Math.abs(r.y - 250) < 1, `a tap marks the spot under the finger at ${dpr}x`, JSON.stringify(r));
            await p.context().close();
        }));
    },
    async ground() {
        const p = await open();
        const r = await p.evaluate(() => {
            let flatMax = 0, lines = 0;
            const sum = () => { let h = 7; for (let i = 0; i < mask.length; i += 7) h = Math.imul(h ^ mask[i], 16777619); return h; };
            for (let s = 0; s < 40; s++) {
                generateTerrain('t' + s);
                let run = 0, was = -1;
                for (let x = 0; x < WW; x++) {
                    let y = 0; while (y < WH && !mask[y * WW + x]) y++;
                    if (y < 5) lines++;
                    run = y === was && y < WH * .6 ? run + 1 : 0; was = y;
                    flatMax = Math.max(flatMax, run);
                }
            }
            generateTerrain('same'); const a = sum(); generateTerrain('other'); const b = sum(); generateTerrain('same');
            return {flatMax, lines, same: a === sum(), other: a !== b};
        });
        check(r.flatMax < 100, 'no hill is cut off flat', r.flatMax + ' px');
        check(!r.lines, 'nothing solid touches the top of the sky', r.lines);
        check(r.same && r.other, 'a seed grows one garden, another seed another');
        await p.context().close();
    },
    async reload() {
        const p = await open({}, {query: '?seed=keep-1'});
        const look = () => p.evaluate(() => {
            let g = 7; for (let i = 0; i < mask.length; i++) g = Math.imul(g ^ mask[i], 16777619);
            return JSON.stringify({g, phase, cur, a: worms.indexOf(active), timeLeft, wind, water, roundNo, shotsLeft, rngState, worms: worms.map(w => [w.name, w.x, w.y, w.hp, w.alive, w.aim, w.state]),
                teams: teams.map(t => [t.cpu, t.level, t.ammo, t.weapon, t.fuse, t.stats]), ents: ents.map(e => [e.x, e.y, e.vx, e.vy, e.fuse, worms.indexOf(e.owner)]), crates, graves, queue: queue.filter(q => q.type !== 'think')});
        });
        await p.evaluate(() => { setup = {teams: [{cpu: false, level: 'normal'}, {cpu: true, level: 'hard'}], worms: 3, time: 60}; startMatch(); run(60); addGirder(600, 200, .5, 110); carve(900, 500, 60); active.aim = -1; teams[0].weapon = 'grenade'; fireWeapon(.6); run(40); });
        const was = await look();
        await p.go('?seed=keep-1');
        check(await look() === was, 'a match comes back as it was, with a grenade in the air');
        check(await p.evaluate(() => paused) && await p.isVisible('#card .go'), 'and waits, with Continue in sight');
        await p.click('#card .go');
        check(await p.evaluate(() => { run(3600, () => cur === 1 && phase === 'fired'); return cur === 1 && phase === 'fired'; }), 'it plays on, and the computer takes its turn');
        await p.evaluate(() => { run(3600, () => cur === 0 && phase === 'aim'); run(3600, () => cur === 1 && phase === 'aim' && aiPlan); });
        await p.go('');
        check(await p.evaluate(() => { resume(); run(2400, () => phase === 'fired'); return phase; }) === 'fired', 'the computer still shoots when the page went while it was thinking');
        await p.go('?seed=somewhere-else');
        check(await p.isVisible('#ov') && await p.isVisible('#contBtn') && await p.inputValue('#seedIn') === 'somewhere-else', 'an address with another seed opens that garden and still offers the match');
        await p.click('#contBtn');
        check(await p.evaluate(() => seedText) === 'keep-1', 'and the match can be continued from there');
        await p.click('#card [data-a="quit"]'); await p.go('');
        check(await p.isVisible('#ov') && !await p.isVisible('#contBtn'), 'a match given up is gone');
        check(await p.evaluate(() => setup.worms === 4 || setup.worms === 3), 'the setup is sound');
        await p.evaluate(() => { startMatch(); run(60); worms.filter(w => w.team === 1).forEach(w => hurt(w, 100, worms[0], 'blast')); run(400); });
        check(/win/i.test(await p.textContent('#card h2')), 'the end card says who won', await p.textContent('#card h2'));
        check(await p.locator('#card related-pages').count() === 1, 'and leads on to other pages');
        await p.click('#card [data-a="next"]');
        check(await p.evaluate(() => phase === 'aim' && !paused && worms.every(w => w.hp === 100)), 'a rematch starts at once');
        await p.evaluate(() => { worms.filter(w => w.team === 1).forEach(w => hurt(w, 100, worms[0], 'blast')); run(400); });
        await p.go('');
        check(await p.isVisible('#ov') && !await p.isVisible('#contBtn'), 'a finished match does not come back');
        await p.evaluate(() => { startMatch(); run(30); save(); });
        const good = await p.evaluate(() => localStorage.getItem('worms:match'));
        const bad = ['7', '{"v":1}', good.slice(0, -40), ...[s => s.worms[0].x = null, s => s.ground = s.ground.slice(0, 4000), s => s.teams[0].weapon = 'fish', s => s.active = 99, s => s.queue = [{at: 1, type: 'constructor', args: []}], s => s.phase = 'title'].map(f => { const s = JSON.parse(good); f(s); return JSON.stringify(s); })];
        for (const b of bad) {
            await p.evaluate(b => { window.save = () => {}; phase = 'title'; localStorage.setItem('worms:match', b); }, b);
            await p.go('');
            check(await p.isVisible('#ov') && await p.evaluate(() => { startMatch(); run(30); return phase === 'aim'; }), 'a damaged save starts afresh', b.slice(0, 40));
            await p.evaluate(() => { phase = 'title'; });
        }
        await p.context().close();
        const q = await open({}, {init: () => Object.defineProperty(window, 'localStorage', {get() { throw new Error('no'); }})});
        check(await q.evaluate(() => { startMatch(); run(200); save(); return phase === 'aim'; }), 'it plays without storage');
        await q.context().close();
    },
    async phone() {
        await Promise.all([[390, 844], [320, 568], [844, 390], [667, 375]].map(async ([width, height]) => {
            const p = await open({viewport: {width, height}, hasTouch: true, isMobile: true});
            const cut = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent).filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5; }).map(e => e.id || e.textContent.trim()), sel);
            const at = `${width}x${height}`;
            check(!(await cut('#startBtn, #mode button, #level button, #reseed')).length, `Play is on the first screen at ${at}`, await cut('#startBtn, #mode button, #level button, #reseed'));
            await p.evaluate(() => { flat(); teams[0].weapon = 'grenade'; syncWeaponBtn(); });
            check(!(await cut('#deck button, #top *')).length, `every button is on the screen at ${at}`, await cut('#deck button, #top *'));
            const hit = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return r('#movePad').right > r('#actPad').left; });
            check(!hit, `the two thumbs do not overlap at ${at}`);
            await p.evaluate(() => { gridOpenedAt = -1e9; toggleGrid(); });
            await p.locator('.wcell').last().scrollIntoViewIfNeeded();
            check(!(await cut('.wcell:last-child')).length, `the last weapon can be reached at ${at}`);
            await p.context().close();
        }));
    }
};

async function bots() {
    const table = {}, all = [], duels = [];
    await Promise.all([0, 1, 2, 3].map(async k => {
        const p = await open();
        for (let i = 0; i < 6; i++) {
            const level = ['easy', 'normal', 'hard'][i % 3], duel = k % 2 ? ['hard', 'easy'] : ['easy', 'hard'];
            const m = await p.evaluate(([seed, level]) => {
                setup = {teams: [{cpu: true, level}, {cpu: true, level}], worms: 4, time: 45};
                document.getElementById('seedIn').value = seed;
                startMatch();
                const hp = () => teams.map(t => t.worms.reduce((a, w) => a + w.hp, 0)), shots = [];
                let n = 0, idle = 0, turn = roundNo, was = hp(), who = cur, wp = '', fired = false, slow = 0;
                while (phase !== 'over' && n < 60 * 60 * 25) {
                    const t0 = performance.now(); tick(); slow = Math.max(slow, performance.now() - t0); n++;
                    if (phase === 'aim' && timeLeft < 1) { idle++; run(200, () => phase !== 'aim'); }
                    if (phase === 'fired' && !fired) { fired = true; wp = lastWeapon; }
                    if (phase === 'aim') window.lastWeapon = teams[cur].weapon;
                    if (roundNo !== turn || phase === 'over') {
                        const h = hp();
                        if (fired) shots.push([wp, was[1 - who] - h[1 - who], was[who] - h[who]]);
                        turn = roundNo; was = h; who = cur; fired = false;
                    }
                }
                return {minutes: n / 3600, over: phase === 'over', idle, turns: roundNo, shots, slow, sudden};
            }, [`bots-${k}-${i}`, level]);
            m.level = level;
            duels.push(await p.evaluate(([seed, duel]) => {
                setup = {teams: duel.map(level => ({cpu: true, level})), worms: 3, time: 45};
                document.getElementById('seedIn').value = seed;
                startMatch();
                run(60 * 60 * 25, () => phase === 'over');
                return winner < 0 ? 'nobody' : duel[winner];
            }, [`duel-${k}-${i}`, duel]));
            all.push(m);
            for (const [w, hit, own] of m.shots) {
                const t = table[w] ??= {turns: 0, hit: 0, self: 0, damage: 0};
                t.turns++; t.hit += hit > 0; t.self += own > 0; t.damage += hit;
            }
        }
        await p.context().close();
    }));
    if (botsOnly) {
        console.table(table);
        console.log('slowest frame of thinking', Math.max(...all.map(m => m.slow)).toFixed(1), 'ms; duels', duels.join(' '));
        for (const l of ['easy', 'normal', 'hard']) {
            const m = all.filter(x => x.level === l), s = m.flatMap(x => x.shots);
            console.log(l, 'minutes', m.map(x => x.minutes.toFixed(1)).join(' '), 'turns', m.map(x => x.turns).join(' '), 'hits', (s.filter(x => x[1] > 0).length / s.length * 100).toFixed() + '%', 'hurt themselves', (s.filter(x => x[2] > 0).length / s.length * 100).toFixed() + '%');
        }
    }
    const s = all.flatMap(m => m.shots), hard = duels.filter(d => d === 'hard').length, easy = duels.filter(d => d === 'easy').length;
    check(hard > easy * 1.4, 'hard beats easy', `${hard} to ${easy}`);
    check(all.every(m => m.over), 'every match between computers comes to an end');
    check(all.every(m => !m.idle), 'the computer never lets its clock run out', all.map(m => m.idle).join(' '));
    const own = s.filter(x => x[2] > 0).length / s.length;
    check(own < .2, 'the computer seldom hurts its own side', (own * 100).toFixed() + '% of ' + s.length);
}

const fail = name => e => check(false, name, e.message.split('\n')[0]);
if (!botsOnly) await Promise.all(Object.entries(jobs).map(([n, f]) => f().catch(fail(n))));
await bots().catch(fail('bots'));
await browser.close();
server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
