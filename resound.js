/* Sound comes back after a call, a locked phone or a look at another app.

   An iPhone takes the sound away from a page then, and a browser may do the same when a laptop is closed: the AudioContext goes to
   the state "interrupted" and mostly stays there until the page calls resume(). Pages ask `if (ctx.state === 'suspended')
   ctx.resume()`, which is not true then, so a game played on without a sound until it was reloaded. With this file
     * such a context calls itself "suspended", and the page's own line above works;
     * the first look or touch after the return wakes every context that had been running, for pages without that line;
     * a clock that stands still although the state says "running" (WebKit has that as well) is stopped and started once;
     * short sounds a game sent off while nobody could hear them are dropped, or they would all go off at once.
   What the page suspended itself (muted, paused, quiet.js) stays as it is until the page resumes it.

   Nothing to do for it: related.js loads it on every page whose scripts mention AudioContext. A page without related.js loads
     <script src="../resound.js" defer></script>        after its viewport tag
   What a page suspends has to be suspended whatever its state: `if (ctx.state === 'running') ctx.suspend()` does nothing during a call, and
   the next touch wakes the sound of a paused game. Leave the question out. Never ask for "interrupted": it reads "suspended".
   https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/state, WebKit bugs 263627, 276016, 281955.
   Test: npm run test:resound */
(() => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !window.AudioNode || window.resound) return;

    const owner = (o, name) => { while (o && !Object.getOwnPropertyDescriptor(o, name)) o = Object.getPrototypeOf(o); return o; };
    // Puts `now(was, args)` in the place of a method, with the object as `this`.
    const hook = (from, name, now) => {
        const o = owner(from, name), was = o && o[name];
        if (typeof was === 'function') o[name] = function (...args) { return now.call(this, was, args); };
        return was;
    };
    const proto = owner(Ctx.prototype, 'state'), state = proto && Object.getOwnPropertyDescriptor(proto, 'state');
    if (!state || !state.get || !state.configurable) return;
    const real = c => state.get.call(c);
    const Live = owner(Ctx.prototype, 'resume');     // not an OfflineAudioContext, which has a resume() and a close() of its own
    Object.defineProperty(proto, 'state', {...state, get() { const s = real(this); return s === 'interrupted' ? 'suspended' : s; }});

    const met = new WeakSet(), ran = new Set();     // contexts seen, and those that have been running
    const off = new WeakSet(), doubt = new WeakSet();   // suspended by the page itself; back from a pause, clock not yet seen moving
    const ends = new WeakSet();                     // sources with a stop()
    const lost = new WeakSet(), asked = new WeakMap();  // taken away by the browser; and since when a resume() is on its way
    let unheard = [];                               // sources started while their context was lost
    window.resound = {lost: c => lost.has(c)};      // for quiet.js, which has to stop such a context, too

    const suspend = hook(Ctx.prototype, 'suspend', function (was, args) { off.add(this); return was.apply(this, args); });
    const resume = hook(Ctx.prototype, 'resume', function (was, args) { off.delete(this); return ask(this, was, args); });
    function ask(c, was, args) {
        const now = performance.now();
        if (!asked.has(c) || now - asked.get(c) > 3000) { drop(c, now); asked.set(c, now); }
        const p = was.apply(c, args);
        if (p && p.then) p.then(null, () => { asked.delete(c); if (ran.has(c)) lost.add(c); });     // the call is still going on
        return p;
    }

    const note = c => {
        const s = real(c);
        if (s === 'closed') { ran.delete(c); unheard = unheard.filter(u => u.node.context !== c); }
        else if (s === 'running') {
            if (lost.has(c) && !asked.has(c)) drop(c, performance.now());   // the browser gave it back by itself
            unheard = unheard.filter(u => u.node.context !== c);
            lost.delete(c); asked.delete(c); ran.add(c);
        } else {
            doubt.add(c);
            if (ran.has(c) && !off.has(c)) lost.add(c);
        }
    };
    hook(AudioNode.prototype, 'connect', function (was, args) {
        const c = this.context;
        if (!met.has(c) && Live.isPrototypeOf(c)) { met.add(c); c.addEventListener('statechange', () => note(c)); note(c); }
        return was.apply(this, args);
    });

    const Source = window.AudioScheduledSourceNode, Buffered = window.AudioBufferSourceNode;
    let stop;
    if (Source && Buffered) {
        const start = function (was, args) {
            const got = was.apply(this, args), c = this.context;
            if (lost.has(c) && !(args[0] > c.currentTime + .4)) unheard.push({node: this, at: performance.now()});   // an alarm set for later stays
            return got;
        };
        hook(Source.prototype, 'start', start);
        if (owner(Buffered.prototype, 'start') !== owner(Source.prototype, 'start')) hook(Buffered.prototype, 'start', start);
        stop = hook(Source.prototype, 'stop', function (was, args) { ends.add(this); return was.apply(this, args); });
    }
    // Stops what was sent off more than a moment ago. The sound of the tap that wakes everything is to be heard, and an endless one (a drone, a loop) carries on.
    function drop(c, now) {
        if (unheard.length) unheard = unheard.filter(({node, at}) => {
            if (node.context !== c || now - at < 400) return true;
            if (ends.has(node) || node instanceof Buffered && !node.loop) try { stop.call(node); } catch (e) {}
            return false;
        });
    }

    const wake = () => {
        if (!document.hidden) for (const c of ran) {
            if (off.has(c)) continue;
            const s = real(c);
            if (s === 'closed') ran.delete(c);
            else if (s !== 'running') ask(c, resume, []);
            else if (doubt.has(c)) {
                const then = c.currentTime, live = () => real(c) === 'running' && !off.has(c) && !document.hidden;
                setTimeout(() => {
                    if (!live() || !doubt.has(c)) return;
                    doubt.delete(c);
                    if (c.currentTime === then) suspend.call(c).then(() => { if (!off.has(c)) return resume.call(c); }).catch(() => {});
                }, 250);
            }
        }
    };
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) for (const c of ran) doubt.add(c); else wake();
    });
    addEventListener('pageshow', wake);
    for (const type of ['touchend', 'click', 'keydown']) addEventListener(type, wake, {capture: true, passive: true});
})();
