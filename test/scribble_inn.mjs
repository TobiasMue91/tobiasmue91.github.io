// npm run test:scribble_inn — The Scribble Inn: the rules in Node, then whole evenings in Chromium.
//   -- rules            only the rules, no browser (a second)
//   -- evening hosts …  only these parts: evening, dropouts, hosts, gallery, party, extend
// Four and more browser contexts sit at one table and play over real WebRTC; see scribble_inn_table.mjs for what is played and what is real.
// It promises: both games run from the lobby to the end and back into the same room; a device that drops out, reloads or comes late holds nobody
// up and gets its pictures; nothing secret reaches a device before its time (every byte received, stored and shown is searched); all galleries are
// equal, also after a reload; a new game needs nothing but register().
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';

const page = readFileSync(new URL('../games/scribble_inn.html', import.meta.url), 'utf8');
const source = id => page.split(`<script id="${id}">`)[1].split('</script>')[0];
const {Words, Ink, Fake, Scribble, dice, validNames} = Function(source('words') + source('rules') + '\nreturn {Words, Ink, Fake, Scribble, dice, validNames};')();
const NAMES = ['Ada', 'Bo', 'Cal', 'Dee', 'Eli', 'Fay', 'Gio', 'Hal'], NOBODY = Array(8).fill(0);
const wanted = process.argv.slice(2).filter(a => !a.startsWith('-')), parts = (name, run) => wanted.length && !wanted.includes(name) ? null : run();

/* ---------- words and ink ---------- */
function words() {
    for (const [pack, langs, topics, least] of [['fake-artist', ['en', 'de', 'es', 'fr'], 11, 12], ['scribble', ['en', 'de'], 9, 50]])
        for (const lang of langs) {
            const names = Words.topics(pack, lang), all = names.flatMap(t => Words.list(pack, lang, t));
            assert.equal(names.length, topics);
            for (const t of names) {
                const list = Words.list(pack, lang, t);
                assert.ok(list.length >= least, `${lang} ${t} is short`);
                assert.equal(new Set(list.map(w => w.toLowerCase())).size, list.length, `${lang} ${t} repeats a word`);
                assert.ok(list.every(w => w.split('/').every(Words.entry)), t);
            }
            if (pack === 'scribble') assert.equal(new Set(all.map(w => Scribble.fold(w.split('/')[0]))).size, all.length, lang + ': a word stands in two topics');
        }
    assert.deepEqual(Words.parse(' Boot ;\nFisch,   Rote   Boje, Boot, fisch, '), ['Boot', 'fisch', 'Rote Boje']);
    for (const bad of [[], [1, 2, 3], [-1, 0], [1, 1001], [1201, 2], [1.5, 2], [null, 1], 'no']) assert.ok(!Ink.points(bad), JSON.stringify(bad));
    assert.ok(Ink.points([1, 2]) && Ink.points([0, 0, 1200, 1000]));
    // The same strokes, sent in pieces, lost, doubled or undone, come out the same or are refused.
    const a = {c:2, s:1, p:[10, 10, 20, 20]};
    let ops = Ink.apply([], {n:0, op:a});
    assert.equal(ops.length, 1);
    ops = Ink.apply(ops, {n:0, add:[30, 30]});
    assert.deepEqual(ops[0].p, [10, 10, 20, 20, 30, 30]);
    assert.equal(Ink.apply(ops, {n:3, op:a}), ops);
    assert.equal(Ink.apply(ops, {n:1, op:{c:99, s:1, p:[1, 1]}}), ops);
    assert.equal(Ink.apply(ops, {n:1, undo:1}).length, 0);
    assert.ok(Ink.blank([a, {x:1}]) && !Ink.blank([a]));
    assert.ok(!Ink.picture([{c:1, s:1, p:['<b>', 1]}]) && !Ink.picture('x'));
}

