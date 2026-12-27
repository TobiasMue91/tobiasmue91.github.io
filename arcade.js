(async function () {
    // Focus search only on non-touch / desktop, and without scrolling the page,
    // so mobile users aren't hit with an unexpected keyboard or layout jump.
    if (window.matchMedia('(min-width: 1001px)').matches) {
        const s = document.querySelector('#srch');
        if (s) s.focus({preventScroll: true});
    }
    // The strip to daily/: today's five by name, and how many of them are done in this browser (daily.js reads the saves)
    const showToday = () => {
        const st = Daily.state(Daily.storage()), n = st.five.filter(g => (st.results[g.id] || {}).done).length;
        document.getElementById('todayNum').textContent = +st.today.slice(8);
        document.getElementById('todayList').textContent = st.five.map(g => g.name).join(', ');
        document.getElementById('todayState').textContent = [n ? `${n} of 5 done` : 'Play', ...(st.now > 1 ? [`${st.now} days in a row`] : [])].join(' · ');
    };
    showToday();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) showToday(); });
    window.addEventListener('pageshow', e => { if (e.persisted) showToday(); });

    // ── Showcase ──
    // The page arrives with still pictures (util/hub_pages.py). Once it has loaded, the big game's clip is laid over its
    // still, and on a wide screen the small ones take turns, or the one under the pointer or the focus moves. Nothing
    // moves for visitors who ask for reduced motion or to save data, out of sight, or after the pause button.
    (() => {
        const show = document.getElementById('featured'), big = show.querySelector('.big a'), small = [...show.querySelectorAll('li:not(.big) [data-clip]')];
        const calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 1001px)'), net = navigator.connection || {};
        const KEY = 'home.showcase.v1', stop = document.createElement('button');
        let halted = false, inView = true, loaded = false, turn = 0, now = null;
        try { halted = localStorage.getItem(KEY) === 'still'; } catch (e) { /* no storage: it moves */ }

        const clip = a => {
            let v = a.querySelector('video');
            if (v) return v;
            v = document.createElement('video');
            v.muted = v.playsInline = v.disablePictureInPicture = true;
            v.loop = a === big;
            v.preload = 'auto';
            v.tabIndex = -1;
            v.setAttribute('aria-hidden', 'true');
            for (const type of ['webm', 'mp4']) {
                const s = document.createElement('source');
                s.type = 'video/' + type;
                s.src = `img/showcase/${a.dataset.clip}${a === big ? '' : '_s'}.${type}`;
                v.append(s);
            }
            v.addEventListener('playing', () => v.classList.add('on'));
            if (a !== big) v.addEventListener('ended', () => { if (now === a) next(); });
            a.querySelector('img').after(v);
            return v;
        };
        const play = a => clip(a).play().catch(() => { /* the browser saves power: the still stays */ });
        const rest = a => { const v = a.querySelector('video'); if (v) v.pause(); };
        const moving = () => loaded && inView && !halted && !calm.matches && !document.hidden;
        function spot(a) {
            if (now && now !== a) rest(now);
            now = a;
            if (a) play(a);
        }
        const next = () => spot(small[turn++ % small.length]);
        function update() {
            stop.hidden = calm.matches || !loaded;
            stop.title = halted ? 'Play the previews' : 'Pause the previews';
            stop.setAttribute('aria-label', stop.title);
            stop.innerHTML = `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">${halted ? '<path d="M2 0l12 7-12 7z"/>' : '<path d="M1 0h4v14H1zM9 0h4v14H9z"/>'}</svg>`;
            if (!moving()) return [big, ...small].forEach(rest);
            play(big);
            if (!wide.matches) spot(null);
            else if (now) play(now);
            else next();
        }
        stop.type = 'button';
        stop.className = 'show-stop';
        stop.addEventListener('click', () => {
            halted = !halted;
            try { halted ? localStorage.setItem(KEY, 'still') : localStorage.removeItem(KEY); } catch (e) { /* for this visit only */ }
            update();
        });
        big.after(stop);
        small.forEach(a => ['pointerenter', 'focus'].forEach(t => a.addEventListener(t, e => { if (moving() && e.pointerType !== 'touch' && now !== a) { turn = small.indexOf(a) + 1; spot(a); } })));
        const start = () => {
            if (net.saveData || /2g/.test(net.effectiveType)) return;
            loaded = true;
            new IntersectionObserver(([e]) => { inView = e.isIntersecting; update(); }, {threshold: .2}).observe(big);
            document.addEventListener('visibilitychange', update);
            [calm, wide].forEach(q => q.addEventListener('change', update));
            update();
        };
        const later = () => (window.requestIdleCallback || setTimeout)(start);
        if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
    })();

    const SITE = 'https://www.gptgames.dev/';
    const [games, tools, related, home, categories] = await Promise.all([
        fetch('data/games.json').then(r => r.json()),
        fetch('data/tools.json').then(r => r.json()),
        // Only for the short names; without it they are cut from the titles.
        fetch('data/related.json').then(r => r.json()).catch(() => ({})),
        fetch('data/home.json').then(r => r.json()).catch(() => ({})),
        fetch('data/categories.json').then(r => r.json()).catch(() => ({games: [], tools: []}))
    ]);
    const set = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
    };
    const html = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = v;
    };
    const all = [...games, ...tools].map(x => ({...x, url: (x.url || '').replace(/\\/g, '/')}));
    const isNew = x => (Date.now() - new Date(x.date).getTime()) < 1000 * 60 * 60 * 24 * 30;
    const lastTouched = x => new Date(x.updated || x.date);
    const img = x => SITE + (x.screenshot || '').replace(/^\//, '');
    const href = x => SITE + (x.url || '').replace(/^\//, '');
    const esc = s => (s || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
    const desc = x => ((x.description) || '').replace(/\s+/g, ' ').trim();
    // The titles are written for search results. What a card shows is the short name util/related.mjs makes for
    // each page (first field in data/related.json); a page too new to be in there gets the same cut of its title.
    const key = x => `${x.type}s/${x.id}`;
    const plain = t => (t || '').replace(/&amp;/g, '&');
    const name = x => (related[key(x)] || [])[0] || plain(x.title).split(/ [—–|/] | - |: /)[0].trim();

    const MOBILE_Q = window.matchMedia('(max-width: 1000px)');

    // ── Dynamic counts ─────────────
    const aiCount = all.filter(x => x.aiPowered).length;
    const featList = all.filter(x => x.featured);
    set('hGames', games.length);
    set('hTools', tools.length);
    set('browseTotal', all.length);
    set('ledgerCount', tools.length);
    set('year', new Date().getFullYear());

    // ── Sidebar / Drawer content ──
    // State is single source of truth. List items live in desktop aside AND mobile
    // drawer simultaneously — we just mark both sets of matching items as "on"
    // via data attributes. Delegated click handler on document.body dispatches
    // correctly regardless of which one the user tapped.
    const PAGE = () => MOBILE_Q.matches ? 20 : 48;
    const state = {type: 'all', filter: null, kind: null, play: [], tag: null, list: null, sort: 'newest', search: '', limit: PAGE()};

    // ── URL state (shareable links) ──────────────────────────────────
    // The filter state is mirrored into the query string so a copied URL
    // reproduces exactly what the sender was looking at. `state` stays the
    // single source of truth; the URL is a projection of it, written on every
    // apply() and read back on load + popstate.
    const TYPES = ['all', 'tool', 'game'];
    const FILTERS = ['featured', 'ai', 'new'];
    const SORTS = ['newest', 'updated', 'az', 'feat'];
    // Every entry has one category; their names and order are in data/categories.json.
    const KINDS = Object.fromEntries(['game', 'tool'].flatMap(type => (categories[type + 's'] || []).map(c => [c.id, {name: c.name, type}])));
    // Three switches for games. They add up, and go with any category of games.
    const dailies = new Set(Daily.GAMES.map(g => g.id));
    const PLAY = {
        friends: {name: '2+ players', has: x => x.multiplayer},
        daily: {name: 'Daily', has: x => dailies.has(x.id)},
        ai: {name: 'Played with an AI', has: x => x.aiPowered}
    };
    // Until December 2026 the filters were these kinds and a list of tags. Nothing offers them any more, but links to
    // ?kind=puzzle or ?tag=retro still show what they did; the entries keep both fields, which the search reads, too.
    const OLD_KINDS = {
        arcade: 'Arcade', puzzle: 'Puzzle', strategy: 'Strategy', board: 'Board', card: 'Card', word: 'Word',
        trivia: 'Trivia', simulation: 'Simulation', multiplayer: 'Multiplayer', converter: 'Converters',
        generator: 'Generators', calculator: 'Calculators', image: 'Image', audio: 'Audio', video: 'Video',
        text: 'Text', developer: 'Developer', educational: 'Learning', utility: 'Utilities', other: 'Other'
    };
    // Picked by hand, in data/home.json, and shown in the order they stand there.
    const LISTS = {'five-minutes': {name: 'Five minutes to kill', ids: home.five_minutes || []}};
    const kindName = k => KINDS[k] ? KINDS[k].name : OLD_KINDS[k];
    const inKind = (x, k) => KINDS[k] ? x.category === k : (x.categories || x.tags || []).includes(k);
    const DEFAULTS = {type: 'all', filter: null, kind: null, tag: null, list: null, sort: 'newest', search: ''};

    // Guard against feedback loops: while we're restoring from the URL we must
    // not write back to it (that would clobber the entry we just navigated to).
    let restoringFromURL = false;
    // Search fires on every keystroke — those get replaceState so the back
    // button doesn't have to walk through each character. Discrete actions
    // (clicking a tag, a type, a sort pill) get a real history entry.
    let urlWriteMode = 'push';

    function stateToQuery() {
        const p = new URLSearchParams();
        if (state.search) p.set('q', state.search);
        if (state.type !== 'all') p.set('type', state.type);
        if (state.filter) p.set('filter', state.filter);
        if (state.kind) p.set('kind', state.kind);
        if (state.play.length) p.set('play', state.play.join(','));
        if (state.tag) p.set('tag', state.tag);
        if (state.list) p.set('list', state.list);
        if (state.sort !== 'newest') p.set('sort', state.sort);
        const s = p.toString();
        return s ? '?' + s : '';
    }

    function readStateFromURL(query = location.search) {
        const p = new URLSearchParams(query);
        const pick = (v, allowed, fallback) => allowed.includes(v) ? v : fallback;
        state.search = p.get('q') || DEFAULTS.search;
        state.type = pick(p.get('type'), TYPES, DEFAULTS.type);
        state.filter = pick(p.get('filter'), FILTERS, DEFAULTS.filter);
        state.sort = pick(p.get('sort'), SORTS, DEFAULTS.sort);
        state.kind = pick(p.get('kind'), [...Object.keys(KINDS), ...Object.keys(OLD_KINDS)], DEFAULTS.kind);
        state.play = (p.get('play') || '').split(',').filter((k, i, a) => PLAY[k] && a.indexOf(k) === i);
        state.tag = p.get('tag') || DEFAULTS.tag;   // free-form: tags come from data
        state.list = pick(p.get('list'), Object.keys(LISTS), DEFAULTS.list);
        state.limit = PAGE();
        // Only its own keys count; ?travel=… belongs to the time travel bar (timeline.js).
        return ['q', 'type', 'filter', 'kind', 'play', 'tag', 'list', 'sort'].some(k => p.has(k));
    }

    function syncURL() {
        if (restoringFromURL) return;
        const url = location.pathname + stateToQuery().replace(/%2C/g, ',') + location.hash;
        // Don't spam identical entries (e.g. re-clicking the active sort pill).
        if (url === location.pathname + location.search + location.hash) return;
        try {
            history[urlWriteMode === 'replace' ? 'replaceState' : 'pushState']({arcadeFilters: true}, '', url);
        } catch (e) { /* file:// or sandboxed — filtering still works, just not shareable */
        }
    }

    function typeListHtml() {
        return `
      <li role="button" tabindex="0" data-type="all" class="on">All <span class="n">${all.length}</span></li>
      <li role="button" tabindex="0" data-type="tool">Tools <span class="n">${tools.length}</span></li>
      <li role="button" tabindex="0" data-type="game">Games <span class="n">${games.length}</span></li>`;
    }

    function specListHtml() {
        const newCount = all.filter(isNew).length;
        return `
      <li role="button" tabindex="0" data-filter="featured">★ Featured <span class="n">${featList.length}</span></li>
      <li role="button" tabindex="0" data-filter="ai">✦ Uses AI <span class="n">${aiCount}</span></li>
      <li role="button" tabindex="0" data-filter="new">+ New <span class="n">${newCount}</span></li>`;
    }

    const ofType = type => type === 'all' ? all : all.filter(x => x.type === type);

    // The categories of the chosen type; with both types, games first, then tools, each under its heading.
    function kindListHtml() {
        return ['game', 'tool'].filter(type => state.type === 'all' || state.type === type).map(type =>
            (state.type === 'all' ? `<li class="kind-head">${type === 'game' ? 'Games' : 'Tools'}</li>` : '') + Object.entries(KINDS).filter(([, c]) => c.type === type)
                .map(([k, c]) => `<li role="button" tabindex="0" data-kind="${k}">${esc(c.name)} <span class="n">${all.filter(x => x.category === k).length}</span></li>`).join('')).join('');
    }

    const playListHtml = () => state.type === 'tool' ? '' : Object.entries(PLAY)
        .map(([k, p]) => `<li role="button" tabindex="0" data-play="${k}">${p.name} <span class="n">${ofType('game').filter(p.has).length}</span></li>`).join('');

    let kindsShownFor = null;

    function buildKindLists() {
        if (kindsShownFor === state.type) return;
        kindsShownFor = state.type;
        html('kindList', kindListHtml());
        html('mfKind', kindListHtml());
        html('stripKind', kindListHtml());
        ['playList', 'mfPlay', 'stripPlay'].forEach(id => {
            html(id, playListHtml());
            const box = document.getElementById(id);
            (box.closest('.aside-group, .drawer-group') || box).hidden = !box.children.length;
        });
    }

    // Populate both containers. They're selector-distinct (#typeList vs #mfType).
    // CSS hides whichever container doesn't belong to the current breakpoint.
    function buildFilterLists() {
        const typeD = document.getElementById('typeList');
        const specD = document.getElementById('specList');
        const typeM = document.getElementById('mfType');
        const specM = document.getElementById('mfSpec');
        if (typeD) typeD.innerHTML = typeListHtml();
        if (specD) specD.innerHTML = specListHtml();
        if (typeM) typeM.innerHTML = typeListHtml();
        html('stripType', typeListHtml());
        if (specM) specM.innerHTML = specListHtml();
        reflectSelection();
    }

    function reflectSelection() {
        buildKindLists();
        // Update BOTH desktop and mobile copies so state is visually consistent.
        const mark = (el, on) => {
            el.classList.toggle('on', on);
            el.setAttribute('aria-pressed', String(on));
        };
        document.querySelectorAll('[data-type]').forEach(li => mark(li, li.dataset.type === state.type));
        document.querySelectorAll('[data-kind]').forEach(li => mark(li, li.dataset.kind === state.kind));
        document.querySelectorAll('[data-filter]').forEach(li => {
            mark(li, li.dataset.filter === state.filter);
        });
        document.querySelectorAll('[data-play]').forEach(li => mark(li, state.play.includes(li.dataset.play)));
        document.querySelectorAll('.pill-btn[data-sort]').forEach(b => {
            mark(b, b.dataset.sort === state.sort);
        });
    }

    // Hydrate from the incoming URL before anything renders, so a shared link
    // never flashes the unfiltered grid first.
    const hadURLState = readStateFromURL();
    buildFilterLists();          // reflectSelection() inside picks up the state

    // Count of active filters — shown as a dot on the burger button.
    function activeFilterCount() {
        let n = 0;
        if (state.type !== 'all') n++;
        if (state.filter) n++;
        if (state.kind) n++;
        n += state.play.length;
        if (state.tag) n++;
        if (state.list) n++;
        if (state.search) n++;
        return n;
    }

    function updateBurgerDot() {
        const b = document.getElementById('burger');
        const d = document.getElementById('burgerDot');
        if (!b || !d) return;
        const n = activeFilterCount();
        d.textContent = n;
        b.classList.toggle('has-filters', n > 0);
    }

    // ── Drawer open/close ──
    const drawer = document.getElementById('drawer');
    const backdrop = document.getElementById('drawerBackdrop');
    const burger = document.getElementById('burger');
    let lastFocusedBeforeDrawer = null;

    function openDrawer() {
        lastFocusedBeforeDrawer = document.activeElement;
        drawer.hidden = false;
        backdrop.hidden = false;
        drawer.removeAttribute('inert');
        // next frame so display change doesn't swallow the transition
        requestAnimationFrame(() => {
            drawer.classList.add('open');
            backdrop.classList.add('open');
        });
        burger.setAttribute('aria-expanded', 'true');
        document.body.classList.add('drawer-open');
        // Not the search field: on a phone its keyboard would cover the filters
        setTimeout(() => document.getElementById('drawerClose').focus(), 250);
    }

    function closeDrawer(opts) {
        drawer.classList.remove('open');
        backdrop.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('drawer-open');
        // Move focus out before making the drawer inert, so focus isn't trapped
        // on a now-inert element.
        if (lastFocusedBeforeDrawer && !(opts && opts.skipRefocus)) {
            try {
                lastFocusedBeforeDrawer.focus();
            } catch (e) {
            }
        }
        drawer.setAttribute('inert', '');
        // Match transition duration before hiding
        setTimeout(() => {
            drawer.hidden = true;
            backdrop.hidden = true;
        }, 250);
    }

    burger.addEventListener('click', () => {
        const isOpen = drawer.classList.contains('open');
        if (isOpen) closeDrawer(); else openDrawer();
    });
    document.getElementById('drawerClose').addEventListener('click', () => closeDrawer());
    backdrop.addEventListener('click', () => closeDrawer());

    // Escape to close, basic focus trap while open.
    document.addEventListener('keydown', e => {
        if (!drawer.classList.contains('open')) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            closeDrawer();
            return;
        }
        if (e.key === 'Tab') {
            const focusables = drawer.querySelectorAll('input, button, [tabindex="0"]');
            if (!focusables.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }
    });

    // Close drawer if viewport grows past mobile threshold (drawer is meaningless at desktop)
    MOBILE_Q.addEventListener('change', e => {
        if (!e.matches && drawer.classList.contains('open')) closeDrawer({skipRefocus: true});
    });

    // ── Helpers for applying filters from either surface ──
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

    function scrollToBrowse() {
        const el = document.getElementById('browse');
        if (!el) return;
        // account for sticky header
        const y = el.getBoundingClientRect().top + window.pageYOffset - 80;
        window.scrollTo({top: y, behavior: calm.matches ? 'auto' : 'smooth'});
    }

    function applyAndClose(opts) {
        reflectSelection();
        updateBurgerDot();
        apply();
        if (MOBILE_Q.matches && drawer.classList.contains('open')) {
            closeDrawer({skipRefocus: true});
            // After drawer slides out, scroll to browse so user sees the filtered result.
            setTimeout(() => scrollToBrowse(), 260);
        }
    }

    // Delegated click on filter li elements: sidebar, drawer, and the strip above the cards.
    const FILTER_LISTS = '#typeList, #specList, #kindList, #playList, #mfType, #mfSpec, #mfKind, #mfPlay, #stripType, #stripKind, #stripPlay';
    function onFilterClick(e) {
        const li = e.target.closest('li[role="button"]');
        if (!li) return;
        if (!li.closest(FILTER_LISTS)) return;

        if (li.dataset.type) {
            state.type = li.dataset.type;
            state.list = null;
            // What the other type does not have would leave an empty grid.
            if (state.kind && !ofType(state.type).some(x => inKind(x, state.kind))) state.kind = null;
            if (state.type === 'tool') state.play = [];
        } else if (li.dataset.filter) {
            state.filter = (state.filter === li.dataset.filter) ? null : li.dataset.filter;
        } else if (li.dataset.kind) {
            state.kind = (state.kind === li.dataset.kind) ? null : li.dataset.kind;
            // An old address or a hand-picked list ends with the first choice here.
            state.tag = state.list = null;
            if (KINDS[li.dataset.kind].type === 'tool') state.play = [];
        } else if (li.dataset.play) {
            const k = li.dataset.play;
            state.play = state.play.includes(k) ? state.play.filter(p => p !== k) : [...state.play, k];
            state.list = null;
            if (state.kind && (KINDS[state.kind] || {}).type === 'tool') state.kind = null;
        } else {
            return;
        }
        state.limit = PAGE();
        applyAndClose();
    }

    document.body.addEventListener('click', onFilterClick);

    // Keyboard: Enter/Space on role=button li
    document.body.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const li = e.target.closest('li[role="button"]');
        if (!li) return;
        if (!li.closest(FILTER_LISTS)) return;
        e.preventDefault();
        li.click();
    });

    // Sort pills
    document.querySelectorAll('.pill-btn[data-sort]').forEach(b => b.addEventListener('click', () => {
        state.sort = b.dataset.sort;
        reflectSelection();
        apply();
    }));

    // ── Search (desktop header + mobile drawer) ──
    function syncSearchInputs(v, source) {
        ['srch', 'srchTop', 'srchMobile', 'srchBrowse'].forEach(id => {
            const el = document.getElementById(id);
            if (el && el !== source && el.value !== v) el.value = v;
        });
    }

    function onSearchInput(e) {
        state.search = e.target.value;
        state.limit = PAGE();
        syncSearchInputs(state.search, e.target);
        updateBurgerDot();
        urlWriteMode = 'replace';   // one history entry per search session, not per keystroke
        apply();
        // Bring the results up, unless the visitor is typing right above them.
        if (e.target.id === 'srchTop') scrollToBrowse();
    }

    document.getElementById('srchTop').addEventListener('input', onSearchInput);
    const srchElB = document.getElementById('srchBrowse');
    if (srchElB) srchElB.addEventListener('input', onSearchInput);
    const srchElM = document.getElementById('srchMobile');
    if (srchElM) {
        srchElM.addEventListener('input', onSearchInput);
        // Pressing Enter in the mobile search closes the drawer and jumps to results.
        srchElM.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                closeDrawer({skipRefocus: true});
                setTimeout(() => scrollToBrowse(), 260);
            }
        });
    }

    // ── The big search: hits right under it, the library below follows ──
    // A combobox: focus stays in the field, aria-activedescendant names the hit the arrows stand on.
    const find = document.getElementById('find');
    const field = document.getElementById('srch');
    const hits = document.getElementById('hits');
    const HITS = 7;
    let at = -1, gridTimer = 0;

    const hitOptions = () => [...hits.querySelectorAll('[role="option"]')];
    // The title says more than the description where it holds another name ("Falling Blocks" is Boogie Woogie).
    const hitLine = x => plain(x.title).toLowerCase() === name(x).toLowerCase() ? desc(x) : plain(x.title);

    function moveTo(n) {
        const list = hitOptions();
        at = list.length ? (n + list.length + 1) % (list.length + 1) : -1;   // one stop past the end: back in the field
        if (at === list.length) at = -1;
        list.forEach((o, i) => {
            o.classList.toggle('at', i === at);
            o.setAttribute('aria-selected', String(i === at));
        });
        if (at < 0) field.removeAttribute('aria-activedescendant');
        else {
            field.setAttribute('aria-activedescendant', list[at].id);
            list[at].scrollIntoView({block: 'nearest'});
        }
    }

    // What is left under the field, above a phone's keyboard
    function measureRoom() {
        const v = window.visualViewport;
        const bottom = v ? v.offsetTop + v.height : window.innerHeight;
        hits.style.setProperty('--room', Math.min(476, bottom - field.getBoundingClientRect().bottom - 14) + 'px');
    }

    function closeHits() {
        hits.hidden = true;
        field.setAttribute('aria-expanded', 'false');
        moveTo(-1);
    }

    function showHits() {
        const q = field.value.trim();
        if (!q) {
            set('hitsStatus', '');
            return closeHits();
        }
        const place = CatalogueSearch.place(q);
        let {list, fuzzy} = CatalogueSearch.find(all, q);
        if (place && fuzzy) list = [], fuzzy = false;   // what is close to "no wifi" is no answer beside the page itself
        const found = list.length + (place ? 1 : 0), count = found === 1 ? '1 match' : `${found} matches`;
        const waiting = !found && learn.asked && !learn.done;   // the words that may still find it are on their way
        set('hitsStatus', waiting ? '' : !found ? 'Nothing found' : fuzzy ? `No exact match, ${list.length} close` : count);
        const first = place ? `
      <a class="hit" role="option" id="hitPlace" tabindex="-1" aria-selected="false" href="${place.url}">
        <img src="img/android-chrome-192x192.png" alt="" width="44" height="44">
        <span style="min-width:0"><b>${place.title}</b><small>${place.line}</small></span>
      </a>` : '';
        hits.innerHTML = found ? first + (fuzzy ? '<p class="close" aria-hidden="true">No exact match. Closest:</p>' : '') + list.slice(0, HITS).map((x, i) => `
      <a class="hit" role="option" id="hit${i}" tabindex="-1" aria-selected="false" href="${href(x)}" target="_blank" rel="noopener">
        <img src="${img(x)}" alt="" width="44" height="44">
        <span style="min-width:0"><b>${esc(name(x))}</b><small>${esc(hitLine(x))}</small></span>
        <i class="${x.type}">${x.type}</i>
      </a>`).join('') + (list.length > HITS ? `<a class="hit all" role="option" id="hitAll" tabindex="-1" aria-selected="false" href="#browse">Show all ${list.length} ${fuzzy ? 'close matches' : 'matches'}</a>` : '')
            : waiting ? '<p>Searching…</p>' : `<p>Nothing found for “${esc(q)}”. Try another word, or look through <a href="games/">all games</a> or <a href="tools/">all tools</a>.</p>`;
        hits.scrollTop = 0;
        hits.hidden = false;
        field.setAttribute('aria-expanded', String(found > 0));
        measureRoom();
        moveTo(-1);
    }

    function searchLibrary() {
        clearTimeout(gridTimer);
        gridTimer = 0;
        // This field asks the whole catalogue, whatever was filtered before.
        Object.assign(state, {type: 'all', filter: null, kind: null, play: [], tag: null, list: null, search: field.value, limit: PAGE()});
        syncSearchInputs(state.search, field);
        reflectSelection();
        updateBurgerDot();
        urlWriteMode = 'replace';
        apply();
    }

    function showAllHits() {
        if (gridTimer) searchLibrary();
        closeHits();
        field.blur();   // puts a phone's keyboard away
        scrollToBrowse();
    }

    field.addEventListener('input', () => {
        showHits();
        clearTimeout(gridTimer);
        gridTimer = setTimeout(searchLibrary, 150);   // 345 cards need not be redrawn for every letter
    });
    field.addEventListener('keydown', e => {
        if (e.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (hits.hidden) showHits();
            if (hits.hidden) return;
            e.preventDefault();
            moveTo(at < 0 && e.key === 'ArrowUp' ? -2 : at + (e.key === 'ArrowDown' ? 1 : -1));
        } else if (e.key === 'Enter' && field.value.trim()) {
            e.preventDefault();
            const o = hitOptions()[at];
            if (o) o.click(); else showAllHits();
        } else if (e.key === 'Escape' && !hits.hidden) {
            e.preventDefault();   // the first Escape closes the hits, the next one empties the field
            closeHits();
        }
    });
    field.addEventListener('focus', () => {
        if (field.value.trim() && hits.hidden) showHits();
        // Up under the header, so that the hits fit between field and keyboard
        if (MOBILE_Q.matches) window.scrollTo({top: find.getBoundingClientRect().top + window.scrollY - document.querySelector('.hdr').offsetHeight - 8});
    });
    hits.addEventListener('click', e => {
        if (!e.target.closest('#hitAll')) return;
        e.preventDefault();
        showAllHits();
    });
    document.addEventListener('pointerdown', e => {
        if (!hits.hidden && !find.contains(e.target)) closeHits();
    });
    find.addEventListener('focusout', e => {
        if (e.relatedTarget && !find.contains(e.relatedTarget)) closeHits();
    });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => {
        if (!hits.hidden) measureRoom();
    });

    // The header offers a search only while the big one is out of sight.
    new IntersectionObserver(([e]) => document.querySelector('.hdr').classList.toggle('past-search', !e.isIntersecting),
        {rootMargin: '-60px 0px 0px'}).observe(find);
    document.getElementById('searchJump').addEventListener('click', () => field.focus());

    // Clear controls: every one of them clears everything, the search included
    function clearAll() {
        Object.assign(state, {type: 'all', filter: null, kind: null, play: [], tag: null, list: null, search: '', limit: PAGE()});
        syncSearchInputs('', null);
        reflectSelection();
        updateBurgerDot();
        apply();
    }

    ['filterBannerClear', 'drawerClear'].forEach(id =>
        document.getElementById(id).addEventListener('click', clearAll));

    // "Edit a PDF", "Card games" & co.: data-go holds the library's URL parameters. Without this script,
    // or opened in a new tab, they lead to games/ and tools/.
    document.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        readStateFromURL(a.dataset.go);
        syncSearchInputs(state.search, null);
        applyAndClose();
        scrollToBrowse();
    }));

    // ── Last used ──
    // The pages opened from here, in localStorage only. index.html draws the row (showRecent) before the first
    // paint; it is redrawn while the page is out of sight, so it never moves things under the visitor's finger.
    const RECENT = 'home.recent.v1';
    const byKey = new Map(all.map(x => [key(x), x]));

    function remember(x) {
        try {
            const old = JSON.parse(localStorage.getItem(RECENT) || '[]');
            const list = (Array.isArray(old) ? old : []).filter(r => r && r.k !== key(x) && byKey.has(r.k));
            list.unshift({k: key(x), n: name(x), i: x.screenshot.replace(/^\//, '')});
            localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 8)));
        } catch (e) { /* no storage, no row */ }
    }

    const noteLink = e => {
        if (e.type === 'auxclick' && e.button !== 1) return;
        const a = e.target.closest('a[href]');
        const m = a && !e.target.closest('.more-toggle') && a.href.match(/\/((?:games|tools)\/[^/?#]+)\.html/);
        if (m && byKey.has(m[1])) remember(byKey.get(m[1]));
    };
    document.addEventListener('click', noteLink);
    document.addEventListener('auxclick', noteLink);
    document.addEventListener('visibilitychange', () => { if (document.hidden) showRecent(); });
    window.addEventListener('pagehide', () => showRecent());
    document.getElementById('recentClear').addEventListener('click', () => {
        try { localStorage.removeItem(RECENT); } catch (e) { /* nothing was kept */ }
        showRecent();
        field.focus({preventScroll: true});
    });

    document.getElementById('loadmore').addEventListener('click', () => {
        state.limit += 2 * PAGE();
        apply()
    });

    function apply() {
        // Every mutation path funnels through here, so this is the one place the
        // URL needs to be kept in step.
        syncURL();
        urlWriteMode = 'push';

        let list = ofType(state.type).slice();
        if (state.filter === 'featured') list = list.filter(x => x.featured);
        else if (state.filter === 'ai') list = list.filter(x => x.aiPowered);
        else if (state.filter === 'new') list = list.filter(isNew);
        if (state.kind) list = list.filter(x => inKind(x, state.kind));
        state.play.forEach(k => { list = list.filter(x => x.type === 'game' && PLAY[k].has(x)); });
        if (state.tag) list = list.filter(x => (x.tags || []).includes(state.tag));
        const picked = state.list && LISTS[state.list].ids;
        if (picked) list = list.filter(x => x.type === 'game' && picked.includes(x.id));
        let fuzzy = false;
        const searching = !!state.search.trim();
        if (searching) ({list, fuzzy} = CatalogueSearch.find(list, state.search));   // best match first
        const newestPill = document.querySelector('.pill-btn[data-sort="newest"]');
        if (newestPill) newestPill.textContent = searching ? 'Best match' : picked ? 'Our order' : 'Newest';
        if (state.sort === 'newest' && !searching) list.sort((a, b) => picked ? picked.indexOf(a.id) - picked.indexOf(b.id) : new Date(b.date) - new Date(a.date));
        if (state.sort === 'updated') list.sort((a, b) => lastTouched(b) - lastTouched(a) || new Date(b.date) - new Date(a.date));
        if (state.sort === 'az') list.sort((a, b) => name(a).localeCompare(name(b)));
        if (state.sort === 'feat') list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || new Date(b.date) - new Date(a.date));

        set('browseTotal', list.length);
        const visibleCount = Math.min(list.length, state.limit);
        set('browseCount', visibleCount);
        const lm = document.getElementById('loadmore');
        lm.style.display = list.length > visibleCount ? '' : 'none';
        lm.textContent = `Load more ▾  (${list.length - visibleCount} remaining)`;

        // Filter banner above the grid
        const banner = document.getElementById('filterBanner');
        banner.setAttribute('aria-live', document.activeElement === field ? 'off' : 'polite');   // the hits speak for themselves
        const bannerText = document.getElementById('filterBannerText');
        const summary = [];
        if (state.type !== 'all') summary.push(state.type.toUpperCase() + 'S');
        if (state.filter) summary.push(state.filter.toUpperCase());
        if (state.kind) summary.push(kindName(state.kind).toUpperCase());
        state.play.forEach(k => summary.push(PLAY[k].name.toUpperCase()));
        if (state.tag) summary.push(state.tag.toUpperCase());
        if (state.list) summary.push(LISTS[state.list].name.toUpperCase());
        if (searching) summary.push(fuzzy ? `No exact match for "${state.search}", closest` : `SEARCH: "${state.search}"`);
        if (summary.length) {
            bannerText.textContent = summary.join(' · ');
            banner.classList.add('vis');
        } else {
            banner.classList.remove('vis');
        }

        // SEO: render ALL matched items, hide overflow.
        render(list, visibleCount);
    }

    function render(list, visibleCount) {
        if (!list.length) {
            html('cards', `<div class="empty" style="grid-column:1/-1">GAME OVER<br><span class="sub">No entries match · try clearing filters</span></div>`);
            return;
        }
        html('cards', list.map((x, i) => {
            const tags = [];
            tags.push(`<span class="cab-tag ${x.type}">${x.type.toUpperCase()}</span>`);
            if (x.aiPowered) tags.push('<span class="cab-tag ai">AI</span>');
            if (x.featured) tags.push('<span class="cab-tag star">★</span>');
            if (isNew(x)) tags.push('<span class="cab-tag new">NEW</span>');
            const cat = (KINDS[x.category] || {name: ''}).name;
            const hiddenCls = i >= visibleCount ? ' hidden' : '';
            return `<a class="cab${hiddenCls}" href="${href(x)}" target="_blank" rel="noopener" aria-label="${esc(name(x))}">
        <div class="cab-img">
          <div class="cab-corner">${tags.join('')}</div>
          <img src="${img(x)}" alt="" width="320" height="200" loading="lazy">
        </div>
        <div class="cab-body">
          <div class="cab-title">${esc(name(x))}</div>
          <div class="cab-desc">${esc(desc(x))}</div>
          <div class="cab-footer">
            <span class="cat">${esc(cat)}</span>
            <span class="play">▶ OPEN</span>
          </div>
        </div>
      </a>`;
        }).join(''));
        augmentDescriptions(document.getElementById('cards'));
    }

    // ── Read-more toggles ─────────
    // Add a "more" button only to descriptions that are actually clipped.
    // Detection is layout-based (scrollHeight > clientHeight), so it adapts to
    // card width, font loading, and viewport without guessing text length.
    function augmentDescriptions(scope) {
        if (!scope) return;
        // Two-phase to avoid forced reflow (layout thrashing): first read all
        // geometry, then perform all DOM writes. Interleaving reads and writes
        // forces the browser to re-layout on every iteration.
        const toClip = [];
        scope.querySelectorAll('.cab-desc').forEach(d => {
            if (d.classList.contains('expanded')) return;
            if (d.nextElementSibling && d.nextElementSibling.classList.contains('more-toggle')) return;
            if (d.scrollHeight - d.clientHeight < 2) return; // not clipped (read phase)
            toClip.push(d);
        });
        toClip.forEach(d => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'more-toggle';
            btn.textContent = 'More';
            btn.setAttribute('aria-expanded', 'false');
            d.insertAdjacentElement('afterend', btn); // write phase
        });
    }

    // Toggle expand/collapse without triggering the card's link navigation.
    document.addEventListener('click', e => {
        const btn = e.target.closest('.more-toggle');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const desc = btn.previousElementSibling;
        if (!desc) return;
        const open = desc.classList.toggle('expanded');
        btn.classList.toggle('open', open);
        btn.textContent = open ? 'Less' : 'More';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    // Re-evaluate clamps when fonts finish loading or the viewport changes width.
    function reAugmentAll() {
        augmentDescriptions(document.getElementById('cards'));
    }

    if (document.fonts && document.fonts.ready) document.fonts.ready.then(reAugmentAll);
    let raf;
    window.addEventListener('resize', () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(reAugmentAll);
    });

    // ── Toolshed ─────────
    const toolsSorted = [...tools].sort((a, b) => name(a).localeCompare(name(b)));
    html('ledger', toolsSorted.map((x, i) => {
        return `<a class="ledger-row" href="${href(x)}" target="_blank" rel="noopener" aria-label="${esc(name(x))}">
      <span class="idx">${String(i + 1).padStart(3, '0')}</span>
      <span class="t">${esc(name(x))}</span>
      <span class="c">${esc((KINDS[x.category] || {name: ''}).name)}</span>
      <span class="go">OPEN ↗</span>
    </a>`;
    }).join(''));

    // Folded; a link to #toolshed opens it.
    const openShed = () => { if (location.hash === '#toolshed') document.getElementById('fold').open = true; };
    openShed();
    window.addEventListener('hashchange', openShed);
    document.querySelectorAll('a[href="#toolshed"]').forEach(a => a.addEventListener('click', () => { document.getElementById('fold').open = true; }));

    // ── Without a connection ─────────
    // Says so, leads to offline/, and lets Random open only what is on this device (sw.js, offline/). `here`: the games there, null while online.
    let here = null;
    async function net() {
        const off = !navigator.onLine, note = document.getElementById('offNote');
        set('topNet', off ? 'OFFLINE' : 'ONLINE');
        note.hidden = !off;
        if (!off) return here = null;
        here = new Set();
        try {
            for (const c of ['kept', 'opened']) for (const q of await (await caches.open(c)).keys()) {
                const path = new URL(q.url).pathname;
                if (games.some(g => path === '/games/' + g.id + '.html')) here.add(path);
            }
        } catch (e) { /* no storage: nothing is here */ }
        note.innerHTML = here.size ? `<b>You are offline.</b> ${here.size === 1 ? '1 game opens' : here.size + ' games open'} here all the same: see which` : '<b>You are offline.</b> No game is on this device yet';
    }
    net();
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    // A picture that was not saved: the showcase falls back to the game's small one, any other leaves its place empty.
    const mend = img => {
        const own = img.closest('.show a[href]'), g = own && games.find(x => own.getAttribute('href').includes('games/' + x.id + '.html'));
        if (g && !img.dataset.mended) { img.dataset.mended = 1; img.removeAttribute('srcset'); img.src = g.screenshot; } else img.style.visibility = 'hidden';
    };
    document.addEventListener('error', e => { if (e.target.localName === 'img') mend(e.target); }, true);
    document.querySelectorAll('img').forEach(i => { if (i.complete && i.getAttribute('src') && !i.naturalWidth && !i.dataset.mended) mend(i); });

    // ── Random ─────────
    // Always a game: somebody who presses this wants to play, not to land in a unit converter.
    const lucky = () => {
        const from = here && here.size ? games.filter(g => here.has('/games/' + g.id + '.html')) : games;
        const x = from[Math.floor(Math.random() * from.length)];
        remember(x);
        window.open(href(x), '_blank');
    };
    const lb1 = document.getElementById('luckyBtn');
    if (lb1) lb1.addEventListener('click', lucky);
    const lb2 = document.getElementById('luckyBtn2');
    if (lb2) lb2.addEventListener('click', lucky);
    const lbM = document.getElementById('luckyBtnM');
    if (lbM) lbM.addEventListener('click', () => {
        lucky();
        closeDrawer({skipRefocus: true});
    });

    // keyboard shortcut /
    document.addEventListener('keydown', e => {
        if (e.key === '/' && document.activeElement.tagName !== 'INPUT') {
            e.preventDefault();
            const top = document.getElementById('srchTop');
            if (drawer.classList.contains('open')) document.getElementById('srchMobile').focus();
            else (getComputedStyle(top).visibility === 'visible' && top.offsetParent ? top : field).focus();
        }
    });

    set('hiScoreRow', `NEWEST · ${name(all.reduce((a, b) => new Date(b.date) > new Date(a.date) ? b : a)).toUpperCase()}`);

    // Back/forward: re-read the URL and rebuild the view from it.
    window.addEventListener('popstate', () => {
        restoringFromURL = true;
        readStateFromURL();
        syncSearchInputs(state.search, null);
        reflectSelection();
        updateBurgerDot();
        apply();
        restoringFromURL = false;
    });

    // The everyday words for what each page does are 28 KB on the line, so only who searches loads them. The hits are
    // there before; with the words they are gone through once more, unless an arrow key stands on one of them already.
    const learn = () => learn.asked ||= fetch('data/search_words.json').then(r => r.json()).then(words => {
        CatalogueSearch.learn(words);
        if (!state.search.trim()) return;
        urlWriteMode = 'replace';
        apply();
    }).catch(() => { /* the names alone find most of it */ }).finally(() => {
        learn.done = true;
        if (!hits.hidden && at < 0) showHits();
    });
    ['srch', 'srchTop', 'srchMobile', 'srchBrowse'].forEach(id => ['focus', 'input'].forEach(t => document.getElementById(id)?.addEventListener(t, learn)));

    // First paint: seed the inputs from the URL and normalise the address bar
    // (replaceState, so we don't push a bogus entry on top of the landing page).
    const early = !hadURLState && field.value;   // typed before the catalogue had arrived
    if (early) state.search = early;
    syncSearchInputs(state.search, null);
    urlWriteMode = 'replace';
    apply();
    updateBurgerDot();
    if (early) showHits();
    if (state.search) learn();

    // A shared link points at a filtered result set — land the reader on it.
    if (hadURLState && !location.hash) {
        requestAnimationFrame(() => scrollToBrowse());
    }
})();
