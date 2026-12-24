/* Keeps the pages somebody opens, so that they open again without a connection.

   The network always comes first: whoever is online gets what the site holds now. A copy is shown only when the network
   fails, answers with a fault of its own, or has not answered for 4 seconds although a copy is here (a train, a lift).
   Everything a page loads from this site and from the hosts in LIBS (fonts, libraries) is copied as it passes; calls to
   an AI, to Firebase and every other host never come through here, nor do video, sound in pieces or a `no-store` request.
     opened     pages and their files, the 700 last fetched
     pictures   the catalogue's screenshots, the 400 last fetched
     kept       what somebody saved on purpose at offline/ (that page fills it): never thrown out, but renewed when it passes
   A page that is not here leads to offline/?for=<its path>, which says so and lists what opens.
   offline.js registers this worker, on the real site only (https): a test or a local server never has one.

   Something wrong with it on people's devices? Browsers look for a new sw.js on every visit. Replace this file with one that
   deletes the caches and calls registration.unregister(), and it is gone. Do not just delete the file.
   Test: npm run test:offline */
const OPENED = 'opened', PICTURES = 'pictures', KEPT = 'kept', START = '/offline/';
const LIBS = /^(fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|cdn\.tailwindcss\.com|code\.jquery\.com)$/;
const PATIENCE = 4000, TOO_BIG = 6e6;

// One name for a page however it was asked for: without its query (a seed, a filter) and with its ending.
function nameOf(url, page) {
    const u = new URL(url);
    u.hash = '';
    if (!page && !/\.html$/.test(u.pathname)) return u.href;
    u.search = '';
    u.pathname = u.pathname.replace(/\/index\.html$/, '/').replace(/(\/[^/.]+)$/, '$1.html');
    return u.href;
}

const ours = u => u.origin === location.origin;
const wanted = u => (ours(u) || LIBS.test(u.hostname) && !u.pathname.startsWith('/gh/')) && !/\.(mp4|webm|zip)$/.test(u.pathname) && u.pathname !== '/sw.js';
const fit = r => r.status === 200 && !r.redirected && +(r.headers.get('content-length') || 0) < TOO_BIG;
// A stylesheet of Google's names what it varies by; the browser that asks here is always the same one.
const copyOf = name => caches.match(name, {ignoreVary: true});

let puts = 0;
async function put(name, response) {
    try {
        const kept = await caches.open(KEPT), path = new URL(name).pathname;
        const into = await kept.match(name, {ignoreVary: true}) ? KEPT : /^\/(screenshots|img\/showcase)\//.test(path) ? PICTURES : OPENED;
        await (await caches.open(into)).put(name, response);
        if (++puts % 25 === 0) for (const [cache, most] of [[OPENED, 700], [PICTURES, 400]]) {
            const c = await caches.open(cache), all = await c.keys();   // the ones put longest ago come first
            await Promise.all(all.slice(0, Math.max(0, all.length - most)).map(k => c.delete(k)));
        }
    } catch (e) { /* no room, or no storage at all: the page itself is not to suffer */ }
}

// Fetches a file for the copies alone. `force-cache`: what the page has just loaded comes out of the browser's own cache.
async function bring(url, cache = 'force-cache') {
    const u = new URL(url), name = nameOf(url, ours(u) && !/\.[a-z0-9]+$/i.test(u.pathname));
    if (!wanted(u)) return;
    try {
        const r = await fetch(url, ours(u) ? {cache} : {cache, mode: 'cors', credentials: 'omit'});
        if (fit(r)) await put(name, r);
    } catch (e) { /* next time */ }
}

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(bring(new URL(START, location.href).href, 'no-cache'));
});

self.addEventListener('activate', event => event.waitUntil((async () => {
    await caches.delete('pwabuilder-page');   // of the site's first worker, 2023
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
    await self.clients.claim();
})()));

// The first page of a visit was loaded before there was a worker: offline.js names it and what it had loaded.
self.addEventListener('message', event => {
    const urls = event.data && event.data.opened;
    if (Array.isArray(urls)) event.waitUntil((async () => { for (const u of urls) await bring(u); })());
});

self.addEventListener('fetch', event => {
    const q = event.request, u = new URL(q.url), page = q.mode === 'navigate';
    if (q.method !== 'GET' || !/^https?:$/.test(u.protocol) || !wanted(u) || page && !ours(u)) return;
    if (q.headers.has('range') || q.cache === 'no-store' || q.cache === 'only-if-cached') return;
    event.respondWith(answer(event, q, u, nameOf(q.url, page)));
});

async function answer(event, q, u, name) {
    let saving;
    const net = (async () => {
        const r = await event.preloadResponse || await fetch(q);
        // A script from another host comes to its page sealed, and so cannot be judged: a second, open copy is fetched for later.
        if (r.type === 'opaque') saving = copyOf(name).then(c => c || bring(q.url));
        else if (fit(r)) saving = put(name, r.clone());
        return r;
    })();
    event.waitUntil(net.then(() => saving).catch(() => {}));

    const first = await Promise.race([net.catch(() => null), new Promise(go => setTimeout(go, PATIENCE))]);
    if (first && first.status < 500) return first;
    const copy = await copyOf(name) || ours(u) && await caches.match(name, {ignoreVary: true, ignoreSearch: true});
    if (copy) return copy;
    try { return first || await net; } catch (e) {
        if (q.mode !== 'navigate' || q.destination !== 'document' || u.pathname === START) return Response.error();
        return Response.redirect(START + '?for=' + encodeURIComponent(u.pathname));
    }
}
