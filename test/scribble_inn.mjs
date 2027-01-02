// npm run test:scribble_inn — The Scribble Inn: the rules in Node, then whole evenings in Chromium.
//   -- rules            only the rules, no browser (a second)
//   -- evening hosts …  only these parts: two, crowd, evening, dropouts, hosts, gallery, party, extend, gossip, titles, corpse, colours, german, looks, return (each can run beside the others)
// Four and more browser contexts sit at one table and play over real WebRTC; see scribble_inn_table.mjs for what is played and what is real.
// It promises: all games run from the lobby to the end and back into the same room; a device that drops out, reloads or comes late holds nobody
// up and gets its pictures; nothing secret reaches a device before its time (every byte received, stored and shown is searched); all galleries are
// equal, also after a reload; a new game needs nothing but register(); who has a German browser plays in German, at one table with who plays in English;
// nothing is cut off on a small screen in either language; who comes with another device, or after leaving, gets their seat back, and an old page loads the new one.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';

const page = readFileSync(new URL('../games/scribble_inn.html', import.meta.url), 'utf8');
const source = id => page.split(`<script id="${id}">`)[1].split('</script>')[0];
const {Words, Ink, Fake, Scribble, Bench, Gossip, Titles, Corpse, dice, validNames} = Function(source('words') + source('rules') + '\nreturn {Words, Ink, Fake, Scribble, Bench, Gossip, Titles, Corpse, dice, validNames};')();
const NAMES = ['Ada', 'Bo', 'Cal', 'Dee', 'Eli', 'Fay', 'Gio', 'Hal', 'Ivy', 'Jon', 'Kit', 'Lou'], NOBODY = Array(12).fill(0);
// Somebody different each time, and every number of players a game takes.
const crowd = (G, seed) => G.players[0] + seed % (G.players[1] - G.players[0] + 1);
const wanted = process.argv.slice(2).filter(a => !a.startsWith('-')), parts = (name, run) => wanted.length && !wanted.includes(name) ? null : run();

/* ---------- words and ink ---------- */
function words() {
    for (const [pack, langs, topics, least] of [['fake-artist', ['en', 'de', 'es', 'fr'], 11, 12], ['scribble', ['en', 'de'], 9, 50], ['absurd', ['en', 'de'], 5, 30]])
        for (const lang of langs) {
            const names = Words.topics(pack, lang), all = names.flatMap(t => Words.list(pack, lang, t));
            assert.equal(names.length, topics);
            for (const t of names) {
                const list = Words.list(pack, lang, t);
                assert.ok(list.length >= least, `${lang} ${t} is short`);
                assert.equal(new Set(list.map(w => w.toLowerCase())).size, list.length, `${lang} ${t} repeats a word`);
                assert.ok(list.every(w => pack === 'absurd' ? Words.entry(w, pack) && w.length <= 52 : w.split('/').every(x => Words.entry(x))), t);
            }
            if (pack === 'scribble') assert.equal(new Set(all.map(w => Scribble.fold(w.split('/')[0]))).size, all.length, lang + ': a word stands in two topics');
        }
    assert.deepEqual(Words.parse(' Boot ;\nFisch,   Rote   Boje, Boot, fisch, '), ['Boot', 'fisch', 'Rote Boje']);
    assert.deepEqual(Words.parse('Ein Hai, der lacht\nZwei Eier; Ein Hai, der lacht', 'absurd'), ['Ein Hai, der lacht', 'Zwei Eier']);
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
    // The paint box, the players' colours and every mixed one; nothing between and beyond.
    for (const c of [0, 13, 20, 31, Ink.MIXED, Ink.MIXED + 0xffffff]) assert.ok(Ink.op({c, s:1, p:[1, 1]}), c);
    for (const c of [-1, 14, 19, 32, Ink.MIXED - 1, 2 * Ink.MIXED, Ink.MIXED + .5, '#8d8a86']) assert.ok(!Ink.op({c, s:1, p:[1, 1]}), c);
    assert.deepEqual(Ink.apply([], {n:0, op:{c:3, f:[5, 5], n:1, evil:'x'}}), [{c:3, f:[5, 5], n:1}]);
    assert.deepEqual(Ink.apply([], {n:0, op:{c:3, f:[5, 5]}}), [{c:3, f:[5, 5]}]);
}

