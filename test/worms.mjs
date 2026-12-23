// Compost Mortem (Worms): the rules a change to the look can break without anyone noticing, and a match that outlives a reload.
//   node test/worms.mjs                    # everything, about 30 s
//   node test/worms.mjs --core             # only the rules, in Node, no browser
//   node test/worms.mjs --page             # only the page, in Chromium
//   node test/worms.mjs --bots             # only the computer matches, with a table by weapon
//   node test/worms.mjs --site=/path/to/copy
//
// Promises: from the moment fire goes down until the shot has left, nothing moves the aim (keys, mouse, finger), and the
// shot leaves along it; the first tap starts the sound, and it goes on between shots; the ground is never copied on a frame
// (no canvas 2D call while playing); dynamite, mines and grenades burn as long as they say; wind bends a rocket and leaves
// a grenade alone; a worm climbs 8 px and not 12; an air strike lands on its mark in any wind; twine carries a worm; a seed
// always grows the same garden; the computer seldom hurts its own side, never stands idle and brings a match to an end, and
// hard beats easy; a match comes back exactly as it was, even with a grenade in the air, also one left open in the page of
// September 2026 (test/fixtures/worms_first_save.json); a damaged save starts afresh; it plays without storage; the end card
// says who won and leads on; a shared garden code grows the garden that was typed; a scarce weapon beats the free ones; every button is on the screen of a small phone.
// The rules are read out of the page between its two ==== lines. The page part needs Playwright's Chromium, no server.
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {join, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';

const args = process.argv.slice(2), site = args.find(a => a.startsWith('--site=')), botsOnly = args.includes('--bots'), coreOnly = args.includes('--core'), pageOnly = args.includes('--page');
const ROOT = site ? resolve(site.slice(7)) : fileURLToPath(new URL('..', import.meta.url));
const core = more => new Function(readFileSync(join(ROOT, 'games/worms.html'), 'utf8').match(/\/\/ ==== core[^\n]*\n([\s\S]*?)\/\/ ==== end of core/)[1] + `
const run = (n, until) => { let i = 0; while (i < n && !(until && until())) { tick(); i++; } return i; };
// a match between people, everybody on flat ground, the first worm's turn
const flat = (arm = 'bazooka') => { newMatch({teams: [{cpu: false, level: 'normal'}, {cpu: false, level: 'normal'}], worms: 2, time: 45}, 'flat'); mask.fill(0); mask.fill(1, 500 * WW, SEA * WW);
    S.worms.forEach((w, i) => { w.x = w.px = [1200, 300, 2100, 2200][i]; w.y = w.py = 500; w.up = true; }); nextTurn(); S.act = 0; S.cur = 0; S.wind = 0; S.phase = 'aim'; me().f = 1; team().arm = arm; ev = []; };
` + more);

if (!isMainThread) {            // one computer against another, on a thread of its own
    parentPort.postMessage(core(`return ([seed, a, b]) => {
        newMatch({teams: [a, b].map(level => ({cpu: true, level})), worms: 3, time: 45}, seed); let n = 0, idle = 0, arm = '', who = 0, was = [300, 300], stuck = 0; const shots = [];
        while (S.phase !== 'over' && n++ < 60 * 60 * 25) { tick(); const list = ev; ev = []; for (const e of list) { if (e[0] === 'fired') arm = e[1]; if (e[0] === 'late' && !e[1]) idle++; if (e[0] === 'stuck') stuck++; if (e[0] === 'turn' || e[0] === 'over') { const h = [0, 1].map(health); if (arm) shots.push([arm, was[1 - who] - h[1 - who], was[who] - h[who]]); was = h; who = e[1]; arm = ''; } } }
        return {over: S.phase === 'over', idle, stuck, shots, turns: S.turn, minutes: n / 3600, winner: S.winner < 0 ? 'nobody' : [a, b][S.winner], duel: a !== b, a};
    };`)()(workerData));
} else {
    let passed = 0, failed = 0;
    const check = (ok, what, detail = '') => { if (ok) { passed++; if (process.env.VERBOSE) console.log(`ok   ${what} ${detail}`); } else { failed++; console.error(`FAIL ${what} ${detail}`); } };
    const fail = name => e => check(false, name, process.env.VERBOSE ? e.stack : e.message.split('\n')[0]);

    function rules() {
        const r = core(`const o = {};
            flat('dynamite'); press(); o.dynamite = run(900, () => !S.ents.length); flat('grenade'); me().aim = -.8; fire(.5); o.grenade = run(900, () => !S.ents.length);
            flat('mine'); press(); S.worms[0].x -= 200; run(280); o.mineWaits = S.ents.length === 1 && S.ents[0].rest && S.worms[0].hp === 100; if (S.ents[0]) S.worms[2].x = S.ents[0].x + 10; o.mine = run(300, () => !S.ents.length); o.hurt = S.worms[2].dmg;
            const lands = (id, wind) => { flat(id); S.wind = wind; me().aim = -.8; fire(.7); let x = 0; run(id === 'grenade' ? 60 : 500, () => { if (S.ents[0]) x = S.ents[0].x; return !S.ents.length; }); return x; };
            o.rocket = Math.abs(lands('bazooka', 1) - lands('bazooka', -1)); o.toss = Math.abs(lands('grenade', 1) - lands('grenade', -1));
            for (const h of [8, 12]) { flat(); for (let y = 500 - h; y < 500; y++) mask.fill(1, y * WW + 1230, y * WW + 1330); act0.r = 1; run(70); o['step' + h] = me().x > 1240; }
            o.strike = [-1, 0, 1].flatMap(w => [500, 1700].map(x => { flat('airstrike'); S.wind = w; markAt(x, 500); const hits = []; run(900, () => { for (const e of ev) if (e[0] === 'boom') hits.push(e[1]); ev = []; return S.phase === 'ready'; }); return hits.length === 5 ? Math.round(hits.reduce((a, b) => a + b) / 5 - x) : 999; }));
            flat('fire_punch'); S.worms[2].x = me().x + 22; press(); run(60); o.punch = S.worms[2].dmg;
            flat('shotgun'); me().aim = 0; S.worms[2].x = me().x + 120; press(); o.second = S.phase === 'aim'; run(30); S.worms[2].x = me().x + 120; S.worms[2].y = 500; press(); o.gun = S.worms[2].dmg; o.over = S.phase === 'retreat';
            o.blow = {}; for (const k of ['bazooka', 'grenade', 'cluster', 'mortar', 'chilli', 'pumpkin', 'dynamite']) { let sum = 0; for (let i = 0; i < 7; i++) { flat(); S.rng = i * 999; S.worms[2].x = 1600; S.worms[2].hp = 999; const e = launch(ARMS[k].shot || k, 1582 + i * 6, 480, 0, 1); e.t = 20; if (!SHOTS[e.k].hit) e.fuse = 40; S.phase = 'retreat'; S.left = 1e9; run(500); sum += S.worms[2].dmg; } o.blow[k] = Math.round(sum / 7); }
            o.thrown = 0; for (let i = 0; i < 8; i++) { flat('airstrike'); S.rng = i * 99; S.worms[2].x = 1300; S.worms[0].x = 100; markAt(1260 + i * 10, 500); let far = 0; run(500, () => { far = Math.max(far, Math.abs(S.worms[2].x - 1300)); }); o.thrown = Math.max(o.thrown, far); }
            flat('homing'); press(); o.homing = S.phase === 'aim' && S.charge < 0;
            // nothing turns the aim once the button is down
            flat(); me().aim = -.6; press(); act0.u = act0.r = 1; const x0 = me().x; for (let i = 0; i < 30; i++) { tick(); aimAt(me().x - 300, 100); jump(); } o.kept = me().aim === -.6 && me().f === 1 && me().x === x0 && S.charge > .3; release(); { const e = S.ents[0]; o.along = Math.abs(Math.atan2(e.vy, e.vx) + .6); } o.memory = team().last.aim === -.6;
            flat(); press(); run(90); o.full = S.phase === 'retreat'; flat(); press(); run(20); cancel(); o.cancel = S.phase === 'aim' && !S.ents.length;
            flat('rope'); for (let y = 290; y < 310; y++) mask.fill(1, y * WW + 900, y * WW + 1700); me().aim = -1.2; press(); o.hook = !!S.rope; act0.u = 1; run(40); act0.u = 0; let far = 0, low = 0; for (let i = 0; i < 240; i++) { act0.r = i % 120 < 60 ? 1 : 0; act0.l = 1 - act0.r; tick(); far = Math.max(far, me().x - 1200); low = Math.max(low, me().y); } o.swing = [far, low]; act0.l = act0.r = 0; run(300); press(); run(200); o.landed = me().up && me().alive && S.phase === 'aim';
            flat('jetpack'); press(); act0.u = act0.r = 1; run(90); o.jet = [me().x - 1200, 500 - me().y]; act0.u = act0.r = 0;
            flat('teleport'); markAt(1600, 300); o.port = Math.round(me().x); flat('girder'); markAt(1300, 380); o.girder = solid(1300, 380) && S.phase === 'aim'; flat('teleport'); markAt(1600, 700); o.inSoil = me().x === 1200;
            const sum = () => { let h = 7; for (let i = 0; i < mask.length; i += 7) h = Math.imul(h ^ mask[i], 16777619); return h; }; grow('same'); const a = sum(); grow('other'); const b = sum(); grow('same'); o.same = a === sum(); o.other = a !== b;
            let level = 0, spare = 1e9; for (let s = 0; s < 24; s++) { newMatch({teams: [0, 1, 2, 3].map(() => ({cpu: true, level: 'easy'})), worms: 6, time: 45}, 't' + s); run(200, () => S.phase === 'ready'); spare = Math.min(spare, S.worms.filter(w => w.alive && w.hp === 100).length); for (let x = 0; x < WW; x++) if (topAt(x) < 60) level++; } o.spare = spare; o.sky = level;
            // written down in mid-air and taken up again
            newMatch({teams: [{cpu: false, level: 'normal'}, {cpu: true, level: 'hard'}], worms: 3, time: 60}, 'keep'); run(300, () => S.phase === 'ready'); team().arm = 'grenade'; me().aim = -1; fire(.6); run(40); disc(mask, 900, 500, 60, 60, 0); const look = () => JSON.stringify([S, sum()]), s = packUp(), w = look(); newMatch({teams: [{cpu: true, level: 'easy'}, {cpu: true, level: 'easy'}], worms: 1, time: 20}, 'x'); o.back = unpack(s) && look() === w; o.flies = S.ents.length === 1; ev = []; run(4000, () => S.cur === 1 && S.phase === 'retreat'); o.on = S.cur === 1 && S.phase === 'retreat'; o.size = s.length;
            o.bad = ['7', '{"v":3}', '{"v":1}', s.slice(0, -40), ...[q => q.worms[0].x = null, q => q.ground = q.ground.slice(0, 900), q => q.teams[0].arm = 'fish', q => q.act = 99, q => q.phase = 'title', q => q.ents = [{k: 'constructor', x: 1, y: 1}]].map(f => { const q = JSON.parse(s); f(q); return JSON.stringify(q); })].map(unpack);
            return o;`)();
        check(r.dynamite > 290 && r.dynamite < 310, 'dynamite burns for five seconds', r.dynamite); check(r.grenade > 170 && r.grenade < 190, 'a grenade burns for its three', r.grenade);
        check(r.mineWaits && r.mine > 40 && r.mine < 80 && r.hurt > 20, 'a mine waits, then goes off', JSON.stringify([r.mineWaits, r.mine, r.hurt]));
        check(r.rocket > 80, 'wind bends a rocket', r.rocket.toFixed()); check(r.toss < 1, 'and leaves a grenade alone', r.toss); check(r.step8 && !r.step12, 'a worm climbs 8 px and not 12');
        check(r.strike.every(d => Math.abs(d) < 25), 'an air strike lands on its mark in any wind', r.strike.join(' ')); check(r.punch === 30, 'a fire punch takes 30', r.punch); check(r.second && r.gun === 50 && r.over, 'a shotgun has two barrels', JSON.stringify([r.second, r.gun, r.over])); check(['chilli', 'pumpkin', 'dynamite'].every(k => r.blow[k] > Math.max(r.blow.bazooka, r.blow.grenade) * 1.3), 'the one of a kind hit harder than what never runs out', JSON.stringify(r.blow)); check(r.blow.cluster < 100 && r.blow.mortar < 100, 'and small bombs fly apart instead of all bursting in whoever was hit'); check(r.thrown < 700, 'the blasts of an air strike do not add up to a flight across the garden', r.thrown.toFixed()); check(r.homing, 'a homing missile wants a target first');
        check(r.kept, 'neither keys nor pointer nor a jump move the aim while the power grows'); check(r.along < .02, 'and the shot leaves along it', r.along); check(r.memory, 'the last aim is remembered'); check(r.full, 'full power fires by itself'); check(r.cancel, 'a shot can be called off');
        check(r.hook && r.swing[0] > 40 && r.swing[1] <= 502 && r.landed, 'twine hooks, swings and lets go', JSON.stringify([r.hook, r.swing, r.landed])); check(r.jet[0] > 60 && r.jet[1] > 100, 'the jet pack flies', r.jet.join(' ')); check(r.port === 1600 && r.inSoil, 'teleport goes to the mark, never into the ground'); check(r.girder, 'a girder is solid and does not end the turn');
        check(r.same && r.other, 'a seed grows one garden, another seed another'); check(!/sort\(\s*\(\)\s*=>/.test(readFileSync(join(ROOT, 'games/worms.html'), 'utf8')), 'nothing is shuffled with sort(random), which the engine may answer differently once it has optimised the page'); check(!r.sky, 'nothing touches the top of the sky', r.sky); check(r.spare === 24, 'four teams of six all start on dry, level ground', r.spare);
        check(r.back && r.flies, 'a match comes back as it was, with a grenade in the air', r.size + ' bytes'); check(r.on, 'and plays on, the computer included'); check(r.bad.every(b => b === false), 'a damaged save is refused', r.bad.join(' '));
    }

    async function bots() {
        const jobs = []; for (let i = 0; i < 12; i++) jobs.push([`bots-${i}`, ...Array(2).fill(['easy', 'normal', 'hard'][i % 3])]); for (let i = 0; i < 16; i++) jobs.push([`duel-${i >> 1}`, ...(i % 2 ? ['hard', 'easy'] : ['easy', 'hard'])]);
        const all = []; await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) { const workerData = jobs.shift(); all.push(await new Promise((go, no) => new Worker(fileURLToPath(import.meta.url), {workerData, argv: args}).on('message', go).on('error', no))); } }));
        const same = all.filter(m => !m.duel), shots = same.flatMap(m => m.shots), rate = (l, f) => { const s = same.filter(m => m.a === l).flatMap(m => m.shots); return s.filter(f).length / s.length; };
        if (botsOnly) { const t = {}; for (const [w, hit, own] of shots) { const q = t[w] ??= {turns: 0, hit: 0, self: 0, damage: 0}; q.turns++; q.hit += hit > 0; q.self += own > 0; q.damage += hit; } console.table(t); for (const l of ['easy', 'normal', 'hard']) console.log(l, 'minutes', same.filter(m => m.a === l).map(m => m.minutes.toFixed(1)).join(' '), 'turns', same.filter(m => m.a === l).map(m => m.turns).join(' '), 'hits', rate(l, s => s[1] > 0).toFixed(2), 'own side', rate(l, s => s[2] > 0).toFixed(2)); }
        const won = l => all.filter(m => m.duel && m.winner === l).length; check(won('hard') > won('easy') * 1.6, 'hard beats easy', `${won('hard')} to ${won('easy')}`); if (botsOnly) console.log('duels', won('hard'), 'to', won('easy'));
        check(all.every(m => m.over), 'every match between computers comes to an end'); check(all.every(m => !m.idle), 'the computer never lets its clock run out', all.map(m => m.idle).join(' ')); check(all.every(m => !m.stuck), 'nothing hangs until the watchdog frees it');
        const own = shots.filter(s => s[2] > 0).length / shots.length; check(own < .12, 'the computer seldom hurts its own side', own.toFixed(2)); const idle = shots.filter(s => s[0] === 'skip').length / shots.length; check(idle < .08, 'and hardly ever gives a turn away', idle.toFixed(2)); check(rate('hard', s => s[1] > 0) > rate('easy', s => s[1] > 0) + .08, 'and hard hits more often than easy');
    }

    async function pages() {
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'}, {chromium} = createRequire(import.meta.url)('playwright');
        const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end(); return; } r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
        await new Promise(go => server.listen(0, '127.0.0.1', go)); const url = `http://127.0.0.1:${server.address().port}/games/worms.html`, browser = await chromium.launch();
        const open = async (opts = {}, init) => { const ctx = await browser.newContext(opts), p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => check(false, 'no script error', e.message)); await ctx.route(/fonts\.g/, r => r.abort()); if (init) await p.addInitScript(init); p.go = async q => { await p.goto(url + q, {waitUntil: 'load'}); await p.waitForSelector('#startBtn'); }; return p; };
        const ready = p => p.waitForFunction(() => S.phase === 'ready' && human());
        const jobs = {
            async playing() {
                const p = await open({viewport: {width: 900, height: 600}}, () => { const C = AudioNode.prototype.connect; window.level = []; AudioNode.prototype.connect = function (d, ...r) { if (!(d instanceof AudioDestinationNode)) return C.call(this, d, ...r); const an = d.context.createAnalyser(); C.call(an, d); setInterval(() => { const f = new Float32Array(2048); an.getFloatTimeDomainData(f); level.push(Math.max(...f.map(Math.abs))); }, 60); return C.call(this, an); }; });
                await p.go('?seed=play-1'); await p.click('#startBtn'); await ready(p); check(await p.evaluate(() => AC?.state) === 'running', 'the tap on Play starts the sound');
                await p.evaluate(() => { level.length = 0; }); await p.waitForTimeout(1600); check(await p.evaluate(() => level.filter(v => v > .004).length / level.length) > .8, 'and it goes on while nobody shoots');
                await p.keyboard.down('ArrowUp'); await p.waitForTimeout(150); await p.keyboard.up('ArrowUp'); const aim = await p.evaluate(() => me().aim); await p.evaluate(() => { window.drawn = 0; for (const k of ['drawImage', 'getImageData', 'putImageData']) { const f = CanvasRenderingContext2D.prototype[k]; CanvasRenderingContext2D.prototype[k] = function (...a) { drawn++; return f.apply(this, a); }; } });
                const [x, y] = await p.evaluate(() => toScreen(me().x, me().y - 13)); await p.mouse.move(x + 40, y); await p.mouse.down(); await p.keyboard.down('Space'); await p.mouse.move(x - 60, y - 50, {steps: 4}); await p.keyboard.down('ArrowDown'); await p.waitForTimeout(250);
                check(await p.evaluate(() => S.charge > 0) && await p.evaluate(() => me().aim) === aim, 'mouse and arrow keys do not move the aim during the charge'); check(await p.evaluate(() => drawn) === 0, 'no picture is copied while playing');
                await p.keyboard.up('ArrowDown'); await p.mouse.up(); await p.keyboard.up('Space'); check(await p.evaluate(() => S.phase === 'retreat' && S.teams[0].last.aim) === aim, 'and that is where the shot goes'); await p.context().close();
            },
            async taps() {
                await Promise.all([1, 3].map(async d => { const p = await open({viewport: {width: 390, height: 844}, deviceScaleFactor: d, hasTouch: true, isMobile: true}); await p.go('?seed=tap'); await p.tap('#startBtn'); await ready(p); await p.waitForTimeout(500);
                    const r = await p.evaluate(() => { choose('airstrike'); frame = () => {}; for (const t of ['pointerdown', 'pointerup']) cv.dispatchEvent(new PointerEvent(t, {pointerId: 1, clientX: 300, clientY: 250, bubbles: true})); return toScreen(...ui.ghost); }); check(Math.hypot(r[0] - 300, r[1] - 250) < 1, `a tap marks the spot under the finger at ${d}x`, r.join(' '));
                    await p.evaluate(() => trigger(true)); check(await p.evaluate(() => S.phase === 'retreat' && S.ents.length > 0), 'and Fire sends it there'); await p.context().close(); }));
            },
            async reload() {
                const p = await open(); await p.go('?seed=keep-1'); await p.click('#startBtn'); await ready(p); await p.evaluate(() => { S.worms[1].hp = 37; S.ph = 0; choose('grenade'); me().aim = -1; fire(.6); }); await p.waitForTimeout(250); const seen = await p.evaluate(() => S.worms.map(w => w.n + w.hp).join()); await p.go('');
                check(await p.isVisible('[data-a=continue]'), 'a match left open is offered on the first screen'); await p.click('[data-a=continue]'); check(await p.evaluate(() => S.worms.map(w => w.n + w.hp).join()) === seen && await p.evaluate(() => S.ents.length) === 1, 'and goes on with the grenade in the air');
                await p.keyboard.press('Escape'); await p.click('[data-a=quit]'); await p.go(''); check(!await p.isVisible('[data-a=continue]'), 'a match given up is gone');
                await p.evaluate(s => { save.off = true; localStorage.setItem('worms:match', s); }, readFileSync(join(ROOT, 'test/fixtures/worms_first_save.json'), 'utf8')); await p.go(''); await p.click('[data-a=continue]'); check(await p.evaluate(() => S.worms.map(w => w.n + w.hp).join() + S.setup.time) === 'Turnip100,Pip40,Marrow100,Clod100,Bramble100,Mulch10060', 'a match from the first page goes on'); await ready(p); check(await p.evaluate(() => S.act === 0 && S.worms.every(w => w.alive)), 'with the same worm to move');
                await p.evaluate(() => { S.worms.forEach(w => { if (w.t) w.hp = 0; }); S.phase = 'settle'; S.ph = 0; }); await p.waitForSelector('.endc', {timeout: 30000}); check(/Radishes win/.test(await p.textContent('.endc h2')), 'the end card says who won'); check(await p.locator('.endc related-pages').count() === 1, 'and leads on to other pages'); await p.go(''); check(!await p.isVisible('[data-a=continue]'), 'a finished match does not come back');
                await p.evaluate(() => { save.off = true; localStorage.setItem('worms:match', '{"v":3,"seed":"x"'); }); await p.go(''); check(!await p.isVisible('[data-a=continue]') && await p.isVisible('#startBtn'), 'a damaged save starts afresh'); await p.context().close();
                const q = await open({}, () => Object.defineProperty(window, 'localStorage', {get() { throw new Error('no'); }})); await q.go(''); await q.click('#startBtn'); await ready(q); check(true, 'it plays without storage'); await q.context().close();
            },
            async codes() {
                const p = await open(), dug = () => p.evaluate(() => { let h = 7; for (let i = 0; i < mask.length; i += 7) h = Math.imul(h ^ (mask[i] > 0), 16777619); return h; });
                await p.go('?seed=one'); await p.fill('#seedIn', 'Käse & Brot!'); await p.click('#startBtn'); await ready(p); const was = await dug(); await p.goto(p.url(), {waitUntil: 'load'}); await p.waitForSelector('#startBtn'); check(await dug() === was, 'the link of a garden grows the garden that was typed, accents included', p.url());
                await p.click('#startBtn'); await ready(p); const z = await p.evaluate(() => ui.zoom); await p.keyboard.press('+'); const near = await p.evaluate(() => ui.zoom); await p.keyboard.press('-'); await p.keyboard.press('-'); check(near > z && await p.evaluate(() => ui.zoom) < z, 'plus and minus zoom');
                await p.go('?seed=elsewhere'); check(await p.isVisible('[data-a=continue]') && await p.inputValue('#seedIn') === 'elsewhere', 'an address with another code opens that garden and still offers the match'); await p.click('[data-a=continue]'); check(await p.evaluate(() => seedText.startsWith('Käse')), 'and the match goes on from there');
                await p.evaluate(() => { newMatch({teams: [{cpu: true, level: 'normal'}, {cpu: false, level: 'normal'}], worms: 2, time: 45}, 'think'); let n = 0; while (!(S.phase === 'aim' && brain?.list?.length) && n++ < 2000) tick(); save(); }); await p.go(''); await p.click('[data-a=continue]'); check(await p.evaluate(() => { let n = 0; while (S.phase !== 'retreat' && n++ < 3000) tick(); return S.cur === 0 && S.phase === 'retreat'; }), 'the computer still shoots when the page went while it was thinking');
                await p.evaluate(() => { S.worms.forEach(w => { if (w.t) w.hp = 0; }); S.phase = 'settle'; S.ph = 0; }); await p.waitForSelector('.endc', {timeout: 30000}); await p.click('[data-a=again]'); await p.waitForFunction(() => ui.screen === 'play' && S.phase === 'ready'); check(await p.evaluate(() => S.worms.every(w => w.hp === 100)), 'a rematch starts at once'); await p.context().close();
            },
            async phone() {
                await Promise.all([[390, 844], [320, 568], [844, 390], [667, 375]].map(async ([width, height]) => { const p = await open({viewport: {width, height}, hasTouch: true, isMobile: true}), at = `${width}x${height}`; await p.go('?seed=ph'); await p.waitForTimeout(400);
                    const cut = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.checkVisibility({visibilityProperty: true})).filter(e => { const r = e.getBoundingClientRect(); return r.left < -.5 || r.top < -.5 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5; }).map(e => e.id || e.textContent.trim()).join(), sel);
                    check(!await cut('#startBtn, .row button'), `Play is on the first screen at ${at}`, await cut('#startBtn, .row button')); await p.tap('#startBtn'); await ready(p); await p.evaluate(() => { choose('grenade'); hud(true); }); await p.waitForTimeout(350); await p.waitForFunction(() => document.getAnimations().every(a => !(a instanceof CSSTransition) || a.playState === 'finished')); check(!await cut('#hud button, #top > *'), `every button is on the screen at ${at}`, await cut('#hud button, #top > *'));
                    check(await p.evaluate(() => { const l = [...document.querySelectorAll('#deck button')].filter(e => e.checkVisibility({visibilityProperty: true})).map(e => e.getBoundingClientRect()); return l.every((a, i) => l.every((b, j) => i === j || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)); }), `and none lies on another at ${at}`);
                    await p.tap('#pack'); await p.evaluate(() => document.querySelector('.seed:last-child').scrollIntoView({block: 'end'})); await p.waitForTimeout(350); check(!await cut('.seed:last-child'), `the last weapon can be reached at ${at}`); await p.context().close(); }));
            }
        };
        await Promise.all(Object.entries(jobs).map(([n, f]) => f().catch(fail(n)))); await browser.close(); server.close();
    }

    if (!botsOnly && !pageOnly) try { rules(); } catch (e) { fail('rules')(e); }
    if (!botsOnly && !coreOnly) await pages().catch(fail('pages'));
    if (!pageOnly && !coreOnly) await bots().catch(fail('bots'));
    console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
}
