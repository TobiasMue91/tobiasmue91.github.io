/* iPhone photos (HEIC) open on a page that reads pictures, in every browser.

     <script src="../heic.js" defer></script>        in the head

   iPhones save photos as HEIC, and only Safari can read that. This stands in front of the page: when a HEIC photo is
   chosen, dropped or pasted, it holds the event back, turns the photo into a JPEG and hands the page the same event
   with the JPEG in it (IMG_1.HEIC -> IMG_1.jpg). The page needs no code for it, only an <input type=file> that is in the
   document. Where the browser reads HEIC itself, nothing happens. A photo that cannot be turned goes through as it was,
   so the page still says what is wrong in its own words. The colour profile is carried over: iPhones shoot in Display P3,
   and without it the reds and greens come out dull. Date, place and camera are not.
   The decoder (0.8 MB, from jsDelivr, pinned by hash) is fetched when the first HEIC photo arrives, never before.
   A page that compares sizes asks heicSize(file) for what the photo weighed as HEIC (undefined for any other file).
   Not for a page that is about the file itself: metadata, Base64, hashes, renaming.
   Test: npm run test:heic */
(() => {
    const DECODER = 'https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js';
    const HASH = 'sha384-f0j56i/85T2+bZ9Y5sSaw7lvxHImEr3LuncAm2tNkfvJdhfcNBPj7ES//QWvXCYC';
    const PROBE = 'data:image/heic;base64,AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABegABAAAAAAAAABgAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA1mlwcnAAAAC3aXBjbwAAAHhodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQArQgEBA3AAAAMAkAAAAwAAAwAeoCCBBZbqSSmubgIaDAgAAAMAyAAAAwAIQGIAAQAHRAHBcrAiQAAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAACBtZGF0AAAAFCgBrwUY/Tslqr9VvqZX8HM9CGWA';

    let native = null, loading = null, pill = null, newest = 0, line = Promise.resolve();
    const sizes = new Map();
    const key = f => f.name + '|' + f.size + '|' + f.lastModified;
    const isHeic = f => /\.(heic|heif|hif)$/i.test(f.name) || /^image\/hei[cf]/i.test(f.type);
    window.heicSize = f => sizes.get(key(f));

    // Does this browser read HEIC? Asked once with a tiny picture, long before anyone has chosen a file.
    const probe = new Promise(done => {
        const img = new Image();
        img.onload = () => done(native = img.naturalWidth > 0);
        img.onerror = () => done(native = false);
        img.src = PROBE;
    });

    const decoder = () => loading ||= new Promise((done, fail) => {
        const s = document.createElement('script');
        s.src = DECODER; s.integrity = HASH; s.crossOrigin = 'anonymous';
        s.onload = () => window.HeicTo ? done(window.HeicTo) : fail(new Error('decoder'));
        s.onerror = () => { loading = null; s.remove(); fail(new Error('decoder')); };
        document.head.append(s);
    });

    function say(text, ms) {
        if (!pill) {
            pill = document.createElement('div');
            pill.setAttribute('role', 'status');
            pill.style.cssText = 'all:initial;position:fixed;left:50%;bottom:max(20px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;' +
                'box-sizing:border-box;width:max-content;max-width:calc(100vw - 32px);padding:11px 18px;border-radius:22px;background:#16181d;color:#fff;' +
                'font:500 15px/1.35 system-ui,sans-serif;text-align:center;box-shadow:0 0 0 1px #ffffff40,0 6px 24px #0006;pointer-events:none';
        }
        // In the top layer's dialog, if one is open: a pill under it would not be seen.
        const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
        if (pill.parentNode !== host) host.append(pill);
        pill.textContent = text;
        clearTimeout(pill.timer);
        if (ms) pill.timer = setTimeout(() => pill.remove(), ms);
    }

    // The photo's own RGB colour profile: a "colr" box of kind "prof" near the start of the file.
    function profile(b) {
        const word = (i, w) => b[i] === w.charCodeAt(0) && b[i + 1] === w.charCodeAt(1) && b[i + 2] === w.charCodeAt(2) && b[i + 3] === w.charCodeAt(3);
        for (let i = 4, end = Math.min(b.length - 140, 1 << 20); i < end; i++) {
            if (b[i] !== 99 || !word(i, 'colr') || !word(i + 4, 'prof')) continue;
            const size = (b[i - 4] << 24 | b[i - 3] << 16 | b[i - 2] << 8 | b[i - 1]) - 12;
            if (size > 128 && size < 65500 && i + 8 + size <= b.length && word(i + 8 + 16, 'RGB ') && word(i + 8 + 36, 'acsp')) return b.subarray(i + 8, i + 8 + size);
        }
        return null;
    }
    // The same JPEG with that profile in it, after the JFIF header.
    function withProfile(jpeg, icc) {
        const at = jpeg[2] === 0xFF && jpeg[3] === 0xE0 ? 4 + (jpeg[4] << 8 | jpeg[5]) : 2, len = icc.length + 16;
        const head = new Uint8Array([0xFF, 0xE2, len >> 8, len & 255, ...[...'ICC_PROFILE\0'].map(c => c.charCodeAt(0)), 1, 1]);
        return [jpeg.subarray(0, at), head, icc, jpeg.subarray(at)];
    }

    async function toJpeg(file) {
        const HeicTo = await decoder();
        const jpeg = await HeicTo({blob: file, type: 'image/jpeg', quality: 0.93});
        const icc = profile(new Uint8Array(await file.arrayBuffer()));
        const parts = icc ? withProfile(new Uint8Array(await jpeg.arrayBuffer()), icc) : [jpeg];
        const out = new File(parts, (file.name || 'photo').replace(/\.(heic|heif|hif)$/i, '') + '.jpg', {type: 'image/jpeg', lastModified: file.lastModified});
        sizes.set(key(out), file.size);
        return out;
    }

    // On a page for one photo the newest choice wins, over a photo still being turned too. A page that takes many gets them all.
    const chosen = files => files.some(f => isHeic(f) || /^image\//.test(f.type)) ? ++newest : newest;
    const outdated = mine => mine !== newest && !document.querySelector('input[type=file][multiple]');

    // One after the other, in the order they were chosen. Runs `then` with a DataTransfer that holds the same files in the same order, HEIC ones as JPEG.
    function turn(files, then) {
        const mine = chosen(files);
        line = line.then(() => turnNow(files, mine, then)).catch(e => console.error(e));
    }
    async function turnNow(files, mine, then) {
        const dt = new DataTransfer(), many = files.filter(isHeic).length;
        let n = 0, offline = false;
        try {
            if (!await probe) for (let i = 0; i < files.length; i++) {
                if (!isHeic(files[i])) continue;
                n++;
                say(many > 1 ? `Opening iPhone photo ${n} of ${many}…` : 'Opening the iPhone photo…');
                try { files[i] = await toJpeg(files[i]); }
                catch (e) { if (e && e.message === 'decoder') { offline = true; break; } }
                if (outdated(mine)) return;
            }
            if (outdated(mine)) return;
        } finally {
            if (pill) { clearTimeout(pill.timer); pill.remove(); }
        }
        if (offline) say('Opening iPhone photos (HEIC) needs an internet connection once. Connect and try again.', 7000);
        for (const f of files) dt.items.add(f);
        then(dt);
    }

    const ours = new WeakSet();   // events sent from here
    const send = (target, e) => { ours.add(e); return target.dispatchEvent(e); };
    const fill = (input, dt) => {
        input.files = dt.files;
        send(input, new Event('input', {bubbles: true, composed: true}));
        send(input, new Event('change', {bubbles: true}));
    };
    const hold = e => { e.preventDefault(); e.stopImmediatePropagation(); };

    for (const type of ['input', 'change']) addEventListener(type, e => {
        const input = e.composedPath()[0];
        if (ours.has(e) || native || !input || input.type !== 'file' || !input.files) return;
        const files = [...input.files];
        if (!files.some(isHeic)) { if (type === 'change') chosen(files); return; }
        hold(e);
        if (type === 'change') turn(files, dt => fill(input, dt));
    }, true);

    for (const type of ['drop', 'paste']) addEventListener(type, e => {
        const data = type === 'drop' ? e.dataTransfer : e.clipboardData, target = e.composedPath()[0];
        if (ours.has(e) || native || !data || !data.files.length) return;
        const files = [...data.files];
        if (!files.some(isHeic)) { chosen(files); return; }
        // A dropped folder can only be read through the browser's own event.
        if (type === 'drop' && [...data.items].some(i => i.webkitGetAsEntry?.()?.isDirectory)) return;
        hold(e);
        // The page shows its "drop here" until it hears that the drag is over.
        if (type === 'drop') target.dispatchEvent(new DragEvent('dragleave', {bubbles: true, cancelable: true, composed: true, clientX: e.clientX, clientY: e.clientY}));
        turn(files, dt => {
            const at = target.isConnected || target === document ? target : document.body, all = {bubbles: true, cancelable: true, composed: true};
            const again = type === 'drop'
                ? new DragEvent('drop', {...all, dataTransfer: dt, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey})
                : new ClipboardEvent('paste', {...all, clipboardData: dt});
            if (type === 'paste' && !again.clipboardData?.files.length) Object.defineProperty(again, 'clipboardData', {value: dt});   // not every browser takes it above
            const open = send(at, again);
            // Dropped straight onto a file field: the browser would have filled it, had this not held the drop back.
            if (open && type === 'drop' && at.type === 'file') fill(at, dt);
        });
    }, true);

    // Some systems do not count HEIC among image/*, and the file dialog then greys the photo out.
    addEventListener('click', e => {
        const input = e.composedPath()[0];
        if (native === false && input && input.type === 'file' && /image\/(\*|jpeg)/.test(input.accept) && !/\.heic/i.test(input.accept)) input.accept += ',.heic,.heif';
    }, true);
})();