/* ---------- Fake Artist ---------- */
function fakeArtist() {
    const config = {...Fake.start('en')}, lines = [[1, 2, 900, 820], [3, 4]];
    const deal = o => Fake.deal({names:NAMES, config, used:[], seed:1, id:1, now:0, ...o});
    for (const bad of [['Ada', 'ada', 'Eli'], ['A', 'B'], [...NAMES, 'Ivy']]) assert.throws(() => deal({names:bad}));
    for (const bad of [[], [[]], [[0]], [[-1, 0]], [[1, 1001]], [[1, 2], [3, 4], [5, 6]]]) assert.equal(Fake.validLines(bad), false);
    for (const lang of ['en', 'de', 'es', 'fr']) for (const t of config.topics) {
        const s = deal({config:{...config, lang, topics:[t]}, seed:77 + t}).state;
        assert.equal(s.category, Words.topics('fake-artist', lang)[t]);
        assert.equal(new Set(s.choices).size, 4);
        assert.deepEqual(Fake.restore(s), s);
    }
    const custom = {...config, custom:true, hint:'Am Meer', words:['Boot', 'Fisch', 'Strand', 'Rote Boje']};
    for (const bad of [{lang:'xx'}, {topics:[]}, {topics:[11]}, {topics:[0, 0]}, {limit:6}, {limit:0}, {limit:1.5}, {secs:7}, {words:custom.words.slice(1)}, {words:[...custom.words, 'boot']}, {words:[...custom.words, 'a'.repeat(33)]}])
        assert.throws(() => deal({config:{...custom, ...bad}}));
    for (let limit = 1; limit <= 5; limit++) {
        const s = deal({config:{...custom, limit}, used:['Boot']}).state, i = Fake.artist(s), m = {id:1, type:'draw', lines:Array(limit).fill([10, 20])}, v = Fake.view(s, s.fake);
        assert.notEqual(s.word, 'Boot');
        assert.equal(v.clue, null); assert.equal(v.category, custom.hint);
        assert.equal(Fake.move(s, i, {...m, lines:[...m.lines, [30, 40]]}), s);
        assert.equal(Fake.move(s, i, m).marks.length, 1);
    }
    // No word comes back before all have had their turn, and never twice running.
    for (const list of [custom.words, [...custom.words, 'Wal', 'Hai', 'Qualle']]) {
        let used = [], last;
        for (let i = 0; i < list.length * 6; i++) {
            const out = deal({config:{...custom, words:list}, seed:123 * i, used});
            assert.equal(out.used.length, i % list.length + 1);
            assert.notEqual(out.state.word, last);
            used = out.used; last = out.state.word;
        }
    }
    for (let seed = 0; seed < 600; seed++) {
        const n = 3 + seed % 6, names = NAMES.slice(0, n);
        let s = deal({names, seed:seed * 6133039, id:seed, now:1000}).state;
        const {id, fake, word} = s;
        for (let k = 0; k < n; k++) {
            for (let i = 0; i < n; i++) {
                const v = Fake.view(s, i), all = JSON.stringify(v);
                assert.equal(v.clue, i === fake ? null : word);
                for (const key of ['word', 'choices', 'fake', 'votes', 'seed', 'used', 'first']) assert.ok(!(key in v), key);
                if (i === fake) assert.ok(!all.includes(`"${word}"`) || names.includes(word));
            }
            const artist = Fake.artist(s), m = {id, type:'draw', lines};
            assert.equal(Fake.move(s, (artist + 1) % n, m), s);
            assert.equal(Fake.move(s, artist, {...m, id:id + 1}), s);
            // Only the artist's own screen gets their draft back.
            const d = Fake.move(s, artist, {id, type:'draft', turn:k, data:[[7, 7]]});
            assert.deepEqual(Fake.view(d, artist).draft, [[7, 7]]);
            assert.ok(!('draft' in Fake.view(d, (artist + 1) % n)));
            assert.equal(Fake.move(s, artist, {id, type:'draft', turn:k + 1, data:[[7, 7]]}), s);
            s = Fake.move(s, artist, m, 1000);
            assert.deepEqual(Fake.restore(s), s);
            assert.deepEqual(Fake.albums(s), [], 'no picture before the end');
        }
        assert.equal(s.phase, 'vote');
        const other = (fake + 1) % n, vote = (x, i, target) => Fake.move(x, i, {id, type:'vote', target});
        let tie = s, miss = s, hit = s;
        for (let i = 0; i < n; i++) {
            assert.equal(vote(s, i, i), s); assert.equal(vote(s, i, n), s);
            tie = vote(tie, i, (i + 1) % n); miss = vote(miss, i, i === other ? fake : other); hit = vote(hit, i, i === fake ? other : fake);
            if (i < n - 1) { const v = Fake.view(hit, 0); assert.ok(!('votes' in v || 'counts' in v || 'word' in v || 'fake' in v)); }
            assert.deepEqual(Fake.restore(hit), hit);
        }
        assert.equal(tie.phase, 'end'); assert.equal(Fake.view(tie, 0).top.length, n);
        assert.equal(miss.phase, 'end'); assert.equal(hit.phase, 'guess');
        assert.ok(!('choices' in Fake.view(hit, other)) && !('word' in Fake.view(hit, other)));
        assert.ok(Fake.view(hit, fake).choices.includes(word));
        assert.equal(Fake.move(hit, other, {id, type:'guess', word}), hit);
        for (const w of hit.choices) {
            const end = Fake.move(hit, fake, {id, type:'guess', word:w}), v = Fake.view(end, 0);
            assert.deepEqual([end.phase, v.guess, v.word], ['end', w, word]);
            assert.deepEqual(Fake.restore(end), end);
            assert.equal(Fake.albums(end)[0].title, word);
        }
    }
    // Who drops out is waited for briefly. What they had on paper counts.
    let s = deal({config:{...config, secs:45}, now:0}).state;
    const a = Fake.artist(s), gone = ms => NOBODY.map((_, i) => i === a ? ms : 0);
    assert.equal(Fake.tick(s, 40000, NOBODY), s);
    assert.equal(Fake.tick(s, 5000, gone(5000)), s);
    assert.equal(Fake.tick(s, 47000, NOBODY).marks.length, 1);
    s = Fake.move(s, a, {id:1, type:'draft', turn:0, data:[[5, 5, 9, 9]]});
    assert.deepEqual(Fake.tick(s, 20000, gone(16000)).marks, [{i:a, lines:[[5, 5, 9, 9]]}]);
    assert.ok(Fake.trouble(s, NOBODY.map((_, i) => i === s.fake ? 60000 : 0)) && !Fake.trouble(s, NOBODY));
    assert.equal(Fake.albums(s, true)[0].pages(i => i)[0].ops.length, 1, 'a round cut short keeps the started stroke');
    for (let k = 0; k < 8; k++) s = Fake.push(s, 0);
    assert.equal(s.phase, 'vote');
    assert.equal(Fake.shift({...s, until:10}, 90).until, 100);
    for (const bad of [{word:'x'}, {marks:[{i:0, lines:[['x']]}]}, {limit:8}, {names:['a']}, {phase:'end'}]) assert.equal(Fake.restore({...s, ...bad}), null);
    assert.equal(Fake.restore(null), null);
}

