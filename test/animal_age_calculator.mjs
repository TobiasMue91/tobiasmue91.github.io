#!/usr/bin/env node
// Test suite for tools/animal_age_calculator.html (Animal Age Calculator).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a human-years figure a pet
// owner can repeat without checking elsewhere, so the expected values come from the published charts, not
// from the page: every row of the AVMA dog chart by size (as the AKC prints it) and every row of
// International Cat Care's cat chart, kitten months included. Between rows the core interpolates, past the
// last row it carries the last step on, and every species is a strictly increasing map, so "your age as
// an animal" is the exact inverse. Species with no vet chart are scaled so that sexual maturity is a human
// 15, a typical lifespan a human 80 and the oldest on record the oldest person (122); all three anchors are
// checked for every kind, and the record is the most the field accepts. Also: what people
// type (decimal commas, units in several languages, fractions, "7 years old"), the inputs that break
// tools, the oldest-known limits, the sentence the Copy button writes, and the link parameters. Dog life stages
// follow AAHA's 2019 Canine Life Stage Guidelines: senior for the last quarter of a typical lifespan for the size.
//
//   node test/animal_age_calculator.mjs               # everything
//   node test/animal_age_calculator.mjs dog parse     # named suites only
//
// Suites: dog, cat, scaled, inverse, parse, output, links.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'animal_age_calculator.html');
const ALL = ['dog', 'cat', 'scaled', 'inverse', 'parse', 'output', 'links'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ±${tol}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}, URLSearchParams};
vm.runInNewContext(src, ctx);
const A = ctx.module.exports;
const run = (species, age, variant = '', unit = 'years') => A.compute({species, variant, age, unit});

// AVMA chart, transcribed from the AKC's printed chart, not from the page.
const AVMA = {
  small:  [15, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80],
  medium: [15, 24, 28, 32, 36, 42, 47, 51, 56, 60, 65, 69, 74, 78, 83, 87],
  large:  [15, 24, 28, 32, 36, 45, 50, 55, 61, 66, 72, 77, 82, 88, 93, 99],
  giant:  [12, 22, 31, 38, 45, 49, 56, 64, 71, 79, 86, 93, 100, 107, 114, 121],
};
// International Cat Care: [cat age in months, human years].
const ICC = [[1, 1], [2, 2], [3, 4], [4, 6], [5, 8], [6, 10], [7, 12], [12, 15], [18, 21], [24, 24], [36, 28], [48, 32], [60, 36],
  [72, 40], [84, 44], [96, 48], [108, 52], [120, 56], [132, 60], [144, 64], [156, 68], [168, 72], [180, 76], [192, 80], [204, 84],
  [216, 88], [228, 92], [240, 96], [252, 100], [264, 104], [276, 108], [288, 112], [300, 116]];

if (suites.includes('dog')) {
  section('dog: every AVMA row, by size');
  for (const [size, row] of Object.entries(AVMA)) {
    row.forEach((h, i) => near(A.toHuman('dog', size, i + 1), h, 1e-9, `${size} dog ${i + 1} y = ${h}`));
    const r = run('dog', String(row.length), size);
    eq(r.humanText, String(row[15]), `${size} dog 16 shows ${row[15]}`);
  }
  near(A.toHuman('dog', 'medium', 6.5), 44.5, 1e-9, 'medium 6.5 y interpolates to 44.5');
  near(A.toHuman('dog', 'giant', 2.5), 26.5, 1e-9, 'giant 2.5 y interpolates to 26.5');
  near(A.toHuman('dog', 'small', 17), 84, 1e-9, 'small 17 y carries +4 on');
  near(A.toHuman('dog', 'giant', 17), 128, 1e-9, 'giant 17 y carries +7 on');
  near(A.toHuman('dog', 'large', 0.5), 10, 1e-9, 'large puppy 6 months = 10 (kitten curve)');
  near(A.toHuman('dog', 'giant', 0.5), 8, 1e-9, 'giant puppy 6 months = 8 (kitten curve × 12/15)');
  near(A.toHuman('dog', 'medium', 0), 0, 0, 'newborn = 0');
  eq(run('dog', '7').variant, 'medium', 'default size is medium');
  eq(run('dog', '7', 'enormous').variant, 'medium', 'unknown size falls back to medium');
  eq(run('dog', '7').humanText, '47', 'the page’s example: medium 7 = 47');
  eq(run('dog', '30').parsed.ok, true, '30 y accepted (oldest dogs)');
  eq(run('dog', '30.5').parsed.ok, false, '30.5 y refused');
  check(/oldest known dog/.test(run('dog', '31').parsed.error), 'over-limit error names the record', run('dog', '31').parsed.error);
  for (const size of Object.keys(AVMA)) {
    let prev = -1, ok = true;
    for (let a = 0; a <= 30; a += 0.05) { const h = A.toHuman('dog', size, a); if (!(h > prev || a === 0)) ok = false; prev = h; }
    check(ok, `${size} dog strictly increasing 0..30`);
  }
}

