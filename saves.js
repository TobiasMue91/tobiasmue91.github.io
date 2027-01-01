/* Saves that travel: what this browser keeps of the games and tools, packed into one line of text and unpacked in another browser.

     <script src="../saves.js"></script>
     const {code} = await Saves.pack(['games/snake']);           // without a list: everything; {short, digits} is the same for a QR code
     const text = Saves.letter(code, 'Snake');                   // with a line for whoever finds it later
     const parcel = await Saves.read(text);                      // throws an Error whose message is for the visitor
     const undo = await Saves.bring(parcel, ['games/snake']);    // puts them here; undo() puts back what was here before,
                                                                // and Saves.back(undo.steps) does it after a reload

   saves/ is the page for it; homescreen.js uses it for one game, because an app on an iPhone's home screen does not see what Safari has kept.
   Nothing is sent anywhere: the visitor carries the text over, as a file, by the clipboard or as a QR code.

   The unit is a page ('games/snake', 'tools/todo_list'); data/saves.json says which localStorage keys are whose (util/saves.mjs writes it).
   Two more: 'daily' is the list of finished dailies, which is joined and not replaced, and 'rest' is every key nobody claims: settings, small things.
   A page's save comes over whole or not at all; what was here of that page is taken away first, so that no half of an old game stays.

   STAYS never leaves: what belongs to this browser alone, and the visitor's own key to a paid service in the App Creator.
   Files of theirs (photos, songs, recordings: IndexedDB) do not travel either.
   A text from a stranger could carry markup for a page to print, so a game with a tag in its save is left out (parcel.refused), and an address (saves/#...,
   the QR code) brings games only, never tools.
   Test: npm run test:saves */