/* ---------- Name That Scribble ---------- */
function nameThatScribble() {
    for (const [word, text, want] of [['ice cream', 'Icecream', 2], ['ice cream', 'the ice-cream', 2], ['Käse', 'kaese', 2], ['Käse', 'kase', 2], ['Straße', 'strasse', 2], ['sofa/couch', 'Couch', 2],
        ['elephant', 'elefant', 1], ['elephant', 'elephants', 1], ['house', 'horse', 1], ['house', 'mouse', 1], ['cat', 'car', 0], ['elephant', 'giraffe', 0], ['house', '', 0], ['house', '!!', 0]])
        assert.equal(Scribble.judge(word, text), want, `${word} / ${text}`);
    const base = Scribble.start('en'), deal = o => Scribble.deal({names:NAMES.slice(0, 4), config:base, used:[], seed:5, id:9, now:0, ...o});
    for (const bad of [{secs:7}, {rounds:4}, {teams:1}, {topics:[9]}]) assert.throws(() => deal({config:{...base, ...bad}}));
    assert.throws(() => deal({config:{...base, teams:true}, teams:[0, 1, 1, 1]}));
    for (let seed = 0; seed < 200; seed++) {
        const n = 3 + seed % 6, names = NAMES.slice(0, n), {state:s, used} = deal({names, seed, config:{...base, rounds:1 + seed % 3}});
        for (let i = 0; i < n; i++) assert.equal(s.turns.filter(t => t === i).length, 1 + seed % 3);
        assert.ok(s.turns.every((t, k) => !k || t !== s.turns[k - 1]));
        assert.equal(new Set(used).size, used.length); assert.equal(used.length, s.turns.length * 3);
    }
    // Four own words are enough for any number of turns.
    for (const o of deal({config:{...base, rounds:3, custom:true, words:['aa', 'bb', 'cc', 'dd']}}).state.offers) assert.equal(new Set(o).size, 3);
    // A turn: what each seat may know.
    let s = deal({config:{...base, rounds:1}}).state;
    const d = s.drawer, [g1, g2, g3] = [0, 1, 2, 3].filter(i => i !== d), secret = () => s.offers[0].map(w => w.split('/')[0]);
    assert.deepEqual(Scribble.view(s, d).offers, secret());
    const knows = i => secret().some(w => JSON.stringify(Scribble.view(s, i)).includes(`"${w}"`));
    assert.ok([g1, g2, g3].every(i => !knows(i)));
    assert.equal(Scribble.move(s, g1, {id:9, t:0, type:'pick', n:0}), s);
    assert.equal(Scribble.tick(s, 15001, NOBODY).phase, 'draw', 'somebody who cannot decide gets the first word');
    s = Scribble.move(s, d, {id:9, t:0, type:'pick', n:1}, 1000);
    assert.equal(s.phase, 'draw');
    const word = s.word.split('/')[0], guess = (i, text, now = 2000) => s = Scribble.move(s, i, {id:9, t:0, type:'guess', text}, now, NOBODY);
    assert.equal(Scribble.inkMove(s, g1, {key:'9.0', n:0, op:{c:1, s:1, p:[1, 1]}}), s);
    s = Scribble.inkMove(s, d, {key:'9.0', n:0, op:{c:1, s:1, p:[1, 1]}});
    assert.equal(s.ops.length, 1);
    assert.ok(!knows(g1));
    guess(d, word); assert.equal(s.got.length, 0, 'the artist cannot guess');
    guess(g1, 'nonsense');
    const near = word + 'x';
    if (Scribble.judge(s.word, near) === 1) {
        guess(g1, near);
        assert.ok(JSON.stringify(Scribble.view(s, g1).log).includes(near) && JSON.stringify(Scribble.view(s, d).log).includes(near));
        assert.ok(!JSON.stringify(Scribble.view(s, g2)).includes(near), 'a near miss gives the word away');
    }
    assert.equal(Scribble.tick(s, 1000 + 80000 * .6, NOBODY).peeks.length, 1);
    guess(g1, word, 3000);
    assert.equal(Scribble.view(s, g1).word, word); assert.ok(!knows(g2));
    guess(g1, 'psst ' + word);
    assert.ok(!JSON.stringify(Scribble.view(s, g2)).includes('psst'));
    guess(g2, word, 40000);
    assert.deepEqual(Scribble.albums(s), []);
    guess(g3, word, 70000);
    assert.deepEqual([s.phase, s.why], ['show', 'all']);
    assert.ok(s.gains[g1] > s.gains[g2] && s.gains[g2] > s.gains[g3] && s.gains[d] > 0, 'faster is better');
    assert.equal(Scribble.albums(s)[0].title, word);
    assert.deepEqual(Scribble.restore(s), s);
    assert.equal(Scribble.restore({...s, word:'other'}), null);
    // Nobody is waited for for long.
    s = Scribble.tick(s, s.until, NOBODY);
    assert.deepEqual([s.t, s.phase], [1, 'pick']);
    const away = (i, ms) => NOBODY.map((_, k) => k === i ? ms : 0);
    assert.equal(Scribble.tick(s, s.from + 100, away(s.drawer, 6000)).t, 2);
    s = Scribble.move(s, s.drawer, {id:9, t:1, type:'pick', n:0}, s.from);
    assert.equal(Scribble.tick(s, s.from + 100, away(s.drawer, 4000)), s);
    assert.equal(Scribble.tick(s, s.from + 100, away(s.drawer, 11000)).why, 'gone');
    assert.equal(Scribble.tick(s, s.until, NOBODY).why, 'time');
    while (!Scribble.over(s)) s = Scribble.push(s, 0);
    assert.ok(s.scores.every(Number.isFinite));
    // Teams: one's own side first, then a steal.
    let t = deal({names:NAMES.slice(0, 5), teams:[0, 0, 1, 1, 1], config:{...base, teams:true, rounds:1}}).state;
    assert.equal(t.turns.length, 6); assert.ok(t.turns.every((x, k) => !k || t.teams[x] !== t.teams[t.turns[k - 1]]));
    t = Scribble.move(t, t.drawer, {id:9, t:0, type:'pick', n:0}, 0);
    const mate = [0, 1, 2, 3, 4].find(i => i !== t.drawer && t.teams[i] === t.teams[t.drawer]), rival = [0, 1, 2, 3, 4].find(i => t.teams[i] !== t.teams[t.drawer]), right = i => ({id:9, t:0, type:'guess', text:t.word.split('/')[0]});
    assert.equal(Scribble.move(t, rival, right(), 1000), t);
    assert.ok(Scribble.move(t, mate, right(), 1000).points[t.teams[mate]] > 90);
    t = Scribble.tick(t, t.steal, NOBODY);
    assert.ok(t.open && Scribble.view(t, rival).may);
    assert.equal(Scribble.move(t, rival, right(), t.steal + 1).points[t.teams[rival]], 50);
}
words(); fakeArtist(); nameThatScribble();
console.log('rules ok: words in 4 languages, 600 Fake Artist rounds, guesses, points, teams, drop-outs, who may know what');
if (wanted.includes('rules') && wanted.length === 1) process.exit(0);

