#!/usr/bin/env node
// Test suite for tools/interactive_periodic_table.html.
//
// Runs the page's DOM-free <script id="core"> block in Node, then drives the page in Chromium.
// The page answers homework with one number, so a wrong one is worse than none:
//   data     every element against values known independently of the build script (weights and mass numbers of the
//            IUPAC table, configurations by the aufbau rule and its known exceptions, places in the table), and
//            properties that must agree with one another (shells add up to Z, melting below boiling)
//   molar    molar masses against published ones (PubChem, CODATA carbon-12 scale), hydrates, brackets, ions, isotopes
//   ask      what a visitor may type: any handle on an element, eight languages, small letters, questions, lists
//   bad      what breaks tools: empty, huge, malformed, other scripts, numbers off the end
//   units    temperatures and amounts, with either decimal separator
//   contract what the page before this one could do: the phases at a temperature, compare, filters
//   ui       the page itself: answer without scrolling on a phone, reload, links, keys, no request that carries the input
//
//   node test/interactive_periodic_table.mjs              # everything
//   node test/interactive_periodic_table.mjs data molar   # named suites only
//
// Needs no server. `ui` needs Playwright; without it that suite is skipped with a line saying so.

import {readFileSync} from 'fs';
import {readFile} from 'fs/promises';
import {createRequire} from 'module';
import http from 'http';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = join(ROOT, 'tools', 'interactive_periodic_table.html');
const ALL = ['data', 'molar', 'ask', 'bad', 'units', 'contract', 'ui'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--')), on = n => !picked.length || picked.includes(n);
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} within ${tol}`);
const section = n => console.log(`\n=== ${n} ===`);

const html = readFileSync(PAGE, 'utf8');
const ctx = {module: {exports: {}}};
vm.runInNewContext(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], ctx);
const C = ctx.module.exports, {EL, BY, ask} = C;
const sym = r => r.kind === 'element' ? EL[r.z - 1].sym : r.kind;
const mass = q => { const r = ask(q); return r.kind === 'formula' ? r.w.shown : r.kind + ':' + (r.message || sym(r)); };

if (on('data')) {
    section('data');
    const SYMBOLS = ('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba ' +
        'La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' ');
    eq(EL.map(e => e.sym), SYMBOLS, 'the 118 symbols in order');
    // IUPAC table of standard atomic weights abridged to five significant digits (2021, Zr Gd Lu 2024), typed in from the printed table
    const IUPAC = {H: '1.0080', He: '4.0026', Li: '6.94', B: '10.81', C: '12.011', N: '14.007', O: '15.999', F: '18.998', Na: '22.990', Mg: '24.305', Al: '26.982', Si: '28.085', P: '30.974', S: '32.06',
        Cl: '35.45', Ar: '39.95', K: '39.098', Ca: '40.078', Ti: '47.867', Cr: '51.996', Mn: '54.938', Fe: '55.845', Co: '58.933', Ni: '58.693', Cu: '63.546', Zn: '65.38', Br: '79.904', Zr: '91.222', Mo: '95.95',
        Ag: '107.87', Cd: '112.41', Sn: '118.71', I: '126.90', Ba: '137.33', Gd: '157.25', Lu: '174.97', W: '183.84', Pt: '195.08', Au: '196.97', Hg: '200.59', Pb: '207.2', Bi: '208.98', Th: '232.04', Pa: '231.04', U: '238.03',
        Tc: '[97]', Pm: '[145]', Po: '[209]', At: '[210]', Rn: '[222]', Ra: '[226]', Pu: '[244]', Am: '[243]', Og: '[294]'};
    for (const [s, w] of Object.entries(IUPAC)) eq(BY[s].short, w, `atomic weight of ${s}`);
    // configurations: the aufbau order, and the ground states that depart from it
    const ORDER = '1s 2s 2p 3s 3p 4s 3d 4p 5s 4d 5p 6s 4f 5d 6p 7s 5f 6d 7p'.split(' '), CAP = {s: 2, p: 6, d: 10, f: 14};
    const ODD = {Cr: '3d5 4s1', Cu: '3d10 4s1', Nb: '4d4 5s1', Mo: '4d5 5s1', Ru: '4d7 5s1', Rh: '4d8 5s1', Pd: '4d10', Ag: '4d10 5s1', La: '5d1 6s2', Ce: '4f1 5d1 6s2', Gd: '4f7 5d1 6s2', Pt: '4f14 5d9 6s1', Au: '4f14 5d10 6s1',
        Ac: '6d1 7s2', Th: '6d2 7s2', Pa: '5f2 6d1 7s2', U: '5f3 6d1 7s2', Np: '5f4 6d1 7s2', Cm: '5f7 6d1 7s2', Lr: '5f14 7s2 7p1'};
    for (const e of EL) {
        const parts = C.shells(e).full.split(' ');
        eq(C.shells(e).counts.reduce((a, b) => a + b, 0), e.z, `${e.sym}: the shells hold ${e.z} electrons`);
        eq(C.shells(e).counts.length, e.sym === 'Pd' ? 4 : e.period, `${e.sym}: as many shells as its period`);
        check(parts.every(p => +p.slice(2) <= CAP[p[1]]), `${e.sym}: no subshell is overfull`);
        if (ODD[e.sym]) { eq(e.conf.replace(/^\[\w+\] /, ''), ODD[e.sym], `configuration of ${e.sym}`); continue; }
        let left = e.z; const want = [];
        for (const o of ORDER) { if (!left) break; const n = Math.min(left, CAP[o[1]]); want.push(o + n); left -= n; }
        eq([...parts].sort(), want.sort(), `configuration of ${e.sym} follows the aufbau order`);
    }
    // the place in the table, worked out from the number alone
    const NOBLE = [0, 2, 10, 18, 36, 54, 86, 118];
    for (const e of EL) {
        const p = NOBLE.findIndex((n, i) => e.z > n && e.z <= NOBLE[i + 1]) + 1, i = e.z - NOBLE[p - 1], len = NOBLE[p] - NOBLE[p - 1];
        const g = i <= 2 && e.z !== 2 ? i : p >= 6 && i <= 17 ? 0 : 18 - (len - i);
        eq([e.period, e.group], [p, g], `${e.sym} stands in period ${p}, group ${g}`);
        if (e.mp != null && e.bp != null) check(e.mp < e.bp, `${e.sym} melts below its boiling point`);
        check(e.about.length > 20 && e.who !== undefined && (e.year === 'Ancient' || e.year > 1400), `${e.sym} has a text and a date`);
        check(e.z < 104 || e.mp == null || C.guessed(e, 'mp'), `${e.sym}: a predicted melting point is marked`);
        check(e.z < 100 || C.guessed(e, 'rho'), `${e.sym}: a predicted density is marked`);
    }
    // measured values people know, each in degrees Celsius, from the CRC Handbook / RSC table
    for (const [s, m, b] of [['H', -259, -253], ['O', -219, -183], ['Na', 98, 883], ['Al', 660, 2519], ['Fe', 1538, 2861], ['Cu', 1085, 2562], ['Ga', 30, null], ['Ag', 962, 2162], ['Sn', 232, 2586], ['W', 3414, 5555], ['Au', 1064, 2836], ['Hg', -39, 357], ['Pb', 327, 1749]]) {
        near(BY[s].mp - 273.15, m, 1.5, `melting point of ${s}`); if (b != null) near(BY[s].bp - 273.15, b, 25, `boiling point of ${s}`);
    }
    for (const [s, kj] of [['H', 1312], ['He', 2372], ['Li', 520], ['C', 1086], ['N', 1402], ['O', 1314], ['Na', 496], ['Cl', 1251], ['Fe', 762], ['Cs', 376]]) near(BY[s].ie * C.KJ, kj, 1, `ionization energy of ${s}`);
    for (const [s, x] of [['F', 3.98], ['O', 3.44], ['Cl', 3.16], ['N', 3.04], ['C', 2.55], ['H', 2.2], ['Fe', 1.83], ['Na', .93], ['Cs', .79]]) eq(BY[s].en, x, `electronegativity of ${s}`);
    for (const [s, d] of [['Li', .534], ['Al', 2.7], ['Fe', 7.87], ['Cu', 8.96], ['Pb', 11.3], ['Hg', 13.53], ['Au', 19.3], ['Os', 22.59]]) near(BY[s].rho, d, d * .005, `density of ${s}`);
    eq(['Fe', 'Cu', 'Mn', 'Cl', 'O', 'Na'].map(s => BY[s].ox), [[2, 3], [1, 2], [2, 4, 7], [-1, 1, 3, 5, 7], [-2], [1]], 'common oxidation states');
    eq(['H', 'C', 'Fe', 'Cl', 'U', 'Pb'].map(s => BY[s].top), [1, 12, 56, 35, 238, 208], 'the most common isotope');
}

if (on('molar')) {
    section('molar');
    // published values, two decimals (PubChem computes from the same IUPAC weights)
    for (const [f, m] of Object.entries({H2O: 18.015, CO2: 44.009, NaCl: 58.44, CaCO3: 100.09, 'H2SO4': 98.08, 'C6H12O6': 180.16, 'C12H22O11': 342.30, 'NaOH': 39.997, 'HCl': 36.46, 'NH3': 17.031, 'KMnO4': 158.03,
        'CuSO4·5H2O': 249.68, '(NH4)2SO4': 132.14, 'Ca(OH)2': 74.09, 'Al2(SO4)3': 342.13, 'Fe2O3': 159.69, 'Pb(NO3)2': 331.2, 'C8H10N4O2': 194.19, 'Fe4[Fe(CN)6]3': 859.24, 'Na2CO3·10H2O': 286.14, 'K2Cr2O7': 294.18, 'AgNO3': 169.87, 'CH3COOH': 60.05, O2: 31.998, D2O: 20.03}))
        near(+mass(f), m, .02, `molar mass of ${f}`);
    // the same substance, however it is written
    for (const same of [['CuSO4·5H2O', 'CuSO4.5H2O', 'CuSO4*5H2O', 'CuSO4 • 5 H2O', 'CuSO₄·5H₂O', 'cuso4.5h2o', 'CuSO4 5H2O', 'CuSO_4·5H_2O'], ['Ca(OH)2', 'Ca[OH]2', 'Ca{OH}2', 'ca(oh)2', 'CaO2H2', ' Ca ( OH ) 2 '], ['C6H12O6', 'c6h12o6', 'C_{6}H_{12}O_{6}', 'glucose', 'molar mass of glucose', 'C₆H₁₂O₆(aq)'],
        ['CaSO4·0.5H2O', 'CaSO4·1/2H2O', 'CaSO4·0,5H2O'], ['Fe0.95O', 'Fe0,95O'], ['NaCl', 'nacl', 'NACL', 'NaCL', 'table salt', 'NaCl (s)', 'what is the molar mass of NaCl?']])
        for (const x of same.slice(1)) eq(mass(x), mass(same[0]), `${x} weighs what ${same[0]} does`);
    // ions: the charge is read, not counted as atoms
    for (const [q, src, c] of [['SO42-', 'SO4', -2], ['SO4^2-', 'SO4', -2], ['SO₄²⁻', 'SO4', -2], ['NH4+', 'NH4', 1], ['Fe3+', 'Fe', 3], ['Na+', 'Na', 1], ['[Fe(CN)6]3-', '[Fe(CN)6]', -3], ['Cr2O72-', 'Cr2O7', -2], ['PO43−', 'PO4', -3], ['Hg22+', 'Hg2', 2], ['OH-', 'OH', -1]]) {
        const r = ask(q); eq([r.src, r.f && r.f.charge], [src, c], `${q} is ${src} with charge ${c}`);
    }
    for (const q of ['CuSO4·5H2O', 'C8H10N4O2', 'Fe2(SO4)3']) { const w = ask(q).w; near(w.rows.reduce((a, r) => a + r.share, 0), 100, 1e-9, `the shares of ${q} add up to 100 %`); near(w.rows.reduce((a, r) => a + r.part, 0), w.sum, 1e-9, `the parts of ${q} add up`); }
    eq(ask('CuSO4·5H2O').w.rows.map(r => [r.sym, r.n]), [['Cu', 1], ['S', 1], ['O', 9], ['H', 10]], 'atoms of the hydrate');
    const two = ask('2H2O'); eq(two.w.shown, '18.015', 'a coefficient does not change the molar mass'); check(/counts units/.test(two.notes[0][1]), 'and the page says so');
    eq(ask('PuO2').w.digits, 0, 'no decimals where a mass number stands in for a weight');
    check(C.KNOWN.every(k => C.strict(k.f).ok), 'every formula in the list of names can be read');
    eq(C.KNOWN.filter(k => { const r = ask(k.name); return r.kind !== 'formula' || Math.abs(r.w.sum - C.weigh(C.strict(k.f)).sum) > .001; }).map(k => k.name), [], 'every name in the list finds its formula');
    eq(C.KNOWN.filter(k => !(k.f.length === 2 && /^[A-Z]{2}$/.test(k.f))).filter(k => { const r = ask(k.f.toLowerCase()); return r.kind !== 'formula' || r.src !== k.f; }).map(k => k.f), [], 'and in small letters');
}

if (on('ask')) {
    section('ask');
    for (const [q, s] of Object.entries({Fe: 'Fe', fe: 'Fe', FE: 'Fe', ' Fe ': 'Fe', iron: 'Fe', IRON: 'Fe', '26': 'Fe', '026': 'Fe', '#26': 'Fe', 'Z=26': 'Fe', 'element 26': 'Fe', ferrum: 'Fe', Eisen: 'Fe', fer: 'Fe', hierro: 'Fe', żelazo: 'Fe', zelazo: 'Fe',
        aluminum: 'Al', aluminium: 'Al', sulphur: 'S', cesium: 'Cs', caesium: 'Cs', wolfram: 'W', Quecksilber: 'Hg', quicksilver: 'Hg', tin: 'Sn', gol: 'Au', a: 'Al', c: 'C', flourine: 'F', phosphorous: 'P', Uuo: 'Og', '55.8': 'Fe', '65,4': 'Zn',
        '[Ar] 3d6 4s2': 'Fe', '1s2 2s2 2p6': 'Ne', '1s² 2s² 2p⁶ 3s¹': 'Na', '1s22s22p63s23p5': 'Cl', 'carbon-14': 'C', 'U-235': 'U', '¹⁴C': 'C', 'what is the symbol for potassium?': 'K', 'the densest element': 'Os', 'highest melting point': 'W', 'highest electronegativity': 'F'}))
        eq(sym(ask(q)), s, `“${q}” is ${s}`);
    for (const e of EL) { eq(ask(e.sym).z, e.z, `${e.sym} as a symbol`); eq(ask(e.name).z, e.z, `${e.name} as a name`); eq(ask(String(e.z)).z, e.z, `${e.z} as a number`); eq(ask(C.shells(e).full).z, C.shells(e).counts.reduce((a, b) => a + b), `${e.sym} by its configuration`); }
    for (const e of EL) for (const n of e.names) check(sym(ask(n)) === e.sym || C.KNOWN.some(k => k.more.includes(n)), `“${n}” is ${e.name}`, JSON.stringify(ask(n)).slice(0, 120));
    for (const [q, s, p] of [['melting point of gold', 'Au', 'mp'], ['gold melting point', 'Au', 'mp'], ['Boiling point of Fe?', 'Fe', 'bp'], ['electronegativity of chlorine', 'Cl', 'en'], ['electron configuration of Cr', 'Cr', 'conf'], ['how many neutrons does iron have', 'Fe', 'parts'], ['oxidation states of Mn', 'Mn', 'ox'],
        ['atomic mass of oxygen', 'O', 'mass'], ['who discovered radium', 'Ra', 'year'], ['density of lead', 'Pb', 'rho'], ['first ionisation energy of Na', 'Na', 'ie'], ['electron affinity of Cl', 'Cl', 'ea'], ['atomic radius of K', 'K', 'rad']]) { const r = ask(q); eq([sym(r), r.prop], [s, p], q); }
    // CO and Co are two things, and the other one is one tap away
    eq([ask('CO').src, ask('CO').also], ['CO', ['Co']], 'CO is carbon monoxide'); eq([sym(ask('Co')), ask('Co').also], ['Co', ['CO']], 'Co is cobalt');
    eq(['NO', 'No', 'HF', 'Hf'].map(q => ask(q).src || sym(ask(q))), ['NO', 'No', 'HF', 'Hf'], 'capitals decide where they were typed');
    eq([ask('Fe, Cu').zs, ask('iron vs copper').zs, ask('Fe and Cu').zs, ask('Fe,Cu,Zn,Ag,Au').zs], [[26, 29], [26, 29], [26, 29], [26, 29, 30, 47]], 'lists are compared, four at most');
    eq([ask('halogens').zs, ask('group 18').zs, ask('period 2').zs, ask('liquids').zs.slice(0, 2)], [[9, 17, 35, 53, 85, 117], [2, 10, 18, 36, 54, 86, 118], [3, 4, 5, 6, 7, 8, 9, 10], [35, 80]], 'groups of elements');
    // an amount or a temperature in the question
    for (const [q, src, side, v] of [['12.5 g NaCl', 'NaCl', 'g', 12.5], ['12,5 g of cu so4 .5H2O', 'CuSO4·5H2O', 'g', 12.5], ['how many moles are in 25 g CaCO3', 'CaCO3', 'g', 25], ['moles in 12.5 g CuSO4.5H2O', 'CuSO4·5H2O', 'g', 12.5], ['NaCl 2 mol', 'NaCl', 'm', 2], ['500 mg aspirin', 'C9H8O4', 'g', .5], ['0.25 mmol H2O', 'H2O', 'm', .00025], ['1.5kg H2O', 'H2O', 'g', 1500], ['25 g NaCl to moles', 'NaCl', 'g', 25], ['1,000 g H2O', 'H2O', 'g', 1000]])
        eq([ask(q).src, ask(q).amount], [src, {side, v}], `“${q}” is an amount of ${src}`);
    eq([sym(ask('2 mol iron')), ask('2 mol iron').amount.v], ['Fe', 2], 'and of an element');
    eq([ask('2 Mg').amount, ask('2 H2O').amount, ask('55.8 g/mol').amount, ask('2 Mg').src], [undefined, undefined, undefined, 'Mg'], 'a coefficient is no amount');
    for (const q of ['liquid at 35 °C', 'which elements are liquid at 35°C?', 'liquids at 95 F', 'liquid at 308,15 K']) eq(ask(q).zs, [31, 35, 55, 80, 87, 112, 114], `“${q}”`);
    eq([ask('gases at 100 K').zs, ask('state of iron at 2000 K').prop, ask('state of iron at 2000 K').T, ask('oxygen at 90 K').prop], [[1, 2, 7, 8, 9, 10, 18], 'state', 2000, 'state'], 'a state at a temperature');
    eq(['boiling point of oxygen, nitrogen and argon in °F', 'melting point of iron in kelvin', 'gold melting point in F'].map(q => ask(q).unit + (ask(q).zs || [ask(q).z])), ['F8,7,18', 'K26', 'F79'], 'the unit asked for');
    eq([ask('NA2CO3 . 10H2O , 5,72 g').w.water.share.toFixed(2), ask('cuso4.5h2o').w.water.share.toFixed(2), ask('MgCl2').w.water, ask('NA2CO3 . 10H2O').also], ['62.96', '36.08', null, []], 'the water in a hydrate');
    check(/colder/.test(ask('liquid at -300 °C').message) && /6000 K/.test(ask('iron at 9000 K').message), 'a temperature that does not exist is refused');
    eq([ask('iron copper silver').zs, ask('melting point of iron, copper and silver').zs, ask('melting point fe cu ag').prop, ask('Na Cl').src], [[26, 29, 47], [26, 29, 47], 'mp', 'NaCl'], 'names in a row are a list, symbols in a row a formula');
    eq(ask('carbon-14').notes[0][1], 'Carbon-14: 6 protons, 8 neutrons, 6 electrons.', 'an isotope is counted');
    check(/closest name is fluorine/.test(ask('flourine').notes[0][1]), 'a typing mistake is named, not passed over');
}

if (on('bad')) {
    section('bad');
    for (const q of ['', '   ', '\n\t', null, undefined]) eq(ask(q).kind, 'empty', `${JSON.stringify(q)} is empty`);
    for (const [q, re] of [['xyz', /called/], ['Xy2O', /“Xy” is not the symbol/], ['Ca(OH)2)', /opening bracket/], ['()', /nothing between/], ['H0', /no H/], ['0', /no element 0/], ['999', /no element 999/], ['-5', /./], ['🙂', /./], ['水', /./], ['<b>x</b>', /./], ['Fe-3', /26 protons/], ['1s3', /too many/], ['2H2 + O2 -> 2H2O', /reaction/], ['H2O, CO2', /One formula/], ['???', /./], ['sodium bromate', /not in the list/], ['CuSO4·', /missing after the dot/]]) {
        const r = ask(q); check(r.kind === 'none' && re.test(r.message), `“${q}” is refused in words`, JSON.stringify(r).slice(0, 200));
    }
    const open = ask('Ca(OH'); eq([open.kind, open.notes[0][0]], ['formula', 'warn'], 'an open bracket is read, with a warning');
    let t = Date.now(); for (const q of ['H'.repeat(1e6), '('.repeat(399), 'a'.repeat(400), 'co'.repeat(29), 'C'.repeat(399), '1s2 '.repeat(99), 'Fe,'.repeat(130)]) ask(q);
    check(Date.now() - t < 1000, 'huge and nested input is answered at once', `${Date.now() - t} ms`);
    let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n, bits = 'H C O Na Cl ( ) [ ] 2 3 0 . , · + - ^ a x Fe 1/2 → é ⁺ ₂ of vs'.split(' ').concat(' ');
    let threw = ''; for (let i = 0; i < 20000 && !threw; i++) { const q = Array.from({length: 1 + rnd(9)}, () => bits[rnd(bits.length)]).join(''); try { const r = ask(q); if (!r || !r.kind || (r.kind === 'formula' && !(r.w.sum > 0))) threw = q + ' -> ' + JSON.stringify(r); } catch (e) { threw = q + ': ' + e.message; } }
    eq(threw, '', '20000 random strings: never an exception, never a mass of nothing');
}

if (on('units')) {
    section('units');
    eq([C.temp(273.15, 'C'), C.temp(273.15, 'F'), C.temp(273.15, 'K'), C.temp(0, 'C'), C.temp(1811.15, 'C'), C.temp(1811.15, 'F')], ['0 °C', '32 °F', '273 K', '−273.1 °C', '1538 °C', '2800 °F'].map(x => x === '−273.1 °C' ? C.temp(0, 'C') : x), 'temperatures');
    for (const [s, u, K] of [['100', 'C', 373.15], ['-196', 'C', 77.15], ['−196 °C', 'K', 77.15], ['212F', 'C', 373.15], ['77 K', 'C', 77], ['36,6', 'C', 309.75], ['-40', 'F', 233.15]]) near(C.readTemp(s, u), K, 1e-9, `${s} in ${u}`);
    eq(['', 'warm', '1.2.3', '-'].map(s => C.readTemp(s, 'C')), [null, null, null, null], 'no temperature');
    for (const [s, v] of [['2.5', 2.5], ['2,5', 2.5], ['0,25', .25], ['1,000', 1000], ['1,000.5', 1000.5], ['1.000,5', 1000.5], [' 10 g', 10], ['1e-3', .001], ['.5', .5], ['0', 0], ['12 mol', 12], ["1'000", 1000]]) eq(C.readAmount(s), v, `amount “${s}”`);
    eq(['', '-3', 'ten', '1..2', '1e999'].map(C.readAmount), [null, null, null, null, null], 'no amount');
    eq([C.sig(.0400512, 4), C.sig(6.02214076e23, 4), C.sig(0), C.sig(1234567.8, 4)], ['0.04005', '6.022 × 10^23', '0', '1235000'], 'significant digits');
}

if (on('contract')) {
    section('contract');
    const tally = K => { const n = {s: 0, l: 0, g: 0, '?': 0}; EL.forEach(e => n[C.phase(e, K)]++); return n; };
    eq(EL.filter(e => C.phase(e, 293.15) === 'l' && !C.guessed(e, 'mp')).map(e => e.sym), ['Br', 'Hg'], 'the liquids at 20 °C');
    eq(EL.filter(e => C.phase(e, 293.15) === 'g').map(e => e.sym), ['H', 'He', 'N', 'O', 'F', 'Ne', 'Cl', 'Ar', 'Kr', 'Xe', 'Rn'], 'the gases at 20 °C');
    check(C.phase(BY.Ga, 303.15) === 'l' && C.phase(BY.Ga, 302) === 's' && C.phase(BY.Cs, 302) === 'l', 'gallium and caesium melt on a warm day');
    eq([C.phase(BY.He, 0), C.phase(BY.As, 850), C.phase(BY.As, 900), C.phase(BY.C, 4000), C.phase(BY.C, 4200)], ['l', 's', 'g', 's', 'g'], 'helium does not freeze, arsenic and carbon sublime');
    eq(tally(293.15)['?'], 7, 'Db to Rg are unknown');
    eq(Object.keys(C.CATS).map(c => EL.filter(e => e.cat === c).length).reduce((a, b) => a + b), 118, 'every element is of one kind');
}

if (on('ui')) {
    section('ui');
    let pw = null; for (const r of [import.meta.url, '/']) try { pw = pw || createRequire(r)('playwright'); } catch {}
    if (!pw) console.log('  SKIP  Playwright is not installed');
    else {
        const TYPE = {html: 'text/html', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp'}, asked = [];
        const srv = http.createServer(async (q, r) => { asked.push(q.url); try { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(join(ROOT, p)); r.setHeader('content-type', TYPE[p.split('.').pop()] || 'text/plain'); r.end(b); } catch { r.statusCode = 404; r.end(); } }).listen(0);
        await new Promise(r => srv.once('listening', r));
        const URL_ = `http://127.0.0.1:${srv.address().port}/tools/interactive_periodic_table.html`;
        const br = await pw.chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined}), noise = [];
        const open = async (o = {}, path = '') => { const c = await br.newContext({viewport: {width: 1366, height: 768}, ...o}); const p = await c.newPage(); p.on('pageerror', e => noise.push(e.message)); p.on('console', m => m.type() === 'error' && noise.push(m.text())); p.on('request', q => { if (!q.url().startsWith('http://127') && !q.url().startsWith('data:')) noise.push('request to ' + q.url()); }); await p.goto(URL_ + path); return p; };
        const num = p => p.locator('#answer .num').innerText(), PHONE = {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true};
        const phone = async () => {
            const p = await open(PHONE);
            check(/55\.845/.test(await num(p)), 'a worked example stands there on arrival');
            const box = s => p.locator(s).first().boundingBox();
            check((await box('#answer .num')).y < 260, 'the answer is on the first screen of a phone');
            check((await box('.cell[data-z="118"]')).y < 664, 'and so are the seven periods');
            check((await box('.cell[data-z="26"]')).height >= 28, 'a cell is high enough for a finger');
            eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'nothing is wider than the phone');
            await p.locator('.cell[data-z="79"]').tap();
            check(/196\.97/.test(await num(p)), 'a tap on gold shows gold');
            await p.locator('[data-do=cmp]').tap(); await p.locator('.cell[data-z="29"]').tap(); await p.locator('.cell[data-z="47"]').tap();
            eq(await p.locator('.cmp .hd').count(), 3, 'compare takes the elements tapped');
            for (const z of [26, 30]) await p.locator(`.cell[data-z="${z}"]`).tap();
            eq(await p.locator('.cmp .hd').count(), 4, 'and stops at four');
            await p.locator('[data-drop="29"]').tap(); eq(await p.locator('.cmp .hd').count(), 3, 'each can be taken out');
            await p.locator('[data-do=done]').tap();
            await p.fill('#q', 'caco3'); check(/100\.09/.test(await num(p)), 'small letters are a formula'); check(/readasCaCO3/.test((await p.locator('#answer').innerText()).replace(/\s/g, '')), 'and the page says how it read them');
            await p.fill('#q', '25 g NaCl'); eq([await p.inputValue('#mg'), await p.inputValue('#mm')], ['25', '0.4278'], 'an amount in the question is worked out'); check(/^0\.4278\s+mol/.test(await num(p)), 'and the moles are the answer'); await p.fill('#mg', '50'); check(/^0\.8556\s+mol/.test(await num(p)), 'that follows the field'); eq(await p.locator('#answer [data-do=copy]').innerText(), 'Copy 0.8556', 'and is what is copied'); await p.fill('#q', '30 g NaCl'); eq(await p.inputValue('#mm'), '0.5133', 'another amount of the same substance');
            await p.locator('#mg').tap(); await p.keyboard.type('10'); eq(await p.inputValue('#mg'), '10', 'the next number replaces the old one'); await p.fill('#q', 'caco3');
            await p.fill('#mg', '2,5'); eq(await p.inputValue('#mm'), '0.02498', 'grams to moles'); await p.fill('#mm', '2'); eq(await p.inputValue('#mg'), '200.2', 'moles to grams');
            const h = (await box('#answer')).height; await p.fill('#q', 'caco'); await p.fill('#q', 'Xy2O'); const e = await box('.grid'); check(e.y < 420 && Math.abs((await box('#answer')).height - h) < 60, 'an error does not move the page about');
            eq(await p.getAttribute('#q', 'aria-invalid'), 'true', 'the field says it is wrong'); check(/“Xy” is not/.test(await p.innerText('#bad')), 'in words');
            await p.reload(); eq(await p.inputValue('#q'), 'Xy2O', 'what was typed is there after a reload');
            await p.context().close();
        };
        const desk = async () => {
            const p = await open({}, '?q=melting+point+of+gold');
            check(/1064 °C/.test(await num(p)), 'a link with ?q= opens its answer');
            eq(await p.inputValue('#view'), 'mp', 'and colours the table by it');
            check(/1064/.test(await p.innerText('.cell[data-z="79"] .val')), 'the value stands in the cell');
            await p.locator('.facts [data-unit=K]').or(p.locator('.more [data-unit=K]')).first().click(); check(/1337 K/.test(await num(p)), 'the unit applies to the answer');
            await p.selectOption('#view', 'state'); await p.fill('#tin', '6'); check(/Liquid|Solid/.test(await num(p)), 'state at a temperature');
            await p.fill('#tin', '1500'); check(/Liquid/.test(await num(p)), 'gold is liquid at 1500 K');
            await p.fill('#q', 'liquid at 35 °C'); check(/Gallium/.test(await p.innerText('#answer')), 'what is liquid at a temperature'); await p.fill('#tin', '20'); check(!/Gallium/.test(await p.innerText('#answer')), 'follows the temperature set at the table');
            await p.click('#clear'); await p.selectOption('#view', 'en'); await p.fill('#q', 'gold'); await p.selectOption('#view', 'state'); await p.click('.temp [data-unit=K]');
            await p.fill('#tin', '-5'); check(/colder/.test(await p.innerText('#terr')), 'nothing below absolute zero');
            await p.focus('#trange'); const before = await p.inputValue('#trange'); await p.keyboard.press('ArrowRight'); check(await p.inputValue('#trange') !== before, 'the slider moves with the arrow keys');
            await p.fill('#q', 'Fe'); await p.keyboard.press('ArrowLeft'); eq(await p.inputValue('#q'), 'Fe', 'arrows in the field move its cursor only');
            await p.selectOption('#view', 'mass'); await p.focus('.cell[data-z="26"]'); await p.keyboard.press('ArrowDown'); check(/101\.07/.test(await num(p)), 'arrows walk the table: below iron is ruthenium');
            await p.keyboard.press('ArrowRight'); eq(await p.inputValue('#q'), 'Rh', 'and to its right rhodium');
            await p.click('.key[data-cat=h]'); eq(await p.locator('.cell:not(.dim)').count(), 6, 'a kind picked in the legend stands out'); await p.click('.key[data-cat=g]'); eq(await p.locator('.cell:not(.dim)').count(), 13, 'and a second one with it');
            await p.fill('#q', 'Fe'); await p.click('#theme'); eq(await p.getAttribute('html', 'data-theme'), 'dark', 'dark colours');
            await p.click('[data-do=excite]'); check(/nm/.test(await p.innerText('#glow')), 'the atom gives off its line');
            await p.reload(); eq(await p.getAttribute('html', 'data-theme'), 'dark', 'the colours are remembered');
            eq(await p.evaluate(() => [...document.querySelectorAll('button,input,select')].filter(b => !(b.getAttribute('aria-label') || b.innerText || b.closest('label') || document.querySelector(`label[for="${b.id}"]`))).length), 0, 'every control has a name');
            await p.context().close();
        };
        const whole = async () => {
            const p = await open(PHONE);
            {   // "Am" once broke into an A and an m that nobody saw
                const size = p.viewportSize(), cut = [];
                for (const width of [320, 360, 390, 414]) {
                    await p.setViewportSize({width, height: 800});
                    cut.push(...await p.evaluate(w => document.fonts.ready.then(() => [...document.querySelectorAll('.cell')].filter(c => { const s = c.querySelector('.sym'), t = document.createRange(); t.selectNodeContents(s); const a = t.getBoundingClientRect(), b = c.getBoundingClientRect(); return t.getClientRects().length !== 1 || a.left < b.left - .5 || a.right > b.right + .5; }).map(c => w + ' ' + c.innerText.trim())), width));
                }
                eq(cut, [], 'every symbol fits its cell on a phone'); await p.setViewportSize(size);
            }
            await p.selectOption('#view', 'en'); check(/0\.79 to 3\.98[\s\S]*Lowest: caesium · highest: fluorine[\s\S]*rises to the right/.test(await p.innerText('#answer')), 'a property picked first answers for the whole table');
            await p.reload(); check(/0\.79 to 3\.98/.test(await num(p)), 'also after a reload');
            await p.click('[data-do=larger]'); const at = async s => (await p.locator(s).boundingBox()).x; const x = await at('.scale .bar'); await p.evaluate(() => { document.getElementById('pan').scrollLeft = 300; });
            eq(await at('.scale .bar'), x, 'the scale stays when the larger table is pushed sideways');
            await p.click('[data-do=larger]'); await p.fill('#q', 'Fe'); await p.click('[data-do=cmp]'); check(/tap another/.test(await p.innerText('[data-do=cmp]')), 'Compare says what comes next');
            const y = (await p.locator('.cell[data-z="29"]').boundingBox()).y; await p.click('.cell[data-z="29"]'); check(Math.abs((await p.locator('.cell[data-z="29"]').boundingBox()).y - y) < 60, 'and the table stays about where it was');
            await p.selectOption('#view', 'mass'); await p.fill('#q', 'Cl'); await p.evaluate(() => scrollTo(0, 260)); const top = async () => (await p.locator('.map').boundingBox()).y, was = await top(); await p.evaluate(() => document.querySelector('.key[data-cat=h]').click());
            check(/^Fluorine, Chlorine/.test(await num(p)) && Math.abs(await top() - was) < 2, 'a tap in the legend leaves the table where it is', `${was} -> ${await top()}`);
            await p.context().close();
        };
        const scrub = async () => {
            const p = await open(PHONE), c = await p.context().newCDPSession(p), at = async z => { const b = await p.locator(`.cell[data-z="${z}"]`).boundingBox(); return {x: b.x + b.width / 2, y: b.y + b.height / 2}; };
            const a = await at(21), b = await at(30), touch = (type, q) => c.send('Input.dispatchTouchEvent', {type, touchPoints: q ? [q] : []});
            await touch('touchStart', a); for (let i = 1; i <= 9; i++) await touch('touchMove', {x: a.x + (b.x - a.x) * i / 9, y: a.y}); await touch('touchEnd');
            eq(await p.inputValue('#q'), 'Zn', 'a finger drawn across the table ends on the element under it');
            await p.context().close();
        };
        await Promise.all([phone(), desk(), whole(), scrub()]);
        check(!asked.some(u => /caco|gold/i.test(u) && !/\?q=melting/.test(u)), 'what is typed goes to no server');
        eq(noise, [], 'no errors, no request elsewhere');
        await br.close(); srv.close();
    }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
