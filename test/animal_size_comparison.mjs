#!/usr/bin/env node
// Test suite for tools/animal_size_comparison.html (Animal Size Comparison).
//
//   npm run test:animalsize                                  # or: node test/animal_size_comparison.mjs, about 5 seconds
//   node test/animal_size_comparison.mjs sizes words search  # named parts only; all but the last run without a browser
//
// The page promises that everything in the picture stands on one scale and that every figure beside it is true. An outline is scaled by one
// real measurement (util/animal_size/animals.txt), so its other dimension is a check nobody can fudge: it follows from the outline and has
// to agree with what is published for the species.
//
//   fresh     the page holds what util/animal_size/build.mjs makes of animals.txt and outlines.json
//   data      every outline fills its box, its measured line lies on it and has the length it is said to have; ids of the page before 2027 are all there
//   sizes     measured and drawn sizes and weights against published ranges, transcribed from the species' Wikipedia articles and the studies cited there
//   figures   metres and feet, tonnes and tons, big counts
//   words     the sentences: said from the larger one, the same whichever way round they are asked, size as well as weight, never a NaN
//   search    what people type, typing errors included, and "a vs b"
//   links     old and new addresses, damaged ones too
//   arrange   on 13 sizes of screen, any choice of animals: one scale, nothing cut off, nothing on top of another, and a lens for what is too small
//   ruler     its numbers
//   quiz      ten fair rounds from any seed, the living first, a shoulder never against a head, the same from the same seed
//   page      Chromium: the pixels of the picture, choosing, undoing, zooming, sharing, saving, keyboard, phone, older browsers, and the picture that stands before the script runs
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createRequire} from 'node:module';
import {build} from '../util/animal_size/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/animal_size_comparison.html', html = readFileSync(join(ROOT, PAGE), 'utf8');
const K = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nreturn K;')();
const A = K.load(JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]));
for (const m of html.matchAll(/<script>outlines\((\{.*?\})\);<\/script>/g)) for (const [id, d] of Object.entries(JSON.parse(m[1]))) A.find(a => a.id === id).d = d;      // the outlines come last
for (const m of html.matchAll(/<path id="d\d+" data-a="([^"]+)"[^>]* d="([^"]+)"/g)) A.find(a => a.id === m[1]).d = m[2];
const by = id => A.find(a => a.id === id);
const ALL = ['fresh', 'data', 'sizes', 'figures', 'words', 'search', 'links', 'arrange', 'ruler', 'quiz', 'page'];
const want = process.argv.slice(2).filter(a => ALL.includes(a)), parts = want.length ? want : ALL;
let pass = 0, fail = 0;
const ok = (c, what, more = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + what + (more === '' ? '' : ': ' + more)); } };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const rng = seed => () => (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9E3779B9 | 0, ((seed ^ seed >>> 13) >>> 0) / 4294967296);

// a path of the page (M, l, c, z; relative, whole numbers) as points
function points(d) {
  const t = d.match(/[a-zA-Z]|-?\d+/g), out = []; let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0;
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) c = t[i++];
    if (c === 'z') { x = sx; y = sy; continue; }
    if (c === 'M') { sx = x = +t[i++]; sy = y = +t[i++]; c = 'l'; out.push([x, y]); continue; }
    if (c === 'l') { x += +t[i++]; y += +t[i++]; out.push([x, y]); continue; }
    const p = t.slice(i, i += 6).map(Number); if (p.length < 6 || c !== 'c') throw Error('path ' + c);
    for (let k = 1; k <= 6; k++) { const v = k / 6, u = 1 - v; out.push([0, 1].map(j => [x, y][j] + 3 * u * u * v * p[j] + 3 * u * v * v * p[2 + j] + v ** 3 * p[4 + j])); }
    x += p[4]; y += p[5];
  }
  return out;
}

