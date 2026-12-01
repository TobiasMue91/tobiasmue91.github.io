#!/usr/bin/env python3
"""Builds test/zip_extractor.fixtures.json: the archives test/zip_extractor.mjs opens, and what each holds.

Every archive is made by an independent tool (Info-ZIP zip 3.0, 7-Zip 23, Python's zipfile and tarfile,
pyzipper for WinZip AES) or patched byte by byte where no tool writes the case (code page 437 names,
Shift_JIS names, a stub in front of the archive, a cut-off file). The expected listing and SHA-256 of every
file come from the source files, never from the page's own reader.

    apt-get install zip 7zip      # Info-ZIP and 7-Zip
    pip install pyzipper py7zr
    python util/zip_extractor/make_fixtures.py

The two RAR samples are libarchive's own test files (BSD-2-Clause), test_read_format_rar.rar and
test_read_format_rar5_stored.rar, uudecoded; RAR cannot be written without WinRAR.
"""
import base64, binascii, hashlib, io, json, os, shutil, struct, subprocess, sys, tarfile, tempfile, time, urllib.request, zipfile, gzip
import pyzipper, py7zr

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'test', 'zip_extractor.fixtures.json')
T = tempfile.mkdtemp()
STAMP = 1700000000  # 2023-11-14 22:13:20 UTC
sha = lambda b: hashlib.sha256(b).hexdigest()
fixtures = {}


