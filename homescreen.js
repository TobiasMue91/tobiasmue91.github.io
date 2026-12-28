/* A page on the home screen: every game and tool can be put there as an app of its own, and who comes back is offered it.

   related.js loads this file and shows the offer above "Play next" and "Related tools". A page without related.js has
     <script src="../homescreen.js" defer></script>
     <home-screen></home-screen>          where the page has room for it: under the tool, in its menu, on its start screen
     <home-screen compact></home-screen>  one low line
   `name="..."` spares a page whose policy allows no requests the look into its manifest.
   Until there is something to offer the element takes no space. It takes its font and colour from around it, and
   --related-radius, --related-line, --related-fill as in related.js.

   Every page gets its name and icon from apps/ (made by util/app_icons/build.mjs), so that the browser's own menu has them, too.
   The offer comes only
     - from the second day on which somebody opens this same page: homescreen.v1 in localStorage holds the first day of each, 0 = never again,
     - and only to who has not put it away on three pages: `crosses` there counts them, and from the third on no page asks,
     - where a tap can do it (Chrome, Edge, Samsung on `beforeinstallprompt`), or where it opens the steps to do it by hand, as the browser
       lets no page do it: on an iPhone or iPad, and in Firefox on Android. Firefox and Safari on a computer get nothing.
   An app on an iPhone's home screen has a storage of its own. So the first of the steps there is to copy this page's save (saves.js), and the app asks for
   it once, when it is started for the first time and holds nothing yet; for that a dialog does stand over the page. Who starts afresh finds a row for it
   in the place of the offer for two weeks.
   It stays away for good after the cross, after "Got it" and once installed, and it is never there inside an installed app.
   Chrome's own bar at the bottom of the window is held back: it would come up in the middle of a game.
   Who has installed the whole site gets no offer for a single page; Chrome counts those as part of it.
   Test: npm run test:homescreen */
