// npm run test:fake_artist — the same DOM-free rules as the host and shared phone.
// Checks the information sent to each seat, turn and ballot validation, both routes
// to a win, deterministic deals and recovery. No PeerServer or browser needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const page = readFileSync(new URL('../games/fake_artist.html', import.meta.url), 'utf8');
const Rules = Function(page.split('<script id="rules">')[1].split('</script>')[0] + '\nreturn Rules;')();
const names = ['Ada','Bo','Cal','Dee','Eli','Fay','Gio','Hal'];
const lines = [[1,2,600,520],[3,4]];
assert.throws(() => Rules.deal(['Ada','ada','Eli'], 1));
assert.throws(() => Rules.deal(['A','B'], 1));
for (const bad of [[],[[]],[[0]],[[-1,0]],[[1,521]],[[601,2]],[[1.5,2]],[[null,1]],[[1,2],[3,4],[5,6]],[Array(1202).fill(0)]])
    assert.equal(Rules.validLines(bad), false);

for (let seed = 0; seed < 700; seed++) {
    const n = 3 + seed % 6, seats = names.slice(0,n);
    const shuffle = seed * 6133039;
    let s = Rules.deal(seats, shuffle, seed);
    const {id,fake,word} = s;
    assert.deepEqual(s, Rules.deal(seats,shuffle,id));
    assert.notEqual(word, Rules.deal(seats,shuffle,id,word).word);
    assert.equal(new Set(s.choices).size,4);
    for (let i=0; i<n; i++) {
        const v = Rules.view(s,i);
        assert.equal(v.clue, i===fake ? null : word);
        for (const k of ['word','choices','fake','votes','seed']) assert.ok(!(k in v));
        const artist = Rules.artist(s), m = {id,type:'draw',lines};
        assert.equal(Rules.move(s, (artist+1)%n, m), s);
        assert.equal(Rules.move(s, artist, {...m,id:id+1}), s);
        s = Rules.move(s, artist, m);
        assert.deepEqual(Rules.restore(s),s);
        assert.equal(Rules.move(s, artist,m),s);
    }
    assert.equal(s.phase,'vote');
    assert.equal(new Set(s.marks.map(m=>m.i)).size,n);
    assert.equal(Rules.restore({...s,word:'not a word'}),null);
    const ballot = target => ({id,type:'vote',target});
    let tie=s, miss=s;
    for (let i=0; i<n; i++) {
        assert.equal(Rules.move(s,i,ballot(i)),s);
        assert.equal(Rules.move(s,i,ballot(n)),s);
        tie = Rules.move(tie,i,ballot((i+1)%n));
        const other = (fake+1)%n;
        miss = Rules.move(miss,i,ballot(i===other ? fake : other));
        s = Rules.move(s,i,ballot(i===fake ? other : fake));
        assert.equal(Rules.move(s,i,ballot((i+1)%n)),s);
        assert.deepEqual(Rules.restore(s),s);
        const v = Rules.view(s,0);
        assert.ok(!('votes' in v || 'counts' in v || 'word' in v));
    }
    assert.equal(tie.phase,'end');
    assert.equal(Rules.view(tie,0).top.length,n);
    assert.equal(miss.phase,'end');
    assert.notEqual(Rules.view(miss,0).top[0],fake);
    assert.equal(s.phase,'guess');
    assert.ok(!('choices' in Rules.view(s,(fake+1)%n)));
    assert.ok(Rules.view(s,fake).choices.includes(word));
    const guess = {id,type:'guess',word};
    assert.equal(Rules.move(s,(fake+1)%n,guess),s);
    assert.equal(Rules.move(s,fake,{...guess,word:'no'}),s);
    for (const w of s.choices) {
        const result = Rules.move(s,fake,{...guess,word:w});
        assert.equal(result.phase,'end');
        assert.equal(Rules.view(result,0).guess,w);
        assert.equal(Rules.view(result,0).word,word);
        assert.equal(Rules.move(result,fake,guess),result);
        assert.deepEqual(Rules.restore(result),result);
    }
}
console.log('Fake Artist: 700 deals, 3–8 seats, privacy, invalid moves, votes, guesses and saves passed.');
