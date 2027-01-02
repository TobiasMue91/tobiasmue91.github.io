// The table for test/scribble_inn.mjs: several browser contexts, each a device of its own, that find each other as real ones do.
// The page, PeerJS and WebRTC are real; only PeerJS's introduction service (wss://0.peerjs.com) is played here, so nothing leaves the machine.
// Every byte that reaches a device is written down in window.__wire, to be searched for secrets.
import {readFileSync, existsSync, statSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';
import {tmpdir} from 'node:os';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const SITE = 'https://inn.test/', PAGE = SITE + 'games/scribble_inn.html';
const TYPES = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.json':'application/json', '.webp':'image/webp', '.png':'image/png', '.webmanifest':'application/manifest+json'};

async function peerjs() {
    const own = join(ROOT, 'node_modules/peerjs/dist/peerjs.min.js'), kept = join(tmpdir(), 'peerjs-1.5.5.min.js');
    for (const f of [own, kept]) if (existsSync(f)) return readFileSync(f);
    const body = Buffer.from(await (await fetch('https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js')).arrayBuffer());
    if (createHash('sha384').update(body).digest('base64') !== 'x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu') throw Error('PeerJS could not be fetched; offline, put peerjs@1.5.5 into node_modules (npm i --no-save peerjs@1.5.5)');
    writeFileSync(kept, body);
    return body;
}

// With `own`, a function that gives {executablePath, args} for a name, every device is a browser of its own and the introduction service is not played.
export async function openTable({online = false, own = null} = {}) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const lib = await peerjs(), browser = own ? null : await chromium.launch(), browsers = [browser].filter(Boolean), known = new Map(), errors = [], all = [];
    const introduce = ws => {
        const {id, token} = Object.fromEntries(new URL(ws.url()).searchParams), say = (to, m) => to.send(JSON.stringify(m));
        // Who comes back with the same token gets their name again.
        if (known.has(id) && known.get(id).token !== token) { say(ws, {type:'ID-TAKEN', payload:{msg:'taken'}}); return ws.close(); }
        ws.token = token; known.set(id, ws);
        say(ws, {type:'OPEN'});
        ws.onMessage(d => {
            const m = JSON.parse(d);
            if (m.type === 'HEARTBEAT') return;
            const to = known.get(m.dst);
            if (to) say(to, {...m, src:id}); else say(ws, {type:'EXPIRE', src:m.dst, dst:id});
        });
        ws.onClose(() => { if (known.get(id) === ws) known.delete(id); });
    };
    async function device(name, {width = 390, height = 780, touch = true, dpr = 1, motion = 'reduce', lang = 'en-GB', broken = '', turn = false} = {}) {
        const mine = browser || await chromium.launch(own(name));
        if (!browser) browsers.push(mine);
        let asked = 0;
        const context = await mine.newContext({viewport:{width, height}, hasTouch:touch, isMobile:touch, deviceScaleFactor:dpr, reducedMotion:motion, locale:lang, serviceWorkers:'block', acceptDownloads:true, ignoreHTTPSErrors:!!own});
        await context.grantPermissions(['clipboard-write', 'clipboard-read']).catch(() => {});
        if (!own) await context.routeWebSocket(/0\.peerjs\.com/, introduce);
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.href.startsWith(SITE)) {
                const file = join(ROOT, decodeURIComponent(url.pathname));
                return file.startsWith(ROOT) && existsSync(file) && statSync(file).isFile() ? route.fulfill({contentType:TYPES[extname(file)] || 'application/octet-stream', body:readFileSync(file)}) : route.fulfill({status:404, body:''});
            }
            // With `turn`, the Worker in util/relay/ is played and hands out the key to the lab's relay, with 'late' only when asked again; without, it does not answer.
            if (/^relay\./.test(url.host) && turn && !(turn === 'late' && !asked++)) return route.fulfill({contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body:JSON.stringify({iceServers:[{urls:['turn:turn.inn.test:3478?transport=udp', 'turn:turn.inn.test:3478?transport=tcp'], username:'inn', credential:'inn'}]})});
            if (url.pathname.endsWith('peerjs.min.js')) return route.fulfill({contentType:'text/javascript', headers:{'access-control-allow-origin':'*'}, body:lib});
            return online && /fonts\.(googleapis|gstatic)\.com/.test(url.host) ? route.continue() : route.abort();
        });
        await context.addInitScript(broken => {
            window.__wire = [];
            const listen = ch => ch.addEventListener('message', e => { if (e.data instanceof ArrayBuffer) window.__wire.push(new TextDecoder().decode(e.data)); });
            const Real = window.RTCPeerConnection, make = Real.prototype.createDataChannel;
            Real.prototype.createDataChannel = function (...a) { const ch = make.apply(this, a); listen(ch); return ch; };
            window.RTCPeerConnection = class extends Real { constructor(c, ...a) { super(c, ...a); this.addEventListener('datachannel', e => listen(e.channel)); } };
            if (broken === 'database') IDBFactory.prototype.open = () => { throw new DOMException('no', 'SecurityError'); };
            if (broken === 'full') IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
        }, broken);
        const d = {name, context, page:null};
        d.open = async (query = '') => {
            d.page = await context.newPage();
            d.page.on('pageerror', e => errors.push(name + ': ' + e.message));
            await d.page.goto(PAGE + query);
            await d.page.waitForFunction(() => typeof booted !== 'undefined' && booted);
            return d;
        };
        d.ask = (f, arg) => d.page.evaluate(f, arg);
        d.until = (f, arg, ms = 20000) => d.page.waitForFunction(f, arg, {timeout:ms}).catch(async e => { throw Error(`${name} waited in vain for ${f}\n${await d.ask(() => at + ' | ' + document.body.innerText.slice(0, 500)).catch(() => '')}`); });
        d.tap = sel => d.page.locator(sel).first().click({timeout:8000});
        // A line over the sheet, in its own units (1200 x 1000), with the mouse or a finger's pointer events.
        d.draw = async points => {
            const at = await d.ask(points => { const r = $('sheet').getBoundingClientRect(); return points.map(([x, y]) => [r.left + x * r.width / 1200, r.top + y * r.height / 1000]); }, points);
            await d.page.mouse.move(...at[0]); await d.page.mouse.down();
            for (const p of at.slice(1)) await d.page.mouse.move(...p, {steps:4});
            await d.page.mouse.up();
        };
        d.gallery = () => d.ask(async () => { await Store.ready; return Promise.all(Store.list().map(m => Store.get(m.id))); });
        // Everything of this device that could hold a secret: what came over the line, what is stored, what the page keeps in memory and shows.
        d.everything = () => d.ask(async () => {
            const db = await new Promise(ok => { const q = indexedDB.open('scribbleInn'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }), stores = [];
            if (db) { for (const s of db.objectStoreNames) stores.push(await new Promise(ok => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => ok(q.result); })); db.close(); }
            return [window.__wire.join('\n'), JSON.stringify({...localStorage}), JSON.stringify({...sessionStorage}), JSON.stringify(stores), JSON.stringify([table, ink, room?.pending ?? null]), document.documentElement.innerText];
        });
        d.close = () => d.page.close({runBeforeUnload:false});
        all.push(d);
        return d;
    }
    // One opens a room, the others come in by its link.
    async function gather(devices, query = '') {
        const [host, ...guests] = devices;
        await host.open(query);
        await host.page.fill('#nickname', host.name); await host.tap('#create');
        await host.until(() => at === 'lobby');
        const code = await host.ask(() => room.code);
        for (const g of guests) {
            await g.open('?room=' + code);
            await g.page.fill('#nickname', g.name); await g.tap('#join');
            await g.until(() => at === 'lobby');
        }
        await host.until(n => table.seats.filter(s => s.here).length === n, devices.length);
        return code;
    }
    return {device, gather, errors, all, browser, close:() => Promise.all(browsers.map(b => b.close()))};
}

