#!/usr/bin/env node
// Test suite for tools/archive_tool.html (Archive Tool).
//
// Runs the page's DOM-free <script id="core"> block in Node. The Archive Tool promises that an archive
// it makes holds exactly the files the person added, under the names they had, byte for byte, and
// that other programs open it: so every archive written here is read back twice, by the core's own
// reader and by an independent one (Python's zipfile and tarfile, pyzipper for AES, Info-ZIP's unzip
// for the traditional password), never judged by the writer alone.
// The reading half of the core is the Zip Extractor's core, copied as it is: the `reader` suite runs
// test/zip_extractor.mjs against this page's copy, so the two cannot drift apart.
//
//   node test/archive_tool.mjs              # everything
//   node test/archive_tool.mjs zip tar      # named suites only
//
// Suites: vectors, plan, zip, crypto, tar, damage, names, reader.
// Independent readers: python3 (zipfile, tarfile), `pip install pyzipper` for AES, `unzip` for
// ZipCrypto, `npm i --no-save pako@2.1.0` for the Maximum level; a missing one skips its checks
// with a note, it never passes them.

import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {tmpdir} from 'os';
import {spawnSync} from 'child_process';
import {createHash} from 'crypto';
import {createRequire} from 'module';

process.env.TZ = 'UTC';   // DOS times in a zip are local wall-clock time: pin the zone
const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'archive_tool.html');
const ALL = ['vectors', 'plan', 'zip', 'crypto', 'tar', 'damage', 'names', 'reader'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0, skips = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); check(g === w, what, `got ${g}, want ${w}`); };
const skip = what => { skips++; console.log(`  skip  ${what}`); };
const section = name => console.log(`\n=== ${name} ===`);

const coreSrc = readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
new Function('module', coreSrc)(module_);
const Z = module_.exports;

const enc = s => new TextEncoder().encode(s);
const hex = b => Buffer.from(b).toString('hex');
const sha = b => createHash('sha256').update(b).digest('hex');
const TMP = mkdtempSync(join(tmpdir(), 'archive-tool-'));
const blobOf = (s, type) => new Blob([typeof s === 'string' ? enc(s) : s], type ? {type} : undefined);
const bytesOf = async parts => new Uint8Array(await new Blob(parts).arrayBuffer());
const T0 = Date.UTC(2024, 1, 29, 13, 37, 42);   // a leap day, odd seconds: DOS time keeps 2-second steps

// what Python sees in an archive: [{name, size, sha256, method?, date?}] or {error}
function py(code, file, extra) {
  const r = spawnSync('python3', ['-c', code, file, extra || ''], {encoding: 'utf8'});
  if (r.error) return null;
  if (r.status !== 0) { const out = (r.stderr || '').trim().split('\n').pop(); return out.startsWith('ModuleNotFoundError') ? null : {error: out}; }
  return JSON.parse(r.stdout);
}
const PY_ZIP = `
import sys, json, zipfile, hashlib
z = zipfile.ZipFile(sys.argv[1]); bad = z.testzip()
out = [{'name': i.filename, 'size': i.file_size, 'method': i.compress_type, 'date': list(i.date_time), 'sha256': hashlib.sha256(z.read(i)).hexdigest(), 'utf8': bool(i.flag_bits & 0x800)} for i in z.infolist()]
print(json.dumps({'bad': bad, 'files': out, 'comment': z.comment.decode('utf-8')}))`;
const PY_AES = `
import sys, json, hashlib, pyzipper
z = pyzipper.AESZipFile(sys.argv[1]); z.setpassword(sys.argv[2].encode())
out = [{'name': i.filename, 'size': i.file_size, 'sha256': hashlib.sha256(z.read(i.filename)).hexdigest()} for i in z.infolist()]
print(json.dumps({'files': out}))`;
const PY_TAR = `
import sys, json, tarfile, hashlib
t = tarfile.open(sys.argv[1])
out = []
for m in t.getmembers():
    d = {'name': m.name, 'size': m.size, 'type': m.type.decode(), 'mode': oct(m.mode), 'mtime': m.mtime}
    if m.isfile(): d['sha256'] = hashlib.sha256(t.extractfile(m).read()).hexdigest()
    out.append(d)
print(json.dumps({'files': out}))`;
let pyOk = spawnSync('python3', ['-c', 'import zipfile'], {encoding: 'utf8'}).status === 0;
if (!pyOk) console.log('  note  python3 not found: the independent-reader checks are skipped');
const save = async (name, parts) => { const p = join(TMP, name); writeFileSync(p, await bytesOf(parts)); return p; };

