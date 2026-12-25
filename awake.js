/* The screen stays on while the page needs it, and only then.

     <script src="../awake.js" data-while="#busy"></script>      right after the viewport tag, before the page's own scripts

   A phone locks itself after half a minute without a touch. An iPhone then freezes the page: a video half compressed stands
   still, the microphone closes in the middle of a song, a recipe goes dark between floury hands. The tag says when that must not be:
   * data-while   a CSS selector. The screen stays on while something it matches is in sight: the panel a page shows while it works,
                  not the ones that are always there. Whatever ends the work takes the panel away, and so lets the screen go.
   * data-media   (no value) while the page has a camera or a microphone open.
   * data-minutes while the last touch is no more minutes ago than this: a page to read, not to touch. A page whose reader touches
                  something this script cannot see (a frame) says so: dispatchEvent(new Event('awake')).
   Two or three of them may stand together; one is enough to keep the screen on. For work or listening that can take
   longer than about 20 seconds on a phone. Not for a game one touches anyway, and not for sound that goes on in the dark (music, noise to sleep by).
   The browser takes the lock back whenever the page is hidden, and refuses it when the battery is low; then things are as before.
   Safari gives it only to a page that has been touched, and remembers that: so the first touch asks once and lets go again.
   Test: npm run test:awake */
(() => {
    const {while: busy, minutes, media} = document.currentScript.dataset, wake = navigator.wakeLock;
    if (!wake) return;
    const tracks = new Set();
    let lock = null, asking = false, refused = false, known = false, last = Date.now(), timer = 0, rest = 0;

    const seen = () => [...document.querySelectorAll(busy)].some(e => e.getClientRects().length);
    const needed = () => {
        for (const t of tracks) if (t.readyState === 'ended') tracks.delete(t);
        return tracks.size > 0 || !!minutes && Date.now() - last < minutes * 6e4 || !!busy && seen();
    };
    const ask = async () => {
        if (asking || lock || document.hidden) return;
        asking = true;
        try {
            const got = lock = await wake.request('screen');
            known = true;
            got.addEventListener('release', () => { if (lock === got) lock = null; });
            if (got.released) lock = null;
        } catch (e) { refused = true; }
        asking = false;
        check();
    };
    function check() {
        clearTimeout(timer);
        if (document.hidden || asking) return;
        if (!needed()) {
            refused = false;
            if (lock) { const old = lock; lock = null; old.release().catch(() => {}); }
            return;
        }
        if (!lock && !refused) return ask();
        timer = setTimeout(check, 1000);     // a stopped camera or the end of the minutes tells nobody
    }

    const touched = () => { last = Date.now(); refused = false; if (known) check(); else ask(); };
    for (const type of ['click', 'touchend', 'keydown']) addEventListener(type, touched, {capture: true, passive: true});
    for (const type of ['awake', 'wheel', 'pointerdown']) addEventListener(type, () => { last = Date.now(); check(); }, {capture: true, passive: true});
    document.addEventListener('visibilitychange', () => { refused = false; check(); });

    if (busy) {
        // The first change is looked at right away, so that Safari still counts the click that caused it; then four times a second.
        const look = () => {
            if (rest) { rest = 2; return; }
            check();
            rest = 1;
            setTimeout(() => { const more = rest === 2; rest = 0; if (more) look(); }, 250);
        };
        new MutationObserver(look).observe(document, {subtree: true, childList: true, attributes: true});
    }
    if (media !== undefined && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async want => {
            const stream = await open(want);
            for (const t of stream.getTracks()) tracks.add(t);
            check();
            return stream;
        };
    }
    if (minutes) check();
})();