if (suites.includes('dog')) {
  section('dog: AAHA life stages');
  // AAHA 2019: puppy to reproductive maturity, young adult to 3–4, senior in the last quarter of the expected lifespan.
  const life = {small: 15, medium: 13, large: 11, giant: 9};
  for (const [z, L] of Object.entries(life)) near(A.seniorFrom('dog', z), L * 0.75, 1e-12, `${z} dog senior from ${L * 0.75} y`);
  eq(run('dog', '9', 'large').stage, 'Senior', 'a 9-year-old Labrador (large) is a senior');
  eq(run('dog', '9', 'medium').stage, 'Mature adult', 'a 9-year-old medium dog is not yet');
  eq(run('dog', '7', 'giant').stage, 'Senior', 'a 7-year-old giant dog is a senior');
  eq(run('dog', '11', 'small').stage, 'Mature adult', 'an 11-year-old small dog is not yet');
  eq(run('dog', '11.25', 'small').stage, 'Senior', 'small dog senior exactly at 11¼');
  eq(run('dog', '6 months', 'medium').stage, 'Puppy', 'medium 6 months: puppy');
  eq(run('dog', '9 months', 'medium').stage, 'Young adult', 'medium 9 months: young adult');
  eq(run('dog', '1', 'giant').stage, 'Puppy', 'giant 1 year: still a puppy');
  eq(run('dog', '3', 'large').stage, 'Mature adult', 'large 3: mature adult');
  eq(A.stageBands('dog', 'large').map(b => b.label), ['Puppy', 'Young adult', 'Mature adult', 'Senior'], 'dog bands in order');
  eq(run('cat', '5').seniorFrom, 11, 'cat senior from 11 (International Cat Care)');
}

if (suites.includes('cat')) {
  section('cat: every International Cat Care row');
  for (const [mo, h] of ICC) near(A.toHuman('cat', 'cat', mo / 12), h, 1e-9, `cat ${mo} months = ${h}`);
  near(A.toHuman('cat', 'cat', 26), 120, 1e-9, 'cat 26 y carries +4 on');
  eq(run('cat', '38').parsed.ok, true, '38 y accepted (Creme Puff)');
  eq(run('cat', '39').parsed.ok, false, '39 y refused');
  const stages = [['6 months', 'Kitten'], ['7 months', 'Junior'], ['2', 'Junior'], ['3', 'Adult'], ['6.9', 'Adult'], ['7', 'Mature'],
    ['10', 'Mature'], ['11', 'Senior'], ['14', 'Senior'], ['15', 'Super senior'], ['25', 'Super senior']];
  for (const [age, st] of stages) eq(run('cat', age).stage, st, `cat ${age}: ${st}`);
  const bands = A.stageBands('cat', 'cat');
  eq(bands.map(b => b.label), ['Kitten', 'Junior', 'Adult', 'Mature', 'Senior', 'Super senior'], 'cat bands in order');
  near(bands[2].from, 28, 1e-9, 'Adult band starts at human 28 (cat 3)');
}

