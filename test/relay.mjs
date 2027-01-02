#!/usr/bin/env node
// npm run test:relay — the Worker that hands out keys to the relay (util/relay/worker.js), without a network, in a second.
// Promises: it answers this site alone, only so often, only to POST; the page gets a key that runs out and never the secret; few and known ways in;
// whatever goes wrong at Cloudflare is an error and no crash; its logs, which would hold the IP address, are off. That the page uses the key, and that
// phones find each other by it, is for test/scribble_inn_net.mjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const file = f => readFileSync(new URL('../util/relay/' + f, import.meta.url), 'utf8'), config = file('wrangler.toml');
const {default: worker} = await import('data:text/javascript;base64,' + Buffer.from(file('worker.js')).toString('base64'));
const hours = +config.match(/HOURS = (\d+)/)[1], page = readFileSync(new URL('../games/scribble_inn.html', import.meta.url), 'utf8');
assert.match(config, /\[observability\]\s*enabled = false/);
assert.equal(page.match(/RELAY='https:\/\/(\w+)\./)[1], config.match(/^name = "(\w+)"/m)[1], 'the page asks another Worker');
assert.ok(+page.match(/keyAt=Date\.now\(\)\+(\d+)\*3600000/)[1] < hours, 'the page asks for a new key after the old one has run out');

// As Cloudflare documents it: https://developers.cloudflare.com/realtime/turn/generate-credentials/
const c = 'turn.cloudflare.com', answer = {iceServers: [{urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:443']},
    {urls: [`turn:${c}:3478?transport=udp`, `turn:${c}:3478?transport=tcp`, `turns:${c}:5349?transport=tcp`, `turn:${c}:443?transport=udp`, `turn:${c}:80?transport=tcp`, `turns:${c}:443?transport=tcp`], username: 'u', credential: 'p'}]};
let asked = [], left = 2, reply = () => Response.json(answer, {status: 201});
globalThis.fetch = async (url, o) => { asked.push([url, o]); return reply(); };
const env = {TURN_KEY_ID: 'id', TURN_KEY_API_TOKEN: 'secret', HOURS: hours, VISITOR: {limit: async () => ({success: left-- > 0})}};
const ask = (origin = 'https://www.gptgames.dev', method = 'POST') => worker.fetch(new Request('https://relay.test/', {method, headers: origin ? {origin} : {}}), env);

for (const origin of ['https://evil.test', 'https://www.gptgames.dev.evil.test', '']) { const r = await ask(origin); assert.equal(r.status, 403); assert.equal(r.headers.get('access-control-allow-origin'), null); }
assert.equal((await ask(undefined, 'GET')).status, 405);
assert.equal(asked.length, 0);
const good = await ask(), got = await good.json();
assert.equal(good.status, 200); assert.equal(good.headers.get('access-control-allow-origin'), 'https://www.gptgames.dev'); assert.equal(good.headers.get('cache-control'), 'no-store');
assert.deepEqual(got, {iceServers: [{urls: ['stun:stun.cloudflare.com:3478']}, {urls: [`turn:${c}:3478?transport=udp`, `turn:${c}:80?transport=tcp`, `turns:${c}:443?transport=tcp`], username: 'u', credential: 'p'}]});
assert.ok(!JSON.stringify(got).includes('secret'));
assert.deepEqual([asked[0][0].includes('/keys/id/'), asked[0][1].headers.authorization, JSON.parse(asked[0][1].body)], [true, 'Bearer secret', {ttl: hours * 3600}]);
assert.equal((await ask('https://gptgames.dev')).status, 200);
assert.equal((await ask()).status, 429); assert.equal(asked.length, 2);
for (const bad of [() => new Response('no', {status: 401}), () => new Response('<html>'), () => Response.json({}), () => { throw Error('down'); }]) { left = 1; reply = bad; assert.equal((await ask()).status, 502); }
console.log('relay ok');
