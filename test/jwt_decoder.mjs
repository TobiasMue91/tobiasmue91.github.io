#!/usr/bin/env node
// Test suite for tools/jwt_decoder.html (JWT Decoder).
//
// Runs the page's DOM-free <script id="core"> in Node, then the page in Chromium at phone size (its own server).
// The promises: a token is found in whatever it is pasted with; its JSON is shown as written (long numbers, order);
// "expired" follows RFC 7519 to the second; a signature is called matching only when it is (the vectors of RFC 7515,
// 7520 and 8037, and tokens signed by Node's own crypto with every algorithm and key format); and nothing typed
// leaves the browser or lands in the address.
//
//   node test/jwt_decoder.mjs              # everything, about 10 s
//   node test/jwt_decoder.mjs find verify  # named suites; only `page` needs Playwright's Chromium
//
// Suites: json, find, contract, life, keys, verify, words, page.

import {readFileSync} from 'fs';
import {createServer} from 'http';
import {createRequire} from 'module';
import {fileURLToPath} from 'url';
import {dirname, join, extname} from 'path';
import crypto from 'crypto';
import vm from 'vm';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..');
const HTML = readFileSync(join(ROOT, 'tools/jwt_decoder.html'), 'utf8');
const JWT = vm.runInThisContext(HTML.match(/<script id="core">([\s\S]*?)<\/script>/)[1] + '\nJWT');
const VECTORS = JSON.parse(readFileSync(join(HERE, 'jwt_decoder.vectors.json'), 'utf8'));

let passes = 0, failures = 0;
const check = (ok, what, detail) => { if (ok) passes++; else { failures++; console.log(`  FAIL  ${what}${detail !== undefined ? '\n          ' + detail : ''}`); } };
const eq = (got, want, what) => check(JSON.stringify(got) === JSON.stringify(want), what, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const b64 = x => Buffer.from(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)).toString('base64url');
const H = b64({alg: 'HS256', typ: 'JWT'}), P = b64({sub: '1234567890', name: 'John Doe', iat: 1516239022}), S = 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
const SAMPLE = `${H}.${P}.${S}`; // the jwt.io token, secret your-256-bit-secret
const hs = (payload, secret = 's', header = {alg: 'HS256'}) => { const d = b64(header) + '.' + b64(payload); return d + '.' + crypto.createHmac('sha' + header.alg.slice(2), secret).update(d).digest('base64url'); };
const one = text => { const f = JWT.find(text); return f.length === 1 ? f[0] : undefined; };
const raw = text => JWT.find(text).map(t => t.raw);

