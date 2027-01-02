#!/usr/bin/env node
// Test suite for games/cul_de_slash.html.
//
// The page keeps its rules (the street, the foes, the gear, the drawing, the pockets, the errands) between the marks CORE and /CORE with
// no DOM; this runs that part alone in Node. Everything in there leans on everything else: a foe that keeps a little more distance
// makes a weapon useless, a price that is one star too high leaves a player without the picture, a gate that stays shut ends the summer.
//
//   npm run test:slash                        # everything (about 40 seconds on four cores)
//   PAGE=/path/to/a/copy.html node test/cul_de_slash.mjs fight   # another version of the rules, to compare two figures
//   node test/cul_de_slash.mjs plan fight     # named suites only
//   node test/cul_de_slash.mjs pieces broom,boom   # only these pieces, with their figures
//
// Suites:
//   plan    - every piece, form, node and artefact says what it does, whom it answers and what it goes with; the four written builds can be
//             drawn; nothing is in all four; the whole picture costs what the summer pays.
//   fight   - skill pays: with the same sword a good player is at least twice as fast as one who only swings, against most foes, and nobody
//             fails for ever: whoever only swings gets rid of each group in the end as well.
//   rules   - each foe has its one rule: a bin is open from above and shut in front, a parried hose is stunned, a mower is soft behind,
//             a can struck in time flies back, the alarm calls others. The number over a foe is fixed by its kind (a captain has one more) and never
//             follows the player; the lesson's straw knight hurts nobody and pays once; the first drawn tricks do what their cards say.
//             Who stands out of sight waits about a second before it strikes, and nobody stands inside the trolleys.
//   pieces  - every piece beats some group of foes clearly faster than the same player without it (those within a hair are listed), and
//             none is that much better against everything.
//   save    - a summer packed in the middle of a fight comes back equal; junk and other versions are refused.
//   summer  - four players of different skill and build (test/cul_de_slash_bot.cjs) get from the front door to the ending, with the
//             whole picture drawn, and never go five minutes without anything new.
import {readFileSync} from 'fs';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {Worker, isMainThread, workerData, parentPort} from 'worker_threads';
import vm from 'vm';
import os from 'os';

const FILE = fileURLToPath(import.meta.url), page = readFileSync(process.env.PAGE || new URL('../games/cul_de_slash.html', import.meta.url), 'utf8');
const core = page.slice(page.indexOf('/* CORE */'), page.indexOf('/* /CORE */'));
const ctx = {Math, console}; vm.createContext(ctx);
vm.runInContext(core + ';this.X={Game,KIND,yawTo,wrap,hyp,WEAPONS,GEAR,NODES,ARTS,BUILDS,HILL,WHO,AREAS,areaAt,buildMap,height,SPEED,LEVEL,levelOf}', ctx);
const X = ctx.X, {Game, KIND, WEAPONS, GEAR, NODES, ARTS, BUILDS} = X, bots = createRequire(import.meta.url)('./cul_de_slash_bot.cjs');
const fight = bots.arena(X);