def src_tree(name, files):
    d = os.path.join(T, name)
    for path, data in files.items():
        p = os.path.join(d, path)
        if path.endswith('/'):
            os.makedirs(p, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(data)
    for dp, dns, fns in os.walk(d):
        for f in fns + dns:
            os.utime(os.path.join(dp, f), (STAMP, STAMP))
    return d


def expect(files):
    return [{'path': p.rstrip('/'), 'dir': p.endswith('/'), 'size': len(b or b''), 'sha256': None if p.endswith('/') else sha(b)}
            for p, b in files.items()]


def add(key, data, files=None, note='', **extra):
    fixtures[key] = dict({'note': note, 'b64': base64.b64encode(data).decode(), 'files': expect(files) if files is not None else None}, **extra)


def run(cmd, cwd):
    subprocess.run(cmd, cwd=cwd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
LOREM = (b'Lorem ipsum dolor sit amet, consectetur adipiscing elit. ' * 40)
BASIC = {
    'hello.txt': b'Hello, world!\n',
    'pixel.png': PNG,
    'docs/': None,
    'docs/notes/': None,
    'docs/notes/deep.txt': LOREM,
    'docs/empty/': None,
    'zero.txt': b'',
    'Makefile': b'all:\n\techo hi\n',
}

# Info-ZIP: Deflate for compressible files, Stored for the PNG and the empty file, UT extra (UTC mtime)
d = src_tree('basic', BASIC)
run(['zip', '-q', '-r', '-n', '.png', os.path.join(T, 'basic.zip'), 'hello.txt', 'pixel.png', 'docs', 'zero.txt', 'Makefile'], d)
basic = open(os.path.join(T, 'basic.zip'), 'rb').read()
add('basic', basic, BASIC, 'Info-ZIP 3.0 -r: Deflate and Stored entries, folders, an empty folder and file, UT extended timestamps', mtime=STAMP)

# empty archive, and folders only
b = io.BytesIO(); zipfile.ZipFile(b, 'w').close(); add('empty', b.getvalue(), {}, 'Python zipfile, no entries')
b = io.BytesIO()
with zipfile.ZipFile(b, 'w') as z:
    z.writestr('a/', b''); z.writestr('a/b/', b'')
add('dirs_only', b.getvalue(), {'a/': None, 'a/b/': None}, 'Python zipfile, two folder entries')

# UTF-8 names with bit 11 (Python sets it for non-ASCII names)
U = {'Übersicht.txt': 'grüße'.encode(), '日本/東京.txt': '東京'.encode(), 'emoji 🎉.txt': b'party'}
b = io.BytesIO()
with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
    for k, v in U.items(): z.writestr(k, v)
add('utf8_flag', b.getvalue(), {'Übersicht.txt': U['Übersicht.txt'], '日本/': None, '日本/東京.txt': U['日本/東京.txt'], 'emoji 🎉.txt': b'party'},
    'Python zipfile: non-ASCII names, UTF-8 flag set; 日本/ is implied, not stored', implied_dirs=['日本'])


def patched_name(placeholder, raw, data):
    """A zip whose one name is raw bytes with no UTF-8 flag. Written with an ASCII placeholder, then patched."""
    assert len(placeholder.encode()) == len(raw)
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w') as z: z.writestr(placeholder, data)
    out = b.getvalue()
    assert out.count(placeholder.encode()) == 2
    return out.replace(placeholder.encode(), raw)


add('cp437', patched_name('Xber.txt', b'\x81ber.txt', b'cp437'), {'über.txt': b'cp437'}, 'name byte 0x81 with no UTF-8 flag: ü in code page 437')
add('utf8_noflag', patched_name('XXcole.txt', 'école.txt'.encode(), b'mac'), {'école.txt': b'mac'}, 'UTF-8 name without the flag, as macOS Archive Utility writes')
sj = 'テスト.txt'.encode('shift_jis')
add('shift_jis', patched_name('X' * len(sj), sj, b'sjis'), None, 'Shift_JIS name, no flag (Japanese Windows)', names={'auto': ''.join(sj[i:i + 1].decode('cp437') for i in range(len(sj))), 'shift_jis': 'テスト.txt'})

# ZipCrypto, with and without a data descriptor (zip reading stdin streams, so it sets bit 3)
d = src_tree('crypt', {'secret.txt': LOREM, 'b.txt': b'second'})
run(['zip', '-q', '-P', 'hunter2', os.path.join(T, 'zc.zip'), 'secret.txt', 'b.txt'], d)
add('zipcrypto', open(os.path.join(T, 'zc.zip'), 'rb').read(), {'secret.txt': LOREM, 'b.txt': b'second'}, 'Info-ZIP -P hunter2: traditional PKWARE encryption', password='hunter2')
p = subprocess.run('zip -q -P hunter2 - - < secret.txt', shell=True, cwd=d, check=True, capture_output=True)
add('zipcrypto_dd', p.stdout, {'-': LOREM}, 'Info-ZIP -P from stdin: encrypted, sizes in a data descriptor (check byte from the time)', password='hunter2')

# WinZip AES: pyzipper (AE-2, 256 bit) and 7-Zip (AES-128, AE-1 for small files)
b = io.BytesIO()
with pyzipper.AESZipFile(b, 'w', compression=pyzipper.ZIP_DEFLATED, encryption=pyzipper.WZ_AES) as z:
    z.setpassword(b'p\xc3\xa4ss'); z.writestr('aes.txt', LOREM); z.writestr('tiny.txt', b'x')
add('aes256', b.getvalue(), {'aes.txt': LOREM, 'tiny.txt': b'x'}, 'pyzipper WinZip AES-256 (AE-2), password "päss"', password='päss')
d = src_tree('aes7', {'seven.txt': LOREM})
run(['7z', 'a', '-tzip', '-mem=AES128', '-pseven', os.path.join(T, 'aes7.zip'), 'seven.txt'], d)
add('aes128_7z', open(os.path.join(T, 'aes7.zip'), 'rb').read(), {'seven.txt': LOREM}, '7-Zip AES-128', password='seven')

# methods: Deflate64 (Windows Explorer for big files) and BZIP2 (unsupported here)
big = bytes((i * 7919 + (i >> 5)) % 251 for i in range(150000)) + LOREM * 20
d = src_tree('d64', {'big.bin': big, 'small.txt': LOREM})
run(['7z', 'a', '-tzip', '-mm=Deflate64', os.path.join(T, 'd64.zip'), 'big.bin', 'small.txt'], d)
add('deflate64', open(os.path.join(T, 'd64.zip'), 'rb').read(), {'big.bin': big, 'small.txt': LOREM}, '7-Zip -mm=Deflate64')
run(['7z', 'a', '-tzip', '-mm=BZip2', os.path.join(T, 'bz.zip'), 'small.txt'], d)
add('bzip2', open(os.path.join(T, 'bz.zip'), 'rb').read(), {'small.txt': LOREM}, '7-Zip -mm=BZip2: listed, not unpacked by the core')

# ZIP64 records on small files (Info-ZIP -fz forces them)
d = src_tree('z64', {'a.txt': b'zip64 a', 'b.txt': LOREM})
run(['zip', '-q', '-fz', os.path.join(T, 'z64.zip'), 'a.txt', 'b.txt'], d)
add('zip64', open(os.path.join(T, 'z64.zip'), 'rb').read(), {'a.txt': b'zip64 a', 'b.txt': LOREM}, 'Info-ZIP -fz: ZIP64 extra fields')

# a stub in front: unadjusted offsets (cat stub zip) and adjusted ones (zip -A)
stub = b'MZ' + b'\x90' * 1000
add('prefixed', stub + basic, BASIC, '1002 bytes of stub, then basic.zip, offsets not adjusted')
open(os.path.join(T, 'sfx.zip'), 'wb').write(stub + basic)
run(['zip', '-q', '-A', 'sfx.zip'], T)
add('prefixed_adjusted', open(os.path.join(T, 'sfx.zip'), 'rb').read(), BASIC, 'the same after zip -A (offsets point past the stub)')

# cut off: the directory is gone, the first entries survive
cut = basic[:int(len(basic) * 0.6)]
add('truncated', cut, None, 'basic.zip cut at 60%: no directory; recover from local headers')

# not a zip; damaged data; CRC mismatch
add('text', b'This is just text pretending to be a zip.\n' * 3, None, 'plain text')
b = io.BytesIO()
with zipfile.ZipFile(b, 'w', zipfile.ZIP_STORED) as z: z.writestr('s.txt', b'stored bytes here')
bad = bytearray(b.getvalue()); i = bad.index(b'stored bytes'); bad[i] ^= 0x20
add('crc_bad', bytes(bad), None, 'one stored byte flipped: checksum must fail')
b = io.BytesIO()
with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z: z.writestr('d.txt', LOREM)
bad = bytearray(b.getvalue()); bad[60:80] = b'\xff' * 20
add('deflate_bad', bytes(bad), None, 'deflate stream overwritten with 0xFF')

# nested zip
b = io.BytesIO()
with zipfile.ZipFile(b, 'w') as z: z.writestr('inner.zip', basic); z.writestr('top.txt', b'top')
add('nested', b.getvalue(), {'inner.zip': basic, 'top.txt': b'top'}, 'a zip inside a zip')

# names that climb out, are absolute, have a drive or backslashes (zipfile would clean some, so patch)
def raw_zip(entries):
    """entries: [(name_bytes, data, flags)] stored, written by hand."""
    out, cd = b'', b''
    for name, data, flags in entries:
        crc = binascii.crc32(data) & 0xffffffff
        lh = struct.pack('<IHHHHHIIIHH', 0x04034b50, 20, flags, 0, 0, 0x5721, crc, len(data), len(data), len(name), 0) + name
        cd += struct.pack('<IHHHHHHIIIHHHHHII', 0x02014b50, 20, 20, flags, 0, 0, 0x5721, crc, len(data), len(data), len(name), 0, 0, 0, 0, 0, len(out)) + name
        out += lh + data
    return out + cd + struct.pack('<IHHHHIIH', 0x06054b50, 0, 0, len(entries), len(entries), len(cd), len(out), 0)
TRAV = [(b'../evil.txt', b'e', 0), (b'/etc/x', b'x', 0), (b'C:\\win\\w.txt', b'w', 0), (b'a/../../up.txt', b'u', 0), (b'ok/fine.txt', b'f', 0), (b'dup.txt', b'1', 0), (b'DUP.txt', b'2', 0)]
add('traversal', raw_zip(TRAV), None, 'hand-written: ../, absolute, drive letter with backslashes, a/../../, names differing only in case',
    paths=['evil.txt', 'etc/x', 'win/w.txt', 'up.txt', 'ok/fine.txt', 'dup.txt', 'DUP (2).txt'], unsafe=[True, True, True, True, False, False, False])

# Info-ZIP Unicode Path extra (0x7075) over a CP437 name
def with_unicode_extra():
    name = b'caf\x82.txt'  # cp437 é
    uname = 'café.txt'.encode()
    ex = struct.pack('<HHB', 0x7075, 5 + len(uname), 1) + struct.pack('<I', binascii.crc32(name) & 0xffffffff) + uname
    data = b'unicode extra'
    crc = binascii.crc32(data) & 0xffffffff
    lh = struct.pack('<IHHHHHIIIHH', 0x04034b50, 20, 0, 0, 0, 0x5721, crc, len(data), len(data), len(name), len(ex)) + name + ex
    cd = struct.pack('<IHHHHHHIIIHHHHHII', 0x02014b50, 20, 20, 0, 0, 0, 0x5721, crc, len(data), len(data), len(name), len(ex), 0, 0, 0, 0, 0) + name + ex
    return lh + data + cd + struct.pack('<IHHHHIIH', 0x06054b50, 0, 0, 1, 1, len(cd), len(lh) + len(data), 0)
add('unicode_extra', with_unicode_extra(), {'café.txt': b'unicode extra'}, 'CP437 name café with an Info-ZIP Unicode Path extra (0x7075)')

# an Office file is a zip
b = io.BytesIO()
with zipfile.ZipFile(b, 'w') as z:
    z.writestr('[Content_Types].xml', b'<Types/>'); z.writestr('word/document.xml', b'<w:document/>')
add('docx', b.getvalue(), None, 'minimal .docx layout', flavour='Word document')

# comment on the archive
b = io.BytesIO()
with zipfile.ZipFile(b, 'w') as z: z.writestr('c.txt', b'c'); z.comment = b'Built 2024 by the release script'
add('comment', b.getvalue(), {'c.txt': b'c'}, 'archive comment', comment='Built 2024 by the release script')

# tar family
TAR = {'t/one.txt': b'one', 't/two/' : None, 't/two/three.txt': LOREM, 'long/' + 'x' * 120 + '.txt': b'long name'}
def mktar(fmt):
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode='w', format=fmt) as t:
        for k, v in TAR.items():
            ti = tarfile.TarInfo(k.rstrip('/')); ti.mtime = STAMP
            if v is None: ti.type = tarfile.DIRTYPE; t.addfile(ti)
            else: ti.size = len(v); t.addfile(ti, io.BytesIO(v))
    return b.getvalue()
TARX = {'t/': None, **TAR, 'long/': None}
add('tar_gnu', mktar(tarfile.GNU_FORMAT), TARX, 'Python tarfile GNU format (././@LongLink for the long name)', implied_dirs=['t', 'long'], mtime=STAMP)
add('tar_pax', mktar(tarfile.PAX_FORMAT), TARX, 'Python tarfile POSIX pax (path in a pax header)', implied_dirs=['t', 'long'], mtime=STAMP)
add('tar_gz', gzip.compress(mktar(tarfile.PAX_FORMAT), mtime=STAMP), TARX, '.tar.gz', implied_dirs=['t', 'long'])
g = io.BytesIO()
with gzip.GzipFile(filename='report.csv', mode='wb', fileobj=g, mtime=STAMP) as f: f.write(b'a,b\n1,2\n')
add('gz', g.getvalue(), {'report.csv': b'a,b\n1,2\n'}, 'single gzip file with a stored name')

# 7z (py7zr) and RAR (libarchive's test files): sniffed, opened by the page's libarchive path
b = io.BytesIO()
with py7zr.SevenZipFile(b, 'w') as z: z.writestr(b'seven zip', 'in7z.txt')
add('7z', b.getvalue(), {'in7z.txt': b'seven zip'}, 'py7zr LZMA2')
for name in ['test_read_format_rar.rar', 'test_read_format_rar5_stored.rar']:
    uu = urllib.request.urlopen('https://raw.githubusercontent.com/libarchive/libarchive/master/libarchive/test/%s.uu' % name).read()
    raw = b''.join(binascii.a2b_uu(l) for l in uu.split(b'\n') if l.strip() and not l.startswith(b'begin') and l.strip() != b'end')
    add('rar5' if 'rar5' in name else 'rar4', raw, None, 'libarchive test file ' + name)

json.dump({'_how': __doc__.strip(), 'files': fixtures}, open(OUT, 'w'), ensure_ascii=False, indent=1)
print('wrote', OUT, len(fixtures), 'fixtures', os.path.getsize(OUT), 'bytes')
shutil.rmtree(T)
