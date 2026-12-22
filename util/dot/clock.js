// Runs before a page's own scripts. Until __hold() the page lives in real time; after it, time moves only by __step(ms),
// so a page can be filmed frame by frame. Also keeps what a tracker needs to find the ball: every circle drawn on a
// canvas since the last step (__arcs, in CSS pixels) and the last value of every WebGL uniform by name (__uni).
(() => {
    const R = {now: performance.now.bind(performance), date: Date.now, raf: requestAnimationFrame.bind(window), st: setTimeout.bind(window),
        ct: clearTimeout.bind(window), si: setInterval.bind(window), ci: clearInterval.bind(window)};
    const D = Date, t0 = R.date(), born = R.now();
    let held = false, off = 0, vt = 0, id = 1e6, rafs = [], timers = new Map();
    const now = () => held ? vt : R.now();
    performance.now = now;
    window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(t0 + now() - born); } static now() { return t0 + now() - born; } };
    window.requestAnimationFrame = f => { const k = ++id; rafs.push([k, f]); if (!held) R.raf(() => { if (!held) flush(R.now()); }); return k; };
    window.cancelAnimationFrame = k => { rafs = rafs.filter(r => r[0] !== k); };
    const flush = t => { const q = rafs; rafs = []; for (const [, f] of q) try { f(t); } catch (e) { console.error(e); } };
    const wrap = every => (f, ms = 0, ...a) => {
        const k = ++id, e = {f, a, at: now() + Math.max(0, +ms || 0), every: every ? Math.max(4, +ms || 0) : 0};
        timers.set(k, e);
        if (!held) arm(k, e);
        return k;
    };
    const arm = (k, e) => { e.real = R.st(() => { if (!held && timers.has(k)) fire(k, e); }, Math.max(0, e.at - now())); };
    const fire = (k, e) => { if (e.every) e.at += e.every; else timers.delete(k); try { typeof e.f === 'function' && e.f(...e.a); } catch (x) { console.error(x); } if (e.every && !held && timers.has(k)) arm(k, e); };
    window.setTimeout = wrap(false); window.setInterval = wrap(true);
    window.clearTimeout = window.clearInterval = k => { const e = timers.get(k); if (e) { R.ct(e.real); timers.delete(k); } };
    window.__hold = () => { vt = R.now(); held = true; for (const e of timers.values()) R.ct(e.real); };
    window.__step = ms => {
        vt += ms; window.__arcs.length = 0;
        for (const a of document.getAnimations()) { try { if (a.playState === 'running') { a.pause(); a.__mine = 1; } if (a.__mine) { const end = a.effect.getComputedTiming().endTime, t = (a.currentTime || 0) + ms; if (t >= end) a.finish(); else a.currentTime = t; } } catch (e) {} }
        for (let n = 0; n < 50; n++) { let best = null; for (const [k, e] of timers) if (e.at <= vt && (!best || e.at < best[1].at)) best = [k, e]; if (!best) break; fire(...best); }
        flush(vt);
    };
    window.__arcs = [];
    const arc = CanvasRenderingContext2D.prototype.arc;
    CanvasRenderingContext2D.prototype.arc = function (x, y, r, ...a) {
        if (held && this.canvas.isConnected) { const m = this.getTransform(); __arcs.push([this.canvas, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f, r * Math.hypot(m.a, m.b), String(this.fillStyle)]); }
        return arc.call(this, x, y, r, ...a);
    };
    window.__css = l => l.map(([c, x, y, r, f]) => { const b = c.getBoundingClientRect(), k = b.width / c.width; return [b.left + x * k, b.top + y * b.height / c.height, r * k, f]; });
    window.__uni = {};
    for (const G of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (G) {
        const P = G.prototype, names = new WeakMap(), gul = P.getUniformLocation;
        P.getUniformLocation = function (p, n) { const l = gul.call(this, p, n); if (l) names.set(l, n); return l; };
        for (const f of ['uniform1f', 'uniform2f', 'uniform3f', 'uniform2fv', 'uniform3fv', 'uniformMatrix3fv']) { const o = P[f]; P[f] = function (l, ...a) { if (l) __uni[names.get(l)] = f.endsWith('v') ? Array.from(a.at(-1)) : a; return o.call(this, l, ...a); }; }
        for (const f of ['drawArrays', 'drawElements']) { const o = P[f]; P[f] = function (...a) { if (!window.__blind) return o.apply(this, a); }; } // nothing to see while a shot warms up
        const gc = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (t, o) { return gc.call(this, t, /webgl/.test(t) ? {...o, preserveDrawingBuffer: true} : o); };
    }
    // the same luck every time
    let s = 20230205; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    window.AudioContext = window.webkitAudioContext = undefined;
})();
