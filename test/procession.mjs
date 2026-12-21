// Procession suite. Runs the DOM-free core block of games/procession.html in Node ("== core" to "== end core ==").
// The page's promises: nothing is ever shuffled (what you play comes back in the order you played it, what you hold
// follows), the signs never lie (each forecast move is the move that lands, to the point), the red hatching on your
// health is the damage you take, a run is the same for everyone with its seed, and a saved fight goes on as it was.
// Suites: line, signs, cards, foes, run, balance. `node test/procession.mjs [suite...]`
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'games', 'procession.html'), 'utf8');
const src = HTML.match(/\/\/ == core[^\n]*\n([\s\S]*?)\/\/ == end core ==/);
if (!src) { console.log('no core block'); process.exit(1); }
const C = new Function(src[1] + '\nreturn Core;')();
let fails = 0, passes = 0;
const check = (ok, msg) => { if (ok) passes++; else { fails++; console.log('  FAIL ' + msg); } };
const ks = a => a.map(c => c.k).join(), us = a => a.map(c => c.u).join();
const fight = (deck, foe = 'husk', o = {}) => { const r = C.newRun('t', o.winter || 1); r.deck = deck; r.foes[0] = foe; return C.start(r); };
const put = (b, ...hand) => { b.hand = hand.map(k => ({k, u: b.uid++})); return b; };