/* ---------- Fake Artist ---------- */
function fakeArtist() {
    const config = {...Fake.start('en')}, lines = [[1, 2, 900, 820], [3, 4]];
    const deal = o => Fake.deal({names:NAMES.slice(0, 8), config, used:[], seed:1, id:1, now:0, ...o});
    for (const bad of [['Ada', 'ada', 'Eli'], ['A', 'B'], NAMES.slice(0, 11)]) assert.throws(() => deal({names:bad}));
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
        const n = crowd(Fake, seed), names = NAMES.slice(0, n);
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
        const n = crowd(Scribble, seed), names = NAMES.slice(0, n), {state:s, used} = deal({names, seed, config:{...base, rounds:1 + seed % 3}});
        for (let i = 0; i < n; i++) assert.equal(s.turns.filter(t => t === i).length, (1 + seed % 3) * (n === 2 ? 2 : 1));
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
    // Two play together: twice as many turns, and what they find is counted for both.
    let p = deal({names:NAMES.slice(0, 2), config:{...base, rounds:2}}).state;
    assert.equal(p.turns.length, 8); assert.deepEqual(p.solved, Array(8).fill(null));
    for (let t = 0; t < 8; t++) {
        const at = t * 200000, other = 1 - p.drawer;
        p = Scribble.move(p, p.drawer, {id:9, t, type:'pick', n:0}, at, NOBODY);
        assert.ok(!JSON.stringify(Scribble.view(p, other)).includes(`"${p.word.split('/')[0]}"`));
        p = t === 3 ? Scribble.tick(p, at + 80000, NOBODY) : Scribble.move(p, other, {id:9, t, type:'guess', text:p.word.split('/')[0]}, at + (t % 2 ? 70000 : 2000), NOBODY);
        assert.deepEqual([p.phase, p.solved.filter(Number.isFinite).length], ['show', t + 1]);
        assert.deepEqual(Scribble.restore(structuredClone(p)), p);
        p = Scribble.push(p, at + 90000);
    }
    assert.equal(p.phase, 'end'); assert.ok(p.solved[0] > 90 && p.solved[1] > 0 && p.solved[1] < 80 && p.solved[3] === 0);
    assert.equal(p.scores[0], p.scores[1]); assert.equal(Scribble.restore({...p, solved:null}), null);
    assert.equal(deal().state.solved, null);
    assert.throws(() => deal({names:['Ada']}));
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

/* ---------- the three games in which all work at once ---------- */
// Plays a round with players who hand in, dawdle, scribble on without handing in, leave and come back, all by the dice, and looks at every view.
function playAlone(G, config, seed, {wild = true, look = () => {}} = {}) {
    const pick = dice(seed * 7919 + 1), n = crowd(G, seed), names = NAMES.slice(0, n), id = 1000 + seed;
    let now = 1e6, s = G.deal({names, config, used:[], seed:seed * 6133039 >>> 0, id, now}).state, ticks = 0, mark = 0;
    const gone = Array(12).fill(0), seen = new Map(), marks = new Map();
    const step = f => { const next = f(s); if (next !== s) { s = next; look(s, {n, marks}); } };
    while (!G.over(s)) {
        assert.ok(++ticks < 4000, `a round does not end: ${JSON.stringify({...s, pics:0}).slice(0, 600)}`);
        if (ticks % 9 === 1) assert.deepEqual(G.restore(structuredClone(s)), s, 'cannot be restored in ' + s.phase);
        now += 250;
        for (let i = 1; i < n; i++) gone[i] = gone[i] === Infinity ? Infinity : gone[i] ? pick(40) ? gone[i] + 250 : 0 : wild && !pick(150) ? pick(6) ? 250 : Infinity : 0;
        for (let i = 0; i < n; i++) {
            const v = G.view(s, i), j = v.job;
            for (const secret of ['chains', 'jobs', 'figures', 'wall', 'sentences', 'spare', 'order', 'votes', 'seed', 'pics', 'ideas']) assert.ok(!(secret in v), secret + ' goes out in ' + s.phase);
            if (gone[i] || pick(4)) continue;
            if (j?.kind === 'draw' && !j.done) {
                const sheet = G.ink(s, i), op = {c:1 + mark % 10, s:1, p:[mark % 1200, 100, mark % 1200, 990]};
                assert.equal(sheet.by, i);
                // Nobody else can reach this sheet.
                assert.equal(G.inkMove(s, (i + 1) % n, {key:sheet.key, n:sheet.ops.length, op}), s);
                if (!sheet.ops.length) { marks.set(mark % 1200, i); mark++; step(s => G.inkMove(s, i, {key:sheet.key, n:0, op})); }
                else if (!pick(3)) step(s => G.move(s, i, {id, type:'done', t:v.t}, now, gone));
            } else if (j?.kind === 'write' && !j.done) step(s => G.move(s, i, {id, type:pick(3) ? 'done' : 'draft', t:v.t, text:`text ${i} of step ${v.t}`}, now, gone));
            else if (v.phase === 'vote' && v.vote === null && !v.hit && v.author !== i) step(s => G.move(s, i, {id, type:'vote', t:v.t, n:pick(v.options.length)}, now, gone));
            else if (v.phase === 'show' && v.lead === i && !pick(3)) step(s => G.move(s, i, {id, type:'next', t:v.t, c:v.c, k:v.k}, now, gone));
        }
        step(s => G.tick(s, now, gone));
    }
    return {s, ticks, n};
}
function pubGossip() {
    for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
        const steps = Gossip.steps(n), w = Bench.weave(n);
        assert.equal(new Set(w).size, n);
        const s = Gossip.deal({names:NAMES.slice(0, n), config:Gossip.start('en'), seed:n, id:1}).state;
        assert.equal(steps, n > 8 ? 6 : n);
        for (let t = 0; t < steps; t++) assert.equal(new Set(s.names.map((_, i) => Gossip.paper(s, i, t))).size, n, 'two have the same paper');
        for (let i = 0; i < n; i++) assert.equal(new Set(Array.from({length:steps}, (_, t) => Gossip.paper(s, i, t))).size, steps, 'somebody gets a paper twice');
    }
    for (const bad of [{secs:7}, {from:'x'}, {topics:[]}, {custom:true, words:['a', 'b', 'c', 'd']}]) assert.ok(!Gossip.validConfig({...Gossip.start('en'), ...bad}));
    let skipped = 0;
    for (let seed = 0; seed < 240; seed++) for (const wild of [false, true]) {
        const config = {...Gossip.start(seed % 2 ? 'de' : 'en'), from:seed % 3 ? 'own' : 'house', secs:seed % 5 ? 90 : 0};
        if (!config.secs && wild) continue;
        const ends = new Set(), albums = new Map(), {s, n} = playAlone(Gossip, config, seed, {wild, look:s => {
            for (const a of Gossip.albums(s)) albums.set(a.n, a);
            if (s.phase === 'show') { const v = Gossip.view(s, 0), chain = s.chains[s.at.c]; assert.equal(v.pages.length, Math.min(s.at.k + 1, chain.length)); assert.equal(v.moral, s.at.k === chain.length); if (v.moral) { assert.ok(v.last); ends.add(s.at.c); } }
            if (s.phase === 'work') {
                assert.equal(Gossip.albums(s).length, 0, 'a story gets out early');
                for (let i = 0; i < s.names.length; i++) {
                    const seen = Gossip.pictures(s, i), v = Gossip.view(s, i), chain = s.chains[s.jobs[i].c];
                    assert.ok(seen.length <= 1 && (!seen.length || seen[0].key === chain.at(-1).pic));
                    assert.ok(v.job.kind === 'draw' ? v.job.prompt === chain.at(-1).text && !v.job.pic : !v.job.prompt);
                }
            }
        }});
        for (const chain of s.chains) {
            assert.ok(chain.length && chain[0].text, 'a story without a beginning');
            chain.forEach((p, k) => assert.ok(!k || !!p.pic !== !!chain[k - 1].pic, 'words and pictures take turns'));
            if (!wild) assert.equal(chain.length, Gossip.steps(n) + (config.from === 'house')); else if (chain.length < Gossip.steps(n)) skipped++;
            const people = chain.map(p => p.by).filter(x => x !== null);
            assert.equal(new Set(people).size, people.length);
        }
        assert.equal(albums.size, s.chains.filter(c => c.some(p => p.pic)).length);
        assert.equal(ends.size, s.chains.filter(c => c.some(p => p.pic) && c.length > 2).length, 'a story without its moral');
        for (const a of albums.values()) assert.ok(a.pages().every(p => p.ops ? Ink.picture(p.ops) && p.ops.length : p.text));
    }
    assert.ok(skipped > 50, 'the dice did not drop anybody');
    // Cut short: what is on the sheets is kept, also what was not handed in.
    let s = Gossip.deal({names:NAMES.slice(0, 3), config:{...Gossip.start('en'), from:'house'}, seed:3, id:5}).state;
    s = Gossip.inkMove(s, 1, {key:'5.0.1', n:0, op:{c:1, s:1, p:[1, 1]}});
    assert.deepEqual(Gossip.albums(s, true).map(a => a.pages().length), [2]);
    assert.equal(Gossip.move(s, 0, {id:5, type:'done', t:0}), s, 'an empty sheet cannot be handed in');
}
function forgedTitles() {
    let prizes = 0;
    assert.throws(() => Titles.deal({names:NAMES.slice(0, 9), config:Titles.start('en'), seed:1, id:1}));
    for (let seed = 0; seed < 300; seed++) {
        const config = {...Titles.start(seed % 2 ? 'de' : 'en'), rounds:1 + seed % 2}, albums = new Map();
        const {s, n} = playAlone(Titles, config, seed, {wild:seed % 3 > 0, look:s => {
            for (const a of Titles.albums(s)) albums.set(a.n, a);
            if (['title', 'vote', 'show'].includes(s.phase)) for (let i = 0; i < s.names.length; i++) {
                const v = Titles.view(s, i), last = s.phase === 'show' && s.k === s.order.length - 1, w = s.wall[s.r];
                assert.equal(v.title, i === w.by || last || s.phase !== 'title' && s.hits.includes(i) ? w.title : undefined, 'the title is out');
                if (!last) assert.ok(!('gains' in v) && !('best' in v) && !JSON.stringify(v).includes('"truth":true'));
                if (s.phase === 'vote') assert.ok(v.options.length >= 4 && new Set(v.options.map(Scribble.fold)).size === v.options.length, 'too few titles, or the same twice');
                assert.deepEqual(Titles.pictures(s, i).map(p => p.key), [w.pic]);
            }
            if (s.phase === 'draw') for (let i = 0; i < s.names.length; i++) assert.equal(JSON.stringify(Titles.view(s, i)).split(s.sentences[s.round * s.names.length + i]).length, 2);
        }});
        if (seed % 3 === 0) assert.equal(albums.size, n * config.rounds);
        assert.ok(s.scores.every(x => x >= 0 && x % 50 === 0));
        const prize = Titles.view(s, 0).best; if (prize) prizes++;
        assert.ok(!prize || prize.caught >= 2 && prize.by.length && s.names[prize.by[0]]);
    }
    assert.ok(prizes > 50, 'no forgery of the evening');
    // Who gets what.
    const names = NAMES.slice(0, 4), id = 9;
    let s = Titles.deal({names, config:{...Titles.start('en'), secs:120}, seed:11, id, now:0}).state;
    for (let i = 0; i < 4; i++) { s = Titles.inkMove(s, i, {key:`9.1.${i}`, n:0, op:{c:1, s:1, p:[i, i]}}); s = Titles.move(s, i, {id, type:'done', t:1}); }
    s = Titles.tick(s, 1000, NOBODY);
    assert.equal(s.phase, 'title');
    const a = s.wall[0].by, [x, y, z] = [0, 1, 2, 3].filter(i => i !== a), truth = s.wall[0].title;
    assert.equal(Titles.move(s, a, {id, type:'done', t:2, text:'mine'}), s, 'the artist forges nothing');
    for (const [i, text] of [[x, 'A wet dog'], [y, 'the wet dog!'], [z, truth.toUpperCase()]]) s = Titles.move(s, i, {id, type:'done', t:2, text});
    s = Titles.tick(s, 2000, NOBODY);
    assert.deepEqual([s.phase, s.hits, Titles.voters(s).sort()], ['vote', [z], [x, y].sort()]);
    const dog = s.options.findIndex(o => o.by.length), right = s.options.findIndex(o => o.truth), vote = (i, n) => s = Titles.move(s, i, {id, type:'vote', t:3, n}, 3000);
    assert.deepEqual(s.options[dog].by.sort(), [x, y].sort(), 'the same idea twice is one title');
    const same = s; vote(x, dog); vote(z, right); vote(a, right); assert.equal(s, same);
    vote(x, right); vote(y, s.options.findIndex((o, n) => n !== dog && n !== right));
    s = Titles.tick(s, 4000, NOBODY);
    assert.equal(s.order.length, 2); assert.equal(s.k, 0); assert.deepEqual(s.scores, [0, 0, 0, 0]);
    s = Titles.tick(s, 9000, NOBODY);
    assert.deepEqual([s.scores[x], s.scores[y], s.scores[z], s.scores[a]], [100, 0, 100, 100]);
    assert.ok(Titles.albums(s)[0].notes.length === 3 && Titles.albums(s)[0].notes.some(n => n.tag.includes('house, fooled 1')));
}
function exquisiteCorpse() {
    // Only what lies under the fold crosses over, and it lands at the top.
    const through = [{c:1, s:1, p:[100, 100, 100, 1000]}, {c:2, s:1, p:[300, 100, 300, 900]}, {c:3, s:1, p:[500, 900, 500, 980, 600, 980, 600, 900, 700, 960]}, {c:4, f:[10, 990]}];
    assert.deepEqual(Corpse.crossing(through), [{c:1, s:1, p:[100, 0, 100, 60]}, {c:3, s:1, p:[500, 0, 500, 40, 600, 40, 600, 0]}, {c:3, s:1, p:[667, 0, 700, 20]}]);
    assert.deepEqual(Corpse.crossing([...through, {x:1}]), []);
    for (const part of Corpse.HOUSE) assert.ok(Ink.picture(part));
    assert.ok(Corpse.crossing(Corpse.HOUSE[0]).length && Corpse.crossing(Corpse.HOUSE[1]).length, 'the parts of the house hang together');
    assert.equal(Corpse.christen(['Tobias', 'Jan', 'Lisa']), 'Tobasa');
    for (const odd of [['A', 'B', 'C'], ['🍺🍺', '…', '!!'], ['Jörg', 'Zoë', 'Übel']]) assert.ok(Corpse.christen(odd).length);
    for (let seed = 0; seed < 300; seed++) {
        const config = {secs:[60, 120, 180][seed % 3]}, albums = new Map(), wild = seed % 3 > 0;
        const {s, n} = playAlone(Corpse, config, seed, {wild, look:(s, {marks}) => {
            for (const a of Corpse.albums(s)) albums.set(a.n, a);
            if (s.phase === 'draw') for (let i = 0; i < s.names.length; i++) {
                assert.equal(Corpse.pictures(s, i).length, 0);
                for (const o of Corpse.view(s, i).job.under) assert.ok(o.p.every((v, k) => k % 2 === 0 || v <= 60), 'more than the fold is seen');
            }
        }});
        assert.equal(albums.size, s.figures.filter(f => f.some(p => p.by !== null)).length);
        for (const a of albums.values()) {
            const people = a.pages().map(p => p.by).filter(x => x !== null);
            assert.equal(a.pages().length, 3);
            // Two people share out the three parts: whoever drew the head draws the legs, and never the body in between.
            if (n === 2) { const [x, y, z] = a.pages().map(p => p.by); assert.ok(x === null || x !== y); assert.ok(y === null || y !== z); } else assert.equal(new Set(people).size, people.length);
            if (!wild) { assert.equal(people.length, 3); assert.equal(a.pages()[1].ops.length, 2, 'the line goes on over the fold'); }
        }
    }
}
words(); fakeArtist(); nameThatScribble(); pubGossip(); forgedTitles(); exquisiteCorpse();
console.log('rules ok: words in 4 languages, 600 Fake Artist rounds, guesses, points, teams, over 900 rounds of the games where all work at once, drop-outs, who may know what');
if (wanted.includes('rules') && wanted.length === 1) process.exit(0);