/* ---------- Chromium ---------- */
const {openTable} = await import('./scribble_inn_table.mjs');
const table4 = [['Ada', {width:1440, height:900, touch:false}], ['Bo', {}], ['Cal', {width:844, height:390}], ['Dee', {width:360, height:640}]];
// Words that occur nowhere else, so that finding one means it was sent.
const SECRET = Array.from({length:12}, (_, i) => `Geheimwort${'abcdefghijkl'[i]}${i}quux`);
const wave = k => Array.from({length:8}, (_, i) => [150 + i * 110, 200 + k * 130 + Math.sin(i + k) * 80]);
async function part(name, run) {
    const t = await openTable(), from = Date.now();
    try { await run(t); assert.deepEqual(t.errors, []); console.log(`${name} ok (${Math.round((Date.now() - from) / 1000)} s)`); }
    catch (e) { console.error(`${name} FAILED`); for (const d of t.all) console.error(d.name, '|', await d.ask(() => at + ' | ' + document.body.innerText.slice(0, 200).replace(/\n/g, ' ')).catch(() => 'closed')); throw e; }
    finally { await t.close(); }
}
const sit = (t, list = table4) => Promise.all(list.map(([n, o]) => t.device(n, o)));
const settings = (host, id, extra) => host.ask(([id, extra]) => { room.configs[id] = {...configFor(id), ...extra}; broadcast(); }, [id, extra]);
const choose = (host, id) => host.tap(`#picker [data-game=${id}]`);
const secretState = host => host.ask(() => room.round.state);
// Pretends a seat has been away for longer, so that nobody waits a minute here. The host's own clock does the rest.
const longGone = (host, name, ms) => host.ask(([name, ms]) => { room.seats.find(s => s.name === name).goneAt -= ms; }, [name, ms]);
async function nowhere(d, secrets, when) {
    for (const [k, text] of (await d.everything()).entries()) for (const s of secrets) assert.ok(!text.includes(s), `${d.name} has ${s} ${when}, in ${['what was received', 'localStorage', 'sessionStorage', 'IndexedDB', 'memory', 'the page'][k]}`);
}
const sameGallery = async (D, n) => {
    const want = (await D[0].gallery()).filter(Boolean);
    assert.equal(want.length, n);
    for (const d of D.slice(1)) {
        await d.until(n => Store.list().filter(m => !m.partial).length === n, n);
        const has = await d.gallery();
        for (const [i, item] of want.entries()) { const {fav, ...a} = item, {fav:f2, ...b} = has[i]; assert.deepEqual(b, a, d.name + ' has another picture'); }
    }
    return want;
};
async function reload(d) { await d.page.reload(); await d.page.waitForFunction(() => typeof booted !== 'undefined' && booted); }
async function startFake(D) {
    await D[0].tap('#start');
    await Promise.all(D.map(d => d.until(() => table?.round?.view.phase === 'draw' && $('modal').open)));
    for (const d of D) await d.tap('#modal .go');
}
async function fakeTurn(D, k) {
    await D[0].until(k => table.round.view.marks.length === k, k);
    const d = D[await D[0].ask(() => table.round.view.turn)];
    await d.until(() => table.round.view.turn === table.round.me && $('done'));
    await d.draw(wave(k)); await d.tap('#done');
}
async function fakeVote(D) {
    const fake = (await secretState(D[0])).fake;
    for (const [i, d] of D.entries()) { await d.until(() => $('vote')); await d.tap(`.suspect[data-i="${i === fake ? (fake + 1) % D.length : fake}"]`); await d.tap('#vote'); }
    await D[fake].until(() => document.querySelector('.words .btn'));
    return fake;
}
const seatNames = D => D[0].ask(() => table.round.view.names);
const byName = (D, n) => D.find(d => d.name === n);
// One drawing of Name That Scribble up to the moment the word is out. Everybody in `D` who is not drawing guesses.
async function scribbleTurn(D, t, {before, during} = {}) {
    await D[0].until(t => table.round?.view.t === t && table.round.view.phase === 'pick', t);
    const names = await seatNames(D), s = await secretState(D[0]), artist = byName(D, names[s.drawer]), guessers = names.filter(n => n !== artist.name).map(n => byName(D, n)).filter(Boolean);
    await before?.(artist, guessers, s.offers[t]);
    await artist.tap('.words .btn');
    await artist.until(() => table.round.view.phase === 'draw' && $('box')?.children.length);
    await artist.tap(`[data-c="${t % 10 + 1}"]`);
    await artist.draw(wave(t));
    const word = (await secretState(D[0])).word.split('/')[0];
    await during?.(artist, guessers, word);
    for (const g of guessers) { await g.until(() => table.round.view.may); await g.page.fill('#guess', word.toLowerCase()); await g.tap('#say button'); }
    await D[0].until(t => table.round.view.t > t || table.round.view.phase !== 'draw', t);
    return {artist, word};
}
// On any screen the sheet is large and every control is in the window, without scrolling.
async function fitsEverywhere(d, controls) {
    const was = d.page.viewportSize();
    for (const [width, height, sheet] of [[740, 340, 320], [667, 320, 300], [1093, 500, 470], [320, 568, 250], [360, 640, 280], [768, 1024, 540], [1440, 900, 700]]) {
        await d.page.setViewportSize({width, height}); await d.page.waitForTimeout(120);
        const out = await d.ask(([controls, sheet]) => {
            const r = $('sheet').getBoundingClientRect(), bad = controls.filter(s => [...document.querySelectorAll(s)].some(e => { const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return b.left < 0 || b.top < 0 || b.right > innerWidth + .5 || b.bottom > innerHeight + .5 || b.height < 30 || !(e === t || e.contains(t)); }));
            return [r.height >= sheet ? '' : 'the sheet is only ' + r.height + ' high', ...bad].filter(Boolean);
        }, [controls, sheet]);
        assert.deepEqual(out, [], `${d.name} at ${width} x ${height}`);
    }
    await d.page.setViewportSize(was); await d.page.waitForTimeout(120);
}
const next = D => D[0].ask(() => hostPush(table.round.view));
const paper = d => d.ask(() => { const c = frame.sheet.base, p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < p.length; i += 4) h = Math.imul(h, 31) + p[i] * 3 + p[i + 1] * 5 + p[i + 2] | 0; return h; });

