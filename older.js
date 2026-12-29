/* Pages work on iPhones and iPads whose Safari is older than 16.4 (an iPhone 6s, 7 or SE and an iPad Air 2 stay on iOS 15 for good).

     <script data-older>…</script>                  in the head, right after the viewport tag: copy the line from games/pong.html
     <script data-older="regex">…</script>          the same line, on a page that writes a lookbehind, (?<=a) or (?<!a), as /…/ anywhere in its scripts: tools/tip_calculator.html
     <script data-older="modules">…</script>        the same line, on a page with an import map: games/fresh_oil.html

   The line asks the browser for what is missing and fetches this file only where something is, so everybody else pays nothing and the pages stay as they are.
   What was missing there, and what this does about it:
   - ctx.roundRect and Path2D.roundRect: added.
   - Lookbehind in a regular expression. In new RegExp('(?<!a)b') it throws, and as /(?<!a)b/ it is a syntax error that stops the whole script it stands in, the calculator with it. A small
     matcher of our own takes over for these expressions alone. For the second kind the script has to be changed before the browser reads it: with "regex" the rest of the page is caught as text,
     each such literal becomes RegExp("(?<!a)b"), and the page is written again.
   - A worker made from a Blob of JavaScript with a lookbehind in it gets this file's matcher in front, by itself.
   - Import maps: es-module-shims (from jsDelivr, pinned by hash) reads them, and three.js is put into words the browser knows on its way in.
   - A size of 0 told too early while the page opens: asked for again.
   Not here: colours by color-mix() and sizes by container queries, which leave some pages paler and a few with digits or pictures too small, but usable, and whatever a page asks for itself (WebCodecs, CompressionStream).
   Test: npm run test:older. In the real old engine: .claude/skills/free-choice/probes/engines.mjs --safari15 */