(() => {
    const ROOT = new URL('.', document.currentScript.src), MARK = 'gptgames', VERSION = 1;
    const STAYS = /^(tab\.|home\.|homescreen\.|feedback\.|saves\.|scribbleInn\.rooms$|gptgames_app_creator_api_config$)/;
    // a tag or an event handler, also where JSON or an address writes the bracket as \u003c or %3c
    const CODE = /<[a-z!/]|\bon[a-z]{3,}\s*=|javascript:/i, code = s => CODE.test(s) || CODE.test(s.replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/%3c/gi, '<').replace(/%20/g, ' ').replace(/%3d/gi, '='));
    const DAILY = 'daily.v1', FIRST = 'homescreen.v1';
    const json = (s, or) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : or; } catch (e) { return or; } };
    const wrong = (what, code) => Object.assign(new Error(what), {code});

    // ---------- whose key is it ----------
    let map = null;
    const load = () => map = map || fetch(new URL('data/saves.json', ROOT)).then(r => r.ok ? r.json() : Promise.reject()).catch(() => { map = null; throw wrong('The list of games did not load. Check your connection and try again.', 'list'); });
    const sorter = list => {
        const whole = new Map(), starts = [];
        for (const [page, keys] of Object.entries(list)) for (const k of keys) k.endsWith('*') ? starts.push([k.slice(0, -1), page]) : whole.set(k, page);
        return key => STAYS.test(key) ? null : key === DAILY ? 'daily' : whole.get(key) || (starts.find(([s]) => key.startsWith(s)) || [0, 'rest'])[1];
    };
    const group = (pairs, unit) => {
        const out = new Map();
        for (const [k, v] of pairs) { const u = unit(k); if (u) (out.get(u) || out.set(u, {}).get(u))[k] = v; }
        return out;
    };
    const stored = () => Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]);
    // on which day somebody first opened a page here
    const days = () => { const out = {}; for (const [k, v] of Object.entries(json(localStorage.getItem(FIRST), {}))) if (/^\d{4}-\d\d-\d\d$/.test(v)) out[k] = v; return out; };
    async function here() { return {units: group(stored(), sorter(await load())), days: days()}; }

    const device = () => {
        const ua = navigator.userAgent, touch = navigator.maxTouchPoints > 1;
        return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || /Macintosh/.test(ua) && touch ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /CrOS/.test(ua) ? 'Chromebook'
            : /Windows/.test(ua) ? 'Windows PC' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux PC' : 'browser';
    };

    // ---------- there ----------
    const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
    const to64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
    const from64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    // For the QR code, where a digit takes less room than a letter: four digits for every 13 bits, after the number of bytes.
    const toDigits = bytes => {
        let out = String(bytes.length).padStart(4, '0'), hold = 0, n = 0;
        const put = () => { out += String(hold >> n & 8191).padStart(4, '0'); hold &= (1 << n) - 1; };
        for (const b of bytes) { hold = hold << 8 | b; n += 8; if (n >= 13) { n -= 13; put(); } }
        if (n) { hold <<= 13 - n; n = 0; put(); }
        return out;
    };
    const fromDigits = s => {
        const out = new Uint8Array(+s.slice(0, 4));
        for (let i = 4, k = 0, hold = 0, n = 0; i < s.length; i += 4) { hold = hold << 13 | +s.slice(i, i + 4); n += 13; while (n >= 8) { n -= 8; if (k < out.length) out[k++] = hold >> n & 255; hold &= (1 << n) - 1; } }
        return out;
    };
    // a chat that cuts a long text short is noticed by this
    const sum = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };

    async function pack(pages) {
        const now = await here(), want = [...now.units.keys()].filter(u => !pages || pages.includes(u)), keep = {}, since = {};
        for (const u of want) { Object.assign(keep, now.units.get(u)); if (now.days[u]) since[u] = now.days[u]; }
        const raw = new TextEncoder().encode(JSON.stringify({at: new Date().toISOString(), from: device(), days: since, keep}));
        const small = window.CompressionStream ? await through(raw, new CompressionStream('gzip')) : null;
        const body = MARK + VERSION + (small ? 'z.' : 'j.') + to64(small || raw), code = body + '.' + sum(body);
        let digits = small && small.length < 9999 ? toDigits(small) : '';
        if (digits) digits += String(parseInt(sum(digits), 36) % 1e4).padStart(4, '0');
        return {code, bytes: code.length, units: want, short: MARK + VERSION + 'n.', digits};
    }
    // What goes into a chat, a mail or a file: whoever finds it a year later can see what it is.
    const letter = (code, what) => `${what}, ${new Date().toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'})}. On the other device open ${new URL('saves/', ROOT)} and paste all of this, or open this file there.\n\n${code}\n`;

    // ---------- back ----------
    async function read(text, {gamesOnly = false} = {}) {
        const flat = String(text).replace(/[\s\u200b\ufeff]+/g, ''), m = flat.match(new RegExp(MARK + '(\\d+)([a-z])\\.([\\w-]+)(?:\\.([a-z0-9]+))?'));
        if (!flat) throw wrong('There is nothing in it.', 'empty');
        if (!m) throw wrong('There are no saves from gptgames.dev in it.', 'none');
        if (+m[1] !== VERSION || !'zjn'.includes(m[2])) throw wrong('This was made by a newer version of the page. Reload this one and try again.', 'new');
        const digits = m[2] === 'n' && m[3].slice(0, -4), whole = digits ? +m[3].slice(-4) === parseInt(sum(digits), 36) % 1e4 : m[4] && m[4].startsWith(sum(`${MARK}${m[1]}${m[2]}.${m[3]}`));
        if (!whole) throw wrong('The end is missing: the text was cut off or changed on the way. Send it as a file instead.', 'cut');
        if (m[2] !== 'j' && !window.DecompressionStream) throw wrong('This browser is too old to open it. Update it, or use another one.', 'old');
        let d;
        try {
            const bytes = digits ? fromDigits(digits) : from64(m[3]);
            d = JSON.parse(new TextDecoder().decode(m[2] !== 'j' ? await through(bytes, new DecompressionStream('gzip')) : bytes));
        } catch (e) { throw wrong('It is damaged and cannot be opened.', 'broken'); }
        if (!d || typeof d.keep !== 'object' || !d.keep) throw wrong('It is damaged and cannot be opened.', 'broken');
        const unit = sorter(await load()), game = u => u === 'daily' || u.startsWith('games/');
        const units = group(Object.entries(d.keep), unit), refused = [];
        for (const [u, save] of units) {
            const bad = Object.entries(save).some(([k, v]) => typeof v !== 'string' || game(u) && (code(k) || code(v)));
            if (bad) refused.push(u);
            if (bad || gamesOnly && !game(u)) units.delete(u);
        }
        const since = d.days && typeof d.days === 'object' ? d.days : {};
        if (!units.size) throw wrong('There is nothing in it that this page could bring in.', 'none');
        return {units, refused, days: Object.fromEntries(Object.entries(since).filter(([, v]) => /^\d{4}-\d\d-\d\d$/.test(v))), at: isNaN(Date.parse(d.at)) ? null : new Date(d.at), from: typeof d.from === 'string' && !code(d.from) ? d.from.slice(0, 40) : ''};
    }

    // Both lists of finished dailies in one: a day played there and a day played here count for the same streak.
    const join = (a, b) => {
        const one = json(a, {}), two = json(b, {}), log = {...(one.log || {})};
        for (const [day, done] of Object.entries(two.log || {})) if (/^\d{4}-\d\d-\d\d$/.test(day) && done && typeof done === 'object') log[day] = {...done, ...(log[day] || {})};
        return JSON.stringify({v: 1, ...one, log});
    };
    const same = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => a[x] === b[x]); };

    const back = steps => { for (const [k] of steps) localStorage.removeItem(k); for (const [k, v] of steps) if (v !== null) localStorage.setItem(k, v); };
    async function bring(parcel, pages) {
        const now = await here(), before = new Map(), touched = new Set(), put = (k, v) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
        const note = k => { if (!before.has(k)) before.set(k, localStorage.getItem(k)); };
        const undo = () => back([...before]);
        const list = await load();
        try {
            for (const u of pages) {
                const come = parcel.units.get(u);
                if (!come) continue;
                if (u === 'daily') { note(DAILY); put(DAILY, join(localStorage.getItem(DAILY), come[DAILY])); continue; }
                if (u !== 'rest') for (const k of Object.keys(now.units.get(u) || {})) { note(k); put(k, null); }
                for (const [k, v] of Object.entries(come)) { note(k); put(k, v); }
                // Last, or onetab.js in this very page would drop the lines above: a tab that has this game open and holds its save by onetab.js lets go of it, and starts afresh from the new one when somebody comes back to it
                for (const k of Object.keys(localStorage)) if (k.startsWith('tab.') && (list[u] || []).some(p => { const a = k.slice(4).replace(/\*$/, ''), b = p.replace(/\*$/, ''); return a.startsWith(b) || b.startsWith(a); })) { note(k); put(k, 'moved'); }
                if (parcel.days[u] && u !== 'rest') touched.add(u);
            }
            if (touched.size) {   // "since" goes with the save, for the next journey
                note(FIRST);
                const d = json(localStorage.getItem(FIRST), {});
                for (const u of touched) if (d[u] !== 0) d[u] = parcel.days[u];
                put(FIRST, JSON.stringify(d));
            }
        } catch (e) {
            undo();
            throw wrong('There is not enough room in this browser for all of it. Nothing was changed: try fewer at once.', 'room');
        }
        undo.steps = [...before];
        return undo;
    }

    const knows = async page => page in await load();
    window.Saves = {here, knows, pack, read, bring, back, letter, device, same};
})();