await parts('evening', () => part('a whole evening in one room', async t => {
    const D = await sit(t), code = await t.gather(D, '?game=fake-artist'), guests = D.slice(1);
    assert.equal(await D[0].ask(() => room.game), 'fake-artist');
    await settings(D[0], 'fake-artist', {custom:true, words:SECRET, hint:'Unsinn', secs:0});
    await startFake(D);
    const s = await secretState(D[0]), fake = D[s.fake];
    for (let k = 0; k < 4; k++) {
        await fakeTurn(D, k);
        if (s.fake) await nowhere(fake, [s.word], 'while drawing');
    }
    for (const d of guests) assert.ok(!await d.ask(() => 'fake' in table.round.view || 'word' in table.round.view), 'who the fake is goes out too early');
    for (const d of D) assert.equal((await d.gallery()).length, 0, 'a picture hangs before the reveal');
    await fakeVote(D);
    for (const d of D) if (d !== D[0] && d === fake) assert.ok(await d.ask(() => table.round.view.choices.length === 4 && !('word' in table.round.view)));
    for (const d of guests) assert.equal((await d.gallery()).length, 0);
    await fake.page.locator('.words .btn', {hasText:SECRET.find(w => w !== s.word && s.choices.includes(w))}).click();
    await Promise.all(D.map(d => d.until(w => document.querySelector('.drop b')?.textContent === w, s.word)));
    let all = await sameGallery(D, 1);
    assert.equal(all[0].title, s.word); assert.equal(all[0].fake, fake.name); assert.equal(all[0].room, code); assert.equal(all[0].by.length, 4);
    // The other game, in the same room, without a new code.
    await D[0].tap('[data-k=lobby]');
    await Promise.all(D.map(d => d.until(() => at === 'lobby')));
    await choose(D[0], 'name-that-scribble');
    await settings(D[0], 'name-that-scribble', {custom:true, words:SECRET.map(w => w.replace('wort', 'bild')), rounds:1, hints:false});
    await D[0].tap('#start');
    const seen = [];
    for (let k = 0; k < 4; k++) {
        const out = await scribbleTurn(D, k, {
            before: async (artist, others, offers) => { for (const g of others) if (g !== D[0]) { await g.until(k => table.round?.view.t === k, k); await nowhere(g, offers, 'while the artist picks'); } },
            during: async (artist, others, word) => {
                await artist.draw([[300, 600], [600, 600], [600, 900], [300, 900], [300, 600]]);
                await artist.tap('[data-k=fill]'); await artist.tap('[data-c="5"]'); await artist.draw([[450, 750], [450, 750]]);
                await artist.tap('[data-do=undo]'); await artist.tap('[data-do=redo]');
                const n = await artist.ask(() => ink.ops.length);
                assert.equal(n, 3);
                const sheets = [await paper(artist)];
                for (const g of others) { await g.until(n => ink.ops.length === n, n); if (g !== D[0]) await nowhere(g, [word], 'while guessing'); sheets.push(await paper(g)); }
                assert.equal(new Set(sheets).size, 1, 'the sheet looks different elsewhere');
                // Nearly right: only the one who wrote it reads it.
                const near = word.slice(0, -1) + 'y', g = others.find(x => x !== D[0]), o = others.find(x => x !== D[0] && x !== g);
                await g.page.fill('#guess', near); await g.tap('#say button');
                await g.until(() => document.querySelector('#feed .near'));
                if (o) await nowhere(o, [near], 'after somebody else was close');
                for (const x of D) assert.equal((await x.gallery()).filter(Boolean).length, 1 + k, 'the drawing hangs before the word is out');
            }});
        seen.push(out);
        await D[0].until(() => table.round.view.phase === 'show');
        await next(D);
    }
    assert.equal(new Set(seen.map(x => x.artist)).size, 4);
    await Promise.all(D.map(d => d.until(() => at.startsWith('podium'))));
    assert.deepEqual(await D[2].ask(() => table.round.view.scores), await D[0].ask(() => table.round.view.scores));
    all = await sameGallery(D, 5);
    assert.deepEqual(all.slice(1).map(m => m.title), seen.map(x => x.word));
    await D[0].tap('[data-k=lobby]');
    await Promise.all(D.map(d => d.until(() => at === 'lobby')));
    // Everybody reloads: same seats, same pictures.
    for (const d of D) await reload(d);
    await D[0].until(() => at === 'lobby' && table.seats.filter(s => s.here).length === 4, null, 40000);
    assert.deepEqual(await D[0].ask(() => [room.code, room.seats.map(s => s.name)]), [code, ['Ada', 'Bo', 'Cal', 'Dee']]);
    assert.deepEqual(await sameGallery(D, 5), all);
    await choose(D[0], 'fake-artist'); await startFake(D);
    await fakeTurn(D, 0);
}));

