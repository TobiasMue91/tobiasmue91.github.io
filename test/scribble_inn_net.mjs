// npm run test:scribble_inn_net — The Scribble Inn between homes: real browsers, each behind a router of its own, on lines that are slow and lose packets.
//   -- networks   who finds whom: at home, in the same Wi-Fi, on mobile data, in an office; with a relay and without (half a minute)
//   -- moving     a guest, then the host, walks out of the Wi-Fi and back in: all are at the table again within half a minute (about a minute)
//   -- chaos      five players who tap and draw by themselves through all games while phones leave the Wi-Fi, lines break and pages reload (about a minute
//                 and a half per game; `chaos pub-gossip` for one game, --seed=3 for another evening, --shots=dir for pictures of it)
// scribble_inn.mjs plays by the book on a perfect line; this is for what real evenings do. See netlab/lab.mjs for what it needs (root on Linux, coturn, the
// npm package `peer`); without that it says so and does nothing. What it cannot show: real phones, real carriers, IPv6, Safari.
// It promises: two homes connect; where they cannot, the page says why and what to do; through any trouble no game stands still, every device ends with
// the same gallery, and no page throws.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {openLab, missing, FLAGS} from './netlab/lab.mjs';
import {openTable, robot} from './scribble_inn_table.mjs';