// a set of files to pack, with what each must come back as
function sample() {
  const big = new Uint8Array(300000).map((_, i) => (i * 7 + (i >> 9)) & 255);
  return [
    {path: 'Report 2026/summary.txt', blob: blobOf('Quarterly summary\n'.repeat(400)), mtime: T0},
    {path: 'Report 2026/data/sales.csv', blob: blobOf('date,eur\n' + Array.from({length: 500}, (_, i) => `2026-01-${(i % 28) + 1},${i * 3}`).join('\n')), mtime: T0},
    {path: 'Report 2026/photo.jpg', blob: blobOf(big), mtime: T0},
    {path: 'Report 2026/empty.txt', blob: blobOf(''), mtime: T0},
    {path: 'Report 2026/Grüße 日本.md', blob: blobOf('# Grüße aus 日本 🎌\n'), mtime: T0},
    {path: 'Report 2026/archive/old', dir: true, mtime: T0}
  ];
}
async function shaOfItems(items) {
  const m = {};
  for (const it of items) if (!it.dir) m[it.path] = sha(new Uint8Array(await it.blob.arrayBuffer()));
  return m;
}

if (suites.includes('vectors')) {
  section('vectors');
  // FIPS 180-4 / RFC 3174 examples
  eq(hex(new Z.Sha1().update(enc('abc')).digest()), 'a9993e364706816aba3e25717850c26c9cd0d89d', 'SHA-1 "abc"');
  eq(hex(new Z.Sha1().update(enc('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).digest()), '84983e441c3bd26ebaae4aa1f95129e5e54670f1', 'SHA-1 two-block message');
  eq(hex(new Z.Sha1().digest()), 'da39a3ee5e6b4b0d3255bfef95601890afd80709', 'SHA-1 of nothing');
  const mil = new Z.Sha1(), chunk = enc('a'.repeat(1000));
  for (let i = 0; i < 1000; i++) mil.update(chunk);
  eq(hex(mil.digest()), '34aa973cd4c4daa4f61eeb2bdbad27316534016f', 'SHA-1 of a million "a", fed in pieces');
  for (const n of [55, 56, 63, 64, 65, 119, 120]) { const b = new Uint8Array(n).fill(0x61); eq(hex(new Z.Sha1().update(b).digest()), createHash('sha1').update(b).digest('hex'), `SHA-1 padding at ${n} bytes`); }
  // RFC 2202 HMAC-SHA1 test cases 1, 2, 3, 6 (a key longer than a block)
  eq(hex(new Z.HmacSha1(new Uint8Array(20).fill(0x0b)).update(enc('Hi There')).digest()), 'b617318655057264e28bc0b6fb378c8ef146be00', 'HMAC-SHA1 RFC 2202 #1');
  eq(hex(new Z.HmacSha1(enc('Jefe')).update(enc('what do ya want for nothing?')).digest()), 'effcdf6ae5eb2fa2d27416d5f184df9c259a7c79', 'HMAC-SHA1 RFC 2202 #2');
  eq(hex(new Z.HmacSha1(new Uint8Array(20).fill(0xaa)).update(new Uint8Array(50).fill(0xdd)).digest()), '125d7342b9ac11cd91a39af48aa17b4f63f175d3', 'HMAC-SHA1 RFC 2202 #3');
  eq(hex(new Z.HmacSha1(new Uint8Array(80).fill(0xaa)).update(enc('Test Using Larger Than Block-Size Key - Hash Key First')).digest()), 'aa4ae5e15272d00e95705637ce8a3b55ed402112', 'HMAC-SHA1 RFC 2202 #6');
  eq(Z.crc32(enc('123456789')).toString(16), 'cbf43926', 'CRC-32 check value');
  // DOS time: local wall clock, 2-second steps, 1980 floor (APPNOTE 4.4.6)
  const d = Z.toDos(T0);
  eq([(d.d >> 9) + 1980, (d.d >> 5) & 15, d.d & 31, d.t >> 11, (d.t >> 5) & 63, (d.t & 31) * 2], [2024, 2, 29, 13, 37, 42], 'DOS date of a leap day');
  eq(Z.toDos(Date.UTC(1975, 0, 1)), {t: 0, d: 33}, 'before 1980: 1980-01-01');
  eq(Z.toDos(0), {t: 0, d: 33}, 'no time: 1980-01-01');
}

if (suites.includes('plan')) {
  section('plan');
  const p = Z.planEntries([
    {path: 'a/b.txt', blob: blobOf('1')}, {path: 'A/B.TXT', blob: blobOf('2')}, {path: 'a/b.txt', blob: blobOf('3')},
    {path: '../up.txt', blob: blobOf('4')}, {path: 'C:\\Users\\x\\doc.txt', blob: blobOf('5')},
    {path: 'photos/.DS_Store', blob: blobOf('j')}, {path: '__MACOSX/._x', blob: blobOf('j')}, {path: 'Thumbs.db', blob: blobOf('j')}, {path: 'desktop.ini', blob: blobOf('j')},
    {path: 'empty', dir: true}, {path: 'a', dir: true}, {path: 'x/y/z', dir: true}, {path: 'x/y', dir: true},
    {path: '', blob: blobOf('nameless')}, {path: 'noext', blob: blobOf('6')}, {path: 'noext', blob: blobOf('7')}
  ], {skipJunk: true});
  eq(p.files.map(f => f.path), ['A/B (2).TXT', 'Users/x/doc.txt', 'a/b (3).txt', 'a/b.txt', 'noext', 'noext (2)', 'up.txt'], 'names cleaned, duplicates numbered (case-blind, as Windows and macOS compare)');
  eq(p.dropped, ['photos/.DS_Store', '__MACOSX/._x', 'Thumbs.db', 'desktop.ini'], 'system junk left out');
  eq(p.dirs.map(d => d.path), ['empty', 'x/y/z'], 'only empty folders are kept as entries; "x/y" holds "x/y/z"');
  eq(Z.planEntries([{path: '.DS_Store', blob: blobOf('j')}], {skipJunk: false}).files.length, 1, 'junk kept when asked');
  check(Z.isJunk('a/._resource fork') && Z.isJunk('__MACOSX/a/b'), 'AppleDouble files and __MACOSX trees are junk');
  check(!Z.isJunk('my.DS_Store.txt') && !Z.isJunk('Thumbs.dbx'), 'look-alikes are not junk');
  // the name the archive gets before anyone types one
  eq(Z.suggestName(['Holiday/a.jpg', 'Holiday/b/c.jpg']), 'Holiday', 'one folder: its name');
  eq(Z.suggestName(['report.final.pdf']), 'report.final', 'one file: its name without extension');
  eq(Z.suggestName(['a.txt', 'b.txt']), 'archive', 'several things: "archive"');
  eq(Z.suggestName([]), 'archive', 'nothing: "archive"');
  eq(Z.suggestName(['.bashrc']), '.bashrc', 'a dotfile keeps its name');
  eq(Z.archiveName('my photos', '.zip'), 'my photos.zip', 'name + extension');
  eq(Z.archiveName('my photos.zip', '.zip'), 'my photos.zip', 'an extension typed by hand is not doubled');
  eq(Z.archiveName('backup.tar.gz', '.zip'), 'backup.zip', 'an archive extension typed by hand is replaced by the chosen one');
  eq(Z.archiveName('a/b:c*?"<>|', '.tar.gz'), 'abc.tar.gz', 'characters no file system takes are dropped');
  eq(Z.archiveName('  . ', '.zip'), 'archive.zip', 'blank: "archive"');
  eq(Z.archiveName('Rechnungen 2026 – Kopie (finale Version)', '.zip'), 'Rechnungen 2026 – Kopie (finale Version).zip', 'dashes, brackets and spaces are fine');
  eq(Z.archiveName('x'.repeat(300), '.zip').length, 124, 'very long names are cut to 120 + extension');
}

if (suites.includes('zip')) {
  section('zip');
  const items = sample(), want = await shaOfItems(items), plan = Z.planEntries(items);
  for (const [label, level] of [['Normal', 6], ['Store', 0]]) {
    const r = await Z.writeZipStream(plan, {level});
    eq(r.failed, [], `${label}: nothing failed`);
    const bytes = await bytesOf(r.parts); eq(bytes.length, r.size, `${label}: size reported = bytes written`);
    // our own reader
    const a = await Z.open(Z.fromBytes(bytes));
    eq(a.entries.map(e => e.path + (e.dir ? '/' : '')).sort(), [...Object.keys(want), 'Report 2026/archive/old/'].sort(), `${label}: own reader lists every file and the empty folder`);
    for (const e of a.files) { const x = await Z.extract(Z.fromBytes(bytes), a, e); eq(sha(Z.concat(x.chunks)), want[e.path], `${label}: own reader, ${e.path} intact`); }
    eq(Z.dateMs(a.files[0].mtime), Math.floor(T0 / 1000) * 1000, `${label}: UT extra keeps the exact UTC second`);
    if (!pyOk) { skip(`${label}: Python zipfile`); continue; }
    const pz = py(PY_ZIP, await save(`s${level}.zip`, r.parts));
    eq(pz.bad, null, `${label}: Python testzip finds no bad file`);
    const files = pz.files.filter(f => !f.name.endsWith('/'));
    eq(Object.fromEntries(files.map(f => [f.name, f.sha256])), Object.fromEntries(Object.entries(want).sort()), `${label}: Python reads every file byte for byte`);
    check(pz.files.every(f => f.date.join() === '2024,2,29,13,37,42'), `${label}: Python reads the DOS date of the leap day`, JSON.stringify(pz.files.map(f => f.date)));
    check(pz.files.find(f => f.name.includes('日本')).utf8, `${label}: UTF-8 flag set (APPNOTE bit 11)`);
    const m = Object.fromEntries(files.map(f => [f.name, f.method]));
    if (level === 0) check(Object.values(m).every(x => x === 0), 'Store: every file stored');
    else {
      eq(m['Report 2026/summary.txt'], 8, 'Normal: text deflated');
      eq(m['Report 2026/photo.jpg'], 0, 'Normal: a .jpg is stored, not deflated again');
      eq(m['Report 2026/empty.txt'], 0, 'Normal: an empty file is stored');
      check(r.size < 330000, 'Normal: smaller than its files', `${r.size}`);
    }
  }
  // Maximum: pako at level 9, when present
  try {
    const req = createRequire(join(HERE, '..', 'package.json'));
    globalThis.pako = req('pako');
    const r6 = await Z.writeZipStream(plan, {level: 6}), r9 = await Z.writeZipStream(plan, {level: 9});
    check(r9.size <= r6.size, 'Maximum is not bigger than Normal', `${r9.size} vs ${r6.size}`);
    if (pyOk) { const pz = py(PY_ZIP, await save('s9.zip', r9.parts)); eq(Object.fromEntries(pz.files.filter(f => !f.name.endsWith('/')).map(f => [f.name, f.sha256])), Object.fromEntries(Object.entries(want).sort()), 'Maximum: Python reads every file byte for byte'); }
    delete globalThis.pako;
  } catch (e) { skip('Maximum (npm i --no-save pako@2.1.0)'); }
  // nothing at all, only an empty folder, one zero-byte file, a comment
  let r = await Z.writeZipStream(Z.planEntries([]));
  eq((await bytesOf(r.parts)).length, 22, 'an empty zip is the 22-byte end record');
  if (pyOk) eq(py(PY_ZIP, await save('empty.zip', r.parts)).files, [], 'Python opens the empty zip');
  r = await Z.writeZipStream(Z.planEntries([{path: 'only/folder', dir: true, mtime: T0}]));
  if (pyOk) eq(py(PY_ZIP, await save('dir.zip', r.parts)).files.map(f => f.name), ['only/folder/'], 'an empty folder alone');
  r = await Z.writeZipStream(Z.planEntries([{path: 'z', blob: blobOf(''), mtime: T0}]), {comment: 'made by a test'});
  if (pyOk) { const pz = py(PY_ZIP, await save('z.zip', r.parts)); eq([pz.files[0].size, pz.comment], [0, 'made by a test'], 'zero-byte file and a comment'); }
  // many entries: the order is stable and the directory counts them
  const many = Array.from({length: 1500}, (_, i) => ({path: `n/${String(i).padStart(4, '0')}.txt`, blob: blobOf(String(i)), mtime: T0}));
  r = await Z.writeZipStream(Z.planEntries(many));
  const a = await Z.open(Z.fromBytes(await bytesOf(r.parts)));
  eq([a.files.length, a.files[0].path, a.files[1499].path], [1500, 'n/0000.txt', 'n/1499.txt'], '1500 files, in name order');
  // progress reaches the total exactly once the last byte is in
  let last = null; await Z.writeZipStream(plan, {level: 6, onProgress: (d, t) => { last = [d, t]; }});
  eq(last[0], last[1], 'progress ends at 100 %');
  // a stored file without a password is the person's own Blob in the output: never copied
  r = await Z.writeZipStream(Z.planEntries([items[2]]), {level: 0});
  check(r.parts.includes(items[2].blob), 'a stored file goes into the archive as the same Blob (no copy)');
}

if (suites.includes('crypto')) {
  section('crypto');
  const items = sample(), want = await shaOfItems(items), plan = Z.planEntries(items), pw = 'pässwörd 🔑';
  const r = await Z.writeZipStream(plan, {level: 6, password: pw, encryption: 'aes'});
  const bytes = await bytesOf(r.parts), src = Z.fromBytes(bytes), a = await Z.open(src);
  check(a.files.every(e => e.encrypted && e.aes && e.aes.strength === 3), 'AES: every file locked with AES-256 (AE-1, strength 3)');
  for (const e of a.files) { const x = await Z.extract(src, a, e, {password: pw}); eq(sha(Z.concat(x.chunks)), want[e.path], `AES: own reader, ${e.path} intact (CRC and HMAC)`); }
  check(!(await Z.checkPassword(src, a.files[0], 'pässwörd')), 'AES: a wrong password is refused');
  check(await Z.checkPassword(src, a.files[0], pw), 'AES: the right one is accepted');
  // a flipped byte in the encrypted data must fail the HMAC
  const bad = bytes.slice(), e0 = a.files.find(e => e.size > 1000);
  bad[e0.offset + 200] ^= 1;   // inside its encrypted data: the local header is under 100 bytes
  const ab = await Z.open(Z.fromBytes(bad));
  let threw = null; try { await Z.extract(Z.fromBytes(bad), ab, ab.files.find(e => e.path === e0.path), {password: pw}); } catch (err) { threw = err.code; }
  eq(threw, 'crc', 'AES: one flipped bit is caught');
  if (pyOk) {
    const pz = py(PY_AES, await save('aes.zip', r.parts), pw);
    if (pz === null) skip('AES: pyzipper (pip install pyzipper)');
    else eq(Object.fromEntries(pz.files.filter(f => !f.name.endsWith('/')).map(f => [f.name, f.sha256])), Object.fromEntries(Object.entries(want).sort()), 'AES: pyzipper (WinZip AE spec) reads every file byte for byte');
  }
  const rz = await Z.writeZipStream(plan, {level: 6, password: 'secret', encryption: 'zipcrypto'});
  const bz = await bytesOf(rz.parts), sz = Z.fromBytes(bz), az = await Z.open(sz);
  check(az.files.every(e => e.encrypted && !e.aes), 'Compatible: traditional PKWARE encryption');
  for (const e of az.files) { const x = await Z.extract(sz, az, e, {password: 'secret'}); eq(sha(Z.concat(x.chunks)), want[e.path], `Compatible: own reader, ${e.path} intact`); }
  if (pyOk) {
    const pf = join(TMP, 'zc.zip'); writeFileSync(pf, bz);
    const pr = spawnSync('python3', ['-c', `import sys,zipfile,hashlib,json\nz=zipfile.ZipFile(sys.argv[1]);z.setpassword(b'secret')\nprint(json.dumps({i.filename:hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist() if not i.is_dir()}))`, pf], {encoding: 'utf8'});
    eq(JSON.parse(pr.stdout), Object.fromEntries(Object.entries(want).sort()), 'Compatible: Python zipfile decrypts every file');
    const u = spawnSync('unzip', ['-P', 'secret', '-t', pf], {encoding: 'utf8'});
    if (u.error) skip('Compatible: Info-ZIP unzip'); else check(/No errors detected/.test(u.stdout), 'Compatible: Info-ZIP unzip -t passes', u.stdout.slice(-300));
  }
  // folders are never encrypted; the empty file is (it still has a 12-byte header)
  eq(a.entries.filter(e => e.dir).every(e => !e.encrypted), true, 'folders carry no encryption');
}

if (suites.includes('tar')) {
  section('tar');
  const longName = 'deep/' + 'very-long-folder-name/'.repeat(8) + 'file with a name past one hundred bytes.txt';
  const items = sample().concat([
    {path: longName, blob: blobOf('long'), mtime: T0},
    {path: 'é'.repeat(60) + '.txt', blob: blobOf('é'), mtime: T0}   // 124 bytes of UTF-8: the old page broke its header here
  ]);
  const want = await shaOfItems(items), plan = Z.planEntries(items), t = Z.writeTar(plan);
  const bytes = await bytesOf(t.parts);
  eq(bytes.length % 10240, 0, 'tar padded to a 10240-byte record');
  eq(bytes.length, t.size, 'size reported = bytes written');
  const a = await Z.openTar(Z.fromBytes(bytes), {});
  eq(a.files.map(e => e.path).sort(), Object.keys(want).sort(), 'own reader lists every file under its full name');
  for (const e of a.files) { const x = await Z.extract(Z.fromBytes(bytes), a, e); eq(sha(Z.concat(x.chunks)), want[e.path], `own reader, ${e.path.slice(0, 40)} intact`); }
  if (pyOk) {
    const pt = py(PY_TAR, await save('t.tar', t.parts));
    const files = pt.files.filter(f => f.type === '0');
    eq(Object.fromEntries(files.map(f => [f.name, f.sha256])), Object.fromEntries(Object.entries(want).sort((x, y) => x[0] < y[0] ? -1 : 1)), 'Python tarfile reads every file byte for byte, long and UTF-8 names included');
    check(files.every(f => f.mode === '0o644' && f.mtime === Math.floor(T0 / 1000)), 'files: mode 644, exact mtime');
    const dirs = pt.files.filter(f => f.type === '5').map(f => f.name);
    check(dirs.includes('Report 2026') && dirs.includes('Report 2026/archive/old') && pt.files.filter(f => f.type === '5').every(f => f.mode === '0o755'), 'folders: entries of their own, mode 755, the empty one too', JSON.stringify(dirs));
    // gzip on top
    const g = await Z.gzipParts(t.parts, {});
    const pg = py(PY_TAR, await save('t.tar.gz', g.parts));
    eq(pg.files.filter(f => f.type === '0').length, Object.keys(want).length, 'Python opens the .tar.gz');
    const gz = await bytesOf(g.parts);
    const back = await Z.gunzip(gz);
    eq([back.crcOk, back.size], [true, bytes.length], 'gzip trailer: CRC and size match the tar');
  } else skip('Python tarfile');
  // an empty tar is two zero blocks, padded
  const e = Z.writeTar(Z.planEntries([]));
  eq((await bytesOf(e.parts)).every(b => b === 0) && e.size === 10240, true, 'empty tar: zeros, one record');
}

if (suites.includes('damage')) {
  section('damage');
  // a file the browser can no longer read (moved or deleted after it was chosen)
  const broken = {size: 5000, stream() { return new ReadableStream({pull(c) { c.error(Object.assign(new Error('NotReadableError'), {name: 'NotReadableError'})); }}); }};
  const items = [{path: 'ok.txt', blob: blobOf('fine'), mtime: T0}, {path: 'gone.bin', blob: broken, mtime: T0}, {path: 'z.txt', blob: blobOf('also fine'), mtime: T0}];
  const r = await Z.writeZipStream(Z.planEntries(items), {level: 6});
  eq(r.failed.map(f => f.path), ['gone.bin'], 'zip: the unreadable file is reported');
  const a = await Z.open(Z.fromBytes(await bytesOf(r.parts)));
  eq(a.files.map(e => e.path), ['ok.txt', 'z.txt'], 'zip: the rest is packed, and the archive is whole');
  const rc = await Z.readCheck(Z.planEntries(items), {});
  eq([rc.failed.map(f => f.path), rc.plan.files.map(f => f.path)], [['gone.bin'], ['ok.txt', 'z.txt']], 'tar: the read check takes the unreadable file out first');
  // stopping
  let threw = null; const signal = {aborted: true};
  try { await Z.writeZipStream(Z.planEntries(sample()), {level: 6, signal}); } catch (err) { threw = err.code; }
  eq(threw, 'aborted', 'a stop request ends packing with "aborted", not a broken archive');
}

if (suites.includes('names')) {
  section('names');
  // names as people have them: spaces, emoji, NFD from macOS, RTL, Windows-reserved characters kept inside the archive
  const names = ['a b  c.txt', 'emoji 🎉.txt', 'Cafe\u0301.txt', 'עברית.txt', 'what?.txt', 'x'.repeat(250) + '.txt', '.hidden', 'trailing.dot.'];
  const items = names.map(n => ({path: 'n/' + n, blob: blobOf(n), mtime: T0}));
  const r = await Z.writeZipStream(Z.planEntries(items), {level: 6}), t = Z.writeTar(Z.planEntries(items));
  if (pyOk) {
    eq(py(PY_ZIP, await save('n.zip', r.parts)).files.map(f => f.name).sort(), items.map(i => i.path).sort(), 'zip: every name comes back as typed (no normalisation)');
    eq(py(PY_TAR, await save('n.tar', t.parts)).files.filter(f => f.type === '0').map(f => f.name).sort(), items.map(i => i.path).sort(), 'tar: every name comes back as typed');
  } else skip('names: Python');
  check(r.entries.every(e => !e.dir), 'no stray folder entries for implied folders');
}

if (suites.includes('reader')) {
  section('reader (test/zip_extractor.mjs against this page\'s copy of the reading core)');
  const f = join(TMP, 'core.js'); writeFileSync(f, coreSrc);
  const res = spawnSync(process.execPath, [join(HERE, 'zip_extractor.mjs')], {env: {...process.env, ZX_CORE: f}, encoding: 'utf8'});
  const tail = (res.stdout || '').trim().split('\n').slice(-3).join('\n');
  check(res.status === 0, 'the Zip Extractor suite passes against this core', tail + (res.stderr || '').slice(-500));
  if (res.status === 0) console.log('  ' + tail.split('\n').pop());
}

rmSync(TMP, {recursive: true, force: true});
console.log(`\n${passes} passed, ${failures} failed${skips ? `, ${skips} skipped` : ''}`);
process.exit(failures ? 1 : 0);
