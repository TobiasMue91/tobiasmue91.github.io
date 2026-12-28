// Writes the animals into tools/animal_size_comparison.html: the outlines and figures the page draws with, and below them the
// table and the credits that a crawler reads.
//
//   node util/animal_size/build.mjs           after any change to animals.txt or outlines.json
//   node util/animal_size/build.mjs --check   exit 1 if the page is not what they say
//
// animals.txt   names, figures and facts, by hand; its head explains the columns
// outlines.json traced from PhyloPic by trace.py: path, box, length of the measured line in units of the path (u), its points
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const here = f => fileURLToPath(new URL(f, import.meta.url)), PAGE = here('../../tools/animal_size_comparison.html');
export const GROUPS = {land: 'Land mammals', sea: 'Sea', bird: 'Birds and bats', reptile: 'Reptiles and amphibians', small: 'Insects and other small ones',
  dino: 'Dinosaurs and pterosaurs', extinct: 'Other extinct animals', myth: 'Mythical'};

export function animals() {
  const O = JSON.parse(readFileSync(here('outlines.json'), 'utf8')), out = [];
  for (const line of readFileSync(here('animals.txt'), 'utf8').split('\n')) {
    if (!line.trim() || line[0] === '#') continue;
    const c = line.split(' | ').map(s => s.trim());
    if (c.length !== 11) throw Error('columns: ' + line);
    const [id, name, kind, group, measure, words, kg, also, fact, note, wiki] = c, o = O[id], [how, v] = measure.split('=');
    if (!o) throw Error('no outline: ' + id);
    if (!GROUPS[group]) throw Error('group: ' + line);
    const t = how[0], m = +v / o.u;
    out.push({id, name, kind, group, t, v: +v, m, words: words || (t === 'S' ? 'at the shoulder' : t === 'H' ? 'tall' : 'long'), kg: +kg,
      also: also.split(',').map(s => s.trim()).filter(Boolean), fact, note, wiki, w: o.w, h: o.h, line: o.line, d: o.d, by: o.by || '', licence: o.licence || '', phylopic: o.phylopic || ''});
  }
  return out;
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
  const data = '[\n' + list.map(a => JSON.stringify([a.id, a.name, a.kind, a.group, a.t, a.v, +a.m.toPrecision(5), a.words, a.kg, a.also.join(','), a.fact, a.note, a.wiki === a.id ? '' : a.wiki, a.w, a.h,
    a.line.flat(), a.licence.startsWith('CC BY') ? a.by + ', ' + a.licence : '', a.d])).join(',\n') + '\n]';
  html = between(html, '<script id="data" type="application/json">', '</script>', data);
  const A = K.load(JSON.parse(data)), N = A.filter(a => a.group !== 'myth' && a.id !== 'Human' && a.id !== 'Microbe').length;          // animals, and real ones
  const rows = Object.entries(GROUPS).map(([g, title]) => `<tbody><tr><th colspan="4" scope="rowgroup">${title}</th></tr>` + A.filter(a => a.group === g).sort((a, b) => b.big - a.big).map(a =>
    `<tr><td>${esc(a.Name)}</td><td><i>${esc(a.kind)}</i></td><td>${K.size(a.v, 'm')} ${esc(a.words)}</td><td>${K.weight(a.kg, 'm')}</td></tr>`).join('') + '</tbody>').join('\n');
  html = between(html, '<!--TABLE-->', '<!--/TABLE-->', '\n' + rows + '\n');
  const by = new Map();
  for (const a of list) if (a.licence.startsWith('CC BY')) by.set(a.by + '|' + a.licence, [...(by.get(a.by + '|' + a.licence) || []), a]);
  const cap = s => s[0].toUpperCase() + s.slice(1);
  html = between(html, '<!--CREDITS-->', '<!--/CREDITS-->', [...by].map(([k, as]) => {
    const [who, lic] = k.split('|'), n = lic.split(' ')[2];
    return `${esc(who)} (${as.map(a => `<a href="https://www.phylopic.org/images/${a.phylopic}">${esc(cap(a.name))}</a>`).join(', ')}; <a href="https://creativecommons.org/licenses/by/${n}/">${lic}</a>${as.some(a => a.id === 'Blue Whale') ? ', a flipper added' : ''})`;
  }).join(', '));
  return html.replace(/<!--N-->\d*/g, '<!--N-->' + N);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = readFileSync(PAGE, 'utf8'), now = await build(old);
  if (process.argv.includes('--check')) { if (now !== old) { console.error('stale: node util/animal_size/build.mjs'); process.exit(1); } }
  else { writeFileSync(PAGE, now); console.log(now === old ? 'nothing to do' : 'written', now.length); }
}