await parts('dropouts', () => part('people who drop out, reload and come late', async t => {
    const D = await sit(t); await t.gather(D);
    await choose(D[0], 'name-that-scribble');
    await settings(D[0], 'name-that-scribble', {custom:true, words:[...SECRET, ...SECRET.map(w => w + 'zwei')], rounds:2, hints:false, secs:120});
    await D[0].tap('#start');
    let turn = 0;
    const eli = await t.device('Eli', {width:390, height:700}), code = await D[0].ask(() => room.code);
    let gone, late = false, reloaded = false;
    while ((!gone || !late || !reloaded) && turn < 8) {
        await D[0].until(t => table.round?.view.t === t && table.round.view.phase === 'pick', turn);
        const s = await secretState(D[0]), artist = D[s.drawer];
        if (artist === D[0]) { await next(D); await next(D).catch(() => {}); await D[0].until(t => table.round.view.t > t, turn); turn = await D[0].ask(() => table.round.view.t); continue; }
        await artist.tap('.words .btn'); await artist.until(() => $('box')?.children.length);
        await artist.draw(wave(1));
        const word = (await secretState(D[0])).word.split('/')[0];
        if (!reloaded) {
            // A reload in the middle: the drawing is still there and goes on.
            await reload(artist);
            await artist.until(() => table?.round?.view.phase === 'draw' && frame.sheet.ops.length === 1 && $('box')?.children.length, null, 30000);
            await artist.draw(wave(2));
            await D[0].until(() => ink.ops.length === 2);
            reloaded = true;
            // Somebody comes in meanwhile: they wait, and learn nothing.
            await eli.open('?room=' + code); await eli.page.fill('#nickname', 'Eli'); await eli.tap('#join');
            await eli.until(() => at === 'lobby' && $('notice').textContent.includes('next round'));
            await nowhere(eli, [word, ...s.offers.flat()], 'in the lobby');
            late = true;
            await next(D);
        } else {
            // The artist is gone: after a moment the game goes on, and the picture so far is kept.
            await artist.page.close(); gone = artist;
            await D[0].until(n => !table.round.players[n].here, s.drawer, 30000);
            await longGone(D[0], artist.name, 15000);
            await D[0].until(() => table.round.view.phase === 'show' && table.round.view.why === 'gone');
        }
        await next(D); turn++;
    }
    assert.ok(gone && late);
    assert.equal((await D[0].gallery()).length, 2);
    await D[0].until(t => table.round.view.t >= t && table.round.view.phase === 'pick', turn);
    await gone.open('?room=' + code);
    await gone.tap('#resume');
    await gone.until(() => at.startsWith('scribble') && table.round.view.names[table.round.me], null, 30000);
    await sameGallery([...D, eli], 2);
    assert.ok((await gone.gallery()).every(m => m.pages[0].ops.length));
    // Next round: Eli is in.
    await D[0].tap('#menu'); await D[0].page.getByText('back to the lobby').click();
    const five = [...D, eli];
    await Promise.all(five.map(d => d.until(() => at === 'lobby')));
    await choose(D[0], 'fake-artist');
    await settings(D[0], 'fake-artist', {custom:true, words:SECRET, secs:0});
    for (;;) {
        await startFake(five);
        const s = await secretState(D[0]);
        if (s.fake) break;
        await D[0].tap('#menu'); await D[0].page.getByText('back to the lobby').click();
        await Promise.all(five.map(d => d.until(() => at === 'lobby')));
    }
    let s = await secretState(D[0]);
    assert.equal(s.names.length, 5);
    // An artist reloads with a stroke not yet handed in.
    let a = five[s.first];
    if (a !== D[0]) {
        await a.draw(wave(0)); await a.page.waitForTimeout(700); await reload(a);
        await a.until(() => $('done') && frame.sheet.ops.length === 1, null, 30000);
        await a.tap('#modal .go'); await a.tap('#done');
    } else { await a.draw(wave(0)); await a.tap('#done'); }
    await D[0].until(() => table.round.view.marks.length === 1 && table.round.view.marks[0].lines.length === 1);
    // The fake is gone for good: the host is told and deals again, the others have the picture.
    const fake = five[s.fake];
    await fake.page.close();
    await D[0].until(n => !table.round.players[n].here, s.fake, 30000);
    await longGone(D[0], fake.name, 60000);
    const left = five.filter(d => d !== fake);
    for (const d of left.slice(1)) await d.until(() => $('trouble') && !$('trouble').hidden);
    await D[0].tap('#trouble button');
    await D[0].until(id => table.round.view.id !== id && table.round.view.names.length === 4, s.id);
    assert.equal((await sameGallery(left, 3)).filter(m => m.cut).length, 1);
    s = await secretState(D[0]);
    for (const d of left) await d.until(id => table.round?.view.id === id, s.id);
}));

await parts('hosts', () => part('the host reloads, ends a round, closes the room, disappears', async t => {
    const D = await sit(t); await t.gather(D);
    await settings(D[0], 'fake-artist', {custom:true, words:SECRET, secs:90});
    await startFake(D);
    await fakeTurn(D, 0); await fakeTurn(D, 1);
    const before = await secretState(D[0]);
    await reload(D[0]);
    await D[0].until(() => at.startsWith('fake') && table.seats.every(s => s.here), null, 60000);
    const after = await secretState(D[0]);
    for (const k of ['id', 'word', 'fake', 'first', 'marks', 'names']) assert.deepEqual(after[k], before[k], k + ' is lost');
    assert.ok(after.until - Date.now() > 60000, 'the clock ran on without the host');
    for (const d of D) await d.until(() => $('lost').hidden && table.round.players.every(p => p.here));
    if (await D[0].ask(() => $('modal').open)) await D[0].tap('#modal .go');
    await fakeTurn(D, 2); await fakeTurn(D, 3);
    const fake = await fakeVote(D);
    await D[fake].tap('.words .btn');
    await sameGallery(D, 1);
    await D[0].tap('[data-k=lobby]'); await D[0].until(() => at === 'lobby');
    // The host reloads while others draw and guess.
    await choose(D[0], 'name-that-scribble');
    await settings(D[0], 'name-that-scribble', {custom:true, words:SECRET, rounds:1, hints:false, secs:120});
    await D[0].tap('#start');
    await scribbleTurn(D, 0, {during: async (artist, others) => {
        await reload(D[0]);
        await D[0].until(() => at.startsWith('scribble') && table.seats.every(s => s.here) && ink?.ops.length === 1, null, 60000);
        await Promise.all(D.map(d => d.until(() => $('lost').hidden && ink?.ops.length === 1)));
        await artist.until(() => frame.sheet.send);
        await artist.draw(wave(3));
        for (const g of others) await g.until(() => ink.ops.length === 2);
    }});
    await sameGallery(D, 2);
    await next(D);
    // Ending a round early keeps what was drawn, on every device.
    await D[0].until(() => table.round.view.t === 1);
    const s = await secretState(D[0]), artist = D[s.drawer];
    await artist.tap('.words .btn'); await artist.until(() => $('box')?.children.length); await artist.draw(wave(4));
    await D[0].until(() => ink.ops.length === 1);
    await D[0].tap('#menu'); await D[0].page.getByText('back to the lobby').click();
    assert.equal((await sameGallery(D, 3)).at(-1).cut, true);
    // One guest loses the host for good: what they saw is kept when they leave.
    await D[0].until(() => at === 'lobby'); await D[0].tap('#start');
    await D[0].until(() => table.round?.view.phase === 'pick');
    const s2 = await secretState(D[0]), a2 = D[s2.drawer];
    await a2.tap('.words .btn'); await a2.until(() => $('box')?.children.length); await a2.draw(wave(5));
    await Promise.all(D.map(d => d.until(() => ink?.ops.length === 1)));
    const lone = D.slice(1).find(d => d !== a2);
    await lone.context.setOffline(true);
    await lone.ask(() => { room.peer.destroy(); });
    await lone.until(() => !$('lost').hidden, null, 30000);
    await lone.tap('#lost [data-k=leave]');
    await lone.until(() => Store.list().length === 4);
    const partial = (await lone.gallery()).at(-1);
    assert.ok(partial.partial && partial.title === null && partial.pages[0].ops.length === 1);
    // The host closes the room in the middle of it.
    await D[0].tap('#menu'); await D[0].page.getByText('Close the room').click(); await D[0].page.locator('#modal .go', {hasText:'Close the room'}).click();
    await D[0].until(() => $('goodnight'));
    const rest = D.filter(d => d !== lone);
    await Promise.all(rest.slice(1).map(d => d.until(() => !$('home').hidden)));
    await sameGallery(rest, 4);
    assert.equal(await D[0].ask(() => localStorage.getItem('scribbleInn.rooms')), null);
}));

