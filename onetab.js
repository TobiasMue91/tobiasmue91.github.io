/* A game left open in a forgotten tab does not write its old state over what was played since in another one.

     <script src="../onetab.js" data-save="suika.v2"></script>       in the head, before the page's own scripts

   data-off   optional: a word in the address (?seed) with which the page keeps nothing, so that nothing is to be guarded
   data-save  the localStorage keys that hold the game, with spaces between them; `lastpiece.save.*` takes all that begin so

   The catalogue opens games in new tabs, so the same game is soon open twice, and a page that saves by itself (when it is
   left, or every few seconds) saves the state it had when it was last looked at. Here the tab looked at last owns the
   save: what any other tab of the game writes to these keys is dropped. A tab the player comes back to takes the save
   over again, and starts afresh from it if another tab has changed it meanwhile.
   For a game that is one running thing with one save. Not for a list several tabs may add to (read it again before each
   change and listen for `storage`, as the ToDo List does), and not for a tool where two tabs may hold two documents.
   Leaves one small key, `tab.<first key>`. Test: npm run test:onetab */
(() => {
    let disk;
    try { disk = window.localStorage; } catch { return; }
    if (!disk) return;
    const names = document.currentScript.dataset.save.split(/\s+/).filter(Boolean);
    if (new URLSearchParams(location.search).has(document.currentScript.dataset.off)) return;
    const ours = k => names.some(n => n.endsWith('*') ? k.startsWith(n.slice(0, -1)) : k === n);
    const {getItem, setItem, removeItem} = Storage.prototype;
    const OWNER = 'tab.' + names[0], me = Math.random().toString(36).slice(2);
    const missed = new Map();                            // dropped while this tab was taking the save over
    let leaving = false, waiting = 0;

    const all = () => new Map(Object.keys(disk).filter(ours).map(k => [k, getItem.call(disk, k)]));
    const seen = all();                                  // the save as this tab knows it
    const owner = () => getItem.call(disk, OWNER);
    const claim = () => {
        try { setItem.call(disk, OWNER, me); }
        catch { removeItem.call(disk, OWNER); }          // no room left: then nobody owns it and everybody may write
    };
    const mayWrite = (k, v) => {
        if (leaving) return false;
        if ([me, null].includes(owner())) return true;
        // Two windows side by side: a click into a game's own frame gives this page no focus event, but it has the focus.
        if (document.hasFocus()) back();
        if (waiting) missed.set(k, v);
        return false;
    };

    Storage.prototype.setItem = function (k, v) {
        if (this !== disk || !ours(String(k))) return setItem.call(this, k, v);
        if (!mayWrite(String(k), String(v))) return;
        setItem.call(disk, k, v);
        seen.set(String(k), String(v));
    };
    Storage.prototype.removeItem = function (k) {
        if (this !== disk || !ours(String(k))) return removeItem.call(this, k);
        if (!mayWrite(String(k), null)) return;
        removeItem.call(disk, k);
        seen.delete(String(k));
    };

    const back = () => {
        if (document.hidden || leaving || waiting || owner() === me) return;
        // The tab that was just left saves as it goes; that has to arrive first.
        waiting = setTimeout(() => {
            waiting = 0;
            const late = [...missed], now = all();
            missed.clear();
            if (document.hidden) return;
            if (now.size === seen.size && [...now].every(([k, v]) => seen.get(k) === v)) {
                claim();
                for (const [k, v] of late) v === null ? disk.removeItem(k) : disk.setItem(k, v);
                return;
            }
            leaving = true;                              // nor may this page save on its way out
            // An address that names a game (?seed=, ?deal=) would deal that one over the save.
            if (location.search || location.hash) location.replace(location.origin + location.pathname);
            else location.reload();
        }, 250);
    };
    if (!document.hidden) claim();                       // opened in the background it waits until it is looked at
    document.addEventListener('visibilitychange', back);
    addEventListener('focus', back);
    addEventListener('pageshow', back);
})();
