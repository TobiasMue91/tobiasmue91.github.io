#!/usr/bin/env node
// Test suite for tools/bloomplan.html (Bloomplan, the plant care plan).
//
// The page promises: a plant's name in any of four languages, with typos, gives at once how often to water it, when to look
// next and a calendar that keeps to the printed rhythm; what it says about pets is what the ASPCA lists say; a plant outside
// its list is classified by a language model whose answer can neither break the page nor call a toxic plant harmless.
// The logic lives in the page's DOM-free <script id="core"> block, run here in Node:
//   table   157 plants, every code known, four languages complete; toxicity against the ASPCA lists as read for this suite;
//           shade and tap water against the tables of Nebraska Extension G2205
//   find    names, typos, nicknames, extra words, other alphabets; what is ambiguous or unknown is never taken for sure
//   days    intervals exactly as printed over years, leap days, both hemispheres, the change of season, plants that rest dry,
//           pot, light and clay, unknown, past and future dates; feeding and the monthly round against a slow count
//   reply   usable, partial, hostile and broken answers of the model; pets never from the model; renamed plants
//   files   the calendar file line by line after RFC 5545; the PDF's structure, page count, text and widths
//   page    (Chromium, starts its own server; the AI is played by the test) first visit, typing, choosing, dates, undo, shelf,
//           reload, two tabs, damaged saves, links, languages, AI found, unknown, failing, cancelled and hostile, keyboard,
//           downloads, and that nothing leaves the browser unless AI is asked, and then only the name
//
//   npm run test:bloomplan                  # or: node test/bloomplan.mjs, about ten seconds
//   node test/bloomplan.mjs find days       # named suites only
import {readFileSync, existsSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import {createRequire} from 'module';
import {createServer} from 'http';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const picked = process.argv.slice(2).filter(a => !a.startsWith('--')), suites = picked.length ? picked : ['table', 'find', 'days', 'reply', 'files', 'page'];
let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; if (failures < 60) console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const section = name => { if (!suites.includes(name)) return false; console.log(`=== ${name} ===`); return true; };

const html = readFileSync(join(ROOT, 'tools', 'bloomplan.html'), 'utf8');
const B = new Function(html.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nreturn Bloom;')();
const P = B.BY_ID, day = s => B.fromISO(s), iso = B.toISO;
const opt = (last, today = last || '2026-12-24', more = {}) => ({last: last && day(last), today: day(today), pot: 'm', spot: 'normal', clay: false, young: false, south: false, ...more});
const dates = (id, o, n, days = 400) => B.schedule(P[id], o, days).slice(0, n).map(e => iso(e.day));

if (section('table')) {
  eq(B.PLANTS.length, 157, 'number of plants');
  eq(new Set(B.PLANTS.map(p => p.id)).size, 157, 'ids are unique');
  for (const p of B.PLANTS) {
    check(/^[a-z0-9-]+$/.test(p.id) && p.names.length === 4 && p.names.every(n => n.length && n.every(Boolean)), `${p.id}: a name in every language`);
    check(p.min <= p.lo && p.lo < p.hi && p.min >= -25 && p.hi <= 32, `${p.id}: temperatures`, [p.min, p.lo, p.hi]);
    check(p.grow >= 1 && p.grow <= 21 && (p.rest === 0 || p.rest >= p.grow), `${p.id}: waters less often while it rests`, [p.grow, p.rest]);
    for (const lang of B.LANGS) for (const south of [false, true]) for (const spot of ['dark', 'normal', 'sunny']) {
      const W = B.words4(p, opt(null, '2026-12-24', {south, spot, young: true}), lang), all = JSON.stringify(W);
      if (/undefined|null|\{\w\}|NaN/.test(all)) check(false, `${p.id} in ${lang}: words`, all.match(/.{30}(undefined|null|\{\w\}|NaN).{10}/)?.[0]); else passes++;
    }
  }
  for (const [k, v] of Object.entries(B.T)) check(v.length === 4 && v.every(s => typeof s === 'string' && s.trim() === s && s), `text ${k} in four languages`);
  // As read from aspca.org in December 2026: which plants of the table (by species, genus or their old names) stand on the lists for cats and dogs
  const TOXIC = `philodendron-birkin string-of-dolphins african-milk-tree desert-rose chrysanthemum lily dahlia lantana hosta boxwood oleander fig-tree bay-laurel oregano lemongrass catnip monstera monkey-mask pothos satin-pothos heartleaf-philodendron tree-philodendron snake-plant cylindrical-snake-plant peace-lily anthurium aglaonema dieffenbachia alocasia caladium syngonium rubber-plant weeping-fig fiddle-leaf-fig ginseng-ficus umbrella-tree dragon-tree corn-plant lucky-bamboo yucca ti-plant tradescantia english-ivy string-of-pearls aloe-vera jade-plant kalanchoe crown-of-thorns pencil-cactus asparagus-fern sago-palm bird-of-paradise polyscias rex-begonia polka-dot-begonia cyclamen poinsettia amaryllis clivia azalea gardenia oxalis coleus lemon-tree mint parsley chives lavender tomato geranium hydrangea`.split(' '), SAFE = `ripple-peperomia cape-primrose gloxinia oncidium mini-rose fuchsia petunia busy-lizzie camellia japanese-maple dill lemon-balm cucumber calathea rattlesnake-plant prayer-plant nerve-plant polka-dot-plant money-tree ponytail-palm spider-plant cast-iron-plant pilea aluminium-plant baby-rubber-plant watermelon-peperomia swedish-ivy hoya haworthia echeveria burros-tail living-stones prickly-pear christmas-cactus rhipsalis boston-fern birds-nest-fern staghorn-fern areca-palm kentia-palm parlour-palm majesty-palm banana-plant norfolk-pine moth-orchid dendrobium african-violet jasmine hibiscus bromeliad venus-flytrap basil rosemary thyme coriander sage strawberry`.split(' ');
  for (const id of TOXIC) check(['ox', 'sap', 'tox', 'high'].includes(P[id]?.pets), `${id} is on the ASPCA list of toxic plants`, P[id]?.pets);
  for (const id of SAFE) check(['ok', 'okg'].includes(P[id]?.pets), `${id} is on the ASPCA list of non-toxic plants`);
  for (const p of B.PLANTS) if (!TOXIC.includes(p.id) && !SAFE.includes(p.id)) check(p.pets === 'unk' || p.pets === 'bad', `${p.id} is on neither list, and the page says so`, p.pets);
  // Nebraska Extension G2205: Table I (low light), Table II (direct sun or bright light), and the plants to spare from fluoride
  for (const id of 'aglaonema birds-nest-fern cast-iron-plant parlour-palm corn-plant heartleaf-philodendron snake-plant pothos'.split(' ')) eq(P[id].light, 'shade', `${id} copes with low light`);
  for (const id of 'croton coffee-plant jade-plant hoya african-violet christmas-cactus'.split(' ')) check(P[id].light !== 'shade', `${id} wants light`);
  for (const id of 'dragon-tree corn-plant lucky-bamboo ti-plant spider-plant'.split(' ')) check(P[id].tips.includes('tapwater'), `${id}: tap water browns its tips`);
}

if (section('find')) {
  const first = (q, lang = 'en') => { const f = B.find(q, lang); return f.sure ? f.hits[0].p.id : null; };
  for (const [q, id, lang] of [['monstera', 'monstera'], ['  MONSTERA  ', 'monstera'], ['Monstera deliciosa', 'monstera'], ['my big monstera plant 🌱', 'monstera'], ['monstrea', 'monstera'], ['swiss cheese plant', 'monstera'],
    ['snakeplant', 'snake-plant'], ['Sansevieria', 'snake-plant'], ['mother-in-law’s tongue', 'snake-plant'], ['peace lilly', 'peace-lily'], ['Alo vera', 'aloe-vera'], ['devil\'s ivy', 'pothos'], ['money tree', 'money-tree'],
    ['how often should i water orchids', 'moth-orchid'], ['zz plant', 'zz-plant'], ['Glückskastanie', 'money-tree', 'de'], ['gluckskastanie', 'money-tree', 'de'], ['Einblatt', 'peace-lily', 'de'], ['Grünlilie', 'spider-plant'], ['Efeutute', 'pothos', 'fr'],
    ['Orquídea', 'moth-orchid', 'es'], ['orquidea', 'moth-orchid', 'es'], ['basilic', 'basil', 'fr'], ['Fougère', 'boston-fern', 'fr'], ['Tomato', 'tomato'], ['Basil', 'basil'], ['Ficus', 'weeping-fig'], ['cactus', 'golden-barrel'], ['Glückskastanie 30cm 2 Jahre', 'money-tree', 'de'], ['3 year old basil 12 cm', 'basil'], ['snake plant 15 cm', 'snake-plant'], ['Peace lily 9cm', 'peace-lily'], ['12 cm money tree', 'money-tree']]) eq(first(q, lang), id, `“${q}” is ${id}`);
  for (const q of ['', '   ', '竹', 'asdfqwer', '🌱', 'oak', 'philodendron gloriosum', 'hoya linearis', 'string of', 'zz', 'car', '<b>', 'plant', 'a'.repeat(200), '\u0000', '.*', 'constructor', '__proto__']) eq(first(q), null, `“${q.slice(0, 20)}” is not taken for one plant`);
  const kin = q => B.find(q, 'en').kin?.id; eq(['hoya linearis', 'philodendren gloriosum', 'sansevieria moonshine', 'calathea roseopicta'].map(q => kin(q) && B.BY_ID[kin(q)].latin.split(' ')[0]), ['Hoya', 'Philodendron', 'Dracaena', 'Goeppertia'], 'a species outside the list gets the plan of its genus');
  eq(['dragon fruit cactus', 'lemon verbena', 'peace rose', 'hoya', 'my car'].map(kin), Array(5).fill(undefined), 'but never by a common name alone'); eq([kin('snake plant moonshine'), kin("Pothos n'joy")], ['snake-plant', 'pothos'], 'and a cultivar that of its plant'); eq(B.spell('Philodendren Gloriosum 12cm', P['heartleaf-philodendron']), 'Philodendron Gloriosum', 'sizes on the tag are no part of the name'); eq([B.spell('philodendren gloriosum', P.pothos), B.spell('philodendren gloriosum', P['heartleaf-philodendron']), B.spell('snake plant moonshine', P['snake-plant'])], ['Philodendren gloriosum', 'Philodendron gloriosum', 'Snake plant moonshine'], 'a slip in the genus is put right');
  eq(['Philodendren Birkin 12cm', 'Medinila  17 cm', 'basil 4 in', 'Ficus 9cm', 'T 24 cm palm', 'Glückskastanie 30cm 2 Jahre', 'basil', 'fern 3cm', '112cm fern', '3 inch basil'].map(B.potIn), ['m', 'm', 's', 's', 'l', null, null, null, null, 's'], 'the pot as printed on the tag, but no plant heights');
  const ferns = B.find('fern', 'en').hits.map(h => h.p.type); check(ferns.length >= 5 && ferns.slice(0, 5).every(t => t === 'fern' || t === 'climber'), 'fern lists the ferns', ferns.join());
  for (const p of B.PLANTS) for (let l = 0; l < 4; l++) { const f = B.find(p.names[l][0], B.LANGS[l]); if (!(f.sure && f.hits[0].p === p)) check(false, `${p.names[l][0]} (${B.LANGS[l]}) finds ${p.id}`, f.hits.slice(0, 2).map(h => h.p.id + h.score).join()); else passes++; }
  for (const p of B.PLANTS) eq(B.fromLatin(p.latin)?.id, p.id, `Latin ${p.latin}`);
  const t = performance.now(); for (let i = 0; i < 200; i++) B.find('philodendrom hederaceun', 'en'); check((performance.now() - t) / 200 < 12, 'typing never waits', (performance.now() - t) / 200 + ' ms');
}

if (section('days')) {
  eq(iso(B.dayOf(1970, 1, 1)), '1970-01-01', 'day nought'); eq(B.dayOf(2024, 3, 1) - B.dayOf(2024, 2, 28), 2, 'leap year'); eq(B.dayOf(2100, 3, 1) - B.dayOf(2100, 2, 28), 1, 'no leap year in 2100');
  for (const bad of ['', null, '2026-02-31', '2026-13-01', '24.12.2026', '2026-1-1', 'x']) eq(B.fromISO(bad), null, `no date: ${bad}`);
  eq(dates('monstera', opt('2026-12-24'), 8), ['2027-01-07', '2027-01-21', '2027-02-04', '2027-02-18', '2027-03-04', '2027-03-11', '2027-03-18', '2027-03-25'], 'monstera: 14 days in winter, then 7');
  eq(dates('monstera', opt('2028-02-22'), 2), ['2028-03-07', '2028-03-14'], 'over a leap day');
  eq(dates('aloe-vera', opt('2027-02-27'), 2), ['2027-04-03', '2027-04-17'], 'a winter interval begun in February is kept to its end');
  eq(dates('monstera', opt('2027-01-04', undefined, {south: true}), 2), ['2027-01-11', '2027-01-18'], 'January is summer in the south');
  eq(dates('monstera', opt('2027-06-01', undefined, {south: true}), 2), ['2027-06-15', '2027-06-29'], 'and June is winter');
  eq(dates('monstera', opt(null, '2026-12-24'), 2), ['2026-12-24', '2027-01-07'], 'nobody knows when: today first');
  eq(dates('monstera', opt('2026-12-01', '2026-12-24'), 3), ['2026-12-24', '2027-01-07', '2027-01-21'], 'overdue: today, then onwards'); eq(iso(B.status(P.monstera, opt('2026-12-01', '2026-12-24')).due), '2026-12-15', 'and since when');
  eq(dates('monstera', opt('2027-01-10', '2026-12-24'), 2), ['2027-01-10', '2027-01-24'], 'a date ahead is the first watering');
  eq(dates('monstera', opt('1990-01-01', '2026-12-24'), 1), ['2026-12-24'], 'a date long ago');
  eq(dates('living-stones', opt('2026-11-25', '2026-12-24'), 2), ['2027-04-01', '2027-04-22'], 'living stones stay dry from December to March');
  eq(dates('living-stones', opt('2027-01-05'), 1), ['2027-04-01'], 'also when watered in between'); eq(B.everyAt(P['living-stones'], opt('2027-01-05'), day('2027-01-05')), 0, 'and say so');
  eq([B.every(P.monstera, {pot: 's'}, 'grow'), B.every(P.monstera, {pot: 'm'}, 'grow'), B.every(P.monstera, {pot: 'l'}, 'grow'), B.every(P.monstera, {pot: 'm', clay: true}, 'grow'), B.every(P.monstera, {pot: 'm', spot: 'dark'}, 'grow'), B.every(P.monstera, {pot: 'm', spot: 'sunny'}, 'grow')], [5, 7, 10, 5, 10, 7], 'small, clay and sunny dry faster, large and dark slower');
  eq(B.every(P['air-plant'], {pot: 'x', clay: true}, 'grow'), 4, 'an air plant has no pot'); eq(B.every(P.tomato, {pot: 's', clay: true, spot: 'sunny'}, 'grow'), 1, 'never more than daily');
  { // looked, still damp: again after a quarter of the interval, then the rhythm goes on from there
    const o = opt(null, '2026-12-24', {damp: day('2026-12-24')}); eq(dates('monstera', o, 2), ['2026-12-28', '2027-01-11'], 'still damp'); eq(iso(B.status(P.monstera, {...o, today: day('2026-12-30')}).due), '2026-12-28', 'due when that day has gone by');
    eq(dates('monstera', opt('2026-12-20', '2026-12-24', {damp: day('2026-12-10')}), 1), ['2027-01-03'], 'an older test does not outweigh a watering'); eq(B.schedule(P['moth-orchid'], opt(null), 60).filter(e => e.jobs.includes('feed')).map(e => iso(e.day)), ['2027-01-03', '2027-02-02'], 'a plan begun late in a month feeds from the next one on'); eq(B.again(P.basil, opt(null), day('2026-12-24')), 1, 'never less than a day'); eq(B.again(P['living-stones'], opt(null), day('2026-12-24')), 7, 'nor more than a week');
  }
  for (const p of B.PLANTS) for (const pot of ['s', 'm', 'l', 'x']) for (const spot of ['dark', 'normal', 'sunny']) for (const s of ['grow', 'rest']) { const n = B.every(p, {pot, spot, clay: true}, s); check(n <= 5 || [7, 10].includes(n) || n % 7 === 0, `${p.id}: ${n} is no step people count in`); }
  let bad = 0;
  for (const p of B.PLANTS) for (const south of [false, true]) for (const more of [{}, {pot: 's', clay: true, spot: 'sunny'}, {pot: 'x', spot: 'dark'}]) {
    const o = opt('2026-12-24', '2026-12-24', {south, ...more}), S = B.schedule(p, o, 1100), slow = [], rate = !p.feed ? 0 : p.feed <= 2 ? 2 : p.feed <= 5 ? 1 : .5;
    let prev = o.last; const seen = {};
    for (const e of S) {
      const gap = e.day - prev, iv = B.everyAt(p, o, prev), next = B.everyAt(p, o, e.day);
      if (!(gap === iv || iv !== next && gap < Math.max(iv, 1) || iv === 0 || gap > 60 && p.rest === 0)) { if (!bad++) check(false, `${p.id}: ${iso(prev)} to ${iso(e.day)} is not the printed ${iv} days`); }
      const month = iso(e.day).slice(0, 7), was = iso(prev).slice(0, 7), m = +month.slice(5), [a, b] = p.feedMonths.map(x => south ? (x + 5) % 12 + 1 : x), inFeed = a <= b ? m >= a && m <= b : m >= a || m <= b;
      if (e.jobs.includes('check') !== (month !== was)) { if (!bad++) check(false, `${p.id}: monthly care on ${iso(e.day)}`); }
      if (e.jobs.includes('feed')) { seen[month] = (seen[month] || 0) + 1; if (!inFeed || !rate) if (!bad++) check(false, `${p.id} fed out of season, ${iso(e.day)}`); }
      if (e.jobs[0] !== 'water' || e.day < o.today) if (!bad++) check(false, `${p.id}: ${iso(e.day)}`);
      prev = e.day;
    }
    if (Object.values(seen).some(n => n > Math.max(1, rate))) if (!bad++) check(false, `${p.id} fed too often`, JSON.stringify(seen));
    if (rate && !Object.keys(seen).length) if (!bad++) check(false, `${p.id} is never fed`);
  }
  check(!bad, 'three years of 157 plants in 6 settings keep to the printed rhythm', bad + ' faults');
  const c = B.change(P.monstera, opt('2026-12-24')); eq([iso(c.day), c.now, c.every], ['2027-03-01', 14, 7], 'the change of season is announced'); eq(B.change(P.monstera, opt('2027-10-31')).every, 14, 'and in autumn');
  check(/March – September/.test(B.range([3, 9], 'en', false)) && /September – March/.test(B.range([3, 9], 'en', true)) && B.range([1, 12], 'en', false) === '', 'months in both hemispheres');
}

const good = {kind: 'plant', latin: 'Hoya linearis', name: 'hoya linearis', about: 'A trailing plant from the Himalayas.', type: 'trailer', soil_dryness_before_watering: 'top_half_dry', water_every_days_growing_season: 8, water_every_days_rest_season: 16, rest_months_northern_hemisphere: [11, 2],
  light: 'bright_window_some_sun', min_celsius: 10, ideal_celsius: [15, 25], humidity: 'normal_room', soil: 'airy_mix_with_bark', feed_every_weeks: 4, feed_months_northern_hemisphere: [3, 9], jobs: ['turn'], repot_every_years: '2-3', tips: ['rot', 'tight']};
if (section('reply')) {
  const read = (o, wrap = s => s) => B.readReply(wrap(JSON.stringify(o)));
  const p = read(good).plant; eq([p.ai, p.name, p.dry, p.grow, p.rest, p.light, p.pets], [true, 'Hoya linearis', 'half', 8, 16, 'bright', 'okg'], 'a usable answer');
  eq(read(good, s => '```json\n' + s + '\n```').plant.latin, 'Hoya linearis', 'fenced'); eq(read(good, s => 'Sure! ' + s + ' Enjoy.').plant.latin, 'Hoya linearis', 'with talk around it');
  eq(read({...good, latin: 'Monstera deliciosa Liebm.'}).plant.id, 'monstera', 'a plant of the list comes from the list'); eq(read({...good, latin: 'Sansevieria trifasciata'}).plant.id, 'snake-plant', 'by its old name too'); eq(read({...good, latin: 'Phalaenopsis spp.'}).plant.id, 'moth-orchid', 'a genus alone');
  eq(read({kind: 'unknown'}), {none: 'unknown'}, 'unknown'); eq(read({kind: 'not_a_plant'}), {none: 'not_a_plant'}, 'not a plant');
  for (const x of ['', 'null', '[]', '{}', '{"kind":"plant"}', 'Sorry, I cannot help.', undefined, null, '{"kind":"plant","latin":"X y","light":"purple"}']) eq(B.readReply(x), {bad: true}, `unusable: ${x}`);
  // The model called Philodendron 'Birkin' harmless. Its word on pets counts for nothing
  for (const [latin, pets] of [['Philodendron gloriosum', 'toxg'], ['Lilium candidum', 'high'], ['Euphorbia obesa', 'toxg'], ['Lavandula stoechas', 'toxg'], ['Goeppertia orbifolia', 'okg'], ['Peperomia rotundifolia', 'okg'], ['Bougainvillea glabra', 'unk'], ['Quercus robur', 'unk']]) eq(read({...good, latin, pets: 'not_toxic'}).plant.pets, pets, `${latin} and pets`);
  const wild = read({...good, name: '<img src=x onerror=alert(1)>', about: 'a'.repeat(999), water_every_days_growing_season: 900, water_every_days_rest_season: '3', min_celsius: 99, ideal_celsius: [40, -9], rest_months_northern_hemisphere: [0, 13], tips: ['__proto__', 'rot', 7], jobs: 'turn', feed_every_weeks: null}).plant;
  check(!/[<>]/.test(wild.name) && wild.about.length <= 200, 'no markup, no endless text', wild.name); eq([wild.grow, wild.rest, wild.lo, wild.hi, wild.restMonths, wild.tips, wild.jobs], [60, 60, 0, 40, [11, 2], ['rot'], []], 'numbers in bounds, unknown ids dropped');
  for (const lang of B.LANGS) { check(B.schedule(wild, opt('2026-12-24'), 365).length > 3 && !/undefined/.test(JSON.stringify(B.words4(wild, opt(null), lang))), `and it makes a plan in ${lang}`); const m = B.prompt('竹', lang); check(m.length === 2 && m[1].content === 'Plant: 竹' && !/undefined/.test(m[0].content) && m[0].content.includes({en: 'English', de: 'German', fr: 'French', es: 'Spanish'}[lang]), `the question in ${lang}`); }
}

const words = {act: 'Test the soil, water if dry', later: 'Later', only: 'But only', monthly: 'Monthly care', locale: 'en-GB', weekStart: 1, rhythm: 'Water about every 14 days, until March, then every 7 days.', rows: W => [['When', W.test], ['Light', W.light], ['Good to know', W.tips.join(' ')]], note: 'An estimate.', made: 'Made on'};
if (section('files')) {
  for (const lang of B.LANGS) for (const id of ['monstera', 'tomato', 'living-stones', 'basil']) {
    const f = B.ics(P[id], opt('2026-12-24'), lang, words, '20261224T120000Z'), raw = f.split('\r\n'), n = B.schedule(P[id], opt('2026-12-24'), 365).length;
    check(raw.every(l => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(f) && f.endsWith('END:VCALENDAR\r\n'), `${id} ${lang}: lines of 75 bytes ended by CR LF`);
    const lines = f.replace(/\r\n[ \t]/g, '').split('\r\n'), at = k => lines.filter(l => l.startsWith(k)), count = k => lines.filter(l => l === k).length;
    check([count('BEGIN:VEVENT'), count('END:VEVENT'), count('BEGIN:VALARM'), count('END:VALARM')].every(x => x === n), `${id} ${lang}: ${n} events with an alarm each`);
    eq(new Set(at('UID:')).size, n, 'no two alike'); eq(at('DTSTART;VALUE=DATE:').map(l => l.slice(19)), B.schedule(P[id], opt('2026-12-24'), 365).map(e => iso(e.day).replace(/-/g, '')), 'on the days of the plan');
    check(at('DTEND').every((l, i) => +l.slice(17) !== +at('DTSTART')[i].slice(19)), 'the end is the day after');
    check(at('SUMMARY').concat(at('DESCRIPTION')).every(l => !/(^|[^\\])[;,]/.test(l.replace(/^\w+:/, '').replace(/\\\\/g, ''))), 'commas and semicolons escaped');
  }
  for (const [id, o, lang] of [['monstera', opt(null), 'en'], ['tomato', opt('2026-12-20', '2026-12-24', {pot: 's'}), 'de'], ['moth-orchid', opt(null), 'es'], ['lithops', opt(null), 'fr'], ['bird-of-paradise', opt(null), 'fr']]) {
    const p = P[id] || P['living-stones'], f = B.pdf(p, o, lang, words), n = +f.match(/\/Count (\d+)/)[1];
    check(/^[\x00-\x7f]*$/.test(f) && f.startsWith('%PDF-1.4') && f.endsWith('%%EOF\n'), `${id}: plain ASCII, begins and ends as a PDF`);
    const pos = f.slice(f.indexOf('xref\n')).match(/^\d{10} 00000 n $/gm).map(l => +l.slice(0, 10)); pos.forEach((x, i) => check(f.startsWith(`${i + 1} 0 obj`, x), `${id}: object ${i + 1} is where the table says`)); check(f.startsWith('xref', +f.match(/startxref\n(\d+)/)[1]), 'and the table too');
    for (const m of f.matchAll(/\/Length (\d+)>>\nstream\n/g)) check(f.startsWith('\nendstream', m.index + m[0].length + +m[1]), `${id}: stream length`);
    const text = [...f.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')); check(text.includes(B.nameOf(p, lang)) && text.includes(`1 / ${n}`) && text.includes(`${n} / ${n}`), `${id}: name and page numbers`, n);
    for (const m of f.matchAll(/BT \/(\w) ([\d.]+) Tf [\d. ]+ rg ([\d.]+) (-?[\d.]+) Td <([0-9a-f]+)>/g)) { const s = Buffer.from(m[5], 'hex').toString('latin1'); const right = +m[3] + B.textWidth(s, +m[2], m[1]); if (right > 552 || +m[3] < 40 || +m[4] < 20) check(false, `${id}: “${s}” leaves the page`, right); else passes++; }
  }
  const odd = {...B.readReply(JSON.stringify(good)).plant, name: '竹 ≥ 🌱', latin: 'Bambusa'}; check(B.pdf(odd, opt(null), 'en', words).includes('/Title<feff7af9'), 'another alphabet stays in the title'); eq(B.fileName(odd, 'en'), 'bloomplan-bambusa', 'and the file is named in Latin');
  eq([B.fileName(P['money-tree'], 'de'), B.fileName(P['moth-orchid'], 'es')], ['bloomplan-gluckskastanie', 'bloomplan-orquidea-mariposa'], 'file names keep their letters'); // the old page wrote bloomplan-gl-ckskastanie.pdf
}

if (section('page')) await page();
async function page() {
  let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { try { pw = createRequire('/')('playwright'); } catch { console.log('  skipped: playwright not installed'); return; } }
  const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml'};
  const server = createServer((q, r) => { const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !existsSync(f) || !extname(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, {'Content-Type': TYPES[extname(f)] || 'text/plain'}); r.end(readFileSync(f)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/tools/bloomplan.html`, browser = await pw.chromium.launch(), errors = [];
  const NOW = new Date('2026-12-24T10:00:00');
  const visit = async (query = '', {locale = 'en-GB', zone = 'Europe/Berlin', phone = true, ai, save, ctx} = {}) => {
    const c = ctx || await browser.newContext({locale, timezoneId: zone, viewport: phone ? {width: 390, height: 844} : {width: 1280, height: 800}, hasTouch: phone, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true});
    if (!ctx) { await c.route(u => !u.href.startsWith('http://127.0.0.1'), r => { if (r.request().url().includes('workers.dev')) { c.asked.push(r.request().postDataJSON()); return ai ? ai(r) : r.abort(); } c.outside.push(r.request().url()); return r.abort(); }); c.asked = []; c.outside = []; if (save !== undefined) await c.addInitScript(s => { if (!sessionStorage.once) { sessionStorage.once = 1; localStorage.setItem('bloomplan', s); } }, save); }
    const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_FAILED|Failed to load/.test(m.text()) && errors.push(m.text())); p.on('dialog', d => { errors.push('dialog ' + d.message()); d.dismiss(); });
    await p.clock.setFixedTime(NOW); await p.goto(base + query); return p;
  };
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const T = async (p, id) => (await p.textContent('#' + id)).replace(/\u00a0/g, ' '), reply = o => r => r.fulfill({json: {choices: [{message: {content: JSON.stringify(o)}}]}});
  const run = async (name, fn) => { try { await fn(); } catch (e) { check(false, name, e.message.split('\n')[0]); } };
  await Promise.all([
    run('first visit', async () => {
      const p = await visit(); eq([await T(p, 'who'), await T(p, 'every'), await T(p, 'badge'), await p.inputValue('#name')], ['Monstera', 'every 14 days', 'Example', ''], 'a worked example, the field empty'); check(await p.$$eval('#gauge .plant path', e => e.length > 5), 'with its picture');
      eq(await T(p, 'next'), 'Test the soil today', 'nobody said when it was watered'); eq((await T(p, 'nextIn')).replace(',', ''), 'Dry? Water now then check on Thu 7 Jan. Damp? Check again in 4 days.', 'both ways on from there');
      check(/every 14 days/.test(await p.innerText('#tag')) && await p.evaluate(() => document.querySelector('#nextBox').getBoundingClientRect().bottom < innerHeight), 'the answer is on a phone’s first screen');
      eq(await p.evaluate(() => localStorage.bloomplan ?? null), null, 'nothing stored'); check(/AI Plant Care Plan/.test(await p.title()), 'title');
      check(await p.isHidden('#did') && await p.isHidden('#keep'), 'an example asks nothing of anybody'); await p.fill('#name', 'monstera'); check(await p.isHidden('#badge') && await p.isVisible('#keep'), 'typed, it is the visitor’s own'); await p.click('#how'); check(/Push a finger in/.test(await p.innerText('#howSay')), 'how to test, on the spot'); await p.click('#how'); check(await p.isHidden('#howSay'), 'and away again');
      eq([await T(p, 'did'), await T(p, 'damp')], ['I watered it', 'Still damp'], 'the test has two answers'); await p.click('#damp'); check(/28 Dec/.test(await T(p, 'next')), 'still damp: look again in four days', await T(p, 'next')); check(await p.isHidden('#damp') && await T(p, 'did') === 'Undo', 'can be undone'); await p.click('#did'); eq(await T(p, 'next'), 'Test the soil today', 'and is');
      await p.fill('#name', 'basil'); eq([await T(p, 'who'), await T(p, 'every')], ['Basil', 'every 4 days'], 'the result follows the typing'); check(await p.isHidden('#badge'), 'no example any more');
      await p.fill('#name', 'snak'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); eq(await T(p, 'who'), 'Snake plant', 'chosen by keyboard'); await p.fill('#name', 'peace lily 9cm'); eq([await p.inputValue('#pot'), await T(p, 'who')], ['s', 'Peace lily'], 'the pot from the tag'); check(/up to 11 cm/.test(await T(p, 'basis')), 'is named in the estimate'); await p.fill('#name', 'snake plant 15 cm'); await p.keyboard.press('Enter');
      await p.fill('#last', '2026-12-20'); check(/Next check: Sun,? 24 Jan/.test(await T(p, 'next')), 'counts from the date', await T(p, 'next')); eq(await T(p, 'nextIn'), 'In 31 days. Dry then? Water. Damp? Give it 7 more days.', 'in days, and what then');
      await p.click('#did'); check(/28 Jan/.test(await T(p, 'next')), 'watered today'); await p.click('#did'); eq([await p.inputValue('#last'), await T(p, 'did')], ['2026-12-20', 'I watered it today'], 'undone with the same button');
      await p.selectOption('#pot', 's'); eq(await T(p, 'every'), 'every 4 weeks', 'a small pot dries sooner'); await p.check('#clay'); eq(await T(p, 'every'), 'every 3 weeks', 'a clay one more so');
      await p.selectOption('#spot', 'sunny'); check(await p.isVisible('#warn'), 'too much sun for it is said'); await p.click('#chips li:first-child button'); check(await p.isVisible('#r_pets') && /vet/.test(await T(p, 'r_pets')), 'the pet warning opens its details'); await p.reload();
      eq([await T(p, 'who'), await p.inputValue('#last'), await p.inputValue('#pot'), await p.isChecked('#clay'), await p.inputValue('#name')], ['Snake plant', '2026-12-20', 's', true, 'Snake plant'], 'all there after a reload');
      await p.fill('#last', ''); eq(await T(p, 'next'), 'Test the soil today', 'date taken away'); eq(p.context().asked.length, 0, 'the AI was never asked'); check(p.context().outside.every(u => /fonts\.g/.test(u)), 'nothing left the browser', p.context().outside.join()); await p.context().close();
    }),
    run('links and languages', async () => {
      let p = await visit('?plant=moth-orchid', {locale: 'de-DE'}); eq([await T(p, 'who'), await T(p, 'verb'), await T(p, 'every'), await p.getAttribute('html', 'lang')], ['Schmetterlingsorchidee', 'Tauchen etwa', 'alle 10 Tage', 'de'], 'link, in German');
      await p.selectOption('#lang', 'fr'); eq([await T(p, 'who'), await p.inputValue('#name')], ['Orchidée papillon', 'Orchidée papillon'], 'then in French'); await p.reload(); eq(await p.getAttribute('html', 'lang'), 'fr', 'kept');
      await p.click('#link'); check((await p.evaluate(() => navigator.clipboard.readText())).endsWith('/tools/bloomplan.html?plant=moth-orchid'), 'the link names the plant only'); await p.context().close();
      p = await visit('?plant=hoya%20linearis'); eq([await p.inputValue('#name'), await T(p, 'who'), await p.isVisible('#kin')], ['hoya linearis', 'Hoya linearis', true], 'a relative of a listed plant gets that plan, and is told so'); await p.click('#keep'); await p.reload(); eq([await p.inputValue('#name'), await p.textContent('#mine .go b')], ['hoya linearis', 'hoya linearis'], 'kept under its own name');
      { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#ics')]); eq(d.suggestedFilename(), 'bloomplan-hoya-linearis.ics', 'reminders too'); check(readFileSync(await d.path(), 'utf8').includes('SUMMARY:Hoya linearis: Test the soil'), 'by name'); } await p.context().close();
      p = await visit('?plant=wollemi%20pine'); eq([await p.inputValue('#name'), p.context().asked.length], ['wollemi pine', 0], 'a link to an unknown plant fills the field and asks nobody by itself'); check(await p.isVisible('#veil') && await p.isHidden('#who') && await p.isHidden('#months'), 'no other plant’s dates beside it');
      await p.focus('#name'); await p.keyboard.press('Enter'); eq(p.context().asked.length, 0, 'nor on Enter'); await p.context().close();
      p = await visit('', {locale: 'en-AU', zone: 'Australia/Sydney'}); eq([await T(p, 'every'), await p.inputValue('#south')], ['every 7 days', '1'], 'December is summer in Sydney'); await p.context().close();
      p = await visit('', {locale: 'it-IT'}); eq(await p.getAttribute('html', 'lang'), 'en', 'other languages see English'); await p.context().close();
    }),
    run('my plants', async () => {
      const p = await visit('?plant=basil', {phone: false}), c = p.context(); await p.click('#keep'); await p.click('#did'); await p.fill('#name', 'aloe vera'); await p.fill('#last', '2026-10-20'); await p.click('#keep');
      eq(await p.$$eval('#mine .go b', e => e.map(x => x.textContent)), ['Aloe vera', 'Basil'], 'the most urgent first'); check(await p.isVisible('#urgent') && /this browser only/.test(await T(p, 'mineSaid')), 'and says so'); check(/Test the soil today/.test(await p.innerText('#mine li')), 'and due');
      const q = await visit('', {ctx: c}); eq(await q.$$eval('#mine li', e => e.length), 2, 'there in a second tab'); await q.click('#mine .x'); eq(await q.$$eval('#mine li', e => e.length), 1, 'removed there');
      await p.waitForFunction(() => document.querySelectorAll('#mine li').length === 1); await p.selectOption('#pot', 'l'); eq(await p.$$eval('#mine li', e => e.length), 1, 'the first tab does not bring it back');
      await q.click('#kept .txt'); eq(await q.$$eval('#mine li', e => e.length), 2, 'undone'); await q.reload(); eq(await q.$$eval('#mine li', e => e.length), 2, 'and stored');
      await q.fill('#name', 'mint'); eq(await T(q, 'kept'), '', 'no word of keeping under a plant that is not kept'); await q.fill('#name', ''); await q.click('#mine li:last-child .go'); eq(await T(q, 'who'), 'Basil', 'one of them opened'); await q.clock.setFixedTime(new Date('2026-12-25T09:00:00')); await q.reload(); eq(await T(q, 'who'), 'Aloe vera', 'the next day the most urgent one is open'); await c.close();
    }),
    run('damaged saves', async () => {
      for (const save of ['', '{', 'null', '[]', '{"cur":{"ref":"nope","last":"2026-01-01"},"shelf":7}', '{"cur":{"ai":{"ai":true,"name":"X"},"last":null},"shelf":[null,{"ref":"basil","last":"99"}]}']) { const p = await visit('', {save}); eq([await T(p, 'who'), await p.isHidden('#mine')], ['Monstera', true], `save ${save.slice(0, 30)}`); await p.context().close(); }
    }),
    run('AI after a relative', async () => {
      const p = await visit('?plant=philodendron%20gloriosum'); eq([await T(p, 'who'), await p.isHidden('#latin')], ['Philodendron gloriosum', true], 'its own name'); check(/Heartleaf philodendron/.test(await T(p, 'kinSay')), 'and whose plan it is'); await p.click('#kinAsk'); await p.waitForSelector('#veil.bad'); await p.click('#veil .line'); eq([await p.isVisible('#kin'), await p.inputValue('#name')], [true, 'philodendron gloriosum'], 'a failed question leads back to it'); await p.context().close();
    }),
    run('AI', async () => {
      const ask = async p => { await p.fill('#name', 'qqqq'); await p.click('#list .ai'); };
      let p = await visit('', {ai: reply(good), locale: 'es-ES'}); await p.fill('#name', 'hoya linearis'); check(await p.isVisible('#kin'), 'its genus first'); await p.click('#kinAsk'); await p.waitForFunction(() => document.querySelector('#who').textContent === 'Hoya linearis'); eq([await T(p, 'badge'), await p.isVisible('#months')], ['Estimación IA', true], 'an unlisted plant, marked as an estimate'); check(/^cada \d+–\d+ (días|semanas)$/.test(await T(p, 'every')) && /Rough|aproximada/.test(await T(p, 'basis')), 'with a range instead of a number', await T(p, 'every'));
      const sent = p.context().asked[0]; eq([sent.messages[1].content, Object.keys(sent).sort()], ['Plant: Hoya linearis', ['max_tokens', 'messages', 'model', 'response_format', 'seed', 'temperature']], 'only the name is sent'); await p.reload(); eq(await T(p, 'who'), 'Hoya linearis', 'kept without asking again'); eq(p.context().asked.length, 1, 'once'); await p.context().close();
      p = await visit('', {ai: reply({...good, name: '<img src=x onerror=alert(1)>', about: '<script>alert(1)</script>'})}); await ask(p); await p.waitForFunction(() => /onerror/.test(document.querySelector('#who').textContent)); eq(await p.$$eval('#tag img, #guide img, #guide script', e => e.length), 0, 'markup stays text'); await p.context().close();
      for (const [what, ai, want] of [['unknown', reply({kind: 'unknown'}), /no plant called “qqqq”/], ['no plant', reply({kind: 'not_a_plant'}), /does not look like a plant/], ['nonsense', reply({kind: 'plant'}), /unusable/], ['busy', r => r.fulfill({status: 429, body: ''}), /overloaded/], ['quota', r => r.fulfill({json: {error: {}}}), /overloaded/], ['offline', undefined, /No connection/]]) {
        p = await visit('', {ai}); await ask(p); await p.waitForSelector('#veil.bad'); check(want.test(await p.innerText('#veil')), `${what} is said`, await p.innerText('#veil')); eq(await p.inputValue('#name'), 'qqqq', 'the name stays'); await p.fill('#name', 'basil'); check(await p.isVisible('#who') && await p.isHidden('#veil'), 'and the tool goes on'); await p.context().close();
      }
      let done; p = await visit('', {ai: r => { done = r; }}); await ask(p); await p.click('#veil button'); check(/not in our checked list/.test(await p.innerText('#veil')), 'cancelled'); await reply(good)(done).catch(() => {}); await p.waitForTimeout(150); check(await p.isVisible('#veil'), 'and a late answer changes nothing'); await p.context().close();
    }),
    run('downloads', async () => {
      const p = await visit('?plant=money-tree', {locale: 'de-DE'}); for (const [id, name, head] of [['pdf', 'bloomplan-gluckskastanie.pdf', '%PDF'], ['ics', 'bloomplan-gluckskastanie.ics', 'BEGIN:VCALENDAR']]) { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#' + id)]); eq(d.suggestedFilename(), name, name); check(readFileSync(await d.path(), 'latin1').startsWith(head), `${id} is one`); }
      await p.click('#allSum'); eq(await p.$$eval('#allRows tr', e => e.length), 157, 'the overview lists all'); await p.click('#allRows a[href="?plant=tomato"]'); eq(await T(p, 'who'), 'Tomatenpflanze', 'and opens them'); eq(await wide(p), 0, "nothing wider than the phone"); await p.context().close();
    }),
  ]);
  eq(errors, [], 'no console errors'); await browser.close(); server.close();
}

console.log(failures ? `\n${failures} failed, ${passes} passed` : `\nall ${passes} checks passed`);
process.exit(failures ? 1 : 0);
