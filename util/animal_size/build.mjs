// Writes the animals into tools/animal_size_comparison.html: the figures the page works with, below its script the table and the credits
// that a crawler reads, and last the outlines with the facts, 260 KB of them, which nobody on a slow line has to wait for. The picture and the sentence
// of a first visit stand in the page as they are, and the script draws over them.
//
//   node util/animal_size/build.mjs           after any change to animals.txt or outlines.json
//   node util/animal_size/build.mjs --check   exit 1 if the page is not what they say
//
// animals.txt   names, figures and facts, by hand; its head explains the columns
// nearest.txt   animals that are not here, and the one nearest to them
// outlines.json traced from PhyloPic and Wikimedia Commons by trace.py: path, box, length of the measured line in units of the path (u), its points
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const here = f => fileURLToPath(new URL(f, import.meta.url)), PAGE = here('../../tools/animal_size_comparison.html');
export const GROUPS = {hunter: 'Cats, dogs, bears and their kin', land: 'Hoofed animals, elephants and rhinos', mammal: 'Apes, marsupials and small mammals', sea: 'Sea and fresh water', bird: 'Birds and bats', reptile: 'Reptiles and amphibians', small: 'Insects and other small ones',
  dino: 'Dinosaurs and pterosaurs', extinct: 'Other extinct animals', myth: 'Mythical'};

// the picture of a first visit, [animal, width of its label], then those that most links and thumbnails ask for
const FIRST = {Human: 55, 'T-Rex': 70, 'African Elephant': 120, Giraffe: 57};
const SOON = ['Megalodon', 'Blue Whale', 'Velociraptor', 'Great White Shark', 'Wolf', 'Lion', 'Tiger', 'Argentinosaurus', 'Diplodocus', 'Brontosaurus', 'Sauropod', 'Orca', 'Polar Bear', 'Gorilla', 'Horse', 'Dog', 'Cat', 'Mouse', 'Spinosaurus', 'Mammoth', 'Titanoboa', 'Crocodile', 'Penguin', 'Eagle', 'Tarantula',
  'Cape Buffalo', 'Rhino', 'Leopard', 'Black Rhino', 'Livyatan'];

export function animals() {
  const O = JSON.parse(readFileSync(here('outlines.json'), 'utf8')), out = [];
  for (const line of readFileSync(here('animals.txt'), 'utf8').split('\n')) {
    if (!line.trim() || line[0] === '#') continue;
    const c = line.split(' | ').map(s => s.trim());
    if (c.length !== 11 && c.length !== 12) throw Error('columns: ' + line);
    const [id, name, kind, group, measure, words, kg, also, fact, note, wiki, since] = c, o = O[id], [how, v] = measure.split('=');
    if (!o) throw Error('no outline: ' + id);
    if (!GROUPS[group]) throw Error('group: ' + line);
    const t = how[0], m = +v / o.u;
    out.push({id, name, kind, group, t, v: +v, m, words: words || (t === 'S' ? 'at the shoulder' : t === 'H' ? 'tall' : 'long'), kg: +kg,
      also: also.split(',').map(s => s.trim()).filter(Boolean), fact, note, wiki, since: +since || 1, w: o.w, h: o.h, line: o.line, d: o.d, by: o.by || '', licence: o.licence || '', from: o.commons ? 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(o.commons.replace(/ /g, '_')) : 'https://www.phylopic.org/images/' + o.phylopic, commons: !!o.commons});
  }
  return out;
}

