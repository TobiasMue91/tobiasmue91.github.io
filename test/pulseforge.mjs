// test/pulseforge.mjs - the rules Pulseforge stands on, checked in Node with no browser.
//
// games/pulseforge.html keeps its composer, chart builder, judging and scoring in one DOM-free block
// between the PF_CORE_BEGIN and PF_CORE_END markers. This suite runs that block as it ships and promises:
//   - a seed is a song: the same seed and style give the same song and the same chart, every time
//   - the four difficulties get strictly denser (easy < normal < hard <= insane), and use all four lanes
//   - a chart is playable: no note lands in a lane that is still held, no same-lane repeat faster than
//     the difficulty allows, every hold ends after it starts, the notes are sorted
//   - every chart note is a melody note (or, on insane, a chord partner), so hitting it plays the song
//   - every style composes, with a tempo inside its range and a length between 1 and 2.5 minutes
//   - judging windows and scoring: all-perfect is exactly 1,000,000 and SS; a miss lowers the grade
// Run: npm run test:pulseforge   (or: node test/pulseforge.mjs)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../games/pulseforge.html', import.meta.url), 'utf8');
const m = html.match(/\/\* PF_CORE_BEGIN[\s\S]*?PF_CORE_END \*\//);
if (!m) { console.error('core markers not found'); process.exit(1); }
const sandbox = { module: { exports: {} } }; sandbox.globalThis = sandbox;
vm.runInNewContext(m[0], sandbox);
const PF = sandbox.module.exports;

let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.error('FAIL', msg); } };

const SEEDS = ['umbra-229', 'a', 'hello world', 'pulseforge', 'zz', '12345', 'ember-777', 'Ünïcode ✓'];
for (const seed of SEEDS) for (const style of [null, ...PF.STYLE_IDS]) {
  const s1 = PF.compose(seed, style), s2 = PF.compose(seed, style);
  const tag = `${seed}/${style || 'any'}`;
  ok(JSON.stringify(s1.melody) === JSON.stringify(s2.melody) && s1.title === s2.title, `${tag}: deterministic song`);
  const st = PF.STYLES[s1.styleId];
  ok(s1.bpm >= st.bpm[0] && s1.bpm <= st.bpm[1], `${tag}: bpm ${s1.bpm} in range`);
  ok(s1.length > 60 && s1.length < 150, `${tag}: length ${s1.length.toFixed(1)}s`);
  const counts = [];
  for (const d of PF.DIFFS) {
    const c = PF.chart(s1, d), c2 = PF.chart(s2, d);
    ok(JSON.stringify(c) === JSON.stringify(c2), `${tag}/${d}: deterministic chart`);
    counts.push(c.length);
    const lanes = new Set(c.map(n => n.lane)); ok(lanes.size === 4, `${tag}/${d}: uses all four lanes`);
    const busy = [-9, -9, -9, -9], last = [-9, -9, -9, -9];
    for (let i = 0; i < c.length; i++) {
      const n = c[i];
      if (i) ok(c[i - 1].t <= n.t, `${tag}/${d}: sorted`);
      ok(n.lane >= 0 && n.lane < 4, `${tag}/${d}: lane in range`);
      ok(busy[n.lane] < n.t - 0.01, `${tag}/${d}: note ${i} lands in a held lane`);
      ok(n.t - last[n.lane] >= 0.11, `${tag}/${d}: jack too fast at ${n.t.toFixed(3)}`);
      if (n.hold) ok(n.end > n.t + 0.05, `${tag}/${d}: hold ends after it starts`);
      ok(n.chord ? d === 'insane' : s1.melody[n.mi] && s1.melody[n.mi].m === n.m, `${tag}/${d}: note ${i} is a melody note`);
      busy[n.lane] = n.hold ? n.end : n.t; last[n.lane] = n.t;
    }
  }
  ok(counts[0] < counts[1] && counts[1] < counts[2] && counts[2] <= counts[3], `${tag}: difficulty densities ${counts}`);
}
ok(PF.compose('one').title !== PF.compose('two').title || PF.compose('one').bpm !== PF.compose('two').bpm, 'different seeds differ');

// judging & scoring
ok(PF.judge(0) === 'perfect' && PF.judge(-PF.WIN.perfect) === 'perfect', 'perfect window');
ok(PF.judge(PF.WIN.perfect + 0.001) === 'great' && PF.judge(-PF.WIN.great) === 'great', 'great window');
ok(PF.judge(PF.WIN.good) === 'good' && PF.judge(PF.WIN.good + 0.001) === null, 'good window edge');
const z = { perfect: 0, great: 0, good: 0, miss: 0 };
ok(PF.score({ ...z, perfect: 300 }, 300) === 1e6 && PF.grade(1e6) === 'SS', 'all perfect is 1,000,000 SS');
ok(PF.score({ ...z, perfect: 299, miss: 1 }, 300) < 1e6, 'a miss costs score');
ok(PF.grade(PF.score({ ...z, perfect: 270, miss: 30 }, 300)) === 'A', 'ten percent misses is an A');
ok(PF.accuracy({ ...z }) === 100, 'accuracy of nothing is 100');
const song = PF.compose('umbra-229'), ch = PF.chart(song, 'hard');
ok(PF.judgementCount(ch) === ch.length + ch.filter(n => n.hold).length, 'holds count head and tail');

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