if (suites.includes('scaled')) {
  section('scaled species: maturity = 15, typical lifespan = 80');
  for (const [k, s] of Object.entries(A.SPECIES)) {
    for (const [vk, v] of Object.entries(s.variants)) {
      if (v.maturity === undefined) continue;
      near(A.toHuman(k, vk, v.maturity), 15, 1e-9, `${k}/${vk}: maturity ${v.maturity} y = 15`);
      near(A.toHuman(k, vk, v.lifespan), 80, 1e-9, `${k}/${vk}: lifespan ${v.lifespan} y = 80`);
      check(v.lifespan < v.max, `${k}/${vk}: typical lifespan under the record`);
      near(A.toHuman(k, vk, v.max), 122, 1e-9, `${k}/${vk}: oldest on record (${v.max} y) = 122, the oldest person`);
      eq(run(k, String(v.max), vk).parsed.ok, true, `${k}/${vk}: the record age is accepted`);
      eq(run(k, String(v.max + 0.1), vk).parsed.ok, false, `${k}/${vk}: past the record is refused`);
      check(/No vet chart/.test(A.methodLine(k, vk)), `${k}/${vk}: method line says it is scaled`);
    }
  }
  near(A.toHuman('horse', 'horse', 5), 15 + 3.5 * 65 / 25.5, 1e-9, 'horse 5 y ≈ 24 (matches common horse charts)');
  eq(run('horse', '5').humanText, '24', 'horse 5 shows 24');
  eq(run('parrot', '20').variant, 'budgie', 'parrot defaults to budgie');
  eq(run('turtle', '20').variant, 'slider', 'turtle defaults to slider');
  eq(run('hamster', '4.5').parsed.ok, true, 'hamster 4½ accepted'); eq(run('hamster', '5').parsed.ok, false, 'hamster 5 refused');
  eq(run('parrot', '30', 'budgie').parsed.error, 'The oldest known budgie lived to 29 years. Enter 0 to 29 years.', 'budgie limit names the budgie');
  eq(run('parrot', '30', 'macaw').parsed.ok, true, 'a 30-year-old macaw is fine');
  check(run('parrot', '25').human < 122, 'a 25-year-old budgie stays under the oldest person (no runaway scaling)');
  eq(run('turtle', '150', 'tortoise').parsed.ok, true, 'tortoise 150 accepted');
  near(A.toHuman('human', 'human', 42.5), 42.5, 0, 'human is the identity');
}

if (suites.includes('inverse')) {
  section('inverse: your age as an animal');
  for (const [k, s] of Object.entries(A.SPECIES)) for (const vk of Object.keys(s.variants)) {
    let worst = 0;
    for (let h = 0; h <= 110; h += 0.37) worst = Math.max(worst, Math.abs(A.toHuman(k, vk, A.fromHuman(k, vk, h)) - h));
    check(worst < 1e-9, `${k}/${vk}: toHuman(fromHuman(h)) = h`, `worst ${worst}`);
  }
  near(A.fromHuman('dog', 'medium', 25), 2.25, 1e-9, 'a 25-year-old = a 2¼-year-old medium dog');
  near(A.fromHuman('cat', 'cat', 25), 2.25, 1e-9, 'a 25-year-old = a 2¼-year-old cat');
  const r = run('human', '25');
  eq(r.others.map(o => o.species), ['dog', 'cat', 'horse', 'rabbit', 'hamster', 'parrot', 'turtle', 'goldfish'], 'human mode lists the eight animals in the old order');
  eq(r.others[0].text, '2 years 3 months', 'human 25 → dog 2 years 3 months');
  check(!run('human', '25').others.some(o => o.over), 'human 25 → nothing flagged beyond record');
  check(A.compute({species: 'human', age: '25', dogSize: 'giant'}).others[0].variant === 'giant', 'human mode compares with the chosen dog size');
  near(A.compute({species: 'human', age: '45', dogSize: 'giant'}).others[0].years, 5, 1e-9, 'a 45-year-old = a 5-year-old giant dog');
  const d = run('dog', '7');
  eq(d.others.find(o => o.species === 'human').text, '47 years', 'dog 7 lists Human 47 years');
}