/* one piece against the same kit without it, over ten groups, in up to three kits */
const N = 4;
const GR=[['bin','bin','hose'],['hose','mower'],['mower','mower','bin'],['sprinkler','sprinkler'],['vending','hose'],['gnome','gnome','gnome','bin','bin'],['hoover','hose'],['mixer','bin'],['mixer','mixer'],['vending','vending']];
const pre=n=>{const l=[];for(let k=NODES[n].after;k;k=NODES[k].after)l.unshift(k);return l};
const put=(kit,it)=>{const k={w:[...(kit.w||['sword'])],off:kit.off,head:kit.head,cloak:kit.cloak,f:{...kit.f},nodes:[...(kit.nodes||[])],arts:[...(kit.arts||[])]};const [a,f]=it.split('.');if(f){k.f[a]=f;if(WEAPONS[a])k.w=[a];else k[GEAR[a].slot]=a}else if(WEAPONS[a])k.w=[a];else if(GEAR[a])k[GEAR[a].slot]=a;else if(NODES[a]){for(const p of pre(a))if(!k.nodes.includes(p))k.nodes.push(p);k.nodes=k.nodes.filter(n=>n!==NODES[a].x);if(!k.nodes.includes(a))k.nodes.push(a)}else{if(!k.arts.includes(a))k.arts=[...k.arts.slice(0,2),a]}return k};
const without=(kit,it)=>{const k=JSON.parse(JSON.stringify(kit));const [a,f]=it.split('.');if(f){delete k.f[a]}else if(WEAPONS[a])k.w=['sword'];else if(GEAR[a])k[GEAR[a].slot]=null;else if(NODES[a])k.nodes=k.nodes.filter(n=>n!==a);else k.arts=k.arts.filter(n=>n!==a);return k};
const all=[...Object.keys(WEAPONS).slice(1),...Object.keys(GEAR),...[...Object.keys(WEAPONS),...Object.keys(GEAR)].flatMap(k=>[k+'.a',k+'.b']),...Object.keys(NODES),...Object.keys(ARTS)];
/* what keeps you upright is measured with a newcomer, who needs it */
const DEF='breath wall lid colander colander.a colander.b past firm cloth.b whistle umb edge rain rain.a towel shade shade.a gust patience lid.a'.split(' ');const TG=[['bin','bin','hose','mower'],['alarm','bin','bin'],['mower','mower','hose'],['vending','bin','mixer'],['gnome','gnome','gnome','hose','bin'],['sprinkler','hose','bin']];
const cost=(w,g,k)=>{let t=0;for(let s=1;s<=N;s++){const r=fight(w,g,s,k);t+=r.t+r.c.hurt*0.6||r.t}return t/N};

function measure(it) {
    const a = it.split('.')[0], row = WEAPONS[a] || GEAR[a] || NODES[a] || ARTS[a], partner = it.includes('.') ? row[it.split('.')[1]][3] : row.wth;
    const pl = ['sock'].includes(it) ? {w: ['sword', 'pin'], f: {}} : {f: {}}, bases = [['plain', pl], ['+' + partner, put(pl, partner)]];
    const B = Object.entries(BUILDS).find(([, b]) => [...b.w, b.off, b.head, b.cloak, ...b.nodes, ...b.arts].includes(a)); if (B && !it.includes('.')) bases.push([B[0], {...B[1], f: {...B[1].f}}]);
    const def = DEF.includes(it), who = def ? 'newcomer' : 'good'; let best = [9, ''], sum = 0, c = 0;
    for (const [n, b] of bases) { const on = put(b, it), off = without(on, it); for (const g of def ? TG : GR) { const r = cost(who, g, on) / cost(who, g, off); sum += Math.log(r); c++; if (r < best[0]) best = [r, n + ' against ' + g.join('+')]; } }
    return {it, best: best[0], at: best[1], mean: Math.exp(sum / c)};
}

