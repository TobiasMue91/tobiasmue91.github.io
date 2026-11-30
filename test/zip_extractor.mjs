#!/usr/bin/env node
// Test suite for tools/zip_extractor.html (Zip Extractor).
//
// Runs the page's DOM-free <script id="core"> block in Node. An extractor promises that every name it
// lists is the name the archive's author typed, that every file it hands back is byte for byte what
// was packed (it checks the CRC-32 or the AES MAC, and refuses to call a damaged file good), and that no
// name it writes can climb out of the folder it is saved to. The archives come from
// test/zip_extractor.fixtures.json, made by Info-ZIP, 7-Zip, Python and pyzipper
// (util/zip_extractor/make_fixtures.py says how); the expected listings and SHA-256s come from the
// source files, never from this reader. No browser, no server, no dependencies.
//
//   node test/zip_extractor.mjs            # everything
//   node test/zip_extractor.mjs names aes  # named suites only
//
// Suites: vectors, names, paths, list, extract, crypto, methods, damage, tar, sniff, write, format.
// RAR and 7z are only sniffed here: the page opens them with libarchive.js in a browser.

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createHash} from 'crypto';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, '..', 'tools', 'zip_extractor.html');
const ALL = ['vectors', 'names', 'paths', 'list', 'extract', 'crypto', 'methods', 'damage', 'tar', 'sniff', 'write', 'format'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); check(g === w, what, `got ${g}, want ${w}`); };
const section = name => console.log(`\n=== ${name} ===`);

