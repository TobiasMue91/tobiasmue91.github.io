#!/usr/bin/env node
// Test suite for tools/family_tree_builder.html.
//
// The page draws a family as rows of generations: partners side by side, children under the
// middle of their parents. Whether that holds for a real family - in-laws with their own
// parents, second partners, half-siblings, a tree started from yourself and built upwards -
// cannot be seen from the sample, so this runs the page's own core script (the
// <script id="core"> block, which has no DOM and no Cytoscape) in Node and checks the layout
// against families generated the way people enter them. The same block reads dates ("about 1890"),
// saved files since 2025 and GEDCOM; a date must never move by a day with the time zone.
// The suite `page` opens the page in Chromium (Playwright) with a small server of its own: nothing entered may be lost,
// not to a full storage, not to a second tab. It is skipped, and says so, without Playwright.
//
//   node test/family_tree.mjs                 # everything
//   node test/family_tree.mjs layout messy    # named suites only
//   node test/family_tree.mjs --page=path.html
//
// Suites: layout, messy, links, rows, dates, files, gedcom, page.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const pageArg = args.find(a => a.startsWith('--page='));
const PAGE = pageArg ? pageArg.slice(7) : join(HERE, '..', 'tools', 'family_tree_builder.html');
const ALL = ['layout', 'messy', 'links', 'rows', 'dates', 'files', 'gedcom', 'page'];
const picked = args.filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const fail = (what, detail) => {
    failures++;
    console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`);
};
const pass = what => {
    passes++;
    if (process.env.VERBOSE) console.log(`  ok    ${what}`);
};
const check = (ok, what, detail) => ok ? pass(what) : fail(what, detail);
const section = name => console.log(`\n=== ${name} ===`);

const HTML = readFileSync(PAGE, 'utf8');
const core = HTML.match(/<script id="core">([\s\S]*?)<\/script>/);
if (!core) {
    console.log('no <script id="core"> block in ' + PAGE);
    process.exit(1);
}
const ctx = vm.createContext({TextDecoder});
vm.runInContext(core[1] + '\nthis.FT = FT; this.TREE = TREE;', ctx);
const {FT, TREE} = ctx;
const same = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), what, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const STEP = FT.CARD + FT.PARTNER_GAP;

function mulberry(a) {
    return () => {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// --- families, generated the way people enter them ----------------------------------------
// A family is {people: [id], birth: {id}, parents: {child: [p, q]}, couples: [[a, b]]}.
function builder() {
    const f = {people: [], birth: {}, parents: {}, couples: []};
    f.add = year => {
        const id = 'p' + f.people.length;
        f.people.push(id);
        f.birth[id] = `${year}-06-01`;
        f.parents[id] = [];
        return id;
    };
    return f;
}
// Descendants of one couple over four generations: most children marry, some twice, and with
// probability `inlaws` a married-in partner brings their own parents and a sibling.
function descendants(seed, inlaws) {
    const rnd = mulberry(seed), f = builder();
    const kids = (a, b, gen, year) => {
        const n = gen >= 4 ? 0 : [0, 1, 2, 2, 3, 3, 4][Math.floor(rnd() * 7)];
        for (let i = 0; i < n; i++) {
            const c = f.add(year + 25 + i * 2);
            f.parents[c] = b ? [a, b] : [a];
            if (gen >= 4 || rnd() > 0.8) continue;
            const s = f.add(year + 24 + i * 2);
            f.couples.push([c, s]);
            if (rnd() < inlaws) {
                const pa = f.add(year - 2), pb = f.add(year);
                f.couples.push([pa, pb]);
                f.parents[s] = [pa, pb];
                if (rnd() < 0.5) f.parents[f.add(year + 27)] = [pa, pb];
            }
            kids(c, s, gen + 1, year + 25 + i * 2);
            if (rnd() < 0.12) {
                const s2 = f.add(year + 28 + i * 2);
                f.couples.push([c, s2]);
                kids(c, s2, gen + 1, year + 33 + i * 2);
            }
        }
    };
    const a = f.add(1930), b = f.add(1932);
    f.couples.push([a, b]);
    kids(a, b, 1, 1930);
    return f;
}
// A tree started from yourself: both sides of your ancestry for three generations (some lines
// unknown), aunts, uncles and cousins, your partner and their parents, your children.
function ownTree(seed) {
    const rnd = mulberry(seed), f = builder();
    const me = f.add(1990);
    let frontier = [me];
    for (let d = 0; d < 3; d++) {
        const next = [];
        for (const c of frontier) {
            if (d > 0 && rnd() < 0.25) continue;
            const y = +f.birth[c].slice(0, 4) - 28, a = f.add(y), b = f.add(y + 2);
            f.parents[c] = [a, b];
            f.couples.push([a, b]);
            next.push(a, b);
            for (let i = [0, 1, 1, 2, 3][Math.floor(rnd() * 5)]; i > 0; i--) {
                const s = f.add(y + 26 + i * 2);
                f.parents[s] = [a, b];
                if (rnd() > 0.6) continue;
                const sp = f.add(y + 27);
                f.couples.push([s, sp]);
                for (let k = Math.floor(rnd() * 3); k > 0; k--) f.parents[f.add(y + 55 + k)] = [s, sp];
            }
        }
        frontier = next;
    }
    const partner = f.add(1991);
    f.couples.push([me, partner]);
    if (rnd() < 0.7) {
        const a = f.add(1962), b = f.add(1964);
        f.couples.push([a, b]);
        f.parents[partner] = [a, b];
        if (rnd() < 0.6) f.parents[f.add(1994)] = [a, b];
    }
    for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) f.parents[f.add(2016 + k * 2)] = [me, partner];
    return f;
}
const modelOf = f => FT.model(f.people.map(id => ({id, birth: f.birth[id]})), [
    ...f.people.flatMap(c => f.parents[c].map(p => ({kind: 'parent', source: p, target: c}))),
    ...f.couples.map(([a, b]) => ({kind: 'partner', source: a, target: b}))
]);

// Everything that must hold for a laid-out family, returned as a list of problems.
function problems(f, L, {exactRows = true} = {}) {
    const P = L.pos, out = [];
    for (const id of f.people) {
        if (!P[id] || !Number.isFinite(P[id].x) || !Number.isFinite(P[id].y)) out.push(`${id} has no position`);
    }
    if (out.length) return out;
    for (const c of f.people) for (const p of f.parents[c]) {
        if (exactRows && P[c].y - P[p].y !== FT.ROW) out.push(`${p} is ${(P[c].y - P[p].y) / FT.ROW} rows above their child ${c}`);
        if (!exactRows && P[c].y <= P[p].y) out.push(`${p} is not above their child ${c}`);
    }
    const byRow = {};
    for (const id of f.people) (byRow[P[id].y] ||= []).push(id);
    for (const row of Object.values(byRow)) {
        row.sort((a, b) => P[a].x - P[b].x);
        for (let i = 1; i < row.length; i++) {
            const gap = P[row[i]].x - P[row[i - 1]].x;
            if (gap < STEP - 0.5) out.push(`${row[i - 1]} and ${row[i]} are ${gap.toFixed(1)}px apart`);
        }
    }
    const partnersOf = {};
    for (const [a, b] of f.couples) {
        (partnersOf[a] ||= []).push(b);
        (partnersOf[b] ||= []).push(a);
    }
    for (const [a, b] of f.couples) {
        // with two partners at most, each partner can stand right beside the person
        if ((partnersOf[a].length > 2 || partnersOf[b].length > 2)) continue;
        if (P[a].y !== P[b].y) out.push(`partners ${a} and ${b} are on different rows`);
        else if (Math.abs(Math.abs(P[a].x - P[b].x) - STEP) > 0.5) out.push(`partners ${a} and ${b} are not side by side`);
    }
    return out;
}
// How far each family's children sit from under the middle of their parents, as the mean
// distance of the children's centre from that point, in card widths.
function offCentre(f, L) {
    const P = L.pos, fam = new Map();
    for (const c of f.people) if (f.parents[c].length) {
        const k = [...f.parents[c]].sort().join('|');
        if (!fam.has(k)) fam.set(k, {ps: f.parents[c], cs: []});
        fam.get(k).cs.push(c);
    }
    let t = 0;
    for (const {ps, cs} of fam.values()) {
        const top = ps.reduce((s, p) => s + P[p].x, 0) / ps.length;
        t += Math.abs(cs.reduce((s, c) => s + P[c].x, 0) / cs.length - top);
    }
    return fam.size ? t / fam.size / FT.CARD : 0;
}

function layoutSuite() {
    section('layout');
    const kinds = [
        ['descendants', s => descendants(s, 0)],
        ['with in-laws', s => descendants(s, 0.6)],
        ['own tree', s => ownTree(s)]
    ];
    for (const [name, make] of kinds) {
        let people = 0, trees = 0, bad = 0, crossings = 0, centre = 0, slowest = 0, first = '';
        for (let seed = 1; seed <= 60; seed++) {
            const f = make(seed);
            if (f.people.length < 8) continue;
            const t = performance.now();
            const L = FT.layout(modelOf(f));
            slowest = Math.max(slowest, performance.now() - t);
            const p = problems(f, L);
            if (p.length) { bad++; first ||= `seed ${seed}: ${p[0]}`; }
            trees++;
            people += f.people.length;
            crossings += L.crossings;
            centre += offCentre(f, L);
            check(L.rows === Math.max(...f.people.map(id => L.pos[id].y)) / FT.ROW + 1, `${name} ${seed}: rows counts the rows drawn`);
        }
        check(!bad, `${name}: parents one row above, partners side by side, no cards overlapping`, `${bad} of ${trees} trees wrong, first: ${first}`);
        // A family with no in-laws' parents in it is a plain tree and can always be drawn without
        // a crossing; children should sit under their parents rather than off to one side.
        if (name === 'descendants') check(!crossings, 'descendants: no lines cross', `${crossings} crossings`);
        if (name !== 'with in-laws') check(centre / trees < 0.75, `${name}: children within three quarters of a card of centre`, (centre / trees).toFixed(2));
        check(slowest < 1500, `${name}: slowest layout under 1.5 s`, `${slowest.toFixed(0)} ms`);
        console.log(`  ${name}: ${trees} trees, ${people} people, ${(crossings / trees).toFixed(1)} crossings per tree, ` +
            `children ${(centre / trees).toFixed(2)} cards off centre on average, slowest ${slowest.toFixed(0)} ms`);
    }
    // The same family entered in a different order must still come out right.
    let reordered = 0;
    for (let seed = 1; seed <= 20; seed++) {
        const f = ownTree(seed), rnd = mulberry(seed * 7);
        f.people.sort(() => rnd() - 0.5);
        if (problems(f, FT.layout(modelOf(f))).length) reordered++;
    }
    check(!reordered, 'own trees entered in shuffled order', `${reordered} of 20 wrong`);
    // Small families that can be drawn with no line crossing, and must be.
    const par = (p, c) => ({kind: 'parent', source: p, target: c}), prt = (a, b) => ({kind: 'partner', source: a, target: b});
    const planar = [
        // A father's second partner and their son, a daughter-in-law whose mother is in the
        // tree, a daughter with a partner and a child. Entered in the order a person did it.
        ['a half-brother', ['alex', 'mia', 'sam', 'leo', 'thomas', 'anna', 'lena', 'ada', 'rosa', 'jonas', 'ida', 'omar'],
            [par('alex', 'mia'), prt('alex', 'sam'), par('sam', 'mia'), par('alex', 'leo'), par('sam', 'leo'), par('thomas', 'alex'),
                par('anna', 'alex'), prt('thomas', 'anna'), par('thomas', 'lena'), par('anna', 'lena'), par('ada', 'sam'),
                prt('thomas', 'rosa'), par('thomas', 'jonas'), par('rosa', 'jonas'), par('lena', 'ida'), prt('lena', 'omar'), par('omar', 'ida')]],
        // You and your partner, and all four generations of ancestors on both sides.
        ['two full ancestries', (() => { const ids = ['me', 'you']; for (let i = 0; i < 28; i++) ids.push('a' + i); return ids; })(),
            (() => {
                const l = [prt('me', 'you')], q = ['me', 'you'];
                for (let i = 0; q.length && i < 28; i += 2) {
                    const c = q.shift(), a = 'a' + i, b = 'a' + (i + 1);
                    l.push(par(a, c), par(b, c), prt(a, b));
                    q.push(a, b);
                }
                return l;
            })()]
    ];
    for (const [what, ids, links] of planar) {
        const L = FT.layout(FT.model(ids.map(id => ({id})), links));
        check(L.crossings === 0, `${what}: no lines cross`, `${L.crossings} crossings`);
    }
    // A big tree stays quick enough to re-lay out after every person added.
    const big = descendants(4, 0.5);
    while (big.people.length < 400) {
        const extra = descendants(big.people.length, 0.5), base = big.people.length, map = id => 'p' + (base + +id.slice(1));
        extra.people.forEach(id => big.add(+extra.birth[id].slice(0, 4)));
        for (const c of extra.people) big.parents[map(c)] = extra.parents[c].map(map);
        big.couples.push(...extra.couples.map(([a, b]) => [map(a), map(b)]), [big.people[0], map(extra.people[0])]);
    }
    const t = performance.now(), L = FT.layout(modelOf(big)), ms = performance.now() - t;
    check(ms < 5000, `${big.people.length} people laid out in under 5 s`, `${ms.toFixed(0)} ms`);
    check(!problems(big, L, {exactRows: false}).filter(p => !/rows above/.test(p)).length, `${big.people.length} people: no overlaps, partners together`);
    console.log(`  ${big.people.length} people in ${ms.toFixed(0)} ms`);
}

function messySuite() {
    section('messy');
    // Data the page can hold even if it should not: old saves, imported JSON, mistakes.
    const nodes = ids => ids.map(id => ({id, birth: ''}));
    const par = (p, c) => ({kind: 'parent', source: p, target: c}), prt = (a, b) => ({kind: 'partner', source: a, target: b});
    const cases = [
        ['empty tree', [], []],
        ['one person', ['a'], []],
        ['strangers', ['a', 'b', 'c'], []],
        ['parent of each other', ['a', 'b'], [par('a', 'b'), par('b', 'a')]],
        ['a three-cycle', ['a', 'b', 'c'], [par('a', 'b'), par('b', 'c'), par('c', 'a')]],
        ['partnered with a grandparent', ['a', 'b', 'c'], [par('a', 'b'), par('b', 'c'), prt('a', 'c')]],
        ['partnered with their own child', ['a', 'b'], [par('a', 'b'), prt('a', 'b')]],
        ['three parents (old saves allowed it)', ['a', 'b', 'c', 'd'], [par('a', 'd'), par('b', 'd'), par('c', 'd')]],
        ['self links and links to nobody', ['a', 'b'], [par('a', 'a'), prt('b', 'b'), par('a', 'zz'), prt('zz', 'b')]],
        ['a chain of four partners', ['a', 'b', 'c', 'd', 'k1', 'k2', 'k3'], [prt('a', 'b'), prt('b', 'c'), prt('c', 'd'), par('a', 'k1'), par('b', 'k1'), par('b', 'k2'), par('c', 'k2'), par('d', 'k3'), par('c', 'k3')]],
        ['five partners', ['a', 'b', 'c', 'd', 'e', 'f'], ['b', 'c', 'd', 'e', 'f'].map(x => prt('a', x))],
        ['duplicate links', ['a', 'b', 'c'], [par('a', 'c'), par('a', 'c'), prt('a', 'b'), prt('b', 'a'), par('b', 'c')]],
        ['cousins who marry', ['g1', 'g2', 'a', 'b', 'as', 'bs', 'x', 'y', 'k'], [prt('g1', 'g2'), par('g1', 'a'), par('g2', 'a'), par('g1', 'b'), par('g2', 'b'), prt('a', 'as'), prt('b', 'bs'), par('a', 'x'), par('as', 'x'), par('b', 'y'), par('bs', 'y'), prt('x', 'y'), par('x', 'k'), par('y', 'k')]]
    ];
    for (const [name, ids, links] of cases) {
        let L, err = null;
        try { L = FT.layout(FT.model(nodes(ids), links)); } catch (e) { err = e; }
        if (err) { fail(name, 'threw ' + err.message); continue; }
        const P = L.pos;
        const placed = ids.every(id => P[id] && Number.isFinite(P[id].x) && Number.isFinite(P[id].y));
        const clash = ids.some((a, i) => ids.slice(i + 1).some(b => P[a].y === P[b].y && Math.abs(P[a].x - P[b].x) < STEP - 0.5));
        check(placed && !clash && Object.keys(P).length === ids.length, `${name}: everyone placed once, no overlaps`,
            JSON.stringify(P));
    }
    // Where the data is consistent, contradictions elsewhere do not spoil it.
    const m = FT.model(nodes(['g1', 'g2', 'a', 'b', 'as', 'bs', 'x', 'y', 'k']), cases[12][2]);
    const P = FT.layout(m).pos;
    check(P.g1.y === 0 && P.a.y === FT.ROW && P.x.y === 2 * FT.ROW && P.k.y === 3 * FT.ROW, 'cousins who marry: four clean generations');
    check(Math.abs(Math.abs(P.x.x - P.y.x) - STEP) < 0.5, 'cousins who marry stand together');
    // Someone whose two partners are a generation apart (a first wife, then her niece) has to
    // stand on the lower row; their own parents must come down with them, not stay put.
    const q = FT.layout(FT.model(nodes(['g', 's', 'n', 'm', 'q', 'a']), [par('g', 's'), par('s', 'n'), par('g', 'm'), par('q', 'a'), prt('a', 'm'), prt('a', 'n')])).pos;
    check(q.a.y - q.q.y === FT.ROW, "partners a generation apart: the person's parents stay one row above them", JSON.stringify(q));
}

function linksSuite() {
    section('links');
    // The Link button asks the core whether a link makes sense before making it.
    const m = FT.model(['gp', 'p', 'q', 'c', 'd', 'x'].map(id => ({id})), [
        {kind: 'parent', source: 'gp', target: 'p'},
        {kind: 'parent', source: 'p', target: 'c'}, {kind: 'parent', source: 'q', target: 'c'},
        {kind: 'partner', source: 'p', target: 'q'},
        {kind: 'parent', source: 'p', target: 'd'}
    ]);
    const cases = [
        ['partner', 'x', 'x', 'self', 'nobody is linked to themselves'],
        ['partner', 'p', 'q', 'already', 'partners twice'],
        ['partner', 'gp', 'c', 'ancestor', 'a grandparent as partner'],
        ['parent', 'x', 'c', 'two-parents', 'a third parent'],
        ['child', 'c', 'x', 'two-parents', 'a third parent, asked the other way round'],
        ['parent', 'p', 'd', 'already', 'a parent twice'],
        ['parent', 'q', 'p', 'partners', "a partner as the other's parent"],
        ['parent', 'c', 'gp', 'cycle', 'a grandchild as a parent'],
        ['child', 'gp', 'd', 'cycle', 'a grandparent as a child'],
        ['parent', 'q', 'd', null, "the other parent of a half-sibling's line"],
        ['partner', 'x', 'd', null, 'a stranger as partner'],
        ['child', 'x', 'q', null, 'a stranger as child']
    ];
    for (const [kind, a, b, want, what] of cases) {
        const got = FT.linkProblem(m, kind, a, b);
        check(got === want, `${what}: ${want || 'allowed'}`, `got ${got}`);
    }
}

function rowsSuite() {
    section('rows');
    // The stats panel shows FT.rows as "Generations".
    const at = (ids, links) => FT.rows(FT.model(ids.map(id => ({id})), links));
    const par = (p, c) => ({kind: 'parent', source: p, target: c}), prt = (a, b) => ({kind: 'partner', source: a, target: b});
    check(at([], []) === 0, 'an empty tree has no generations');
    check(at(['a'], []) === 1, 'one person is one generation');
    check(at(['a', 'b', 'c', 'd'], [par('a', 'b'), par('b', 'c'), par('c', 'd')]) === 4, 'four in a line are four generations');
    check(at(['a', 'b', 'c', 'd', 'e'], [prt('a', 'b'), par('a', 'c'), par('b', 'c'), par('d', 'e')]) === 2, 'two separate families count the taller');
    check(at(['me', 'mp', 'mpp', 'sp', 'spp', 'sppp'], [par('mp', 'me'), par('mpp', 'mp'), prt('me', 'sp'), par('spp', 'sp'), par('sppp', 'spp')]) === 3,
        'partners with equally long ancestries are three generations, not six');
    check(at(['me', 'mp', 'sp', 'spp', 'sppp'], [par('mp', 'me'), prt('me', 'sp'), par('spp', 'sp'), par('sppp', 'spp')]) === 3,
        "a longer ancestry on the partner's side sets the height");
    const f = descendants(1, 0.6);
    check(FT.rows(modelOf(f)) === FT.layout(modelOf(f)).rows, 'rows agrees with the layout');
}

function datesSuite() {
    section('dates');
    const T = '2026-12-23', read = (s, o = 'dmy') => { const r = TREE.readDate(s, o, T); return r.ok ? r.value : 'no: ' + r.why; };
    for (const [typed, want, order] of [
        ['17 May 1987', '1987-05-17'], ['May 17, 1987', '1987-05-17'], ['17th of May 1987', '1987-05-17'], ['1987-05-17', '1987-05-17'], ['17-May-1987', '1987-05-17'],
        ['3/4/1950', '1950-04-03'], ['3/4/1950', '1950-03-04', 'mdy'], ['25/12/1950', '1950-12-25', 'mdy'], ['12/25/1950', '1950-12-25'], ['3.4.1950', '1950-04-03', 'mdy'],
        ['May 1987', '1987-05'], ['05/1987', '1987-05'], ['1987', '1987'], [' 1987 ', '1987'], ['890', '0890'], ['17. März 1950', '1950-03-17'], ['17 août 1950', '1950-08-17'], ['1 enero 1950', '1950-01-01'],
        ['about 1890', '~1890'], ['c1890', '~1890'], ['ca. 1890', '~1890'], ['cal 1890', '~1890'], ['c. May 1890', '~1890-05'], ['1890?', '~1890'], ['before 1900', '<1900'], ['>1880', '>1880'],
        ['1915-1920', '1915/1920'], ['1915 – 1920', '1915/1920'], ['between May 1915 and 1920', '1915-05/1920'], ['1890s', '1890/1899'], ['', ''], ['unknown', ''], ['?', ''],
        ['29 Feb 2000', '2000-02-29'], ['29 Feb 1900', 'no: February 1900 has 28 days.'], ['31 April 1950', 'no: April 1950 has 30 days.'], ['13/13/1950', 'no: There is no month 13.'],
        ['24 December 2026', 'no: That is in the future.'], ['23 December 2026', '2026-12-23'], ['1720-1715', 'no: The later date comes first.'], ['5/17/87', 'no: Write the year with four digits, such as 1987.']
    ]) same(read(typed, order), want, `"${typed}"${order ? ' in the US' : ''}`);
    check(read('hello').startsWith('no: Try'), 'nonsense is refused with an example');
    // What the page shows in an Edit field must be read back as the same date.
    for (const v of ['1987-05-17', '1987-05', '1987', '~1890', '<1900-02', '>1880-01-31', '1915/1920', '1915-05/1920-02-03', '0890']) for (const o of ['mdy', 'dmy']) same(read(TREE.showDate(v, o), o), v, `${v} shown and read again, ${o}`);
    const age = (birth, death, dead) => TREE.age({birth, death, dead}, T);
    for (const [b, d, want] of [['2001-03-01', '2002-03-01', '1'], ['2001-03-01', '2002-02-28', '0'], ['2000-02-29', '2001-02-28', '0'], ['1987-12-23', '', '39'], ['1987-12-24', '', '38'], ['1987', '', '38 or 39'],
        ['1920', '1995', '74 or 75'], ['~1890', '1970', 'about 80'], ['<1900', '1970', ''], ['1890', '', ''], ['', '1970', '']]) same(age(b, d), want, `age ${b || '?'} to ${d || 'today'}`);
    same(age('1950', '', true), '', 'no age for the dead without a date');
    check(TREE.tooSoon('1960-02-02', '1949') && TREE.tooSoon('1960', '1960') && !TREE.tooSoon('1960', '1980') && !TREE.tooSoon('~1960', '1949') && !TREE.tooSoon('', '1949'), 'a child older than a parent is noticed');
    check(TREE.backwards('1950', '1949') && !TREE.backwards('1950', '1950') && !TREE.backwards('~1950', '1949'), 'dead before born is noticed, "about" is not');
}

function filesSuite() {
    section('files');
    const old = {nodes: [{data: {id: '1', name: 'Anna', gender: 'female', birth: '1920-03-15', death: '', notes: 'a <b>', label: 'Anna\n106 yrs', color: '#e91e63', photoData: 'data:image/png;base64,AAAA', photo: 'data:image/png;base64,AAAA'}, position: {x: 1, y: 2}},
        {data: {id: 2, name: 'Ben', gender: 'male', birth: '', death: ''}}, {data: {id: '3', name: 'Cy', photoData: 'javascript:alert(1)'}}],
    edges: [{data: {id: 'e', source: '1', target: '2'}, classes: ['spouse-edge']}, {data: {source: '1', target: '3'}, classes: 'parent-edge'}, {data: {source: '1', target: '3'}, classes: ['parent-edge']}, {data: {source: '1', target: '9'}, classes: []}], version: '1.0'};
    const t = TREE.fromFile(old);
    same(t.people[0], {id: '1', name: 'Anna', gender: 'female', birth: '1920-03-15', death: '', notes: 'a <b>', photoData: 'data:image/png;base64,AAAA'}, 'a person saved in 2025');
    same(t.links, [{kind: 'partner', source: '1', target: '2'}, {kind: 'parent', source: '1', target: '3'}], 'links saved in 2025, without doubles or links to nobody');
    check(!t.people[2].photoData, 'only pictures are taken as photos');
    same(TREE.fromFile(JSON.parse(JSON.stringify(TREE.toFile(t)))), t, 'saved and opened again');
    for (const bad of [null, 5, {}, {nodes: 'x'}, {nodes: [null, {}]}]) { let threw = false; try { TREE.fromFile(bad); } catch { threw = true; } check(threw, 'refused: ' + JSON.stringify(bad)); }
}

function gedcomSuite() {
    section('gedcom');
    const lines = ['0 HEAD', '1 CHAR UTF-8', '0 @I1@ INDI', '1 NAME Anna Maria /Müller/', '2 _MARNM Berger', '1 SEX F', '1 BIRT', '2 DATE ABT 1890', '2 PLAC Köln', '1 DEAT Y', '1 NOTE first li', '2 CONC ne', '2 CONT second',
        '0 @I2@ INDI', '1 NAME /Berger/', '1 SEX M', '1 BIRT', '2 DATE 11 FEB 1731/32', '1 DEAT', '2 DATE BET 1915 AND 1920', '0 @I3@ INDI', '1 NAME Kid', '1 CHR', '2 DATE MAY 1920', '1 NOTE @N1@', '0 @I4@ INDI', '1 NAME Other //',
        '0 @N1@ NOTE shared', '0 @F1@ FAM', '1 HUSB @I2@', '1 WIFE @I1@', '1 CHIL @I3@', '0 @F2@ FAM', '1 HUSB @I4@', '1 CHIL @I3@', '0 TRLR'];
    const {tree, extra} = TREE.fromGedcom(lines.join('\r\n')), [a, b, c] = tree.people;
    same([a.name, a.maiden, a.gender, a.birth, a.birthPlace, a.dead, a.notes], ['Anna Maria Berger', 'Müller', 'female', '~1890', 'Köln', true, 'first line\nsecond'], 'a person with a married name, a rough date and a long note');
    same([b.name, b.birth, b.death], ['Berger', '1731-02-11', '1915/1920'], 'an old double year and a span');
    same([c.birth, c.notes], ['1920-05', 'shared'], 'a christening stands in for the birth, shared notes are found');
    same([tree.links.length, extra], [3, 1], 'one couple, two parents, and a second set of parents counted as left out');
    // Out and in again.
    const src = {title: '', people: [{id: 'x', name: 'Jo van Dyk', maiden: 'Smit', gender: 'female', birth: '>1880-05', death: '', birthPlace: 'A @ B', dead: true, notes: 'long '.repeat(100).trim() + '\n\n1 NAME not a line'},
        {id: 'y', name: 'Al', gender: 'male', birth: '1879-01-02', death: '1950'}, {id: 'z', name: '', gender: 'other', birth: '', death: ''}], links: [{kind: 'partner', source: 'x', target: 'y'}, {kind: 'parent', source: 'x', target: 'z'}, {kind: 'parent', source: 'y', target: 'z'}]};
    const text = TREE.toGedcom(src, '2026-12-23'), back = TREE.fromGedcom(text).tree;
    check(TREE.isGedcom(text) && text.split('\r\n').every(l => l.length <= 255), 'our file is GEDCOM with lines of a legal length');
    for (const k of ['name', 'maiden', 'gender', 'birth', 'death', 'birthPlace', 'dead', 'notes']) same(back.people.map(p => p[k]), src.people.map(p => k === 'name' && !p.name ? 'Unknown' : p[k]), `${k} out and in again`);
    same(back.links.map(l => l.kind + l.source + l.target).sort(), ['parentg1g3', 'parentg2g3', 'partnerg2g1'], 'links out and in again');
    same(TREE.decode(Uint8Array.from([...Buffer.from('0 HEAD\n1 CHAR ANSEL\n1 NAME M'), 0xe8, 0x75, ...Buffer.from('ller')])).slice(-6), 'Müller', 'ANSEL accents');
    same(TREE.decode(Uint8Array.from([...Buffer.from('0 HEAD\nM'), 0xfc])).slice(-2), 'Mü', 'Windows text without a word about it');
}

async function pageSuite() {
    section('page');
    let chromium;
    try { ({chromium} = (await import('node:module')).createRequire(import.meta.url)('playwright')); } catch { console.log('  skipped: no playwright'); return; }
    const {createServer} = await import('node:http'), root = join(HERE, '..');
    const server = createServer((q, r) => { try { const f = q.url.split('?')[0], b = f.startsWith('/tools/family') ? HTML : readFileSync(join(root, f)); r.writeHead(200, {'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html'}).end(b); } catch { r.writeHead(404).end(); } });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const url = `http://127.0.0.1:${server.address().port}/tools/family_tree_builder.html`, browser = await chromium.launch(), errors = [], asked = new Set();
    const open = async (opt = {}, before) => {
        const c = opt.context || await browser.newContext({viewport: {width: 1280, height: 800}, timezoneId: 'America/New_York', locale: 'en-US', reducedMotion: 'reduce', ...opt}), p = await c.newPage();
        p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
        p.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().includes('127.0.0.1')) asked.add(r.url()); });
        if (before) await p.addInitScript(before);
        await p.goto(url);
        return p;
    };
    const count = p => p.locator('.person').count(), start = async (p, n) => { await p.fill('[name=name]', n); await p.click('form .go'); };
    const add = async (p, rel, v) => { await p.click(`[data-add=${rel}]`); for (const [k, t] of Object.entries(v)) await p.fill(`[name=${k}]`, t); await p.click('.foot .go'); };
    const jobs = [
        async () => {
            const p = await open();
            check(await count(p) === 7 && await p.innerText('#badge') === 'Example', 'a new visitor sees an example that says so');
            await start(p, 'Anna Berger');
            await add(p, 'child', {name: 'Ben', birth: '5/17/1987'});
            check(/Born\s*May 17, 1987/.test(await p.innerText('#side')), 'a birthday in New York is the day that was typed', await p.innerText('#side'));
            await add(p, 'sibling', {name: 'Cy <img src=x onerror=alert(1)>', birth: 'about 1990'});
            await p.click('[data-add=parent]'); await p.fill('[name=name]', 'Dan'); await p.fill('[name=birth]', '31 April 1950'); await p.click('.foot .go');
            check(/April 1950 has 30 days/.test(await p.innerText('#s-birth')) && await count(p) === 3, 'a day that does not exist is refused beside its field');
            await p.mouse.click(30, 700);
            check(await p.inputValue('[name=name]') === 'Dan', 'a tap beside a half-filled form does not throw it away');
            await p.fill('[name=birth]', '1950'); await p.click('.foot .go');
            check(await count(p) === 4, 'and once mended it is saved');
            await p.locator('.person', {hasText: 'Dan'}).click(); await p.click('[data-add=child]'); await p.click('[data-link=parent]');
            const fits = await p.locator('[name=who] option').allInnerTexts();
            check(fits.length === 1 && /^Ben/.test(fits[0]), 'someone already in the tree is offered, only where it makes sense', fits.join(', '));
            await p.selectOption('[name=who]', {label: fits.find(t => /^Ben/.test(t))}); await p.click('.foot .go');
            check(/Children[\s\S]*Ben/.test(await p.innerText('#side')), 'and connected without being added twice');
            await p.reload();
            check(await count(p) === 4 && /Saved/.test(await p.innerText('#badge')), 'the tree is there after a reload, and the page says it is saved');
            await p.locator('.person').first().focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Delete');
            check(await count(p) === 3, 'arrow keys and Delete remove a child');
            await p.keyboard.press('Control+z');
            check(await count(p) === 4, 'Ctrl+Z brings the person back');
        },
        async () => {   // two tabs
            const a = await open(), b = await open({context: a.context()});
            await start(a, 'Anna'); await b.waitForFunction(() => document.querySelectorAll('.person').length === 1);
            await b.locator('.person').click(); await b.click('[data-add=child]'); await b.fill('[name=name]', 'From B');
            await add(a, 'child', {name: 'From A'}); await b.click('.foot .go');
            await a.reload();
            check(await count(a) === 3, 'people added in two tabs are both kept', `${await count(a)} of 3`);
        },
        async () => {   // a tree of 2025 with photos as large as they came, and no room left
            const p = await open({}, () => {
                if (sessionStorage.seeded) return; sessionStorage.seeded = 1;
                const c = document.createElement('canvas'); c.width = c.height = 1100; const x = c.getContext('2d'), d = x.createImageData(1100, 1100); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 255; x.putImageData(d, 0, 0);
                const photo = c.toDataURL('image/jpeg', .9);
                localStorage.familyTree = JSON.stringify({nodes: [0, 1].map(i => ({data: {id: 'n' + i, name: 'Old ' + i, gender: 'male', birth: '1950-01-0' + (i + 1), death: '', photoData: photo}, position: {x: 0, y: 0}})), edges: []});
                localStorage.other = 'x'.repeat(5 * 1024 * 1024 - localStorage.familyTree.length - 200);
            });
            check(await count(p) === 2, 'a tree saved in 2025 opens');
            await p.locator('.person').first().click(); await add(p, 'child', {name: 'New one with a name long enough to need more room than is left '.repeat(3).slice(0, 199)});
            await p.waitForFunction(() => /New one/.test(localStorage.familyTree), null, {timeout: 8000}).catch(() => {});
            await p.reload();
            check(await count(p) === 3, 'large old photos are made smaller when there is no room, and nobody is lost');
        },
        async () => {
            const p = await open({}, () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'familyTree') throw new DOMException('full', 'QuotaExceededError'); set.call(this, k, v); }; });
            await start(p, 'Anna'); await add(p, 'child', {name: 'Ben'});
            check(await p.isVisible('#alarm') && !await p.isVisible('#badge') && await count(p) === 2, 'where nothing can be saved the page says so and carries on');
        },
        async () => {   // files and pictures, on a phone
            const p = await open({viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true, acceptDownloads: true});
            await p.setInputFiles('#file', {name: 'x.ged', mimeType: '', buffer: Buffer.from('0 HEAD\n0 @A@ INDI\n1 NAME Al /B/\n0 @C@ INDI\n1 NAME Cy /B/\n0 @F@ FAM\n1 HUSB @A@\n1 CHIL @C@\n0 TRLR')});
            await p.waitForFunction(() => document.querySelectorAll('.person').length === 2);
            await p.setInputFiles('#file', {name: 'bad.json', mimeType: '', buffer: Buffer.from('{"a":1}')});
            await p.waitForFunction(() => /unchanged/.test(document.getElementById('toast').innerText));
            check(await count(p) === 2, 'a GEDCOM file opens, a wrong file changes nothing');
            await p.locator('.person').first().tap();
            await p.setInputFiles('#photo', join(root, 'screenshots', 'screenshot_1.webp'));
            await p.click('[data-do=cropok]');
            check(await p.locator('.person image').count() === 1, 'a photo is placed and shown');
            for (const [kind, magic] of [['png', '\x89PNG'], ['json', '{"ver'], ['ged', '\xef\xbb\xbf0 HEAD']]) {
                await p.click('#menu');
                const [d] = await Promise.all([p.waitForEvent('download'), p.click(`#save [data-do=${kind}]`)]);
                const b = readFileSync(await d.path());
                check(b.toString('latin1').startsWith(magic) && d.suggestedFilename().endsWith('.' + kind), `${kind} file`, d.suggestedFilename());
            }
            await p.emulateMedia({media: 'print'}); await p.evaluate(() => dispatchEvent(new Event('beforeprint')));
            const box = await p.locator('#paper svg').boundingBox();
            check(box.width > 300 && !await p.isVisible('header'), 'printing shows the chart alone');
        }
    ];
    await Promise.all(jobs.map((j, i) => j().catch(e => fail(`page job ${i + 1}`, e.message.split('\n').slice(0, 3).join(' ')))));
    check(!errors.length, 'no script errors', errors.join(' | '));
    check(!asked.size, 'nothing is asked of another host', [...asked].join(' '));
    await browser.close(); server.close();
}

const run = {layout: layoutSuite, messy: messySuite, links: linksSuite, rows: rowsSuite, dates: datesSuite, files: filesSuite, gedcom: gedcomSuite, page: pageSuite};
for (const s of suites) {
    if (!run[s]) { console.log(`unknown suite ${s}; suites: ${ALL.join(', ')}`); process.exit(1); }
    await run[s]();
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