/* ---------- Chromium ---------- */
const {openTable, robot} = await import('./scribble_inn_table.mjs');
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

await parts('two', () => part('two people: words together, figures in turns', async t => {
    const D = await sit(t, [['Ada', {width:1280, height:800, touch:false}], ['Bo', {}]]);
    await t.gather(D, '?game=pub-gossip');
    const lobby = d => d.ask(() => ({fit:Object.fromEntries([...document.querySelectorAll('#picker .frame')].map(b => [b.dataset.game, !b.classList.contains('unfit')])), bar:$('startbar').innerText, start:!!$('start') && !$('start').disabled}));
    for (const d of D) {
        const l = await lobby(d);
        assert.deepEqual(l.fit, {'fake-artist':false, 'name-that-scribble':true, 'pub-gossip':false, 'forged-titles':false, 'exquisite-corpse':true});
        assert.match(l.bar, /Pub Gossip needs 3 players: 1 more to go/); assert.ok(!l.start);
    }
    await choose(D[0], 'name-that-scribble');
    await settings(D[0], 'name-that-scribble', {custom:true, words:SECRET, rounds:1, hints:false});
    assert.match((await lobby(D[0])).bar, /A round for 2: 4 drawings/);
    await D[0].tap('#start');
    for (let k = 0; k < 4; k++) {
        if (k === 2) {
            // One word they do not get; and the one who guesses reloads on the way.
            await D[0].until(() => table.round.view.t === 2 && table.round.view.phase === 'pick');
            const a = byName(D, (await seatNames(D))[(await secretState(D[0])).drawer]), b = D.find(d => d !== a);
            await a.tap('.words .btn'); await a.until(() => table.round.view.phase === 'draw');
            await reload(b); await b.until(() => table?.round?.view.phase === 'draw' && $('guess') && document.querySelector('.tally .hit,.tally .quick'));
            // The host's device runs the round and has to know; a guest's must not.
            if (b !== D[0]) await nowhere(b, [(await secretState(D[0])).word], 'while guessing');
            await next(D);
        } else await scribbleTurn(D, k);
        for (const d of D) await d.until(k => table.round.view.phase === 'show' && table.round.view.t === k && document.querySelectorAll('.tally li').length === 4, k);
        await next(D);
    }
    for (const d of D) { await d.until(() => at.startsWith('curtain.')); assert.match(await d.ask(() => document.body.innerText), /3 of 4 words!/); }
    await sameGallery(D, 3);
    await D[0].tap('[data-k=lobby]'); await Promise.all(D.map(d => d.until(() => at === 'lobby')));
    await choose(D[0], 'exquisite-corpse'); await D[0].tap('#start');
    for (const d of D) await d.ask(robot, {seed:D.indexOf(d) + 1, skill:2, pace:120});
    for (const d of D) { await d.until(() => at.startsWith('curtain.'), null, 90000); assert.deepEqual(await d.ask(() => { __bot.stop(); return __bot.errors; }), []); }
    const figures = (await sameGallery(D, 5)).filter(x => x.kind === 'stack');
    assert.equal(figures.length, 2);
    for (const f of figures) { const [x, y, z] = f.pages.map(p => p.by.name); assert.ok(x === z && x !== y && f.by.length === 2); }
}));

await parts('crowd', () => part('a full house of twelve', async t => {
    const D = await sit(t, NAMES.map((n, i) => [n, i ? i % 3 ? {width:360, height:640} : {width:844, height:390} : {width:1280, height:800, touch:false}]));
    const code = await t.gather(D, '?game=exquisite-corpse');
    assert.equal(await D[11].ask(() => new Set(table.seats.map(s => s.hue)).size), 12);
    const late = await t.device('Max', {});
    await late.open('?room=' + code); await late.page.fill('#nickname', 'Max'); await late.tap('#join');
    await late.until(() => document.body.innerText.includes('The room is full: 12 players are in.')); await late.close();
    assert.deepEqual(await D[5].ask(() => [...document.querySelectorAll('#picker .unfit')].map(b => b.dataset.game + ' ' + b.querySelector('.fit').textContent)), ['fake-artist Up to 10 players', 'forged-titles Up to 8 players']);
    await D[0].tap('#start');
    for (const [i, d] of D.entries()) await d.ask(robot, {seed:i + 1, skill:1, pace:250, next:false});
    await D[0].until(() => table.round.view.phase === 'show', null, 90000);
    // A reload of the host in the middle, with more than ten at the table.
    await reload(D[0]); await D[0].until(() => table?.round?.view.phase === 'show' && table.seats.filter(s => s.here).length === 12, null, 60000);
    while (!await D[0].ask(() => table.round.over)) { await next(D); await D[0].page.waitForTimeout(60); }
    assert.equal((await sameGallery(D, 12)).filter(x => x.by.length === 3).length, 12);
    for (const d of D) assert.deepEqual(await d.ask(() => __wire && window.__bot ? (__bot.stop(), __bot.errors) : []), []);
    await D[0].tap('[data-k=lobby]'); await choose(D[0], 'name-that-scribble'); await settings(D[0], 'name-that-scribble', {custom:true, words:SECRET, rounds:1});
    await D[0].tap('#start'); await scribbleTurn(D, 0);
    for (const d of D) {
        await d.until(() => table.round.view.phase === 'show');
        const out = await d.ask(() => [...document.querySelectorAll('.people li')].filter(e => { const b = e.getBoundingClientRect(); return b.left < -1 || b.right > innerWidth + 1 || b.top < 0 || b.bottom > innerHeight + 1; }).length);
        assert.equal(out, 0, d.name + ' does not see everybody');
    }
}));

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

