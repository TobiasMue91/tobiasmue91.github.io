/* The site's daily games in one place: which exist, which five are today's set, and what the visitor has
   already done. Every game keeps its own save in localStorage on this same domain; this file only reads those
   saves (read(), one per game) and never writes to them. Its own key, daily.v1, holds one thing: on which day
   which daily was finished, for the streak. Used by daily/index.html and the strip on the homepage.
   A game that changes its save format needs its read() changed too: npm run test:daily opens every game
   with a sample save and checks that both sides still understand each other. */
(function (root) {
    const DAY = 864e5, KEY = 'daily.v1', FIRST = '2026-12-22';
    const pad = n => String(n).padStart(2, '0');
    const localKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const utcKey = d => d.toISOString().slice(0, 10);
    const utc = key => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
    const shift = (key, n) => utcKey(new Date(utc(key) + n * DAY));
    const between = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
    const num = key => +key.replace(/-/g, '');
    const fmt = n => Number(n).toLocaleString('en-US');
    const clock = s => Math.floor(s / 60) + ':' + pad(Math.floor(s % 60));
    const s1 = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many || one + 's');

    // read(store, day) -> null (untouched), {open: true, text} (begun) or {done: true, text, lost?}
    const done = (text, lost) => ({done: true, text, lost: !!lost});
    const open = text => ({open: true, text: text || 'Started'});
    const points = v => v > 0 ? done(s1(v, 'point')) : null;

    const GAMES = [
        // words
        {id: 'wordle', name: 'Wordle', group: 'word', link: () => '?daily', read(s, day) {
            const g = s.json('proof.v1').daily;
            if (!g || g.day !== between('2024-01-01', day) || !g.rows || !g.rows.length) return null;
            return g.done ? done((g.won ? g.rows.length : 'X') + '/6', !g.won) : open(s1(g.rows.length, 'guess', 'guesses'));
        }},
        {id: 'hangman', name: 'Hangman', group: 'word', link: () => '?daily', read(s, day) {
            const g = s.json('lastwords').daily;
            if (!g || g.no !== between('2026-10-01', day) + 1 || !g.guesses || !g.guesses.length) return null;
            const marks = g.guesses.filter(l => !g.word.includes(l)).length;
            if ([...g.word].every(l => g.guesses.includes(l))) return done(marks ? 'Saved, ' + s1(marks, 'miss', 'misses') : 'Saved, no misses');
            return marks >= 6 ? done('Hanged', true) : open(s1(marks, 'miss', 'misses'));
        }},
        {id: 'word_search', name: 'Word Search', group: 'word', link: day => '#day:' + day, read(s, day) {
            const o = s.json('highlight.v1'), k = 'day:' + day, a = (o.solved || {})[k], p = (o.progress || {})[k];
            return a ? done(clock(a.t)) : p && p.found && p.found.length ? open(s1(p.found.length, 'word')) : null;
        }},
        // logic
        {id: 'mastermind', name: 'Mastermind', group: 'logic', link: () => '?daily', read(s, day) {
            const g = s.json('mm.daily');
            if (g.date !== day || !g.rows || !g.rows.length) return null;
            return g.over ? done((g.won ? g.rows.length : 'X') + '/10', !g.won) : open(s1(g.rows.length, 'row'));
        }},
        {id: 'lights_out', name: 'Lights Out', group: 'logic', read(s, day) {
            const d = ((s.json('bedtime').daily || {}).done || {})[day];
            return d ? done(s1(d.m, 'move')) : null;
        }},
        {id: 'lumenwright', name: 'Laser Puzzle', group: 'logic', link: day => '?daily=' + day, read(s, day) {
            const d = (s.json('lumenwright.v2').daily || {})[day];
            return d ? done(s1(d[0], 'move') + ', par ' + d[1]) : null;
        }},
        {id: 'nonogram', name: 'Nonogram', group: 'logic', link: () => '?daily', read(s, day) {
            return s.json('tesserae.v1').dailyDone === day ? done('Solved') : null;
        }},
        {id: 'sudoku', name: 'Sudoku', group: 'logic', link: () => '?daily', read(s, day) {
            const t = s.json('sudoku.v2.days')[day], kept = s.json('sudoku.v2.kept');
            if (t != null) return done(clock(t));
            const g = [s.json('sudoku.v2.save'), ...(Array.isArray(kept) ? kept : [])].find(g => g && g.day === day);
            return g && g.grid.some((v, i) => v && !g.given[i]) ? open(g.grid.filter(v => !v).length + ' left') : null;
        }},
        {id: 'water_sort', name: 'Water Sort', group: 'logic', link: () => '?daily', read(s, day) {
            const o = s.json('glassact.v1'), d = (o.days || {})[day], n = ((o.games || {})['d' + day] || []).filter(Array.isArray).length;
            return d ? done(s1(d.p, 'pour')) : n ? open(s1(n, 'pour')) : null;
        }},
        {id: 'color_flood', name: 'Color Flood', group: 'logic', link: () => '?daily', read(s, day) {
            const d = ((s.json('colorFlood.v2').daily || {}).results || {})[day];
            return d ? done(s1(d.moves, 'move') + ' ' + '★'.repeat(d.stars)) : null;
        }},
        {id: 'number_guess', name: 'Guess the Number', group: 'logic', link: () => '?daily', read(s, day) {
            const o = s.json('tumbler'), line = (o.days || {})[day], d = o.daily;
            if (line) return done(s1([...line].filter(c => c !== '🟥').length, 'safe') + ' opened');
            return d && d.date === day && d.run && d.run.log && d.run.log.length ? open(s1(d.run.log.length, 'safe')) : null;
        }},
        {id: 'glyphgate', name: 'Glyphgate', group: 'logic', link: () => '?daily', utc: true, read(s, day) {
            const n = (s.json('glyphgate.v2').best || {})['daily-' + day];
            return n != null ? done(s1(n, 'test')) : null;
        }},
        {id: 'escape_the_maze', name: 'Escape the Maze', group: 'logic', link: () => '?daily', read(s, day) {
            return (s.json('escape_the_maze_v2').daily || {})[day] ? done('Escaped') : null;
        }},
        {id: 'five_rungs', name: 'Five Rungs', group: 'logic', utc: true, read(s, day) {
            const r = Object.values(s.json('fiveRungs.v1')[day] || {});
            const over = r.filter(x => x && x.st !== 'open').length, won = r.filter(x => x && x.st === 'won').length;
            return over >= 5 ? done(won + '/5 solved') : r.length ? open(over + '/5 done') : null;
        }},
        // knowledge and nerve
        {id: 'who_wants_to_be_a_millionaire', name: 'Hot Seat', group: 'wits', link: () => '?daily', read(s, day) {
            const d = s.json('hotSeat.v1').daily;
            return d && d.day === day ? done('$' + fmt(d.payout)) : null;
        }},
        {id: 'color_guessing_game', name: 'Color Guessing', group: 'wits', read(s, day) {
            const e = (s.json('sixdigits.v1').days || {})[day];
            if (!e || !e.r || !e.r.length) return null;
            return e.r.length >= 5 ? done((Math.round(e.r.reduce((a, x) => a + x.s, 0) * 10) / 10) + ' points') : open(e.r.length + '/5');
        }},
        {id: 'family_feud', name: 'We Asked 100', group: 'wits', link: () => '?daily', read(s, day) {
            const d = s.json('weAsked100.v1').daily;
            return d && d.day === day ? done(d.score + ' to ' + d.opp, d.score < d.opp) : null;
        }},
        {id: 'mystery_ai', name: 'Under the Lamp', group: 'wits', read(s, day) {
            const o = s.json('underTheLamp.v1'), n = between('2026-01-01', day);
            const seed = 1000 + (((n * 7919) % 9000) + 9000) % 9000, a = (o.solved || {})[seed];
            return a ? done(a.rank) : (o.cases || {})[seed] ? open('On the case') : null;
        }},
        {id: 'one_evening', name: 'One Evening', group: 'wits', read(s, day) {
            const o = s.json('oneEvening.v1'), a = (o.days || {})[day], n = (o.cur || {}).no === between('2026-12-21', day) ? o.cur.heard.length : 0;
            return a ? done(a.won ? 'Solved in ' + clock(a.secs) : 'Got away', !a.won) : n ? open(s1(n, 'talk') + ' overheard') : null;
        }},
        {id: 'brain_training', name: 'Brain Training', group: 'wits', read(s, day) {
            const g = s.json('hanamaru.v1'), d = (g.days || {})[day], c = g.cur;
            return d ? done('Brain age ' + d.age) : c && c.day === day && c.parts && c.parts.length ? open(c.parts.length + ' of 3 sheets') : null;
        }},
        {id: 'two_truths_one_lie', name: 'Two Truths & a Lie', group: 'wits', link: () => '?daily', read(s, day) {
            const d = s.json('twoTruths.v2').daily;
            return d && d.day === day ? done(d.results.filter(Boolean).length + '/' + d.results.length) : null;
        }},
        {id: 'death_by_ai', name: 'Death by AI', group: 'wits', read(s, day) {
            const d = s.json('deathByAI.v2').daily;
            return d && d.day === day ? done(d.grid.filter(Boolean).length + '/7 survived', !d.won) : null;
        }},
        {id: 'aye_or_nay', name: 'Aye or Nay', group: 'wits', read(s, day) {
            const best = +s.get('ayeOrNay.best.' + num(day)), g = s.json('ayeOrNay.game'), n = g.seed === num(day) ? (g.log || []).length : 0;
            return best || n >= 6 ? done(best + ' of 5 ayes', best < 4) : n ? open(s1(n, 'speech', 'speeches')) : null;
        }},
        // cards, dice and a steady hand
        {id: 'yahtzee', name: 'Yahtzee', group: 'table', link: () => '?daily', read(s, day) {
            const d = s.json('yacht.v1').daily;
            if (!d || d.date !== day) return null;
            return d.done ? done(s1(d.score, 'point')) : d.game && d.game.turn ? open('Turn ' + (d.game.turn + 1) + '/13') : null;
        }},
        {id: 'nine_holes', name: 'Mini Golf', group: 'table', link: () => '?daily', read(s, day) {
            const o = s.json('nineholes.v2'), b = (o.best || {})['day-' + day], p = o.progress;
            if (b) return done(s1(b.total, 'stroke') + ', par ' + b.par);
            return p && p.seed === 'day-' + day ? open(s1((p.scores || []).length, 'hole')) : null;
        }},
        {id: 'freecell', name: 'FreeCell', group: 'table', link: () => '?daily', read(s, day) {
            const o = s.json('gptgames.freecell.v2'), t = (o.doneDays || {})[day];
            return t != null ? done(clock(t)) : null;
        }},
        {id: 'mahjong_solitaire', name: 'Mahjong Solitaire', group: 'table', link: () => '?daily', read(s, day) {
            const o = s.json('smallhours.v1'), d = (o.days || {})[day], g = o.daily;
            return d ? done(clock(d.t)) : g && g.day === day && g.log && g.log.length ? open(s1(g.log.length, 'move')) : null;
        }},
        {id: 'bingo', name: 'Bingo', group: 'table', read(s, day) {
            const v = s.get('eyesdown-daily-' + num(day));
            return v != null ? done(s1(+v, 'point')) : null;
        }},
        {id: 'sunset_hoops', name: 'Basketball', group: 'table', utc: true, read(s, day) {
            return points(Math.max(...['', '1.', '2.'].map(x => +s.get('hoops3.' + x + 'Daily' + day) || 0)));
        }},
        {id: 'alphabet', name: 'Alphabet Typing', group: 'table', read(s, day) {
            const d = s.json('gptgames.alphabet.v2').daily;
            return d && d.key === day && d.best ? done(d.best.time.toFixed(2) + ' s') : null;
        }},
        {id: 'curling', name: 'Curling', group: 'table', link: () => '?day', read(s, day) {
            const d = (s.json('bonspiel').days || {})[day];
            if (!d || !d.tries || !d.tries.length) return null;
            const best = Math.max(...d.tries), text = best + ' of ' + d.par + ' with one stone';
            return best >= d.par || d.tries.length >= 3 ? done(text, best < d.par) : open(s1(d.tries.length, 'try', 'tries'));
        }},
        {id: 'darts', name: 'Darts', group: 'table', link: () => '?daily', read(s, day) {
            const o = s.json('oche.v1'), d = o.daily, g = o.game;
            if (d && d.day === day && d.done) return done(d.won ? 'Out in ' + s1(d.darts, 'dart') : fmt(d.left) + ' left', !d.won);
            return g && g.mode === 'daily' && g.day === day && g.n && g.n[0] ? open(s1(g.n[0], 'dart')) : null;
        }},
        {id: 'jigsaw', name: 'Jigsaw Puzzle', group: 'table', link: () => '?daily', read(s, day) {
            const d = (s.json('lastpiece.v1').days || {})[day], p = s.json('lastpiece.save.day:' + day);
            if (d) return done(s1(d.n, 'piece') + ' in ' + clock(d.t));
            const n = p.b ? p.b.length + p.l.reduce((a, l) => a + (l[3].length > 1 ? l[3].length : 0), 0) : 0;
            return n ? open(n + ' of ' + s1(p.c * p.r, 'piece')) : null;
        }},
        // arcade
        {id: '2048', name: '2048', group: 'arcade', link: () => '?daily', read(s, day) {
            const o = s.json('g2048'), v = (o.daily || {})[day], g = o.game;
            if (!v) return null;
            return g && g.seed === 'daily-' + day && !g.over && g.score >= v ? open(s1(v, 'point')) : done(s1(v, 'point'));
        }},
        {id: 'blockdrop', name: 'Falling Blocks', group: 'arcade', link: () => '?daily', read: (s, day) => points((s.json('boogie-woogie').daily || {})[day])},
        {id: 'bubble_shooter', name: 'Bubble Shooter', group: 'arcade', read: (s, day) => points(+s.get('plink:day' + num(day)))},
        {id: 'flappy_bird', name: 'Flappy Bird', group: 'arcade', link: () => '?daily', utc: true, read(s, day) {
            const d = s.json('fugue.v1').daily;
            return d && d.key === day && d.played ? done(s1(d.best, 'point')) : null;
        }},
        {id: 'duck_hunt', name: 'Duck Hunt', group: 'arcade', link: () => '?daily', read(s, day) {
            const d = s.json('flyway.v1').daily;
            return d && d.date === day ? done(s1(d.best, 'point')) : null;
        }},
        {id: 'moorhuhn', name: 'Moor Chicken', group: 'arcade', link: () => '?daily', read(s, day) {
            const d = s.json('moorhuhn.v2').day;
            return d && d.d === day ? done(s1(d.best, 'point')) : null;
        }},
        {id: 'emoji_puzzle_mania', name: 'Peel & Seek', group: 'arcade', link: () => '?daily', read: (s, day) => points((s.json('peelAndSeek').daily || {})[day])},
        {id: 'peggle', name: 'Peg Fever', group: 'arcade', link: () => '?daily', read(s, day) {
            const o = s.json('pegfever.v2'), d = (o.days || {})[day], g = o.game;
            if (d && d.w) return done(s1(d.s, 'point'));
            return d ? open(s1(d.l, 'peg') + ' short') : g && g.mode === 'daily' && g.id === num(day) ? open() : null;
        }},
        {id: 'blind_crest', name: 'Racing Game', group: 'arcade', link: () => '?daily', read(s, day) {
            const d = (s.json('blind_crest.v3').days || {})[day];
            return d && d.t > 0 ? done(clock(d.t / 1000) + '.' + String(d.t % 1000).padStart(3, '0')) : null;
        }},
        {id: 'redshift', name: 'Marble Slalom', group: 'arcade', utc: true, read(s, day) {
            const t = +s.get('redshift.rift.' + day);
            return t > 0 ? done(t.toFixed(2) + ' s') : null;
        }},
        {id: 'tilt_maze', name: 'Tilt Maze', group: 'arcade', link: () => '?daily', read(s, day) {
            const o = s.json('tiltmaze.v2'), d = (o.days || {})[day], r = (o.runs || {}).day;
            return d && d.t > 0 ? done(clock(d.t)) : r && r.seed === day ? open('Board ' + (r.i + 1) + ' of 5') : null;
        }},
        {id: 'downhill_dreamer', name: 'Downhill Dreamer', group: 'arcade', link: () => '?daily', read(s, day) {
            return points((s.json('downhillDreamer.v2').days || {})[day]);
        }},
        {id: 'void_runner', name: 'Void Runner', group: 'arcade', read(s, day) {
            const d = s.json('voidRunner.v2').daily;
            return d && d.day === day ? points(d.best) : null;
        }},
        {id: 'simon_says', name: 'Simon Says', group: 'arcade', link: () => '?daily', read(s, day) {
            const v = (s.json('simon_says_v2').days || {})[day];
            return v ? done(s1(v, 'step')) : null;
        }},
        {id: 'chain_reaction', name: 'Chain Reaction', group: 'arcade', read(s, day) {
            const d = s.json('glowtide.v1').daily;
            return d && d.day === day ? done('Level ' + d.level) : null;
        }},
        {id: 'asteroids_3d', name: 'Asteroids 3D', group: 'arcade', read(s, day) {
            const d = s.json('shatterfield.v1').daily;
            return d && d.date === num(day) ? points(d.score) : null;
        }},
        {id: 'liquid_war', name: 'Liquid War', group: 'arcade', utc: true, read(s, day) {
            const m = /^(won|lost) with (.+)$/.exec(s.get('liquidwar.daily.' + day) || '');
            return m ? done((m[1] === 'won' ? 'Won, ' : 'Lost, ') + m[2], m[1] === 'lost') : null;
        }}
    ];
    const byId = Object.fromEntries(GAMES.map(g => [g.id, g]));

    // Today's five: one from each group, each group walked in this order, so none repeats before its group is
    // through. Left out: games whose daily needs a menu dive, a language model or half an hour.
    const ROTA = {
        word: ['wordle', 'word_search', 'hangman'],
        logic: ['mastermind', 'color_flood', 'number_guess', 'lumenwright', 'glyphgate', 'nonogram', 'escape_the_maze', 'sudoku', 'water_sort'],
        wits: ['color_guessing_game', 'who_wants_to_be_a_millionaire', 'two_truths_one_lie', 'family_feud', 'brain_training'],
        table: ['nine_holes', 'yahtzee', 'freecell', 'bingo', 'sunset_hoops', 'curling', 'mahjong_solitaire', 'darts'],
        arcade: ['2048', 'bubble_shooter', 'flappy_bird', 'emoji_puzzle_mania', 'blockdrop', 'duck_hunt', 'redshift', 'simon_says', 'peggle', 'moorhuhn']
    };
    const number = day => between(FIRST, day) + 1;
    const five = day => Object.values(ROTA).map(ids => byId[ids[(((number(day) - 1) % ids.length) + ids.length) % ids.length]]);

    // Saves are other pages' data: whatever shape they are in, a reader must not break the page.
    function reader(storage) {
        const get = k => { try { return storage.getItem(k); } catch (e) { return null; } };
        const cache = {};
        return {get, json(k) {
            if (!(k in cache)) { let v = null; try { v = JSON.parse(get(k)); } catch (e) { } cache[k] = v && typeof v === 'object' ? v : {}; }
            return cache[k];
        }};
    }
    const readGame = (g, s, key) => { try { return g.read(s, key); } catch (e) { return null; } };

    // The log: {day: {id: key}}. `key` is the date of the puzzle, which for games that change at midnight UTC can
    // differ from the player's day; one finished puzzle counts for one day only.
    const HISTORY = 60, KEEP = 400;
    function credit(log, s, today, now) {
        const seen = new Set();
        for (const d in log) for (const id in log[d]) seen.add(id + ' ' + log[d][id]);
        let changed = false;
        for (const g of GAMES) {
            const last = g.utc ? utcKey(now) : today;
            for (let i = 0; i <= HISTORY; i++) {
                const key = shift(last, -i);
                if (seen.has(g.id + ' ' + key)) continue;
                const r = readGame(g, s, key);
                if (!r || !r.done) continue;
                const d = key > today ? today : key;
                (log[d] = log[d] || {})[g.id] = key;
                changed = true;
            }
        }
        for (const d of Object.keys(log).sort().slice(0, -KEEP)) { delete log[d]; changed = true; }
        return changed;
    }
    function streaks(log, today) {
        const has = d => !!log[d] && Object.keys(log[d]).length > 0;
        let now = 0, best = 0, run = 0, prev = null;
        for (let d = has(today) ? today : shift(today, -1); has(d); d = shift(d, -1)) now++;
        for (const d of Object.keys(log).filter(has).sort()) { run = prev && between(prev, d) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
        return {now, best};
    }

    function state(storage, now) {
        now = now || new Date();
        const today = localKey(now), s = reader(storage);
        const own = s.json(KEY), log = {};
        for (const d in own.log || {}) if (/^\d{4}-\d\d-\d\d$/.test(d) && own.log[d] && typeof own.log[d] === 'object') log[d] = {...own.log[d]};
        if (credit(log, s, today, now)) try { storage.setItem(KEY, JSON.stringify({v: 1, log})); } catch (e) { /* private mode: no streak */ }
        const results = {};
        for (const g of GAMES) results[g.id] = readGame(g, s, g.utc ? utcKey(now) : today);
        return {today, number: number(today), five: five(today), results, log, ...streaks(log, today)};
    }

    // localStorage itself throws where a browser blocks site data
    const storage = () => { try { return root.localStorage; } catch (e) { return {getItem: () => null, setItem() { }}; } };

    const href = (g, now) => 'games/' + g.id + '.html' + (g.link ? g.link(localKey(now || new Date())) : '');
    const dateText = (day, opt) => new Date(utc(day)).toLocaleDateString('en-GB', {timeZone: 'UTC', ...(opt || {day: 'numeric', month: 'short'})});
    function shareText(st) {
        const lines = st.five.map(g => {
            const r = st.results[g.id];
            return (r && r.done ? r.lost ? '🟥' : '🟩' : '⬜') + ' ' + g.name + (r && r.done ? ' · ' + r.text : '');
        });
        return ['GPTGames Daily #' + st.number + ' · ' + dateText(st.today), ...lines, ...(st.now > 1 ? ['🔥 ' + st.now + ' days in a row'] : []), 'https://www.gptgames.dev/daily/'].join('\n');
    }

    root.Daily = {GAMES, ROTA, KEY, FIRST, byId, five, number, storage, state, streaks, href, shareText, dateText, shift, localKey, utcKey};
})(typeof window === 'undefined' ? globalThis : window);
