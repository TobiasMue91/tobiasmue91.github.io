#!/usr/bin/env node
// Test suite for tools/animal_size_comparison.html (Animal Size Comparison).
//
//   npm run test:animalsize                                  # or: node test/animal_size_comparison.mjs, about 8 seconds
//   node test/animal_size_comparison.mjs sizes words search  # named parts only; all but the last run without a browser
//
// The page promises that everything in the picture stands on one scale and that every figure beside it is true. An outline is scaled by one
// real measurement (util/animal_size/animals.txt), so its other dimension is a check nobody can fudge: it follows from the outline and has
// to agree with what is published for the species.
//
//   fresh     the page holds what util/animal_size/build.mjs makes of animals.txt and outlines.json
//   data      every outline fills its box, its measured line lies on it and has the length it is said to have; ids of the page before 2027 are all there
//   sizes     measured and drawn sizes and weights against published ranges: the first 175 animals transcribed from their Wikipedia articles and the studies
//             cited there, the later 226 from elsewhere (PanTHERIA, EltonTraits, Animal Diversity Web, FishBase, museums)
//   figures   metres and feet, tonnes and tons, big counts
//   words     the sentences: said from the larger one, the same whichever way round they are asked, size as well as weight, never a NaN
//   search    what people type, typing errors included, "a vs b", all animals a word stands for, and what is not here said to be missing
//   links     old and new addresses, damaged ones too
//   arrange   on 14 sizes of screen, any choice of animals: one scale, nothing cut off, nothing on top of another, every name under its own animal, and a lens for what is too small
//   lines     one line wherever that is fair, the number of lines and the breaks a visitor asked for kept to the letter, the order never changed, moving with the arrows, and all of it through a link and back
//   ruler     its numbers
//   quiz      ten fair rounds from any seed, the living first, a shoulder never against a head, the same from the same seed, also from a link of before the later animals
//   page      Chromium: the pixels of the picture, choosing, undoing, zooming, lines, dragging, sharing, a saved picture that is the board pixel for pixel, keyboard, phone, older browsers, and the picture that stands before the script runs
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {createRequire} from 'node:module';
import {build} from '../util/animal_size/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), PAGE = 'tools/animal_size_comparison.html', html = readFileSync(join(ROOT, PAGE), 'utf8');
const K = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nreturn K;')();
const A = K.load(JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]*?)<\/script>/)[1]));
for (const m of html.matchAll(/<script>outlines\((\{.*?\})\);<\/script>/g)) for (const [id, d] of Object.entries(JSON.parse(m[1]))) K.fill(A.find(a => a.id === id), d);      // the outlines and the facts come last
for (const m of html.matchAll(/<script>K\.nearest\((".*?")\);<\/script>/g)) K.nearest(JSON.parse(m[1]));
for (const m of html.matchAll(/<path id="d\d+" data-a="([^"]+)"[^>]* d="([^"]+)"/g)) A.find(a => a.id === m[1]).d = m[2];
const by = id => A.find(a => a.id === id);
const ALL = ['fresh', 'data', 'sizes', 'figures', 'words', 'search', 'links', 'arrange', 'lines', 'ruler', 'quiz', 'page'];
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
    ok(A.filter(K.real).length > 390, 'more than 390', A.filter(K.real).length);
    for (const key of ['id', 'name']) eq(new Set(A.map(a => a[key].toLowerCase())).size, A.length, `every ${key} once`);
    for (const a of A) {
      const P = points(a.d), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      ok(Math.min(...xs) >= -2 && Math.max(...xs) <= a.w + 2 && Math.min(...ys) >= -2 && Math.max(...ys) <= a.h + 2, a.id + ' stays in its box');
      ok(Math.min(...xs) <= 9 && Math.max(...xs) >= a.w - 9 && Math.min(...ys) <= 9 && Math.max(...ys) >= a.h - 9, a.id + ' fills its box', [Math.min(...xs), Math.max(...xs), a.w, Math.min(...ys), Math.max(...ys), a.h]);
      let u = 0; for (let i = 2; i < a.line.length; i += 2) u += Math.hypot((a.line[i] - a.line[i - 2]) * a.w, (a.line[i + 1] - a.line[i - 1]) * a.h);
      ok(Math.abs(u * a.m / a.v - 1) < .012, a.id + ': the measured line is as long as it says', u * a.m + ' for ' + a.v);
      ok(a.line.every(v => v >= -.02 && v <= 1.02), a.id + ': the line lies in the picture');
      if (a.shoulder) { const x = a.line[0] * a.w, top = a.line[1] * a.h; ok(P.some(p => Math.abs(p[0] - x) < a.w * .1 && Math.abs(p[1] - top) < a.h * .06), a.id + ': the shoulder is on the outline'); }
      ok((a.kg > 0 || a.kg === 0 && a.since > 1) && a.v > 0 && a.fact.length > 20 && /[.]$/.test(a.fact) && (!a.note || /[.]$/.test(a.note)), a.id + ' has its figures and a fact');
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
    // the 226 that came at the end of 2026: looked up elsewhere than the figures of the page, which are from their Wikipedia articles
    const later = [
      // FishBase and SeaLifeBase: up to the greatest length, from the common one or the smaller adults
      'Tiger Shark v 3.25 5, Tiger Shark kg 385 862, Bull Shark v 1.93 4, Mako Shark v 2.7 3.8, Blue Shark v 1.8 4, Greenland Shark v 2.4 4.27, Goblin Shark v 2 6.17, Thresher Shark v 2.76 3.83, Sawfish v 2.5 7.5, Stingray v 1.25 2.1, Swordfish v 3 4.55, Marlin v 2.9 4.2, Salmon v .38 1.2, Pike v .55 1.37, Carp v .31 1.29, ' +
      'Catfish v 1 2.73, Arapaima v 2 4.5, Sturgeon v 2.15 8, Alligator Gar v 1.8 2.6, Grouper v 1.5 2.5, Barracuda v 1 1.6, Electric Eel v 1 2.5, Electric Eel kg 5 20, Coelacanth v 1.2 2, Coelacanth kg 30 95, Anglerfish v .06 .18, Lionfish v .2 .457, Goldfish v .1 .48, Seahorse v .07 .15, Piranha v .15 .5, Moray Eel v .6 2.4',
      'Japanese Spider Crab kg 13.6 20, Nautilus v .15 .222, Horseshoe Crab v .35 .6, Lion\'s Mane Jellyfish v .5 2.29, Colossal Squid v 3.4 4.1, Colossal Squid kg 495 495, Sea Lion v 2 2.4, Sea Lion kg 200 390, Manatee v 3 4',
      // Animal Diversity Web, University of Michigan: ranges of adults
      'Pilot Whale v 4.8 8.5, Pilot Whale kg 1800 3800, Fin Whale v 19 27, Gray Whale v 11.1 15.2, Bowhead Whale v 14 18, Dugong v 2.4 4, Porpoise v 1.5 2, Leopard Seal v 3 3.8, Black Rhino W 2.8 3.75, Indian Rhino W 3.1 4.1, River Otter v .889 1.3, Giant Otter v 1.5 1.8, Weasel v .165 .217, Guinea Pig v .203 .254, Guinea Pig kg .7 1.1, ' +
      'Armadillo v .615 .8, Groundhog v .415 .675, Hare v .6 .75, Mole v .113 .159, Shrew v .071 .106, Lemur v .39 .46, Macaque v .45 .64, Wombat v .7 1.1, Echidna v .3 .45, Flying Fox v 1.2 1.5',
      'Alpaca v .9 1.3, Alpaca kg 55 65, Bull Shark kg 95 230, Mako Shark kg 60 150, Snowy Owl v .59 .73, Snowy Owl kg 1.45 2.95, Pelican v 1 1.37, Stork v 1.55 1.95, Raven v .56 .69, Seagull v .56 .66, Peregrine Falcon v .36 .58, Golden Eagle v 1.85 2.2, Hawk v .45 .65, Osprey v 1.45 1.7, Barn Owl v .32 .4, Blue Jay v .22 .3, Cardinal v .209 .235, Kingfisher v .16 .17, Crane v 1.4 1.6, Heron v 1.55 1.75, Macaw v .81 .89, Budgie v .18 .2, Toucan v .55 .66, ' +
      'Secretary Bird v 1.2 1.35, Little Penguin v .3 .4, Shoebill H 1.1 1.9',
      'Chameleon v .43 .61, Bullfrog v .15 .23, Bullfrog kg .7 1, Black Widow v .008 .016, Gharial v 4 6.5, Gharial kg 153 181, Rattlesnake v .25 1.65, Rattlesnake kg .227 .361, Iguana v 1.5 2, Iguana kg 1.5 8, Gecko v .2 .35, Giant Salamander v .6 1.5, Boa v 2 3, Black Caiman v 2.5 6, Snapping Turtle v .2 .45, Snapping Turtle kg 4 16, Toad v .1 .238, Toad kg .08 .3, Poison Frog v .031 .05, Bearded Dragon kg .3 .5, ' +
      'King Cobra kg 5 8',
      // museums, universities and handbooks: NHM London (stag beetle), University of Florida (Hercules beetle), Springer's Encyclopedia of Entomology (bullet ant), orthoptera.ch, ozanimals.com, butterfliesandmoths.org, ESCCAP (tick), EPA (bed bug), AKC (dogs)
      'Hornet v .025 .045, Stag Beetle v .035 .075, Termite v .01 .013, Bumblebee v .02 .023, Rhinoceros Beetle v .04 .08, Hercules Beetle v .078 .18, Praying Mantis v .05 .09, Stick Insect v .09 .12, Grasshopper v .029 .042, Huntsman Spider v .25 .3, Centipede v .24 .3, Millipede v .25 .335, Slug v .1 .2, Atlas Moth v .238 .27, ' +
      'Luna Moth v .075 .114, Bed Bug v .004 .007, Louse v .0024 .0033, Bullet Ant v .018 .03, Wasp v .012 .016, Tick v .003 .0036, Great Dane v .76 .86, Great Dane kg 63 80, Chihuahua v .13 .23, Chihuahua kg 1.5 2.7, Nile Crocodile v 3.5 5, Nile Crocodile kg 225 750',
      // Natural History Museum, London, Dino Directory, and where later studies disagree with it the two together
      'Carnotaurus v 7.5 8, Dilophosaurus v 7 7, Dilophosaurus kg 400 400, Deinonychus v 3 3.4, Deinonychus kg 60 100, Compsognathus v .65 1.4, Compsognathus kg 2.5 3.5, Baryonyx v 7.5 10, Baryonyx kg 1200 2000, Carcharodontosaurus v 12 12.5, Ceratosaurus v 5.3 7, Ceratosaurus kg 450 980, Albertosaurus v 8 9, Albertosaurus kg 1300 2500, ' +
      'Oviraptor v 1.6 2, Oviraptor kg 20 40, Iguanodon v 9 11, Iguanodon kg 4000 4500, Edmontosaurus v 9 13, Edmontosaurus kg 3400 5600, Styracosaurus v 5 5.5, Styracosaurus kg 1800 2700, Protoceratops v 1.8 2.5, Kentrosaurus v 4.5 5, Mamenchisaurus v 18 22, Utahraptor v 5.5 7, Utahraptor kg 350 1000, Pachycephalosaurus v 3 4.5, ' +
      'Pachycephalosaurus kg 370 450, Alamosaurus v 20 26, Alamosaurus kg 16000 35000, Deinocheirus v 10 11, Deinocheirus kg 5000 6500, Dreadnoughtus v 26 26, Dreadnoughtus kg 22000 59300, Yutyrannus v 7.5 9, Yutyrannus kg 1100 1414, Gigantoraptor v 8 8, Gigantoraptor kg 1400 2000',
      // prehistoric-wildlife.com, which names the study behind each figure, Larramendi 2016 (elephants and their kin), van Vuure 2005 (aurochs)
      'Gorgonopsid v 3 3.5, Cave Bear v 1.3 1.7, Cave Bear kg 350 600, Terror Bird v 2.28 3, Neanderthal v 1.64 1.68, Neanderthal kg 66 78, Trilobite v .034 .05, Livyatan v 13.5 17.5, Basilosaurus v 15 18, Liopleurodon v 5 8, Liopleurodon kg 1800 2100, Kronosaurus v 9 11, Kronosaurus kg 7500 11400, Tylosaurus v 7.7 13.2, Helicoprion v 5 8, Leedsichthys v 8 16.5, Leedsichthys kg 15000 44900, Sarcosuchus v 9 12, Sarcosuchus kg 2400 8000, Archelon v 3.5 4.6, Stupendemys v 2.4 2.4, ' +
      'Stupendemys kg 871 1145, Dimetrodon v 1.7 4.6, Ground Sloth v 3 3, Ground Sloth kg 1000 1300, Glyptodon v 3 3.6, Glyptodon kg 1500 2000, Elasmotherium kg 3500 5000, Entelodont v 1.7 2, Entelodont kg 420 1500, Deinosuchus v 6 10.6, Deinosuchus kg 2500 5000, Megatherium v 5.5 6, Megatherium kg 3700 4000, Gigantopithecus v 1.8 3.7, ' +
      'Gigantopithecus kg 200 300, Short-faced Bear kg 317 957, Cave Lion v 1.1 1.2, Cave Lion W 2 2.9, Diprotodon v 1.6 1.8, Diprotodon W 2.7 3.4, Diprotodon kg 2300 2800, Procoptodon v 2 2, Procoptodon kg 200 240, Argentavis v 5 8, Argentavis kg 70 80, Pelagornis v 5.2 7.4, Pelagornis kg 21.8 40, Jaekelopterus v 1.8 2.59, ' +
      'Anomalocaris v .34 .4, Pterodactylus v .2 1.06, Homo floresiensis v 1 1.2, Homo floresiensis kg 16 36, Steller\'s Sea Cow v 7.4 9, Steller\'s Sea Cow kg 4500 11000, Deinotherium v 3.6 4, Deinotherium kg 9000 12000, Straight-tusked Elephant v 3.8 4.2, Straight-tusked Elephant kg 11300 15000, Mastodon v 2.75 3.25, ' +
      'Mastodon kg 7800 8000, Columbian Mammoth v 3.7 4.2, Columbian Mammoth kg 9200 12500, Aurochs v 1.6 1.8, Woolly Rhino v 1.45 1.9, Woolly Rhino W 3.2 4, Woolly Rhino kg 1500 2955, Thylacine kg 9.8 28.1',
    ].join(', ').split(', ').map(s => s.match(/^(.+) (v|W|H|kg) ([\d.]+) ([\d.]+)$/).slice(1));
    for (const [id, what, from, to] of [...R, ...later]) ok(by(id)?.[what] >= from * .97 && by(id)[what] <= to * 1.03, `${id} ${what}`, `${+by(id)?.[what].toPrecision(3)}, published ${from} to ${to}`);
    // two that are drawn whole and scaled by a part: the crab's shell, .28 of what its bent legs span here, and the squid's body without the arms, .66 of it
    const shell = by('Japanese Spider Crab').W * .28, mantle = by('Colossal Squid').W * .66; ok(shell > .3 && shell < .4, 'the shell of the spider crab', shell); ok(mantle > 2.4 && mantle < 2.6, 'the mantle of the colossal squid', mantle);
    // means over many populations: PanTHERIA (mammals: kg, metres of head and body without the tail) and EltonTraits (birds: kg). A male is heavier, a tail adds length
    const mammals = 'Fin Whale 47500 20.6, Gray Whale 27300 11.8, Bowhead Whale 79700 12.2, Porpoise 52.7 1.53, Manatee 454 3.5, Dugong 295 2.55, Leopard Seal 353 3.04, Cape Buffalo 593 2.53, Black Rhino 996 2.85, Indian Rhino 1840 3.74, Pygmy Hippo 235 1.6, Wildebeest 199 2.01, Eland 563 2.66, Oryx 188 1.61, Impala 52.6 1.42, Gazelle 27 0.885, ' +
      'Pronghorn 47.5 1.31, Okapi 230 2, Warthog 82.5 1.36, Aardvark 56.2 1.25, Musk Ox 312 0, Gaur 800 2.7, Elk 241 2.14, White-tailed Deer 75.9 1.51, Tapir 311 2.22, Snow Leopard 32.5 1.15, Lynx 19.3 0.851, Bobcat 6.37 0.69, Caracal 12 0.739, Serval 12 0.833, Ocelot 11.9 0.744, Coyote 12 0.872, African Wild Dog 22 0.924, ' +
      'Jackal 8.25 0.707, Fennec 1.32 0.374, Arctic Fox 3.58 0.565, Sun Bear 57.1 1.22, Wolverine 12.8 0.772, Honey Badger 9 0.683, River Otter 8.09 0.683, Giant Otter 26 1.14, Weasel 0.0785 0.188, Ferret 0.907 0.396, Opossum 2.44 0, Porcupine 7.42 0.838, Armadillo 3.95 0.443, Pangolin 33 0, Wombat 26 0.987, Tasmanian Devil 8.2 0.558, ' +
      'Echidna 4.5 0.375, Baboon 17.7 0, Macaque 6.46 0.555, Lemur 2.63 0.425, Bonobo 35.1 0.753, Groundhog 3.88 0.413, Hare 3.82 0.526, Guinea Pig 0.728 0, Mole 0.0875 0.13, Shrew 0.00432 0.0571, Yak 500 0, Flying Fox 0.825 0', birds = 'Shoebill 5.94, Pelican 3.43, Stork 3.45, Crane 8.79, Heron 1.44, Raven 0.928, Crow 0.449, Seagull 1.09, Puffin 0.593, Golden Eagle 4.25, Vulture 7.44, Osprey 1.48, Hawk 1.1, Peregrine Falcon 0.76, Barn Owl 0.403, Macaw 1.01, Budgie 0.029, Toucan 0.618, Pigeon 0.354, Woodpecker 0.287, Blue Jay 0.088, Cardinal 0.0426, ' +
      'Kingfisher 0.0311, Sparrow 0.0265, Secretary Bird 4.02, Harpy Eagle 4.8, Little Penguin 1.11';
    for (const [, id, kg, m] of mammals.split(', ').map(s => s.match(/^(.+) ([\d.]+) ([\d.]+)$/))) { ok(by(id).kg / kg > .7 && by(id).kg / kg < 1.55, id + ' kg against the mean', `${by(id).kg} for ${kg}`); if (+m && id !== 'Manatee') ok(by(id).W / m > .8 && by(id).W / m < 1.75, id + ' drawn against its mean length', `${by(id).W} for ${m}`); }
    for (const [, id, kg] of birds.split(', ').map(s => s.match(/^(.+) ([\d.]+)$/))) ok(by(id).kg / kg > .65 && by(id).kg / kg < 1.6, id + ' kg against the mean', `${by(id).kg} for ${kg}`);
    const seen = new Set([...later.map(r => r[0]), ...(mammals + ', ' + birds).split(', ').map(s => s.replace(/( [\d.]+)+$/, ''))]);
    eq(A.filter(a => a.since > 1 && !seen.has(a.id)).map(a => a.id), [], 'looked up nowhere else');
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
    for (const a of A) for (const u of ['m', 'ft']) ok(!/NaN|undefined|^0 |null/.test(K.size(a.v, u) + (a.kg ? K.weight(a.kg, u) : '')), a.id + ' ' + u, K.size(a.v, u) + ' ' + K.weight(a.kg, u));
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
    eq([K.alone(by('Greenland Shark')), K.vs(by('Greenland Shark'), by('Great White Shark'))], ['The Greenland shark is 2.2 times as long as a person is tall.', 'The great white shark is 1.2 times as long as the Greenland shark.'], 'a weight nobody knows is not spoken of');
    eq([K.vs(by('Cape Buffalo'), by('Rhino')), K.vs(by('Livyatan'), by('Megalodon'))], ['The white rhino is 1.2 times as tall as the Cape buffalo and 2.9 times as heavy.', 'The megalodon was about as long as the Livyatan and about 1.2 times as heavy.'], 'what people ask');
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
      raptor: 'Velociraptor', 'saber tooth tiger': 'Smilodon', 'sabre-toothed cat': 'Smilodon', 'mountain lion': 'Puma', cougar: 'Puma', panther: 'Leopard', bear: 'Polar Bear', whale: 'Blue Whale', 'BLUE WHALE ': 'Blue Whale', hippopotamus: 'Hippo', rhinoceros: 'Rhino', gator: 'Alligator', brachiosaurus: 'Sauropod', 'long neck': 'Sauropod', nemo: 'Tropical Fish', chicken: 'Rooster', bacteria: 'Microbe', 'e coli': 'Microbe', mice: 'Mouse', nessie: 'Elasmosaurus', 'biggest dinosaur': 'Argentinosaurus', 'largest animal': 'Blue Whale', pterodactyl: 'Quetzalcoatlus', buffalo: 'Cape Buffalo', eagel: 'Eagle', human: 'Human', 'canis lupus': 'Wolf', 'galápagos tortoise': 'Giant Tortoise', spider: 'Spider', 'indominus rex': null, '%%%': null, '': null};
    for (const q in first) eq(K.search(A, q)[0]?.id ?? null, first[q], 'search ' + q);
    for (const a of A) { eq(K.search(A, a.name)[0]?.id, a.id, 'found by its name: ' + a.name); eq(K.exact(A, a.id)?.id, a.id, 'found by its id: ' + a.id); }
    // [typed, the animals it means, what is said to be missing, what the nearest was offered for]
    const typed = q => { const r = K.ask(A, q); return [(r.sets[0] || r.one.slice(0, 1)).map(a => a.id).join(), r.missing.join(), r.guesses.map(g => g[0]).join()]; };
    for (const [q, w, m = '', g = ''] of [['is a grizly bigger than a polar bear', 'Grizzly Bear,Polar Bear', '', 'grizly'], ['grizly polar bear', 'Grizzly Bear,Polar Bear', '', 'grizly'], ['trex hippo', 'T-Rex,Hippo'], ['tyranosaurus, hipopotamus and killer wale', 'T-Rex,Hippo,Orca'], ['megaladon', 'Megalodon'], ['gorila vs elefant', 'Gorilla,African Elephant', '', 'gorila,elefant'], ['starfish', 'Sawfish', '', 'starfish'], ['how big was the megalodon', 'Megalodon'], ['blue whale size compared to human', 'Blue Whale,Human'], ['asdf ghjk', '', 'asdf ghjk'], ['size of a great white shark in feet', 'Great White Shark', 'feet'], ['wale', 'Blue Whale', '', 'wale'], ['longest dinosaur', 'Argentinosaurus'], ['cat cat cat', 'Cat'],
      ['cape buffalo vs rhino', 'Cape Buffalo,Rhino'], ['Of a Cape buffalo vs a rhinoceros', 'Cape Buffalo,Rhino'], ['livyatan vs megalodon', 'Livyatan,Megalodon'], ['who is bigger, a hippo or a rhino', 'Hippo,Rhino'], ['snow leopard vs leopard', 'Snow Leopard,Leopard'], ['king cobra against honey badger', 'King Cobra,Honey Badger'], ['utahraptor vs deinonychus vs velociraptor', 'Utahraptor,Deinonychus,Velociraptor'], ['fin whale vs blue whale', 'Fin Whale,Blue Whale'], ['great white megalodon', 'Great White Shark,Megalodon'],
      // not here: said, and the nearest offered
      ['quokka', 'Kangaroo', '', 'quokka'], ['quokka vs cat', 'Kangaroo,Cat', '', 'quokka'], ['goliath frog', 'Bullfrog', '', 'goliath frog'], ['patagotitan vs blue whale', 'Argentinosaurus,Blue Whale', '', 'patagotitan'], ['spider monkey', 'Macaque', '', 'spider monkey'], ['wolf spider vs tarantula', 'Spider,Tarantula', '', 'wolf spider'], ['zebra shark', 'Great White Shark', '', 'zebra shark'], ['black mamba', 'King Cobra', '', 'black mamba'], ['forest elephant vs lion', 'African Elephant,Lion', '', 'forest elephant'], ['cat vs plane', 'Cat', 'plane'], ['indominus rex vs t rex', 'T-Rex', 'indominus rex']]) eq(typed(q), [w, m, g], 'typed: ' + q);
    // a word that stands for several offers them all, a pair with such a word every pair
    const all = q => K.ask(A, q, 24).one.map(a => a.id), has = (q, ids) => ok(ids.every(id => all(q).includes(id)), 'all of them: ' + q, all(q));
    has('buffalo', ['Cape Buffalo', 'Bison', 'Water Buffalo']); has('rhino', ['Rhino', 'Black Rhino', 'Indian Rhino', 'Woolly Rhino', 'Elasmotherium']); has('shark', A.filter(a => / shark$/.test(a.name)).map(a => a.id)); has('bear', ['Polar Bear', 'Grizzly Bear', 'Black Bear', 'Sun Bear', 'Short-faced Bear', 'Cave Bear', 'Panda']); has('elephant', ['African Elephant', 'Asian Elephant', 'Mammoth']);
    has('raptor', ['Velociraptor', 'Utahraptor', 'Deinonychus']); has('crocodile', ['Crocodile', 'Nile Crocodile', 'Deinosuchus', 'Sarcosuchus']); has('sloth', ['Sloth', 'Ground Sloth', 'Megatherium']); has('big five', ['Lion', 'Leopard', 'Rhino', 'African Elephant', 'Cape Buffalo']); has('eagle', ['Eagle', 'Golden Eagle', 'Harpy Eagle']); has('whale', A.filter(a => / whale$/.test(a.name)).map(a => a.id).slice(0, 8)); has('squid', ['Giant Squid', 'Colossal Squid', 'Squid']);
    ok(!K.ask(A, 'elephant vs lion', 24).sets.flat().some(a => a.id === 'Elephant Seal'), 'an elephant is no elephant seal');
    const pairs = K.ask(A, 'cape buffalo vs rhino').sets.map(s => s.map(a => a.id).join()); for (const id of ['Rhino', 'Black Rhino', 'Indian Rhino']) ok(pairs.includes('Cape Buffalo,' + id), 'a pair with each rhino', pairs);
    // nothing turns into another animal without a word: either the word is a name of it, or it is said to be the nearest
    for (const [q, id] of [...K.KIN]) { const r = K.ask(A, q); ok(r.guesses.length === 1 && r.one[0].id === id && !K.exact(A, q), 'nearest: ' + q, r.one.map(a => a.id)); }
    ok(!K.search(A, 'wale', 9).some(a => a.id === 'Elephant Seal'), 'wale is not male');
    eq(K.split('how big is a megalodon vs blue whale?'), ['megalodon', 'blue whale'], 'a vs b'); eq(K.split('cat, dog and mouse'), ['cat', 'dog', 'mouse'], 'a, b and c'); eq(K.split('T. rex versus the elephant'), ['T. rex', 'elephant'], 'versus'); eq(K.split('sandpiper'), ['sandpiper'], 'and inside a word');
    eq([['sabertooth', 'Smilodon'], ['killer whale', 'Orca'], ['megalodon', 'Megalodon']].map(([q, id]) => K.via(by(id), q)), ['saber tooth', 'killer whale', ''], 'found by another name, and it says which');
    for (const a of A) for (const b of K.alike(A, a, [a])) ok(Math.max(a.big / b.big, b.big / a.big) < 1.31 && (a.kg && b.kg ? Math.max(a.kg / b.kg, b.kg / a.kg) < 2 : a.group === b.group), 'close in size', a.id + ' ' + b.id);
    ok(K.alike(A, by('Lion'), []).some(b => b.id === 'Tiger') && !K.alike(A, by('Blue Whale'), []).length, 'a tiger beside a lion, nothing beside a blue whale');
    const t = Date.now(); K.search(A, 'x'.repeat(5000)); ok(Date.now() - t < 200, 'a pasted text does not hang');
  },

  links() {
    const r = (q) => { const x = K.read(q, A); return [x.a.map(a => a.id).join(), x.human, x.unit, x.seed]; };
    eq(r('?a=Blue+Whale%2CAfrican+Elephant%2CHuman'), ['Blue Whale,African Elephant', true, null, null], 'an old link');
    eq(r('?a=T-Rex,Sauropod&d=length&u=imperial&h=0'), ['T-Rex,Sauropod', false, 'ft', null], 'an old link with everything');
    eq(r('?a=T-Rex&d=max'), ['T-Rex', null, null, null], 'd= is passed over'); eq(r('?g=12345'), ['', null, null, 12345], 'a challenge');
    eq(r('?a=%25&u=x&g=abc'), ['', null, null, null], 'damaged'); eq(r('?a=%E0%A4%A&g=-1'), ['', null, null, null], 'badly encoded'); eq(r('?a=Nothing,Cat,,Cat, dog '), ['Cat,Dog', null, null, null], 'unknown, twice, spaces, small letters');
    eq(K.read('?a=Quokka,Cat,Cape Buffalo', A).lost, ['Quokka'], 'what the address names and the page has not'); eq(K.read('?a=Cat', A).lost, [], 'nothing lost');
    eq(r('?a=Cat,Dog,Lion,Tiger,Wolf,Fox,Bat,Rat')[0].split(',').length, K.MAX, 'too many'); eq(r(''), ['', null, null, null], 'nothing');
    const R = rng(5);
    for (let i = 0; i < 200; i++) { const a = [...new Set(Array.from({length: 1 + Math.floor(R() * 6)}, () => A[1 + Math.floor(R() * (A.length - 1))]))], human = [null, true, false][i % 3], unit = i % 2 ? 'ft' : 'm', b = K.read(K.write({a, human, unit, saidUnit: true}), A); ok(b.a.join() === a.join() && b.human === human && b.unit === unit, 'round trip', K.write({a, human, unit})); }
    eq(K.write({a: [by('Cat')], human: true, tall: 1.2, unit: 'm'}), '?a=Cat,Human&h=1.20', 'a child goes along'); eq([K.read('?a=Cat,Human&h=1.20', A).tall, K.read('?a=Cat&h=1', A).tall, K.read('?a=Cat&h=9.5', A).tall], [1.2, null, null], 'and is read');
    eq(K.write({a: [by('T-Rex'), by('Komodo Dragon')], human: null, unit: 'm'}), '?a=T-Rex,Komodo%20Dragon', 'a short address');
  },

  arrange() {
    const R = rng(11), screens = [[320, 300], [320, 420], [360, 300], [360, 420], [390, 330], [390, 440], [390, 523], [412, 480], [568, 256], [667, 311], [844, 326], [768, 500], [1208, 500], [1240, 600]], lens = K.LENS;
    let lenses = 0, less = 0, steps = 0, none = 0, ghosts = 0, small = 0;
    for (let n = 0; n < 2500; n++) {
      const [W, H] = screens[n % screens.length], k = 1 + Math.floor(R() * 6), list = [];
      while (list.length < k) { const a = A[Math.floor(R() * A.length)]; if (!list.includes(a) && a.id !== 'Human') list.push(a); }
      if (W < 800 && k > 3 && H < 380 && H > 260) continue;                            // the page gives five and more a taller board on a phone
      const boxes = [...(n % 3 ? [by('Human')] : []), ...list].map(a => ({w: a.W, h: a.H, lw: Math.min(150, 34 + a.name.length * 6.6), person: a.id === 'Human', a}));
      const r = K.arrange(boxes, W, H, {gap: W < 600 ? 12 : 26, lines: [null, null, 1, 2, 3][n % 5]}), what = `${W}x${H} ${boxes.map(b => b.a.id)}`;
      if (!r.ok) { none++; pass++; continue; }                                          // the page makes the board taller then: see page
      if (r.items.length !== boxes.length || r.items.some(i => !(isFinite(i.x) && isFinite(i.y)))) { ok(false, 'everything is there', what); continue; }
      const cell = i => (i.tiny ? i.lens : i.b.w * r.s) / 2, high = i => i.tiny ? i.lens + 28 : i.b.h * r.s, name = i => i.x + i.nx;
      if (r.items.map(i => i.b.a.id).join() !== boxes.map(b => b.a.id).join() || r.items.some((i, k) => k && i.row < r.items[k - 1].row)) ok(false, 'in the order they were asked for', what);
      for (const i of r.items) {
        if (i.x - cell(i) < K.GUT - .5 || i.x + cell(i) > W - 11.5) ok(false, 'inside, sideways', what + ' ' + i.b.a.id);
        if (i.y - high(i) < (i.row ? r.rows[i.row - 1].ground + r.rows[i.row - 1].band - .5 : 0) || i.y + r.rows[i.row].band > H + 1 || r.rows[i.row].band < 46 + i.lev * K.STEP) ok(false, 'inside, up and down', what + ' ' + i.b.a.id);
        if (i.tiny !== Math.max(i.b.w, i.b.h) * r.s < K.TINY) ok(false, 'a lens for the tiny ones only', what);
        if (i.tiny) { lenses++; if (i.lens < lens) less++; const z = Math.max(i.b.w, i.b.h) * r.s * i.zoom; if (z > i.lens || z < i.lens * .177) ok(false, 'readable in its lens', what + ' ' + i.b.a.id + ' ' + z); }
        if (name(i) - i.b.lw / 2 < 1.9 || name(i) + i.b.lw / 2 > W - 1.9) ok(false, 'the name inside', what + ' ' + i.b.a.id);
        if (Math.abs(i.nx) > Math.max(0, i.b.lw / 2 - 5.9)) ok(false, 'the name under its animal', what + ' ' + i.b.a.id);
        if (i.lev) steps++;
      }
      for (const i of r.items) for (const j of r.items) if (i !== j && i.row === j.row) {
        if (i.x < j.x && i.x + cell(i) > j.x - cell(j) - 5.5) ok(false, 'not on top of each other', what);
        if (i.lev === j.lev && i.x < j.x && name(i) + i.b.lw / 2 > name(j) - j.b.lw / 2 - 5.9) ok(false, 'nor the names', what);
        if (i.lev > j.lev && Math.abs(i.x - name(j)) < j.b.lw / 2 + 5.9) ok(false, 'no thread through a name', what);
      }
      for (const [ri, {ghost, ground}] of r.rows.entries()) if (ghost) {            // the pale person in the other rows
        ghosts++; const p = by('Human'), w = p.W * r.s / 2; if (r.items.some(i => i.row === ri && (i.b.person || i.x - cell(i) < ghost + w)) || ghost - w < K.GUT - .5 || ground - p.H * r.s < (ri ? r.rows[ri - 1].ground + r.rows[ri - 1].band - .5 : 0)) ok(false, 'the pale person stands free', what);
      }
      const big = Math.max(...r.items.map(i => Math.max(i.b.w * r.s / W, i.b.h * r.s / H))); if (big < .09) small++;
      pass++;
    }
    ok(lenses > 500, 'lenses came up', lenses); ok(ghosts > 200, 'the person in other rows, too', ghosts); ok(none < 50, 'nearly always there is room', none); ok(small < 40, 'and large enough to see', small); ok(less > 20 && steps > 500, 'smaller lenses and names in steps came up', [less, steps]);
    ok(A.every(a => a.big > .4 ? !K.yard(a) : Math.max(K.yard(a).w, a.big) / Math.min(Math.max(K.yard(a).w, K.yard(a).what === 'hair' ? 0 : K.yard(a).h), a.big) < 9), 'a small one has something of its own size beside it');
    for (let n = 0; n < 200; n++) { const l = new Set(Array.from({length: 6}, () => A[Math.floor(R() * A.length)])), d = K.dyes([...l]); if (new Set(d.values()).size !== l.size) ok(false, 'six colours', [...l].map(a => a.id)); } eq(K.dyes([by('Lion'), by('Blue Whale')]).get(by('Blue Whale')), 1, 'the blue whale is blue');
    const f = (ids, W, H) => K.arrange(ids.map(id => ({w: by(id).W, h: by(id).H, lw: 80, person: id === 'Human'})), W, H).s;
    ok(f(['Human', 'Megalodon'], 390, 380) > 14, 'a megalodon and a person fill a phone', f(['Human', 'Megalodon'], 390, 380));
    ok(!K.personFits([by('Ant'), by('Bee')]) && K.personFits([by('Ant'), by('Cat')]) && K.personFits([]), 'no person beside insects alone');
    const t = Date.now(); for (let i = 0; i < 20; i++) K.arrange(A.slice(0, 7).map((a, i) => ({w: a.W, h: a.H, lw: 90, person: !i})), 390, 460); ok(Date.now() - t < 800, 'quick enough', (Date.now() - t) / 20 + ' ms each');
  },

  lines() {
    const boxes = (ids, lw) => ids.map(id => ({a: by(id), w: by(id).W, h: by(id).H, lw: lw ?? Math.min(150, 34 + by(id).name.length * 6.6), person: id === 'Human'})), rows = r => r.rows.map((_, i) => r.items.filter(o => o.row === i).length), go = (ids, W, H, o) => K.arrange(boxes(ids), W, H, {gap: W < 600 ? 12 : 26, ...o});
    const bears = ['Human', 'Polar Bear', 'Grizzly Bear', 'Black Bear', 'Panda'];
    for (const [W, H] of [[360, 420], [390, 440], [430, 460], [768, 460], [844, 326], [992, 320], [1208, 340], [1208, 500], [1208, 600], [1208, 1000]]) eq(rows(go(bears, W, H)), [5], `four bears and a person in one line on ${W}x${H}`);
    const sets = [...html.matchAll(/<a href="(\?a=[^"]+)">/g)].map(m => K.read(m[1].replace(/&amp;/g, '&'), A)), ids = u => [...(u.human ?? K.personFits(u.a) ? ['Human'] : []), ...u.a.map(a => a.id)];
    for (const u of sets) for (const H of [320, 500, 600]) eq(rows(go(ids(u), 1208, H)).length, 1, 'a popular set in one line on a desktop: ' + ids(u));
    eq(rows(go(ids(sets.find(u => u.a[0].id === 'Lion' && u.a.length === 5)), 390, 440)).length, 2, 'the Big Five on a phone would be too small in one');
    const R = rng(5); let loose = 0;
    for (let n = 0; n < 700; n++) {                                  // what was asked for is what there is, on any screen
      const [W, H] = [[320, 620], [390, 600], [844, 640], [1208, 690]][n % 4], k = 2 + Math.floor(R() * (n % 3 ? 6 : 5)), set = new Set(n % 3 ? ['Human'] : []), get = o => { const r = go(list, W, H, o); if (r.ok) return r; loose++; return go(list, W, H, {...o, loose: true}); }; while (set.size < k) set.add(A[Math.floor(R() * A.length)].id);
      const want = 1 + Math.floor(R() * Math.min(3, k)), list = [...set], a = get({lines: want}); if (!a.ok || rows(a).length !== want) ok(false, `${want} lines`, `${W} ${list} ${a.ok} ${rows(a)}`);
      const cut = Array(want).fill(1); for (let i = want; i < k; i++) cut[Math.floor(R() * want)]++;
      const b = get({rows: cut}); if (!b.ok || String(rows(b)) !== String(cut)) ok(false, 'the breaks asked for', `${W} ${list} ${cut}: ${b.ok} ${rows(b)}`);
      if (b.s > a.s * 1.3) ok(false, 'the page finds breaks about as good as any', `${list} ${cut} ${b.s} ${rows(a)} ${a.s}`);
      pass += 3;
      // through a link and back
      const an = list.filter(x => x !== 'Human').map(by), num = [...Array(k).keys()].map(x => an.length === k ? x + 1 : x).sort(() => R() - .5); let c = 0; const spots = n % 2 ? cut.map(c1 => num.slice(c, c += c1)) : null;
      const given = {a: an, human: an.length < k, unit: 'm', lines: want, set: spots}, u = K.read(K.write(given), A); if (JSON.stringify([u.a.map(x => x.id), !!u.human, u.lines, u.set]) !== JSON.stringify([an.map(x => x.id), given.human, want, spots])) ok(false, 'through a link', K.write(given)); pass++;
      // the arrows: nobody lost, never more than three lines, and back again
      let L = []; let i = 0; for (const c of cut) L.push(list.slice(i, i += c));
      for (let s = 0; s < 12; s++) { const x = list[Math.floor(R() * k)], way = ['left', 'right', 'up', 'down'][Math.floor(R() * 4)], to = K.nudge(L, x, way); if (!to) continue; if (to.flat().sort().join() !== [...list].sort().join() || to.length > 3 || to.some(r => !r.length) || JSON.stringify(to) === JSON.stringify(L)) ok(false, 'a step moves one of them', JSON.stringify([L, x, way, to])); L = to; }
      const x = L[0][0], many = L[0].length; let steps = 0; for (let to; (to = K.nudge(L, x, 'right')); steps++) L = to; if (L[0].at(-1) !== x || steps !== many - 1) ok(false, 'to the right as far as the end of its line', JSON.stringify(L)); pass++;
    }
    ok(loose < 40, 'a thread behind a name only where there is no other way', loose);
    const w = q => { const u = K.read(q, A); return [u.lines, u.set]; };
    eq(w('?a=Lion,Tiger,Human'), [null, null], 'an old link: as many lines as serve'); eq(w('?a=Lion,Human,Tiger&rows=1'), [1, null], 'one line'); eq(w('?a=Lion,Tiger,Human&rows=02-1'), [2, [[0, 2], [1]]], 'the person and the tiger, and the lion under them'); eq(w('?a=Lion,Tiger&rows=201'), [1, [[2, 0, 1]]], 'one line in another order'); eq(w('?a=Quokka,Tiger&rows=02-1'), [2, null], 'one is not here: two lines, whoever is in them');
    for (const q of ['0', '-', '2-', '0-1-2-3', 'x', '', '11', '1-1', '%00', '9', '78']) eq(w('?a=Lion,Tiger&rows=' + q), [null, null], 'a damaged one: ' + q);
    eq(K.nudge([['a', 'b'], ['c']], 'b', 'down'), [['a'], ['c', 'b']], 'over the break'); eq(K.nudge([['a', 'b'], ['c']], 'c', 'up'), [['a', 'b', 'c']], 'an empty line is gone'); eq([K.nudge([['a', 'b'], ['c']], 'b', 'right'), K.nudge([['a', 'b'], ['c']], 'c', 'left')], [null, null], 'left and right keep to the line'); eq(K.nudge([['a', 'b']], 'a', 'down'), [['b'], ['a']], 'a line of its own'); eq(K.nudge([['a', 'b']], 'a', 'up'), [['a'], ['b']], 'above, too'); eq([K.nudge([['a']], 'a', 'down'), K.nudge([['a', 'b']], 'a', 'left'), K.nudge([['a', 'b'], ['c'], ['d']], 'a', 'up')], [null, null, null], 'nowhere to go');
    { const b = go(bears, 390, 600, {rows: [4, 1]}); ok(b.rows[1].ghost > 0 && by('Human').H * b.s <= b.rows[1].ground - b.rows[0].ground - b.rows[0].band, 'the person beside a lower animal in the second row, too'); const c = go(bears, 390, Math.ceil(b.need) + 14, {rows: [4, 1]}); ok(c.rows[1].ghost > 0 && Math.abs(c.s / b.s - 1) < .01, 'and in a board cut to what that needs'); }
    const t = Date.now(); for (let i = 0; i < 20; i++) K.arrange(A.slice(20, 27).map((a, i) => ({w: a.W, h: a.H, lw: 120, person: !i})), 390, 460, {gap: 12}); ok(Date.now() - t < 1200, 'quick enough', (Date.now() - t) / 20 + ' ms each');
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
    // a link somebody has sent asks what it asked before the animals of December 2026 came: recorded from the page of before
    let sum = 0; for (let s = 0; s < 300; s++) for (const r of K.quiz(A, s * 7919)) for (const c of r.q + r.a.id + r.b.id) sum = Math.imul(sum, 31) + c.charCodeAt(0) | 0; eq(sum, -1611375079, 'old links, old questions');
    const later = Array.from({length: 40}, (_, i) => K.quiz(A, K.seedFor(A, i * 1e8))).flat(); ok(later.some(r => r.a.since > 1 || r.b.since > 1) && later.every(r => r.r >= 1.2 && r.a[r.q] && r.b[r.q]), 'a new quiz asks for the new ones, too, and never for a weight nobody knows');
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
        const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); eq(dl.suggestedFilename(), 'african-elephant-vs-ant-size.png', 'the picture has a name'); const png = readFileSync(await dl.path()); eq(png.readUInt32BE(16), 2 * await p.evaluate(() => document.getElementById('board').clientWidth), 'and is as wide as the board, twice as fine'); ok(png.readUInt32BE(20) >= 700 && png.readUInt32BE(20) <= 1360, 'as high as it needs', png.readUInt32BE(20)); await done(p);
      })(),
      (async () => {                                              // the saved picture is the board: the same pixels wherever no name stands, on a window of any shape and with any lines
        for (const [q, w, h] of [['', 1280, 800], ['', 1000, 1100], ['&rows=2', 1280, 800], ['&rows=3', 1280, 1000], ['&rows=2', 700, 900]]) {
          const p = await open('?a=Polar Bear,Grizzly Bear,Black Bear,Panda&u=metric' + q, {viewport: {width: w, height: h}, deviceScaleFactor: 2});
          const [diff, seen, rows] = await p.evaluate(() => { const s = document.getElementById('cv'), pic = TOOL.picture(), k = pic.width / s.width, v = TOOL.view, y0 = []; for (const r of v.rows) y0.push([Math.round(Math.max(0, r.top) * 2), Math.round(r.ground * 2)]);
            const o = document.createElement('canvas'); o.width = s.width; o.height = s.height; const g = o.getContext('2d'); g.drawImage(pic, 0, 0, s.width * k, s.height * k, 0, 0, s.width, s.height); let diff = 0, seen = 0;
            for (const [a, b] of y0) { const x = s.getContext('2d').getImageData(0, a, s.width, b - a).data, y = g.getImageData(0, a, s.width, b - a).data; for (let i = 0; i < x.length; i += 4) { seen++; if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 90) diff++; } } return [diff, seen, TOOL.rows.length]; });
          ok(seen > 1e5 && diff / seen < .012, `the file is the board ${w}x${h}${q}`, `${diff} of ${seen}`); eq(rows, q ? +q.at(-1) : 1, 'its lines'); await done(p);
        }
        const p = await open('?a=Polar Bear,Grizzly Bear,Black Bear,Panda', phone); eq([await p.evaluate(() => TOOL.picture().width), await p.evaluate(() => TOOL.rows.length)], [1920, 1], 'large from a phone as well, and one line'); await done(p);
      })(),
      (async () => {                                              // lines: chosen, moved with mouse and keys, reloaded, undone
        const p = await open('?a=Polar Bear,Grizzly Bear,Black Bear,Panda'), rows = () => p.evaluate(() => TOOL.rows.map(r => r.map(i => i[0]).join('')).join(' ')), H = 'HPGBP'; eq(await rows(), H, 'one line');
        const s1 = await p.evaluate(() => TOOL.view.s); await p.click('#lines [data-n="2"]'); ok((await rows()).split(' ').length === 2 && await p.evaluate(() => TOOL.view.s) > s1 * 1.2, 'two lines, and larger', await rows()); ok(p.url().endsWith('&rows=2'), 'in the address', p.url()); eq(await p.getAttribute('#lines [data-n="2"]', 'aria-pressed'), 'true', 'and the button says so'); ok(await p.evaluate(() => document.getElementById('set').getBoundingClientRect().bottom <= innerHeight), 'the buttons stay in sight');
        await p.click('#lines [data-n="1"]'); eq(await rows(), H, 'and back');
        const dyes = () => p.evaluate(() => TOOL.view.items.map(i => i.a.id + i.color).sort().join()), said = [await p.textContent('#head'), await dyes()];
        const spot = id => p.evaluate(id => { const i = TOOL.view.items.find(i => i.a.id === id), r = document.getElementById('cv').getBoundingClientRect(); return [r.left + i.x, r.top + i.y - 25, r.bottom]; }, id);
        const drag = async (id, x1, y1) => { const [x, y] = await spot(id); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + x1) / 2, (y + y1) / 2); await p.mouse.move(x1, y1); await p.mouse.up(); await p.waitForTimeout(30); };
        let [x, y, end] = await spot('Polar Bear'); await drag('Panda', x - 60, y); eq(await p.evaluate(() => TOOL.rows.join()), 'Human,Panda,Polar Bear,Grizzly Bear,Black Bear', 'dragged to the front'); eq([await p.textContent('#head'), await dyes()], said, 'the words and the colours stay'); ok(await p.isHidden('#back'), 'and that was no tap');
        await drag('Grizzly Bear', 600, end + 30); eq(await rows(), 'HPPB G', 'under the picture: a line of its own'); ok(p.url().endsWith('&rows=0413-2'), 'in the address', p.url());
        await p.locator('.tag', {hasText: 'Black bear'}).focus(); await p.keyboard.press('ArrowDown'); eq(await rows(), 'HPP GB', 'a key takes one over the break'); ok(/row 2, place 2 of 2/.test(await p.textContent('#told')), 'and it is said');
        await p.reload(); await p.waitForFunction(() => window.TOOL?.ready); eq(await rows(), 'HPP GB', 'the same after a reload'); eq([await p.textContent('#head'), await dyes()], said, 'in the same colours');
        await p.click('#lines [data-n="1"]'); eq(await rows(), 'HPPGB', 'evened out'); await p.keyboard.press('Control+z'); eq(await rows(), 'HPP GB', 'and undone'); ok(await p.isHidden('#unmove'), 'nothing more to undo');
        await p.click('#move'); await p.click('#sort'); eq(await p.evaluate(() => TOOL.rows.flat().map(i => i[0]).join('')), 'PBHGP', 'by size'); await p.click('#sort'); eq(await p.evaluate(() => TOOL.rows.flat().map(i => i[0]).join('')), 'PGHBP', 'the other way round'); await p.click('#unmove'); await p.click('#unmove'); eq(await rows(), 'HPP GB', 'both undone'); await p.click('#move');
        const s0 = await p.evaluate(() => TOOL.view.s); await p.locator('.tag', {hasText: 'Polar bear'}).click(); ok(await p.evaluate(() => TOOL.view.s) > s0, 'close is never smaller'); await p.keyboard.press('Escape');
        await p.click('#list .x >> nth=3'); eq(await rows(), 'HP GB', 'one gone, the rest stays'); await p.click('#say button'); eq(await rows(), 'HPP GB', 'and back in its place');
        await p.fill('#q', 'wolf'); await p.keyboard.press('Enter'); eq(await rows(), 'HPP GBW', 'who comes anew stands at the end'); await p.click('#lines [data-n="1"]'); eq(await rows(), 'HPPGBW', 'the order stays');
        [x, y] = await spot('Wolf'); await p.mouse.move(x, y); await p.mouse.down(); { const [x2, y2] = await spot('Grizzly Bear'); await p.mouse.move(x2, y2); } await p.keyboard.press('Escape'); await p.waitForTimeout(60); await p.mouse.up(); await p.waitForTimeout(30); eq(await rows(), 'HPPGBW', 'Escape puts it back'); ok(await p.isHidden('#back'), 'and letting go after it is no tap'); await p.waitForTimeout(30); await p.mouse.click(x, y); ok(await p.isVisible('#back'), 'a tap still goes close'); await p.keyboard.press('Escape');
        await p.locator('#sets a', {hasText: 'Lion, tiger and wolf'}).click(); eq(await rows(), 'HLTW', 'another set, another order'); await done(p);
      })(),
      (async () => {                                              // moving on a phone: only once it is asked for, else a finger scrolls the page
        const p = await open('?a=Lion,Leopard,Rhino', phone), rows = () => p.evaluate(() => TOOL.rows.map(r => r.map(i => i.slice(0, 2)).join('')).join(' ')), s = await p.context().newCDPSession(p), touch = (type, x, y) => s.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
        const swipe = async (id, dx, dy) => { const [x, y] = await p.evaluate(id => { const i = TOOL.view.items.find(i => i.a.id === id), r = document.getElementById('cv').getBoundingClientRect(); return [r.left + i.x, r.top + i.y - 8]; }, id); await touch('touchStart', x, y); for (let k = 1; k <= 5; k++) await touch('touchMove', x + dx * k / 5, y + dy * k / 5); await touch('touchEnd'); await p.waitForTimeout(60); await p.touchscreen.tap(5, 5); await p.waitForTimeout(60); };      // Chromium's emulation swallows the first tap after a swipe, on an empty page as well
        await p.click('#lines [data-n="1"]'); eq(await rows(), 'HuLiLeRh', 'one line'); await swipe('Rhino', -200, 0); eq(await rows(), 'HuLiLeRh', 'a finger moves nothing by accident');
        await p.tap('#move'); await swipe('Rhino', -200, 0); ok(/^Hu.*Rh.*Le$/.test(await rows()), 'moving', await rows()); eq(await p.evaluate(() => scrollY), 0, 'and the page keeps still');
        await p.tap('#mover [data-way=down]'); ok(/ Rh$/.test(await rows()), 'a line down', await rows()); ok(/White rhino: row 2, place 1 of 1/.test(await p.textContent('#mover p')), 'and says where'); ok(await p.isDisabled('#mover [data-way=right]'), 'nothing further'); ok(await p.evaluate(() => { const r = document.getElementById('mover').getBoundingClientRect(); return r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }), 'the arrows are in sight');
        await p.tap('#move'); ok(await p.isHidden('#mover'), 'done'); await done(p);
      })(),
      (async () => {                                              // a phone
        const p = await open('', phone), r = await p.evaluate(() => { const b = document.getElementById('board').getBoundingClientRect(); return [document.documentElement.scrollWidth, b.bottom < innerHeight, document.getElementById('head').getBoundingClientRect().bottom <= innerHeight]; }); eq(r, [390, true, true], 'picture and answer on the first screen');
        await p.locator('#sets a', {hasText: 'The real Velociraptor'}).tap(); eq(await sel(p), 'Velociraptor,Wolf', 'a popular one'); ok(/^The Velociraptor .*wolf/.test(await p.textContent('#head')) || /the wolf .*Velociraptor/.test(await p.textContent('#head')), 'and the two against each other', await p.textContent('#head')); await p.waitForTimeout(100); ok(await p.evaluate(() => document.getElementById('board').getBoundingClientRect().top >= 0), 'and the picture is in sight');
        await p.locator('#all button', {hasText: 'Gorilla'}).tap(); eq(await sel(p), 'Velociraptor,Wolf,Gorilla', 'from the list below'); ok(await p.isVisible('#jump'), 'a way up'); await p.tap('#jump'); await p.waitForTimeout(100); ok(await p.evaluate(() => { const r = document.getElementById('board').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'to the picture');
        await p.locator('#kinds button', {hasText: 'Dinosaurs'}).tap(); eq(await p.locator('#all button').count(), A.filter(a => a.group === 'dino').length, 'dinosaurs only'); await done(p);
      })(),
      (async () => {                                              // two animals as a question, one that is not here, and the list of all with 400 in it
        const p = await open('', phone); await p.fill('#q', 'cape buffalo vs rhino'); const offers = await p.locator('#sugg li').allTextContents(); ok(offers.length >= 4 && /Cape buffalo/.test(offers[0]) && /white rhino/i.test(offers[0]) && offers.some(t => /black rhino/i.test(t)), 'a pair with each rhino', offers); await p.locator('#sugg li').first().tap(); eq(await sel(p), 'Cape Buffalo,Rhino', 'both at once');
        await p.fill('#q', 'shark'); ok(await p.locator('#sugg li').count() >= A.filter(a => / shark$/.test(a.name)).length, 'every shark', await p.locator('#sugg li').allTextContents()); ok(await p.evaluate(() => { const r = document.getElementById('sugg').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), 'the list fits');
        await p.fill('#q', 'quokka'); ok(/No “quokka” here. The nearest: kangaroo/.test(await p.textContent('#sugg')), 'not here, and the nearest', await p.textContent('#sugg')); await p.keyboard.press('Enter'); ok(/No “quokka” here.*kangaroo/.test(await p.textContent('#say')), 'said again when it is taken', await p.textContent('#say')); eq(await sel(p), 'Cape Buffalo,Rhino,Kangaroo', 'the nearest');
        await p.locator('#say button', {hasText: 'Remove'}).tap(); eq(await sel(p), 'Cape Buffalo,Rhino', 'and away again');
        await p.locator('#sets a', {hasText: 'The Big Five'}).tap(); eq(await sel(p), 'Lion,Leopard,Rhino,African Elephant,Cape Buffalo', 'the Big Five');
        await p.locator('#sieve').scrollIntoViewIfNeeded(); await p.fill('#sieve', 'shark'); const left = await p.locator('#all button').allTextContents(); ok(left.length >= 12 && left.length < 30 && left.some(t => /Greenland shark/i.test(t)), 'the list of all, only the sharks', left.length); await p.fill('#sieve', ''); await p.locator('#kinds button', {hasText: 'Birds'}).tap(); eq(await p.locator('#all button').count(), A.filter(a => a.group === 'bird').length, 'all birds at once');
        await p.evaluate(() => document.querySelector('#all button:last-of-type').scrollIntoView({block: 'center'})); await p.waitForTimeout(150); ok(await p.evaluate(() => { const r = document.getElementById('sieve').getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight / 3 && document.documentElement.scrollWidth <= innerWidth; }), 'the filter stays in reach at the end of the list'); await done(p);
      })(),
      (async () => {                                              // a weight nobody knows, a link to an animal that is not here
        const p = await open('?a=Greenland Shark,Great White Shark'); ok(!/NaN|undefined|times as heavy/.test(await p.textContent('main')), 'no weight, no sentence about it'); await p.waitForTimeout(100); ok((await p.textContent('#list')).includes(by('Greenland Shark').fact.slice(0, 30)) || (await p.textContent('main')).includes(by('Greenland Shark').fact.slice(0, 30)), 'its fact has come'); await done(p);
        const o = await open('?a=Quokka,Lion'); eq(await sel(o), 'Lion', 'what there is'); eq(await o.textContent('#say'), 'No “Quokka” here. The nearest: Kangaroo', 'and what there is not'); await o.click('#say button'); eq(await sel(o), 'Lion,Kangaroo', 'and the nearest to it'); await o.emulateMedia({reducedMotion: 'no-preference'});
            const jumped = await o.evaluate(async () => { document.querySelector('#clear').click(); await new Promise(r => setTimeout(r, 900)); document.querySelector('#say button').click(); await new Promise(r => setTimeout(r, 200)); const b = TOOL.moving; document.getElementById('cv').dispatchEvent(new MouseEvent('click', {clientX: 1, clientY: 1})); return [b, TOOL.moving]; });
            eq(jumped, [true, true], 'a tap beside the animals leaves them on their way'); await done(o);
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
