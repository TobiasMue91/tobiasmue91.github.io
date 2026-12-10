#!/usr/bin/env node
// Test suite for tools/online_business_card_maker.html (Business Card Maker).
//
// Runs the page's DOM-free <script id="core"> block in Node. The page promises a file a print shop accepts
// first time and a QR code that saves the right contact, so the expected values here come from the sources
// those rest on, not from the page: trim sizes as printers publish them (US 3.5 x 2 in, EU 85 x 55 mm,
// Japan 91 x 55, AU 90 x 55, China 90 x 54) with 1/8 in or 3 mm bleed; vCard 3.0 (RFC 2426) with the
// escaping and 75-octet line folding of RFC 6350 3.2-3.4; WCAG 2.x contrast (black on white is 21:1,
// #777 on white 4.48:1); and the Avery 8371 sheet grid (2 x 5 cards, 0.75 in side and 0.5 in top margins on
// US Letter). The layout is checked for what a printer cares about in every layout, size and back: all text
// inside the safe margin, nothing below its minimum size, backgrounds reaching the bleed, logos never
// stretched. Plus the inputs that break tools: empty, whitespace, huge, control characters, non-ASCII,
// CJK, a name with particles and titles, a URL without scheme, a phone with (0).
//
//   node test/online_business_card_maker.mjs                 # everything that needs no browser
//   node test/online_business_card_maker.mjs vcard layout    # named suites only
//   node test/online_business_card_maker.mjs browser         # the real page in Chromium (see below)
//
// Suites: sizes, fields, names, vcard, colour, fit, layout, sheet, design, browser.
// `browser` needs `npx http-server -p 8099` running in the repo root, network access to cdn.jsdelivr.net
// (fonts, pdf-lib, qrcode-generator) and `npm i --no-save jsqr pngjs pdf-lib`. It lays the card out with
// the real fonts, builds the print PDF and checks its page and trim boxes, and decodes the QR code on the
// rendered back to the vCard the page offers for download (less the address when it would print too dense).

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'online_business_card_maker.html');
const ALL = ['sizes', 'fields', 'names', 'vcard', 'colour', 'fit', 'layout', 'sheet', 'design'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const near = (got, want, tol, what) => check(Math.abs(got - want) <= tol, what, `got ${got}, want ${want} ± ${tol}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const C = ctx.module.exports;

// A stand-in for the browser's text measurement: wide for CJK, about half an em for Latin
const measure = (s, size) => Array.from(s).reduce((w, ch) => w + (/[　-鿿가-힯＀-￯]/.test(ch) ? 1 : /[MW@]/.test(ch) ? 0.85 : /[il.,:;'| ]/.test(ch) ? 0.28 : 0.56), 0) * size;
const MAYA = {name: 'Maya Okafor-Lindqvist', title: 'Lead Architect', company: 'Northlight Studio', phone: '+44 20 7946 0958',
  email: 'maya@northlight.studio', website: 'northlight.studio', linkedin: 'linkedin.com/in/mayaol', address: '14 Canal Wharf, Leeds LS11 5PS'};

if (suites.includes('sizes')) {
  section('sizes');
  const S = C.SIZES;
  eq([S.us.w, S.us.h, S.us.bleed], [252, 144, 9], 'US: 3.5 x 2 in with 1/8 in bleed, in points');
  near(S.eu.w, 240.945, 0.001, 'EU width 85 mm'); near(S.eu.h, 155.906, 0.001, 'EU height 55 mm'); near(S.eu.bleed, 8.504, 0.001, 'EU bleed 3 mm');
  near(S.jp.w / C.MM, 91, 1e-9, 'Japan 91 mm'); near(S.au.w / C.MM, 90, 1e-9, 'Australia 90 mm'); near(S.cn.h / C.MM, 54, 1e-9, 'China 54 mm');
  check(Object.values(S).every(s => s.safe >= s.bleed - 1e-9), 'safe margin at least as deep as the bleed');
  eq(C.fmtLen(9, 'in'), '0.125 in', 'bleed reads 0.125 in'); eq(C.fmtLen(3 * C.MM, 'mm'), '3 mm', 'bleed reads 3 mm');
  const cases = {'en-US': 'us', 'en-CA': 'us', 'fr-CA': 'us', 'en': 'us', 'en-GB': 'uk', 'en-IE': 'uk', 'de-DE': 'eu', 'de': 'eu', 'fr-FR': 'eu', 'ja-JP': 'jp', 'ja': 'jp',
    'en-AU': 'au', 'en-NZ': 'au', 'zh-CN': 'cn', 'zh-TW': 'cn', 'es-US': 'us', 'en_US': 'us', '': 'eu', 'xx': 'eu'};
  for (const [l, want] of Object.entries(cases)) eq(C.defaultSize(l), want, `default size for "${l}"`);
}

if (suites.includes('fields')) {
  section('fields');
  eq(C.clean('  Maya \t  Okafor  '), 'Maya Okafor', 'clean: spaces, tabs and no-break spaces collapse');
  eq(C.clean('a\u0000b​c﻿'), 'abc', 'clean: control and zero-width characters dropped');
  eq(C.clean('line one\nline two'), 'line one line two', 'clean: pasted line breaks become spaces');
  eq(C.clean(null), '', 'clean: null'); eq(C.clean('x'.repeat(5000), 120).length, 120, 'clean: capped');
  eq(C.cleanAll({name: 'x'.repeat(10000)}).name.length, C.MAXLEN.name, 'cleanAll caps a huge paste');
  // labels pasted from an email signature
  eq(C.cleanAll({phone: 'Tel. +49 (0)89 4400-12345'}).phone, '+49 (0)89 4400-12345', 'phone: "Tel." dropped');
  eq(C.cleanAll({phone: 'M: 0171 2345678'}).phone, '0171 2345678', 'phone: "M:" dropped');
  eq(C.cleanAll({phone: 'Phone (555) 123-4567'}).phone, '(555) 123-4567', 'phone: "Phone" dropped');
  eq(C.cleanAll({phone: '1-800-FLOWERS'}).phone, '1-800-FLOWERS', 'phone: a vanity number is not a label');
  eq(C.cleanAll({email: 'E-Mail: a@b.de'}).email, 'a@b.de', 'email: "E-Mail:" dropped');
  eq(C.cleanAll({email: 'e.mustermann@b.de'}).email, 'e.mustermann@b.de', 'email: an address starting with e. is kept');
  eq(C.cleanAll({website: 'Web: klinikum-sued.de'}).website, 'klinikum-sued.de', 'website: "Web:" dropped');
  eq(C.cleanAll({website: 'www.klinikum-sued.de'}).website, 'www.klinikum-sued.de', 'website: www. kept');
  eq(C.displayUrl('https://Northlight.Studio/'), 'Northlight.Studio', 'display: scheme and trailing slash dropped');
  eq(C.displayUrl('www.example.com/team/'), 'www.example.com/team', 'display: path kept');
  eq(C.hrefUrl('example.com'), 'https://example.com', 'href: https added');
  eq(C.hrefUrl('http://example.com'), 'http://example.com', 'href: http kept as typed');
  eq(C.hrefUrl('  '), '', 'href: blank');
  const li = s => C.linkedin(s).display;
  eq(li('https://www.linkedin.com/in/mayaol/'), 'linkedin.com/in/mayaol', 'LinkedIn: full URL');
  eq(li('linkedin.com/in/mayaol'), 'linkedin.com/in/mayaol', 'LinkedIn: without scheme');
  eq(li('de.linkedin.com/in/mayaol?trk=x'), 'linkedin.com/in/mayaol', 'LinkedIn: country subdomain and tracking dropped');
  eq(li('mayaol'), 'linkedin.com/in/mayaol', 'LinkedIn: bare name'); eq(li('@mayaol'), 'linkedin.com/in/mayaol', 'LinkedIn: @name');
  eq(li('/in/maya-ol'), 'linkedin.com/in/maya-ol', 'LinkedIn: /in/ path'); eq(li('linkedin.com/company/northlight'), 'linkedin.com/company/northlight', 'LinkedIn: company page');
  eq(li('jürgen-müller'), 'linkedin.com/in/jürgen-müller', 'LinkedIn: non-ASCII handle');
  eq(C.linkedin('linkedin.com/in/mayaol').href, 'https://www.linkedin.com/in/mayaol', 'LinkedIn href');
  check(C.linkedin('Maya Okafor on LinkedIn').odd, 'LinkedIn: free text is flagged');
  eq(C.telHref('+44 (0)20 7946 0958'), 'tel:+442079460958', 'tel: (0) dropped after a country code');
  eq(C.telHref('(555) 123-4567 ext. 89'), 'tel:5551234567', 'tel: extension left out');
  eq(C.telHref('0049 30 1234567'), 'tel:0049301234567', 'tel: 00 prefix kept');
  const ck = C.check;
  eq(Object.keys(ck(MAYA)), [], 'the example has nothing to check');
  check(/no @/.test(ck({email: 'maya.northlight.studio'}).email), 'email without @');
  check(/ending/.test(ck({email: 'maya@northlight'}).email), 'email without a domain ending');
  check(/one @/.test(ck({email: 'a@b@c.com'}).email), 'email with two @');
  eq(ck({email: 'zoë@exämple.de'}).email, undefined, 'international email accepted');
  eq(ck({email: '  maya@x.io  '}).email, undefined, 'email with stray spaces around accepted');
  eq(ck({phone: '+1 (555) 123-4567'}).phone, undefined, 'US phone'); eq(ck({phone: '+44 (0)20 7946 0958'}).phone, undefined, 'UK phone with (0)');
  eq(ck({phone: '1-800-FLOWERS'}).phone, undefined, 'vanity number accepted'); eq(ck({phone: '030 1234567 ext. 12'}).phone, undefined, 'extension');
  check(/only 3 digits/.test(ck({phone: '123'}).phone), 'too few digits'); check(/16 digits/.test(ck({phone: '+1234567890123456'}).phone), 'too many digits');
  check(/ending/.test(ck({website: 'northlight'}).website), 'website without ending'); check(/email/.test(ck({website: 'maya@x.com'}).website), 'email in website');
  eq(ck({website: 'https://northlight.studio/work'}).website, undefined, 'website with path'); eq(ck({website: 'münchen.de'}).website, undefined, 'IDN website');
  eq(ck({}), {}, 'nothing filled in, nothing to check');
}

if (suites.includes('names')) {
  section('names');
  const sn = C.splitName;
  eq(sn('Maya Okafor-Lindqvist'), {family: 'Okafor-Lindqvist', given: 'Maya', additional: '', prefix: '', suffix: ''}, 'given and hyphenated family');
  eq(sn('Dr. Ludwig Mies van der Rohe Jr.'), {family: 'van der Rohe', given: 'Ludwig', additional: 'Mies', prefix: 'Dr.', suffix: 'Jr.'}, 'title, middle, particles, suffix');
  eq(sn('Jane Smith, PhD'), {family: 'Smith', given: 'Jane', additional: '', prefix: '', suffix: 'PhD'}, 'suffix after a comma');
  eq(sn('Smith, Jane Ann'), {family: 'Smith', given: 'Jane', additional: 'Ann', prefix: '', suffix: ''}, '"Family, Given" form');
  eq(sn('Prof. Dr. Anna Schmidt'), {family: 'Schmidt', given: 'Anna', additional: '', prefix: 'Prof. Dr.', suffix: ''}, 'two prefixes');
  eq(sn('Vincent Van Gogh').family, 'Gogh', 'a capitalised particle is a middle name');
  eq(sn('Cher'), {family: '', given: 'Cher', additional: '', prefix: '', suffix: ''}, 'one name');
  eq(sn('王小明').family, '王小明', 'CJK name without spaces goes in whole');
  eq(sn('Zoë Øster-Łukasiewicz').family, 'Øster-Łukasiewicz', 'non-ASCII family name');
  eq(sn('Mr. Bean').family, 'Bean', 'prefix and one name'); eq(sn('Malcolm X').family, 'X', 'a single-letter family name is not a suffix');
  eq(sn(''), {family: '', given: '', additional: '', prefix: '', suffix: ''}, 'empty');
  eq(C.initials('Maya Okafor-Lindqvist'), 'MO', 'initials'); eq(C.initials('Ludwig van der Rohe'), 'LR', 'initials skip particles');
  eq(C.initials('élodie durand'), 'ÉD', 'initials upper-cased'); eq(C.initials('Northlight'), 'N', 'one word');
}

if (suites.includes('vcard')) {
  section('vcard');
  const v = C.vcard(MAYA), lines = v.split('\r\n');
  eq(lines[0], 'BEGIN:VCARD', 'begins'); eq(lines[1], 'VERSION:3.0', 'version 3.0, which every phone camera reads');
  eq(lines[lines.length - 2], 'END:VCARD', 'ends'); eq(lines[lines.length - 1], '', 'ends with CRLF');
  check(!/[^\r]\n/.test(v), 'every line break is CRLF');
  check(lines.includes('N:Okafor-Lindqvist;Maya;;;'), 'N has five components');
  check(lines.includes('FN:Maya Okafor-Lindqvist'), 'FN'); check(lines.includes('ORG:Northlight Studio'), 'ORG'); check(lines.includes('TITLE:Lead Architect'), 'TITLE');
  check(lines.includes('TEL;TYPE=WORK,VOICE:+44 20 7946 0958'), 'TEL as typed');
  check(lines.includes('EMAIL;TYPE=INTERNET,WORK:maya@northlight.studio'), 'EMAIL');
  check(lines.includes('URL:https://northlight.studio'), 'URL gets its scheme');
  check(lines.includes('X-SOCIALPROFILE;TYPE=linkedin:https://www.linkedin.com/in/mayaol'), 'LinkedIn profile');
  check(lines.includes('ADR;TYPE=WORK:;;14 Canal Wharf\\, Leeds LS11 5PS;;;;'), 'address: comma escaped, seven components');
  const tricky = C.vcard({name: 'A;B', company: 'Smith, Jones & Co; Ltd', title: 'Back\\slash'});
  check(tricky.includes('ORG:Smith\\, Jones & Co\\; Ltd'), 'ORG: comma and semicolon escaped');
  check(tricky.includes('TITLE:Back\\\\slash'), 'backslash escaped');
  check(tricky.includes('FN:A\\;B'), 'FN semicolon escaped');
  check(C.vcard({phone: '+44 (0)20 7946 0958'}).includes('TEL;TYPE=CELL,VOICE:+44 20 7946 0958'), 'TEL: (0) dropped after +44, so the phone dials right');
  check(C.vcard({phone: '(0)20 7946 0958'}).includes('TEL;TYPE=CELL,VOICE:(0)20 7946 0958'), 'TEL: national number left as typed');
  const personal = C.vcard({name: 'Priya Natarajan', phone: '+1 (212) 555-0147', email: 'priya.n@gmail.com'});
  check(personal.includes('TEL;TYPE=CELL,VOICE:') && personal.includes('EMAIL;TYPE=INTERNET:priya') && !personal.includes('WORK'), 'no company or title: a personal card, nothing labelled WORK');
  eq(C.vcard({}), '', 'nothing filled in: no vCard'); eq(C.vcard({name: '   '}), '', 'only spaces: no vCard');
  check(C.vcard({company: 'Northlight'}).includes('FN:Northlight'), 'FN falls back to the company (FN is required)');
  // folding: no physical line over 75 octets, multibyte characters never split, unfolding restores the text
  const long = C.vcard({name: 'Zoë Øster-Łukasiewicz', address: '東京都千代田区丸の内一丁目一番一号 ' + 'Ünïcödé Straße '.repeat(6)});
  const phys = long.split('\r\n');
  check(phys.every(l => Buffer.byteLength(l, 'utf8') <= 75), 'every line at most 75 octets', phys.map(l => Buffer.byteLength(l)).join(','));
  check(phys.some(l => l.startsWith(' ')), 'long lines are folded');
  check(!long.includes('�') && Buffer.from(long, 'utf8').toString('utf8') === long, 'folding never splits a UTF-8 sequence');
  const unfolded = long.replace(/\r\n /g, '');
  check(unfolded.includes('ADR;TYPE=HOME:;;東京都千代田区丸の内一丁目一番一号 ' + 'Ünïcödé Straße '.repeat(6).trim() + ';;;;'), 'unfolding restores the address');
  eq(C.fold('x'.repeat(75)), 'x'.repeat(75), 'exactly 75 octets is not folded');
  eq(C.fold('x'.repeat(76)), 'x'.repeat(75) + '\r\n x', '76 octets fold, the continuation counts its space');
  eq(C.fileBase(MAYA), 'business-card-maya-okafor-lindqvist', 'file name'); eq(C.fileBase({name: 'Zoë Ørsted'}), 'business-card-zoe-ørsted', 'accents folded where they decompose');
  eq(C.fileBase({}), 'business-card', 'file name with nothing filled in'); eq(C.fileBase({name: '../../etc'}), 'business-card-etc', 'no path in a file name');
}

if (suites.includes('colour')) {
  section('colour');
  near(C.contrast('#000000', '#ffffff'), 21, 1e-9, 'black on white 21:1'); near(C.contrast('#777777', '#ffffff'), 4.48, 0.01, '#777 on white 4.48:1');
  near(C.contrast('#ffffff', '#ffffff'), 1, 1e-9, 'same colour 1:1');
  eq(C.hex('1D4ED8'), '#1d4ed8', 'hex without #'); eq(C.hex('#abc'), '#aabbcc', 'short hex'); eq(C.hex('red', '#000000'), '#000000', 'not hex: fallback');
  eq(C.onColor('#1d4ed8'), '#ffffff', 'white on blue'); eq(C.onColor('#fde047'), '#17181b', 'ink on yellow');
  const d = C.defaults('en-US');
  eq(C.palette(d).notes, [], 'defaults need no correction');
  const light = C.palette(Object.assign({}, d, {text: '#eeeeee'}));
  check(C.contrast(light.text, light.paper) >= 4.5 && light.notes[0].field === 'text', 'unreadable text colour is replaced and said so');
  const pale = C.palette(Object.assign({}, d, {accent: '#fde68a'}));
  check(pale.accentText === pale.text && pale.notes.some(n => n.field === 'accent'), 'a pale accent is not used for text on white');
  const dark = C.palette(Object.assign({}, d, {paper: 'charcoal', text: '#f4f3ef'}));
  check(C.contrast(dark.text, dark.paper) >= 4.5 && !dark.notes.some(n => n.field === 'text'), 'light text on charcoal needs no correction');
  check(dark.accentText === dark.text && dark.notes.some(n => n.field === 'accent'), 'blue job title on charcoal (under 3:1) falls back to the text colour');
  check(C.contrast(dark.onAccent, dark.accent) >= 4.5, 'text on the accent band is readable');
}

if (suites.includes('fit')) {
  section('fit');
  const f = (s, w, base, lines, min) => C.fit(s, w, base, 'inter', 400, measure, lines, min);
  let r = f('Short', 200, 10, 1, 6.5); eq([r.lines, r.size, r.ok], [['Short'], 10, true], 'fits at the base size');
  r = f('Maya Okafor-Lindqvist', 80, 13.5, 3, 9);
  check(r.ok && r.size >= 9 && r.lines.every(l => measure(l, r.size) <= 80 + 0.01), 'name shrinks or wraps, never under 9 pt', JSON.stringify(r));
  r = f('A'.repeat(200), 100, 7, 1, 6.5); check(!r.ok && r.size === 6.5, 'impossible text: reported, kept at the minimum, not shrunk further');
  check(r.lines.join('') === 'A'.repeat(200), 'impossible text keeps every character');
  r = f('東京都千代田区丸の内一丁目一番一号', 70, 7, 3, 6.5); check(r.ok && r.lines.length > 1, 'CJK breaks between characters', JSON.stringify(r));
  r = f('well-known/long-path', 60, 7, 2, 6.5); check(r.lines.length === 1 || /[-/]$/.test(r.lines[0]), 'breaks after a hyphen or slash');
  r = f('', 100, 7, 1, 6.5); eq(r.lines, [], 'empty string: no lines');
  r = f('Lead Architect', 200, 4, 1, 6.5); eq(r.size, 6.5, 'a base below the minimum is raised to it');
  eq(C.tokens('a b-c'), ['a', ' ', 'b-', 'c'], 'tokens');
  eq(C.tokens('スキャンして連絡先を保存'), ['スキャンして', '連絡先を', '保存'], 'Japanese breaks between phrases, never before を');
  eq(C.tokens('扫码保存'), ['扫', '码', '保', '存'], 'Chinese may break between any two characters');
  check(!C.tokens('東京都千代田区丸の内1-1-1').some(t => /^[のをはがにへとでもー]/.test(t)), 'no Japanese line starts with a particle');
}

const sizes = Object.keys(C.SIZES), layouts = C.LAYOUTS, backs = ['qr', 'logo', 'none'];
const FIELDSETS = {
  example: MAYA,
  minimal: {name: 'Al Ng'},
  noName: {company: 'Northlight Studio', email: 'hello@northlight.studio'},
  long: {name: 'Dr. Maya Okafor-Lindqvist-Featherstonehaugh von Ravensberg', title: 'Senior Vice President, Global Partnerships and Strategic Alliances',
    company: 'Northlight Architecture & Urban Design Studio International Ltd.', phone: '+44 (0)20 7946 0958 ext. 1234',
    email: 'maya.okafor-lindqvist@northlight-architecture.studio', website: 'https://www.northlight-architecture.studio/people/maya',
    linkedin: 'https://www.linkedin.com/in/maya-okafor-lindqvist-architect/', address: 'Unit 14, The Old Canal Warehouse, Canal Wharf, Holbeck, Leeds LS11 5PS, United Kingdom'},
  cjk: {name: '王小明', title: '営業部長', company: '株式会社ノースライト', phone: '03-1234-5678', email: 'wang@northlight.jp', address: '東京都千代田区丸の内1-1-1'},
  empty: {}
};
if (suites.includes('layout')) {
  section('layout');
  const QR = Array.from({length: 45}, (_, r) => Array.from({length: 45}, (_, c) => (r * 7 + c * 3) % 5 === 0));
  let runs = 0, inside = 0, minOk = 0, finite = 0, bleedOk = 0;
  const MINS = {name: 9, title: 7, company: 7};
  for (const size of sizes) for (const lay of layouts) for (const back of backs) for (const [fname, fields] of Object.entries(FIELDSETS)) for (const logo of [null, {w: 300, h: 100}, {w: 100, h: 240}]) {
    const design = Object.assign(C.defaults('en'), {size, layout: lay, back});
    const L = C.layout(fields, {design, logo, qr: QR, ghost: false}, measure);
    const tag = `${size}/${lay}/${back}/${fname}/${logo ? logo.w + 'x' + logo.h : 'no logo'}`;
    runs++;
    const all = L.front.concat(L.back);
    if (all.every(o => Object.values(o).every(v => typeof v !== 'number' || Number.isFinite(v)))) finite++; else check(false, `${tag}: a number is not finite`);
    // backgrounds reach the bleed on every side
    const bg = L.front[0];
    if (bg.t === 'rect' && bg.x <= -L.bleed && bg.y <= -L.bleed && bg.x + bg.w >= L.W + L.bleed && bg.y + bg.h >= L.H + L.bleed) bleedOk++; else check(false, `${tag}: front background short of the bleed`);
    if (back !== 'none') check(L.back[0].x <= -L.bleed && L.back[0].w >= L.W + 2 * L.bleed, `${tag}: back background reaches the bleed`);
    else check(L.back.length === 0, `${tag}: no back, no ops`);
    // text sizes never below their minimum
    const small = all.filter(o => o.t === 'text' && o.size < (MINS[o.field] || C.MIN_PT) - 1e-9 && o.field !== 'qr');
    if (!small.length) minOk++; else check(false, `${tag}: text below its minimum`, JSON.stringify(small.map(o => [o.field, o.size])));
    // with nothing to report, every text, icon, image and QR sits inside the safe margin
    if (!Object.keys(L.issues).length) {
      const out = all.filter(o => o.t !== 'rect').map(o => [o, C.opBox(o, measure)]).filter(([o, b]) => b.x < L.safe - 0.01 || b.y < L.safe - 0.01 || b.x + b.w > L.W - L.safe + 0.01 || b.y + b.h > L.H - L.safe + 0.01);
      if (!out.length) inside++; else check(false, `${tag}: outside the safe margin`, JSON.stringify(out.map(([o, b]) => [o.t, o.str || o.name || '', Math.round(b.x), Math.round(b.y), Math.round(b.x + b.w), Math.round(b.y + b.h)])));
    } else inside++;
    // a logo keeps its proportions
    all.filter(o => o.t === 'image').forEach(o => near(o.w / o.h, logo.w / logo.h, 1e-6, `${tag}: logo not stretched`));
    // the QR code is square and keeps a quiet zone inside its white tile
    all.filter(o => o.t === 'qr').forEach(o => { const tile = L.back.find(t => t.t === 'rect' && t.c === '#ffffff' && t.x <= o.x && t.y <= o.y); check(tile && o.x - tile.x >= o.size / 45 * 2.9, `${tag}: QR quiet zone`); });
    // text overlaps nothing else on the front: no two text boxes cross
    const tb = L.front.filter(o => o.t === 'text').map(o => C.opBox(o, measure));
    if (!Object.keys(L.issues).length) for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) {
      const a = tb[i], b = tb[j], ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 0.5 && oy > 0.5) { check(false, `${tag}: text overlaps`, JSON.stringify([L.front.filter(o => o.t === 'text')[i].str, L.front.filter(o => o.t === 'text')[j].str])); }
    }
  }
  eq([finite, bleedOk, minOk, inside], [runs, runs, runs, runs], `${runs} layouts: finite, bleed, minimum sizes, safe margin`);
  // what reaches the card: every field filled in shows, in its display form
  const L = C.layout(MAYA, {design: C.defaults('en-US'), logo: null, qr: null}, measure);
  const shown = L.front.filter(o => o.t === 'text').map(o => o.str).join(' | ');
  for (const s of ['Maya Okafor-Lindqvist', 'Lead Architect', 'Northlight Studio', '+44 20 7946 0958', 'maya@northlight.studio', 'northlight.studio', 'linkedin.com/in/mayaol', '14 Canal Wharf, Leeds LS11 5PS'])
    check(shown.includes(s), `example shows "${s}"`, shown);
  eq(Object.keys(L.issues), [], 'example fits without a note');
  const longL = C.layout(FIELDSETS.long, {design: Object.assign(C.defaults('en'), {size: 'eu'}), logo: {w: 1, h: 1}, qr: null}, measure);
  check(Object.keys(longL.issues).length > 0, 'the overlong card says what to shorten', JSON.stringify(longL.issues));
  const ghost = C.layout({}, {design: C.defaults('en'), logo: null, qr: null, ghost: true}, measure);
  check(!ghost.front.some(o => o.t === 'text') && !ghost.back.some(o => o.t !== 'rect'), 'empty card: nothing drawn on it, not even a placeholder (the page says what to do beside it)');
  const real = C.layout({}, {design: C.defaults('en'), logo: null, qr: null, ghost: false}, measure);
  check(!real.front.some(o => o.t === 'text'), 'the placeholder never reaches a file');
  const urlBack = C.layout(MAYA, {design: Object.assign(C.defaults('en'), {qrContent: 'url'}), logo: null, qr: [[true]]}, measure);
  eq(C.qrLabel('de-DE', 'vcard'), 'Scannen und Kontakt speichern', 'QR words in German for a German browser');
  eq(C.qrLabel('xx', 'url'), 'Scan to visit', 'QR words fall back to English');
  const own = C.layout(MAYA, {design: Object.assign(C.defaults('en'), {qrLabel: '  Kontakt  '}), logo: null, qr: [[true]], lang: 'de'}, measure);
  check(own.back.some(o => o.str === 'Kontakt'), 'own words beside the QR code win');
  check(urlBack.back.some(o => o.str === 'Scan to visit') && urlBack.back.some(o => o.str === 'northlight.studio'), 'website QR is labelled with the site');
  const noQr = C.layout({}, {design: C.defaults('en'), logo: null, qr: null}, measure);
  check(!noQr.back.some(o => o.t === 'qr'), 'no data, no QR code');
  check(C.layout({name: 'Dr. Maya Okafor-Lindqvist-Featherstonehaugh von Ravensberg'}, {design: Object.assign(C.defaults('en'), {size: 'eu'}), logo: {w: 1, h: 1}, qr: null}, measure).tips.name, 'a three-line name gets a tip');
  check(C.layout(MAYA, {design: C.defaults('en'), logo: null, qr: null}, measure).front.every(o => o.t !== 'icon' || C.ICONS[o.name]), 'icons exist');
  check(C.layout(MAYA, {design: Object.assign(C.defaults('en'), {icons: false}), logo: null, qr: null}, measure).front.every(o => o.t !== 'icon'), 'icons can be turned off');
}

if (suites.includes('sheet')) {
  section('sheet');
  const s = C.sheet('us', 'letter');
  eq([s.pageW, s.pageH, s.cols, s.rows], [612, 792, 2, 5], 'US cards on Letter: 2 x 5');
  eq(s.front[0], {x: 54, y: 36}, 'Avery 8371 grid: 0.75 in side, 0.5 in top margin');
  eq(s.front[9], {x: 54 + 252, y: 36 + 4 * 144}, 'last card');
  eq(s.back[0], {x: 54 + 252, y: 36}, 'backs mirrored for a long-edge flip');
  eq(s.back[1], {x: 54, y: 36}, 'backs mirrored, second column');
  // 5 rows of 55 mm need 275 mm: they fit A4 (297 mm) but not Letter (279 mm) with room for a printer's margin
  for (const [size, paper, n] of [['eu', 'a4', 10], ['jp', 'a4', 10], ['au', 'a4', 10], ['cn', 'a4', 10], ['us', 'a4', 10], ['eu', 'letter', 8]]) {
    const t = C.sheet(size, paper);
    check(t.front.length === n, `${size} on ${paper}: ${n} cards`, t.front.length);
    check(t.front.every(p => p.x >= 18 && p.y >= 18 && p.x + t.cardW <= t.pageW - 18 && p.y + t.cardH <= t.pageH - 18), `${size} on ${paper}: cards clear of the printer margin`);
    near(t.front[0].x, t.pageW - (t.front[1].x + t.cardW), 1e-6, `${size} on ${paper}: centred`);
  }
  const gx = [54, 306, 558], gy = [36, 180, 324, 468, 612, 756];
  check(s.marks.every(m => (m.x1 === m.x2 && gx.includes(m.x1) && (m.y2 <= 36 || m.y1 >= 756)) || (m.y1 === m.y2 && gy.includes(m.y1) && (m.x2 <= 54 || m.x1 >= 558))), 'cut marks sit on the grid lines, outside the cards');
  eq(s.marks.length, 2 * 3 + 2 * 6, 'one mark at each end of every cut');
  const cm = C.cropMarks(252, 144, 9, 27);
  check(cm.every(m => [m.x1, m.x2].every(x => x <= -9 || x >= 261 || x === 0 || x === 252) && [m.y1, m.y2].every(y => y <= -9 || y >= 153 || y === 0 || y === 144)), 'crop marks stay outside the bleed');
  check(cm.every(m => Math.min(m.x1, m.x2) >= -27 && Math.max(m.x1, m.x2) <= 279 && Math.min(m.y1, m.y2) >= -27 && Math.max(m.y1, m.y2) <= 171), 'crop marks stay on the page');
  eq(cm.length, 8, 'two marks per corner');
}

if (suites.includes('design')) {
  section('design');
  eq(C.sanitizeDesign(null, 'en-US'), C.defaults('en-US'), 'nothing stored: defaults');
  eq(C.sanitizeDesign({layout: 'hack', font: 'comic', accent: 'javascript:x', paper: 'gold', size: 'mars', icons: 'yes'}, 'de'), C.defaults('de'), 'garbage stored: defaults');
  const keep = {layout: 'split', back: 'none', qrContent: 'url', font: 'playfair', accent: '#0f766e', text: '#1e2a44', paper: 'ivory', icons: false, size: 'jp', marks: true};
  eq(C.sanitizeDesign(keep, 'en'), keep, 'valid design kept');
  eq(C.defaults('ja-JP').size, 'jp', 'size from language');
}

if (process.argv.slice(2).includes('browser')) {
  section('browser');
  let chromium; // the repo's own copy if installed, else the global one
  try { ({chromium} = await import('playwright')); } catch (e) {
    const {createRequire} = await import('module'), {execSync} = await import('child_process');
    ({chromium} = createRequire(join(execSync('npm root -g').toString().trim(), 'x'))('playwright'));
  }
  const jsQR = (await import('jsqr')).default, {PNG} = await import('pngjs'), {PDFDocument, PDFName} = await import('pdf-lib');
  const b = await chromium.launch(), page = await b.newPage({locale: 'en-US'});
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:8099/tools/online_business_card_maker.html');
  await page.waitForFunction(() => window.__card && document.fonts.status === 'loaded' && window.qrcode, null, {timeout: 20000});
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const L = __card.layout(), C = __card.C;
    const bytes = await __card.buildPdf('card');
    const png = await __card.renderPng('back', 300), png6 = await __card.renderPng('back', 600);
    const u6 = new Uint8Array(await png6.arrayBuffer()); let b6 = ''; for (let i = 0; i < u6.length; i += 8192) b6 += String.fromCharCode.apply(null, u6.subarray(i, i + 8192));
    const u8 = new Uint8Array(await png.arrayBuffer());
    let bin = ''; for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    let pb = ''; for (let i = 0; i < bytes.length; i += 8192) pb += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return {png6: btoa(b6), issues: L.issues, vcard: C.vcard(__card.state.fields), qr: __card.qrText(), png: btoa(bin), pdf: btoa(pb), size: __card.state.design.size};
  });
  eq(r.size, 'us', 'en-US visitor gets 3.5 x 2 in'); eq(r.issues, {}, 'example fits with the real fonts');
  eq(r.qr, r.vcard.split('\r\n').filter(l => !l.startsWith('ADR')).join('\r\n'), 'the QR carries the downloadable vCard, less the address it drops to keep squares at 0.5 mm on a 3.5 in card');
  const img = PNG.sync.read(Buffer.from(r.png, 'base64')); eq([img.width, img.height], [1050, 600], 'PNG at 300 dpi is 1050 x 600');
  const code = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
  eq(code && code.data, r.qr, 'the printed QR decodes to exactly that vCard');
  const img6 = PNG.sync.read(Buffer.from(r.png6, 'base64')), code6 = jsQR(new Uint8ClampedArray(img6.data), img6.width, img6.height);
  eq([img6.width, code6 && code6.data], [2100, r.qr], 'the 600 dpi PNG is 2100 px wide and its QR decodes too');
  const pdf = await PDFDocument.load(Buffer.from(r.pdf, 'base64'));
  eq(pdf.getPageCount(), 2, 'PDF: front and back');
  const p0 = pdf.getPage(0), mb = p0.getMediaBox(), tb = p0.getTrimBox(), bb = p0.getBleedBox();
  eq([mb.width, mb.height], [270, 162], 'PDF page is trim + 1/8 in bleed each side');
  eq([tb.x, tb.y, tb.width, tb.height], [9, 9, 252, 144], 'PDF TrimBox is exactly 3.5 x 2 in');
  eq([bb.x, bb.y, bb.width, bb.height], [0, 0, 270, 162], 'PDF BleedBox');
  eq(errors, [], 'no console errors');
  await b.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