if (suites.includes('parse')) {
  section('parse: what people type');
  const yes = [['7', 7], [' 7 ', 7], ['7.5', 7.5], ['7,5', 7.5], ['.5', 0.5], ['7.', 7], ['0', 0], ['3 years 6 months', 3.5],
    ['3y6m', 3.5], ['3 yrs, 6 mos', 3.5], ['3 years and 6 months', 3.5], ['8 months', 8 / 12], ['8mo', 8 / 12], ['18 months', 1.5],
    ['10 weeks', 70 / 365.25], ['3 wk', 21 / 365.25], ['45 days', 45 / 365.25], ['2 1/2', 2.5], ['2½', 2.5], ['1/2 year', 0.5],
    ['7 years old', 7], ['7 yo', 7], ['7 Jahre', 7], ['3 Jahre 6 Monate', 3.5], ['7 ans', 7], ['7 años', 7], [' 7 ', 7],
    ['７', 7], ['7 YEARS', 7]];
  for (const [t, y] of yes) { const p = A.parseAge(t); check(p.ok && Math.abs(p.years - y) < 1e-9, `reads ${JSON.stringify(t)} as ${y}`, JSON.stringify(p)); }
  const p6 = A.parseAge('6', 'months'); check(p6.ok && Math.abs(p6.years - 0.5) < 1e-12, 'bare 6 with the months unit = 0.5 y');
  const p1 = A.parseAge('1 year', 'months'); check(p1.ok && p1.years === 1, 'a typed unit beats the unit menu');
  const no = [['', /Enter an age/], ['   ', /Enter an age/], ['-3', /negative/], ['−3', /negative/], ['abc', /can’t read/],
    ['3 6', /units to each/], ['1e6', /isn’t a unit/], ['7 parsecs', /isn’t a unit/], ['1/0', /divides by zero/], ['7 ??', /can’t read/]];
  for (const [t, re] of no) { const p = A.parseAge(t); check(!p.ok && re.test(p.error), `refuses ${JSON.stringify(t)} with ${re}`, JSON.stringify(p)); }
  check(A.parseAge('').empty === true, 'empty is flagged as empty, not as an error');
  const big = A.parseAge('9'.repeat(400)); check(!big.ok, 'a 400-digit number is refused', JSON.stringify(big));
  eq(run('dog', '1000000').parsed.ok, false, '1e6 years refused with the record');
  const huge = '7 '.repeat(50000); const t0 = Date.now(); const hp = A.parseAge(huge); check(Date.now() - t0 < 50 && !hp.ok && /too long/.test(hp.error), 'a 100 kB paste is refused at once as too long');
}