const suites = {
  line() {
    const deck = ['bells', 'defend', 'toxin', 'door', 'strike', 'rage', 'turtle', 'sting', 'expose', 'reinforce', 'fester', 'broom'];
    let b = fight(deck);
    check(ks(b.hand) === ks(deck.slice(0, 5).map(k => ({k}))), 'the first five are the first hand');
    C.play(b, 2); C.play(b, 0); // toxin, then bells
    check(ks(C.tail(b)) === 'rage,turtle,sting,expose,reinforce,fester,broom,toxin,bells', 'played cards join the back in the order played');
    C.endTurn(b);
    check(ks([...b.hand, ...b.line]) === 'rage,turtle,sting,expose,reinforce,fester,broom,toxin,bells,defend,door,strike', 'held cards follow behind, in hand order');
    // no card is ever lost or doubled, and what tail() shows is what is drawn, over long random play
    const R = C.rng('line');
    for (let g = 0; g < 60; g++) {
      const d = Array.from({length: 10 + R() * 8 | 0}, () => C.POOL[R() * C.POOL.length | 0]); b = fight(d, 'biter'); b.foe.hp = b.foe.max = 1e6; b.me.hp = b.me.max = 1e6;
      for (let t = 0; t < 12; t++) {
        for (let i = 0; i < 9; i++) if (b.hand.length) C.play(b, R() * b.hand.length | 0, R() * 5 | 0);
        const want = us([...C.tail(b), ...b.hand]); C.endTurn(b);
        const got = [...b.hand, ...b.line]; check(us(got) === want, 'the next line is exactly the one shown');
        check(got.length === d.length && new Set(got.map(c => c.u)).size === d.length, 'nobody lost, nobody twice');
        check(b.hand.length === Math.min(5, d.length), 'five walk in');
      }
    }
    b = put(fight(deck), 'encore'); C.play(b, 0); C.endTurn(b); check(b.hand[0].k === 'encore', 'Encore walks at the front');
    b = put(fight(deck), 'tuck'); const third = b.line[2].u; C.play(b, 0, 2); check(C.tail(b).findIndex(c => c.u === third) > 5, 'Step Back sends the chosen one back');
    b = put(fight(deck), 'pull'); const w = b.line[3].u; C.play(b, 0, 3); check(b.hand.some(c => c.u === w), 'Crook calls the chosen one');
    b = put(fight(deck), 'ice', 'strike'); C.play(b, 0); C.endTurn(b); check(![...b.hand, ...b.line].some(c => c.k === 'ice'), 'a melted Icicle is gone');
    b = put(fight(deck), 'cascade', 'foresight', 'strike', 'strike', 'strike', 'strike', 'strike', 'strike'); C.play(b, 0); C.play(b, 0); check(b.hand.length === 9 && b.line.length === 4, 'the hand holds nine at most and the rest stay in line');
  },
  signs() {
    const R = C.rng('signs');
    for (const id of Object.keys(C.FOES)) for (const winter of [1, 5]) {
      const b = fight(Array(12).fill('defend'), id, {winter}); b.foe.hp = 1e6; b.me.hp = b.me.max = 1e6;
      for (let t = 0; t < 12; t++) {
        if (R() < .5) put(b, 'corrode', 'defend', 'defend', 'reinforce'), C.play(b, 0), C.play(b, 0);
        const m = C.move(b), next = C.move(b, 1), inc = C.incoming(b), hp = b.me.hp, blk = b.me.block, ice = b.line.concat(b.hand, b.played).filter(c => c.k === 'ice').length;
        C.endTurn(b);
        check(hp - b.me.hp === inc, `${id}: the hatched damage is what lands (${inc} / ${hp - b.me.hp})`);
        check(inc === Math.max(0, (m.a || 0) * (m.x || 1) - blk), `${id}: the sign's number is the attack`);
        check(b.foe.block === (m.b || 0), `${id}: the sign's Block is gained`);
        check([...b.hand, ...b.line].filter(c => c.k === 'ice').length - ice === (m.i || 0), `${id}: the sign's Icicles arrive`);
        const now = C.move(b); check(JSON.stringify(now) === JSON.stringify(next), `${id}: next turn's sign held`);
      }
    }
  },
  cards() {
    const dealt = (k, f) => { const b = put(fight(Array(12).fill('defend'), 'husk'), k); b.foe.hp = b.foe.max = 500; b.energy = 9; f && f(b); const h = b.foe.hp; C.play(b, 0); return h - b.foe.hp; };
    check(dealt('strike') === 5 && dealt('strike', b => b.me.str = 3) === 8, 'Strength adds to a hit');
    check(dealt('strike', b => b.me.weak = 1) === 3 && dealt('strike', b => b.foe.vuln = 1) === 7, 'Weak takes a quarter, Vulnerable adds half');
    check(dealt('drum', b => b.me.str = 2) === 20, 'Strength counts on every hit');
    check(dealt('whirl') === 0 && dealt('whirl', b => b.me.str = 5) === 30, 'Rag Dance is six for each Strength');
    check(dealt('retribution', b => b.me.block = 20) === 24, 'The Ram hits for Block and four');
    check(dealt('confetti', b => b.count = 4) === 16, 'Confetti counts the cards before it');
    check(dealt('execute', b => b.foe.hp = 200) === 20 && dealt('execute') === 10, 'Headsman doubles below half');
    check(dealt('strike', b => b.foe.block = 3) === 2, 'Block soaks first');
    let b = put(fight(Array(12).fill('strike')), 'toxin', 'catalyst', 'virulence'); b.foe.hp = b.foe.max = 500; b.energy = 9; b.foe.block = 50; C.play(b, 0); C.play(b, 0); const h = b.foe.hp; C.endTurn(b);
    check(h - b.foe.hp === 10 && b.foe.poison === 9, 'Poison doubles, goes through Block and fades by one');
    put(b, 'virulence'); C.play(b, 0); const p = b.foe.poison; C.endTurn(b); C.endTurn(b); check(b.foe.poison === p, 'under Bindweed it no longer fades');
    b = put(fight(Array(12).fill('strike')), 'barricade'); b.me.block = 30; C.play(b, 0); C.endTurn(b); check(b.me.block === 39 - 11, 'Barricade carries Block over'); C.endTurn(b); check(b.me.block === 0, 'once');
    // the number printed on a card in a fight is the number it does
    for (const k of C.POOL) for (const st of [{}, {str: 3}, {weak: 1}, {block: 12, str: 2}]) {
      const b = put(fight(Array(12).fill('defend')), k); Object.assign(b.me, st); b.foe.vuln = st.str ? 1 : 0; b.foe.hp = b.foe.max = 900; b.energy = 9; b.count = 2;
      const t = C.CARDS[k].t(C.view(b)), n = [...t.matchAll(/\d+/g)].map(Number), h0 = b.foe.hp; C.play(b, 0); const d = h0 - b.foe.hp;
      if (d && /^Deal/.test(t)) { const v = /:/.test(t) && !['execute', 'retribution'].includes(k) ? n[n.length - 1] : n[0]; check(d === v * (/twice/.test(t) ? 2 : /four times/.test(t) ? 4 : 1), `${k}: "${t}" dealt ${d}`); }
    }
    b = fight(Array(12).fill('overhead')); b.energy = 2; check(!C.play(b, 0) && b.hand.length === 5, 'a card that costs too much stays in hand');
  },
  foes() {
    for (const [id, f] of Object.entries(C.FOES)) { check(f.m.some(m => m.a) && f.hp > 0, id + ' attacks'); check(HTML.includes(`\n${id}(){`), id + ' has a mask'); }
    for (const k of Object.keys(C.CARDS)) check(new RegExp(`\\n${k}:'<`).test(HTML), k + ' has a picture');
    check(C.POOL.length >= 36, 'at least as many cards to draft as the first version had');
  },
  run() {
    const a = C.newRun('basel', 1), b = C.newRun('basel', 1); check(JSON.stringify(a) === JSON.stringify(b), 'a seed is a run');
    check(new Set(Array.from({length: 30}, (_, i) => C.newRun('s' + i).foes.join())).size > 8, 'seeds differ');
    for (let i = 0; i < 40; i++) { const r = C.newRun('s' + i); check(r.foes.length === 9 && [2, 5, 8].every(j => C.FOES[r.foes[j]].boss) && r.foes.every((f, j) => C.FOES[f].a === (j / 3 | 0)), 'three acts, each with its boss last');
      for (r.fight = 0; r.fight < 8; r.fight++) { const o = C.offer(r); check(new Set(o).size === 3 && !o.includes('ice') && new Set(o.map(k => C.CARDS[k].s)).size > 1, 'three different recruits, never all of one kind'); } }
    const r = C.newRun('walk'); C.start(r);
    for (let f = 0; f < 9; f++) { check(r.phase === 'fight' && r.fight === f, 'fight ' + f); r.b.me.hp = 33; r.b.over = 1; C.settle(r);
      if (f === 8) { check(r.phase === 'won', 'nine and winter is gone'); break; }
      check(r.phase === 'offer', 'a recruit after every fight'); C.recruit(r, C.offer(r)[0], 3); check(r.deck[3] === C.offer({...r, fight: f})[0], 'the recruit stands where they were put');
      if (f % 3 === 2) { check(r.phase === 'rest' && r.hp === C.HP, 'a boss brings full health'); const n = r.deck.length; C.sendHome(r, 0); check(r.deck.length === n - 1, 'and one may go home'); } else check(r.b.me.hp === 33, 'health carries over inside an act'); }
    // a saved fight, read back, goes on exactly as the one that was never saved
    const s = C.newRun('save'); C.start(s); const t = JSON.parse(JSON.stringify(s));
    for (let i = 0; i < 6; i++) for (const x of [s, t]) { C.play(x.b, 0); C.play(x.b, 0); C.endTurn(x.b); }
    check(JSON.stringify(s) === JSON.stringify(t), 'a saved fight goes on as it was');
  },
  balance() { // coarse guard: blocking what is coming and hitting with the rest gets through act one, doing nothing does not
    const play = (seed, brain) => { const r = C.newRun(seed); C.start(r); for (let g = 0; g < 400 && r.fight < 3; g++) { if (r.phase === 'offer') { C.recruit(r, C.offer(r)[0]); continue; } if (r.phase === 'rest') return true; if (r.phase !== 'fight') return false;
      const b = r.b; if (brain) for (;;) { const left = C.incoming(b); let i = -1; b.hand.forEach((c, j) => { if (!C.canPlay(b, j)) return; const g = C.CARDS[c.k].s === 'guard' || c.k === 'defend', v = g ? (left >= 4 ? 6 : left > 0 ? 1 : 0) : 5; if (i < 0 || v > i[1]) i = [j, v]; }); if (i < 0 || b.over) break; C.play(b, i[0], 0); }
      if (!b.over) C.endTurn(b); if (b.over) C.settle(r); } return r.phase === 'rest'; };
    let ok = 0; const N = 60; for (let i = 0; i < N; i++) ok += play('b' + i, 1); check(ok / N > .7, `a simple player clears act one (${ok}/${N})`);
    let idle = 0; for (let i = 0; i < 10; i++) idle += play('b' + i, 0); check(!idle, 'standing still loses');
    console.log(`  a simple player clears act one ${ok} times in ${N}`);
  },
};
const pick = process.argv.slice(2);
for (const [n, f] of Object.entries(suites)) if (!pick.length || pick.includes(n)) { const p = passes, q = fails; f(); console.log(`${fails === q ? 'ok  ' : 'FAIL'} ${n} (${passes - p} checks)`); }
console.log(`${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