const SUITES = {
    json() {
        const same = v => { const s = JSON.stringify(v); eq(JWT.pretty(JWT.parseJSON(s).node), JSON.stringify(v, null, 2), 'pretty ' + s.slice(0, 60)); };
        for (const v of [{}, [], {a: []}, {a: {}}, null, 0, false, '', [1, [2, {b: null}]], {a: 'x"\\\n\t<b>ü😀', 'k"': -1.5e30}, {nested: {deep: [{x: [[]]}]}}]) same(v);
        let seed = 7; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
        const make = d => [() => rnd(1e6) - 5e5, () => 'ü"\\/' + rnd(99), () => !rnd(2), () => null, () => Array.from({length: rnd(4)}, () => make(d + 1)), () => Object.fromEntries(Array.from({length: rnd(5)}, (_, i) => ['k' + i, make(d + 1)]))][d > 4 ? rnd(4) : rnd(6)]();
        for (let i = 0; i < 300; i++) same(make(0));
        eq(JWT.pretty(JWT.parseJSON('{"id":12345678901234567890,"p":1.0,"2":1,"1":2}').node), '{\n  "id": 12345678901234567890,\n  "p": 1.0,\n  "2": 1,\n  "1": 2\n}', 'long numbers and order kept');
        eq(JWT.parseJSON('{"a":1,"a":2}').dup, ['a'], 'repeated name noticed');
        eq(JWT.get(JWT.parseJSON('{"a":1,"a":2}').node, 'a').val, 2, 'the last of two counts, as in JSON.parse');
        check(JWT.pretty(JWT.parseJSON('"\u202eabc\u200b"').node).includes('\\u202e'), 'invisible characters are shown as escapes');
        for (const bad of ['', ' ', '{', '{"a"}', '{"a":1,}', '[1,]', '01', '1 2', '{a:1}', "{'a':1}", '"\n"', 'NaN', '[' .repeat(9999), '-', '"\\x"', '{"a":1}x', '+1', '.5', '1.']) {
            check(JWT.parseJSON(bad).err, 'refused: ' + bad.slice(0, 20)); }
        eq(JWT.parseJSON('{"exp":1700000000,"sub":"ab').node.m.map(e => e.k), ['exp'], 'whole claims of a cut payload are kept');
        eq(JWT.parseJSON('{"iss":"x","exp":17000').node.m.map(e => e.k), ['iss'], 'a number at the cut is not trusted');
    },

    find() {
        const cases = {
            plain: SAMPLE, spaces: `  ${SAMPLE}\n`, bearer: 'Bearer ' + SAMPLE, glued: 'Bearer' + SAMPLE, header: 'Authorization: Bearer ' + SAMPLE, quotes: `"${SAMPLE}"`, comma: `'${SAMPLE}',`,
            curl: `curl -H 'Authorization: Bearer ${SAMPLE}' https://api.example.com/v1/x.json`, json: `{"access_token":"${SAMPLE}","expires_in":3600}`, cookie: `Cookie: a=b; session=${SAMPLE}; theme=dark`,
            url: `https://app.example/#id_token=${SAMPLE}&state=eyfoo.bar.baz`, encoded: `%22access_token%22%3A%22${SAMPLE}%22`, log: `2026-01-02 keyboard.event.fired token=${SAMPLE} ok`, sentence: `The token is ${SAMPLE}. Why?`,
            wrapped: SAMPLE.replace(/(.{40})/g, '$1\n'), indented: SAMPLE.replace(/(.{64})/g, '$1\r\n    '), mail: '> ' + SAMPLE.replace(/(.{50})/g, '$1\n> '), shell: 'TOKEN=' + SAMPLE.replace(/(.{50})/g, '$1\\\n'), dots: `${H}\n.\n${P}\n.\n${S}`,
            wrappedInText: `Authorization: Bearer ${SAMPLE.replace(/(.{60})/g, '$1\n')}\nAccept: text/html`, tabs: `${H}. \t${P}\n.${S.slice(0, 9)} ${S.slice(9)}`};
        for (const [name, text] of Object.entries(cases)) eq(raw(text), [SAMPLE], 'found: ' + name);
        const other = hs({sub: 'other'});
        eq(JWT.find(`{"access_token":"${SAMPLE}","id_token": "${other}"}`).map(t => [t.name, t.raw]), [['access_token', SAMPLE], ['id_token', other]], 'two tokens with their names');
        eq(raw(`${SAMPLE}\n${other}`), [SAMPLE, other], 'two tokens, one per line');
        eq(raw(`${SAMPLE} ${SAMPLE}`), [SAMPLE], 'the same token twice counts once');
        for (const [name, text] of Object.entries(cases)) { const t = one(text); eq(t.spans.map(([a, b]) => text.slice(a, b)).join(''), SAMPLE, 'marked stretch: ' + name); }
        for (const junk of ['', ' ', 'hello world', 'foo.bar.baz', '!!!.@@@.###', 'keyboard.eyebrow.eyelash', '...', 'a.b.c', 'ghp_16C7e42F292c6912E7710c838347Ae178B4a', '{"a":1}', '😀.😀.😀']) eq(raw(junk), [], 'no token: ' + junk);
        const cut = one(SAMPLE.slice(0, 70) + '...'); check(cut.cut && cut.payload.partial.m[0].k === 'sub', 'cut off with dots: whole claims are read');
        check(one(SAMPLE.slice(0, 70) + '…').cut, 'cut off with an ellipsis');
        check(one(SAMPLE.slice(0, 20) + '...' + S.slice(-6)), 'shortened in the middle');
        const lone = one(P); check(lone.lone && !lone.header && JWT.val(lone.payload.node, 'name') === 'John Doe', 'a payload alone');
        const lost = one(SAMPLE.slice(1)); check(lost.header.err && lost.payload.node, 'first letter lost: the payload still reads');
        eq(one(SAMPLE + '.more').extra, 'more', 'text after the third part'); eq(one(SAMPLE + '.more').raw, SAMPLE, '... is left out');
        let t0 = Date.now();
        JWT.find('eyJhbGciOi '.repeat(1e5)); JWT.find('ey'.repeat(1e6)); JWT.find('ey-'.repeat(5e5)); JWT.find('eyJhbGciOiJIUzI1NiJ9.x '.repeat(3e4)); JWT.find(('lorem ipsum ' + 'x'.repeat(60) + '\n').repeat(4e4) + SAMPLE);
        check(Date.now() - t0 < 8000, 'megabytes of near misses do not hang', Date.now() - t0 + ' ms');
        const big = hs({list: Array.from({length: 1e5}, (_, i) => 'item ' + i)}); t0 = Date.now();
        eq(one('Bearer ' + big).payload.node.m[0].v.m.length, 1e5, 'a token of a megabyte'); check(Date.now() - t0 < 2000, '... in time', Date.now() - t0 + ' ms');
    },

    // what the page before the remake gave for these inputs; a comment where this one differs on purpose
    contract() {
        eq(JWT.copyAll(one(SAMPLE)), JSON.stringify({header: {alg: 'HS256', typ: 'JWT'}, payload: {sub: '1234567890', name: 'John Doe', iat: 1516239022}, signature: S}, null, 2), 'copy all');
        eq(JSON.parse(JWT.copyAll(one(`${H}.${P}`))).signature, null, 'two parts: signature null');
        eq(JSON.parse(JWT.copyAll(one(`${H}.${P}.`))).signature, '', 'trailing dot: signature empty');
        eq(JSON.parse(JWT.copyAll(one(`${H}.bm90IGpzb24.abc`))), {header: {alg: 'HS256', typ: 'JWT'}, payload: null, signature: 'abc'}, 'payload that is not JSON');
        const badHead = one(`bm9wZQ.${P}.abc`); check(badHead.header.err === 'json' && badHead.payload.node, 'header that is not JSON');
        eq(JSON.parse(JWT.pretty(one('eyJhbGciOiJIUzI1NiJ9.eyJhIjoiPz8/Pj4+fn4ifQ==.a+/b').payload.node)), {a: '???>>>~~'}, 'plain Base64 with padding');
        eq(JWT.val(one(H + '.eyJzdWIiOiIxIiwibmFtZSI6Ik3DvGxsZXIg8J-YgCJ9.VNRG8qJrcfCzewCBXjDMTVw6sFVGQL9lb-DF1g73w_Q').payload.node, 'name'), 'Müller 😀', 'UTF-8');
        const none = one('eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ4In0.'); eq([JWT.family(none.alg), none.signature], ['none', ''], 'alg none');
        for (const n of ['None', 'NONE', 'nOnE']) eq(JWT.family(n), 'none', n + ' is none too'); // the old page warned about "none" only
        eq(one(b64({alg: 5}) + '.' + P + '.abc').alg, undefined, 'alg that is not text'); // the old page threw
        const jwe = one('eyJhbGciOiJSU0EtT0FFUCIsImVuYyI6IkEyNTZHQ00ifQ.OKOawDo13gRp2ojaHV7LFpZcgV7T6DVZKTyKOMTYUmKoTCVJRgckCL9kiMT03JGe.48V1_ALb6US04U3b.5eym8TW_c8SuK0ltJ3rpYIzOeDQz7TALvtu6UG9oMo4vpzs9tX_EFShS8iB7j6ji.XFBoMYUZodetZdvTiFvSkQ');
        check(jwe.encrypted && jwe.parts.length === 5 && JWT.val(jwe.header.node, 'enc') === 'A256GCM', 'JWE header is shown'); // the old page gave an error
        for (const p of [null, 0, false, '', [1, 2], 'text']) check(one(H + '.' + b64(JSON.stringify(p)) + '.abc').payload.node, 'payload ' + JSON.stringify(p)); // null, 0, false showed nothing
    },

    life() {
        const at = (payload, now) => JWT.life(one(hs(payload)).payload, now).state;
        eq([at({exp: 1000}, 999.9), at({exp: 1000}, 1000), at({exp: 1000}, 1001)], ['live', 'expired', 'expired'], 'expired on the second of exp (RFC 7519 4.1.4)');
        eq([at({nbf: 1000}, 999.9), at({nbf: 1000}, 1000)], ['early', 'forever'], 'valid from the second of nbf (4.1.5)');
        eq(at({nbf: 1000, exp: 2000}, 1500), 'live', 'between nbf and exp'); eq(at({nbf: 3000, exp: 2000}, 2500), 'expired', 'never valid counts as expired');
        eq([at({exp: 1000.5}, 1000.4), at({exp: 1000.5}, 1000.5)], ['live', 'expired'], 'fractions are allowed');
        eq([at({exp: 0}, 5), at({exp: -5}, 5)], ['expired', 'expired'], 'zero and negative');
        eq([at({}, 5), at({exp: null}, 5), at({exp: '1700000000'}, 5), at({exp: true}, 5), at({exp: [1]}, 5)], ['forever', 'badexp', 'badexp', 'badexp', 'badexp'], 'no exp, and exp that is no number');
        eq([at({exp: 1700000000000}, 5), JWT.life(one(hs({exp: 1700000000000})).payload, 5).guess], ['msexp', 1700000000], 'milliseconds are called by name');
        eq(at([1], 5), 'unknown', 'a payload without claims');
        // dates: independently known instants
        const c = (t, z) => { const x = JWT.clock(t, z); return `${x.date} ${x.time} ${x.zone} | ${x.utc}`; };
        eq(c(1516239022, 'UTC'), 'Thu 18 Jan 2018 01:30:22 UTC | 2018-01-18 01:30:22 UTC', 'the jwt.io iat');
        eq(c(1700000000, 'Europe/Berlin'), 'Tue 14 Nov 2023 23:13:20 CET | 2023-11-14 22:13:20 UTC', 'Berlin winter');
        eq(c(1709164800, 'Asia/Kolkata').slice(0, 24), 'Thu 29 Feb 2024 05:30:00', 'leap day, half-hour zone');
        eq([c(1774745999, 'Europe/Berlin').slice(0, 28), c(1774746000, 'Europe/Berlin').slice(0, 29)], ['Sun 29 Mar 2026 01:59:59 CET', 'Sun 29 Mar 2026 03:00:00 CEST'], 'the hour that summer time skips');
        eq(c(0, 'UTC').slice(0, 23), 'Thu 1 Jan 1970 00:00:00', 'midnight is 00, not 24');
        eq(JWT.clock(1e14), null, 'out of range');
        eq([0, 59, 60, 61, 3599, 3600, 3661, 86400, 90000, 86400 * 14, 86400 * 730, 86400 * 3000].map(s => JWT.span(s)), ['0 s', '59 s', '1 min', '1 min 1 s', '59 min', '1 h', '1 h 1 min', '1 day', '1 day 1 h', '14 days', '730 days', '8 years'], 'spans');
        eq([JWT.ago(100, 100.9), JWT.ago(100, 101), JWT.ago(200, 100)], ['now', '1 s ago', 'in 1 min 40 s'], 'ago');
    },

    keys() {
        const kind = k => { const r = JWT.readKeys(k); return r.error ? 'error' : r.keys.map(x => x.kind).join(); };
        const rsa = crypto.generateKeyPairSync('rsa', {modulusLength: 2048}), pem = rsa.publicKey.export({type: 'spki', format: 'pem'}), pkcs1 = rsa.publicKey.export({type: 'pkcs1', format: 'pem'}), jwk = {...rsa.publicKey.export({format: 'jwk'}), kid: 'a'};
        const bare = pem.replace(/-----.*-----|\s/g, '');
        for (const [n, k] of Object.entries({pem, pkcs1, jwk: JSON.stringify(jwk), jwks: JSON.stringify({keys: [jwk]}), array: JSON.stringify([jwk]), bare, 'escaped line breaks': JSON.stringify(pem), crlf: pem.replace(/\n/g, '\r\n'), indented: pem.replace(/^/gm, '   '), 'kid to PEM': JSON.stringify({a: pem})})) eq(kind(k), 'RSA', 'RSA from ' + n);
        for (const [c, k] of [['prime256v1', 'P-256'], ['secp384r1', 'P-384'], ['secp521r1', 'P-521'], ['secp256k1', 'secp256k1']]) eq(kind(crypto.generateKeyPairSync('ec', {namedCurve: c}).publicKey.export({type: 'spki', format: 'pem'})), k, k);
        eq(kind(VECTORS.find(v => v.pem).pem), 'P-256', 'certificate');
        check(/private key/.test(JWT.readKeys(rsa.privateKey.export({type: 'pkcs8', format: 'pem'})).error), 'a private key is turned away with the way out');
        check(/Open https:\/\/x\/keys/.test(JWT.readKeys('{"issuer":"https://x","jwks_uri":"https://x/keys"}').error), 'OpenID configuration instead of keys');
        for (const bad of ['x', '{', '{}', 'null', '[]', '[null]', pem.slice(0, 200), pem.slice(0, 200) + '\n-----END PUBLIC KEY-----', 'ssh-rsa AAAA', '-----BEGIN PUBLIC KEY-----\n!!!\n-----END PUBLIC KEY-----', 'A'.repeat(400), '{"kty":5}x']) eq(kind(bad), 'error', 'refused: ' + bad.slice(0, 30));
    },

    async verify() {
        const state = async (t, k) => (await JWT.verify(one(t), k)).state;
        const flip = t => { const q = t.split('.'), s = Buffer.from(q[2], 'base64url'); s[5] ^= 1; return q[0] + '.' + q[1] + '.' + s.toString('base64url'); };
        for (const v of VECTORS) { const k = v.pem || JSON.stringify(v.key); eq(await state(v.token, k), 'match', v.name); eq(await state(flip(v.token), k), 'nomatch', v.name + ', signature changed'); }
        eq(await state(SAMPLE, 'your-256-bit-secret'), 'match', 'jwt.io sample'); eq(await state(SAMPLE, 'your-256-bit-secreT'), 'nomatch', 'jwt.io sample, wrong secret');
        eq(await state(`${H}.${b64({sub: '1234567890', name: 'Jane Doe', iat: 1516239022})}.${S}`, 'your-256-bit-secret'), 'nomatch', 'payload changed');
        // secrets in the shapes people have them
        const bytes = crypto.randomBytes(32), t = hs({a: 1}, bytes);
        for (const [n, k] of [['Base64', bytes.toString('base64')], ['Base64url', bytes.toString('base64url')], ['hex', bytes.toString('hex')], ['JWK', JSON.stringify({kty: 'oct', k: bytes.toString('base64url')})]]) { const r = await JWT.verify(one(t), k); eq(r.state, 'match', 'secret as ' + n); check(/once decoded|in the JWK/.test(r.detail), '... and says so'); }
        eq(await state(hs({a: 1}, ' pad '), ' pad '), 'match', 'spaces that belong to the secret'); eq(await state(hs({a: 1}, 'pad'), ' pad\n'), 'match', 'spaces that do not');
        for (const line of ['JWT_SECRET=pad', 'JWT_SECRET="pad"', 'secret: pad']) eq(await state(hs({a: 1}, 'pad'), line), 'match', 'a line of a settings file: ' + line);
        eq(await state(hs({a: 1}, 'pässwörd😀'), 'pässwörd😀'), 'match', 'secret in UTF-8'); eq(await state(hs({a: 1}, 'file\n'), 'file'), 'match', 'line break in the server’s file');
        check(/8 bits/.test((await JWT.verify(one(hs({a: 1}, 'x')), 'x')).weak), 'a short secret is pointed out');
        // every algorithm against Node's crypto, right key and wrong key
        const pair = {RS: () => crypto.generateKeyPairSync('rsa', {modulusLength: 2048}), ES256: () => crypto.generateKeyPairSync('ec', {namedCurve: 'P-256'}), ES384: () => crypto.generateKeyPairSync('ec', {namedCurve: 'P-384'}), ES512: () => crypto.generateKeyPairSync('ec', {namedCurve: 'P-521'}), EdDSA: () => crypto.generateKeyPairSync('ed25519')};
        const pairs = Object.fromEntries(Object.entries(pair).map(([k, f]) => [k, [f(), f()]]));
        const pub = k => k.publicKey.export({type: 'spki', format: 'pem'}), sign = (alg, k, kid) => {
            const d = b64({alg, kid}) + '.' + b64({sub: 'ü'}), n = +alg.slice(-3), key = k.privateKey, h = alg === 'EdDSA' || alg === 'Ed25519' ? null : 'sha' + n;
            return d + '.' + crypto.sign(h, Buffer.from(d), alg[0] === 'P' ? {key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: n / 8} : alg[1] === 'S' && alg[0] === 'E' ? {key, dsaEncoding: 'ieee-p1363'} : key).toString('base64url'); };
        for (const alg of ['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512', 'EdDSA', 'Ed25519']) {
            const [a, b] = pairs[/^[RP]/.test(alg) ? 'RS' : /^Ed/.test(alg) ? 'EdDSA' : alg], tok = sign(alg, a, 'one'), j = (k, kid) => ({...k.publicKey.export({format: 'jwk'}), kid, alg, use: 'sig'});
            eq([await state(tok, pub(a)), await state(tok, pub(b)), await state(flip(tok), pub(a))], ['match', 'nomatch', 'nomatch'], alg + ': right key, wrong key, changed token');
            eq(await state(tok, JSON.stringify({keys: [j(b, 'two'), j(a, 'one')]})), 'match', alg + ' from a JWKS');
            check(/not among/.test((await JWT.verify(one(tok), JSON.stringify({keys: [j(b, 'two')]}))).detail), alg + ': the JWKS lacks the key');
        }
        for (const h of ['HS384', 'HS512']) eq(await state(hs({a: 1}, 'k', {alg: h}), 'k'), 'match', h);
        const es = pairs.ES256[0], d = b64({alg: 'ES256'}) + '.' + b64({a: 1}), der = d + '.' + crypto.sign('sha256', Buffer.from(d), es.privateKey).toString('base64url');
        check(/DER form/.test((await JWT.verify(one(der), pub(es))).detail), 'a DER signature is explained');
        for (const [a, k] of [[sign('RS256', pairs.RS[0]), pub(es)], [sign('ES384', pairs.ES384[0]), pub(es)], [SAMPLE, pub(es)], [sign('RS256', pairs.RS[0]), 'my-secret'], [sign('RS256', pairs.RS[0]), '{"kty":"oct","k":"AAAA"}']]) eq(await state(a, k), 'keyerror', 'wrong kind of key is not called a mismatch');
        // the classic confusion: HS256 signed with the text of a public key matches as the shared secret it was used as
        eq(await state(hs({a: 1}, pub(es)), pub(es)), 'match', 'public key text used as an HMAC secret');
    },

    words() {
        const says = (t, re, what, now = 2000) => check(JWT.remarks(one(t), now).some(x => re.test(x)), 'remark: ' + what, JWT.remarks(one(t), now).join(' | '));
        eq(JWT.remarks(one(SAMPLE), 2e9), [], 'nothing to remark on a plain token');
        says(H + '.' + b64('{"a":1,"a":2}') + '.x', /more than once/, 'repeated claim'); says(hs({iat: 9e8}), /future/, 'issued in the future'); says(hs({nbf: '5'}), /should be a number/, 'nbf as text'); says(hs({iat: 17e11}), /milliseconds/, 'iat in ms');
        says(hs({nbf: 3000, exp: 2000}), /never valid/, 'nbf after exp'); says(SAMPLE + '.x', /after the third part/, 'fourth part'); says('eyJhbGciOiJIUzI1NiJ9.eyJhIjoiPz8/Pj4+fn4ifQ==.a+/b', /plain Base64/, 'plain Base64');
        says(hs({a: 1}, 's', {alg: 'HS256', crit: ['x']}), /critical/, 'crit'); says(H + '.' + b64(Buffer.concat([Buffer.from('{"a":"'), Buffer.from([0xff]), Buffer.from('"}')])) + '.x', /UTF-8/, 'broken UTF-8');
        for (const [t, re] of [['ghp_16C7e42F292c6912E7710c838347Ae178B4a', /GitHub/], ['{"a":1}', /JSON/], ['v4.public.abc', /PASETO/], ['-----BEGIN PUBLIC KEY-----', /key/], ['PHNhbWxwOlJlc3BvbnNl', /SAML/], ['3f2504e0-4f89-41d3-9a0c-0305e82c3301', /not a JWT/], ['hello', /no JWT/]]) check(re.test(JWT.noToken(t)[0]), 'instead of a token: ' + t.slice(0, 20), JWT.noToken(t)[0]);
        for (const k of ['constructor', '__proto__', 'toString']) eq(JWT.headerNote(k, {t: 'v', val: 'x'}), '', 'no note for ' + k);
    },

    async page() {
        const {chromium} = createRequire(import.meta.url)('playwright');
        const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp'}, seen = [];
        const srv = createServer((q, r) => { seen.push(q.url); const f = join(ROOT, decodeURIComponent(q.url.split('?')[0])); try { const b = readFileSync(f); r.writeHead(200, {'content-type': TYPES[extname(f)] || 'text/plain'}); r.end(b); } catch (e) { r.writeHead(404); r.end(); } });
        await new Promise(r => srv.listen(0, r));
        const URL_ = `http://localhost:${srv.address().port}/tools/jwt_decoder.html`, browser = await chromium.launch();
        const errors = [], outside = [];
        const open = async (url = URL_, before) => {
            const ctx = await browser.newContext({viewport: {width: 375, height: 740}, isMobile: true, hasTouch: true, timezoneId: 'America/New_York', permissions: ['clipboard-read', 'clipboard-write']}), p = await ctx.newPage();
            p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', e => errors.push(String(e)));
            p.on('request', r => { if (!r.url().startsWith(new URL(URL_).origin) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
            if (before) await p.addInitScript(before);
            await p.goto(url); await p.waitForFunction(() => document.getElementById('prow').textContent); return p;
        };
        const text = (p, s) => p.$eval(s, e => e.textContent.trim()), top = (p, s) => p.$eval(s, e => e.getBoundingClientRect().top);
        const clip = p => p.evaluate(() => navigator.clipboard.readText()), until = (p, s, w) => p.waitForFunction(([s, w]) => document.querySelector(s).textContent.includes(w), [s, w], {timeout: 5000}).then(() => check(true), () => check(false, `${s} says "${w}"`));
        try {
            const p = await open();
            check(/^Expires in 4[12] min/.test(await text(p, '#wt')), 'arrival: a live example', await text(p, '#wt')); await until(p, '#st', 'Signature matches');
            check(await top(p, '#prow') < 740, 'the payload starts on the first screen'); eq(await p.inputValue('#tok'), '', 'the example does not have to be cleared');
            await p.fill('#tok', 'Bearer ' + hs({sub: 'me', exp: 1700000000}, 'sesame'));
            await until(p, '#st', 'Signature not checked'); check(/^Expired \d+ (days|years) ago/.test(await text(p, '#wt')), 'expired', await text(p, '#wt'));
            check(/Tue 14 Nov 2023, 17:13:20/.test(await text(p, '#wd')), 'local time', await text(p, '#wd')); check(/2023-11-14 22:13:20 UTC/.test(await text(p, '#prow')), 'UTC beside it');
            await p.click('#keyopen'); await p.fill('#key', 'sesam'); await until(p, '#st', 'Signature does not match'); await p.fill('#tok', hs({sub: 'x', exp: 9e9}, 'other')); await until(p, '#wd', 'The token says'); check(!await p.$('#when.good'), 'no green for a date that nobody has proved'); await p.fill('#tok', hs({sub: 'me', exp: 1700000000}, 'sesame')); await p.fill('#key', 'sesame'); await until(p, '#st', 'Signature matches');
            await p.click('[data-copy=payload]'); eq(await clip(p), '{\n  "sub": "me",\n  "exp": 1700000000\n}', 'copy payload'); await p.click('[data-copy=all]'); eq(Object.keys(JSON.parse(await clip(p))), ['header', 'payload', 'signature'], 'copy all');
            await p.click('[data-copy=link]'); const link = await clip(p); check(/#token=eyJ/.test(link), 'the link carries the token after #');
            check(!/eyJ/.test(p.url()), 'nothing of it in the address'); eq(await p.evaluate(() => JSON.stringify({...localStorage, 'homescreen.v1': undefined})), '{}', 'nothing kept on the device unasked');
            await p.reload(); await p.waitForFunction(() => document.getElementById('prow').textContent); check(/^Expired/.test(await text(p, '#wt')), 'a reload keeps the token'); eq(await p.inputValue('#key'), '', 'but not the secret');
            await p.evaluate(() => scrollTo(0, 0)); const y = await top(p, '#answers'); await p.fill('#tok', 'garbage'); eq(await text(p, '#wt'), 'There is no JWT in this text', 'error'); eq(await top(p, '#answers'), y, 'nothing jumps on an error'); check(!await p.isVisible('#prow'), 'no old result under an error');
            await p.click('#clear'); check(/^Expires in/.test(await text(p, '#wt')), 'cleared: the example is back'); await p.click('#found button'); eq(await p.inputValue('#tok'), 'garbage', 'undo');
            await p.evaluate(t => navigator.clipboard.writeText(t), `{"access_token":"${SAMPLE}","id_token":"${hs({sub: 'second'})}"}`); await p.click('#paste'); await until(p, '#found', '2 tokens'); await p.locator('.pick').nth(1).click(); check(/second/.test(await text(p, '#prow')), 'choosing the second token');
            await p.fill('#tok', H + '.' + b64({x: '<img src=x onerror=alert(1)>', '<b>': 1}) + '.x'); eq(await p.$$eval('main img[src=x], #prow b', e => e.length), 0, 'markup in a token stays text');
            await p.fill('#tok', hs({n: Array.from({length: 40000}, (_, i) => i)})); await until(p, '#prow', 'Show all'); check((await p.$$('.row')).length < 1700, 'a huge payload is drawn in part');
            eq(await p.evaluate(() => document.documentElement.scrollWidth), 375, 'no sideways scrolling');

            const [q, w, m] = await Promise.all([open(URL_ + '?token=' + SAMPLE), open(link.replace(/^[^#]*/, URL_)), open(URL_, () => { if (!localStorage.getItem('jwt-decoder-keep')) localStorage.setItem('jwt-decoder-history', JSON.stringify(['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJvbGQifQ.abc'])); })]);
            check(/John Doe/.test(await text(q, '#prow')), 'old ?token= links work'); check(!/token/.test(q.url()), '... and the address is cleaned'); check(/"me"/.test(await text(w, '#prow')), '#token= links work');
            await m.click('summary'); check(/old/.test(await text(m, '#recent')), 'recent tokens from before are there'); await m.click('#recent button'); check(/"old"/.test(await text(m, '#prow')), '... and open');
            await m.click('#keep'); eq(await m.evaluate(() => localStorage.getItem('jwt-decoder-history')), null, 'switched off, they are gone');
            eq(errors, [], 'no console errors'); eq(outside, [], 'no request to another site'); eq(seen.filter(u => /eyJ/.test(u)).length, 1, 'the server saw a token only in the old ?token= link');
        } finally { await browser.close(); srv.close(); }
    },
};

const picked = process.argv.slice(2);
for (const [name, run] of Object.entries(SUITES)) if (!picked.length || picked.includes(name)) { console.log(`=== ${name} ===`); await run(); }
console.log(failures ? `\n${failures} FAILED, ${passes} passed` : `\nall ${passes} checks passed`);
process.exit(failures ? 1 : 0);