/* ---------- the games in which all work at once ---------- */
// A stroke as it travels and as it is stored, so that a drawing can be searched for like a word.
const stroke = ops => JSON.stringify(ops[0].p).slice(1, 60);
const working = (D, step) => Promise.all(D.map(d => d.until(t => table?.round?.view.t === t && table.round.view.job && !table.round.view.job.done && $('done'), step, 30000)));
const line = (seat, step) => [[200 + seat * 31 + step * 7, 150], [333 + seat * 47, 520 + step * 13], [600 + seat * 17 + step * 3, 990]];
async function drawJob(d, step) {
    const seat = await d.ask(() => table.round.me);
    await d.until(() => frame?.sheet?.send);
    await d.draw(line(seat, step));
}
// What a seat may have heard of so far, by the rules of the game, told apart from everything that is in the host's head.
function allowed(heard, i, add) { for (const x of add) (heard[i] ||= new Set()).add(x); return heard[i]; }
const turnPages = async (D, done) => { for (let k = 0; k < 60 && !await D[0].ask(done); k++) { await next(D); await D[0].page.waitForTimeout(60); } assert.ok(await D[0].ask(done), 'the pages do not end'); };
const meetAgain = async (D, n) => {
    const all = await sameGallery(D, n);
    await Promise.all(D.map(reload));
    assert.deepEqual(await sameGallery(D, n), all, 'another gallery after a reload');
    return all;
};

await parts('gossip', () => part('Pub Gossip with somebody leaving, somebody late and a host who reloads', async t => {
    const D = await sit(t), code = await t.gather(D, '?game=pub-gossip'), eli = await t.device('Eli', {width:390, height:700}), heard = [];
    await settings(D[0], 'pub-gossip', {from:'own', secs:0});
    await D[0].tap('#start');
    // Nobody but the host has anything of a story that is not on their own table.
    const quiet = async when => {
        const s = await secretState(D[0]), all = [...s.chains.flatMap(c => c.map(p => p.text || p.pic && s.pics[p.pic]?.length && stroke(s.pics[p.pic]))), ...s.jobs.map(j => j?.text), ...Object.values(s.pics).filter(o => o.length).map(stroke)].filter(Boolean);
        for (let i = 1; i < s.names.length; i++) {
            const d = byName(D, s.names[i]), c = s.jobs[i]?.c ?? null, last = c === null ? null : s.chains[c].at(-1), own = s.chains.flatMap(c => c.filter(p => p.by === i));
            const may = allowed(heard, i, [s.jobs[i]?.text, s.pics[`${s.id}.${s.t}.${i}`]?.length && stroke(s.pics[`${s.id}.${s.t}.${i}`]), ...[last, ...own].filter(Boolean).map(p => p.text || s.pics[p.pic]?.length && stroke(s.pics[p.pic]))]);
            if (!d.page.isClosed()) await nowhere(d, all.filter(x => !may.has(x)), when);
        }
        return all;
    };
    await working(D, 0);
    for (const [i, d] of D.entries()) { await d.page.fill('#line', SECRET[i]); if (i < 3) await d.tap('#done'); }
    await D[0].until(x => room.round.state.jobs[3].text === x, SECRET[3]);
    await quiet('while stories begin');
    // Changing one's mind, and the Enter key.
    await D[1].tap('#done'); await D[1].until(() => !$('line').readOnly); await D[1].page.fill('#line', SECRET[5]); await D[1].page.press('#line', 'Enter');
    await D[3].tap('#done');
    await working(D, 1);
    assert.ok((await D[0].ask(() => room.round.state.chains.map(c => c[0].text))).includes(SECRET[5]));
    for (const [i, d] of D.entries()) { const want = (await secretState(D[0])).chains[(await secretState(D[0])).jobs[i].c].at(-1).text; assert.equal(await d.page.locator('.brief p').innerText(), want); }
    for (const d of D) await drawJob(d, 1);
    await D[0].until(() => Object.values(room.round.state.pics).filter(o => o.length).length === 4);
    const secrets = await quiet('while all are drawing');
    // Late: no word, no line, until the stories are read.
    await eli.open('?room=' + code); await eli.page.fill('#nickname', 'Eli'); await eli.tap('#join');
    await eli.until(() => at === 'lobby' && $('notice').textContent.includes('next round'));
    await nowhere(eli, secrets, 'in the lobby');
    // A guest reloads, then the host: every sheet is there again, the one just handed in, too.
    await reload(D[2]); await D[2].until(() => frame?.sheet?.ops.length === 1 && frame.sheet.send, null, 30000);
    await D[1].tap('#done');
    await D[0].until(() => room.round.state.jobs[1].done);
    const before = await secretState(D[0]);
    await reload(D[0]);
    await D[0].until(() => at.startsWith('gossip') && table.seats.every(s => s.here) && frame?.sheet?.send, null, 60000);
    const after = await secretState(D[0]);
    for (const k of ['id', 't', 'chains', 'pics', 'jobs']) assert.deepEqual(after[k], before[k], k + ' is lost with the reload');
    await Promise.all(D.map(d => d.until(() => $('lost').hidden && frame?.sheet?.ops.length === 1)));
    // Dee has drawn, did not hand in, and is gone. Nobody waits, and the drawing goes on its way.
    await D[3].page.close();
    await D[0].until(() => !table.seats[3].here, null, 30000); await longGone(D[0], 'Dee', 60000);
    await D[0].tap('#done'); await D[2].tap('#done');
    const three = D.slice(0, 3);
    await working(three, 2);
    await quiet('while they describe');
    for (const [i, d] of three.entries()) { assert.ok(await d.ask(() => frame.sheet.ops.length === 1), 'nothing to describe'); await d.page.fill('#line', SECRET[6 + i]); await d.tap('#done'); }
    await working(three, 3);
    // The story that was with Dee lacks a step, so its last page is a drawing and is described, not drawn.
    let drew = 4;
    for (const [i, d] of three.entries()) { if (await d.ask(() => table.round.view.job.kind === 'draw')) { drew++; await drawJob(d, 3); } else await d.page.fill('#line', SECRET[9 + i]); }
    await D[0].until(() => room.round.state.jobs.every((j, i) => i === 3 || j.text || room.round.state.pics[`${room.round.state.id}.3.${i}`]?.length));
    await quiet('before the reading');
    for (const d of three) await d.tap('#done');
    await Promise.all(three.map(d => d.until(() => table.round.view.phase === 'show')));
    for (const d of three) assert.equal((await d.gallery()).length, 0, 'an album hangs before it is read');
    // Dee comes back while they read.
    await D[3].open('?room=' + code); await D[3].tap('#resume'); await D[3].until(() => at.startsWith('book.'), null, 30000);
    const shown = await D[1].ask(() => table.round.view.pages.length);
    const lead = D[await D[0].ask(() => table.round.view.lead)];
    await lead.tap('#next'); await D[1].until(n => table.round.view.pages.length === n + 1, shown);
    const first = (await secretState(D[0])).chains[0].map(p => p.text).filter(Boolean);
    await nowhere(D[1], SECRET.filter(w => (w !== SECRET[1]) && !first.includes(w) && !heard[1].has(w)), 'while the first story is read');
    await turnPages(D, () => table.round.over);
    await Promise.all(D.map(d => d.until(() => at.startsWith('curtain'))));
    const five = [...D, eli], all = await sameGallery(five, 4);
    assert.ok(all.every(m => m.kind === 'chain' && m.game === 'pub-gossip' && m.pages.length >= 3));
    assert.equal(all.flatMap(m => m.pages).filter(p => p.ops).length, drew);
    await D[0].tap('[data-k=lobby]');
    await Promise.all(five.map(d => d.until(() => at === 'lobby')));
    // Another game at the same table, now with five, and cut short: what was on the sheets is kept.
    await choose(D[0], 'exquisite-corpse'); await settings(D[0], 'exquisite-corpse', {secs:0}); await D[0].tap('#start');
    await working(five, 0);
    for (const d of five) await drawJob(d, 0);
    await D[0].until(() => Object.values(room.round.state.pics).filter(o => o.length).length === 5);
    await D[0].tap('#menu'); await D[0].page.getByText('back to the lobby').click();
    assert.equal((await meetAgain(five, 9)).filter(m => m.cut).length, 5);
}));

