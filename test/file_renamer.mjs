#!/usr/bin/env node
// Test suite for tools/file_renamer.html (Batch File Renamer).
//
// Runs the page's DOM-free <script id="core"> block in Node. A renamer promises three things: the name it
// shows is the name the file gets; two files never end up with one name (on Windows and macOS, where case
// does not tell names apart); and whatever it hands over - a ZIP or a rename script - does exactly that.
// So besides the naming rules, this suite runs the generated shell script on real files in a temp folder,
// opens the generated ZIP with Python's zipfile and `unzip -t`, and reads dates taken from EXIF blocks
// written here byte by byte from the TIFF 6.0 / Exif 2.32 layout.
//
//   node test/file_renamer.mjs              # everything
//   node test/file_renamer.mjs names zip    # named suites only
//
// Needs Node 18+. The script suite needs /bin/sh; the zip suite uses python3 and unzip when present
// (skipped, and said so, when not).
//
// Suites: names, rules, numbers, dates, safety, plan, script, zip, exif.

import {readFileSync, mkdtempSync, writeFileSync, readdirSync, rmSync, mkdirSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {execFileSync, spawnSync} from 'child_process';

process.env.TZ = 'UTC';
const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = process.env.PAGE || join(HERE, '..', 'tools', 'file_renamer.html');
const ALL = ['names', 'rules', 'numbers', 'dates', 'safety', 'plan', 'script', 'zip', 'exif'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0, skips = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const norm = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
const eq = (got, want, what) => { const g = JSON.stringify(norm(got)), w = JSON.stringify(norm(want)); check(g === w, what, `got ${g}, want ${w}`); };
const section = name => console.log(`\n=== ${name} ===`);
const skip = why => { skips++; console.log(`  SKIP  ${why}`); };

const html = readFileSync(PAGE, 'utf8');
const src = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
new Function('module', 'self', src)(module_, {});
const C = module_.exports;

// One file through the rules: the new name.
const one = (name, o, extra) => C.plan([Object.assign({name, lastModified: Date.UTC(2024, 0, 5, 10, 0, 0)}, extra)], o, Date.UTC(2026, 11, 12)).rows[0].to;
const many = (names, o) => C.plan(names.map(n => typeof n === 'string' ? {name: n} : n), o, Date.UTC(2026, 11, 12)).rows.map(r => r.to);

if (suites.includes('names')) {
  section('names: where the extension starts');
  eq(C.splitName('IMG_0001.JPG'), {base: 'IMG_0001', ext: 'JPG'}, 'plain');
  eq(C.splitName('photo.final.v2.png'), {base: 'photo.final.v2', ext: 'png'}, 'last dot wins');
  eq(C.splitName('archive.tar.gz'), {base: 'archive.tar', ext: 'gz'}, 'tar.gz: last dot');
  eq(C.splitName('no_extension'), {base: 'no_extension', ext: ''}, 'no dot');
  eq(C.splitName('.hiddenrc'), {base: '.hiddenrc', ext: ''}, 'leading dot is part of the name');
  eq(C.splitName('notes.'), {base: 'notes.', ext: ''}, 'trailing dot is not an extension');
  eq(C.splitName(''), {base: '', ext: ''}, 'empty');
  eq(many(['Lecture_03_FINAL (1).MP4', 'lecture_1_final.mp4', 'LECTURE 2 final.mp4', 'Lecture_10_final.MP4', 'lecture_04_FINAL.mp4', 'Lecture 5 - final - final.mp4'], {template: '{n}', digits: 1}).length, 6, 'messy names plan');
  eq(C.plan(['Lecture_03_FINAL (1).MP4', 'lecture_1_final.mp4', 'LECTURE 2 final.mp4', 'Lecture_10_final.MP4', 'lecture_04_FINAL.mp4', 'Lecture 5 - final - final.mp4'].map(name => ({name})), {}).rows.map(r => r.from),
    ['lecture_1_final.mp4', 'LECTURE 2 final.mp4', 'Lecture_03_FINAL (1).MP4', 'lecture_04_FINAL.mp4', 'Lecture 5 - final - final.mp4', 'Lecture_10_final.MP4'], 'by name: spaces, _ and case ignored, numbers in order');
  eq(many(['IMG_10.jpg', 'IMG_2.jpg', 'img_1.jpg', 'IMG_100.jpg'], {}), ['img_1.jpg', 'IMG_2.jpg', 'IMG_10.jpg', 'IMG_100.jpg'], 'natural order, case ignored');
}

if (suites.includes('rules')) {
  section('rules: find and replace, case, spaces, cut, extension');
  eq(one('IMG_0001.JPG', {}), 'IMG_0001.JPG', 'defaults change nothing');
  eq(one('IMG_0001.JPG', {template: ''}), 'IMG_0001.JPG', 'empty pattern means {name}');
  eq(one('IMG_0001.JPG', {template: '   '}), 'IMG_0001.JPG', 'blank pattern means {name}');
  eq(one('Report (1).pdf', {find: '(1)', replace: 'v1'}), 'Report v1.pdf', 'plain find takes brackets literally');
  eq(one('Report (1).pdf', {find: ' \\((\\d+)\\)', replace: '_$1', regex: true}), 'Report_1.pdf', 'regex groups in the replacement');
  eq(one('price.txt', {find: 'price', replace: '$5'}), '$5.txt', 'plain replacement: $ is a dollar sign');
  eq(one('IMG_0001.JPG', {find: 'img', replace: 'pic'}), 'pic_0001.JPG', 'find ignores case by default');
  eq(one('IMG_0001.JPG', {find: 'img', replace: 'pic', matchCase: true}), 'IMG_0001.JPG', 'match case');
  eq(one('a-a-a.txt', {find: 'a', replace: 'b'}), 'b-b-b.txt', 'every occurrence');
  eq(one('abc.txt', {find: '', replace: 'zz'}), 'abc.txt', 'empty find does nothing');
  eq(one('report.txt', {find: 'txt', replace: 'md'}), 'report.txt', 'find never touches the extension');
  eq(one('café.txt', {find: 'É', replace: 'e'}), 'cafe.txt', 'case-insensitive find on accented letters');
  check(C.plan([{name: 'a.txt'}], {find: '(IMG', regex: true}).error.field === 'find', 'bad regex is an error on the find field');
  eq(C.plan([{name: 'a.txt'}], {find: '(IMG', regex: false}).rows[0].to, 'a.txt', 'same text as plain find is fine');
  eq(one('Ünïcödé file.txt', {caseMode: 'upper'}), 'ÜNÏCÖDÉ FILE.txt', 'upper, extension kept');
  eq(one('ÜNÏCÖDÉ FILE.TXT', {caseMode: 'lower'}), 'ünïcödé file.TXT', 'lower');
  eq(one('Ünïcödé file.txt', {caseMode: 'title'}), 'Ünïcödé File.txt', 'title case is Unicode-aware');
  eq(one("it's THE end of the road.txt", {caseMode: 'title'}), "It's the End of the Road.txt", 'title: small words, apostrophes');
  eq(one('HELLO wORLD.txt', {caseMode: 'sentence'}), 'Hello world.txt', 'sentence case');
  eq(one('01 my SONG.mp3', {caseMode: 'sentence'}), '01 My song.mp3', 'sentence: first letter, not first character');
  eq(one('photo.final.v2.png', {caseMode: 'camel'}), 'photoFinalV2.png', 'camelCase');
  eq(one('Ünïcödé file.txt', {caseMode: 'camel'}), 'ünïcödéFile.txt', 'camelCase keeps non-ASCII letters');
  eq(one('東京 タワー.jpg', {caseMode: 'camel'}), '東京タワー.jpg', 'camelCase on CJK');
  eq(one('my  holiday photo.jpg', {spaces: 'underscore'}), 'my_holiday_photo.jpg', 'spaces to _ (runs collapse)');
  eq(one('my holiday photo.jpg', {spaces: 'dash'}), 'my-holiday-photo.jpg', 'spaces to -');
  eq(one('my holiday photo.jpg', {spaces: 'remove'}), 'myholidayphoto.jpg', 'remove spaces');
  eq(one('my_holiday__photo.jpg', {spaces: 'fromSep'}), 'my holiday photo.jpg', '_ to spaces');
  eq(one('abcdef.txt', {trimFirst: 2}), 'cdef.txt', 'cut from start');
  eq(one('abcdef.txt', {trimLast: 2}), 'abcd.txt', 'cut from end');
  eq(one('abcdef.txt', {trimFirst: '1', trimLast: ' 1 '}), 'bcde.txt', 'cut both, from text with spaces');
  eq(one('abc.txt', {trimLast: 3}), 'abc.txt', 'cut everything: the name is kept, not emptied');
  eq(one('äöü.txt', {trimFirst: 1}), 'öü.txt', 'cut counts characters, not bytes');
  eq(one('😀abc.txt', {trimFirst: 1}), 'abc.txt', 'cut counts an emoji as one character');
  eq(one('IMG.JPG', {extMode: 'lower'}), 'IMG.jpg', 'extension lowercase');
  eq(one('img.jpeg', {extMode: 'upper'}), 'img.JPEG', 'extension uppercase');
  eq(one('notes.txt', {extMode: 'set', newExt: '.md'}), 'notes.md', 'change extension, leading dot dropped');
  eq(one('notes.txt', {extMode: 'set', newExt: ' md '}), 'notes.md', 'change extension, spaces dropped');
  eq(one('README', {extMode: 'set', newExt: 'txt'}), 'README.txt', 'extension added to a file without one');
  eq(one('notes.txt', {extMode: 'remove'}), 'notes', 'remove extension');
  eq(one('notes.txt', {extMode: 'set', newExt: ''}), 'notes', 'empty new extension removes it');
  eq(one('IMG_0001.JPG', {find: 'IMG_', template: 'Trip {name}', caseMode: 'lower', extMode: 'lower'}), 'trip 0001.jpg', 'order: find, then pattern, then case');
  eq(one('IMG_0001.JPG', {template: 'pre_{name}_suf'}), 'pre_IMG_0001_suf.JPG', 'prefix and suffix through the pattern');
  eq(one('a.tar.gz', {template: '{name}_bak'}), 'a.tar_bak.gz', 'suffix goes before the last extension');
  eq(one('IMG.JPG', {template: '{NAME} {Ext}'}), 'IMG JPG.JPG', 'tokens ignore case; {ext} is the old extension');
  eq(one('x.txt', {template: '{nope} {name}'}), '{nope} x.txt', 'unknown braces stay as typed');
}

if (suites.includes('numbers')) {
  section('numbers: {n}');
  const ten = Array.from({length: 12}, (_, i) => `f${String(i + 1).padStart(2, '0')}.jpg`);
  eq(many(ten, {template: '{n}'}).slice(0, 3).concat(many(ten, {template: '{n}'}).slice(-1)), ['01.jpg', '02.jpg', '03.jpg', '12.jpg'], 'automatic digits: as many as the last number');
  eq(many(['a', 'b', 'c'], {template: '{n}'}), ['01', '02', '03'], 'automatic: at least 2 digits');
  eq(many(Array.from({length: 101}, (_, i) => 'f' + i), {template: '{n}'}).slice(-1), ['101'], 'automatic: 3 digits once past 99');
  eq(many(['a', 'b'], {template: '{n}', start: 0, digits: 1}), ['0', '1'], 'start at 0 works');
  eq(many(['a', 'b', 'c'], {template: '{n}', start: 10, step: 10}), ['10', '20', '30'], 'count by 10');
  eq(many(['a', 'b', 'c'], {template: 'x{n}', start: 3, step: -1}), ['x03', 'x02', 'x01'], 'count down');
  eq(many(['a', 'b'], {template: 'x{n}', start: -1, digits: 3}), ['x-001', 'x000'], 'negative numbers keep their sign in front');
  eq(many(['a', 'b'], {template: '{n}', digits: 4}), ['0001', '0002'], 'four digits');
  eq(many(['a', 'b'], {template: '{n}', digits: 1, start: 99}), ['99', '100'], 'too many for the digits: never cut');
  eq(many(['a', 'b'], {template: '{n}', start: 'x', step: '1.5', digits: 1}), ['1', '2'], 'nonsense numbers fall back to 1');
  eq(many(['a', 'b'], {template: '{n}', start: ' 5 ', digits: 1}), ['5', '6'], 'numbers typed with spaces');
  eq(many(['b.jpg', 'a.jpg', 'c.jpg'], {template: '{n}', sort: 'added', digits: 1}), ['1.jpg', '2.jpg', '3.jpg'], 'order added');
  eq(C.plan([{name: 'b.jpg'}, {name: 'a.jpg'}], {template: '{n}-{name}', sort: 'added', digits: 1}).rows.map(r => r.to), ['1-b.jpg', '2-a.jpg'], 'numbers follow the order shown');
  eq(C.plan([{name: 'b.jpg'}, {name: 'a.jpg'}], {template: '{n}-{name}', sort: 'manual', digits: 1}).rows.map(r => r.to), ['1-b.jpg', '2-a.jpg'], 'custom order is the files array order');
  eq(C.plan([{name: 'b', size: 5}, {name: 'a', size: 9}, {name: 'c', size: 1}], {template: '{n}{name}', sort: 'size', digits: 1}).rows.map(r => r.to), ['1c', '2b', '3a'], 'by size');
  eq(C.plan([{name: 'b', lastModified: 5}, {name: 'a', lastModified: 9}, {name: 'c', lastModified: 1}], {template: '{n}{name}', sort: 'date', digits: 1}).rows.map(r => r.to), ['1c', '2b', '3a'], 'by date');
  eq(C.plan([{name: 'b', lastModified: 5, taken: 100}, {name: 'a', lastModified: 9}], {template: '{n}{name}', sort: 'date', digits: 1}).rows.map(r => r.to), ['1a', '2b'], 'by date uses the date taken');
  eq(C.plan([{name: 'b', lastModified: 5, taken: 100}, {name: 'a', lastModified: 9}], {template: '{n}{name}', sort: 'date', dateFrom: 'modified', digits: 1}).rows.map(r => r.to), ['1b', '2a'], 'by date, last modified');
}

if (suites.includes('numbers')) {
  section('numbers: {num}, the number already in the name');
  const lect = ['Lecture_03_FINAL (1).MP4', 'lecture_1_final.mp4', 'LECTURE 2 final.mp4', 'Lecture_10_final.MP4', 'lecture_04_FINAL.mp4', 'Lecture 5 - final - final.mp4'];
  eq(many(lect, {template: 'Lecture {num}', digits: 1, extMode: 'lower'}), ['Lecture 1.mp4', 'Lecture 2.mp4', 'Lecture 3.mp4', 'Lecture 4.mp4', 'Lecture 5.mp4', 'Lecture 10.mp4'], 'lectures keep their own numbers, 10 stays 10');
  eq(many(['scan0001.tif', 'scan0040.tif'], {template: 'Invoice-{num}'}), ['Invoice-0001.tif', 'Invoice-0040.tif'], 'automatic: as written, zeros kept');
  eq(many(['a7.txt', 'b12.txt'], {template: '{num}', digits: 3}), ['007.txt', '012.txt'], 'with a digit count');
  eq(one('2024 report 3.txt', {template: '{num}'}), '2024.txt', 'the first number');
  eq(one('2024 report 3.txt', {find: '2024 ', template: '{num}'}), '3.txt', 'after Find removed a year');
  eq(one('x.txt', {template: 'v{num}'}), 'v.txt', 'no number: empty');
  eq(C.plan([{name: 'x.txt'}], {template: 'v{num}'}).rows[0].notes, ['nonum'], 'and flagged');
  eq(one('IMG_0001.JPG', {template: '{n}'}), '01.JPG', '{n} is not {num}');
}

if (suites.includes('dates')) {
  section('dates: {date} {time} {today}');
  const lm = Date.UTC(2024, 0, 5, 9, 7, 3);
  eq(one('x.jpg', {template: '{date}'}, {lastModified: lm}), '2024-01-05.jpg', 'ISO date from last modified');
  eq(one('x.jpg', {template: '{date}_{time}'}, {lastModified: lm}), '2024-01-05_09-07-03.jpg', 'time uses dashes (no colons on Windows)');
  eq(one('x.jpg', {template: '{date}_{time}', dateFormat: 'YYYYMMDD'}, {lastModified: lm}), '20240105_090703.jpg', 'compact date, compact time');
  eq(one('x.jpg', {template: '{date}', dateFormat: 'DD-MM-YYYY'}, {lastModified: lm}), '05-01-2024.jpg', 'DD-MM-YYYY');
  eq(one('x.jpg', {template: '{date}', dateFormat: 'MM-DD-YYYY'}, {lastModified: lm}), '01-05-2024.jpg', 'MM-DD-YYYY');
  eq(one('x.jpg', {template: '{date}', dateFormat: 'DD.MM.YYYY'}, {lastModified: lm}), '05.01.2024.jpg', 'DD.MM.YYYY');
  eq(one('x.jpg', {template: '{date}', dateFormat: 'nonsense'}, {lastModified: lm}), '2024-01-05.jpg', 'unknown format falls back to ISO');
  eq(one('x.jpg', {template: '{date}'}, {lastModified: lm, taken: Date.UTC(2020, 1, 29, 23, 59, 59)}), '2020-02-29.jpg', 'date taken wins (leap day)');
  eq(one('x.jpg', {template: '{date}', dateFrom: 'modified'}, {lastModified: lm, taken: Date.UTC(2020, 1, 29)}), '2024-01-05.jpg', 'last modified on request');
  eq(one('x.jpg', {template: '{today}'}, {lastModified: lm}), '2026-12-12.jpg', '{today} is the day of renaming');
  eq(one('x.jpg', {template: '{date}'}, {lastModified: 0}), '1970-01-01.jpg', 'no date at all: epoch, not a crash');
  eq(C.plan([{name: 'x', lastModified: lm, taken: 1}], {template: '{date}'}).rows[0].usedDate, 'taken', 'row says where the date came from');
}

if (suites.includes('safety')) {
  section('safety: names every system accepts, no two alike');
  eq(one('con.txt', {}), '_con.txt', 'reserved Windows name gets a _');
  eq(one('x.txt', {template: 'LPT1'}), '_LPT1.txt', 'reserved, made by the pattern');
  eq(one('x.txt', {template: 'console'}), 'console.txt', 'only exact reserved names');
  eq(one('x.txt', {template: 'a/b'}), 'a_b.txt', 'a slash never makes a folder');
  eq(one('x.txt', {template: 'what? <yes>: "a|b*"'}), 'what_ _yes__ _a_b__.txt', 'Windows-illegal characters become _');
  eq(one('x.txt', {template: 'tab\there'}), 'tab_here.txt', 'control characters');
  eq(one('x', {template: 'name. '}), 'name', 'trailing dot and space removed');
  eq(one('x.txt', {template: '  lead'}), 'lead.txt', 'leading spaces removed');
  eq(one('file.', {}), 'file', 'old trailing dot is dropped');
  eq(one('x.txt', {template: '...'}), 'x.txt', 'a pattern of dots keeps the old name');
  eq(C.plan([{name: 'x.txt'}], {template: '...'}).rows[0].notes, ['empty'], 'and says so');
  eq(many(['a.jpg', 'b.jpg', 'c.jpg'], {template: 'Holiday'}), ['Holiday.jpg', 'Holiday (2).jpg', 'Holiday (3).jpg'], 'same name: (2), (3)');
  eq(many(['IMG_1.JPG', 'IMG_2.jpg'], {find: 'IMG_\\d+', regex: true, replace: 'Holiday'}), ['Holiday.JPG', 'Holiday (2).jpg'], 'names differing only in case clash');
  eq(many(['a.jpg', 'b.png'], {template: 'Holiday'}), ['Holiday.jpg', 'Holiday.png'], 'different extensions do not clash');
  const r = many(['a.jpg', 'b.jpg', 'c.jpg', 'Holiday (2).jpg'], {template: 'Holiday'});
  eq(new Set(r.map(x => x.toLowerCase())).size, r.length, 'every new name is unique');
  eq(C.plan([{name: 'a.jpg', path: 'x/a.jpg'}, {name: 'b.jpg', path: 'y/b.jpg'}], {template: 'same'}).rows.map(r => r.to), ['same.jpg', 'same.jpg'], 'same name in different folders is fine');
  const big = Array.from({length: 5000}, (_, i) => ({name: `f${i}.jpg`}));
  const t0 = Date.now(), pb = C.plan(big, {template: 'x'});
  eq(new Set(pb.rows.map(r => r.to)).size, 5000, '5000 clashing names all made unique');
  check(Date.now() - t0 < 1500, '5000 names planned quickly', `${Date.now() - t0} ms`);
}

if (suites.includes('plan')) {
  section('plan: the contract samples from the old page, and counts');
  // Old page samples (inventory); differences are deliberate and listed in the PR.
  eq(one('IMG_0001.JPG', {caseMode: 'lower'}), 'img_0001.JPG', 'lower keeps extension');
  eq(one('photo.final.v2.png', {caseMode: 'title'}), 'Photo.Final.V2.png', 'title: dots separate words, as on the old page');
  eq(one('no_extension', {template: '{name}_x', extMode: 'set', newExt: 'txt'}), 'no_extension_x.txt', 'suffix + new extension');
  eq(one('.hiddenrc', {template: 'p_{name}'}), 'p_.hiddenrc', 'prefix on a dotfile');
  eq(one('My Photo.JPG', {template: '{date}_{time}_{name}', dateFormat: 'YYYYMMDD'}, {lastModified: Date.UTC(2024, 0, 5, 10)}), '20240105_100000_My Photo.JPG', 'date prefix');
  eq(one('abcdef.txt', {trimFirst: 99}), 'abcdef.txt', 'cut to nothing keeps the name (old page: .txt)');
  eq(many(['x1.jpg', 'x2.jpg', 'x3.jpg', 'x4.jpg', 'x5.jpg', 'x6.jpg', 'x7.jpg', 'x8.jpg', 'x9.jpg', 'x10.jpg', 'x11.jpg', 'x12.jpg'], {template: 'x-{n}', find: '', digits: 3}).filter((_, i) => [0, 8, 11].includes(i)), ['x-001.jpg', 'x-009.jpg', 'x-012.jpg'], 'padding 3, number after');
  eq(C.explainRegexError('Invalid regular expression: /(IMG/giu: Unterminated group'), 'a “(” is never closed', 'regex error in words');
  const p = C.plan([{name: 'a.jpg'}, {name: 'b.jpg'}, {name: 'keep.jpg'}], {find: '^[ab]$', regex: true, replace: 'z'});
  eq([p.changed, p.conflicts], [2, 1], 'counts: changed and made unique');
  eq(p.rows.map(r => r.changed), [true, true, false], 'row flags');
}

if (suites.includes('script')) {
  section('script: renames in place, swaps and case-only changes included');
  eq(C.shQuote("it's"), `'it'\\''s'`, 'sh quoting');
  eq(C.psQuote("it's"), `'it''s'`, 'PowerShell quoting');
  eq(C.psQuote('it’s'), `'it’’s'`, 'PowerShell treats curly quotes as quotes too');
  const run = (names, opts, dirs, pre) => {
    const d = mkdtempSync(join(tmpdir(), 'frn-'));
    try {
      (dirs || []).forEach(x => mkdirSync(join(d, x), {recursive: true}));
      Object.entries(pre || {}).forEach(([n, body]) => writeFileSync(join(d, n), body));
      const files = names.map((n, i) => { const path = n.includes('/') ? n : ''; const name = n.split('/').pop(); writeFileSync(join(d, n), 'content ' + i); return {name, path, i}; });
      const p = C.plan(files, opts);
      const sh = C.script(p.rows, 'sh', 'test');
      writeFileSync(join(d, '.rename.sh'), sh);
      const r = spawnSync('/bin/sh', ['.rename.sh'], {cwd: d, encoding: 'utf8'});
      check(r.status === 0, 'script ran: ' + names.join(', '), r.stderr);
      const out = {};
      const walk = (rel) => readdirSync(join(d, rel), {withFileTypes: true}).forEach(e => {
        if (e.name === '.rename.sh') return;
        const p2 = rel ? rel + '/' + e.name : e.name;
        if (e.isDirectory()) walk(p2); else out[p2] = readFileSync(join(d, p2), 'utf8');
      });
      walk('');
      return {out, plan: p, sh, stdout: r.stdout};
    } finally { rmSync(d, {recursive: true, force: true}); }
  };
  let r = run(['a.txt', 'b.txt'], {template: '{n}', digits: 1});
  eq(r.out, {'1.txt': 'content 0', '2.txt': 'content 1'}, 'simple renames');
  r = run(['a.txt', 'b.txt'], {find: '^(a|b)$', regex: true, replace: 'x', template: '{name}'});
  r = run(['1.txt', '2.txt'], {template: '{n}', start: 2, step: -1, sort: 'name', digits: 1});
  eq(r.out, {'2.txt': 'content 0', '1.txt': 'content 1'}, 'swap two names (needs a temporary name)');
  check(/\.rn-test/.test(r.sh), 'swap goes through temporary names');
  r = run(['IMG.JPG'], {caseMode: 'lower', extMode: 'lower'});
  eq(Object.keys(r.out), ['img.jpg'], 'case-only rename');
  r = run(["it's \"quoted\" $HOME `x` & ; (1).txt"], {template: 'safe'});
  eq(Object.keys(r.out), ['safe.txt'], 'hostile old name is quoted, nothing expands');
  r = run(['a.txt'], {template: "$(touch pwned) it's"});
  eq(Object.keys(r.out), ["$(touch pwned) it's.txt"], 'hostile new name is quoted');
  r = run(['f1.txt', 'f2.txt', 'f3.txt'], {template: '{n}', start: 2, digits: 1, sort: 'name'});
  eq(r.out, {'2.txt': 'content 0', '3.txt': 'content 1', '4.txt': 'content 2'}, 'chain onto names that are being freed');
  r = run(['sub/a.txt', 'sub/b.txt', 'c.txt'], {template: 'x'}, ['sub']);
  eq(r.out, {'sub/x.txt': 'content 0', 'sub/x (2).txt': 'content 1', 'x.txt': 'content 2'}, 'subfolders: each file stays in its folder');
  r = run(['ünï.txt', '東京.txt'], {template: '{name} ✓'});
  eq(r.out, {'ünï ✓.txt': 'content 0', '東京 ✓.txt': 'content 1'}, 'non-ASCII names');
  r = run(['a.txt', 'b.txt'], {template: '{n}', digits: 1}, [], {'1.txt': 'already here'});
  eq(r.out, {'1.txt': 'already here', 'a.txt': 'content 0', '2.txt': 'content 1'}, 'a name taken outside the batch is not overwritten');
  check(/skipped: a\.txt \(1\.txt already exists\)/.test(r.stdout) && /Renamed 1 of 2\. Skipped: 1\./.test(r.stdout), 'and the script says so, with a count', r.stdout);
  r = run(['a.txt'], {template: 'z'});
  check(/Renamed 1 of 1\. Skipped: 0\./.test(r.stdout), 'clean run reports its count', r.stdout);
  const nothing = C.script(C.plan([{name: 'a.txt'}], {}).rows, 'sh', 't');
  check(!/^step /m.test(nothing), 'unchanged files are not in the script');
  const ps = C.script(C.plan([{name: '[x].txt', path: 'd/[x].txt'}], {template: 'y'}).rows, 'powershell', 't');
  check(/^Step 'd\\\[x\]\.txt' 'y\.txt' 1$/m.test(ps) && /Rename-Item -LiteralPath \$from/.test(ps) && /Test-Path -LiteralPath/.test(ps), 'PowerShell: literal paths (brackets are not wildcards), backslash folders, taken names skipped', ps);
  check(ps.includes('\r\n'), 'PowerShell script has Windows line ends');
  check(C.needsTwoPhase(C.plan([{name: 'A.txt'}], {caseMode: 'lower'}).rows), 'case-only change goes via a temporary name (Windows)');
  check(!C.needsTwoPhase(C.plan([{name: 'a.txt'}], {template: 'b'}).rows), 'a plain rename does not');
}

if (suites.includes('zip')) {
  section('zip: stored, UTF-8 names, read back by zipfile and unzip');
  const enc = new TextEncoder();
  const data = [enc.encode('hello world\n'), new Uint8Array(0), Uint8Array.from({length: 70000}, (_, i) => (i * 7) & 255)];
  const names = ['Trip 01 ünïcödé.txt', 'empty', 'sub/東京 タワー.bin'];
  eq(C.crc32(enc.encode('123456789')), 0xCBF43926, 'CRC-32 check value (123456789)');
  eq(C.crc32(new Uint8Array(0)), 0, 'CRC-32 of nothing');
  eq(C.crc32(enc.encode('56789'), C.crc32(enc.encode('1234'))), 0xCBF43926, 'CRC-32 runs on in chunks');
  const lay = C.zipLayout(data.map((d, i) => ({name: names[i], size: d.length, crc: C.crc32(d), mtime: Date.UTC(2024, 0, 5, 10, 0, 2)})));
  const chunks = lay.parts.map(p => p.data != null ? data[p.data] : p);
  const buf = Buffer.concat(chunks.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  eq(buf.length, lay.total, 'total size is what is written');
  const d = mkdtempSync(join(tmpdir(), 'frz-'));
  try {
    writeFileSync(join(d, 'a.zip'), buf);
    const py = spawnSync('python3', ['-I', '-c', `import zipfile,sys,json,hashlib
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
print(json.dumps([[i.filename,i.file_size,i.compress_type,list(i.date_time),hashlib.sha256(z.read(i)).hexdigest()] for i in z.infolist()]))`, join(d, 'a.zip')], {encoding: 'utf8'});
    if (py.error) skip('python3 not found');
    else {
      check(py.status === 0, 'python zipfile opens it and every CRC matches', py.stderr);
      const got = py.status === 0 ? JSON.parse(py.stdout) : [];
      const sha = b => execFileSync('python3', ['-I', '-c', 'import sys,hashlib;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())'], {input: Buffer.from(b)}).toString().trim();
      eq(got.map(g => g[0]), names, 'names are UTF-8, folders kept');
      eq(got.map(g => g[1]), data.map(x => x.length), 'sizes');
      eq(got.map(g => g[2]), [0, 0, 0], 'stored (no recompression of photos)');
      eq(got[0] && got[0][3], [2024, 1, 5, 10, 0, 2], 'modified time kept');
      eq(got.map(g => g[4]), data.map(sha), 'contents byte for byte');
    }
    const uz = spawnSync('unzip', ['-t', join(d, 'a.zip')], {encoding: 'utf8'});
    if (uz.error) skip('unzip not found'); else check(uz.status === 0 && /No errors/.test(uz.stdout), 'unzip -t: no errors', uz.stdout + uz.stderr);
  } finally { rmSync(d, {recursive: true, force: true}); }
  // ZIP64: entries past 4 GiB cannot be written here, so read the records the layout makes for them.
  const big = C.zipLayout([{name: 'a', size: 5, crc: 1, mtime: 0}, {name: 'huge.mov', size: 5 * 2 ** 30, crc: 2, mtime: 0}, {name: 'after', size: 3, crc: 3, mtime: 0}]);
  const heads = big.parts.filter(p => p.data == null);
  const dv = u => new DataView(u.buffer, u.byteOffset, u.byteLength);
  const lh = heads[1], lv = dv(lh);
  eq([lv.getUint32(18, true), lv.getUint32(22, true), lv.getUint16(30 + 8, true)], [0xFFFFFFFF, 0xFFFFFFFF, 1], 'big entry: sizes in the ZIP64 extra field');
  eq(Number(lv.getBigUint64(30 + 8 + 4, true)), 5 * 2 ** 30, 'ZIP64 size value');
  const cdAfter = heads[5], cv = dv(cdAfter);
  eq(cv.getUint32(42, true), 0xFFFFFFFF, 'entry after 4 GiB: offset in ZIP64 extra');
  const want = 30 + 1 + 5 + 30 + 8 + 20 + 5 * 2 ** 30;
  eq(Number(cv.getBigUint64(46 + 5 + 4, true)), want, 'ZIP64 offset value');
  const end64 = heads[heads.length - 2], ev = dv(end64);
  eq(ev.getUint32(0, true), 0x06064b50, 'ZIP64 end record present');
  eq(big.total, heads.reduce((s, h) => s + h.length, 0) + 5 + 5 * 2 ** 30 + 3, 'total adds up past 4 GiB');
  check(C.zipLayout([{name: 'a', size: 1, crc: 0, mtime: 0}]).parts.every(p => p.data != null || dv(p).getUint32(0, true) !== 0x06064b50), 'small archives carry no ZIP64 records');
}

if (suites.includes('exif')) {
  section('exif: date taken');
  // Builds a JPEG whose APP1 holds IFD0 (DateTime, ExifIFD pointer) and an Exif IFD (DateTimeOriginal).
  function tiff(le, original, ifd0Date) {
    const parts = [];
    const b = new DataView(new ArrayBuffer(200));
    const u16 = (o, v) => b.setUint16(o, v, le), u32 = (o, v) => b.setUint32(o, v, le);
    b.setUint8(0, le ? 0x49 : 0x4D); b.setUint8(1, le ? 0x49 : 0x4D); u16(2, 42); u32(4, 8);
    // IFD0 at 8: 2 entries
    u16(8, 2);
    u16(10, 0x0132); u16(12, 2); u32(14, 20); u32(18, 100);   // DateTime -> 100
    u16(22, 0x8769); u16(24, 4); u32(26, 1); u32(30, 40);     // ExifIFD -> 40
    u32(34, 0);
    // Exif IFD at 40: 1 entry
    u16(40, original ? 1 : 0);
    if (original) { u16(42, 0x9003); u16(44, 2); u32(46, 20); u32(50, 140); }
    u32(54, 0);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
    w(100, (ifd0Date || '2011:11:11 11:11:11') + '\0');
    if (original) w(140, original + '\0');
    return new Uint8Array(b.buffer);
  }
  function jpeg(t, junkFirst) {
    const app1 = [0xFF, 0xE1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0, ...t];
    const len = app1.length - 2; app1[2] = len >> 8; app1[3] = len & 255;
    const app0 = [0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
    return Uint8Array.from([0xFF, 0xD8, ...(junkFirst ? app0 : []), ...app1, 0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
  }
  eq(C.exifTaken(jpeg(tiff(true, '2019:07:04 18:30:05'))), Date.UTC(2019, 6, 4, 18, 30, 5), 'little-endian JPEG, DateTimeOriginal');
  eq(C.exifTaken(jpeg(tiff(false, '2019:07:04 18:30:05'), true)), Date.UTC(2019, 6, 4, 18, 30, 5), 'big-endian, after an APP0 segment');
  eq(C.exifTaken(jpeg(tiff(true, null))), Date.UTC(2011, 10, 11, 11, 11, 11), 'no DateTimeOriginal: IFD0 DateTime');
  eq(C.exifTaken(tiff(true, '2020:02:29 00:00:00')), Date.UTC(2020, 1, 29), 'bare TIFF / raw file, leap day');
  eq(C.exifTaken(jpeg(tiff(true, '0000:00:00 00:00:00', '0000:00:00 00:00:00'))), null, 'zeroed date is no date');
  eq(C.exifTaken(jpeg(tiff(true, '2019:13:04 18:30:05', 'junk'))), null, 'impossible month is no date');
  const full = jpeg(tiff(true, '2019:07:04 18:30:05'));
  let crashed = false;
  for (let n = 0; n < full.length; n++) { try { C.exifTaken(full.slice(0, n)); } catch (e) { crashed = true; break; } }
  check(!crashed, 'every truncation of a JPEG returns without throwing');
  eq(C.exifTaken(new TextEncoder().encode('not an image at all')), null, 'not an image');
  eq(C.exifTaken(new Uint8Array(0)), null, 'empty');
  eq(C.exifTaken(Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE1, 0xFF, 0xFF])), null, 'segment longer than the file');
}

console.log(`\n${passes} passed, ${failures} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(failures ? 1 : 0);
