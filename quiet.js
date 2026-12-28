/* A game goes quiet when nobody is looking at it: the tab is in the background, the phone is locked, another app is open.

     <script src="../quiet.js"></script>        in the head, before the page's own scripts

   The browser stops drawing a hidden page but not its sound. A game that pauses itself then still leaves its wind,
   engine, drone or music on, at whatever level the last frame gave it. This stops the page's audio clock while it is
   hidden and starts it again on return, so nothing is skipped and nothing piles up. Sound that was already off (muted,
   not begun, suspended by the page) stays as it is. A game with an endless sound needs this or its own ctx.suspend().
   Not for a page whose sound is meant to go on in the background: a metronome, a music player, a friend's move.
   Test: npm run test:quiet */
(() => {
    const all = [], held = new Set();
    for (const name of ['AudioContext', 'webkitAudioContext']) {
        const Native = window[name];
        if (Native) window[name] = class extends Native { constructor(...args) { super(...args); all.push(this); } };
    }
    const wake = () => {
        for (const ctx of held) if (ctx.state === 'closed') held.delete(ctx);
            else ctx.resume().then(() => { if (!document.hidden) held.delete(ctx); }, () => {});
    };
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) return wake();
        for (const ctx of all) if (ctx.state !== 'closed' && (ctx.state !== 'suspended' || held.has(ctx) || window.resound && window.resound.lost(ctx))) {
            held.add(ctx);
            ctx.suspend().catch(() => {});
        }
    });
    // A browser may want a touch before sound starts again.
    for (const type of ['touchend', 'click', 'keydown']) addEventListener(type, () => { if (held.size) wake(); }, true);
})();
