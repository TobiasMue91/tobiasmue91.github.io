#!/usr/bin/env node
// Test suite for tools/subnet_calculator.html (Subnet Calculator, IPv4 and IPv6 CIDR).
//
// The page promises the right network, range, host count, mask and wildcard for whatever address people paste, the
// canonical way to write an IPv6 address, the fewest CIDR blocks for a range, and an honest type for the block. The
// logic lives in the page's DOM-free <script id="core"> block, which this suite runs in Node's vm. What checks each:
//   vectors  3,000 IPv4 and 3,000 IPv6 address/prefix pairs, 1,600 ranges and 3,000 IPv6 texts against Python's
//            ipaddress module (test/subnet_calculator.vectors.json, written by util/subnet_calculator/vectors.py)
//   parse    one field as people fill it: /n, a mask, a wildcard, "netmask", labels, full-width digits, odd dashes,
//            brackets, zone ids, leading zeros, ranges with "-", "to", "..", and a short last octet; what is still
//            being typed (no red), and what is wrong (a message that says what would be accepted)
//   format   RFC 5952's own examples, embedded IPv4, mapped addresses written dotted, expanded form
//   edges    /0, /31 (RFC 3021), /32, /127, /128, the top and bottom of both address spaces, splitting by index
//   types    the IANA special-purpose registries: inside, straddling, public, documentation, CGNAT, ULA
//   text     counts, short names for huge counts, reverse DNS names and zones, the copied report
//   page     (Chromium, needs `npx http-server -p 8099`) the real page at phone size: the example on arrival, live
//            results, the prefix stepper, errors by the field without a layout jump, split list for 2^32 rows,
//            copy, state kept over a reload, a shared link, no console errors, no request leaving the site
//
//   npm run test:subnet                       # or: node test/subnet_calculator.mjs
//   node test/subnet_calculator.mjs parse     # named suites only

import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname, join} from 'path';
import {createRequire} from 'module';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const ALL = ['vectors', 'parse', 'format', 'edges', 'types', 'text', 'page'];
const picked = process.argv.slice(2).filter(a => !a.startsWith('--'));
const suites = picked.length ? picked : ALL;
const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const PAGE = arg('page') || join(ROOT, 'tools', 'subnet_calculator.html');
const URL_BASE = arg('url') || 'http://localhost:8099/tools/subnet_calculator.html';

let failures = 0, passes = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const J = v => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() : x));
const eq = (got, want, what) => check(J(got) === J(want), what, `got ${J(got)}, want ${J(want)}`);
const section = name => console.log(`\n=== ${name} ===`);

const html = readFileSync(PAGE, 'utf8');
const src = arg('core') ? readFileSync(arg('core'), 'utf8') : html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const ctx = {module: {exports: {}}};
vm.runInNewContext(src, ctx);
const S = ctx.module.exports;
const A = s => S.parseAddr(s).value;

if (suites.includes('vectors')) {
  section('vectors (Python ipaddress)');
  const V = JSON.parse(readFileSync(join(HERE, 'subnet_calculator.vectors.json'), 'utf8'));
  for (const t of V.v4) {
    const r = S.calc(4, A(t.a), t.p), w = `${t.a}/${t.p}`;
    eq(S.fmt4(r.network), t.net, w + ' network'); eq(S.fmt4(r.end), t.bc, w + ' last');
    eq(S.fmt4(r.mask), t.mask, w + ' mask'); eq(S.fmt4(r.wildcard), t.wild, w + ' wildcard'); eq(r.total.toString(), t.total, w + ' total');
    const x = S.solve(w);
    eq([x.kind, S.fmt4(x.network), x.prefix], ['cidr', t.net, t.p], w + ' through solve');
  }
  for (const t of V.v6) {
    const r = S.calc(6, A(t.a), t.p), w = `${t.a}/${t.p}`;
    if (S.ONES && (r.network >> 32n) !== 0xffffn) eq(S.fmt6(r.network), t.net, w + ' network');
    if (t.last) eq(S.fmt6(r.last), t.last, w + ' last');
    eq(r.total.toString(), t.total, w + ' total');
  }
  for (const [exp, comp] of V.fmt6) { eq(S.fmt6(A(exp)), comp, 'compress ' + exp); eq(S.fmt6(A(comp)), comp, 'round trip ' + comp); eq(S.expand6(A(comp)), exp, 'expand ' + comp); }
  for (const [fam, key] of [[4, 'ranges4'], [6, 'ranges6']]) for (const t of V[key]) {
    const got = S.rangeToCidrs(fam, A(t.a), A(t.b), 1000).map(b => (fam === 4 ? S.fmt4(b.network) : S.expand6(b.network)) + '/' + b.prefix);
    eq(got, t.blocks, `range ${t.a} - ${t.b}`);
  }
}