if (suites.includes('output')) {
  section('output: numbers and sentences');
  eq(A.roundHuman(46.5), '47', 'rounds half up'); eq(A.roundHuman(0.4), '<1', 'under one shows <1'); eq(A.roundHuman(0), '0', 'zero shows 0');
  const fa = [[0, '0'], [1 / 365.25, '1 week'], [14 / 365.25, '2 weeks'], [1 / 12, '1 month'], [0.5, '6 months'], [1, '1 year'],
    [1.5, '1 year 6 months'], [2 + 1 / 12, '2 years 1 month'], [11.99, '12 years'], [25.4, '25 years']];
  for (const [y, t] of fa) eq(A.formatAge(y), t, `formatAge(${y})`);
  eq(A.ageAdj(7), 'a 7-year-old', 'a 7-year-old'); eq(A.ageAdj(8), 'an 8-year-old', 'an 8-year-old');
  eq(A.ageAdj(11), 'an 11-year-old', 'an 11-year-old'); eq(A.ageAdj(18), 'an 18-year-old', 'an 18-year-old');
  eq(A.ageAdj(1.8), 'a 1.8-year-old', 'a 1.8-year-old'); eq(A.ageAdj(8 / 12), 'an 8-month-old', 'an 8-month-old');
  eq(A.ageAdj(80), 'an 80-year-old', 'an 80-year-old'); eq(A.ageAdj(0.999), 'a 1-year-old', '11.99 months reads as a 1-year-old');
  eq(A.summary(run('dog', '7')), 'A 7-year-old medium dog is about 47 in human years (mature adult).', 'dog sentence');
  eq(A.summary(run('cat', '4,5 mo')), 'A 4.5-month-old cat is about 7 in human years (kitten).', 'half months are not rounded away');
  eq(A.formatAge(4.5 / 12, true), '4.5 months', 'formatAge keeps half months when echoing input');
  eq(A.formatAge(4.5 / 12), '5 months', 'lists use whole months');
  eq(A.summary(run('cat', '8 months')), 'An 8-month-old cat is about 13 in human years (junior).', 'cat sentence');
  eq(A.summary(run('parrot', '20', 'grey')), 'A 20-year-old African grey is about 40 in human years (middle-aged).', 'kind keeps its capital');
  eq(A.summary(run('human', '25')), 'A 25-year-old person is at the same stage of life as a medium dog of 2 years 3 months or a cat of 2 years 3 months.', 'human sentence');
  eq(A.summary(run('dog', 'abc')), '', 'no sentence for bad input');
  eq(A.summary(run('dog', '7'), true), 'A 7-year-old medium dog is about 47 in human years.', 'on-page sentence leaves the stage to its label');
  check(A.parseAge('7').hasUnit === false && A.parseAge('7 months').hasUnit === true, 'says whether a unit was typed');
  eq(A.parseAge('-3x').error, 'An age can’t be negative, and “x” isn’t a unit I know. Use years, months, weeks or days.', '-3x names both problems');
  eq(run('dog', '11', 'large').stage, 'Senior', 'large dog 11 = 72 → Senior');
  eq(run('parrot', '20', 'grey').stage, 'Middle-aged', 'scaled species use the human stage of the same age');
  near(run('parrot', '20', 'grey').seniorFrom, A.fromHuman('parrot', 'grey', 65), 1e-9, 'scaled species: senior where the human equivalent reaches 65');
  eq(run('dog', '0.25').stage, 'Puppy', 'dog 3 months → Puppy');
}

if (suites.includes('links')) {
  section('links: parameters in and out');
  eq(JSON.parse(JSON.stringify(A.readParams('?animal=dog&size=large&age=11'))), {species: 'dog', variant: 'large', age: '11'}, 'reads animal, size, age');
  eq(JSON.parse(JSON.stringify(A.readParams('?species=CAT&age=8%20months'))), {species: 'cat', age: '8 months'}, 'species= and case');
  eq(JSON.parse(JSON.stringify(A.readParams('?animal=dragon&size=huge'))), {}, 'unknown animal ignored');
  eq(JSON.parse(JSON.stringify(A.readParams('?animal=cat&size=large'))), {species: 'cat'}, 'size that does not belong is ignored');
  eq(JSON.parse(JSON.stringify(A.readParams('?animal=hamster&age=6&unit=weeks'))), {species: 'hamster', age: '6', unit: 'weeks'}, 'unit');
  eq(A.readParams('?age=' + 'x'.repeat(500)).age.length, 40, 'age from a link is capped');
  eq(A.linkParams({species: 'dog', variant: 'giant', age: ' 9 ', unit: 'years'}), '?animal=dog&size=giant&age=9', 'dog link');
  eq(A.linkParams({species: 'cat', variant: 'cat', age: '8', unit: 'months'}), '?animal=cat&age=8&unit=months', 'cat link with unit');
  eq(A.linkParams({species: 'parrot', variant: 'macaw', age: '30', unit: 'years'}), '?animal=parrot&kind=macaw&age=30', 'kind link');
  const back = A.readParams(A.linkParams({species: 'turtle', variant: 'box', age: '3 years 6 months', unit: 'years'}));
  eq(JSON.parse(JSON.stringify(back)), {species: 'turtle', variant: 'box', age: '3 years 6 months'}, 'round trip');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
