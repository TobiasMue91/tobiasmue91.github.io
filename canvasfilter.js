/* ctx.filter works in Safari and on every iPhone.

     <script src="../canvasfilter.js"></script>        in the head, right after the viewport tag, before the page's own scripts

   Safari knows CSS's `filter`, but not the canvas's: there `ctx.filter = 'brightness(1.4)'` sets a property nobody reads, without a word.
   The Photo Editor's sliders moved and the picture stayed as it was, and soft shadows in games came out with hard edges. (Every browser
   on an iPhone is Safari inside.) Where ctx.filter is missing this adds it, and pages use it as if it had always been there. Any browser
   that has it is left alone.
   It knows blur, brightness, contrast, saturate, hue-rotate, grayscale, sepia, invert, opacity and drop-shadow, lengths in px, and works for
   drawImage, fill, stroke, fillRect, strokeRect, fillText and strokeText. As in other browsers a filter it cannot read (url(), em) is ignored
   and ctx.filter keeps its old value; save() and restore() carry it along.
   What it costs: next to nothing for a shape in one colour, or in a gradient without blur (drop-shadow aside). A picture is
   gone through pixel by pixel, some 30 to 80 ms for 4 megapixels and up to 400 for a narrow blur, so do not draw a large one filtered in every
   frame of a game.
   A picture from another site that may not be read is drawn without the filter.
   A frame has a canvas of its own: a page that draws in an iframe (srcdoc) needs the line in the frame's document, not around it, as Contents May Vary has it.
   Test: npm run test:canvasfilter */
