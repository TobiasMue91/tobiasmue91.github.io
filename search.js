// Catalogue search, shared by the home page (arcade.js) and 404.html.
//
// CatalogueSearch.find(entries, query) -> {list, fuzzy}: entries that contain every word of
// the query, best match first. A word counts most in the title, then in the file name, the
// kind and tags, then the description, so "pdf" lists the PDF tools before a page that only
// mentions one. If nothing contains all the words, words one or two typos away are tried
// and `fuzzy` is true.
// Test: node test/catalogue_search.mjs
(function (root) {
    // Words people add to a query that say nothing about which page they want.
    const FILLER = new Set(['a', 'an', 'the', 'to', 'for', 'of', 'and', 'or', 'with', 'in', 'my',
        'free', 'online', 'browser', 'web', 'app']);
    const TYPE_WORDS = {game: 'game', games: 'game', tool: 'tool', tools: 'tool'};
    // Names a page is looked for under but does not carry in its own title or description.
    const ALIASES = {
        blockdrop: 'tetris falling blocks', catchcircle: 'catch circle', whac: 'whack a mole',
        qr_generator: 'barcode', archive_tool: 'zip rar 7z tar unzip', minify: 'compress',
        solitaire: 'klondike patience', reversi: 'othello', suika: 'watermelon',
        duck_hunt: 'shooting', monkeytype: 'wpm typing speed', mastermind: 'bulls and cows',
        image_background_remover: 'transparent cutout', everything_converter: 'file converter heic mp3 mp4 mov docx jpg png webp',
        image_converter: 'jpg jpeg png webp gif', scatter: 'pacman', tic_tac_toe_mp: 'tik tak toe', number_to_words_converter: 'numwords',
        expense_splitter: 'splitwise tricount settle up debts bill whom roommates travel shared costs',
        pdf_merger: 'combine join', image_compressor: 'shrink reduce', image_resizer: 'shrink scale', audio_cutter: 'trim mp3',
        online_video_editor: 'video maker movie maker merge videos capcut clipchamp imovie',
        video_cutter: 'trim shorten', prompt_injection_sanitizer: 'scanner checker jailbreak invisible zero width characters ascii smuggling'
    };

    const norm = s => String(s || '').replace(/&amp;/g, '&').toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const words = s => norm(s).match(/[\p{L}\p{N}]+/gu) || [];
    const stem = w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;

    const indexed = new WeakMap();

    function index(x) {
        let i = indexed.get(x);
        if (!i) {
            i = {
                title: words(x.title),
                id: words(String(x.id || '').replace(/_/g, ' ') + ' ' + (ALIASES[x.id] || '')),
                tags: words([...(x.categories || []), ...(x.tags || [])].join(' ')),
                desc: words(x.description)
            };
            indexed.set(x, i);
        }
        return i;
    }

    // Best score of one query word in one list of words: whole word, start of a word, inside one.
    // Two and three letters only count at the start, or "art" would find every "start".
    function fieldScore(list, w, whole, start, inside) {
        let best = 0;
        for (const c of list) {
            if (c === w || stem(c) === w) return whole;
            if (c.startsWith(w)) best = Math.max(best, start);
            else if (w.length > 3 && c.includes(w)) best = Math.max(best, inside);
        }
        return best;
    }

    function near(a, b) {
        const max = a.length > 7 ? 2 : a.length > 3 ? 1 : 0;
        if (!max || Math.abs(a.length - b.length) > max || a[0] !== b[0]) return false;
        // Edit distance in which two swapped letters are one typo.
        let before = null, prev = Array.from({length: b.length + 1}, (_, j) => j);
        for (let i = 1; i <= a.length; i++) {
            const row = [i];
            for (let j = 1; j <= b.length; j++) {
                row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
            }
            before = prev;
            prev = row;
        }
        return prev[b.length] <= max;
    }

    function wordScore(i, w, fuzzy) {
        const s = Math.max(
            fieldScore(i.title, w, 100, 60, 30),
            fieldScore(i.id, w, 70, 45, 25),
            fieldScore(i.tags, w, 25, 20, 0),
            fieldScore(i.desc, w, 12, 8, 3));
        if (s || !fuzzy) return s;
        if ([...i.title, ...i.id].some(c => near(w, c))) return 20;
        return 0;
    }

    function find(entries, query) {
        const all = [...new Set(words(query))];
        let type = null;
        let terms = all.filter(w => !FILLER.has(w));
        const named = terms.filter(w => !TYPE_WORDS[w]);
        if (named.length && named.length < terms.length) type = TYPE_WORDS[terms.find(w => TYPE_WORDS[w])];
        // "games" on its own is a wish for the games, not for the word.
        if (terms.length && !named.length) return {list: entries.filter(x => x.type === TYPE_WORDS[terms[0]]), fuzzy: false};
        if (named.length) terms = named;
        if (!terms.length) terms = all;
        terms = terms.map(stem);
        if (!terms.length) return {list: [...entries], fuzzy: false};

        const run = fuzzy => entries.map((x, n) => {
            const i = index(x);
            let score = 0;
            for (const w of terms) {
                const s = wordScore(i, w, fuzzy);
                if (!s) return null;
                score += s;
            }
            // The more of the title the query covers, the likelier it is the page itself: "timer"
            // is Timer before Pomodoro Timer.
            const said = c => terms.includes(stem(c)) || (fuzzy && terms.some(w => near(w, c)));
            score += 30 * i.title.filter(said).length / (i.title.length || 1);
            if (norm(x.id).split('_').every(said)) score += 20;
            // "card game" leans towards games without hiding the tools.
            if (type && x.type === type) score += 90;
            return {x, n, score};
        }).filter(Boolean).sort((a, b) => b.score - a.score
            || String(b.x.date).localeCompare(String(a.x.date)) || a.n - b.n).map(r => r.x);

        const list = run(false);
        if (list.length) return {list, fuzzy: false};
        const loose = run(true);
        return {list: loose, fuzzy: loose.length > 0};
    }

    // What an entry is about, for util/related.mjs: its words by field, names people search it by included.
    const terms = x => { const i = index(x); return {title: i.title.map(stem), id: i.id.map(stem), desc: i.desc.map(stem)}; };

    root.CatalogueSearch = {find, terms};
})(typeof globalThis !== 'undefined' ? globalThis : window);