(() => {
    const PAGE = (decodeURIComponent(location.pathname).match(/((?:games|tools)\/.+?)(?:\.html)?$/) || [])[1];
    if (!PAGE || !/^http/.test(location.protocol) || !window.customElements || customElements.get('home-screen')) return;
    const ROOT = new URL('.', document.currentScript.src), KEY = 'homescreen.v1', file = end => new URL('apps/' + PAGE + end, ROOT).href;
    let framed = true;
    try { framed = top !== window; } catch (e) { /* another site's frame */ }
    if (framed) return;

    // ---------- what the browser needs to know ----------
    const link = (rel, href) => { if (!document.querySelector(`link[rel="${rel}"]`)) document.head.append(Object.assign(document.createElement('link'), {rel, href})); };
    let asking = null;
    const offers = new Set(), tell = () => offers.forEach(o => o.look());
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); asking = e; tell(); });
    addEventListener('appinstalled', () => { asking = null; never(); });
    link('manifest', file('.webmanifest'));
    link('apple-touch-icon', file('.png'));

    // ---------- who is offered it ----------
    const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    // the browsers inside other apps have no way to the home screen; they leave out "Safari", Google's app names itself
    const fox = /Android.*Firefox\//.test(navigator.userAgent);
    const steps = fox || iPhone && /Safari\//.test(navigator.userAgent) && !/GSA\//.test(navigator.userAgent);
    const inApp = navigator.standalone === true || ['standalone', 'minimal-ui'].some(m => matchMedia(`(display-mode:${m})`).matches);
    const now = new Date(), today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    const read = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); return d && typeof d === 'object' ? d : {}; } catch (e) { return {}; } };
    const write = (v, key = PAGE) => { try { localStorage.setItem(KEY, JSON.stringify({...read(), [key]: v})); } catch (e) { /* no storage: nobody comes back as far as we know */ } };
    const first = read()[PAGE];
    if (first === undefined && !inApp) write(today);
    let wanted = !inApp && !!first && first !== today && !(read().crosses >= 3);
    // an app on an iPhone that has started without the save from Safari
    const late = () => { const d = read(); return iPhone && inApp && !d.brought && /^2/.test(d[PAGE]) && now - new Date(d[PAGE] + 'T12:00') < 14 * 864e5 && !localStorage.getItem('home.recent.v1'); };
    const never = () => { wanted = false; write(0); tell(); };

    // ---------- the offer ----------
    const touch = matchMedia('(pointer:coarse)').matches, game = PAGE.startsWith('games/');
    const CSS = `
:host{display:block;box-sizing:border-box;width:100%;margin:0 0 14px;text-align:left;text-transform:none;letter-spacing:normal;text-shadow:none;font-style:normal;font-size:15px;line-height:1.3;
  --hs-line:var(--related-line,color-mix(in srgb,currentColor 24%,transparent));--hs-fill:var(--related-fill,color-mix(in srgb,currentColor 7%,transparent));--hs-r:var(--related-radius,12px)}
:host([compact]){margin:0 0 10px;font-size:13.5px}
:host([hidden]){display:none!important}
*{box-sizing:border-box}
.row{display:flex;align-items:stretch;border:1px solid var(--hs-line);border-radius:var(--hs-r);background:var(--hs-fill)}
button{font:inherit;color:inherit;background:none;border:0;margin:0;cursor:pointer;border-radius:var(--hs-r);-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.add{flex:1;min-width:0;display:flex;align-items:center;gap:12px;padding:8px 4px 8px 8px;text-align:left}
.add img{width:44px;height:44px;border-radius:22%;flex:none;display:block}
strong{display:block;font-weight:700;overflow-wrap:break-word}
small{display:block;font-size:13px;opacity:.82;margin-top:1px}
.no{flex:none;width:44px;display:grid;place-items:center;opacity:.75}
.no svg{width:14px;height:14px}
:host([compact]) .add{gap:10px;padding:5px 2px 5px 6px}
:host([compact]) .add img{width:32px;height:32px}
:host([compact]) .add small{display:none}
@media (hover:hover){.row:hover{border-color:currentColor}.no:hover{opacity:1}}
button:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.bad{color:#c3261f;font-weight:600}
textarea{display:block;width:100%;min-height:76px;margin-top:10px;padding:8px 10px;font:16px/1.35 monospace;color:inherit;background:none;border:1px solid var(--hs-line);border-radius:8px}
[hidden]{display:none!important}
@media (max-height:760px){:host([compact]){margin-bottom:6px;font-size:12.5px}:host([compact]) .add{padding-top:3px;padding-bottom:3px}:host([compact]) .add img{width:28px;height:28px}}
/* a phone on its side: the end screen has no room for it */
@media (max-height:430px){:host([compact]){display:none}}
@media print{:host{display:none!important}}
dialog{color-scheme:light dark;border:0;padding:22px;width:min(380px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow-y:auto;border-radius:20px;background:#fff;color:#17181c;pointer-events:auto;
  font:400 16px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.35)}
dialog::backdrop{background:rgba(0,0,0,.55)}
.top{display:flex;align-items:center;gap:14px;margin:0 0 16px}
.top img{width:60px;height:60px;border-radius:22%;flex:none}
h2{font-size:20px;line-height:1.2;margin:0;font-weight:700;overflow-wrap:anywhere}
ol{margin:0;padding:0;list-style:none;display:grid;gap:12px;counter-reset:s}
li{counter-increment:s;display:grid;grid-template-columns:28px 1fr;gap:12px}
li::before{content:counter(s);width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:14px;background:#e6eefc;color:#1c4fb8}
li svg{width:1.25em;height:1.25em;vertical-align:-.25em;margin:0 2px}
li small{font-size:14px}
@media (max-height:520px) and (min-width:560px){dialog{width:min(660px,calc(100vw - 32px));max-height:calc(100dvh - 16px);padding:16px 20px}.top{margin-bottom:12px}.top img{width:44px;height:44px}ol{grid-template-columns:1fr 1fr;gap:12px 20px}.ok{margin-top:14px;min-height:44px}}
.note{margin:16px 0 0;font-size:14px;opacity:.8}
.ok{display:block;width:100%;min-height:48px;margin-top:18px;border-radius:14px;background:#1f5fd6;color:#fff;font-weight:700}
.plain{margin-top:10px;background:none;color:inherit;border:1px solid var(--hs-line)}
li .plain{min-height:44px;border-color:#1f5fd6}
@media (prefers-color-scheme:dark){dialog{background:#212329;color:#f0f1f4}li::before{background:#2f3e5e;color:#b9d0ff}}`;
    const svg = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const SHARE = svg('<path d="M12 15V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2"/>'), PLUS = svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>'),
        DOTS = svg('<path d="M12 5v.01M12 12v.01M12 19v.01" stroke-width="3.5"/>');
    // word for word what the browser's own menu says
    const HOW = fox ? `<li><span>Open Firefox’s menu ${DOTS}</span></li>
<li><span>Tap <b>Add app to Home screen</b>. <small>If it is not there, look behind <b>More</b>.</small></span></li><li><span>Confirm that you want to add it.</span></li>`
        : `<li><span>Tap ${SHARE} <b>Share</b> in the browser’s bar. <small>If it is not there, look behind the ••• button.</small></span></li>
<li><span>Scroll down to ${PLUS} <b>Add to Home Screen</b>.</span></li><li><span>Tap <b>Add</b>.</span></li>`;
    const node = (tag, name, html) => { const e = document.createElement(tag); if (name) e.className = name; if (html) e.innerHTML = html; return e; };
    // saves.js, only where somebody is about to need it
    const saves = () => window.Saves ? Promise.resolve(window.Saves) : new Promise((ok, no) => {
        document.head.append(Object.assign(document.createElement('script'), {src: new URL('saves.js', ROOT).href, onload: () => ok(window.Saves), onerror: no}));
    });
    let app = null;
    const known = () => app = app || fetch(file('.webmanifest')).then(r => r.ok ? r.json() : Promise.reject());

    class HomeScreen extends HTMLElement {
        connectedCallback() {
            offers.add(this);
            this.hidden = true;
            this.look();
        }

        disconnectedCallback() { offers.delete(this); }

        async look() {
            const can = () => (wanted && (asking || steps) || late()) && this.isConnected;
            if (!can()) { this.hidden = true; return; }
            let name;
            try { name = this.getAttribute('name') || (await known()).short_name; } catch (e) { app = null; return; }
            if (!can() || !this.hidden) return;
            if (!this.shadowRoot) this.build(name);
            this.hidden = false;
            this.dispatchEvent(new CustomEvent('home-screen', {bubbles: true, composed: true}));   // related.js: the links below have moved
        }

        build(name) {
            const root = this.attachShadow({mode: 'open'}), row = node('div', 'row'), add = node('button', 'add'), no = node('button', 'no', svg('<path d="M5 5l14 14M19 5 5 19"/>')), text = node('span');
            const icon = Object.assign(node('img'), {src: file('.png'), alt: '', width: 44, height: 44, draggable: false});
            add.type = no.type = 'button';
            text.append(node('strong'), node('small'));
            text.firstChild.textContent = inApp ? (game ? 'Bring in your save from Safari' : 'Bring in what you have in Safari') : touch ? `Add ${name} to your home screen` : `Install ${name} as an app`;
            text.lastChild.textContent = inApp ? 'This app keeps saves of its own' : touch ? 'Opens with one tap, like an app' : 'Opens from your desktop, in a window of its own';
            no.setAttribute('aria-label', 'Do not offer this again');
            no.title = 'Do not offer this again';
            add.append(icon, text);
            row.append(add, no);
            root.append(node('style', '', CSS), row);
            no.onclick = () => { write((read().crosses || 0) + 1, 'crosses'); never(); };
            add.onclick = async () => {
                if (inApp) return welcome(true).catch(() => { /* no connection: the row stays */ });
                if (!asking) return this.explain(name, root);
                const e = asking;
                asking = null;   // a browser lets one event ask once
                try { await e.prompt(); if ((await e.userChoice).outcome === 'accepted') never(); } catch (x) { /* it does not want to */ }
                tell();
            };
            // the game behind must not take a tap or a key here as a move
            for (const t of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click']) root.addEventListener(t, e => e.stopPropagation(), {passive: true});
            row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
        }

        explain(name, root) {
            const box = node('dialog'), title = node('h2'), top = node('div', 'top'), ok = node('button', 'ok', 'Got it');
            title.textContent = `${name} on your home screen`;
            title.id = 'title';
            box.setAttribute('aria-labelledby', 'title');
            top.append(Object.assign(node('img'), {src: file('.png'), alt: ''}), title);
            box.append(top, node('ol', '', HOW));
            const note = node('p', 'note');
            note.textContent = game ? 'It starts afresh there: scores and saves from this browser do not come along.' : 'It may start afresh there: what you have saved in this browser does not always come along.';
            if (!fox) this.pack(name, note, box);
            box.append(...(fox ? [] : [note]), ok);   // Firefox opens it with the storage it has
            ok.type = 'button';
            ok.onclick = () => { box.close(); never(); };
            box.onclick = e => { if (e.target === box) box.close(); };
            box.onclose = () => box.remove();
            box.addEventListener('keydown', e => e.stopPropagation());
            root.append(box);
            box.showModal ? box.showModal() : box.setAttribute('open', '');
        }

        // Packed before the tap, because Safari lets a page write to the clipboard only straight from it.
        async pack(name, note, box) {
            try {
                const S = await saves(), {units} = await S.here();
                if (!units.has(PAGE)) return;
                const text = S.letter((await S.pack([PAGE])).code, `${name}, saved on gptgames.dev`), copy = node('button', 'ok plain', game ? 'Copy my save' : 'Copy what is here'), step = node('li', '', '<span><b>Take ' + (game ? 'your save' : 'what you have here') + ' along.</b> <small>The app starts empty and asks for it when you first open it.</small></span>');
                copy.type = 'button';
                copy.onclick = async () => {
                    try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; }
                    catch (e) { copy.textContent = 'That did not work: use gptgames.dev/saves'; }
                };
                step.firstChild.append(copy);
                box.querySelector('ol').prepend(step);
                note.remove();
            } catch (e) { /* the sentence above still holds */ }
        }
    }
    customElements.define('home-screen', HomeScreen);

    // ---------- the first start of the app on an iPhone ----------
    // In the app of the whole site somebody has come by its homepage or another page: there nobody is asked page by page.
    const UNDO = 'saves.undo';
    // the page behind would write its own game over the one that has just come in
    const restart = () => { Storage.prototype.setItem = Storage.prototype.removeItem = () => {}; location.replace(location.pathname); };
    function card(title, text, ...rest) {
        const host = node('div'), root = host.attachShadow({mode: 'open'}), box = node('dialog'), top = node('div', 'top'), h = node('h2'), p = node('p', 'note');
        host.style.cssText = 'position:fixed;width:0;height:0;margin:0';
        h.id = 'title';
        h.textContent = title;
        p.textContent = text;
        box.setAttribute('aria-labelledby', 'title');
        top.append(Object.assign(node('img'), {src: file('.png'), alt: ''}), h);
        for (const e of rest) if (e.localName === 'button') e.type = 'button';
        box.append(top, p, ...rest);
        for (const t of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click', 'keydown', 'keyup', 'paste']) host.addEventListener(t, e => e.stopPropagation(), {passive: true});
        root.append(node('style', '', CSS), box);
        document.body.append(host);
        box.showModal();
        return {box, done: () => { box.close(); host.remove(); }};
    }
    async function welcome(again) {
        const S = await saves(), [{units}, {short_name: name}] = await Promise.all([S.here(), known()]);
        if (!units.has(PAGE) && !(await S.knows(PAGE))) return write(today);
        const say = node('p', 'note bad'), field = node('textarea'), paste = node('button', 'ok', game ? 'Paste my save' : 'Paste it'), fresh = node('button', 'ok plain', again ? 'Not now' : 'Start fresh');
        const {box, done} = card(`${game ? 'Played' : 'Used'} ${name} in Safari before?`, again ? 'Copy it in Safari, on gptgames.dev/saves, and paste it here. It replaces what is in the app now.'
            : `This app starts empty. If you have copied your save in Safari, paste it here. If not, copy it there first, on gptgames.dev/saves. Not now? You find this again above “${game ? 'Play next' : 'Related tools'}”.`, field, say, paste, fresh);
        say.setAttribute('role', 'alert');
        say.hidden = field.hidden = true;
        field.setAttribute('aria-label', 'Paste your save here');
        field.placeholder = 'Paste your save here';
        // back from Safari with the copy: what it said before is no longer so
        document.addEventListener('visibilitychange', () => { say.hidden = true; });
        const take = async t => {
            say.hidden = true;
            try {
                const parcel = await S.read(t), first = parcel.days[PAGE];
                if (!parcel.units.has(PAGE)) throw Object.assign(new Error(`There is no save of ${name} in it. Copy it in Safari, on gptgames.dev/saves.`), {code: 'other'});
                const undo = await S.bring(parcel, [PAGE, 'daily']);
                if (again) try { sessionStorage.setItem(UNDO, JSON.stringify(undo.steps)); } catch (e) { /* too much for it: no way back, as the text said */ }
                if (!first) write(today);
                write(1, 'brought');
                restart();
            } catch (e) {
                say.textContent = e.code ? e.code === 'none' || e.code === 'empty' ? 'There is no save to paste yet. Copy it in Safari, on gptgames.dev/saves, and come back.' : e.message : 'That did not work. Try again.';
                say.hidden = false;
            }
        };
        paste.onclick = async () => {
            let t;
            try { t = await navigator.clipboard.readText(); } catch (e) { field.hidden = false; field.focus(); return; }
            take(t);
        };
        field.oninput = () => { if (field.value.trim()) take(field.value); };
        const no = () => { if (!again) write(today); done(); tell(); };
        fresh.onclick = no;
        box.oncancel = e => { e.preventDefault(); no(); };
    }
    // Something was in the app before: the way back, once, after the reload.
    async function arrived(steps) {
        const S = await saves(), ok = node('button', 'ok', 'Good'), no = node('button', 'ok plain', 'Undo');
        sessionStorage.removeItem(UNDO);
        const {box, done} = card(game ? 'Your save is in' : 'It is in', 'What was in the app before is gone, unless you undo it now.', ok, no);
        ok.onclick = done;
        box.oncancel = done;
        no.onclick = () => { S.back(steps); restart(); };
    }
    try {
        const steps = iPhone && inApp && JSON.parse(sessionStorage.getItem(UNDO));
        if (steps) arrived(steps).catch(() => { /* it is in all the same */ });
        else if (iPhone && inApp && !Object.keys(read()).length && !localStorage.getItem('home.recent.v1')) welcome().catch(() => { /* it starts as it always did */ });
    } catch (e) { /* no storage, nothing to bring */ }
})();