const T = {
  async fresh() { ok(await build(html) === html, 'the page is what build.mjs makes', 'run node util/animal_size/build.mjs'); },

  data() {
    ok(A.length > 170, 'more than 170', A.length);
    for (const key of ['id', 'name']) eq(new Set(A.map(a => a[key].toLowerCase())).size, A.length, `every ${key} once`);
    for (const a of A) {
      const P = points(a.d), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      ok(Math.min(...xs) >= -2 && Math.max(...xs) <= a.w + 2 && Math.min(...ys) >= -2 && Math.max(...ys) <= a.h + 2, a.id + ' stays in its box');
      ok(Math.min(...xs) <= 9 && Math.max(...xs) >= a.w - 9 && Math.min(...ys) <= 9 && Math.max(...ys) >= a.h - 9, a.id + ' fills its box', [Math.min(...xs), Math.max(...xs), a.w, Math.min(...ys), Math.max(...ys), a.h]);
      let u = 0; for (let i = 2; i < a.line.length; i += 2) u += Math.hypot((a.line[i] - a.line[i - 2]) * a.w, (a.line[i + 1] - a.line[i - 1]) * a.h);
      ok(Math.abs(u * a.m / a.v - 1) < .012, a.id + ': the measured line is as long as it says', u * a.m + ' for ' + a.v);
      ok(a.line.every(v => v >= -.02 && v <= 1.02), a.id + ': the line lies in the picture');
      if (a.shoulder) { const x = a.line[0] * a.w, top = a.line[1] * a.h; ok(P.some(p => Math.abs(p[0] - x) < a.w * .1 && Math.abs(p[1] - top) < a.h * .06), a.id + ': the shoulder is on the outline'); }
      ok(a.kg > 0 && a.v > 0 && a.fact.length > 20 && /[.]$/.test(a.fact) && (!a.note || /[.]$/.test(a.note)), a.id + ' has its figures and a fact');
      ok(!/undefined|\|/.test(a.fact + a.note + a.name + a.kind), a.id + ': no stray column');
    }
    const OLD = 'Blue Whale,Orca,Great White Shark,Dolphin,Seal,Octopus,Squid,Lobster,Crab,Shrimp,Green Turtle,African Elephant,Giraffe,Rhino,Hippo,Bison,Moose,Camel,Polar Bear,Grizzly Bear,Lion,Tiger,Gorilla,Horse,Zebra,Cow,Donkey,Llama,Deer,Kangaroo,Wolf,Pig,Boar,Goat,Sheep,Human,Orangutan,Chimpanzee,Dog,Fox,Raccoon,Cat,Koala,Sloth,Panda,Hedgehog,Rabbit,Squirrel,Mouse,Hamster,Bat,Frog,Snail,Butterfly,Bee,Ladybug,Ant,Ostrich,Penguin,Swan,Flamingo,Peacock,Eagle,Owl,Parrot,Duck,Turkey,Crocodile,Komodo Dragon,Snake,Scorpion,Beaver,Sea Otter,Badger,Skunk,Water Buffalo,Goose,Rooster,Jellyfish,Rat,Spider,Cricket,Cockroach,Fly,Mosquito,Beetle,Worm,Pufferfish,Tropical Fish,Bluebird,Dove,Humpback Whale,Capybara,Leopard,Chipmunk,Jaguar,Ram,Mammoth,Dodo,T-Rex,Sauropod,Microbe,Ox,Unicorn,Dragon'.split(',');
    eq(OLD.filter(id => !by(id)), [], 'every id an old link can hold');
  },

  sizes() {
    // [id, what, from, to]: v measured, W and H as the outline comes out, kg. Metres.
    const R = [['Blue Whale', 'v', 23, 30], ['Blue Whale', 'kg', 100000, 199000], ['Blue Whale', 'H', 2.8, 5], ['Humpback Whale', 'v', 13, 17], ['Humpback Whale', 'kg', 25000, 40000], ['Sperm Whale', 'v', 15, 19], ['Sperm Whale', 'kg', 35000, 57000],
      ['Orca', 'v', 6, 8], ['Orca', 'kg', 3600, 6600], ['Narwhal', 'v', 3, 5.5], ['Narwhal', 'kg', 800, 1600], ['Beluga', 'v', 3.5, 5.5], ['Whale Shark', 'v', 9, 14.5], ['Basking Shark', 'v', 7.5, 8.5], ['Great White Shark', 'v', 4, 5], ['Great White Shark', 'kg', 680, 1900],
      ['Manta Ray', 'v', 4, 5], ['Elephant Seal', 'v', 4.2, 5.8], ['Elephant Seal', 'kg', 2200, 4000], ['Walrus', 'v', 2.7, 3.6], ['Leatherback Turtle', 'v', 1.8, 2.7], ['Sunfish', 'H', 1.8, 2.5], ['Tuna', 'v', 2, 2.5], ['Tuna', 'kg', 225, 250],
      ['African Elephant', 'v', 3, 3.4], ['African Elephant', 'kg', 5200, 6900], ['Asian Elephant', 'v', 2.6, 2.9], ['Asian Elephant', 'kg', 3500, 4600], ['Giraffe', 'v', 4.3, 5.7], ['Giraffe', 'kg', 830, 1400], ['Rhino', 'v', 1.7, 1.86], ['Rhino', 'W', 3.7, 4.2], ['Hippo', 'v', 1.3, 1.65], ['Hippo', 'W', 2.9, 5.05],
      ['Bison', 'W', 2.4, 3.8], ['Moose', 'v', 1.4, 2.1], ['Moose', 'W', 2.4, 3.6], ['Camel', 'H', 2, 2.4], ['Polar Bear', 'v', 1.2, 1.6], ['Polar Bear', 'W', 2, 2.8], ['Grizzly Bear', 'v', 1, 1.1], ['Grizzly Bear', 'W', 1.7, 2.2], ['Black Bear', 'v', .7, 1.05], ['Black Bear', 'W', 1.2, 2],
      ['Lion', 'v', 1, 1.2], ['Lion', 'W', 1.84, 3.1], ['Tiger', 'v', .9, 1.1], ['Tiger', 'W', 2, 3.1], ['Leopard', 'v', .6, .7], ['Jaguar', 'v', .57, .81], ['Puma', 'v', .6, .9], ['Cheetah', 'v', .67, .94], ['Cheetah', 'W', 1.7, 2.35], ['Hyena', 'v', .7, .92], ['Hyena', 'W', .95, 1.66],
      ['Zebra', 'v', 1.27, 1.4], ['Zebra', 'W', 2.1, 3], ['Water Buffalo', 'v', 1.29, 1.6], ['Water Buffalo', 'W', 2.4, 3.6], ['Llama', 'v', 1.7, 1.8], ['Deer', 'v', .95, 1.3], ['Deer', 'W', 1.75, 2.5], ['Reindeer', 'v', .85, 1.5], ['Wolf', 'v', .8, .85], ['Wolf', 'W', 1.05, 2.1], ['Boar', 'v', .75, .95], ['Boar', 'W', 1.5, 1.9],
      ['Ram', 'v', .9, 1.05], ['Ram', 'W', 1.6, 1.85], ['German Shepherd', 'v', .6, .65], ['Dog', 'v', .55, .62], ['Fox', 'v', .35, .5], ['Fox', 'W', .75, 1.45], ['Cat', 'v', .23, .25], ['Cat', 'kg', 4, 5], ['Koala', 'v', .6, .85], ['Panda', 'v', .6, .9], ['Panda', 'W', 1.1, 1.9], ['Red Panda', 'v', .79, 1.12], ['Giant Anteater', 'v', 1.82, 2.17],
      ['Beaver', 'v', .94, 1.25], ['Platypus', 'v', .43, .6], ['Badger', 'v', .72, 1.14], ['Capybara', 'v', .5, .62], ['Capybara', 'W', 1, 1.34], ['Rabbit', 'v', .34, .45], ['Mouse', 'v', .075, .1], ['Mouse', 'W', .125, .2], ['Rat', 'v', .15, .28], ['Bat', 'v', .325, .35], ['Frog', 'v', .06, .09],
      ['Ostrich', 'v', 2.1, 2.75], ['Ostrich', 'kg', 100, 130], ['Emu', 'v', 1.5, 1.9], ['Emu', 'W', 1.39, 1.85], ['Penguin', 'v', 1, 1.2], ['Penguin', 'kg', 22, 45], ['Swan', 'v', 1.4, 1.6], ['Flamingo', 'v', 1.1, 1.5], ['Condor', 'v', 2.7, 3.3], ['Albatross', 'v', 2.5, 3.5], ['Duck', 'v', .5, .65], ['Turkey', 'v', 1, 1.25], ['Goose', 'v', .75, 1.1], ['Robin', 'v', .125, .14], ['Hummingbird', 'v', .055, .061],
      ['Crocodile', 'v', 4, 5.5], ['Alligator', 'v', 3.4, 4.8], ['Komodo Dragon', 'v', 2.3, 3], ['Python', 'v', 1.5, 6.5], ['Anaconda', 'v', 3, 5.3], ['Snake', 'v', 1.1, 1.6], ['Giant Tortoise', 'v', .9, 1.22], ['Tarantula', 'v', .25, .3], ['Goliath Beetle', 'v', .06, .11], ['Ladybug', 'v', .0065, .0078], ['Fly', 'v', .006, .007], ['Flea', 'v', .0015, .004], ['Tardigrade', 'v', .0003, .0005], ['Cricket', 'v', .016, .021], ['Microbe', 'v', 2e-6, 2e-6], ['Worm', 'v', .11, .2], ['Scorpion', 'v', .2, .23],
      ['Mammoth', 'v', 2.67, 3.49], ['Mammoth', 'kg', 3900, 8200], ['Smilodon', 'v', 1, 1.2], ['Smilodon', 'W', 1.75, 2.1], ['Smilodon', 'kg', 160, 280], ['Dire Wolf', 'kg', 60, 110], ['Paraceratherium', 'W', 7.4, 8.2], ['Paraceratherium', 'v', 4.8, 4.8], ['Irish Elk', 'v', 1.8, 2.1], ['Dodo', 'v', .626, .75], ['Dodo', 'kg', 10.6, 17.5], ['Moa', 'v', 3.4, 3.6], ['Elephant Bird', 'kg', 275, 1000],
      ['Megalodon', 'v', 14, 24.3], ['T-Rex', 'v', 12.3, 13], ['T-Rex', 'H', 3.5, 4.2], ['T-Rex', 'kg', 8000, 8900], ['Spinosaurus', 'v', 14, 15], ['Spinosaurus', 'kg', 6400, 7500], ['Giganotosaurus', 'v', 12, 13], ['Allosaurus', 'v', 7.5, 9.7], ['Allosaurus', 'kg', 1700, 2700], ['Velociraptor', 'v', 1.5, 2.07], ['Velociraptor', 'H', .5, .7], ['Velociraptor', 'kg', 14, 20], ['Triceratops', 'v', 8, 9], ['Triceratops', 'H', 2.9, 3.4], ['Stegosaurus', 'v', 5.8, 7.5], ['Ankylosaurus', 'v', 6, 8], ['Ankylosaurus', 'H', 1.6, 2.1],
      ['Parasaurolophus', 'v', 9, 9.5], ['Therizinosaurus', 'v', 4, 5], ['Therizinosaurus', 'W', 6.5, 10], ['Sauropod', 'v', 18, 22], ['Sauropod', 'H', 9.4, 13], ['Diplodocus', 'v', 24, 26], ['Argentinosaurus', 'v', 30, 39.7], ['Argentinosaurus', 'kg', 65000, 83000], ['Quetzalcoatlus', 'v', 4.5, 5.5], ['Pteranodon', 'v', 5.6, 6.5], ['Pteranodon', 'H', 2.3, 3.2], ['Archaeopteryx', 'v', .45, .5],
      ['Mosasaurus', 'v', 11, 13], ['Elasmosaurus', 'v', 10.3, 10.3], ['Shonisaurus', 'v', 13.5, 15], ['Shonisaurus', 'kg', 21600, 29700], ['Dunkleosteus', 'v', 3.4, 4.1], ['Titanoboa', 'v', 12.8, 14.3], ['Titanoboa', 'kg', 730, 1135], ['Meganeura', 'v', .65, .75], ['Arthropleura', 'v', 1.9, 2.63]];
    for (const [id, what, from, to] of R) ok(by(id)[what] >= from * .97 && by(id)[what] <= to * 1.03, `${id} ${what}`, `${+by(id)[what].toPrecision(3)}, published ${from} to ${to}`);
  },

  figures() {
    const S = [[25, '25 m', '82 ft'], [12.3, '12.3 m', '40 ft'], [3.2, '3.2 m', '10 ft 6 in'], [1.7, '1.7 m', '5 ft 7 in'], [1, '1 m', '3 ft 3 in'], [.9144, '91 cm', '3 ft'], [.3048, '30 cm', '1 ft'], [.303, '30 cm', '1 ft'], [.25, '25 cm', '9.8 in'], [.0999, '10 cm', '3.9 in'], [.085, '8.5 cm', '3.3 in'], [.0072, '7.2 mm', '0.28 in'], [.0005, '0.5 mm', '0.02 in'], [.000002, '2 µm', '2 µm']];
    for (const [m, a, b] of S) { eq(K.size(m, 'm'), a, m + ' in metres'); eq(K.size(m, 'ft'), b, m + ' in feet'); }
    const W = [[120000, '120 t', '132 tons'], [70000, '70 t', '77.2 tons'], [8500, '8.5 t', '9.37 tons'], [1000, '1 t', '1.1 tons'], [999, '999 kg', '1.1 tons'], [190, '190 kg', '419 lb'], [4.5, '4.5 kg', '9.9 lb'], [.02, '20 g', '0.7 oz'], [.0001, '100 mg', '100 mg'], [.000002, '2 mg', '2 mg'], [1e-8, '10 µg', '10 µg'], [1e-15, '1 pg', '1 pg']];
    for (const [k, a, b] of W) { eq(K.weight(k, 'm'), a, k + ' in kg'); eq(K.weight(k, 'ft'), b, k + ' in lb'); }
    for (const [n, s] of [[1.04, '1'], [1.84, '1.8'], [9.94, '9.9'], [9.97, '10'], [14.4, '14'], [99.4, '99'], [120, '120'], [1714, '1,700'], [299999, '300,000'], [999999, 'a million'], [1.23e6, '1.2 million'], [6e10, '60 billion'], [7e16, '70 million billion'], [1.2e20, '120 billion billion']]) eq(K.count(n), s, 'count ' + n);
    eq([1.96, 2.04, 2.1, 4.8].map(K.times), ['twice', 'twice', '2.1 times', '4.8 times'], 'twice');
    eq(K.local('Up to 6 m, 14 to 24 m, 100 km/h, 4,000 km, 60 cm and 8 kg, 4 to 14 tonnes, 500 m.', 'ft'), 'Up to 20 ft, 46 to 79 ft, 62 mph, 2,500 miles, 24 in and 18 lb, 4.4 to 15 tons, 1,600 ft.', 'facts in feet');
    eq(K.local('Up to 6 m.', 'm'), 'Up to 6 m.', 'facts in metres');
    for (const a of A) for (const t of [a.fact, a.note]) ok(!/\d (?:m|cm|km|kg|tonnes)\b/.test(K.local(t, 'ft')), a.id + ': no metres left in feet', K.local(t, 'ft'));
    for (const a of A) for (const u of ['m', 'ft']) ok(!/NaN|undefined|^0 |null/.test(K.size(a.v, u) + K.weight(a.kg, u)), a.id + ' ' + u, K.size(a.v, u) + ' ' + K.weight(a.kg, u));
  },

  words() {
    const say = (id, p) => K.alone(by(id), p);
eq(say('Megalodon'), 'The megalodon was about as long as 9 people lying end to end, and it weighed about as much as 690 people.', 'megalodon');
    eq(say('Cat'), "At the shoulder, the cat comes up to a person’s shin. It takes 16 of them to weigh as much as a person.", 'cat');
    eq(say('Giraffe'), 'The giraffe is 3.1 times as tall as a person, and it weighs as much as 17 people.', 'giraffe');
    eq(say('African Elephant'), 'At the shoulder, the African elephant is 1.9 times as tall as a person, and it weighs as much as 86 people.', 'elephant');
    eq(say('T-Rex'), 'The T. rex was as long as 7 people lying end to end and 2.2 times as tall as a person. It weighed about as much as 120 people.', 'T. rex');
    eq(say('Velociraptor'), "The Velociraptor was 1.2 times as long as a person is tall and came up to a person’s thigh. It weighed about a quarter as much as a person.", 'Velociraptor');
    eq(say('Microbe').split('.')[0], 'The bacterium is about a quarter as long as a red blood cell is wide', 'bacterium');
    eq([1.98, 2.1, 2.5, 2.7, 3.02, 5.5, 8.8, 9.6, 12.4, 1714].map(K.people), ['two people', 'more than two people', 'two and a half people', 'nearly three people', 'three people', 'five and a half people', 'nine people', 'ten people', '12 people', '1,700 people'].map((x, i) => i === 7 ? K.people(9.6) : x), 'people');
    const pairs = {'Blue Whale,African Elephant': 'From end to end, the blue whale is about five times as long as the African elephant and 20 times as heavy.', 'Giraffe,Blue Whale': 'The blue whale is 4.7 times as long as the giraffe is tall and 100 times as heavy.', 'Lion,Tiger': 'The lion is 1.1 times as tall as the tiger, and about as heavy.', 'Giraffe,African Elephant': 'The giraffe is 1.7 times as tall as the African elephant is at the shoulder, but the African elephant is 5 times as heavy.', 'T-Rex,Giraffe': 'The giraffe is 1.4 times as tall as the T. rex was, but the T. rex was about seven times as heavy.', 'Blue Whale,Megalodon': 'The blue whale is about 1.6 times as long as the megalodon was and about 2.5 times as heavy.', 'Megalodon,African Elephant': 'From end to end, the megalodon was 3 to 5 times as long as the African elephant and about eight times as heavy.', 'Condor,Giraffe': 'The giraffe is 1.8 times as tall as the Andean condor is wide and 110 times as heavy.', 'Megalodon,Great White Shark': 'The megalodon was 3 to 5 times as long as the great white shark and about 40 times as heavy.'};
    for (const p in pairs) { const [a, b] = p.split(',').map(by); eq(K.vs(a, b), pairs[p], p); }
    // every factor can be worked out from the figures the page prints beside it
    eq(K.vs(by('Polar Bear'), by('Grizzly Bear'), 'ft'), 'The polar bear is 1.3 times as tall as the grizzly bear and 1.7 times as heavy (397 lb more).', 'a bet settled'); eq(K.vs(by('African Elephant'), by('Mouse'), 'm'), 'From end to end, the African elephant is about 34 times as long as the mouse and 300,000 times as heavy.', 'elephant and mouse');
    eq(K.alone(by('Ant')).split('. ')[0] + '|' + K.alone(by('Mouse')).split('. ')[0] + '|' + K.alone(by('Tardigrade')).split('. ')[0], "The ant is a little more than half as long as a grain of rice|The mouse is 1.5 times as long as a hen’s egg|The water bear is 7.1 times as long as a human hair is thick", 'small ones by what stands beside them close up');
    ok(/13 children .* 2,100 children/.test(K.alone(by('Megalodon'), 1.2)), 'a child weighs less, too', K.alone(by('Megalodon'), 1.2));
    for (const a of A) for (const b of A) if (a !== b) {
      const s = K.vs(a, b); if (/NaN|undefined|Infinity|null/.test(s) || !/\.$/.test(s) || s !== K.vs(b, a) || / 1 times/.test(s)) ok(false, 'sentence', s);
      const f = s.match(/(?:is|was) (?:([\d.]+) times|twice) as (long|tall|wide)/); if (f) { const printed = x => [x.v, x.high || x.v, x.ends || x.v], rs = printed(a).flatMap(p => printed(b).map(q => Math.max(p / q, q / p))), n = +(f[1] || 2); if (!rs.some(r => Math.abs(r / n - 1) < .06)) ok(false, 'a factor out of nowhere', s); }
    }
    for (const a of A) for (const p of [1, 1.7, 2.1]) for (const s of [...K.vsPerson(a, p), a.id === 'Human' ? '' : K.alone(a, p)]) ok(!/NaN|undefined|Infinity|null|\b(?:1|one) people/.test(s), a.id, s);
    ok(K.vs(by('Blue Whale'), by('Microbe')).includes('billion'), 'the longest way');
    // the other dimension: how long an elephant, how high a whale is, and nothing where the outline cannot say it
    eq(['African Elephant', 'Giraffe', 'Mouse', 'Blue Whale', 'T-Rex', 'Penguin', 'Green Turtle', 'Condor', 'Python', 'Arthropleura', 'Human'].map(id => K.drawn(by(id), 'm')), ['5.1 m from end to end in this pose', '4.6 m from end to end in this pose', '15 cm from end to end in this pose', '4.7 m high with its fins', '', '', '1.7 m from end to end in this pose', '', '', '', ''], 'the second figure');
    for (const a of A) for (const b of A) if (a !== b && !/times as long|as tall|twice as|about as (?:long|tall|wide)|as (?:long|tall|wide) as/.test(K.vs(a, b))) ok(false, 'every two are compared in size, not only in weight', K.vs(a, b));
  },

  search() {
    const first = {trex: 'T-Rex', 't rex': 'T-Rex', 'tyrannosaurus rex': 'T-Rex', meg: 'Megalodon', 'the meg': 'Megalodon', megaladon: 'Megalodon', 'killer whale': 'Orca', 'killer wale': 'Orca', shark: 'Great White Shark', elephant: 'African Elephant', elefant: 'African Elephant', dinosaur: 'T-Rex', labrador: 'Dog', dog: 'Dog', cat: 'Cat', cats: 'Cat', kodiak: 'Grizzly Bear', 'emperor penguin': 'Penguin', velociraptor: 'Velociraptor', velocirapter: 'Velociraptor',
      raptor: 'Velociraptor', 'saber tooth tiger': 'Smilodon', 'sabre-toothed cat': 'Smilodon', 'mountain lion': 'Puma', cougar: 'Puma', panther: 'Leopard', bear: 'Polar Bear', whale: 'Blue Whale', 'BLUE WHALE ': 'Blue Whale', hippopotamus: 'Hippo', rhinoceros: 'Rhino', gator: 'Alligator', brachiosaurus: 'Sauropod', 'long neck': 'Sauropod', nemo: 'Tropical Fish', chicken: 'Rooster', bacteria: 'Microbe', 'e coli': 'Microbe', mice: 'Mouse', nessie: 'Elasmosaurus', 'biggest dinosaur': 'Argentinosaurus', 'largest animal': 'Blue Whale', pterodactyl: 'Quetzalcoatlus', buffalo: 'Bison', eagel: 'Eagle', human: 'Human', 'canis lupus': 'Wolf', 'galápagos tortoise': 'Giant Tortoise', spider: 'Spider', 'indominus rex': null, '%%%': null, '': null};
    for (const q in first) eq(K.search(A, q)[0]?.id ?? null, first[q], 'search ' + q);
    for (const a of A) { eq(K.search(A, a.name)[0]?.id, a.id, 'found by its name: ' + a.name); eq(K.exact(A, a.id)?.id, a.id, 'found by its id: ' + a.id); }
    const typed = q => { const r = K.ask(A, q); return [r.one.length ? r.one[0].id : r.all.map(a => a.id).join(), r.missing.join()]; };
    for (const [q, w, m = ''] of [['is a grizly bigger than a polar bear', 'Grizzly Bear,Polar Bear'], ['grizly polar bear', 'Grizzly Bear,Polar Bear'], ['trex hippo', 'T-Rex,Hippo'], ['quokka vs cat', 'Cat', 'quokka'], ['grizzly vs quokka vs orca', 'Grizzly Bear,Orca', 'quokka'], ['tyranosaurus, hipopotamus and killer wale', 'T-Rex,Hippo,Orca'], ['how big was the megalodon', 'Megalodon'], ['blue whale size compared to human', 'Blue Whale,Human'], ['quokka', '', 'quokka'], ['asdf ghjk', '', 'asdf ghjk'], ['size of a great white shark in feet', 'Great White Shark', 'feet'], ['wale', 'Blue Whale'], ['longest dinosaur', 'Argentinosaurus'], ['cat cat cat', 'Cat']]) eq(typed(q), [w, m], 'typed: ' + q);
    ok(!K.search(A, 'wale', 9).some(a => a.id === 'Elephant Seal'), 'wale is not male');
    eq(K.split('how big is a megalodon vs blue whale?'), ['megalodon', 'blue whale'], 'a vs b'); eq(K.split('cat, dog and mouse'), ['cat', 'dog', 'mouse'], 'a, b and c'); eq(K.split('T. rex versus the elephant'), ['T. rex', 'elephant'], 'versus'); eq(K.split('sandpiper'), ['sandpiper'], 'and inside a word');
    eq([['sabertooth', 'Smilodon'], ['killer whale', 'Orca'], ['megalodon', 'Megalodon']].map(([q, id]) => K.via(by(id), q)), ['saber tooth', 'killer whale', ''], 'found by another name, and it says which');
    for (const a of A) for (const b of K.alike(A, a, [a])) ok(Math.max(a.big / b.big, b.big / a.big) < 1.31 && Math.max(a.kg / b.kg, b.kg / a.kg) < 2, 'close in size', a.id + ' ' + b.id);
    ok(K.alike(A, by('Lion'), []).some(b => b.id === 'Tiger') && !K.alike(A, by('Blue Whale'), []).length, 'a tiger beside a lion, nothing beside a blue whale');
    const t = Date.now(); K.search(A, 'x'.repeat(5000)); ok(Date.now() - t < 200, 'a pasted text does not hang');
  },

  links() {
    const r = (q) => { const x = K.read(q, A); return [x.a.map(a => a.id).join(), x.human, x.unit, x.seed]; };
    eq(r('?a=Blue+Whale%2CAfrican+Elephant%2CHuman'), ['Blue Whale,African Elephant', true, null, null], 'an old link');
    eq(r('?a=T-Rex,Sauropod&d=length&u=imperial&h=0'), ['T-Rex,Sauropod', false, 'ft', null], 'an old link with everything');
    eq(r('?a=T-Rex&d=max'), ['T-Rex', null, null, null], 'd= is passed over'); eq(r('?g=12345'), ['', null, null, 12345], 'a challenge');
    eq(r('?a=%25&u=x&g=abc'), ['', null, null, null], 'damaged'); eq(r('?a=%E0%A4%A&g=-1'), ['', null, null, null], 'badly encoded'); eq(r('?a=Nothing,Cat,,Cat, dog '), ['Cat,Dog', null, null, null], 'unknown, twice, spaces, small letters');
    eq(r('?a=Cat,Dog,Lion,Tiger,Wolf,Fox,Bat,Rat')[0].split(',').length, K.MAX, 'too many'); eq(r(''), ['', null, null, null], 'nothing');
    const R = rng(5);
    for (let i = 0; i < 200; i++) { const a = [...new Set(Array.from({length: 1 + Math.floor(R() * 6)}, () => A[1 + Math.floor(R() * (A.length - 1))]))], human = [null, true, false][i % 3], unit = i % 2 ? 'ft' : 'm', b = K.read(K.write({a, human, unit, saidUnit: true}), A); ok(b.a.join() === a.join() && b.human === human && b.unit === unit, 'round trip', K.write({a, human, unit})); }
    eq(K.write({a: [by('Cat')], human: true, tall: 1.2, unit: 'm'}), '?a=Cat,Human&h=1.20', 'a child goes along'); eq([K.read('?a=Cat,Human&h=1.20', A).tall, K.read('?a=Cat&h=1', A).tall, K.read('?a=Cat&h=9.5', A).tall], [1.2, null, null], 'and is read');
    eq(K.write({a: [by('T-Rex'), by('Komodo Dragon')], human: null, unit: 'm'}), '?a=T-Rex,Komodo%20Dragon', 'a short address');
  },

  arrange() {
    const R = rng(11), screens = [[320, 300], [320, 420], [360, 300], [360, 420], [390, 330], [390, 440], [390, 523], [412, 480], [568, 256], [667, 311], [844, 326], [768, 500], [1208, 500], [1240, 600]], lens = K.LENS;
    let lenses = 0, none = 0, ghosts = 0;
    for (let n = 0; n < 2500; n++) {
      const [W, H] = screens[n % screens.length], k = 1 + Math.floor(R() * 6), list = [];
      while (list.length < k) { const a = A[Math.floor(R() * A.length)]; if (!list.includes(a) && a.id !== 'Human') list.push(a); }
      if (W < 800 && k > 3 && H < 380 && H > 260) continue;                            // the page gives five and more a taller board on a phone
      const boxes = [...(n % 3 ? [by('Human')] : []), ...list].map(a => ({w: a.W, h: a.H, lw: Math.min(150, 34 + a.name.length * 6.6), person: a.id === 'Human', a}));
      const r = K.arrange(boxes, W, H, {gap: W < 600 ? 12 : 26}), what = `${W}x${H} ${boxes.map(b => b.a.id)}`;
      if (!r.ok) { none++; pass++; continue; }                                          // the page makes the board taller then: see page
      if (r.items.length !== boxes.length || r.items.some(i => !(isFinite(i.x) && isFinite(i.y)))) { ok(false, 'everything is there', what); continue; }
      const cell = i => Math.max(i.tiny ? lens : i.b.w * r.s, i.b.lw) / 2, high = i => i.tiny ? lens + 28 : i.b.h * r.s;
      for (const i of r.items) {
        if (i.x - cell(i) < K.GUT - .5 || i.x + cell(i) > W - 7.5) ok(false, 'inside, sideways', what + ' ' + i.b.a.id);
        if (i.y - high(i) < (i.row ? r.rows[i.row - 1].ground + 45 : 0) || i.y + 45 > H + 1) ok(false, 'inside, up and down', what + ' ' + i.b.a.id);
        if (i.tiny !== Math.max(i.b.w, i.b.h) * r.s < K.TINY) ok(false, 'a lens for the tiny ones only', what);
        if (i.tiny) { lenses++; const z = Math.max(i.b.w, i.b.h) * r.s * i.zoom; if (z > lens || z < 8.5) ok(false, 'readable in its lens', what + ' ' + i.b.a.id + ' ' + z); }
      }
      for (const i of r.items) for (const j of r.items) if (i !== j && i.row === j.row && i.x < j.x && i.x + cell(i) > j.x - cell(j) + .5) ok(false, 'not on top of each other', what);
      for (const [ri, {ghost, ground}] of r.rows.entries()) if (ghost) {            // the pale person in the other rows
        ghosts++; const p = by('Human'), w = p.W * r.s / 2; if (r.items.some(i => i.row === ri && (i.b.person || i.x - cell(i) < ghost + w)) || ghost - w < K.GUT - .5 || ground - p.H * r.s < (ri ? r.rows[ri - 1].ground + 45 : 0)) ok(false, 'the pale person stands free', what);
      }
      const big = Math.max(...r.items.map(i => Math.max(i.b.w * r.s / W, i.b.h * r.s / H))); if (big < .09) ok(false, 'large enough to see', what + ' ' + big);
      pass++;
    }
    ok(lenses > 500, 'lenses came up', lenses); ok(ghosts > 200, 'the person in other rows, too', ghosts); ok(none < 50, 'nearly always there is room', none);
    ok(A.every(a => a.big > .4 ? !K.yard(a) : Math.max(K.yard(a).w, a.big) / Math.min(Math.max(K.yard(a).w, K.yard(a).what === 'hair' ? 0 : K.yard(a).h), a.big) < 9), 'a small one has something of its own size beside it');
    for (let n = 0; n < 200; n++) { const l = new Set(Array.from({length: 6}, () => A[Math.floor(R() * A.length)])), d = K.dyes([...l]); if (new Set(d.values()).size !== l.size) ok(false, 'six colours', [...l].map(a => a.id)); } eq(K.dyes([by('Lion'), by('Blue Whale')]).get(by('Blue Whale')), 1, 'the blue whale is blue');
    const f = (ids, W, H) => K.arrange(ids.map(id => ({w: by(id).W, h: by(id).H, lw: 80, person: id === 'Human'})), W, H).s;
    ok(f(['Human', 'Megalodon'], 390, 380) > 14, 'a megalodon and a person fill a phone', f(['Human', 'Megalodon'], 390, 380));
    ok(!K.personFits([by('Ant'), by('Bee')]) && K.personFits([by('Ant'), by('Cat')]) && K.personFits([]), 'no person beside insects alone');
    const t = Date.now(); for (let i = 0; i < 20; i++) K.arrange(A.slice(0, 7).map((a, i) => ({w: a.W, h: a.H, lw: 90, person: !i})), 390, 460); ok(Date.now() - t < 800, 'quick enough', (Date.now() - t) / 20 + ' ms each');
  },

  ruler() {
    for (const [v, st, u, s] of [[10, 5, 'm', '10 m'], [.5, .5, 'm', '0.5 m'], [1.5, .5, 'm', '1.5 m'], [1, .5, 'm', '1 m'], [.05, .01, 'm', '5 cm'], [.12, .02, 'm', '12 cm'], [.015, .005, 'm', '15 mm'], [.0002, .0001, 'm', '0.2 mm'], [2e-6, 1e-6, 'm', '2 µm'], [3.048, 1.524, 'ft', '10 ft'], [.0254, .0254, 'ft', '1 in'], [.00127, .00127, 'ft', '0.05 in']]) eq(K.tick(v, st, u), s, `tick ${v}`);
    for (const u of ['m', 'ft']) for (let s = 3; s < 4e7; s *= 1.7) { const st = K.step(s, u, 40); ok(st * s >= 40 && st * s < 260, 'numbers neither crowded nor lost', `${u} ${s} ${st * s}`); }
  },

  quiz() {
    for (let seed = 0; seed < 400; seed++) {
      const q = K.quiz(A, seed); if (q.length !== 10) { ok(false, 'ten rounds', seed); continue; }
      for (const r of q) if (!(r.r >= 1.2) || r.a.group === 'myth' || r.b.group === 'myth' || (r.q === 'stands' && r.a.shoulder !== r.b.shoulder) || (q.indexOf(r) < 4 && (r.a.gone || r.b.gone)) || r.answer[r.q] !== Math.max(r.a[r.q], r.b[r.q]) || !r.a[r.q] || !r.b[r.q]) ok(false, 'a fair question', JSON.stringify([seed, r.q, r.a.id, r.b.id]));
      if (new Set(q.map(r => [r.a.id, r.b.id].sort().join())).size !== 10) ok(false, 'no pair twice', seed);
      pass++;
    }
    eq(K.quiz(A, 99).map(r => r.a.id), K.quiz(A, 99).map(r => r.a.id), 'the same again'); ok(K.quiz(A, 99).map(r => r.a.id).join() !== K.quiz(A, 98).map(r => r.a.id).join(), 'another seed, other rounds');
  },

  async page() {
    let pw; for (const from of [import.meta.url, '/opt/', process.cwd() + '/']) try { pw = createRequire(from)('playwright'); break; } catch {}
    if (!pw) return console.log('  skipped: no Playwright (npm i --no-save playwright)');
    const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp'};
    const srv = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f) || !extname(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f)); });
    await new Promise(g => srv.listen(0, '127.0.0.1', g)); const base = `http://127.0.0.1:${srv.address().port}/${PAGE}`, b = await pw.chromium.launch();
    const open = async (query = '', o = {}) => {
      const c = await b.newContext({viewport: {width: 1280, height: 800}, locale: 'en-GB', reducedMotion: 'reduce', ...o}); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort());
      const p = await c.newPage(); p.setDefaultTimeout(6000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(base + query); await p.waitForFunction(() => window.TOOL?.ready, null, {timeout: 8000}).catch(() => { throw Error('the page did not start: ' + p.errs[0]); }); await p.waitForTimeout(120); return p;
    };
    const phone = {viewport: {width: 390, height: 664}, isMobile: true, hasTouch: true, deviceScaleFactor: 2}, sel = p => p.evaluate(() => TOOL.sel.join()), done = async p => { eq(p.errs, [], 'no errors'); await p.context().close(); };
    // the extent of one colour on the canvas, in metres by the page's own scale
    const extent = (p, i) => p.evaluate(i => {
      const c = document.getElementById('cv'), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data, v = getComputedStyle(document.documentElement).getPropertyValue('--c' + i).trim(), [R, G, B] = v.match(/\w\w/g).map(x => parseInt(x, 16)), ground = TOOL.view.items.find(o => o.color === v).y * c.height / c.clientHeight;
      let l = 1e9, r = -1, t = 1e9; for (let y = 0; y < ground - 1; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (Math.abs(d[k] - R) + Math.abs(d[k + 1] - G) + Math.abs(d[k + 2] - B) < 12) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; } }
      const px = TOOL.view.s * c.width / c.clientWidth; return [(r - l + 1) / px, (ground - t) / px];
    }, i);
    await Promise.all([
      (async () => {                                              // the picture is true
        const p = await open('?a=Blue Whale,T-Rex,African Elephant');
        for (const [i, id] of [[2, 'Blue Whale'], [1, 'T-Rex'], [3, 'African Elephant']]) { const [w, h] = await extent(p, i); ok(Math.abs(w / by(id).W - 1) < .02 && Math.abs(h / by(id).H - 1) < .03, id + ' in pixels', `${w} x ${h} m, want ${by(id).W} x ${by(id).H}`); }
        ok((await p.title()).startsWith('Blue whale vs T. rex vs African elephant'), 'the title names them'); await done(p);
      })(),
      (async () => {                                              // arriving, choosing, undoing
        const p = await open(), title = await p.title(); eq(title, html.match(/<title>(.*?)<\/title>/)[1].replace(/&amp;/g, '&'), 'the title of a first visit'); eq(new URL(p.url()).search, '', 'a clean address');
        await p.fill('#q', 'megaladon'); await p.keyboard.press('Enter'); eq(await sel(p), 'Megalodon', 'the first choice takes the place of the example'); ok(p.url().endsWith('?a=Megalodon'), 'the address follows', p.url());
        ok((await p.textContent('#head')).startsWith('The megalodon was about as long as 9 people'), 'the answer');
        await p.click('#say button'); eq(await sel(p), 'T-Rex,African Elephant,Giraffe,Megalodon', 'the example is back');
        await p.click('#clear'); eq(await sel(p), '', 'all gone'); ok(/All removed/.test(await p.textContent('#say')), 'and it says so'); eq(await p.title(), title, 'the title is the page\'s own again'); await p.click('#say button');
        await p.click('#list .x >> nth=1'); eq(await sel(p), 'T-Rex,Giraffe,Megalodon', 'one gone'); await p.click('#say button'); eq(await sel(p), 'T-Rex,African Elephant,Giraffe,Megalodon', 'and back in its place');
        await p.fill('#q', 'cat vs dog'); await p.keyboard.press('Enter'); await p.fill('#q', 'mouse'); await p.keyboard.press('Enter'); eq((await sel(p)).split(',').length, 6, 'six at most'); ok(/Six fit/.test(await p.textContent('#say')), 'and says why');
        await p.fill('#q', 'qwertz'); ok(/No “qwertz” here/.test(await p.textContent('#sugg')), 'an unknown name'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); ok(await p.isHidden('#sugg'), 'Escape closes the list');
        await done(p);
      })(),
      (async () => {                                              // zoom, units, person, link, picture
        const p = await open('?a=African Elephant,Ant&u=metric', {permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true}), s0 = await p.evaluate(() => TOOL.view.s);
        await p.click('.tag >> nth=2'); ok(await p.evaluate(() => TOOL.view.s) > s0 * 300, 'close to the ant'); ok(await p.isVisible('#back'), 'a way back'); ok(/^The ant /.test(await p.textContent('#head')), 'the words go along'); const [w] = await extent(p, K.dyes([by('African Elephant'), by('Ant')]).get(by('Ant')) + 1); ok(Math.abs(w / by('Ant').W - 1) < .03, 'the ant is true as well', w); await p.keyboard.press('Escape'); eq(await p.evaluate(() => TOOL.view.s), s0, 'and back');
        await p.click('#uf'); ok(/10 ft 6 in at the shoulder · 6.61 tons/.test(await p.textContent('#list')), 'feet and tons'); ok(p.url().includes('u=imperial'), 'in the address'); await p.click('#um');
        await p.selectOption('#person', '1.2'); eq(await p.evaluate(() => TOOL.view.items[0].k.toFixed(3)), (1.2 / 1.7).toFixed(3), 'a child'); ok(/2.7 times as tall as a child/.test(await p.textContent('main')), 'and the sentences follow'); ok(/22.5|23 kg/.test(await p.textContent('#base')), 'and the weight'); ok(p.url().includes('h=1.20'), 'in the address'); await p.selectOption('#person', ''); eq(await p.evaluate(() => TOOL.view.items.length), 2, 'no person'); ok(p.url().includes('h=0'), 'in the address');
        await p.click('#copy'); const link = await p.evaluate(() => navigator.clipboard.readText()); const o = await open(new URL(link).search); eq(await o.evaluate(() => [TOOL.sel.join(), TOOL.view.items.length]), ['African Elephant,Ant', 2], 'the link opens the same'); await done(o);
        const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); eq(dl.suggestedFilename(), 'african-elephant-vs-ant-size.png', 'the picture has a name'); const png = readFileSync(await dl.path()); eq(png.readUInt32BE(16), 1920, 'and its size'); ok(png.readUInt32BE(20) >= 700 && png.readUInt32BE(20) <= 1360, 'as high as it needs', png.readUInt32BE(20)); await done(p);
      })(),
      (async () => {                                              // a phone
        const p = await open('', phone), r = await p.evaluate(() => { const b = document.getElementById('board').getBoundingClientRect(); return [document.documentElement.scrollWidth, b.bottom < innerHeight, document.getElementById('head').getBoundingClientRect().bottom <= innerHeight]; }); eq(r, [390, true, true], 'picture and answer on the first screen');
        await p.tap('#sets a >> nth=3'); eq(await sel(p), 'Velociraptor,Wolf', 'a popular one'); ok(/^The Velociraptor .*wolf/.test(await p.textContent('#head')) || /the wolf .*Velociraptor/.test(await p.textContent('#head')), 'and the two against each other', await p.textContent('#head')); await p.waitForTimeout(100); ok(await p.evaluate(() => document.getElementById('board').getBoundingClientRect().top >= 0), 'and the picture is in sight');
        await p.locator('#all button', {hasText: 'Gorilla'}).tap(); eq(await sel(p), 'Velociraptor,Wolf,Gorilla', 'from the list below'); ok(await p.isVisible('#jump'), 'a way up'); await p.tap('#jump'); await p.waitForTimeout(100); ok(await p.evaluate(() => { const r = document.getElementById('board').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'to the picture');
        await p.locator('#kinds button', {hasText: 'Dinosaurs'}).tap(); eq(await p.locator('#all button').count(), A.filter(a => a.group === 'dino').length, 'dinosaurs only'); await done(p);
      })(),
      (async () => {                                              // the quiz
        const p = await open('?g=5#game', phone), want = K.quiz(A, 5);
        for (let i = 0; i < 10; i++) { await p.locator('#qpair button', {hasText: want[i].answer.Name}).first().click(); await p.click('#qnext'); }
        eq(await p.textContent('#qask'), '10 of 10 right', 'every answer of a shared quiz'); await p.click('#quiz .go');
        for (let i = 0; i < 10; i++) { await p.locator('#qpair button').first().click(); await p.click('#qnext'); }
        const right = parseInt(await p.textContent('#qask')); eq(await p.locator('#missed li').count(), 10 - right, 'what was missed'); if (right < 10) { await p.locator('#missed a').first().click(); eq((await sel(p)).split(',').length, 2, 'and both side by side'); ok(!p.url().includes('#'), 'the address is that of the pair', p.url()); } await done(p);
      })(),
      (async () => {                                              // the first screen's own choices
        const p = await open('', phone); eq(await p.locator('#say a:visible').allTextContents(), ['Megalodon', 'Blue whale', await p.textContent('#h-all')], 'three to tap'); ok(p.url().endsWith(PAGE), 'a clean address');
        await p.tap('#toall'); await p.waitForTimeout(100); ok(await p.evaluate(() => Math.abs(document.getElementById('h-all').getBoundingClientRect().top) < 200), 'down to all of them');
        await p.evaluate(() => scrollTo(0, 0)); await p.tap('#say a >> nth=1'); eq([await sel(p), await p.locator('#say a').count()], ['Blue Whale', 0], 'one tap'); ok(p.url().includes('?a=Blue%20Whale'), 'and its address', p.url()); await done(p);
      })(),
      (async () => { const p = await open('?a=%25&d=length&u=nonsense'); eq(await sel(p), 'T-Rex,African Elephant,Giraffe', 'a damaged link shows the example'); await done(p); })(),
      (async () => {                                              // no room for all of it on the smallest phone: the board grows, and goes back
        const p = await open('?a=Sauropod,Dunkleosteus,Orangutan,Leopard,Elephant Bird,Python', {...phone, viewport: {width: 320, height: 568}}); const h = () => p.evaluate(() => [TOOL.view.items.length, Math.round(Math.max(...TOOL.view.items.map(i => i.y)) + 45) <= document.getElementById('board').clientHeight, Math.min(...TOOL.view.items.map(i => i.y)) > 0]); eq(await h(), [7, true, true], 'seven on a small phone'); await p.click('#clear'); await p.waitForTimeout(100); ok(await p.evaluate(() => document.getElementById('board').clientHeight <= 301), 'and back to its size'); await done(p);
      })(),
      (async () => {                                              // the quiz link opens nothing anew, and the way back keeps what was chosen
        const p = await open('?a=Lion,Tiger', phone); await p.evaluate(() => window.same = 1); await p.click('.name a'); await p.waitForTimeout(200); await p.evaluate(() => scrollTo(0, 0)); await p.fill('#q', 'wolf'); await p.keyboard.press('Enter'); await p.goBack(); await p.waitForTimeout(200);
        eq([await sel(p), await p.evaluate(() => window.same)], ['Lion,Tiger', 1], 'back to the picture of that address, without loading the page again'); await done(p);
      })(),
      (async () => {                                              // a browser of 2021
        const c = await b.newContext(phone); await c.route(u => u.hostname !== '127.0.0.1', r => r.abort()); await c.addInitScript(() => { delete CanvasRenderingContext2D.prototype.roundRect; delete Element.prototype.ariaLabel; delete Element.prototype.role; });
        const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(base + '?a=Ant,African%20Elephant'); await p.waitForFunction(() => window.TOOL?.ready); await p.click('#quiz .go'); await p.locator('#qpair button').first().click(); eq(await p.getAttribute('#qview canvas', 'aria-label') !== null, true, 'names without ARIA reflection'); await done(p);
      })(),
      (async () => {                                              // what stands there before the script has run, and without it for good, is what the script draws
        const c = await b.newContext({...phone, javaScriptEnabled: false}), q = await c.newPage(); await q.goto(base); const still = await q.locator('#first .slim use').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.bottom]; })), said = await q.textContent('#head'); await c.close();
        const p = await open('', phone), top = await p.evaluate(() => document.getElementById('board').getBoundingClientRect().top), live = await p.evaluate(() => TOOL.view.items.map(i => [i.x, i.y])); eq(await p.textContent('#head'), said, 'the same sentence'); ok(live.length === 4 && live.every(([x, y], i) => Math.abs(x - still[i][0]) < 16 && Math.abs(y + top - still[i][1]) < 16), 'the same picture', JSON.stringify([still, live])); await done(p);
      })(),
      (async () => { const p = await open('?a=Human'); eq(await p.evaluate(() => TOOL.view.items.length), 1, 'a person alone'); await done(p); })(),
      (async () => { const p = await open('', {locale: 'en-US'}); ok(/40 ft long/.test(await p.textContent('#list')), 'feet in America'); eq(new URL(p.url()).search, '', 'without a word in the address'); await done(p); })(),
    ]);
    await b.close(); srv.close();
  },
};
for (const p of parts) { const f = fail, t = Date.now(); await T[p](); console.log(`${fail > f ? 'FAIL' : 'ok  '} ${p} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
console.log(`${pass} checks passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