// nearest.txt as the page wants it: "Kangaroo:wallaby,quokka;Weasel:stoat"
function nearest(list, K) {
  const squash = s => K.norm(s).replace(/ /g, ''), A = list.map((a, i) => ({...a, i})), seen = new Set();
  return readFileSync(here('nearest.txt'), 'utf8').split('\n').filter(l => l.trim() && l[0] !== '#').map(l => {
    const [id, words] = l.split(':').map(s => s.trim()); if (!A.some(a => a.id === id)) throw Error('nearest.txt: no animal ' + id);
    return id + ':' + words.split(',').map(w => { const s = squash(w); if (K.whole(A, w)) throw Error(`nearest.txt: "${w.trim()}" is here`); if (seen.has(s)) throw Error(`nearest.txt: "${w.trim()}" twice`); seen.add(s); return s; }).join(',');
  }).join(';');
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const between = (html, a, b, text) => {
  const i = html.indexOf(a), j = html.indexOf(b, i);
  if (i < 0 || j < 0) throw Error('marker missing: ' + a);
  return html.slice(0, i + a.length) + text + html.slice(j);
};

export async function build(html) {
  const list = animals();
  // the page's own core says the figures, so table and tool cannot differ
  const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1], K = new Function(core + '\nreturn K;')();
  const later = a => [a.d, a.line.flat(), a.fact, a.wiki === a.id ? '' : a.wiki, a.licence.startsWith('CC BY') ? a.by + ', ' + a.licence : ''];
  const data = '[\n' + list.map(a => JSON.stringify([a.id, a.name, a.kind, a.group, a.t, a.v, +a.m.toPrecision(5), a.words, a.kg, a.also.join(','), a.note, a.w, a.h, a.since,
    ...(a.id in FIRST ? [['', ...later(a).slice(1)]] : [])])).join(',\n') + '\n]';
  html = between(html, '<script id="data" type="application/json">', '</script>', data);
  const rank = a => (SOON.indexOf(a.id) + 1 || 99), late = list.filter(a => !(a.id in FIRST)).sort((a, b) => rank(a) - rank(b)), parts = [];
  for (let i = 0; i < late.length; i += i ? 50 : SOON.length) parts.push(late.slice(i, i + (i ? 50 : SOON.length)));
  html = between(html, '<!--OUTLINES-->', '<!--/OUTLINES-->', '\n' + parts.map(p => `<script>outlines(${JSON.stringify(Object.fromEntries(p.map(a => [a.id, later(a)])))});</script>`).join('\n') + `\n<script>K.nearest(${JSON.stringify(nearest(list, K))});</script>\n`);
  const A = K.load(JSON.parse(data)), four = Object.keys(FIRST).map(id => A.find(a => a.id === id)), dye = K.dyes(four.slice(1)), r1 = n => +n.toFixed(1);
  const still = (cls, W, H, gap) => { const r = K.arrange(four.map(a => ({a, w: a.W, h: a.H, lw: FIRST[a.id], person: a.id === 'Human'})), W, H, {gap}); return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin">` + r.rows.map(o => `<path d="M0 ${r1(o.ground)}H${W}" stroke="var(--ink)" stroke-width="1.5"/>`).join('') +
    r.items.map(({b: {a}, x, y}) => `<use href="#d${a.i}" fill="var(--${a.id === 'Human' ? 'ink' : 'c' + (dye.get(a) + 1)})" transform="translate(${r1(x - a.W * r.s / 2)} ${r1(y - a.H * r.s)})scale(${+(a.m * r.s).toPrecision(4)})"/>`).join('') + '</svg>'; };
  html = between(html, '<!--FIRST-->', '<!--/FIRST-->', '<svg width="0" height="0"><defs>' + four.map(a => `<path id="d${a.i}" data-a="${a.id}" fill-rule="evenodd" d="${list[a.i].d}"/>`).join('') + '</defs></svg>' + still('slim', 390, 180, 12) + still('wide', 1208, 329, 26));
  html = between(html, '<!--HEAD-->', '<!--/HEAD-->', K.alone(four[1]).replace(/T\. rex/g, 'T.&nbsp;rex'));
  const N = A.filter(K.real).length;
  const plus = t => t && ` <i>${esc(t)}</i>`, high = a => a.adj === 'tall' ? K.size(a.v, 'm') + plus(a.words.replace(/^tall ?/, '')) : a.high || a.side?.[1].startsWith('high') ? K.size(a.high || a.side[0], 'm') + '*' : '';
  const long = a => a.adj !== 'tall' ? K.size(a.v, 'm') + plus(a.words.replace(/^(?:long|wide),? ?/, '')) : a.side ? K.size(a.side[0], 'm') + '*' : '';
  const rows = Object.entries(GROUPS).map(([g, title]) => `<tbody><tr><th colspan="4" scope="rowgroup">${title}</th></tr>` + A.filter(a => a.group === g).sort((a, b) => b.big - a.big).map(a =>
    `<tr><td>${esc(a.Name)}<i>${esc(a.kind)}</i></td><td>${high(a)}</td><td>${long(a)}</td><td>${a.kg ? K.weight(a.kg, 'm') : '–'}</td></tr>`).join('') + '</tbody>').join('\n');
  html = between(html, '<!--TABLE-->', '<!--/TABLE-->', '\n' + rows + '\n');
  const by = new Map();
  for (const a of list) if (a.licence.startsWith('CC BY')) by.set(a.by + '|' + a.licence, [...(by.get(a.by + '|' + a.licence) || []), a]);
  const cap = s => s[0].toUpperCase() + s.slice(1);
  html = between(html, '<!--CREDITS-->', '<!--/CREDITS-->', [...by].map(([k, as]) => {
    const [who, lic] = k.split('|'), n = lic.split(' ')[2];
    return `${esc(who)} (${as.map(a => `<a href="${a.from}">${esc(cap(a.name))}</a>`).join(', ')}; <a href="https://creativecommons.org/licenses/by/${n}/">${lic}</a>${as.some(a => a.id === 'Blue Whale') ? ', a flipper added' : ''})`;
  }).join(', '));
  html = between(html, '<!--COMMONS-->', '<!--/COMMONS-->', list.filter(a => a.commons && !a.licence.startsWith('CC BY')).map(a => `<a href="${a.from}">${esc(cap(a.name))}</a> (${esc(a.by)})`).join(', '));
  return html.replace(/<!--N-->\d*/g, '<!--N-->' + N);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = readFileSync(PAGE, 'utf8'), now = await build(old);
  if (process.argv.includes('--check')) { if (now !== old) { console.error('stale: node util/animal_size/build.mjs'); process.exit(1); } }
  else { writeFileSync(PAGE, now); console.log(now === old ? 'nothing to do' : 'written', now.length); }
}