(() => {
    const BOTH = [self.CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D].filter(Boolean);
    const TYPES = BOTH.filter(T => !('filter' in T.prototype));
    if (!TYPES.length) return;
    const MINE = Symbol('canvasfilter');
    const FAR = 20000;                  // px to the left of the canvas: where a shape stands of which only the shadow is wanted
    const LONGEST = 40000;              // entries of one path that are remembered
    const STRIP = 1 << 20;              // pixels read at a time, so that a large photo is not held twice

    // ---------- reading a filter ----------
    const line = (k, o) => ({k, o});    // each channel by itself: k * value + o, values from 0 to 1
    const mix = (...m) => ({m});        // each channel from all three
    const upTo1 = v => Math.min(1, v);
    const towardsGrey = (s, r, g, b) => mix(r + (1 - r) * s, g - g * s, b - b * s, r - r * s, g + (1 - g) * s, b - b * s, r - r * s, g - g * s, b + (1 - b) * s);
    const KINDS = {
        brightness: v => line(v, 0),
        contrast: v => line(v, .5 - .5 * v),
        invert: v => line(1 - 2 * upTo1(v), upTo1(v)),
        saturate: v => towardsGrey(v, .213, .715, .072),
        grayscale: v => towardsGrey(1 - upTo1(v), .2126, .7152, .0722),
        sepia: v => {
            const s = 1 - upTo1(v);
            return mix(.393 + .607 * s, .769 - .769 * s, .189 - .189 * s, .349 - .349 * s, .686 + .314 * s, .168 - .168 * s, .272 - .272 * s, .534 - .534 * s, .131 + .869 * s);
        },
        opacity: v => ({alpha: upTo1(v)}),
    };
    const TURN = {deg: Math.PI / 180, grad: Math.PI / 200, rad: 1, turn: 2 * Math.PI};
    function hue(a) {
        const c = Math.cos(a), s = Math.sin(a);
        return mix(.213 + .787 * c - .213 * s, .715 - .715 * c - .715 * s, .072 - .072 * c + .928 * s,
            .213 - .213 * c + .143 * s, .715 + .285 * c + .14 * s, .072 - .072 * c - .283 * s,
            .213 - .213 * c - .787 * s, .715 - .715 * c + .715 * s, .072 + .928 * c + .072 * s);
    }
    const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
    const px = t => { const m = new RegExp(`^(${NUMBER})(px)?$`, 'i').exec(t); return m && (m[2] || +m[1] === 0) ? +m[1] : null; };
    function step(name, arg) {
        if (name === 'blur') { const s = arg ? px(arg) : 0; return s === null || s < 0 ? null : {blur: s}; }
        if (name === 'hue-rotate') {
            const m = new RegExp(`^(${NUMBER})(deg|grad|rad|turn)?$`, 'i').exec(arg || '0');
            return m && (m[2] || +m[1] === 0) ? hue(m[1] * TURN[(m[2] || 'deg').toLowerCase()]) : null;
        }
        if (name === 'drop-shadow') {
            const parts = arg.match(/[^\s(]+(?:\([^()]*\))?/g) || [], sizes = parts.map(px).filter(v => v !== null), words = parts.filter(t => px(t) === null);
            const color = words.length ? rgba(words[0]) : [0, 0, 0, 1];
            return sizes.length < 2 || sizes.length > 3 || words.length > 1 || !color || sizes[2] < 0 ? null : {shadow: {x: sizes[0], y: sizes[1], blur: sizes[2] || 0, color}};
        }
        const m = new RegExp(`^(${NUMBER})(%)?$`, 'i').exec(arg || '1');
        return m && +m[1] >= 0 && Object.hasOwn(KINDS, name) ? KINDS[name](m[2] ? m[1] / 100 : +m[1]) : null;
    }
    const known = new Map([['none', []]]);
    // The steps of a filter, or null if it is none.
    function read(text) {
        if (known.has(text)) return known.get(text);
        const steps = [];
        const rest = text.replace(/([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/gi, (_, name, arg) => { steps.push(step(name.toLowerCase(), arg.trim())); return ' '; });
        const good = steps.length && !rest.trim() && !steps.includes(null) ? steps : null;
        if (known.size > 400) { known.clear(); known.set('none', []); }
        known.set(text, good);
        return good;
    }

    // ---------- colours ----------
    const canvasOf = (w, h) => self.document ? Object.assign(document.createElement('canvas'), {width: w, height: h}) : new OffscreenCanvas(w, h);
    const natural = {};                 // the browser's own methods, by name; the same for both kinds of context
    let asker = null;
    const colors = new Map();
    // Any CSS colour as [r, g, b, a], r to b from 0 to 255; null if there is none in those terms.
    function rgba(text) {
        if (colors.has(text)) return colors.get(text);
        asker ||= canvasOf(1, 1).getContext('2d');
        let seen = [];
        for (const before of ['#000000', '#ffffff']) { asker.fillStyle = before; asker.fillStyle = text; seen.push(asker.fillStyle); }
        const [s, t] = seen, m = /^rgba?\(([^)]*)\)$/.exec(s);
        const c = s !== t ? null : s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)).concat(1) : m ? m[1].split(/[\s,/]+/).map(Number) : null;
        if (colors.size > 2000) colors.clear();
        colors.set(text, c);
        return c;
    }
    const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
    // One colour after all steps, as CSS; blur does not change it.
    function dyed(text, steps) {
        const c = rgba(text);
        if (!c) return null;
        let [r, g, b] = c.map(v => v / 255), a = c[3];
        for (const s of steps) {
            if (s.m) { const m = s.m; [r, g, b] = [clamp(m[0] * r + m[1] * g + m[2] * b), clamp(m[3] * r + m[4] * g + m[5] * b), clamp(m[6] * r + m[7] * g + m[8] * b)]; }
            else if (s.k !== undefined) [r, g, b] = [r, g, b].map(v => clamp(s.k * v + s.o));
            else if (s.alpha !== undefined) a *= s.alpha;
        }
        return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
    }

    // ---------- pictures: a layer is {c, x, y}, a canvas and where its corner stands on the page's one ----------
    const contextOf = c => c.getContext('2d', {willReadFrequently: true});
    const drop = layer => { layer.c.width = layer.c.height = 0; };      // an iPhone counts canvases it has not cleared away yet
    function eachStrip(c, work) {
        const t = contextOf(c), rows = Math.max(1, Math.floor(STRIP / c.width));
        for (let y = 0; y < c.height; y += rows) {
            const part = t.getImageData(0, y, c.width, Math.min(rows, c.height - y));
            work(part.data);
            t.putImageData(part, 0, y);
        }
    }
    function dye(layer, steps) {
        const passes = [];
        for (const s of steps) {
            const last = passes[passes.length - 1];
            if (s.m) passes.push({m: s.m});
            else if (last && last.lines) last.lines.push(s);
            else passes.push({lines: [s]});
        }
        for (const p of passes) if (p.lines) p.table = Uint8ClampedArray.from({length: 256}, (_, v) => p.lines.reduce((x, s) => clamp(s.k * x + s.o), v / 255) * 255);
        eachStrip(layer.c, d => {
            for (const {m, table} of passes) table ? lookUp(d, table) : multiply(d, m);
        });
        return layer;
    }
    function lookUp(d, table) {
        for (let i = 0, n = d.length; i < n; i += 4) { d[i] = table[d[i]]; d[i + 1] = table[d[i + 1]]; d[i + 2] = table[d[i + 2]]; }
    }
    // In whole numbers, 65536 for 1: seven times as fast as fractions in Safari. No factor above 40, so that a sum stays under 2^31.
    function multiply(d, m) {
        const q = m.map(v => Math.round(Math.max(-40, Math.min(40, v)) * 65536)), a = q[0], b = q[1], c = q[2], e = q[3], f = q[4], g = q[5], h = q[6], k = q[7], l = q[8];
        for (let i = 0, n = d.length; i < n; i += 4) {
            const R = d[i], G = d[i + 1], B = d[i + 2];
            d[i] = (a * R + b * G + c * B + 32768) >> 16; d[i + 1] = (e * R + f * G + g * B + 32768) >> 16; d[i + 2] = (h * R + k * G + l * B + 32768) >> 16;
        }
    }
    // A Gaussian over a whole canvas in place, colours weighted by their alpha; what lies outside is clear.
    function gauss(c, sigma) {
        const w = c.width, h = c.height, R = Math.max(1, Math.ceil(sigma * 3)), K = new Float32Array(R + 1);
        let sum = 0;
        for (let i = 0; i <= R; i++) sum += (K[i] = Math.exp(-i * i / (2 * sigma * sigma))) * (i ? 2 : 1);
        for (let i = 0; i <= R; i++) K[i] /= sum;
        const t = contextOf(c), rows = Math.max(32, Math.floor(STRIP / w)), line = new Float32Array((w + 2 * R) * 4);
        const kept = new Float32Array(w * 4 * (rows + 2 * R));     // rows already blurred sideways, R above and below the strip
        const across = (d, from, to) => {
            for (let x = 0, i = from; x < w; x++, i += 4) { const a = d[i + 3], q = (x + R) * 4, f = a / 255; line[q] = d[i] * f; line[q + 1] = d[i + 1] * f; line[q + 2] = d[i + 2] * f; line[q + 3] = a; }
            for (let x = 0, o = to; x < w; x++, o += 4) {
                const q = (x + R) * 4, k0 = K[0];
                let r = line[q] * k0, g = line[q + 1] * k0, b = line[q + 2] * k0, a = line[q + 3] * k0;
                for (let j = 1; j <= R; j++) {
                    const k = K[j], p = q - j * 4, n = q + j * 4;
                    r += (line[p] + line[n]) * k; g += (line[p + 1] + line[n + 1]) * k; b += (line[p + 2] + line[n + 2]) * k; a += (line[p + 3] + line[n + 3]) * k;
                }
                kept[o] = r; kept[o + 1] = g; kept[o + 2] = b; kept[o + 3] = a;
            }
        };
        const W = w * 4;
        let ready = 0;                      // rows blurred sideways so far
        for (let y = 0; y < h; y += rows) {
            const n = Math.min(rows, h - y), end = Math.min(h, y + n + R);
            if (y) kept.copyWithin(0, rows * W, (rows + 2 * R) * W);
            kept.fill(0, (ready - y + R) * W);
            const next = end > ready ? t.getImageData(0, ready, w, end - ready).data : null;
            for (let r = ready; r < end; r++) across(next, (r - ready) * W, (r - y + R) * W);
            ready = end;
            const out = t.createImageData(w, n), d = out.data, col = new Float32Array(W);
            for (let r = 0; r < n; r++) {
                const at = (r + R) * W;
                for (let i = 0; i < W; i++) col[i] = kept[at + i] * K[0];
                for (let j = 1; j <= R; j++) { const k = K[j], p = at - j * W, q = at + j * W; for (let i = 0; i < W; i++) col[i] += (kept[p + i] + kept[q + i]) * k; }
                for (let i = 0, o = r * W; i < W; i += 4, o += 4) { const a = col[i + 3]; if (a > 0) { const f = 255 / a; d[o] = col[i] * f; d[o + 1] = col[i + 1] * f; d[o + 2] = col[i + 2] * f; d[o + 3] = a; } }
            }
            t.putImageData(out, 0, y);
        }
    }
    // Blurs a layer and cuts the result to `room`. A wide blur works on a smaller copy: nobody can tell, and it takes no longer than a narrow one.
    function blurred(layer, sigma, room) {
        if (!(sigma > .01)) return layer;
        let f = 1;
        while (sigma / f >= 2 && f < 256) f *= 2;
        const pad = Math.ceil(sigma * 3 / f + 1) * f, {c} = layer;
        const x0 = Math.max(layer.x - pad, room.x0 - pad), y0 = Math.max(layer.y - pad, room.y0 - pad);
        const x1 = Math.min(layer.x + c.width + pad, room.x1 + pad), y1 = Math.min(layer.y + c.height + pad, room.y1 + pad);
        const w = Math.ceil(Math.max(1, x1 - x0) / f), h = Math.ceil(Math.max(1, y1 - y0) / f);
        // Halved step by step, so that every pixel counts
        let small = canvasOf(w * f, h * f), t = contextOf(small);
        natural.drawImage.call(t, c, layer.x - x0, layer.y - y0);
        drop(layer);
        for (let k = f; k > 1; k /= 2) {
            const half = canvasOf(small.width / 2, small.height / 2), u = contextOf(half);
            u.imageSmoothingEnabled = true;
            natural.drawImage.call(u, small, 0, 0, half.width, half.height);
            small.width = small.height = 0;
            small = half;
        }
        gauss(small, Math.sqrt(Math.max(.04, sigma * sigma / (f * f) - (f > 1 ? .25 : 0))));      // the way down and up blurs a little as well
        if (f === 1) return {c: small, x: x0, y: y0};
        const X0 = Math.max(x0, room.x0), Y0 = Math.max(y0, room.y0), X1 = Math.min(x0 + w * f, room.x1), Y1 = Math.min(y0 + h * f, room.y1);
        const big = canvasOf(Math.max(1, X1 - X0), Math.max(1, Y1 - Y0)), b = contextOf(big);
        b.imageSmoothingEnabled = true; b.imageSmoothingQuality = 'high';
        natural.drawImage.call(b, small, x0 - X0, y0 - Y0, w * f, h * f);
        small.width = small.height = 0;
        return {c: big, x: X0, y: Y0};
    }
    function shadowed(layer, s, room) {
        const {c} = layer, copy = canvasOf(c.width, c.height), t = contextOf(copy);
        natural.drawImage.call(t, c, 0, 0);
        t.globalCompositeOperation = 'source-in';
        t.fillStyle = `rgba(${s.color.slice(0, 3).join()}, ${s.color[3]})`;
        natural.fillRect.call(t, 0, 0, c.width, c.height);
        const under = blurred({c: copy, x: layer.x + s.x, y: layer.y + s.y}, s.blur, room);
        const x0 = Math.floor(Math.min(layer.x, under.x)), y0 = Math.floor(Math.min(layer.y, under.y));
        const both = canvasOf(Math.ceil(Math.max(layer.x + c.width, under.x + under.c.width)) - x0, Math.ceil(Math.max(layer.y + c.height, under.y + under.c.height)) - y0), b = contextOf(both);
        natural.drawImage.call(b, under.c, under.x - x0, under.y - y0);
        natural.drawImage.call(b, c, layer.x - x0, layer.y - y0);
        drop(under); drop(layer);
        return {c: both, x: x0, y: y0};
    }
    const reach = s => s.blur ? Math.ceil(s.blur * 3) + 2 : s.shadow ? Math.ceil(s.shadow.blur * 3 + Math.max(Math.abs(s.shadow.x), Math.abs(s.shadow.y))) + 2 : 0;

    // ---------- drawing ----------
    const COPIED = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'font', 'textAlign', 'textBaseline', 'direction', 'letterSpacing', 'wordSpacing',
        'fontKerning', 'fontStretch', 'fontVariantCaps', 'textRendering', 'imageSmoothingEnabled', 'imageSmoothingQuality'];
    const moved = (dx, dy, m) => new DOMMatrix([m.a, m.b, m.c, m.d, m.e + dx, m.f + dy]);
    // Draws by way of a canvas of its own: always right, but slow. `box` is what the drawing covers at most, on the canvas, if that is known.
    function layered(ctx, steps, draw, box) {
        const {width: W, height: H} = ctx.canvas, m = natural.getTransform.call(ctx);
        let far = steps.reduce((n, s) => n + reach(s), 0);
        const room = () => ({x0: -far, y0: -far, x1: W + far, y1: H + far}), all = room();
        const x0 = Math.floor(Math.max(all.x0, box ? box[0] : -1e9)), y0 = Math.floor(Math.max(all.y0, box ? box[1] : -1e9));
        const w = Math.ceil(Math.min(all.x1, box ? box[2] : 1e9)) - x0, h = Math.ceil(Math.min(all.y1, box ? box[3] : 1e9)) - y0;
        if (!(w > 0 && h > 0)) return true;
        let layer = {c: canvasOf(w, h), x: x0, y: y0}, alpha = 1, colour = [];
        const t = contextOf(layer.c);
        for (const k of COPIED) if (k in t) t[k] = ctx[k];
        t.setLineDash(ctx.getLineDash());
        t.setTransform(moved(-x0, -y0, m));
        draw(t, -x0, -y0);
        try {
            const settle = () => { if (colour.length) layer = dye(layer, colour); colour = []; };
            for (const s of steps) {
                if (s.m || s.k !== undefined) { colour.push(s); continue; }
                if (s.alpha !== undefined) { if (steps.some(q => q.shadow)) fade(layer, s.alpha); else alpha *= s.alpha; continue; }
                settle();
                far -= reach(s);
                layer = s.shadow ? shadowed(layer, s.shadow, room()) : blurred(layer, s.blur, room());
            }
            settle();
        } catch (e) { drop(layer); return false; }        // a picture from another site: its pixels may not be read
        natural.save.call(ctx);
        natural.setTransform.call(ctx, 1, 0, 0, 1, 0, 0);
        ctx.globalAlpha *= alpha;
        natural.drawImage.call(ctx, layer.c, layer.x, layer.y);
        natural.restore.call(ctx);
        drop(layer);
        return true;
    }
    function fade(layer, a) {
        const t = contextOf(layer.c);
        t.globalCompositeOperation = 'destination-in';
        t.fillStyle = `rgba(0, 0, 0, ${a})`;
        natural.setTransform.call(t, 1, 0, 0, 1, 0, 0);
        natural.fillRect.call(t, 0, 0, layer.c.width, layer.c.height);
    }
    // One colour, blurred: a canvas shadow is just that. The shape itself is drawn far outside.
    function softly(ctx, color, sigma, key, draw) {
        const m = natural.getTransform.call(ctx);
        natural.save.call(ctx);
        ctx[key] = '#000';
        ctx.shadowColor = color; ctx.shadowBlur = sigma * 2; ctx.shadowOffsetX = FAR; ctx.shadowOffsetY = 0;
        natural.setTransform.call(ctx, moved(-FAR, 0, m));
        draw(ctx, -FAR, 0);
        natural.restore.call(ctx);
    }
    // A gradient whose colours went through the steps, or null for a pattern or one this did not see being made.
    function restyled(ctx, style, steps, text) {
        if (typeof style === 'string') return dyed(style, steps);
        const g = style[MINE];
        if (!g) return null;
        if (g.last === text && g.stops.length === g.count) return g.made;
        const made = natural[g.how].apply(ctx, g.args);
        for (const [at, color] of g.stops) { const c = dyed(color, steps); if (!c) return null; natural.addColorStop.call(made, at, c); }
        Object.assign(g, {last: text, count: g.stops.length, made});
        return made;
    }
    // Draws through the filter; true if that took the context's own path away.
    function through(ctx, st, key, draw, plain, box) {
        const {steps, text} = st, blurs = steps.filter(s => s.blur !== undefined && s.blur > 0);
        const simple = key && !steps.some(s => s.shadow), style = simple && (blurs.length ? typeof ctx[key] === 'string' : true) ? restyled(ctx, ctx[key], steps, text) : null;
        if (style && !blurs.length) {
            const was = ctx[key];
            ctx[key] = style;
            plain();
            ctx[key] = was;
            return;
        }
        const noShadow = !(ctx.shadowBlur || ctx.shadowOffsetX || ctx.shadowOffsetY);
        if (style && noShadow && ctx.globalCompositeOperation === 'source-over') { softly(ctx, style, Math.hypot(...blurs.map(s => s.blur)), key, draw); return true; }
        if (!layered(ctx, steps, draw, box && box())) plain();
    }

    // ---------- what is remembered of a context: its filter, those put away by save(), and the path, because fill() cannot be told to draw one elsewhere ----------
    const PATH = ['moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'closePath'];
    const MOVES = ['setTransform', 'resetTransform', 'transform', 'translate', 'rotate', 'scale'];
    const of = ctx => ctx[MINE] || (ctx[MINE] = ctx.canvas[MINE] = {text: 'none', steps: [], put: [], path: [], moved: true});
    const fresh = s => Object.assign(s, {text: 'none', steps: [], put: [], path: [], moved: true});
    function again(target, path, dx, dy) {
        natural.beginPath.call(target);
        for (let i = 0; i < path.length; i += 2) path[i] ? natural[path[i]].apply(target, path[i + 1]) : natural.setTransform.call(target, moved(dx, dy, path[i + 1]));
    }
    function boxOf(ctx, x, y, w, h) {
        const m = natural.getTransform.call(ctx), X = [], Y = [];
        for (const [u, v] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { X.push(m.a * u + m.c * v + m.e); Y.push(m.b * u + m.d * v + m.f); }
        return [Math.min(...X) - 1, Math.min(...Y) - 1, Math.max(...X) + 1, Math.max(...Y) + 1];
    }

    for (const T of BOTH) {
        const P = T.prototype, own = {};
        for (const k of [...PATH, ...MOVES, 'beginPath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'save', 'restore', 'reset', 'getTransform', 'createLinearGradient', 'createRadialGradient', 'createConicGradient']) own[k] = P[k];
        // Each kind of context has methods of its own; `natural` picks the right ones.
        for (const k in own) if (own[k]) { const before = natural[k]; natural[k] = before ? function () { return (this instanceof T ? own[k] : before).apply(this, arguments); } : own[k]; }
        if (!TYPES.includes(T)) continue;
        Object.defineProperty(P, 'filter', {
            configurable: true, enumerable: true,
            get() { return of(this).text; },
            set(v) { const text = String(v).trim(), steps = read(text); if (steps) Object.assign(of(this), {text, steps}); },
        });
        for (const k of PATH) if (own[k]) P[k] = function (...a) {
            const s = of(this), p = s.path;
            if (p.length < LONGEST) { if (s.moved) { p.push(0, own.getTransform.call(this)); s.moved = false; } p.push(k, a); }
            return own[k].apply(this, a);
        };
        for (const k of MOVES) if (own[k]) P[k] = function () { of(this).moved = true; return own[k].apply(this, arguments); };
        P.beginPath = function () { const s = of(this); s.path = []; s.moved = true; return own.beginPath.call(this); };
        P.save = function () { const s = of(this); s.put.push([s.text, s.steps]); return own.save.call(this); };
        P.restore = function () { const s = of(this); if (s.put.length) [s.text, s.steps] = s.put.pop(); s.moved = true; return own.restore.call(this); };
        if (own.reset) P.reset = function () { fresh(of(this)); return own.reset.call(this); };
        for (const [k, key] of [['fill', 'fillStyle'], ['stroke', 'strokeStyle']]) P[k] = function (...a) {
            const s = of(this), plain = () => own[k].apply(this, a);
            if (!s.steps.length) return plain();
            if (a[0] instanceof Path2D) return through(this, s, key, t => natural[k].apply(t, a), plain);
            const {path} = s;
            if (path.length >= LONGEST) return plain();
            const gone = through(this, s, key, (t, dx, dy) => {
                const m = natural.getTransform.call(t);
                again(t, path, dx, dy);
                natural.setTransform.call(t, m);
                natural[k].apply(t, a);
            }, plain);
            if (!gone) return;                           // else put it back: the page may go on with it
            const m = own.getTransform.call(this);
            again(this, path, 0, 0);
            own.setTransform.call(this, m);
        };
        for (const [k, key] of [['fillRect', 'fillStyle'], ['strokeRect', 'strokeStyle'], ['fillText', 'fillStyle'], ['strokeText', 'strokeStyle'], ['drawImage', null]]) P[k] = function (...a) {
            const s = of(this), plain = () => own[k].apply(this, a);
            if (!s.steps.length) return plain();
            const box = k === 'fillRect' ? () => boxOf(this, ...a) : k !== 'drawImage' ? null : () => {
                const im = a[0], full = a.length > 5;
                const w = full ? a[7] : a.length > 3 ? a[3] : im.naturalWidth ?? im.videoWidth ?? im.displayWidth ?? im.width, h = full ? a[8] : a.length > 3 ? a[4] : im.naturalHeight ?? im.videoHeight ?? im.displayHeight ?? im.height;
                return boxOf(this, full ? a[5] : a[1], full ? a[6] : a[2], w, h);
            };
            through(this, s, key, t => natural[k].apply(t, a), plain, box);
        };
        for (const how of ['createLinearGradient', 'createRadialGradient', 'createConicGradient']) if (own[how]) P[how] = function (...args) { const g = own[how].apply(this, args); g[MINE] = {how, args, stops: []}; return g; };
    }
    natural.addColorStop = CanvasGradient.prototype.addColorStop;
    CanvasGradient.prototype.addColorStop = function (at, color) { natural.addColorStop.call(this, at, color); this[MINE]?.stops.push([at, color]); };
    // A canvas given a size starts afresh, filter and all.
    for (const C of [self.HTMLCanvasElement, self.OffscreenCanvas]) if (C) for (const side of ['width', 'height']) {
        const d = Object.getOwnPropertyDescriptor(C.prototype, side);
        if (d && d.set) Object.defineProperty(C.prototype, side, {...d, set(v) { d.set.call(this, v); if (this[MINE]) fresh(this[MINE]); }});
    }
})();