const src = process.env.ZX_CORE ? readFileSync(process.env.ZX_CORE, 'utf8')
  : readFileSync(PAGE, 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const module_ = {exports: {}};
new Function('module', src)(module_);
const Z = module_.exports;

const FX = JSON.parse(readFileSync(join(HERE, 'zip_extractor.fixtures.json'), 'utf8')).files;
const bytes = k => new Uint8Array(Buffer.from(FX[k].b64, 'base64'));
const srcOf = k => Z.fromBytes(bytes(k));
const sha = b => createHash('sha256').update(b).digest('hex');
const hex = b => Buffer.from(b).toString('hex');
const enc = s => new TextEncoder().encode(s);
const throwsCode = async (fn, code, what) => {
  try { await fn(); check(false, what, `did not throw, want ${code}`); }
  catch (e) { check(e.code === code, what, `threw ${e.code}: ${e.message}`); return e; }
};
// opens a fixture and checks its listing and every file's bytes against the fixture's own record
async function roundTrip(k, opts = {}) {
  const s = srcOf(k), a = await Z.open(s, opts), want = FX[k].files;
  const got = a.entries.map(e => e.path + (e.dir ? '/' : '')).sort();
  const exp = want.filter(f => f.dir ? !(FX[k].implied_dirs || []).includes(f.path) : true).map(f => f.path + (f.dir ? '/' : '')).sort();
  eq(got, exp, `${k}: listing`);
  for (const f of want.filter(f => !f.dir)) {
    const e = a.files.find(x => x.path === f.path);
    if (!e) { check(false, `${k}: ${f.path} present`); continue; }
    eq(e.size, f.size, `${k}: ${f.path} size`);
    const r = await Z.extract(s, a, e, opts);
    eq(sha(Z.concat(r.chunks)), f.sha256, `${k}: ${f.path} bytes`);
  }
  return a;
}

if (suites.includes('vectors')) {
  section('vectors');
  // CRC-32/ISO-HDLC check value from the CRC catalogue (reveng): "123456789" -> CBF43926
  eq(Z.crc32(enc('123456789')).toString(16), 'cbf43926', 'CRC-32 check value');
  eq(Z.crc32(new Uint8Array(0)), 0, 'CRC of nothing is 0');
  eq(Z.crc32(enc('56789'), Z.crc32(enc('1234'))).toString(16), 'cbf43926', 'CRC continues across chunks');
  const big = new Uint8Array(100003).map((_, i) => (i * 31) & 255);
  eq(Z.crc32(big), (await import('zlib')).crc32(big), 'CRC of 100 KB = zlib.crc32');
  // FIPS-197 Appendix C.1 / C.3: AES-128 and AES-256 known answers
  const pt = Uint8Array.from(Buffer.from('00112233445566778899aabbccddeeff', 'hex')), out = new Uint8Array(16);
  Z._AES.encryptBlock(Z._AES.expand(Uint8Array.from(Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex'))), pt, out);
  eq(hex(out), '69c4e0d86a7b0430d8cdb78070b4c55a', 'AES-128 FIPS-197 C.1');
  Z._AES.encryptBlock(Z._AES.expand(Uint8Array.from(Buffer.from('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f', 'hex'))), pt, out);
  eq(hex(out), '8ea2b7ca516745bfeafc49904b496089', 'AES-256 FIPS-197 C.3');
  Z._AES.encryptBlock(Z._AES.expand(Uint8Array.from(Buffer.from('000102030405060708090a0b0c0d0e0f1011121314151617', 'hex'))), pt, out);
  eq(hex(out), 'dda97ca4864cdfe06eaf70a0ec0d7191', 'AES-192 FIPS-197 C.2');
  // RFC 1951 inflate in JS against Node's zlib on mixed data
  const zlib = await import('zlib');
  const sample = Buffer.concat([Buffer.from('abcabcabc'.repeat(500)), Buffer.from(big)]);
  for (const level of [0, 1, 9]) eq(sha(Z.inflateJS(new Uint8Array(zlib.deflateRawSync(sample, {level})), false)), sha(sample), `inflateJS = zlib (level ${level})`);
  eq(Z.inflateJS(new Uint8Array(zlib.deflateRawSync(Buffer.alloc(0))), false).length, 0, 'inflateJS of empty stream');
}

if (suites.includes('names')) {
  section('names');
  const d = (b, f, e) => Z.decodeName(Uint8Array.from(b), f, e).text;
  eq(d([0x81, 0x62], false), 'üb', 'CP437 0x81 is ü');
  eq(d([0xE1], false), 'ß', 'CP437 0xE1 is ß');
  eq(d([0xC3, 0xA9], false), 'é', 'valid UTF-8 without the flag is read as UTF-8');
  eq(d([0xC3, 0xA9], false, 'cp437'), '├⌐', 'forcing CP437 shows what a strict reader shows');
  eq(d([0x83, 0x65], false, 'shift_jis'), 'テ', 'Shift_JIS when chosen');
  eq(d([0xE6, 0x97, 0xA5], true), '日', 'UTF-8 flag');
  eq(d([0x41, 0x42], false), 'AB', 'ASCII');
  eq(Z.cp437(Uint8Array.from([0xFF])), '\u00a0', 'CP437 0xFF is NBSP');
  let a = await roundTrip('cp437'); eq(a.files[0].name, 'über.txt', 'cp437 archive name'); check(a.needsEncodingChoice, 'cp437 archive offers the encoding choice');
  a = await roundTrip('utf8_noflag'); eq(a.files[0].name, 'école.txt', 'macOS-style UTF-8 without flag'); check(!a.needsEncodingChoice, 'no encoding choice when UTF-8 decodes');
  a = await roundTrip('utf8_flag'); check(a.files.some(f => f.name === 'emoji 🎉.txt'), 'emoji name');
  a = await Z.open(srcOf('shift_jis')); eq(a.files[0].name, FX.shift_jis.names.auto, 'Shift_JIS read as CP437 by default (what the spec says)');
  check(a.needsEncodingChoice, 'Shift_JIS archive offers the choice');
  a = await Z.open(srcOf('shift_jis'), {encoding: 'shift_jis'}); eq(a.files[0].name, 'テスト.txt', 'Shift_JIS chosen');
  a = await roundTrip('unicode_extra'); eq(a.files[0].nameHow, 'unicode-extra', 'Unicode Path extra wins over the CP437 name');
}

if (suites.includes('paths')) {
  section('paths');
  const p = s => Z.sanitizePath(s);
  eq(p('../evil.txt'), {path: 'evil.txt', dir: false, unsafe: true}, '../ dropped');
  eq(p('/etc/passwd'), {path: 'etc/passwd', dir: false, unsafe: true}, 'absolute made relative');
  eq(p('C:\\Windows\\x.dll'), {path: 'Windows/x.dll', dir: false, unsafe: true}, 'drive letter and backslashes');
  eq(p('a/./b//c'), {path: 'a/b/c', dir: false, unsafe: false}, './ and // collapse, harmless');
  eq(p('a/b/../c.txt'), {path: 'a/c.txt', dir: false, unsafe: true}, 'inner .. resolves');
  eq(p('dir/'), {path: 'dir', dir: true, unsafe: false}, 'trailing slash is a folder');
  eq(p('bad\x01name'), {path: 'bad_name', dir: false, unsafe: true}, 'control characters replaced');
  eq(p(''), {path: '', dir: false, unsafe: false}, 'empty');
  const a = await Z.open(srcOf('traversal'));
  eq(a.entries.map(e => e.path), FX.traversal.paths, 'traversal archive: paths');
  eq(a.entries.map(e => e.unsafe), FX.traversal.unsafe, 'traversal archive: flagged');
  check(a.unsafe, 'archive marked as having unsafe names');
  check(a.files.find(e => e.path === 'DUP (2).txt').renamed, 'case-only duplicate renamed so it cannot overwrite');
}

if (suites.includes('list')) {
  section('list');
  let a = await roundTrip('basic');
  eq(a.files.length, 5, 'basic: 5 files'); eq(a.entries.filter(e => e.dir).length, 3, 'basic: 3 folders incl. empty one');
  const h = a.files.find(e => e.path === 'hello.txt');
  eq(h.mtime.utc, true, 'UT extra gives a UTC time'); eq(Z.dateMs(h.mtime), FX.basic.mtime * 1000, 'UTC mtime exact');
  eq(a.files.find(e => e.path === 'pixel.png').method, 0, 'PNG stored'); eq(h.method, 0, '14-byte text stored (deflate would not shrink it)'); eq(a.files.find(e => e.path === 'docs/notes/deep.txt').method, 8, 'long text deflated');
  eq(a.totalSize, FX.basic.files.reduce((s, f) => s + f.size, 0), 'total size');
  a = await roundTrip('empty'); eq(a.entries.length, 0, 'empty archive opens with no entries');
  a = await roundTrip('dirs_only'); eq(a.files.length, 0, 'folders only: no files');
  a = await roundTrip('utf8_flag');
  const t = Z.tree(a.entries); check(t.dirs['日本'] && t.dirs['日本'].files.length === 1, 'tree makes the implied folder');
  eq(t.count, 3, 'tree counts files'); eq(t.size, a.totalSize, 'tree sums sizes');
  a = await roundTrip('zip64'); check(a.files.length === 2, 'zip64 extras read');
  a = await roundTrip('comment'); eq(a.comment, FX.comment.comment, 'archive comment');
  a = await roundTrip('nested'); eq(Z.kindOf('inner.zip'), 'archive', 'nested zip is an archive');
  a = await Z.open(srcOf('docx')); eq(Z.zipFlavour(a.entries, 'x.docx'), FX.docx.flavour, 'docx recognised');
  a = await roundTrip('prefixed'); check(a.warnings.includes('prefixed'), 'stub in front: offsets shifted and noted');
  a = await roundTrip('prefixed_adjusted'); check(!a.warnings.includes('prefixed'), 'zip -A: no shift needed');
  // a DOS time when there is no UT extra: wall clock as written
  eq(Z.dosDate(0x5721, 0x5ACF), {y: 2023, mo: 9, d: 1, h: 11, mi: 22, s: 30, utc: false}, 'DOS date and time');
  eq(Z.dosDate(0, 0), null, 'zero DOS date is no date');
  eq(Z.dosDate(0x0020 | 0, 0), null, 'day 0 is no date');
  // 2000 entries, written then read
  const many = []; for (let i = 0; i < 2000; i++) many.push({path: `files/f${i}.txt`, data: enc('n' + i)});
  const t0 = Date.now(); const big = Z.concat(await Z.writeZip(many)); a = await Z.open(Z.fromBytes(big));
  eq(a.files.length, 2000, '2000 entries listed'); check(Date.now() - t0 < 2000, '2000 entries in under 2 s', `${Date.now() - t0} ms`);
}

if (suites.includes('extract')) {
  section('extract');
  const s = srcOf('basic'), a = await Z.open(s);
  const z = await Z.extract(s, a, a.files.find(e => e.path === 'zero.txt')); eq(z.size, 0, 'empty file extracts to 0 bytes'); eq(z.crcOk, true, 'and its CRC checks');
  const prog = []; const big = a.files.find(e => e.path === 'docs/notes/deep.txt');
  await Z.extract(s, a, big, {chunk: 64, onProgress: (d, t) => prog.push([d, t])});
  check(prog.length >= 2 && prog[prog.length - 1][0] === prog[prog.length - 1][1], 'progress reaches the total', JSON.stringify(prog.slice(-2)));
  await throwsCode(() => Z.extract(s, a, big, {chunk: 64, signal: {aborted: true}}), 'aborted', 'cancel stops extraction');
  const r = await Z.extract(s, a, big, {forceJs: true}); eq(sha(Z.concat(r.chunks)), FX.basic.files.find(f => f.path === 'docs/notes/deep.txt').sha256, 'JS inflate path gives the same bytes');
  // reads only what it needs: a source that counts bytes read
  const raw = bytes('nested'); let read = 0;
  const counting = {size: raw.length, read: (o, l) => { read += Math.min(l, raw.length - o); return Promise.resolve(raw.subarray(o, o + l)); }};
  const n = await Z.open(counting); const readList = read; await Z.extract(counting, n, n.files.find(e => e.path === 'top.txt'));
  check(read - readList < 200, 'extracting a small file reads only its own bytes', `${read - readList} bytes`);
}

if (suites.includes('crypto')) {
  section('crypto');
  for (const k of ['zipcrypto', 'zipcrypto_dd', 'aes256', 'aes128_7z']) {
    const s = srcOf(k), a = await Z.open(s);
    check(a.encrypted, `${k}: marked encrypted`);
    const e = a.files[0];
    await throwsCode(() => Z.extract(s, a, e), 'password', `${k}: asks for a password`);
    await throwsCode(() => Z.extract(s, a, e, {password: 'wrong guess'}), 'wrong-password', `${k}: wrong password refused`);
    eq(await Z.checkPassword(s, e, 'nope'), false, `${k}: checkPassword says no`);
    eq(await Z.checkPassword(s, e, FX[k].password), true, `${k}: checkPassword says yes`);
    await roundTrip(k, {password: FX[k].password});
  }
  const a = await Z.open(srcOf('aes256')); eq(a.files[0].aes.strength, 3, 'AES-256 strength'); eq(a.files[0].method, 8, 'real method under AES');
  // empty password is a wrong password, not a crash
  await throwsCode(() => Z.extract(srcOf('aes256'), a, a.files[0], {password: ''}), 'password', 'empty password still asks');
}

if (suites.includes('methods')) {
  section('methods');
  await roundTrip('deflate64');
  const a = await Z.open(srcOf('deflate64')); eq(a.files.find(e => e.path === 'big.bin').methodName, 'Deflate64', 'Deflate64 named');
  const b = await Z.open(srcOf('bzip2')); const e = b.files[0];
  eq(e.methodName, 'BZIP2', 'BZIP2 listed'); check(!e.supported, 'BZIP2 marked unsupported');
  await throwsCode(() => Z.extract(srcOf('bzip2'), b, e), 'unsupported', 'BZIP2 refused in plain words');
}

if (suites.includes('damage')) {
  section('damage');
  let s = srcOf('crc_bad'), a = await Z.open(s);
  const ce = await throwsCode(() => Z.extract(s, a, a.files[0]), 'crc', 'flipped byte: checksum fails');
  eq([ce.expected, ce.got], [a.files[0].crc, Z.crc32(enc('Stored bytes here'))], 'the error names the stored and the computed CRC');
  const anyway = await Z.extract(s, a, a.files[0], {ignoreCrc: true});
  eq([anyway.crcOk, Z.decodeText(Z.concat(anyway.chunks))], [false, 'Stored bytes here'], 'ignoreCrc hands over the damaged bytes, marked as such');
  s = srcOf('deflate_bad'); a = await Z.open(s);
  await throwsCode(() => Z.extract(s, a, a.files[0]), 'corrupt', 'garbled deflate: refused, native path');
  await throwsCode(() => Z.extract(s, a, a.files[0], {forceJs: true}), 'corrupt', 'garbled deflate: refused, JS path');
  s = srcOf('truncated'); a = await Z.open(s);
  check(a.recovered, 'cut-off zip opens in recovery'); check(a.warnings.includes('no-directory'), 'and says the directory is gone');
  const good = a.files.filter(e => !e.damaged);
  check(good.length >= 3, 'recovered at least 3 files', good.map(e => e.path).join(', '));
  for (const e of good) {
    const want = FX.basic.files.find(f => f.path === e.path);
    const r = await Z.extract(s, a, e); eq(sha(Z.concat(r.chunks)), want.sha256, `recovered ${e.path} is intact`);
  }
  for (const e of a.files.filter(e => e.damaged)) await throwsCode(() => Z.extract(s, a, e), 'damaged', `cut-off ${e.path} refused`);
  const err = await throwsCode(() => Z.open(srcOf('text')), 'not-zip', 'plain text is not a zip'); eq(err.actual, null, 'and is not something else');
  await throwsCode(() => Z.open(Z.fromBytes(new Uint8Array(0))), 'empty', '0 bytes');
  await throwsCode(() => Z.open(Z.fromBytes(enc('PK'))), 'not-zip', '"PK" alone');
  await throwsCode(() => Z.open(Z.fromBytes(new Uint8Array(30))), 'not-zip', '30 zero bytes');
}

if (suites.includes('tar')) {
  section('tar');
  for (const k of ['tar_gnu', 'tar_pax']) {
    const a = await roundTrip(k);
    check(a.files.some(f => f.path.length > 100), `${k}: long name kept`);
    eq(Z.dateMs(a.files[0].mtime), FX[k].mtime * 1000, `${k}: mtime`);
  }
  const g = await Z.gunzip(bytes('tar_gz')); const t = Z.concat(g.chunks);
  eq(Z.sniff(t), 'tar', '.tar.gz unpacks to a tar');
  const a = await Z.open(Z.fromBytes(t)); eq(a.files.length, 3, '.tar.gz: 3 files');
  const gz = await Z.gunzip(bytes('gz')); eq(gz.name, 'report.csv', '.gz keeps its stored name'); eq(sha(Z.concat(gz.chunks)), FX.gz.files[0].sha256, '.gz bytes');
  await throwsCode(() => Z.gunzip(bytes('gz').subarray(0, 25)), 'corrupt', 'cut-off .gz refused');
  eq(gz.crcOk, true, '.gz trailer CRC checked');
  let o = await Z.openAny(srcOf('tar_gz')); eq([o.archive.format, o.archive.wrapped, o.archive.files.length], ['tar', 'gzip', 3], 'openAny: .tar.gz');
  let r = await Z.extract(o.src, o.archive, o.archive.files.find(f => f.path === 't/one.txt')); eq(Z.decodeText(Z.concat(r.chunks)), 'one', 'openAny: file from .tar.gz');
  o = await Z.openAny(srcOf('gz'), {fileName: 'x.csv.gz'}); eq([o.archive.format, o.archive.files[0].path], ['gz', 'report.csv'], 'openAny: .gz uses the stored name');
  r = await Z.extract(o.src, o.archive, o.archive.files[0]); eq([sha(Z.concat(r.chunks)), r.crcOk], [FX.gz.files[0].sha256, true], 'openAny: .gz bytes and CRC');
  const plain = new Uint8Array((await import('zlib')).gzipSync(Buffer.from('no name')));
  o = await Z.openAny(Z.fromBytes(plain), {fileName: 'C:\\dl\\notes.txt.gz'}); eq(o.archive.files[0].path, 'notes.txt', 'openAny: .gz without a stored name uses the file name');
  o = await Z.openAny(srcOf('basic')); eq(o.archive.format, 'zip', 'openAny: zip passes through');
}

if (suites.includes('sniff')) {
  section('sniff');
  const k = async key => { try { await Z.open(srcOf(key)); return 'opened'; } catch (e) { return e.code + ':' + (e.actual || ''); } };
  eq(await k('7z'), 'native-needed:7z', '7z goes to the browser library');
  eq(await k('rar4'), 'native-needed:rar', 'RAR4 goes to the browser library');
  eq(await k('rar5'), 'native-needed:rar', 'RAR5 goes to the browser library');
  eq(await k('gz'), 'gzip:gzip', 'gzip is unwrapped first');
  eq(Z.sniff(bytes('basic')), 'zip', 'zip'); eq(Z.sniff(bytes('tar_gnu')), 'tar', 'tar');
  eq(Z.sniff(enc('%PDF-1.7')), 'pdf', 'pdf named so the message can say so');
  eq(Z.sniff(Uint8Array.from([0x42, 0x5A, 0x68, 0x39])), 'bzip2', 'bzip2');
}

if (suites.includes('write')) {
  section('write');
  const files = [{path: 'a.txt', data: enc('alpha')}, {path: 'ü/ß.txt', data: enc('beta'.repeat(100)), mtime: {y: 2024, mo: 2, d: 29, h: 23, mi: 59, s: 58}}, {path: 'empty', dir: true}];
  for (const deflate of [false, true]) {
    const z = Z.concat(await Z.writeZip(files, {deflate})), a = await Z.open(Z.fromBytes(z));
    eq(a.entries.map(e => e.path), ['a.txt', 'ü/ß.txt', 'empty'], `write (deflate ${deflate}): names round-trip with UTF-8 flag`);
    const e = a.files[1]; eq(e.nameHow, 'utf8-flag', 'UTF-8 flag set');
    eq([Z.formatDate(e.mtime), e.mtime.s], ['2024-02-29 23:59', 58], 'leap-day time kept to the 2 s DOS step');
    eq(Z.decodeText(Z.concat((await Z.extract(Z.fromBytes(z), a, e)).chunks)), 'beta'.repeat(100), 'content round-trips');
    if (deflate) eq(e.method, 8, 'deflate used when it helps');
  }
}

if (suites.includes('format')) {
  section('format');
  eq(Z.formatSize(0), '0 bytes', '0'); eq(Z.formatSize(1), '1 byte', '1'); eq(Z.formatSize(1023), '1023 bytes', '1023');
  eq(Z.formatSize(1024), '1.0 KB', '1 KB'); eq(Z.formatSize(1536), '1.5 KB', '1.5 KB'); eq(Z.formatSize(10 * 1024), '10 KB', '10 KB');
  eq(Z.formatSize(5 * 1024 ** 3), '5.0 GB', '5 GB'); eq(Z.formatSize(null), '–', 'unknown');
  eq(Z.kindOf('a/B.JPG'), 'image', 'upper-case extension'); eq(Z.kindOf('README'), 'text', 'README is text'); eq(Z.kindOf('x.exe'), 'other', 'exe');
  eq(Z.mimeOf('x.PDF'), 'application/pdf', 'mime'); eq(Z.mimeOf('Makefile'), 'application/octet-stream', 'no extension');
  check(Z.looksText(enc('hello\nworld')), 'text looks like text'); check(!Z.looksText(Uint8Array.from([0x89, 0x50, 0, 1])), 'binary does not');
  eq(Z.decodeText(Uint8Array.from([0xEF, 0xBB, 0xBF, 0x41])), 'A', 'BOM stripped');
  eq(Z.decodeText(Uint8Array.from([0xE9])), 'é', 'non-UTF-8 falls back to Windows-1252');
  eq(Z.decodeText(Uint8Array.from([0xFF, 0xFE, 0x41, 0])), 'A', 'UTF-16LE');
  eq(Z.baseName('a/b/c.txt'), 'c.txt', 'base name'); eq(Z.ratio({size: 100, csize: 25}), 75, 'ratio'); eq(Z.ratio({size: 0, csize: 0}), 0, 'ratio of empty');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
