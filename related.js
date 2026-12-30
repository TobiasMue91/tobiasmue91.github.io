/* Where to go next: two or three pages that suit this one, from data/related.json (made by util/related.mjs).

     <script src="../related.js" defer></script>
     <related-pages></related-pages>            under a tool: a card with picture, name and one line each
     <related-pages compact></related-pages>    on a game's end screen: picture and name

   The element sits in the page's own flow, wherever the page puts it, and never floats over anything. On an end
   screen it lives inside the card the game shows when a round is over, so it is out of sight while playing, and
   nothing is fetched until it is on screen. A card that is only faded out (opacity, visibility) counts as closed: its
   links sleep, and wake a moment after it is back. They take taps only where the card does; a card that has
   pointer-events:none even while it is open gives the element pointer-events:auto. It takes its font and colour from around it; a page that wants more
   sets --related-radius, --related-line, --related-fill or, on an end screen, --related-gap (the room above it). With the attribute `daily` (a finished daily round) its
   side link leads back to /daily/. No network, no entry in the catalogue: it takes no space at all.
   Above it all homescreen.js offers who comes back to a page a place for it on the home screen.
   Under a tool's list, and on an end screen beside the heading, stands a link to feedback/, which then knows the page; a phone on its side
   has no room for it.
   Test: npm run test:related */
// An iPhone zooms the whole page in when a text field or list under 16px is tapped, and leaves it there. WebKit does
// not go beyond the page's own maximum-scale for that, while Safari and Chrome let fingers pinch past it. Android
// would lose the pinch as well, so this is for iPhones only. Pages with small fields and without this file carry the
// same thing in their head (<script data-iphone>). Test: npm run test:fieldzoom
if (/iPhone|iPod/.test(navigator.userAgent)) {
    const view = document.querySelector('meta[name=viewport]');
    if (view) view.content = view.content.replace(/,?\s*maximum-scale=[^,]*/, '') + ', maximum-scale=1';
}

// On a first visit: from now on this page opens without a connection, too (offline.js, sw.js)
if (location.protocol === 'https:' && navigator.serviceWorker && !navigator.serviceWorker.controller) {
    const s = document.createElement('script');
    s.src = new URL('offline.js', document.currentScript.src);
    document.head.append(s);
}

// The page's own icon and name for a home screen, and the offer to put it there. After the page itself, which it can do without.
if (/^http/.test(location.protocol)) {
    const s = document.createElement('script'), go = () => document.head.append(s);
    s.src = new URL('homescreen.js', document.currentScript.src);
    if (document.readyState === 'complete') go(); else addEventListener('load', go);
}

// Sound that comes back after a call or a locked phone, on pages that make any.
if ([...document.scripts].some(s => s.text.includes('AudioContext'))) {
    const s = document.createElement('script');
    s.src = new URL('resound.js', document.currentScript.src);
    document.head.append(s);
}

// Edges for buttons and a mark on what is picked, under a Windows contrast theme, which takes every background away.
(() => {
    const forced = matchMedia('(forced-colors: active)'), src = new URL('contrast.js', document.currentScript.src);
    const go = () => {
        if (!forced.matches || document.querySelector('script[src$="contrast.js"]')) return;
        const s = document.createElement('script');
        s.src = src;
        document.head.append(s);
    };
    go();
    forced.addEventListener('change', go);
})();