if (suites.includes('parse')) {
  section('parse');
  const c = (input, addr, prefix, source) => {
    const p = S.parse(input);
    eq([p.kind, p.kind === 'cidr' ? S.fmt(p.family, p.addr) : null, p.prefix, source ? p.source : undefined], ['cidr', addr, prefix, source], `parse ${J(input)}`);
    return p;
  };
  c('192.168.1.130/26', '192.168.1.130', 26, 'slash');
  c('  192.168.1.130 / 26  ', '192.168.1.130', 26, 'slash');
  c('192.168.1.130 255.255.255.192', '192.168.1.130', 26, 'mask');
  c('192.168.1.130/255.255.255.192', '192.168.1.130', 26, 'mask');
  c('10.0.0.1 netmask 255.0.0.0', '10.0.0.1', 8, 'mask');
  c('10.0.0.1 mask 255.255.0.0', '10.0.0.1', 16, 'mask');
  const w = c('10.1.2.0 0.0.0.255', '10.1.2.0', 24, 'wildcard'); check(w.notes.some(n => /wildcard/.test(n)), 'wildcard is said');
  c('10.1.2.0 255.255.255.255', '10.1.2.0', 32, 'mask');
  c('10.1.2.0 0.0.0.0', '10.1.2.0', 0, 'mask');
  c('IP: 10.0.0.7/8', '10.0.0.7', 8);
  c('inet 10.0.0.7/8', '10.0.0.7', 8);
  c('"10.0.0.7/8",', '10.0.0.7', 8);
  c('１９２．１６８．０．１／２４', '192.168.0.1', 24);              // full-width, as a Japanese keyboard types it
  c('192.168.0.1⁄ 24', '192.168.0.1', 24);
  c('192.168.0.1 / 24', '192.168.0.1', 24);
  const d = c('192.168.0.1', '192.168.0.1', 24, 'default'); check(d.prefix === 24, 'bare v4 shows /24');
  c('2001:db8::1', '2001:db8::1', 64, 'default');
  c('2001:DB8:0:0:0:0:0:1/48', '2001:db8::1', 48);
  c('[2001:db8::1]/64', '2001:db8::1', 64);
  const z = c('fe80::1%eth0/64', 'fe80::1', 64); check(z.notes.some(n => /eth0/.test(n)), 'zone id is said');
  c('::ffff:192.0.2.1/128', '::ffff:192.0.2.1', 128);
  c('64:ff9b::192.0.2.33/96', '64:ff9b::c000:221', 96);
  c('::/0', '::', 0);
  c('0.0.0.0/0', '0.0.0.0', 0);
  const lz = c('192.168.001.010/24', '192.168.1.10', 24); check(lz.notes.some(n => /octal/.test(n)), 'leading zeros are said');
  c('10.0.0.1/024', '10.0.0.1', 24);
  // an address inside other text
  c(`Ethernet adapter Ethernet:\n   IPv4 Address. . . . . . . . . . . : 10.20.30.130\n   Subnet Mask . . . . . . . . . . . : 255.255.255.192\n   Default Gateway . . . . . . . . . : 10.20.30.129`, '10.20.30.130', 26, 'text');
  check(S.parse(`IPv4 Address: 10.20.30.130\nSubnet Mask: 255.255.255.192\nDefault Gateway . . : 10.20.30.129`).notes.some(n => /Gateway 10\.20\.30\.129 is in this block/.test(n)), 'gateway in the block is said');
  { const r = S.solve(`IPv4 Address: 10.20.30.130\nSubnet Mask: 255.255.255.192\nDefault Gateway . . : 10.20.30.129`);
    eq([r.free, r.taken.map(t => [S.fmt4(t.addr), t.what])], [60n, [['10.20.30.129', 'gateway'], ['10.20.30.130', 'this device']]], 'free hosts leave out the gateway and this device'); }
  eq(S.solve('192.168.1.130/26').free, undefined, 'a typed address takes nothing away');
  check(S.parse(`IPv4 Address: 10.20.30.130\nSubnet Mask: 255.255.255.192\nDefault Gateway: 10.20.31.1`).notes.some(n => /outside this block/.test(n)), 'gateway outside the block is said');
  c('inet 192.168.0.23 netmask 0xfffff000 broadcast 192.168.15.255', '192.168.0.23', 20, 'text');   // macOS ifconfig writes the mask in hex
  c('2: eth0    inet 172.17.0.4/16 brd 172.17.255.255 scope global eth0', '172.17.0.4', 16, 'text');
  c('please open 10.1.2.3 mask 255.255.0.0 thanks', '10.1.2.3', 16, 'text');
  c('inet6 fe80::1c2b:3cff:fe4d:5e6f/64 scope link', 'fe80::1c2b:3cff:fe4d:5e6f', 64, 'text');
  // ranges
  const rg = (input, a, b) => { const p = S.parse(input); eq([p.kind, p.kind === 'range' ? S.fmt(p.family, p.start) : null, p.kind === 'range' ? S.fmt(p.family, p.end) : null], ['range', a, b], `range ${J(input)}`); return p; };
  rg('10.0.0.5-10.0.0.20', '10.0.0.5', '10.0.0.20');
  rg('10.0.0.5 - 10.0.0.20', '10.0.0.5', '10.0.0.20');
  rg('10.0.0.5 – 10.0.0.20', '10.0.0.5', '10.0.0.20');
  rg('10.0.0.5 to 10.0.0.20', '10.0.0.5', '10.0.0.20');
  rg('10.0.0.5..10.0.0.20', '10.0.0.5', '10.0.0.20');
  rg('10.0.0.5-20', '10.0.0.5', '10.0.0.20');
  const sw = rg('10.0.0.20 - 10.0.0.5', '10.0.0.5', '10.0.0.20'); check(sw.notes.some(n => /swapped/.test(n)), 'swapped range is said');
  rg('2001:db8::1 - 2001:db8::ff', '2001:db8::1', '2001:db8::ff');
  eq(S.solve('10.0.0.5-10.0.0.20').blocks.map(b => S.fmt4(b.network) + '/' + b.prefix), ['10.0.0.5/32', '10.0.0.6/31', '10.0.0.8/29', '10.0.0.16/30', '10.0.0.20/32'], 'range blocks');
  eq(S.solve('0.0.0.0 - 255.255.255.255').blocks.length, 1, 'whole space is one block');
  // still typing: not an error
  for (const t of ['1', '19', '192.', '192.168', '192.168.1.', '192.168.1.1/', '2001:', '2001:db8:', 'fe80::1/', '10.0.0.1 -', '10.0.0.1 255.255.'])
    eq(S.parse(t).kind, 'partial', `still typing ${J(t)}`);
  // wrong: an error that says what would be accepted
  const bad = (t, re) => { const p = S.parse(t); check(p.kind === 'error' && re.test(p.message), `error ${J(t)}`, J(p)); };
  bad('192.168.1.300/24', /0 to 255/);
  bad('192.168.1.1/33', /\/0 to \/32/);
  bad('2001:db8::/129', /\/0 to \/128/);
  bad('192.168.1.1 255.255.0.255', /ones then zeros/);
  bad('1.2.3.4.5', /four numbers/);
  bad('2001:db8::1::2', /only once/);
  bad('2001:db8:1:2:3:4:5:6:7', /8 groups/);
  bad('2001:db8::12345', /4 hex digits/);
  bad('google.com', /host name/);
  bad('hello', /not an IP address/);
  bad('10.0.0.1 - 2001:db8::1', /same kind/);
  bad('10.0.0.1/abc', /not a prefix/);
  bad('/24', /before the slash/);
  bad('10.0.0.1 10.0.0.2 10.0.0.3', /one address/);
  bad('192.168.1.1/-1', /not a prefix/);
  eq(S.parse('').kind, 'empty', 'empty'); eq(S.parse('   \n ').kind, 'empty', 'whitespace');
  // huge input does not hang
  const t0 = Date.now(); const big = S.parse('1'.repeat(200000)); check(big.kind === 'error' && Date.now() - t0 < 200, 'a 200 KB paste is refused fast');
  const t1 = Date.now(); S.parse(('10.0.0.1 ').repeat(20000)); check(Date.now() - t1 < 300, '20,000 addresses pasted is refused fast');
}

