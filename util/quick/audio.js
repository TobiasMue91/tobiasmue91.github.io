// Runs before a page's own scripts, together with util/dot/clock.js. While time is held, a page's Web Audio runs on the
// same clock as its pictures: every AudioContext it makes is an offline one that is let on by 1/60 s per frame, so the
// sound it would have made is kept (__sound) and fits the frames exactly.
(() => {
    const Off = window.__OfflineAudioContext, RATE = 48000, LONG = 150, all = [];
    class Held extends Off {
        constructor() {
            super(2, RATE * LONG, RATE);
            this.__at = 0; this.__from = window.__frames || 0;
            // stand still at 0 until the first frame lets it on
            this.__stop = super.suspend(0); this.__done = super.startRendering();
            all.push(this);
        }
        get state() { return 'running'; }
        get baseLatency() { return .005; }
        get outputLatency() { return .005; }
        resume() { return Promise.resolve(); }
        suspend() { return Promise.resolve(); }
        close() { return Promise.resolve(); }
        async __on(s) {
            await this.__stop;
            this.__at += s; const next = super.suspend(this.__at); super.resume(); this.__stop = next; await next;
        }
        async __end() { // nothing more to come: run it out, hand over what was heard
            super.resume(); return this.__done;
        }
    }
    window.AudioContext = window.webkitAudioContext = Held;
    window.__frames = 0;
    window.__frame = async ms => { __step(ms); window.__frames++; for (const c of all) await c.__on(ms / 1000); };
    // the sound of frames a to b as 16-bit stereo in base64
    window.__sound = async (a, b, ms) => {
        const n = Math.round((b - a) * ms / 1000 * RATE), L = [new Float32Array(n), new Float32Array(n)];
        for (const c of all) { const buf = await c.__end(), off = Math.round((a - c.__from) * ms / 1000 * RATE); for (const k of [0, 1]) { const d = buf.getChannelData(k); for (let i = Math.max(0, -off); i < n; i++) L[k][i] += d[off + i] || 0; } }
        const out = new Int16Array(n * 2); let peak = 0;
        for (let i = 0; i < n; i++) for (const k of [0, 1]) { peak = Math.max(peak, Math.abs(L[k][i])); out[2 * i + k] = Math.max(-1, Math.min(1, L[k][i])) * 32767; }
        const u = new Uint8Array(out.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
        return [btoa(s), peak, all.length];
    };
})();