const args = process.argv.slice(2), words = args.filter(a => !a.startsWith('-')), option = (n, d) => args.find(a => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const lack = missing();
if (lack) { console.log('Skipped, this machine lacks: ' + lack); process.exit(0); }
const DSL = {delay:12, jitter:6, loss:.002}, LTE = {delay:45, jitter:25, loss:.01}, POOR = {delay:90, jitter:70, loss:.03};
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
async function evening(homes, run) {
    const lab = await openLab(homes), t = await openTable({own:n => ({executablePath:lab.exe(n), args:FLAGS})});
    try { return await run(lab, t); } finally { await t.close(); await lab.close(); }
}

/* ---------- who finds whom ---------- */
async function networks() {
    const meet = (host, relay, want) => evening([{name:'Host', nat:host, link:host === 'mobile' ? LTE : DSL}, {name:'Flatmate', wifi:'Host'}, {name:'Home', link:DSL}, {name:'Mobile', nat:'mobile', link:LTE}, {name:'Office', nat:'office', link:DSL}], async (lab, t) => {
        const h = await t.device('Host', {turn:relay}); await h.open();
        await h.page.fill('#nickname', 'Host'); await h.tap('#create'); await h.until(() => at === 'lobby');
        const code = await h.ask(() => room.code);
        await Promise.all(Object.entries(want).map(async ([name, way]) => {
            const d = await t.device(name, {turn:relay}), from = Date.now(); await d.open('?room=' + code);
            await d.page.fill('#nickname', name); await d.tap('#join');
            await d.until(() => at === 'lobby' || !$('home').hidden, null, 40000);
            const got = await d.ask(async () => {
                if (at !== 'lobby') return /Switch to Wi-Fi/.test(document.body.innerText) ? 'told why' : 'not told why';
                const all = [...(await room.conn.peerConnection.getStats()).values()], pair = all.find(x => x.type === 'candidate-pair' && x.nominated), kind = id => all.find(x => x.id === id).candidateType;
                return [kind(pair.localCandidateId), kind(pair.remoteCandidateId)].includes('relay') ? 'relay' : 'direct';
            });
            console.log(`  ${name} to a host ${host === 'mobile' ? 'on mobile data' : 'at home'}${relay === 'late' ? ', with a key that comes late' : relay ? ', with a relay' : ''}: ${got} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
            assert.equal(got, way, `${name} to a host (${host})`);
            // The message is easily tapped away. A second try must not wait for ever, it says the same again.
            if (got === 'told why') {
                assert.ok(!await d.ask(() => $('resume')), 'a seat is offered to somebody who never had one');
                await d.tap('#join'); await d.until(() => $('home').hidden); await d.until(() => !$('home').hidden && /Switch to Wi-Fi/.test(document.body.innerText), null, 40000);
            }
        }));
        assert.deepEqual(t.errors, []);
    });
    await Promise.all([meet('home', false, {Flatmate:'direct', Home:'direct', Mobile:'told why', Office:'told why'}), meet('mobile', false, {Flatmate:'direct', Home:'told why', Mobile:'told why'})]);
    await Promise.all([meet('home', true, {Home:'direct', Mobile:'relay', Office:'relay'}), meet('mobile', true, {Home:'relay', Mobile:'relay'})]);
    // The key to the relay does not come at the first asking, for anybody: the page tries again by itself before it says that it cannot be done.
    await meet('home', 'late', {Mobile:'relay', Office:'relay'});
    console.log('networks ok');
}

/* ---------- out of the house and back ---------- */
// A line to the introduction service outlives such a walk in name only. Before the page called anew each time, nobody ever came back.
const moving = () => Promise.all(['Bo', 'Ada'].map(who => evening([{name:'Ada', link:DSL, outside:LTE}, {name:'Bo', link:DSL, outside:LTE}, {name:'Cal', link:DSL}], async (lab, t) => {
    const D = []; for (const n of ['Ada', 'Bo', 'Cal']) D.push(await t.device(n, {turn:true}));
    await t.gather(D);
    for (const out of [true, false]) {
        const from = Date.now(); let gone = 0, good = 0;
        lab.outside(who, out);
        while (good < 12) {
            await sleep(500);
            const here = (await Promise.all(D.map(d => d.ask(() => room?.host ? table.seats.every(s => s.here) : !!room?.conn?.open && !room.away)))).every(Boolean);
            good = here && (gone || Date.now() - from > 15000) ? good + 1 : 0; if (!here) gone = Date.now() - from;
            assert.ok(Date.now() - from < 45000, `${who} ${out ? 'leaves' : 'enters'} the Wi-Fi, and somebody never comes back`);
        }
        console.log(`  ${who === 'Ada' ? 'The host' : 'A guest'} ${out ? 'leaves the Wi-Fi' : 'comes home'}: all back after ${Math.round(gone / 1000)} s`);
    }
    assert.deepEqual(t.errors, []);
}))).then(() => console.log('moving ok'));

/* ---------- an evening on which everything goes wrong ---------- */
const GAMES = {'pub-gossip':{secs:60}, 'forged-titles':{secs:60, rounds:1}, 'exquisite-corpse':{secs:60}, 'fake-artist':{secs:45}, 'name-that-scribble':{secs:50, rounds:1, hints:true}};
async function chaos(game) {
    const shots = option('shots', ''), seed = +option('seed', 1); if (shots) mkdirSync(shots, {recursive:true});
    let n = seed * 48271 + game.length * 7; const rnd = k => (n = n * 48271 % 2147483647) % k;
    // All of them can be reached through a relay once they leave the house, as the page would need it then.
    await evening([{name:'Ada', link:DSL, outside:LTE}, {name:'Bo', link:POOR, outside:LTE}, {name:'Cal', wifi:'Ada', outside:LTE}, {name:'Dee', link:DSL}, {name:'Eli', nat:'mobile', link:LTE}], async (lab, t) => {
        const names = ['Ada', 'Bo', 'Cal', 'Dee', 'Eli'], log = [], from = Date.now(), note = s => log.push(`${((Date.now() - from) / 1000).toFixed(0)} s ${s}`);
        const D = []; for (const [i, name] of names.entries()) D.push(await t.device(name, {turn:true, ...[{width:1280, height:800, touch:false}, {}, {width:844, height:390}, {width:360, height:640}, {}][i]}));
        await t.gather(D, '?game=' + game);
        // Two of them have phones a few years old.
        for (const d of [D[1], D[4]]) { const c = await d.context.newCDPSession(d.page); await c.send('Emulation.setCPUThrottlingRate', {rate:3}); }
        const play = (d, i) => d.ask(robot, {pace:350, seed:seed * 10 + i, skill:3});
        assert.ok(await D[0].ask(([game, c]) => { room.configs[game] = {...configFor(game), ...c}; broadcast(); return window.eval(`GAMES.get('${game}').validConfig(room.configs['${game}'])`); }, [game, GAMES[game]]), 'these settings do not exist');
        await D[0].tap('#start');
        await Promise.all(D.map(play));
        const back = async (d, i) => { await d.page.waitForFunction(() => typeof booted !== 'undefined' && booted); await play(d, i); };
        const trouble = [
            async i => { note(D[i].name + ' reloads'); await D[i].page.reload(); await back(D[i], i); },
            async i => { const s = 3 + rnd(12); note(`${D[i].name} is cut off for ${s} s`); lab.cut(D[i].name); await sleep(s * 1000); lab.link(D[i].name); },
            async () => { const i = rnd(3), out = !gone[i]; gone[i] = out; note(`${D[i].name} ${out ? 'leaves the Wi-Fi' : 'is in the Wi-Fi'}`); lab.outside(D[i].name, out); },
            async i => { note(D[i].name + ' has a bad line'); lab.link(D[i].name, {delay:200, jitter:200, loss:.12}); await sleep(6000); lab.link(D[i].name); },
            async i => { const other = i || 1; note(D[other].name + ' closes the page'); const url = D[other].page.url(); await D[other].page.close(); await sleep(2500 + rnd(9000)); note(D[other].name + ' is back'); await D[other].open(new URL(url).search); if (await D[other].page.locator('#resume').count()) await D[other].tap('#resume'); await play(D[other], other); },
            async () => { note('the host reloads'); await D[0].page.reload(); await back(D[0], 0); }
        ];
        let k = rnd(6), step = '', since = Date.now(), slowest = 0, over = false;
        const state = () => D[0].ask(() => { const r = room?.round; return r ? [GAMES.get(r.game).stepOf(r.state) + ',' + (r.state.marks?.length ?? ''), !!table?.round?.over] : ['', false]; }).catch(() => ['', false]);
        const gone = {}; let busy = null;
        while (!over) {
            await sleep(400);
            const [now, end] = await state(); over = end;
            if (now && now !== step) { slowest = Math.max(slowest, Date.now() - since); step = now; since = Date.now(); if (shots) D.forEach((d, i) => d.page.screenshot({path:`${shots}/${game}_${log.length}_${i}.png`}).catch(() => {})); }
            assert.ok(Date.now() - since < 100000, `${game} stands still at ${step}\n${log.join('\n')}`);
            if (!busy && !over && Date.now() - from > 9000) busy = trouble[k++ % 6](rnd(5)).then(() => sleep(1500 + rnd(3000))).then(() => busy = null);
            if (Date.now() - from > 240000) { note('time is up, the host ends the round'); break; }
        }
        await busy; over ||= (await state())[1];
        for (const name of names) lab.link(name);
        for (const d of D.slice(0, 3)) lab.outside(d.name, false);
        if (!over) { await D[0].ask(() => window.__bot?.stop()); await D[0].tap('#menu'); await D[0].page.getByText('back to the lobby').click(); }
        // In the end everybody is there, with the same pictures, whatever happened to them on the way.
        await D[0].until(() => table.seats.filter(s => s.here).length === 5, null, 60000).catch(async () => {
            const where = await Promise.all(D.map(d => d.ask(() => `${at || 'home'}, line ${room ? room.host || !!room.conn?.open : 'none'}, ${$('lost').hidden ? '' : $('lost').innerText} ${document.querySelector('#home:not([hidden])')?.innerText.slice(160, 420) ?? ''}`).catch(e => 'closed')));
            throw Error(`${game}: not everybody is back\n${names.map((n, i) => n + ': ' + where[i].replace(/\s+/g, ' ')).join('\n')}\n${log.join('; ')}`);
        });
        const gallery = async d => (await d.gallery()).filter(m => !m.partial).map(({fav, ...m}) => m).sort((a, b) => a.id < b.id ? -1 : 1), want = await gallery(D[0]);
        for (const d of D.slice(1)) {
            await d.until(n => Store.list().filter(m => !m.partial).length >= n, want.length, 30000);
            assert.deepEqual(await gallery(d), want, d.name + ' has another gallery\n' + log.join('\n'));
        }
        assert.ok(want.length, `nothing in the gallery after ${step}\n${log.join('\n')}\n${await D[0].ask(() => JSON.stringify({over:table.round?.over, view:table.round?.view, shelf:room.shelf}).slice(0, 900))}`);
        for (const d of D) assert.deepEqual(await d.ask(() => window.__bot?.errors || []), [], d.name);
        assert.deepEqual(t.errors, [], log.join('\n'));
        console.log(`${game} ok: ${want.length} pictures on five devices after ${Math.round((Date.now() - from) / 1000)} s, longest step ${Math.round(slowest / 1000)} s\n  ${log.join('; ')}`);
    });
}
if (!words.length || words.includes('networks')) await networks();
if (!words.length || words.includes('moving')) await moving();
const wanted = Object.keys(GAMES).filter(g => words.includes(g));
if (!words.length || words.includes('chaos') || wanted.length) for (const g of wanted.length ? wanted : Object.keys(GAMES)) await chaos(g);