// ---------- files ----------
function png(buf) {
    assert.equal(buf.subarray(1, 4).toString(), 'PNG');
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), data = [];
    for (let p = 8; p < buf.length;) { const n = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8); if (type === 'IDAT') data.push(buf.subarray(p + 8, p + 8 + n)); p += 12 + n; }
    assert.ok(inflateSync(Buffer.concat(data)).length >= w * h * 3);
    return [w, h];
}
function crc32(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; } return ~c >>> 0; }
function unzip(buf) {
    const end = buf.length - 22, out = [];
    assert.equal(buf.readUInt32LE(end), 0x06054b50);
    for (let i = 0, p = buf.readUInt32LE(end + 16); i < buf.readUInt16LE(end + 10); i++) {
        assert.equal(buf.readUInt32LE(p), 0x02014b50);
        const crc = buf.readUInt32LE(p + 16), size = buf.readUInt32LE(p + 20), n = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + n);
        assert.equal(buf.readUInt32LE(at), 0x04034b50);
        const data = buf.subarray(at + 30 + n, at + 30 + n + size);
        assert.equal(crc32(data), crc); out.push({name, data}); p += 46 + n;
    }
    return out;
}
async function saved(d, act) { const [file] = await Promise.all([d.page.waitForEvent('download'), act()]); return {name:file.suggestedFilename(), data:readFileSync(await file.path())}; }

await parts('gallery', () => part('gallery: delete, undo, favourites, replay, PNG, ZIP, no room', async t => {
    const D = [await t.device('Ada', {width:1280, height:800, touch:false}), await t.device('Bo'), await t.device('Cal', {broken:'full'}), await t.device('Dee', {broken:'database'})];
    await t.gather(D);
    await choose(D[0], 'name-that-scribble');
    await settings(D[0], 'name-that-scribble', {rounds:1, hints:false});
    await D[0].tap('#start');
    for (let k = 0; k < 4; k++) {
        await scribbleTurn(D, k, {during: async (artist, others) => { if (!k) { await fitsEverywhere(artist, ['#menu', '.dot', '.kit button']); await fitsEverywhere(others[0], ['#menu', '#guess', '#say button']); } }});
        await next(D);
    }
    await sameGallery(D, 4);
    await D[0].tap('[data-k=lobby]'); await Promise.all(D.map(d => d.until(() => at === 'lobby')));
    // A browser without room or database says so and still shows, and packs, everything.
    for (const d of D.slice(2)) {
        await d.until(() => $('keepTrouble') && /ZIP/.test($('keepTrouble').textContent));
        await d.tap('#toGallery'); await d.until(() => document.querySelectorAll('#wall .hung').length === 4);
        assert.equal(unzip((await saved(d, () => d.tap('[data-zip]'))).data).length, 4);
    }
    const bo = D[1];
    await bo.tap('#toGallery');
    await bo.until(() => document.querySelectorAll('#wall canvas[data-done]').length === 4);
    await bo.tap('.hung [data-star]');
    await bo.page.locator('#wall .seg label').nth(1).click();
    await bo.until(() => document.querySelectorAll('#wall .hung').length === 1);
    await bo.page.locator('#wall .seg label').nth(0).click();
    await bo.tap('.hung [data-open]'); await bo.until(() => $('viewer').open && document.querySelector('#viewer canvas'));
    const look = () => bo.ask(() => document.querySelector('#viewer canvas').toDataURL()), still = await look();
    await bo.tap('#vPlay'); await bo.until(() => $('vPlay').textContent.includes('Stop')); await bo.until(() => $('vPlay').textContent.includes('Replay'), null, 30000);
    assert.equal(await look(), still, 'the replay ends in another picture');
    const one = await saved(bo, () => bo.tap('#vSave')), [w, h] = png(one.data), item = (await bo.gallery())[0];
    assert.ok(w === 1500 && h > 1250 && one.name.includes(item.title) && one.name.endsWith('.png'), one.name);
    // Deleted, brought back, deleted for good: the host does not hand it over again.
    const count = n => bo.until(n => Store.list().length === n, n);
    const first = await bo.ask(() => Store.list().at(-1).id);
    await bo.tap('#vBin'); await count(3); await bo.tap('#toast button'); await count(4);
    await bo.tap('#vBin'); await count(3);
    await bo.tap('#vClose');
    await reload(bo); await bo.until(() => at === 'lobby', null, 30000); await bo.page.waitForTimeout(800);
    assert.equal((await bo.gallery()).length, 3);
    assert.ok(await bo.ask(() => Store.list().filter(m => m.fav).length <= 1));
    const pack = await saved(bo, () => bo.tap('#tonight [data-zip]')), files = unzip(pack.data);
    assert.equal(files.length, 3); assert.match(pack.name, /^scribble-inn-\d{4}-\d\d-\d\d\.zip$/);
    files.forEach(f => { assert.match(f.name, /^\d\d Name That Scribble - .+ by .+\.png$/); png(f.data); });
    assert.ok(first);
    // Without a room and without the service that introduces people: the gallery is still there.
    await bo.tap('#back'); await bo.tap('#modal .go'); await bo.until(() => $('goodnight'));
    await bo.open(); await bo.tap('#toGallery'); await bo.until(() => document.querySelectorAll('#wall .hung').length === 3);
}));