await parts('titles', () => part('Forged Titles with points, a reload and somebody leaving', async t => {
    const D = await sit(t), code = await t.gather(D, '?game=forged-titles'), TITLES = Array.from({length:30}, (_, i) => `Ein ${SECRET[i % 12]} Nummer ${i} lacht`);
    await settings(D[0], 'forged-titles', {custom:true, words:TITLES, secs:120, rounds:1});
    await D[0].tap('#start');
    await working(D, 1);
    let s = await secretState(D[0]);
    const known = D.map((_, i) => new Set([s.sentences[i]]));
    for (const [i, d] of D.entries()) { assert.equal(await d.page.locator('.brief p').innerText(), s.sentences[i]); if (i) await nowhere(d, TITLES.filter(x => !known[i].has(x)), 'while drawing'); }
    for (const d of D) await drawJob(d, 1);
    await D[0].until(() => Object.values(room.round.state.pics).filter(o => o.length).length === 4);
    const drawings = Object.entries((await secretState(D[0])).pics).map(([k, ops]) => [+k.split('.')[2], stroke(ops)]);
    for (const [i, d] of D.entries()) if (i) await nowhere(d, drawings.filter(x => x[0] !== i).map(x => x[1]), 'while drawing');
    await fitsEverywhere(D[1], ['#done', '#box button']);
    for (const d of D) await d.tap('#done');
    let scores = [0, 0, 0, 0];
    for (let r = 0; r < 4; r++) {
        await Promise.all(D.filter(d => !d.page.isClosed()).map(d => d.until(r => table?.round?.view.phase === 'title' && table.round.view.r === r, r, 30000)));
        s = await secretState(D[0]);
        const a = s.wall[r].by, truth = s.wall[r].title, others = D.map((_, i) => i).filter(i => i !== a && !D[i].page.isClosed()), coming = s.wall.slice(r + 1).map(w => w.by);
        for (const i of others) if (i) await nowhere(D[i], [truth, ...drawings.filter(x => coming.includes(x[0]) && x[0] !== i).map(x => x[1])], 'while titles are forged');
        if (r === 1) {
            // A half-written title outlives a reload of the host and of its writer.
            const w = others.find(i => i);
            await D[w].page.fill('#line', 'Halb fertig');
            await D[0].until(w => room.round.state.jobs[w]?.text === 'Halb fertig', w);
            await Promise.all([reload(D[0]), reload(D[w])]);
            await D[w].until(() => $('lost').hidden && $('line')?.value === 'Halb fertig' && frame.sheet.ops.length === 1, null, 60000);
            await Promise.all(D.map(d => d.until(() => $('lost').hidden && table.round.view.phase === 'title')));
        }
        if (r === 2 && a !== 3) {
            await D[3].page.close(); await D[0].until(() => !table.seats[3].here, null, 30000); await longGone(D[0], 'Dee', 60000);
            others.splice(others.indexOf(3), 1);
        }
        for (const i of others) assert.equal(await D[i].ask(() => frame.sheet.ops.length), 1, 'no picture to forge a title for');
        for (const i of others) { await D[i].page.fill('#line', `Falsch ${i} von ${r}`); await D[i].tap('#done'); }
        const here = D.filter(d => !d.page.isClosed());
        await Promise.all(here.map(d => d.until(() => table.round.view.phase === 'vote')));
        s = await secretState(D[0]);
        const right = s.options.findIndex(o => o.truth);
        for (const d of here.slice(1)) assert.ok(!await d.ask(() => JSON.stringify(table.round.view).includes('truth')), 'the truth is marked in the vote');
        // The first finds it, the others fall for the first one's.
        const forged = s.options.findIndex(o => o.by.includes(others[0]));
        for (const [k, i] of others.entries()) await D[i].tap(`.title[data-n="${k ? forged : right}"]`);
        await Promise.all(here.map(d => d.until(() => table.round.view.phase === 'show')));
        for (const d of here) assert.equal(await d.page.locator('.title.dud').count(), 0, 'the titles still to come are told apart');
        for (const d of here) assert.equal((await d.gallery()).length, r, 'the picture hangs before its title is out');
        await turnPages(D, () => !!table.round.view.shown?.at(-1).truth);
        scores[others[0]] += 100 + 50 * (others.length - 1); scores[a] += 50;
        assert.deepEqual(await D[0].ask(() => table.round.view.scores), scores);
        assert.equal(await D[0].page.locator('.title.true').count(), 1);
        await Promise.all(here.map(d => d.until(x => document.querySelector('.drop.truth b')?.textContent === x && Store.list().length, truth)));
        if (r === 3) await fitsEverywhere(D[1], ['#menu']);
        await next(D);
    }
    await D[0].until(() => at.startsWith('podium'));
    await D[3].open('?room=' + code); if (await D[3].page.locator('#resume').count()) await D[3].tap('#resume');
    const all = await meetAgain(D, 4);
    assert.ok(all.every(m => m.notes.length >= 3 && m.pages[0].ops.length === 1) && all.some(m => m.notes.some(n => /fooled/.test(n.tag))), 'the forgeries are not in the gallery');
}));