/* A player made of a few lines, to be run in a page (d.ask(robot, {...})). It uses the page as a hand would: pointer events on the sheet, clicks on
   what can be clicked, text in the fields, a little slow and a little undecided. It never looks at the state for more than what is on its own screen.
   `pace` is the time between two looks in ms, `skill` how many strokes a drawing gets. window.__bot counts what it did; __bot.stop ends it. */
export function robot({pace = 300, seed = 1, skill = 5, next = true} = {}) {
    window.__bot?.stop?.();
    let n = seed * 7919 >>> 0, busy = false;
    const rnd = k => { n = Math.imul(n, 1664525) + 1013904223 >>> 0; return Math.floor(n / 4294967296 * k); };
    const bot = window.__bot = {strokes:0, texts:0, votes:0, pages:0, errors:[]};
    const wait = ms => new Promise(ok => setTimeout(ok, ms)), see = s => [...document.querySelectorAll(s)].find(e => !e.disabled && e.getClientRects().length);
    const press = s => { const e = typeof s === 'string' ? see(s) : s; if (e) e.click(); return !!e; };
    async function line(points) {
        const el = $('sheet'), at = ([x, y]) => { const r = el.getBoundingClientRect(); return {clientX:r.left + x * r.width / 1200, clientY:r.top + y * r.height / 1000}; };
        const send = (type, p) => el.dispatchEvent(new PointerEvent(type, {bubbles:true, cancelable:true, pointerId:7, pointerType:'touch', isPrimary:true, button:type === 'pointermove' ? -1 : 0, ...at(p)}));
        send('pointerdown', points[0]);
        for (const p of points.slice(1)) { await wait(12); if (!el.isConnected || !el.classList.contains('live')) return; send('pointermove', p); }
        send('pointerup', points.at(-1)); bot.strokes++;
    }
    const scrawl = () => { const x = 150 + rnd(800), y = 120 + rnd(700), a = 60 + rnd(260), b = 60 + rnd(300), w = 1 + rnd(3); return Array.from({length:16}, (_, i) => [Math.min(1190, Math.max(5, x + a * Math.sin(i / 15 * 6.3 * w / 2))), Math.min(995, Math.max(5, y + b * Math.cos(i / 15 * 6.3)))]); };
    const WORDS = 'duck hat moon cheese ghost train bucket uncle carrot piano cloud boot'.split(' '), sentence = () => `The ${WORDS[rnd(12)]} ${['ate', 'married', 'hid', 'sold', 'lost'][rnd(5)]} a ${WORDS[rnd(12)]}`;
    const type = (el, text) => { el.value = text; el.dispatchEvent(new Event('input', {bubbles:true})); };
    async function look() {
        if ($('modal').open && !$('modal').querySelector('#doorForm')) { press('#modal .go'); return; }
        const r = table?.round, v = r?.view;
        if (!v || r.over || at === 'gallery') return;
        // The games where all work at once
        if (v.job && !v.job.done) {
            if (v.job.kind === 'write' && see('#line')) { if (!$('line').value) { type($('line'), sentence()); return; } bot.texts++; press('#done'); return; }
            if (v.job.kind === 'draw' && frame?.sheet?.send) {
                if (frame.sheet.ops.length < skill) { press(`[data-c="${1 + rnd(10)}"]`); await line(v.job.part < 2 && !frame.sheet.ops.length ? [[560, 300], [560, 700], [560, 990]] : scrawl()); return; }
                if (!rnd(3)) press('#undo'); else press('#done');
                return;
            }
        }
        if (v.phase === 'vote' && see('.titles .title')) { const all = [...document.querySelectorAll('.titles .title:not(:disabled)')]; if (press(all[rnd(all.length)])) bot.votes++; return; }
        if (next && see('#bookend #next, .titles #next') && v.lead === v.me) { await wait(rnd(900)); if (press('#next')) bot.pages++; return; }
        // Fake Artist
        if (v.phase === 'draw' && $('done') && v.turn === v.me && frame?.sheet?.send) { if (frame.sheet.ops.length - frame.sheet.floor < 1) await line(scrawl()); else press('#done'); return; }
        if (v.phase === 'vote' && see('.suspect')) { const all = [...document.querySelectorAll('.suspect')]; if (!see('#vote')) press(all[rnd(all.length)]); else if (press('#vote')) bot.votes++; return; }
        if (v.phase === 'guess' && see('.words [data-w]')) { press('.words [data-w]'); return; }
        // Name That Scribble
        if (v.phase === 'pick' && see('.words [data-n]')) { press('.words [data-n]'); return; }
        if (v.phase === 'draw' && v.drawer === v.me && frame?.sheet?.send) { if (frame.sheet.ops.length < skill * 2) await line(scrawl()); return; }
        if (v.phase === 'draw' && v.may && see('#guess') && !rnd(4)) { type($('guess'), WORDS[rnd(12)]); press('#say button'); bot.texts++; }
    }
    const timer = setInterval(async () => { if (busy) return; busy = true; try { await look(); } catch (e) { bot.errors.push(String(e.stack || e)); } busy = false; }, pace);
    bot.stop = () => clearInterval(timer);
}