(() => {
    if (!window.customElements || customElements.get('related-pages')) return;
    const ROOT = new URL('.', document.currentScript.src);
    const HERE = decodeURIComponent(location.pathname).replace(/^.*?((games|tools)\/.*?)(\.html)?$/, '$1');
    let data = null;
    const load = () => data = data || fetch(new URL('data/related.json', ROOT)).then(r => r.ok ? r.json() : Promise.reject());

    const CSS = `
:host{display:block;box-sizing:border-box;width:100%;text-align:left;container-type:inline-size;pointer-events:auto;
  text-transform:none;letter-spacing:normal;text-shadow:none;font-style:normal;font-weight:400;font-size:15px;line-height:1.35;
  --line:var(--related-line,color-mix(in srgb,currentColor 24%,transparent));--fill:var(--related-fill,color-mix(in srgb,currentColor 5%,transparent))}
:host([compact]){margin:var(--related-gap,14px) auto 0!important;max-width:560px;pointer-events:inherit}
:host([hidden]){display:none}
*{box-sizing:border-box}
nav{min-height:118px;opacity:0;pointer-events:none;transition:opacity .3s}
nav.on{opacity:1}nav.ready{pointer-events:inherit}
.head{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:13px;margin:0 0 6px}
.head b{font-weight:700;margin-right:auto}
a{color:inherit;text-decoration:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.head a{padding:6px 0;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px;white-space:nowrap}
.tell{display:block;margin:10px 0 0;padding:10px 0;font-size:14px;text-align:center}
.tell b{text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px}
ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
li a{display:grid;grid-template-columns:64px 1fr;gap:12px;align-items:center;height:100%;padding:8px;border:1px solid var(--line);
  border-radius:var(--related-radius,12px);background:var(--fill)}
img{display:block;width:64px;height:64px;border-radius:calc(var(--related-radius,12px)*.6);object-fit:cover;background:var(--line)}
strong{display:block;font-weight:700;line-height:1.25;overflow-wrap:break-word}
small{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:13px;line-height:1.35;margin-top:2px;opacity:.82}
@container (min-width:640px){ul{grid-template-columns:repeat(var(--n),1fr)}}

:host([compact]) ul{grid-template-columns:repeat(var(--n),1fr)}
:host([compact]) li a{grid-template-columns:1fr;justify-items:center;align-content:start;gap:5px;padding:7px 4px;text-align:center;font-size:12.5px}
:host([compact]) img{width:44px;height:44px}
:host([compact]) strong{line-height:1.2;font-weight:600}
:host([compact]) ul{gap:6px}
@container (min-width:500px){:host([compact]) li a{grid-template-columns:44px 1fr;justify-items:start;align-content:center;text-align:left;gap:9px;padding:7px;font-size:13.5px}:host([compact]) nav{min-height:90px}}
/* a narrow card: no room for the heading beside two links */
@container (max-width:310px){:host([compact]) nav.daily .head b{display:none}}
/* a low window: the names alone, so an end screen keeps its room */
@media (max-height:760px){:host([compact]) nav{min-height:68px}:host([compact]) img{display:none}
  :host([compact]) .head{font-size:12px;line-height:1.2;margin:0 0 4px}:host([compact]) .head a{padding:2px 0}
  :host([compact]) li a{grid-template-columns:1fr!important;align-content:center;justify-items:center;text-align:center;min-height:46px;padding:5px 3px}}
/* a phone on its side: one row of names, nothing else but the way back to the dailies */
@media (max-height:430px){:host([compact]){margin-top:min(6px,var(--related-gap,6px))!important}:host([compact]) nav{min-height:32px;display:flex;align-items:center;gap:8px}
  :host([compact]) .head{display:none}:host([compact]) nav.daily .head{display:block;margin:0}:host([compact]) nav.daily .head :is(b,.say){display:none}
  :host([compact]) ul{flex:1}:host([compact]) li a{min-height:32px;padding:3px 4px;font-size:12px}}
@media (hover:hover){li a:hover{border-color:currentColor}.head a:hover,.tell:hover b{text-decoration-color:currentColor}}
a:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media print{:host{display:none!important}}
@media (prefers-reduced-motion:reduce){nav{transition:none}}`;

    // Where a tap lands on a link, the game behind it must not also take it as a move or a restart. A key
    // counts only as Enter or Space, so Escape and Tab still reach the page.
    const HOLD = ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup', 'touchend', 'click'];
    const node = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };

    class RelatedPages extends HTMLElement {
        connectedCallback() {
            if (!this.nav) {
                const root = this.attachShadow({mode: 'open'}), css = node('style', CSS);
                this.nav = node('nav');
                root.append(css, this.nav);
                for (const t of HOLD) this.nav.addEventListener(t, e => e.stopPropagation(), {passive: true});
                this.nav.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
            }
            // file:// has no fetch; a page opened from disk just goes without
            if (!/^http/.test(location.protocol)) { this.hidden = true; return; }
            this.eye = new IntersectionObserver(seen => this.look(seen.at(-1).isIntersecting), {rootMargin: this.hasAttribute('compact') ? '0px' : '150px'});
            this.eye.observe(this);
        }

        disconnectedCallback() { if (this.eye) this.eye.disconnect(); this.look(false); }

        // near the window: is it really to be seen? A card hidden by opacity still has its place, so ask now and then
        look(near) {
            clearInterval(this.timer);
            const check = () => {
                const seen = near && (!this.hasAttribute('compact') || !this.checkVisibility || this.checkVisibility({checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true}));
                if (seen === this.seen) return;
                this.seen = seen;
                clearTimeout(this.wait);
                if (!seen) this.nav && this.nav.classList.remove('ready'); else if (this.filled) this.wake(); else this.show();
            };
            check();
            if (near && this.hasAttribute('compact')) this.timer = setInterval(check, 200);
        }

        // An end screen often comes up under a finger that is still playing: links wake a moment later.
        wake(ms = this.hasAttribute('compact') ? 700 : 0) { this.wait = setTimeout(() => this.nav.classList.add('ready'), ms); }

        async show() {
            let all;
            try { all = await load(); } catch (e) { data = null; this.hidden = true; return; }
            const me = all[this.getAttribute('for') || HERE], next = me ? me[3].filter(k => all[k]) : [];
            if (!next.length || !this.isConnected) { this.hidden = !next.length; return; }
            const kind = next.every(k => k.startsWith('games/')) ? 'games' : next.every(k => k.startsWith('tools/')) ? 'tools' : '';
            const label = kind === 'games' ? 'Play next' : kind === 'tools' ? 'Related tools' : 'More like this';
            const head = node('div'), all2 = node('a'), small = this.hasAttribute('compact'), say = node('a', small ? 'Feedback' : 'Something broken or missing? '), list = node('ul'), daily = this.hasAttribute('daily');
            head.className = 'head';
            all2.textContent = daily ? 'Today’s other dailies →' : HERE.startsWith('tools/') ? 'All tools →' : 'All games →';
            all2.href = new URL(daily ? 'daily/' : HERE.startsWith('tools/') ? 'tools/' : 'games/', ROOT);
            // in a tab of its own: what somebody has made or half played here stays as it is
            say.href = new URL('feedback/?p=' + (this.getAttribute('for') || HERE), ROOT);
            say.target = '_blank'; say.rel = 'noopener nofollow'; say.className = small ? 'say' : 'say tell';
            if (!small) say.append(node('b', 'Tell me'));
            head.append(node('b', label), ...(small ? [say] : []), all2);
            list.style.setProperty('--n', next.length);
            for (const k of next) {
                const [name, blurb, shot] = all[k], li = node('li'), a = node('a'), img = node('img'), text = node('span');
                a.href = new URL(k + '.html', ROOT);
                img.src = new URL('screenshots/' + (/\D/.test(shot) ? shot : 'screenshot_' + shot + '.webp'), ROOT);
                img.alt = ''; img.width = img.height = 64; img.decoding = 'async'; img.draggable = false;
                text.append(node('strong', name));
                if (!this.hasAttribute('compact')) text.append(node('small', blurb));
                a.append(img, text); li.append(a); list.append(li);
            }
            this.nav.setAttribute('aria-label', label);
            this.nav.classList.toggle('daily', daily);
            const home = node('home-screen');
            home.toggleAttribute('compact', small);
            // it came up late and has moved the links: they sleep again for a moment
            home.addEventListener('home-screen', () => { clearTimeout(this.wait); this.nav.classList.remove('ready'); if (this.seen && this.filled) this.wake(700); });
            this.nav.replaceChildren(home, head, list, ...(small ? [] : [say]));
            requestAnimationFrame(() => this.nav.classList.add('on'));
            this.filled = true;
            if (this.seen) this.wake();
        }
    }
    customElements.define('related-pages', RelatedPages);
})();