(() => {
    const matcher = () => {
        const Native = RegExp, LOOK = /\(\?<[=!]/;

        // An expression as a tree. Single characters keep their source, the browser's own RegExp judges them later. The syntax has been checked by the browser before.
        function parse(src, u) {
            let p = 0, groups = 0;
            const names = [], count = (src.replace(/\\[^]|\[(?:\\[^]|[^\]\\])*\]/g, 'x').match(/\((?!\?)|\(\?<(?![=!])/g) || []).length;
            const either = () => {
                const all = [seq()];
                while (src[p] === '|') { p++; all.push(seq()); }
                return all.length > 1 ? {t: 'or', all} : all[0];
            };
            const seq = () => {
                const all = [];
                while (p < src.length && src[p] !== '|' && src[p] !== ')') {
                    const from = p, before = groups; let a = atom(), q = null;
                    const c = src[p];
                    if (c === '*') { p++; q = [0, Infinity]; } else if (c === '+') { p++; q = [1, Infinity]; } else if (c === '?') { p++; q = [0, 1]; } else if (c === '{') {
                        const m = /^\{(\d+)(,?)(\d*)\}/.exec(src.slice(p, p + 40));
                        if (m) { p += m[0].length; q = [+m[1], m[2] ? m[3] ? +m[3] : Infinity : +m[1]]; }
                    }
                    if (q) { const lazy = src[p] === '?'; if (lazy) p++; a = {t: 'many', a, min: q[0], max: q[1], lazy, first: before + 1, last: groups}; }
                    a.from = from; all.push(a);
                }
                return {t: 'seq', all};
            };
            const inside = () => { const a = either(); p++; return a; };
            const atom = () => {
                const c = src[p];
                if (c === '^' || c === '$') { p++; return {t: c}; }
                if (c === '(') {
                    if (src[p + 1] !== '?') { p++; const n = ++groups; return {t: 'group', n, a: inside()}; }
                    const k = src.slice(p + 2, p + 4);
                    if (k[0] === ':') { p += 3; return inside(); }
                    if (k[0] === '=' || k[0] === '!') { p += 3; return {t: 'look', not: k[0] === '!', back: false, a: inside()}; }
                    if (k === '<=' || k === '<!') { p += 4; return {t: 'look', not: k === '<!', back: true, a: inside()}; }
                    const end = src.indexOf('>', p), n = ++groups;
                    names.push([src.slice(p + 3, end), n]); p = end + 1;
                    return {t: 'group', n, a: inside()};
                }
                if (c === '[') {
                    const from = p++;
                    while (src[p] !== ']') p += src[p] === '\\' ? 2 : 1;
                    return {t: 'set', src: src.slice(from, ++p)};
                }
                if (c === '.') { p++; return {t: 'set', src: '.'}; }
                if (c !== '\\') { const ch = u ? String.fromCodePoint(src.codePointAt(p)) : c; p += ch.length; return {t: 'char', ch}; }
                const e = src[p + 1];
                if (e === 'b' || e === 'B') { p += 2; return {t: 'edge', not: e === 'B'}; }
                if (e === 'k' && src[p + 2] === '<' && (u || /\(\?<(?![=!])/.test(src))) { const end = src.indexOf('>', p), name = src.slice(p + 3, end); p = end + 1; return {t: 'again', name}; }
                if (e >= '1' && e <= '9') {
                    const m = /^\d+/.exec(src.slice(p + 1))[0];
                    if (u || +m <= count) { p += 1 + m.length; return {t: 'again', n: +m}; }
                }
                const m = /^\\(?:u\{[\da-f]+\}|u[\da-f]{4}(?:\\u[\da-f]{4})?|x[\da-f]{2}|c[a-z]|[pP]\{[^}]*\}|[0-3]?[0-7]{1,2}|[^])/i.exec(src.slice(p))[0];
                let s = m;
                if (/^\\u[\da-f]{4}\\/i.test(m) && !(u && /^\\ud[89ab]..\\ud[c-f]/i.test(m))) s = m.slice(0, 6);       // two of them are one character only as a pair
                if (!u && /^\\(?:u\{|[pP]\{)/.test(s)) s = s.slice(0, 2);
                p += s.length;
                return {t: 'set', src: s};
            };
            const tree = either();
            return {tree, groups, names};
        }

        // The tree as functions: each takes a place in the text and gives where the whole match ends, or -1. `next` is what has to match after it (before it, looking back).
        function compile(src, flags) {
            const u = flags.includes('u'), i = flags.includes('i'), multi = flags.includes('m'), kind = flags.replace(/[^ius]/g, '');
            const {tree, groups, names} = parse(src, u), sets = new Map();
            let text = '', size = 0, caps = [];
            const wide = (at, back) => {                    // how many code units the character there has
                if (!u) return 1;
                const a = text.charCodeAt(back ? at - 2 : at), b = text.charCodeAt(back ? at - 1 : at + 1);
                return a >= 0xD800 && a < 0xDC00 && b >= 0xDC00 && b < 0xE000 ? 2 : 1;
            };
            const one = node => {                           // does this character belong to the set?
                if (node.t === 'char' && !i) return c => c === node.ch;
                const key = node.t === 'char' ? node.ch.replace(/[\\^$.*+?()[\]{}|\/]/, '\\$&') : node.src;
                if (!sets.has(key)) {
                    const re = new Native('^' + key + '$', kind), low = [], high = new Map();
                    const ask = c => { re.lastIndex = 0; const m = re.exec(c); return !!m && m[0].length === c.length; };
                    sets.set(key, c => {
                        const n = c.length === 1 ? c.charCodeAt(0) : 256;
                        if (n < 256) return low[n] === undefined ? low[n] = ask(c) : low[n];
                        let r = high.get(c); if (r === undefined) high.set(c, r = ask(c)); return r;
                    });
                }
                return sets.get(key);
            };
            const word = one({t: 'set', src: '\\w'}), isWord = at => at >= 0 && at < size && word(text[at]);
            const clear = (from, to) => { let old = null; for (let n = from; n <= to; n++) if (caps[n]) { old = old || caps.slice(); caps[n] = undefined; } return old; };
            const step = (test, back, next) => back
                ? at => { if (at < 1) return -1; const w = at > 1 ? wide(at, true) : 1; return test(w === 1 ? text[at - 1] : text.slice(at - 2, at)) ? next(at - w) : -1; }
                : at => { if (at >= size) return -1; const w = wide(at, false); return test(w === 1 ? text[at] : text.slice(at, at + 2)) ? next(at + w) : -1; };
            // A run of single characters needs no call for each of them.
            const run = (node, back, next) => {
                const test = one(node.a), {min, max, lazy} = node;
                const more = at => {
                    if (back ? at < 1 : at >= size) return -1;
                    const w = back && at < 2 ? 1 : wide(at, back), from = back ? at - w : at;
                    return test(w === 1 ? text[from] : text.slice(from, from + 2)) ? back ? at - w : at + w : -1;
                };
                if (lazy) return at => {
                    for (let n = 0; ; n++) {
                        if (n >= min) { const r = next(at); if (r >= 0) return r; if (n >= max) return -1; }
                        at = more(at); if (at < 0) return -1;
                    }
                };
                return at => {
                    const start = at; let n = 0;
                    for (let to; n < max && (to = more(at)) >= 0; n++) at = to;
                    for (; n >= min; n--) {
                        const r = next(at); if (r >= 0) return r;
                        if (at === start) return -1;
                        at += back ? wide(at, false) : -(at - start > 1 ? wide(at, true) : 1);
                    }
                    return -1;
                };
            };
            const loop = (node, back, next) => {
                const {min, max, lazy, first, last} = node;
                let count = 0, start = -1;
                const turn = at => {
                    const s = start, old = clear(first, last);
                    start = at; const r = body(at);
                    if (r < 0) { start = s; if (old) caps = old; }
                    return r;
                };
                const go = at => {
                    if (count < min) return turn(at);
                    if (lazy) { const r = next(at); return r >= 0 || count >= max ? r : turn(at); }
                    if (count < max) { const r = turn(at); if (r >= 0) return r; }
                    return next(at);
                };
                const body = make(node.a, back, at => {
                    if (at === start && count >= min) return -1;            // a turn that takes nothing does not count
                    const c = count, s = start; count++;
                    const r = go(at); if (r < 0) { count = c; start = s; }
                    return r;
                });
                return at => { const c = count, s = start; count = 0; start = -1; const r = go(at); if (r < 0) { count = c; start = s; } return r; };
            };
            function make(node, back, next) {
                switch (node.t) {
                    case 'seq': return (back ? node.all : node.all.slice().reverse()).reduce((after, a) => make(a, back, after), next);
                    case 'or': { const all = node.all.map(a => make(a, back, next)); return at => { for (const f of all) { const r = f(at); if (r >= 0) return r; } return -1; }; }
                    case 'char': case 'set': return step(one(node), back, next);
                    case 'many': return node.a.t === 'char' || node.a.t === 'set' ? run(node, back, next) : loop(node, back, next);
                    case '^': return at => at === 0 || multi && /[\n\r\u2028\u2029]/.test(text[at - 1]) ? next(at) : -1;
                    case '$': return at => at === size || multi && /[\n\r\u2028\u2029]/.test(text[at]) ? next(at) : -1;
                    case 'edge': return at => (isWord(at - 1) !== isWord(at)) !== node.not ? next(at) : -1;
                    case 'group': {
                        let begun = -1;
                        const inner = make(node.a, back, at => {
                            const old = caps[node.n]; caps[node.n] = back ? [at, begun] : [begun, at];
                            const r = next(at); if (r < 0) caps[node.n] = old;
                            return r;
                        });
                        return at => { const old = begun; begun = at; const r = inner(at); if (r < 0) begun = old; return r; };
                    }
                    case 'look': {
                        const inner = make(node.a, node.back, at => at);
                        return at => {
                            const old = caps.slice(), found = inner(at) >= 0;
                            if (node.not || !found) caps = old;
                            if (found === node.not) return -1;
                            const r = next(at); if (r < 0) caps = old;
                            return r;
                        };
                    }
                    case 'again': {
                        const n = node.n || (names.find(x => x[0] === node.name) || [])[1], same = i ? (a, b) => a.toLowerCase() === b.toLowerCase() : (a, b) => a === b;
                        return at => {
                            const c = caps[n]; if (!c) return next(at);
                            const w = c[1] - c[0], to = back ? at - w : at + w;
                            return to < 0 || to > size || !same(text.slice(c[0], c[1]), text.slice(Math.min(at, to), Math.max(at, to))) ? -1 : next(to);
                        };
                    }
                }
            }
            const whole = make(tree, false, at => at);
            const at = (s, from) => { text = s; size = s.length; caps = []; const end = whole(from); return end < 0 ? null : {end, caps}; };
            // Most of them only begin with a lookbehind. Then the browser finds the rest at its own speed, and only the places it names are looked at.
            const head = tree.t === 'seq' && tree.all.length > 1 && tree.all[0].t === 'look' && tree.all[0].back ? tree.all[0] : null, rest = head && src.slice(tree.all[1].from);
            if (head && !LOOK.test(rest) && !/\((?!\?)|\(\?<(?![=!])/.test(src.slice(0, src.length - rest.length).replace(/\\[^]|\[(?:\\[^]|[^\]\\])*\]/g, 'x'))) {
                const look = make(head, false, x => x), g = new Native(rest, flags.replace(/[gy]/g, '') + 'g'), y = new Native(rest, flags.replace(/[gy]/g, '') + 'y');
                return {exec(s, from, sticky) {
                    const re = sticky ? y : g;
                    for (let k = from; ;) {
                        re.lastIndex = k; const m = re.exec(s);
                        if (!m) return null;
                        text = s; size = s.length; caps = [];
                        if (look(m.index) >= 0) return {m, end: m.index + m[0].length};
                        if (sticky || m.index >= s.length) return null;
                        k = m.index + wide(m.index, false);
                    }
                }};
            }
            return {exec(s, from, sticky) {
                for (let k = from; k <= s.length;) {
                    const r = at(s, k);
                    if (r) {
                        const cut = c => c ? s.slice(c[0], c[1]) : undefined, m = [s.slice(k, r.end)], where = [[k, r.end]];
                        for (let n = 1; n <= groups; n++) { m.push(cut(r.caps[n])); where.push(r.caps[n] && r.caps[n].slice()); }
                        m.index = k; m.input = s; m.groups = undefined;
                        const named = list => { const o = Object.create(null); for (const [name, n] of names) o[name] = list[n]; return o; };
                        if (names.length) m.groups = named(m);
                        if (flags.includes('d')) { m.indices = where; where.groups = names.length ? named(where) : undefined; }
                        return {m, end: r.end};
                    }
                    if (sticky) return null;
                    text = s; k += wide(k, false);
                }
                return null;
            }};
        }

        const known = new Map();
        class Looking extends Native {
            constructor(src, flags) {
                const own = src instanceof Native;
                if (flags === undefined) flags = own ? src.flags : '';
                src = own ? src.source : String(src);
                super(src.replace(/\\[^]|\[(?:\\[^]|[^\]\\])*\]|\(\?<([=!])/g, (all, k) => k ? '(?' + k : all), flags);     // says so if the rest of it, or a flag, is not right
                const key = flags + '/' + src;
                if (!known.has(key)) known.set(key, compile(src, this.flags));
                Object.defineProperties(this, {source: {value: src}, look: {value: known.get(key)}});
            }
            exec(s) {
                s = String(s);
                const {global, sticky} = this, from = global || sticky ? this.lastIndex : 0;
                const r = from > s.length ? null : this.look.exec(s, from, sticky);
                if (global || sticky) this.lastIndex = r ? r.end : 0;
                return r && r.m;
            }
            toString() { return `/${this.source}/${this.flags}`; }
        }
        const build = (src, flags, plain) => {
            try { return plain(); } catch (e) {
                const text = src instanceof Native ? src.source : String(src);
                if (!LOOK.test(text)) throw e;
                return new Looking(src, flags);
            }
        };
        self.RegExp = new Proxy(Native, {
            construct: (N, a, t) => t === self.RegExp ? build(a[0], a[1], () => new N(...a)) : Reflect.construct(N, a, t),
            apply: (N, me, a) => a[0] instanceof Native && a[1] === undefined ? a[0] : build(a[0], a[1], () => new N(...a)),
        });
        self.RegExp.Looking = Looking;
    };

    // Every /…/ with a lookbehind in a script, written as RegExp("…"). What is a string, a template, a comment or a division is told by what stands before it.
    function rewrite(code) {
        const BEFORE = /(?:^|[=(,:;!&|?{}[+\-*/%~^<>]| (?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await|instanceof))$/;
        let out = '', p = 0, done = 0, last = '';                 // last: the end of the code before p, without spaces and comments
        const braces = [];                                      // for each open brace: does it close a ${ of a template?
        const template = () => { while (p < code.length) { const c = code[p++]; if (c === '\\') p++; else if (c === '`') { last = '`'; return; } else if (c === '$' && code[p] === '{') { p++; braces.push(true); last = '{'; return; } } };
        while (p < code.length) {
            const c = code[p], d = code[p + 1];
            if (c === '/' && d === '/') { while (p < code.length && !/[\n\r\u2028\u2029]/.test(code[p])) p++; }
            else if (c === '/' && d === '*') { const end = code.indexOf('*/', p + 2); p = end < 0 ? code.length : end + 2; }
            else if (c === '"' || c === "'") { for (p++; p < code.length && code[p] !== c; p++) if (code[p] === '\\') p++; p++; last = c; }
            else if (c === '`') { p++; template(); }
            else if (c === '{') { braces.push(false); p++; last = c; }
            else if (c === '}') { p++; if (braces.pop()) template(); else last = c; }
            else if (c === '/' && BEFORE.test(last)) {
                const from = p; let set = false;
                for (p++; p < code.length && (set || code[p] !== '/'); p++) { if (code[p] === '\\') p++; else if (code[p] === '[') set = true; else if (code[p] === ']') set = false; }
                const src = code.slice(from + 1, p), flags = /^\w*/.exec(code.slice(p + 1, p + 12))[0];
                p += 1 + flags.length; last = ')';
                if (/\(\?<[=!]/.test(src)) { out += code.slice(done, from) + ` RegExp(${JSON.stringify(src)},"${flags}")`; done = p; }
            }
            else if (/\s/.test(c)) p++;
            else if (/[\w$]/.test(c)) { const w = /^[\w$]+/.exec(code.slice(p, p + 200))[0]; last = (last.slice(-1) === '.' ? '.' : ' ') + w; p += w.length; }
            else { last = (c === '+' || c === '-') && last === c ? 'x' : c; p++; }
        }
        return out + code.slice(done);
    }
    const rewritePage = html => html.replace(/(<script\b([^>]*)>)([^]*?)(<\/script>)/gi, (all, tag, attrs, code, end) =>
        /\(\?<[=!]/.test(code) && !/\btype\s*=\s*["']?application\//i.test(attrs) ? tag + rewrite(code) + end : all);

    // Added in place of the browser's own, by the standard: radii are scaled down together where they do not fit, a negative size turns the shape round.
    function roundRect(x, y, w, h, radii = 0) {
        if (![x, y, w, h].every(Number.isFinite)) return;
        const list = (typeof radii === 'object' && radii !== null && typeof radii[Symbol.iterator] === 'function' ? [...radii] : [radii]).map(r => typeof r === 'object' && r !== null ? {x: +(r.x || 0), y: +(r.y || 0)} : {x: +r, y: +r});
        if (!list.length || list.length > 4) throw new RangeError(`${list.length} radii provided. Between one and four radii are necessary.`);
        if (list.some(r => !Number.isFinite(r.x) || !Number.isFinite(r.y))) return;
        if (list.some(r => r.x < 0 || r.y < 0)) throw new RangeError('Radius value is negative.');
        const [a, b = a, c = a, d = b] = list, W = Math.abs(w), H = Math.abs(h);
        const k = Math.min(1, W / (a.x + b.x), H / (b.y + c.y), W / (c.x + d.x), H / (d.y + a.y)) || 0;
        const tl = [a.x * k, a.y * k], tr = [b.x * k, b.y * k], br = [c.x * k, c.y * k], bl = [d.x * k, d.y * k];
        let [p, q, r, s] = [tl, tr, br, bl];
        if (w < 0) { x += w; [p, q, r, s] = [q, p, s, r]; }
        if (h < 0) { y += h; [p, q, r, s] = [s, r, q, p]; }
        const T = Math.PI / 2, corner = (cx, cy, [rx, ry], from) => { if (rx && ry) this.ellipse(cx, cy, rx, ry, 0, from, from + T); };
        this.moveTo(x + p[0], y);
        this.lineTo(x + W - q[0], y); corner(x + W - q[0], y + q[1], q, -T); if (!(q[0] && q[1])) this.lineTo(x + W, y);
        this.lineTo(x + W, y + H - r[1]); corner(x + W - r[0], y + H - r[1], r, 0); if (!(r[0] && r[1])) this.lineTo(x + W, y + H);
        this.lineTo(x + s[0], y + H); corner(x + s[0], y + H - s[1], s, T); if (!(s[0] && s[1])) this.lineTo(x, y + H);
        this.lineTo(x, y + p[1]); corner(x + p[0], y + p[1], p, 2 * T); if (!(p[0] && p[1])) this.lineTo(x, y);
        this.closePath(); this.moveTo(x, y);
    }
    for (const C of [self.CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D, self.Path2D])
        if (C && !C.prototype.roundRect) Object.defineProperty(C.prototype, 'roundRect', {value: roundRect, writable: true, configurable: true});

    let looks = true;
    try { new RegExp('(?<=a)b'); } catch (e) { looks = false; }
    if (!looks) {
        matcher();
        // As code and not by eval, which the Prompt Injection Sanitizer's own policy forbids; on one line, because the Snippet Runner counts lines. So: a semicolon after every statement above, and comments only as `// `.
        const FRONT = `(${matcher})();`.replace(/(^|\s)\/\/ .*$/gm, '').replace(/\s*\n\s*/g, ' '), Plain = Blob;
        self.Blob = new Proxy(Plain, {construct: (B, [parts, options], t) =>
            Reflect.construct(B, [options && /javascript/.test(options.type) && parts && [...parts].some(s => typeof s === 'string' && /\(\?<[=!]/.test(s)) ? [FRONT, ...parts] : parts || [], options || {}], t === self.Blob ? B : t)});
    }

    // While a page opens, the first question for the size of an element was answered with 0 now and then, the same question asked again never (WebKitGTK 2.36: Icy Tower and the Graphing Calculator
    // began with a stage of no width). So a 0 is asked for a second time until the page has loaded.
    if (!looks && self.Element) {
        const E = Element.prototype, H = HTMLElement.prototype, box = E.getBoundingClientRect, undo = [];
        E.getBoundingClientRect = function () { const r = box.call(this); return r.width && r.height ? r : box.call(this); };
        undo.push(() => E.getBoundingClientRect = box);
        for (const [P, k] of [[E, 'clientWidth'], [E, 'clientHeight'], [H, 'offsetWidth'], [H, 'offsetHeight']]) {
            const own = Object.getOwnPropertyDescriptor(P, k);
            Object.defineProperty(P, k, {...own, get() { return own.get.call(this) || own.get.call(this); }});
            undo.push(() => Object.defineProperty(P, k, own));
        }
        addEventListener('load', () => { for (const f of undo) f(); });
    }

    const line = document.querySelector('script[data-older]'), wants = line ? line.dataset.older : '';
    if (wants === 'modules' && !(HTMLScriptElement.supports && HTMLScriptElement.supports('importmap'))) {
        // three.js has six `static { this.prototype.isVector2 = true; }`, a syntax error there as well: each becomes a static field.
        self.esmsInitOptions = {fetch: async (url, options) => {
            const r = await fetch(url, options);
            if (!r.ok || !/javascript/.test(r.headers.get('content-type'))) return r;
            const code = (await r.text()).replace(/\bstatic\s*\{((?:\/\*[^]*?\*\/|[^{}])*)\}/g, 'static _ = (() => {$1})();');
            return Object.defineProperty(new Response(code, {headers: {'content-type': 'text/javascript'}}), 'url', {value: r.url});
        }};
        document.write('<script async crossorigin src="https://cdn.jsdelivr.net/npm/es-module-shims@2.8.4/dist/es-module-shims.js" integrity="sha384-XCYz0V79m/Nex83lKvfhMD2R7JHcINUuKrEt+xEoNmakEsh354CNM0h2mNT7xJqq"><\/script>');
    }
    if (wants === 'regex' && !looks) {
        const root = document.documentElement, head = document.head.innerHTML.replace(/<script\b[^]*?<\/script>/gi, '');
        document.write('<plaintext style="display:none">');
        document.addEventListener('DOMContentLoaded', e => {
            e.stopImmediatePropagation();
            const rest = document.querySelector('plaintext').textContent, tag = '<html' + [...root.attributes].map(a => ` ${a.name}="${a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('') + '>';
            document.open(); document.write('<!DOCTYPE html>' + tag + '<head>' + head + rewritePage(rest)); document.close();
        }, {once: true, capture: true});
    }
    self.older = {rewrite, rewritePage, roundRect, matcher};
})();
