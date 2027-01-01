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

export async function openTable({online = false} = {}) {
    const {chromium} = createRequire(import.meta.url)('playwright');
    const lib = await peerjs(), browser = await chromium.launch(), known = new Map(), errors = [], all = [];
    const introduce = ws => {
        const id = new URL(ws.url()).searchParams.get('id'), say = (to, m) => to.send(JSON.stringify(m));
        if (known.has(id)) { say(ws, {type:'ID-TAKEN', payload:{msg:'taken'}}); return ws.close(); }
        known.set(id, ws);
        say(ws, {type:'OPEN'});
        ws.onMessage(d => {
            const m = JSON.parse(d);
            if (m.type === 'HEARTBEAT') return;
            const to = known.get(m.dst);
            if (to) say(to, {...m, src:id}); else say(ws, {type:'EXPIRE', src:m.dst, dst:id});
        });
        ws.onClose(() => { if (known.get(id) === ws) known.delete(id); });
    };
    async function device(name, {width = 390, height = 780, touch = true, dpr = 1, motion = 'reduce', lang = 'en-GB', broken = ''} = {}) {
        const context = await browser.newContext({viewport:{width, height}, hasTouch:touch, isMobile:touch, deviceScaleFactor:dpr, reducedMotion:motion, locale:lang, serviceWorkers:'block', acceptDownloads:true});
        await context.grantPermissions(['clipboard-write', 'clipboard-read']).catch(() => {});
        await context.routeWebSocket(/0\.peerjs\.com/, introduce);
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.href.startsWith(SITE)) {
                const file = join(ROOT, decodeURIComponent(url.pathname));
                return file.startsWith(ROOT) && existsSync(file) && statSync(file).isFile() ? route.fulfill({contentType:TYPES[extname(file)] || 'application/octet-stream', body:readFileSync(file)}) : route.fulfill({status:404, body:''});
            }
            if (url.pathname.endsWith('peerjs.min.js')) return route.fulfill({contentType:'text/javascript', headers:{'access-control-allow-origin':'*'}, body:lib});
            return online && /fonts\.(googleapis|gstatic)\.com/.test(url.host) ? route.continue() : route.abort();
        });
        await context.addInitScript(broken => {
            window.__wire = [];
            const listen = ch => ch.addEventListener('message', e => { if (e.data instanceof ArrayBuffer) window.__wire.push(new TextDecoder().decode(e.data)); });
            const Real = window.RTCPeerConnection, make = Real.prototype.createDataChannel;
            Real.prototype.createDataChannel = function (...a) { const ch = make.apply(this, a); listen(ch); return ch; };
            window.RTCPeerConnection = class extends Real { constructor(...a) { super(...a); this.addEventListener('datachannel', e => listen(e.channel)); } };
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
    return {device, gather, errors, all, browser, close:() => browser.close()};
}