if (suites.includes('format')) {
  section('format (RFC 5952)');
  const f = (i, want) => eq(S.fmt6(A(i)), want, `fmt6 ${i}`);
  f('2001:0db8:0000:0000:0000:0000:0000:0001', '2001:db8::1');          // 4.1 leading zeros, 4.2.1 shorten as much as possible
  f('2001:db8:0:0:0:0:2:1', '2001:db8::2:1');
  f('2001:db8:0:1:1:1:1:1', '2001:db8:0:1:1:1:1:1');                     // 4.2.2 a single 0 group is not ::
  f('2001:0:0:1:0:0:0:1', '2001:0:0:1::1');                               // 4.2.3 the longest run
  f('2001:db8:0:0:1:0:0:1', '2001:db8::1:0:0:1');                         // 4.2.3 the first of equal runs
  f('2001:DB8::ABCD', '2001:db8::abcd');                                  // 4.3 lowercase
  f('0:0:0:0:0:0:0:0', '::'); f('0:0:0:0:0:0:0:1', '::1'); f('1:0:0:0:0:0:0:0', '1::');
  f('::ffff:c000:280', '::ffff:192.0.2.128');                             // 5: mapped addresses dotted
  eq(S.expand6(A('::1')), '0000:0000:0000:0000:0000:0000:0000:0001', 'expand ::1');
  eq(S.fmt4(A('1.2.3.4')), '1.2.3.4', 'v4 round trip');
}