await parts('party', () => part('one device for all', async t => {
    const d = await t.device('Solo'); await d.open();
    await d.tap('#pass');
    for (const [i, n] of ['Ada', 'Bo', 'Cal'].entries()) await d.page.locator('#names input').nth(i).fill(n);
    await d.tap('#partyForm .go');
    const hide = () => d.ask(() => { Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; });
    const word = await d.ask(() => local.state.word);
    for (let k = 0; k < 3; k++) {
        assert.ok(!(await d.ask(() => document.body.innerText)).includes(word), 'the word shows before anybody has the device');
        await d.tap('#ready');
        if (!k) { await hide(); await d.until(() => at === 'pass'); await d.tap('#ready'); }
        await d.tap('#hide');
        if (!k) await fitsEverywhere(d, ['#menu', '#clue', '#undo', '#redo', '#done']);
        await d.draw(wave(k));
        await d.tap('#undo'); await d.tap('#redo');
        await d.page.keyboard.press('Control+z'); assert.ok(await d.page.isDisabled('#done')); await d.page.keyboard.press('Control+Shift+z');
        if (k === 1) { await reload(d); await d.until(() => at === 'pass'); await d.tap('#ready'); await d.tap('#hide'); await d.until(() => frame.sheet.ops.length === 2); }
        await d.tap('#done');
    }
    const fake = await d.ask(() => local.state.fake);
    for (let k = 0; k < 3; k++) {
        await d.tap('#ready');
        await d.tap(`.suspect[data-i="${k === fake ? (fake + 1) % 3 : fake}"]`);
        if (!k) { await hide(); await d.until(() => at === 'pass'); await d.tap('#ready'); await d.tap(`.suspect[data-i="${k === fake ? (fake + 1) % 3 : fake}"]`); }
        await d.tap('#vote');
    }
    await d.tap('#ready');
    await d.page.locator('.words .btn', {hasText:word}).click();
    await d.until(() => $('task').textContent.includes('stole'));
    const [item] = await d.gallery();
    assert.equal(item.title, word); assert.equal(item.room, '');
    await d.tap('[data-k=again]'); await d.until(() => at === 'pass');
    await reload(d); await d.until(() => at === 'pass');
    assert.equal((await d.gallery()).length, 1);
}));

await parts('extend', () => part('a new game needs only register()', async t => {
    const D = await sit(t); await t.gather(D);
    // A telephone game in a few lines: everybody writes at once, an album of words and drawings comes out.
    for (const d of D) await d.ask(() => register({
        id:'probe', name:'Probe', line:'x', how:'x', art:'<svg viewBox="0 0 60 50"></svg>', players:[3, 8], start:() => ({n:1}), validConfig:c => c?.n === 1, fields:() => [{key:'n', label:'N', options:[[1, 'one']]}], summary:() => 'probe',
        deal:({names, id}) => ({used:[], state:{id, names, phase:'write', texts:names.map(() => null), until:null}}),
        move(s, i, m) { if (m.id !== s.id || s.texts[i] !== null) return s; const texts = s.texts.map((x, j) => j === i ? String(m.text) : x); return {...s, texts, phase:texts.includes(null) ? 'write' : 'end'}; },
        tick:s => s, push:s => ({...s, phase:'end'}), over:s => s.phase === 'end', restore:s => s, shift:s => s, stepOf:s => s.phase,
        view:(s, me) => s.phase === 'end' ? {id:s.id, phase:'end', texts:s.texts} : {id:s.id, phase:s.phase, mine:s.texts[me]},
        albums:s => s.phase === 'end' ? [{n:0, title:'Chain', kind:'chain', by:[0, 1], pages:() => [{text:s.texts[0], by:0}, {ops:[{c:2, s:2, p:[100, 100, 900, 900]}], by:1}], notes:[{text:s.texts[1], by:1, tag:'2 votes'}]},
            {n:1, title:'Body', kind:'stack', by:[0, 1], pages:() => [0, 1, 2].map(i => ({ops:[{c:i + 2, s:2, p:[600, 0, 600, 1000]}], by:i}))}] : [],
        show(v, {act}) { scene('probe.' + v.phase, () => `<section class="page"><button class="btn" id="write">${v.phase}</button></section>`); $('write').onclick = () => act({type:'write', text:'mine-' + room.name}); }
    }));
    await D[0].ask(() => broadcast());
    await D[0].tap('#picker [data-game=probe]'); await D[0].tap('#start');
    for (const d of D) { await d.until(() => at === 'probe.write'); await nowhere(d, D.filter(x => x !== d && d !== D[0]).map(x => 'mine-' + x.name), 'before the end'); await d.tap('#write'); }
    await Promise.all(D.map(d => d.until(() => at === 'probe.end')));
    const all = await sameGallery(D, 2);
    assert.deepEqual(all.map(m => [m.kind, m.pages.length]), [['chain', 2], ['stack', 3]]);
    assert.equal(all[0].pages[0].text, 'mine-Ada'); assert.equal(all[0].notes[0].tag, '2 votes');
    const size = id => D[0].ask(async id => { const b = await createImageBitmap(await poster(await Store.get(id))); return [b.width, b.height]; }, id);
    const [w, h] = await size(all[1].id); assert.ok(h > 3 * w * .7, 'three parts do not stand under each other');
    await D[0].ask(() => toLobby()); await D[0].until(() => at === 'lobby');
    await choose(D[0], 'fake-artist'); await startFake(D);
}));
console.log('The Scribble Inn: all passed');