if (!isMainThread) {
    parentPort.on('message', job => {
        if (job.piece) parentPort.postMessage(measure(job.piece));
        else { const R = bots.summer(X)(job.who, job.seed, job.build, {cpu: 240000}), S = R.g.S; let gap = 0, last = 0; for (const [t] of R.log) { gap = Math.max(gap, t - last); last = t; } parentPort.postMessage({...job, end: !!S.end, min: R.min, gap, falls: S.falls, nodes: Object.keys(S.nodes).filter(k => S.nodes[k]).length, im: S.im}); }
    });
} else {
    const args = process.argv.slice(2), names = ['plan', 'fight', 'rules', 'pieces', 'save', 'summer'], want = args.filter(a => names.includes(a)), only = args.find(a => !names.includes(a)), run = s => !want.length || want.includes(s);
    let fails = 0; const ok = (c, m, d) => { console.log((c ? 'ok    ' : 'FAIL  ') + m + (d ? '  (' + d + ')' : '')); if (!c) fails++; };
    const pool = jobs => new Promise((done, bad) => { const out = [], n = Math.min(jobs.length, Math.max(1, Math.min(4, os.cpus().length))); let live = n; const q = [...jobs]; for (let i = 0; i < n; i++) { const w = new Worker(FILE, {workerData: 1}), next = () => { const j = q.shift(); if (j) w.postMessage(j); else { w.terminate(); if (!--live) done(out); } }; w.on('message', r => { out.push(r); next(); }); w.on('error', bad); next(); } });
    const put_ = (k, x, z, o) => { const g = new Game(3, true); g.bounds = [-20, 20, -20, 20]; g.p.x = 0; g.p.z = 2; g.p.yaw = 0; const f = g.add(k, x, z, o) || g.foes[g.foes.length - 1]; return {g, f}; };

    if (run('plan')) {
        const ids = new Set([WEAPONS, GEAR, NODES, ARTS].flatMap(o => Object.keys(o))), bad = [], need = (w, o, ks) => { for (const k of ks) if (!o[k]) bad.push(w + ' has no ' + k); if (!ids.has(o.wth)) bad.push(w + ' goes with nothing'); };
        for (const T of [WEAPONS, GEAR]) for (const k in T) { need(k, T[k], ['name', 'say', 'foe', 'wth']); for (const q of 'ab') { const f = T[k][q]; need(k + '.' + q, {name: f[0], say: f[1], foe: f[2], wth: f[3]}, ['name', 'say', 'foe', 'wth']); } }
        for (const k in NODES) need(k, NODES[k], ['name', 'say', 'foe', 'wth', 'c']); for (const k in ARTS) need(k, ARTS[k], ['name', 'story', 'say', 'price', 'foe', 'wth', 'from']);
        ok(!bad.length, ids.size + ' pieces, nodes and artefacts have every cell filled', bad.join(', '));
        ok(Object.keys(WEAPONS).length + Object.keys(GEAR).length <= 17 && Object.keys(NODES).length <= 40 && Object.keys(ARTS).length <= 12, 'within the ceilings: 17 pieces, 40 nodes, 12 artefacts');
        const use = {}, wrong = []; for (const b in BUILDS) { const B = BUILDS[b], n = new Set(B.nodes); for (const i of [...B.w, B.off, B.head, B.cloak, ...B.nodes, ...B.arts]) use[i] = (use[i] || 0) + 1; for (const k of B.nodes) { if (NODES[k].after && !n.has(NODES[k].after)) wrong.push(b + ' cannot reach ' + k); if (NODES[k].x && n.has(NODES[k].x)) wrong.push(b + ' takes both sides of ' + k); } }
        ok(!wrong.length, 'the four builds can be drawn', wrong.join(', ')); const all4 = Object.keys(use).filter(k => use[k] === 4); ok(!all4.length, 'nothing is in all four builds', all4.join(', '));
    }
    if (run('fight')) {
        /* one small thing alone falls to anybody; the question is what they ask together */
        /* who only swings decides nothing by chance, so twelve seeds are one and the same fight: twelve places to start from make it a sample */
        const G = [['bin', 'bin', 'hose'], ['alarm', 'bin', 'bin'], ['mixer', 'vending'], ['hoover', 'gnome', 'gnome', 'bin'], ['mower', 'bin'], ['mixer', 'bin', 'hose'], ['hose', 'mower', 'gnome']], q = [], stuck = [];
        for (const g of G) { const t = w => { let s = 0; for (let k = 1; k <= 12; k++) s += fight(w, g, k, {x: (k - 6.5) * .7}).t; return s / 12; }; q.push([t('masher') / t('good'), g.join('+')]); if (fight('masher', g, 3, {}, 1200).t >= 1200) stuck.push(g.join('+')); }
        const slow = q.filter(e => e[0] < 2); ok(slow.length <= 1, 'the same sword in good hands is at least twice as fast', q.map(e => e[1] + ' x' + e[0].toFixed(1)).join(', ')); ok(!stuck.length, 'who only swings gets there in the end as well', stuck.join(', '));
    }
    if (run('rules')) {
        const hit = (k, dir, yaw = Math.PI) => { const {g, f} = put_(k, 0, 0); f.awake = true; f.yaw = yaw; f.cool = 9; f.st = 'idle'; const h0 = f.hp; g.strike(dir); for (let i = 0; i < 40; i++) { f.cool = 9; g.step(1 / 60, {yaw: 0}); } return h0 - f.hp; };
        const dn = hit('bin', 'D'), sd = hit('bin', 'L'), bk = hit('bin', 'L', 0); ok(dn > sd * 1.5 && bk > sd * 1.5, 'a bin is open from above and from behind', `front ${sd.toFixed(1)}, above ${dn.toFixed(1)}, behind ${bk.toFixed(1)}`);
        const mf = hit('mower', 'L'), mb = hit('mower', 'L', 0); ok(mb > mf * 1.5, 'a mower is soft behind', `front ${mf.toFixed(1)}, behind ${mb.toFixed(1)}`);
        const parry = k => { const {g, f} = put_(k, 0, -.6); f.awake = true; f.cool = 0; let was = false; for (let i = 0; i < 1500; i++) { const wind = f.st === 'wind' && f.t > f.dur - .1; g.step(1 / 60, {yaw: X.yawTo(f.x - g.p.x, f.z - g.p.z), parry: wind && !was}); was = wind; if (g.count.parry && f.st === 'stun') return true; } return false; };
        ok(parry('hose'), 'a hose parried is a hose stunned');
        { const first = yaw => { const {g, f} = put_('bin', 0, 0); f.awake = true; f.cool = 0; for (let i = 0; i < 1500; i++) { g.step(1 / 60, {yaw}); if (f.st === 'wind') return i / 60; } return 99; }, seen = first(0), un = first(Math.PI); ok(un - seen > .8 && un - seen < 3, 'who stands behind one waits for a second before it strikes, and no longer', `${seen.toFixed(1)} s, ${un.toFixed(1)} s`); }
        { const {g, f} = put_('train', 0, -5), T = X.KIND.train; f.awake = true; let near = 0, all = 0, n = 0; for (let i = 0; i < 3600; i++) { g.p.hp = g.max; g.step(1 / 60, {yaw: X.yawTo(f.x - g.p.x, f.z - g.p.z), my: i % 400 < 200 ? 1 : 0}); if (f.st === 'act') n = i; if (i - n > 30) { all++; if (Math.min(...T.spots(f).map(s => X.hyp(s.x - g.p.x, s.z - g.p.z))) < .9) near++; } } ok(all > 600 && near / all < .02, 'between its charges nobody stands inside the trolley train', `${near} of ${all} frames`); }
        const {g, f} = put_('alarm', 0, 0); f.awake = true; for (let i = 0; i < 1500; i++) g.step(1 / 60, {yaw: 0}); ok(g.foes.length > 1 && g.foes.length <= 4, 'the alarm calls others until somebody stops it, three at most', (g.foes.length - 1) + ' came');
        { const count = S => { const g = new Game(3), o = []; Object.assign(g.S, S); g.refit(); for (const s of g.stands) for (let n = 0; n < s.w.length; n++) { for (const f of g.foes) if (f.stand === s.id) f.gone = 1; const k = g.foes.length; g.muster(s, n, true); const w = g.foes.slice(k); o.push(s.id + n + ':' + w.map(f => f.k + X.levelOf(f) + (f.cap ? '!' : '') + f.max)); if (w.filter(f => f.cap).length > 1) o.push('two captains'); } return o; }, a = count({}), b = count({im: 5, courage: 99}); const caps = a.join().split('!').length - 1;
            ok(caps >= 5 && !a.includes('two captains') && a.join() === b.join(), 'a foe is as strong as its kind, a captain one step more, and nobody grows with the player', `${caps} captains`); ok(!/!/.test(a.filter(s => /^s[123]\d/.test(s)).join()), 'none of them in the first three fights'); }
        { const g = new Game(3), f = g.teach(), p = g.p; p.x = 0; p.z = 24.4; let low = g.max, woke = 0, hits = 0; for (let t = 0; t < 1800; t++) { g.step(1 / 60, {yaw: 0}); low = Math.min(low, p.hp); if (g.stands.some(s => s.up)) woke = 1; } const packed = JSON.stringify(g.pack()).includes('drill'); g.taught(); g.taught(); ok(low === g.max && !woke && !packed && g.S.courage === 2, 'the lesson hurts nobody, wakes nobody and pays once', `${low} hearts, ${g.S.courage} stars`); }
        { const run = flow => { const g = new Game(3, true); g.bounds = [-20, 20, -20, 20]; if (flow) g.S.nodes.flow = 1; g.refit(); const F = [-.7, 0, .7].map(x => { const f = g.add('mixer', x, 0) || g.foes[g.foes.length - 1]; f.awake = true; f.hp = f.max = 500; f.cool = 99; return f; }); g.p.x = 0; g.p.z = 1.5; g.p.yaw = 0; let last = 0; for (const d of 'LRL') { const b = F.map(f => f.hp); g.strike(d); for (let i = 0; i < 40; i++) { for (const f of F) f.cool = 9; g.step(1 / 60, {yaw: 0}); } last = F.reduce((s, f, i) => s + b[i] - f.hp, 0); } return last; }, a = run(0), b = run(1); ok(b > a * 1.9, 'the first trick is felt: its third strike does twice as much and more', `${a.toFixed(1)} -> ${b.toFixed(1)}`); }
        // what the first player stumbled over
        { const g = new Game(3), stuck = []; for (const f of g.foes) { f.gone = 1; f.st = 'down'; } let n = 0; for (const s of g.solids.filter(s => s.hole)) for (const off of [0, .8]) for (const w of [1, -1]) { n++; const q = s.w > s.d, p = g.p; delete g.S.gates[s.id]; if (q) { p.x = s.x + off; p.z = s.z + w * 1.6; } else { p.x = s.x + w * 1.6; p.z = s.z + off; } let t = 0; for (; t < 200 && (q ? p.z - s.z : p.x - s.x) * w > -1.2; t++) g.step(1 / 60, {yaw: q ? X.yawTo(0, -w) : X.yawTo(-w, 0), my: 1}); if (t >= 200) stuck.push(s.id); } ok(n >= 12 && !stuck.length, 'walking at a dog flap, a hole or a pipe is enough to get through it', stuck.join(', ')); }
        { const g = new Game(3), f = g.foes.find(f => f.k === 'mower'), p = g.p; p.x = f.x; p.z = f.z + 3; let jump = '', fought = 0; for (let t = 0; t < 2400; t++) { p.hp = g.max; const L = g.foes.map(f => [f, f.x, f.z]); g.step(1 / 60, t < 240 ? {yaw: X.yawTo(f.x - p.x, f.z - p.z)} : {yaw: X.yawTo(-p.x, 20 - p.z), my: 1}); if (f.awake) fought = 1; for (const [q, x, z] of L) if (X.hyp(q.x - x, q.z - z) > .6) jump = q.k; } ok(fought && !f.awake && X.hyp(f.x - f.x0, f.z - f.z0) < .1 && !jump, 'who is left standing walks home and never vanishes', jump); }
        { const miss = []; for (const dir of ['L', 'R', 'D', 'T']) { const {g, f} = put_('bin', 0, -5); g.S.nodes.throw = 1; g.refit(); f.awake = true; f.cool = 99; g.strike(dir); if (!g.p.away) miss.push(dir); const o = put_('bin', 0, 0); o.g.S.nodes.throw = 1; o.g.refit(); o.f.awake = true; o.g.strike(dir); if (o.g.p.away) miss.push(dir + ' near'); } ok(!miss.length, 'the sword flies at whoever is out of reach, whichever way the strike goes', miss.join(', ')); }
        { const bad = []; for (const w of Object.keys(X.WEAPONS)) { const g = new Game(3), f = g.foes.find(f => f.k === 'giant'), q = g.stands.find(s => s.id === 'giant'); g.S.own[w] = 1; g.wear(w); g.S.w = [w]; g.S.cur = 0; g.refit(); f.awake = true; f.ph = 2; q.up = 1; f.hp = .5; g.harm(f, 2, 'strike', {dir: 'L'}); g.blow(f, {dir: g.W.thrust ? 'T' : 'D', dmg: g.W.dmg, x: f.x, z: f.z}); if (g.up(f)) bad.push(w); g.S.pock = ['band']; g.S.arts = {band: 1}; g.refit(); g.p.top = 1; g.p.x = f.x; g.p.z = X.HILL.z - 2; f.st = 'idle'; f.cool = 99; for (let t = 0; t < 120; t++) { f.cool = 9; g.step(1 / 60, {yaw: Math.PI, my: 1}); } f.gone = 0; f.last = 0; f.hp = f.max; if (!g.inReach(g.W.reach, 3).length) bad.push(w + ' with the rubber band does not reach'); } ok(!bad.length, 'every weapon can strike the last blow', bad.join(', ')); }
        { const g = new Game(3), f = g.foes.find(f => f.k === 'giant'); f.awake = true; f.ph = 1; f.hp = .5; g.harm(f, 9, 'thrown', {}); ok(f.hp === .5 && !f.last, 'nothing reaches the giant while somebody climbs it'); }
    }
    if (run('save')) {
        const g = new Game(5); g.S.courage = 7; g.S.im = 3; g.S.own.pin = 1; const s = g.foes.find(f => f.k === 'garage'); g.p.x = s.x + 5; g.p.z = s.z; for (let i = 0; i < 300; i++) g.step(1 / 60, {yaw: 1}); s.hp = 111; s.awake = true;
        const d = JSON.parse(JSON.stringify(g.pack())), h = new Game(5), r = h.unpack(d), t = h.foes.find(f => f.k === 'garage');
        ok(r !== false && h.S.courage === g.S.courage && h.S.im === 3 && h.S.own.pin && Math.abs(t.hp - 111) < .1 && Math.abs(h.p.x - g.p.x) < .1, 'a summer saved in a fight goes on there'); let threw = 0, took = 0; for (const j of [null, 1, 'x', {}, {v: 0}, {v: 1}, {v: 1, S: {}}, {v: 1, S: {own: {}}, foes: 3}]) try { if (new Game(1).unpack(j)) took++; } catch (e) { threw++; } ok(!threw && !took, 'junk is refused');
        { const g = new Game(5); g.S.nodes.next = 1; const d = JSON.parse(JSON.stringify(g.pack())); delete d.S.nodes.next; d.S.nodes.change = 1; const h = new Game(5); h.unpack(d); ok(h.S.nodes.next && !h.S.nodes.change, 'who had drawn “Change hands” has “And the next!” now'); }
    }
    if (run('pieces')) {
        const T = Date.now(), list = only ? only.split(',') : all, R = await pool(list.map(piece => ({piece}))); R.sort((a, b) => b.best - a.best);
        if (only) for (const r of R) console.log('      ' + r.it.padEnd(11) + r.best.toFixed(2) + ' ' + r.at + ', mean ' + r.mean.toFixed(2));
        const none = R.filter(r => r.best > .9), thin = R.filter(r => r.best > .75 && r.best <= .9), all_ = R.filter(r => r.mean < .45); ok(!none.length, `${R.length} pieces each beat somebody faster than without them`, none.map(r => r.it + ' ' + r.best.toFixed(2)).join(', ')); console.log('      by less than a third: ' + (thin.map(r => r.it + ' ' + r.best.toFixed(2)).join(', ') || 'none') + `  [${((Date.now() - T) / 1000).toFixed(0)} s]`); ok(!all_.length, 'and none does everything', all_.map(r => r.it + ' ' + r.mean.toFixed(2)).join(', '));
    }
    if (run('summer')) {
        const R = await pool([['newcomer', 'bruiser', 1], ['normal', 'fencer', 3], ['normal', 'acrobat', 5], ['good', 'wall', 3]].map(([who, build, seed]) => ({who, build, seed})));
        for (const r of R) { ok(r.end && r.im === 5, `${r.who} ${r.build} reaches the ending`, `${r.min.toFixed(1)} minutes, sent home ${r.falls} times, ${r.nodes} nodes drawn`); ok(r.gap < 5, '   something new at least every five minutes', 'longest wait ' + r.gap.toFixed(1)); }
    }
    console.log(fails ? `\n${fails} FAILED` : '\nall fine'); process.exitCode = fails ? 1 : 0;
}