if (suites.includes('edges')) {
  section('edges');
  const x = t => S.solve(t);
  let r = x('10.0.0.0/31'); eq([S.fmt4(r.first), S.fmt4(r.last), r.usable, r.broadcast], ['10.0.0.0', '10.0.0.1', 2n, null], '/31 point-to-point');
  r = x('10.0.0.7/32'); eq([S.fmt4(r.first), S.fmt4(r.last), r.usable, r.total], ['10.0.0.7', '10.0.0.7', 1n, 1n], '/32 single host');
  r = x('10.0.0.0/30'); eq([S.fmt4(r.first), S.fmt4(r.last), r.usable, S.fmt4(r.broadcast)], ['10.0.0.1', '10.0.0.2', 2n, '10.0.0.3'], '/30');
  r = x('0.0.0.0/0'); eq([S.fmt4(r.first), S.fmt4(r.last), r.usable, r.total], ['0.0.0.1', '255.255.255.254', 4294967294n, 4294967296n], '/0');
  r = x('255.255.255.255/32'); eq(S.fmt4(r.network), '255.255.255.255', 'top v4');
  r = x('::/0'); eq([S.fmt6(r.first), S.fmt6(r.last), r.total], ['::', 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', 1n << 128n], 'v6 /0');
  r = x('2001:db8::/127'); eq([S.fmt6(r.first), S.fmt6(r.last), r.total], ['2001:db8::', '2001:db8::1', 2n], '/127 (RFC 6164)');
  r = x('2001:db8::5/128'); eq([S.fmt6(r.first), r.total], ['2001:db8::5', 1n], '/128');
  r = x('192.168.1.130/26'); eq([r.hostBitsSet, S.fmt4(r.network)], [true, '192.168.1.128'], 'host bits set');
  r = x('192.168.1.128/26'); eq(r.hostBitsSet, false, 'network given');
  eq(S.subnetCount(8, 30), 4194304n, '/8 into /30');
  eq(S.fmt4(S.subnetAt(4, A('10.0.0.0'), 30, 4194303n)), '10.255.255.252', 'last /30 of 10/8');
  eq(S.fmt6(S.subnetAt(6, A('2001:db8::'), 64, (1n << 32n) - 1n)), '2001:db8:ffff:ffff::', 'last /64 of a /32');
  eq(S.maskToPrefix(A('255.255.255.0')), 24, 'mask /24'); eq(S.maskToPrefix(A('255.0.255.0')), -1, 'non-contiguous mask');
  for (let p = 0; p <= 32; p++) eq(S.maskToPrefix(S.maskOf(4, p)), p, 'mask round trip /' + p);
  eq(S.classOf4(A('10.0.0.1')), 'A', 'class A'); eq(S.classOf4(A('172.16.0.1')), 'B', 'class B'); eq(S.classOf4(A('192.168.0.1')), 'C', 'class C');
}

if (suites.includes('types')) {
  section('types');
  const t = (input, re) => { const r = S.solve(input); check(re.test(r.type.label), `type ${input}`, r.type.label); };
  t('192.168.1.0/24', /^Private \(RFC 1918\)/); t('10.0.0.0/8', /RFC 1918/); t('172.31.255.255/32', /RFC 1918/);
  t('172.32.0.0/16', /^Public$/); t('8.8.8.8/32', /^Public$/); t('100.64.0.0/10', /carrier-grade/);
  t('100.128.0.0/16', /^Public$/); t('127.0.0.1/8', /Loopback/); t('169.254.10.1/16', /Link-local/);
  t('192.0.2.0/24', /TEST-NET-1/); t('198.51.100.7/32', /TEST-NET-2/); t('203.0.113.0/25', /TEST-NET-3/);
  t('224.0.0.1/32', /Multicast/); t('240.0.0.0/4', /Reserved/); t('255.255.255.255/32', /Limited broadcast/);
  t('198.18.0.0/15', /Benchmarking/); t('172.0.0.0/8', /^Mixed/); t('0.0.0.0/0', /^Mixed/);
  t('2001:db8::/32', /Documentation/); t('2001:db8:1::/48', /Documentation/); t('fd12:3456:789a::/48', /Unique local/);
  t('fe80::1/64', /Link-local/); t('ff02::1/128', /Multicast/); t('2a00:1450::/32', /^Global unicast, public$/);
  t('::1/128', /Loopback/); t('2001::/16', /includes special/); t('6000::/3', /not allocated/); t('4000::/3', /^Mixed/);
  t('3fff::/20', /RFC 9637/); t('2001::/32', /Teredo/);
}

if (suites.includes('text')) {
  section('text');
  eq(S.countText(62n).exact, '62', 'count'); eq(S.countText(4294967296n), {exact: '4,294,967,296', pow: '2^32'}, 'count 2^32');
  eq(S.countText(1n << 64n).pow, '2^64', 'count 2^64'); eq(S.countText(1000n).pow, null, 'no power for small');
  eq(S.short(18446744073709551616n), '18.4 quintillion', 'short 2^64');
  eq(S.short(4294967296n), '4.29 billion', 'short 2^32'); eq(S.short(999999n), '999,999', 'short small');
  eq(S.short(1n << 128n), '340 undecillion', 'short 2^128');
  eq(S.ptr(4, A('192.0.2.5')), '5.2.0.192.in-addr.arpa', 'ptr v4');
  eq(S.ptr(6, A('2001:db8::567:89ab')), 'b.a.9.8.7.6.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa', 'ptr v6 (RFC 3596 example)');
  eq(S.reverseZone(4, A('192.168.1.0'), 24), {zone: '1.168.192.in-addr.arpa', exact: true}, 'zone /24');
  eq(S.reverseZone(4, A('192.168.1.128'), 26), {zone: '1.168.192.in-addr.arpa', exact: false}, 'zone /26 (RFC 2317 territory)');
  eq(S.reverseZone(6, A('2001:db8::'), 32), {zone: '8.b.d.0.1.0.0.2.ip6.arpa', exact: true}, 'zone v6 /32');
  const rep = S.report(S.solve('192.168.1.130/26'));
  check(/Network\s+192\.168\.1\.128\/26/.test(rep) && /Usable hosts 62/.test(rep) && /Broadcast\s+192\.168\.1\.191/.test(rep), 'report', rep);
  check(/10\.0\.0\.8\/29/.test(S.report(S.solve('10.0.0.5-10.0.0.20'))), 'range report');
}

if (suites.includes('page')) {
  section('page');
  let chromium = null;
  try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (e) { /* not installed */ }
  let up = false;
  try { up = (await fetch(URL_BASE)).ok; } catch (e) { /* no server */ }
  if (!chromium || !up) console.log(`  skipped: ${!chromium ? 'Playwright not found (npm i --no-save playwright)' : 'no server at ' + URL_BASE + ' (npx http-server -p 8099)'}`);
  else await (await import('./subnet_calculator.page.mjs')).default({chromium, URL_BASE, check, eq});
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
