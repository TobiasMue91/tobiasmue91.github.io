#!/usr/bin/env node
// Test suite for readpage.js: the HTML of a page somewhere else, for the HTML Link Extractor and the Web Accessibility Checker.
//
// Promises: the site itself is asked first, then each relay, and the first page that comes back wins; a relay that hangs, refuses, runs out or sends
// nothing costs its own time limit and no more; an address of the visitor's own network or with a password never reaches a relay; the page's own
// "stop" stops at once; both tools load the file and name no relay's address themselves. Runs in Node with a made-up network and clock.
// Whether the relays are alive today is not for a suite: node .claude/skills/free-choice/probes/outside.mjs
//
//   node test/readpage.mjs
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), src = read('readpage.js');
let failures = 0, passes = 0;
const eq = (got, want, what) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) passes++; else { failures++; console.log(`  FAIL  ${what}\n          got  ${g}\n          want ${w}`); } };

// answers: host -> a reply, 'hang' or 'refuse'. Time limits run out as soon as nothing else can happen.
async function ask(address, answers, options = {}) {
    const asked = [], waits = [];
    const ctx = {self: {}, URL, AbortController, DOMException, encodeURIComponent, clearTimeout: id => { waits[id] = null; }, setTimeout: (f, ms) => waits.push({f, ms}) - 1,
        fetch: (u, o) => new Promise((ok, no) => {
            const host = new URL(u).hostname, a = answers[host];
            asked.push(host);
            o.signal.addEventListener('abort', () => no(new DOMException('x', 'AbortError')));
            if (a === 'hang') return setTimeout(() => waits.at(-1)?.f(), 1);
            if (a === undefined || a === 'refuse') return no(new TypeError('Failed to fetch'));
            ok(new Response(typeof a.body === 'string' ? a.body : JSON.stringify(a.body), {status: a.status || 200}));
        })};
    vm.runInNewContext(src, ctx);
    let out;
    try { const r = await ctx.self.readPage(address, options); out = [r.by, r.html]; } catch (e) { out = e.tried ? ['none', e.tried.join('; ')] : [e.name]; }
    return {out, asked, left: waits.filter(Boolean).length};
}
const P = '<p>page</p>', M = 'api.microlink.io', A = 'api.allorigins.win', all = ['x.example', M, A];

let r = await ask('https://x.example/', {'x.example': {body: P}});
eq([r.out, r.asked, r.left], [['', P], ['x.example'], 0], 'a site that lets others read it: nobody else is asked');
r = await ask('https://x.example/', {[M]: {body: {status: 'success', data: {html: P}}}});
eq([r.out, r.asked], [['Microlink', P], ['x.example', M]], 'the first relay');
r = await ask('https://x.example/', {[M]: {status: 429, body: {status: 'fail', code: 'ERATE'}}, [A]: {body: P}});
eq([r.out, r.asked], [['AllOrigins', P], all], 'five pages a day are used up: the next relay');
r = await ask('https://x.example/', {'x.example': 'hang', [M]: 'hang', [A]: 'hang'});
eq([r.out, r.left], [['none', 'the site did not answer in time; Microlink did not answer in time; AllOrigins did not answer in time'], 0], 'all of them hang');
r = await ask('https://x.example/', {'x.example': {status: 404, body: ''}, [M]: {body: {status: 'success', data: {html: ''}}}, [A]: {status: 500, body: ''}});
eq(r.out, ['none', 'the site answered with error 404; Microlink sent an empty page; AllOrigins answered with error 500'], 'says what each answered');
r = await ask('https://x.example/', {[M]: {body: 'not JSON'}, [A]: {body: P}});
eq(r.out, ['AllOrigins', P], 'a relay that sends nonsense');
for (const own of ['http://localhost:3000/', 'http://192.168.1.5/', 'http://10.0.0.1/', 'http://172.20.0.1/', 'http://nas.local/', 'http://intranet/', 'https://me:secret@x.example/', 'http://wiki.corp/', 'http://[::1]/'])
    eq((await ask(own, {[M]: {body: {data: {html: P}}}})).asked.length, 1, own + ' is given to no relay');
for (const out of ['https://172.example/', 'https://10.example/', 'https://localhost.example/']) eq((await ask(out, {})).asked.length, 3, out + ' is a page like any other');
eq((await ask('https://x.example/', {}, {direct: true})).asked, ['x.example'], '{direct: true}: no relay');
const stop = new AbortController(), going = ask('https://x.example/', {'x.example': 'none'}, {signal: stop.signal}); stop.abort();
eq((await going).out, ['AbortError'], 'stopped by the page');

for (const id of ['html_link_extractor', 'web_accessibility_checker']) {
    const s = read(`tools/${id}.html`);
    eq([/<script src="\.\.\/readpage\.js"><\/script>/.test(s), /readPage\(/.test(s), /fetch\(['"`]https?:/.test(s)], [true, true, false], id + ' reads pages through readpage.js only');
    eq(/microlink/i.test(s) && /allorigins/i.test(s), true, id + ' says who sees the address');
}
console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