await parts('corpse', () => part('Exquisite Corpse: only the lines on the fold, and a part nobody drew', async t => {
    const D = await sit(t), code = await t.gather(D, '?game=exquisite-corpse');
    await settings(D[0], 'exquisite-corpse', {secs:120});
    await D[0].tap('#start');
    let gone = false;
    for (let step = 0; step < 3; step++) {
        const here = gone ? D.slice(0, 3) : D;
        await working(here, step);
        for (const d of here) {
            if (step) assert.ok((await d.ask(() => table.round.view.job.under.length)) >= 1, 'no line crosses the fold');
            await drawJob(d, step);
        }
        await D[0].until(([id, t, n]) => Object.entries(room.round.state.pics).filter(([k, o]) => k.startsWith(`${id}.${t}.`) && o.length).length === n, [(await secretState(D[0])).id, step, here.length]);
        const pics = Object.entries((await secretState(D[0])).pics).filter(([, o]) => o.length).map(([k, ops]) => [+k.split('.')[2], stroke(ops)]);
        for (const [i, d] of here.entries()) if (i) await nowhere(d, pics.filter(x => x[0] !== i).map(x => x[1]), 'while the paper is folded');
        if (step === 0) {
            // "Done" goes into a line that is dead already, which nobody has noticed: it is said again on the next one.
            await D[1].ask(() => { room.conn.send = () => {}; }); await D[1].tap('#done'); await D[0].page.waitForTimeout(300);
            assert.ok(!(await secretState(D[0])).jobs[1].done);
            await D[1].ask(() => room.conn.close()); await D[0].until(() => room.round.state.jobs[1].done, null, 30000);
            for (const d of [D[0], D[2], D[3]]) await d.tap('#done');
            continue;
        }
        if (step === 1) {
            await fitsEverywhere(D[1], ['#done', '#box button']);
            await reload(D[0]); await D[0].until(() => at.startsWith('corpse') && table.seats.every(s => s.here) && frame?.sheet?.send, null, 60000);
            await Promise.all(D.map(d => d.until(() => $('lost').hidden && frame?.sheet?.ops.length === 1)));
            // Cleared and left: the house draws this one.
            await D[3].tap('#undo, [data-do=undo]'); await D[0].until(() => room.round.state.pics[room.round.state.id + '.1.3'].length === 0);
            await D[3].page.close(); gone = true;
            await D[0].until(() => !table.seats[3].here, null, 30000); await longGone(D[0], 'Dee', 60000);
        }
        for (const d of D.slice(0, 3)) await d.tap('#done'); if (!gone) await D[3].tap('#done');
    }
    const three = D.slice(0, 3);
    await Promise.all(three.map(d => d.until(() => table.round.view.phase === 'show')));
    await D[3].open('?room=' + code); await D[3].tap('#resume'); await D[3].until(() => at.startsWith('unfold'), null, 30000);
    for (const d of D) assert.equal((await d.gallery()).filter(m => m).length, 0);
    await turnPages(D, () => table.round.view.k === 3);
    await Promise.all(D.map(d => d.until(() => document.querySelector('.drop.name b'))));
    await turnPages(D, () => table.round.over);
    const all = await meetAgain(D, 4);
    assert.ok(all.every(m => m.kind === 'stack' && m.pages.length === 3));
    assert.ok(all.flatMap(m => m.pages).filter(p => p.by === null).length >= 1, 'the house drew nothing');
    await D[0].until(() => at === 'lobby' || at.startsWith('curtain'), null, 30000);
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

// Writes down whatever a device shows or says to a screen reader, for as long as it is open. Words that are not the page's own (translate="no") are left out.
function listen() {
    const said = window.__said = new Set(), skip = 'script,style,svg,[hidden],[translate=no],related-pages,home-screen,dialog:not([open])';
    const look = el => {
        if (el.matches(skip)) return;
        for (const a of ['aria-label', 'placeholder', 'title']) if (el.getAttribute(a)) said.add(el.getAttribute(a));
        for (const n of el.childNodes) if (n.nodeType === 3) { if (n.data.trim()) said.add(n.data.trim()); } else if (n.nodeType === 1) { if (n.getAttribute('translate') === 'no' && n.getAttribute('placeholder')) said.add(n.getAttribute('placeholder')); look(n); }
    };
    setInterval(() => look(document.body), 90); look(document.body);
}
const ENGLISH = /\b(the|and|you|your|yours|are|of|with|for|it|to|this|that|from|who|what|draw|draws|drawing|drew|picture|pictures|guess|waiting|next|round|rounds|leave|close|settings|everybody|nobody|turn|title|titles|word|words|page|back|by|points|player|players|like|figure|stroke|strokes|left|got|done|save|share|best|copy|away|team is|room)\b/i;
const GERMAN = /[äöüß„]|\b(der|die|das|und|ist|sind|nicht|ein|eine|dein|deine|ihr|wir|auf|mit|von|noch|hat|Raum|Runde|Leute|Bild|Bilder)\b/;

await parts('colours', () => part('every colour there is, mixed by touch and by mouse', async t => {
    const D = [await t.device('Ada', {lang:'de-DE'}), await t.device('Bo', {touch:false, width:1366, height:768, lang:'de-DE'})], seen = {};
    await t.gather(D); await choose(D[0], 'name-that-scribble'); await D[0].tap('#start');
    const tool = d => d.ask(() => ({...frame.sheet.tool, open:!!document.querySelector('.mix'), own:Mixes.own - Ink.MIXED, last:Mixes.last.map(c => c - Ink.MIXED), n:frame.sheet.ops.length, op:frame.sheet.ops.at(-1)}));
    const pixel = (d, x, y) => d.ask(([x, y]) => [...frame.sheet.base.getContext('2d').getImageData(x * 1.25, y * 1.25, 1, 1).data].slice(0, 3), [x, y]);
    for (let k = 0; k < 2; k++) {
        await scribbleTurn(D, k, {during: async (d, [friend]) => {
            const touch = d === D[0], tap = async (sel, x, y) => { const b = await d.page.locator(sel).boundingBox(), at = [b.x + b.width * x, b.y + b.height * y]; await (touch ? d.page.touchscreen.tap(...at) : d.page.mouse.click(...at)); };
            seen[d.name] = true;
            // The panel hides neither the picture nor any part of itself, whatever the screen.
            const was = d.page.viewportSize();
            for (const [width, height] of [[740, 340], [667, 320], [320, 568], [360, 640], [390, 664], [768, 1024], [1440, 900]]) {
                await d.page.setViewportSize({width, height}); await d.page.waitForTimeout(150);
                await d.tap('[data-do=mix]');
                const bad = await d.ask(() => {
                    const m = document.querySelector('.mix').getBoundingClientRect(), s = $('sheet').getBoundingClientRect(), f = document.querySelector('.tones').getBoundingClientRect();
                    return [m.left < 0 || m.top < 0 || m.right > innerWidth || m.bottom > innerHeight ? 'sticks out' : '', Math.min(m.right, s.right) - Math.max(m.left, s.left) > 1 && Math.min(m.bottom, s.bottom) - Math.max(m.top, s.top) > 1 ? 'hides the picture' : '', f.height < 60 ? 'too flat: ' + f.height : '',
                        ...[...document.querySelectorAll('.mix button')].map(b => { const r = b.getBoundingClientRect(); return r.width < 27 || r.height < 34 ? 'a small button: ' + r.width + ' x ' + r.height : ''; })].filter(Boolean);
                });
                assert.deepEqual(bad, [], `the colours at ${width} x ${height}`);
                await d.tap('.mix [data-do=shut]');
            }
            await d.page.setViewportSize(was); await d.page.waitForTimeout(150);
            // A grey is one tap away, and what is touched counts at once.
            await d.tap('.colors [data-c="11"]'); await d.tap('[data-do=mix]');
            await tap('.tones', .004, .5); let now = await tool(d);
            assert.ok(now.open && now.c >= 1 << 24 && new Set([now.own >> 16, now.own >> 8 & 255, now.own & 255]).size === 1, 'the left edge is not grey: ' + now.own.toString(16));
            await tap('.hue', .8, .5); now = await tool(d); assert.ok((now.own & 255) > (now.own >> 8 & 255) + 60, 'the hue does nothing on a grey');
            await tap('.tones', .996, .004); now = await tool(d); assert.ok([now.own >> 16, now.own >> 8 & 255, now.own & 255].includes(255) && [now.own >> 16, now.own >> 8 & 255, now.own & 255].includes(0), 'no full colour in the corner');
            await d.tap('.colors [data-c="11"]'); await d.tap('.shades .dot:nth-child(5)'); now = await tool(d);
            const dark = now.c, rgb = [now.own >> 16, now.own >> 8 & 255, now.own & 255]; assert.ok(now.open && rgb[0] < 0x8d && rgb[0] > 0x50);
            // The first touch of the sheet shuts the panel and is a stroke already.
            await d.tap('.colors [data-c="11"]'); await d.draw([[200, 500], [1000, 500], [1000, 900], [200, 900], [200, 500]]);
            assert.ok(!(await tool(d)).open);
            await d.tap('[data-k=fill]'); await d.draw([[600, 700], [600, 700]]);
            await d.tap('[data-k=fill]'); await d.tap('.own'); assert.equal((await tool(d)).c, dark); await d.draw([[600, 470], [600, 930]]);
            assert.deepEqual((await tool(d)).last[0], dark - (1 << 24));
            // Paint stops at a line that is only a little darker; poured the old way it runs over it, and old pictures keep that look.
            await d.tap('[data-k=fill]'); await d.tap('.colors [data-c="4"]'); await d.draw([[400, 700], [400, 700]]);
            await d.until(() => frame.sheet.ops.at(-1).f && !frame.sheet.behind);
            assert.deepEqual([await pixel(d, 300, 700), await pixel(d, 800, 700), await pixel(d, 600, 700)], [[248, 203, 52], [141, 138, 134], rgb]);
            const old = await d.ask(() => { const cv = picture([...frame.sheet.ops.slice(0, -1), {c:4, f:frame.sheet.ops.at(-1).f}]); return [...cv.getContext('2d').getImageData(1000, 875, 1, 1).data].slice(0, 3); });
            assert.deepEqual(old, [248, 203, 52], 'an old picture looks different now');
            // The pipette takes the colour that was chosen, also at the edge of a line, and the bucket stays in the hand.
            await d.tap('[data-do=mix]'); await d.tap('[data-do=pick]'); const n = (await tool(d)).n; await d.draw([[300, 200], [300, 850], [593, 850]]);
            now = await tool(d); assert.deepEqual([now.c, now.kind, now.n], [dark, 'fill', n]);
            // The friend has the same picture.
            await friend.until(n => frame?.sheet?.ops.length === n && !frame.sheet.behind, n); await friend.ask(() => { frame.sheet.load(frame.sheet.ops); });
            for (const p of [[300, 700], [800, 700], [600, 700]]) assert.deepEqual(await pixel(friend, ...p), await pixel(d, ...p));
            if (!touch) {
                await d.tap('[data-do=mix]'); await d.page.fill('.mix input', '#abc'); assert.equal((await tool(d)).own, 0xaabbcc);
                await d.page.fill('.mix input', 'nonsense'); assert.equal((await tool(d)).own, 0xaabbcc);
                await d.page.focus('.tones'); await d.page.keyboard.press('ArrowDown'); assert.ok(((await tool(d)).own & 255) < 0xcc);
                await d.page.keyboard.press('Escape'); assert.ok(!(await tool(d)).open && await d.ask(() => document.activeElement.dataset.do === 'mix'));
            }
        }});
        await next(D);
    }
    assert.deepEqual(seen, {Ada:true, Bo:true});
    assert.deepEqual(await D[0].ask(() => [...T.missing]), []);
    // The mixed colours are still there after a reload, and a damaged store does no harm.
    const last = await D[0].ask(() => Mixes.last.length); assert.ok(last > 0);
    await reload(D[0]); assert.equal(await D[0].ask(() => Mixes.last.length), last);
    await D[0].ask(() => localStorage.setItem('scribbleInn.mix', '{"own":"x","last":[1,null,"<b>"]}')); await reload(D[0]);
    assert.deepEqual(await D[0].ask(() => [paint(Mixes.own), Mixes.last]), ['#1fa79a', []]);
}));
const heard = async d => ({said:await d.ask(() => [...__said]), missing:await d.ask(() => [...T.missing])});
await parts('german', () => part('German beside English', async t => {
    // English is what everybody gets who does not have German first. A choice made by hand outlasts a reload, and the browser's language.
    for (const [lang, want] of [['en-US', 'en'], ['fr-FR', 'en'], ['nl-NL', 'en'], ['de-DE', 'de'], ['de-AT', 'de']]) {
        const d = await t.device('x' + lang, {lang}); await d.open();
        const look = () => d.ask(() => ({lang:document.documentElement.lang, h1:document.querySelector('h1').textContent, button:$('create').textContent, tongue:$('tongue').textContent, like:document.querySelector('[data-game=pub-gossip] .like').textContent, title:document.title, words:configFor('fake-artist').lang}));
        const en = {lang:'en', h1:'Multiplayer drawing games with friends: The Scribble Inn', button:'Open a room', tongue:'Deutsch', like:'Like Gartic Phone and Telestrations'}, de = {lang:'de', h1:'Zeichenspiele online mit Freunden: The Scribble Inn', button:'Raum öffnen', tongue:'English', like:'Wie Gartic Phone und Stille Post'};
        const title = 'Multiplayer Drawing Games to Play with Friends Online | The Scribble Inn', own = lang === 'fr-FR' ? 'fr' : want === 'de' ? 'de' : 'en';
        assert.deepEqual(await look(), {...(want === 'en' ? en : de), title, words:own}, lang);
        if (lang === 'nl-NL' || lang === 'de-AT') continue;
        await d.page.fill('#nickname', 'Zoe'); await d.page.fill('#code', 'ABC');
        await d.tap('#tongue');
        const other = want === 'en' ? de : en;
        assert.deepEqual(await look(), {...other, title, words:want === 'en' ? 'de' : 'en'}, lang + ' after the switch');
        assert.deepEqual(await d.ask(() => [$('nickname').value, $('code').value]), ['Zoe', 'ABC']);
        await reload(d); assert.equal((await look()).h1, other.h1);
        await d.tap('#tongue'); assert.equal((await look()).button, (want === 'en' ? en : de).button);
        await d.close();
    }
    // Two rooms at once, in each a German host or guest and an English one, through all five games.
    const quick = {'fake-artist':{limit:1}, 'name-that-scribble':{rounds:1, teams:false, custom:true, words:SECRET}, 'pub-gossip':{secs:60}, 'forged-titles':{rounds:1, secs:60}, 'exquisite-corpse':{secs:60}};
    const evening = async (people, games) => {
        const D = []; for (const [n, o] of people) { const d = await t.device(n, o); await d.context.addInitScript(`addEventListener('DOMContentLoaded',${listen})`); D.push(d); }
        const code = await t.gather(D), host = D[0], tongue = d => d.ask(() => Lang.now);
        const other = await t.device('Nil', {lang:'de-DE'}); await other.open('?room=' + code); await other.page.fill('#nickname', people[1][0]); await other.tap('#join');
        await other.until(name => $('problem')?.textContent === `Im Raum gibt es schon jemanden namens ${name}. Nimm einen anderen Namen.`, people[1][0]); await other.close();
        for (const id of games) {
            await choose(host, id);
            await host.tap('#settings'); await host.page.waitForTimeout(120); await host.ask(() => closeModal());
            for (const d of D) { await d.tap('#how'); await d.page.waitForTimeout(120); await d.ask(() => closeModal()); }
            await settings(host, id, quick[id]); await host.tap('#start');
            const typed = id === 'name-that-scribble';
            // The robots never guess a word, so this one is played: one is got at once, one runs into the host's "go on", one is got again.
            if (typed) for (let k = 0; k < 3; k++) {
                if (k === 1) { await host.until(() => table.round.view.t === 1 && table.round.view.phase === 'pick'); const a = byName(D, (await seatNames(D))[(await secretState(host)).drawer]); await a.tap('.words .btn'); await host.until(() => table.round.view.phase === 'draw'); await host.page.waitForTimeout(300); await next(D); }
                else await scribbleTurn(D, k);
                await host.until(() => table.round.view.phase === 'show'); await host.page.waitForTimeout(300); await next(D);
            } else for (const [i, d] of D.entries()) { await d.until(() => at !== 'lobby'); await d.ask(robot, {seed:i + 3, skill:1, pace:110}); }
            if (id === games[0]) for (const d of D) { await d.ask(() => tableMenu()); await d.page.waitForTimeout(150); }
            await host.until(() => table.round.over, null, 120000);
            for (const d of D) await d.until(() => table.round.over);
            await host.page.waitForTimeout(700);
            for (const d of D) assert.deepEqual(await d.ask(() => { window.__bot?.stop(); return window.__bot?.errors || []; }), []);
            await host.ask(() => toLobby('The host ended the round. Its pictures are in the gallery.'));
            await Promise.all(D.map(d => d.until(() => at === 'lobby'))); await host.page.waitForTimeout(150);
        }
        for (const d of D) { await d.tap('#toGallery'); await d.page.waitForTimeout(250); await d.tap('.hungup button'); await d.page.waitForTimeout(250); await d.tap('#vClose'); await d.tap('#back'); await d.until(() => at === 'lobby'); }
        // Changed in the middle of an evening, in the lobby: at once, and only here.
        const g = D[1], was = await tongue(g), before = await g.ask(() => $('picker').innerText);
        if (await g.page.isVisible('#tongue')) {
            const {missing} = await heard(g); assert.deepEqual(missing, []);
            const said = (await heard(g)).said;
            await g.tap('#tongue'); assert.notEqual(await tongue(g), was); assert.notEqual(await g.ask(() => $('picker').innerText), before);
            await g.tap('#tongue'); assert.equal(await g.ask(() => $('picker').innerText), before);
            await g.ask(said => { __said.clear(); said.forEach(x => __said.add(x)); }, said);
        }
        for (const d of D) {
            const {said, missing} = await heard(d), now = await tongue(d);
            assert.ok(said.length > 150, d.name + ' heard only ' + said.length);
            assert.deepEqual(missing, [], d.name + ' lacks German');
            assert.deepEqual(said.filter(x => (now === 'de' ? ENGLISH : GERMAN).test(x.replace(/The Scribble Inn|Skribbl\.io|QR code|QR-Code/g, ''))), [], `${d.name} plays in ${now}`);
            if (process.env.SAID) console.log(d.name, said.sort().join('\n'));
        }
        return D;
    };
    const wide = {width:1280, height:800, touch:false};
    const rooms = await Promise.all([
        evening([['Ada', {lang:'de-DE', ...wide}], ['Bo', {lang:'en-GB', ...wide}], ['Cal', {lang:'de-DE', width:360, height:640}]], ['fake-artist', 'name-that-scribble', 'exquisite-corpse']),
        evening([['Dee', {lang:'en-GB', ...wide}], ['Eli', {lang:'de-DE', ...wide}], ['Fay', {lang:'de-DE', width:360, height:640}]], ['pub-gossip', 'forged-titles'])]);
    // What goes into the gallery is the same for all, whatever they read it in.
    for (const D of rooms) assert.ok((await sameGallery(D, (await D[0].gallery()).length)).every(x => /^(Fake Artist|Name That Scribble|Exquisite Corpse|Pub Gossip|Forged Titles)$/.test(x.gameName)));
}));

// Nothing cut off, nothing over something else, in the longer of the two languages and with a long name, on every size of screen.
const cutOff = d => d.ask(() => {
    const out = [], seen = e => e.checkVisibility() && e.getBoundingClientRect().width, top = document.querySelector('dialog[open]') || document.body, name = e => (e.id || e.innerText || e.className).slice(0, 30);
    for (const b of top.querySelectorAll('.btn,.title,.suspect')) {
        if (!seen(b)) continue;
        const r = b.getBoundingClientRect();
        if (b.scrollWidth > b.clientWidth + 1 || [...b.querySelectorAll('svg,span')].some(x => { const q = x.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1; })) out.push('the button ' + name(b) + ' is too small for what it says');
    }
    for (const i of top.querySelectorAll('input[placeholder]')) if (seen(i)) {
        const s = getComputedStyle(i), c = document.createElement('canvas').getContext('2d'); c.font = s.font;
        if (c.measureText(i.placeholder).width > i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1) out.push(`“${i.placeholder}” does not fit into its field`);
    }
    const desk = $('desk'), people = desk?.querySelector('.people');
    if (people && seen(people) && !people.closest('.scroll') && people.getBoundingClientRect().bottom > desk.getBoundingClientRect().bottom + 1) out.push('the row of people is cut in half');
    const code = $('roomCode');
    if (code) {
        const line = document.createRange(); line.selectNodeContents(code);
        const r = line.getBoundingClientRect(), board = code.parentElement.getBoundingClientRect();
        if (Math.abs(r.left + r.right - board.left - board.right) > 24) out.push('the room code is not in the middle');
        if ($('invite').getBoundingClientRect().top < r.bottom - 8) out.push('the buttons lie on the room code');
    }
    if ($('start') && !$('start').disabled && innerHeight > 520 && $('start').getBoundingClientRect().bottom > innerHeight) out.push('the host has to look for the button that starts');
    const m = $('modal');
    if (m.open && m.querySelector('.secret,h2[translate]') && m.querySelector('.go').getBoundingClientRect().bottom > m.getBoundingClientRect().bottom) out.push('the button under the secret word is out of sight');
    const over = document.querySelector('.over');
    if (over && over.scrollHeight > over.clientHeight + 1) out.push('what lies on the sheet does not fit on it');
    return out;
});
await parts('looks', () => part('nothing is cut off, in German and on small screens', async t => {
    const SIZES = [[320, 568], [360, 640], [390, 780], [740, 340], [844, 390], [768, 1024], [1366, 768]];
    await Promise.all(['de-DE', 'en-GB'].map(async lang => {
        const d = await t.device('Ada ' + lang, {lang}); await d.open(); await d.ask(() => document.fonts.ready);
        await d.ask(() => {
            // One table after the other, as the host would send it.
            const people = n => ['Ada', 'Maximiliane', 'Cal', 'Christopher', 'Eli', 'Fay', 'Gio', 'Hal', 'Ivy', 'Jon'].slice(0, n).map((name, i) => ({name, hue:i, team:i % 2, here:true}));
            window.seat = (game, n, me) => {
                const seats = people(n);
                room = {host:!me, code:'WMWMWM', seats:seats.map(s => ({...s, token:'x', conn:{open:true, heard:Infinity, send() {}, close() {}}})), configs:{}, shelf:[], uid:'AAAAAAAA', ended:true, game};
                closeModal(); at = ''; frame = null; table = null;
                return {type:'sync', code:'WMWMWM', game, summary:'x', teams:false, wait:'', note:'', seats, seat:me, round:null};
            };
            window.stage = (id, n, me, go = s => s) => {
                const g = GAMES.get(id), m = seat(id, n, me), names = m.seats.map(s => s.name);
                const s = go(g.deal({names, teams:names.map((_, i) => i % 2), config:g.start(Lang.now), used:[], seed:7, id:random(), now:Date.now()}).state);
                receive({...m, round:{game:id, me, over:g.over(s), left:60000, span:80000, loud:true, trouble:'', players:m.seats, view:g.view(s, me, Date.now()), pics:g.pictures?.(s, me) || [], ink:g.ink?.(s, me) || null, inkKey:g.ink?.(s, me)?.key}});
            };
        });
        const scenes = {
            lobby:`receive(seat('fake-artist', 4, 0))`, guest:`receive(seat('name-that-scribble', 4, 1))`, alone:`receive({...seat('pub-gossip', 1, 0), wait:'Pub Gossip needs 3 players: 2 more to go.'})`,
            secret:`stage('fake-artist', 4, 1, s => ({...s, first:0, fake:2}))`, fake:`stage('fake-artist', 4, 2, s => ({...s, first:0, fake:2}))`,
            turn:`stage('fake-artist', 4, 1, s => ({...s, first:1}));closeModal()`, vote:`stage('fake-artist', 10, 1, s => ({...s, phase:'vote', marks:s.names.map((_, i) => ({i, lines:[[100, 90 + i * 80, 1100, 80 + i * 80]]}))}))`,
            pick:`stage('name-that-scribble', 4, 0, s => ({...s, drawer:0}))`, soon:`stage('name-that-scribble', 4, 1, s => ({...s, drawer:0}))`,
            guess:`stage('name-that-scribble', 4, 1, s => Scribble.move({...s, drawer:0}, 0, {id:s.id, t:0, type:'pick', n:0}, Date.now()))`,
            knows:`stage('name-that-scribble', 4, 1, s => ({...Scribble.move({...s, drawer:0}, 0, {id:s.id, t:0, type:'pick', n:0}, Date.now()), got:[1]}))`,
            write:`stage('pub-gossip', 4, 1)`, crowd:`stage('pub-gossip', 10, 1)`, head:`stage('exquisite-corpse', 4, 1)`, title:`stage('forged-titles', 4, 1)`
        };
        const bad = [];
        for (const [name, code] of Object.entries(scenes)) for (const [width, height] of SIZES) {
            await d.page.setViewportSize({width, height}); await d.ask(c => (0, eval)(c), code); await d.page.waitForTimeout(260);
            for (const what of await cutOff(d)) bad.push(`${name} at ${width} x ${height} in ${lang}: ${what}`);
            if (process.env.SHOTS) await d.page.screenshot({path:`${process.env.SHOTS}/${name}_${width}_${lang}.png`});
        }
        assert.deepEqual(bad, []);
    }));
}));

// The page of tomorrow beside the page of yesterday, and one person with two devices.
await parts('return', () => part('another device, another page: the seat stays', async t => {
    const D = await sit(t, [['Ada', {width:1280, height:800, touch:false}], ['Bo', {}], ['Cal', {}]]);
    await t.gather(D);
    const host = D[0], code = await host.ask(() => room.code), here = n => host.until(n => table.seats.filter(s => s.here).length === n && table.seats.length === 3, n);
    await settings(host, 'fake-artist', {custom:true, words:SECRET, secs:0});
    await startFake(D); await fakeTurn(D, 0);
    const s = await secretState(host), seat = s.names.indexOf('Cal');
    // While Cal sits there nobody else gets in by that name.
    const other = await t.device('Cal', {width:1000, height:700, touch:false}), come = async () => { await other.open('?room=' + code); await other.page.fill('#nickname', 'cal'); await other.tap('#join'); };
    await come(); await other.until(() => /already somebody called cal/.test($('problem')?.textContent)); await other.page.close();
    // The phone runs empty: the laptop takes the seat, in the middle of the round, and knows what the phone knew.
    await D[2].page.close(); await here(2); await come();
    await other.until(() => at.startsWith('fake') && table.round.me >= 0); await here(3);
    assert.deepEqual(await other.ask(() => [table.round.me, table.round.view.names.join(), table.round.view.clue || null]), [seat, s.names.join(), s.fake === seat ? null : s.word]);
    if (await other.ask(() => $('modal').open)) await other.tap('#modal .go');
    const now = [host, D[1], other]; await fakeTurn(now, 1); await fakeTurn(now, 2); await host.until(() => table.round.view.phase === 'vote');
    // Bo leaves, thinks better of it and has the same place again. The host's seat is nobody else's.
    await D[1].ask(() => leaveRoom()); await D[1].tap('#modal .go'); await D[1].until(() => !$('home').hidden);
    await host.until(() => table.seats.length === 2);
    await D[1].open('?room=' + code); await D[1].page.fill('#nickname', 'Ada'); await D[1].tap('#join'); await D[1].until(() => /already somebody called Ada/.test($('problem')?.textContent));
    await D[1].page.fill('#nickname', 'Bo'); await D[1].tap('#join'); await D[1].until(i => at.startsWith('fake') && table.round.me === i, s.names.indexOf('Bo'));
    if (await D[1].ask(() => $('modal').open)) await D[1].tap('#modal .go');
    await fakeVote(now);
}));
await parts('return', () => part('an older page beside a newer one', async t => {
    const of = (d, n) => d.context.route(/scribble_inn\.html/, route => route.fulfill({contentType:'text/html', body:page.replace('const EDITION=1;', `const EDITION=${n()};`)}));
    assert.ok(page.includes('const EDITION=1;') || /const EDITION=\d+;/.test(page));
    const edition = d => d.ask(() => EDITION);
    const [ada, bo, cal, dee] = await sit(t, [['Ada', {width:1280, height:800, touch:false}], ['Bo', {}], ['Cal', {}], ['Dee', {}]]);
    let fresh = 5; await of(ada, () => 5); await of(bo, () => bo.seen = bo.seen ? 5 : 3); await of(cal, () => 4); await of(dee, () => fresh + 1);
    await ada.open(); await ada.page.fill('#nickname', 'Ada'); await ada.tap('#create'); await ada.until(() => at === 'lobby');
    const code = await ada.ask(() => room.code), join = async d => { await d.open('?room=' + code); await d.page.fill('#nickname', d.name); await d.tap('#join'); };
    // Bo's tab is from yesterday. It loads the new page by itself and sits down again; Cal's browser only ever gets the old one, says so and plays.
    await join(bo); await bo.page.waitForEvent('load'); await bo.until(() => at === 'lobby', null, 40000); assert.equal(await edition(bo), 5);
    let loads = 0; await join(cal); cal.page.on('load', () => loads++);
    await cal.until(() => at === 'lobby' && !$('toast').hidden && /older version/.test($('toast').textContent), null, 40000); await cal.page.waitForTimeout(600); assert.ok(loads <= 1, 'the page loads itself over and over');
    assert.ok(await ada.ask(() => $('toast').hidden || !/newer version/.test($('toast').textContent)));
    // Dee's page is newer than the host's: the host is asked, and everybody is still there afterwards.
    await join(dee); await dee.until(() => at === 'lobby');
    await ada.until(() => !$('toast').hidden && /newer version/.test($('toast').textContent));
    await Promise.all([ada.page.waitForEvent('load'), ada.tap('#toast button')]);
    await ada.until(() => at === 'lobby' && table.seats.filter(s => s.here).length === 4, null, 60000);
}));
console.log('The Scribble Inn: all passed');
