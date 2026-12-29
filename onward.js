/* What one tool saves goes on into the next one: crop a photo, save it, "Open this picture in another tool", make it smaller.

     <script src="../onward.js" defer></script>        in the head, after the viewport tag

   Once a page has saved a picture, an SVG, a PDF, a sound or a video (a download, or the share sheet), a small line at the edge of the
   window offers to open it in another tool. Behind it is a list of tools (TOOLS below) that open such a file; a tap opens one
   in a new tab with the file already in it. What stands on the first page stays as it is.
   The page needs no code for it: every click on a link with `download` is seen, also one made by script. Nothing is
   shown for other files, nor again on the same visit once the line was closed or left alone three times. It leaves after 20 seconds, and
   soon after somebody goes on working on the page.
   Several files saved in one go (within two seconds) go on together, to the tools that take several.
   A tool that is to be handed files loads this script as well, has its <input type=file> in the document and a line in TOOLS.
   The file goes there as if it had been chosen in that field, once the page has loaded.

   The file never leaves the device. It lies in IndexedDB (`onward`) from the moment the list opens until the other tool
   has taken it, or the list is closed; whatever was left behind goes the next time a page with this script opens, after an hour.
   Test: npm run test:onward */
(() => {
    if (window.top !== window || !/^http/.test(location.protocol)) return;
    // The tools in the order they are offered: address, what somebody wants to do, takes several files at once.
    const TOOLS = {
        image: ['picture', [
            ['image_compressor', 'Make the file smaller', 1], ['image_cropper', 'Crop it'], ['image_resizer', 'Change width and height', 1],
            ['image_background_remover', 'Remove the background'], ['image_editor', 'Draw or write on it'], ['photo_filter_editor', 'Try a filter'],
            ['jpg_to_pdf', 'Turn it into a PDF', 1], ['image_converter', 'Turn it into JPG, PNG or WebP', 1], ['pixelate', 'Blur a face or a name'],
            ['image_to_text_converter', 'Read the text in it', 1]]],
        svg: ['SVG', [['svg_path_editor', 'Edit its shapes'], ['image_converter', 'Turn it into PNG, JPG or WebP', 1], ['favicon_generator', 'Make a favicon of it']]],
        pdf: ['PDF', [
            ['pdf_editor', 'Edit it'], ['pdf_sign', 'Sign it'], ['pdf_compressor', 'Make the file smaller'], ['pdf_merger', 'Join it with other PDFs', 1],
            ['pdf_splitter', 'Take pages out'], ['pdf_page_rotator', 'Turn pages'], ['pdf_to_image_converter', 'Turn pages into pictures'],
            ['image_to_text_converter', 'Read the text in a scan', 1]]],
        video: ['video', [
            ['video_cutter', 'Trim it'], ['video_compressor', 'Make the file smaller'], ['video_to_gif_converter', 'Turn it into a GIF'],
            ['video_frame_extractor', 'Save a frame as a picture'], ['online_video_editor', 'Add clips, text or music', 1], ['audio_cutter', 'Save only its sound']]],
        audio: ['sound', [
            ['audio_cutter', 'Trim it'], ['audio_normalizer', 'Make it louder', 1], ['audio_pitch_shifter', 'Change pitch or speed'],
            ['music_video_maker', 'Make a video of it']]],
    };
    const ENDS = {image: /\.(png|jpe?g|webp|avif)$/i, svg: /\.svg$/i, pdf: /\.pdf$/i, video: /\.(mp4|webm|mov|mkv|m4v)$/i, audio: /\.(mp3|wav|m4a|ogg|opus|flac|aac|weba)$/i};
    const TYPES = {image: /^image\/(png|jpeg|webp|avif)$/, svg: /^image\/svg/, pdf: /^application\/pdf$/, video: /^video\//, audio: /^audio\//};
    const ROOT = new URL('.', document.currentScript.src), HERE = decodeURIComponent(location.pathname).split('/').pop().replace(/\.html$/, '');
    const HOUR = 36e5, KEY = 'onward';
    const kindOf = f => Object.keys(ENDS).find(k => ENDS[k].test(f.name)) || (/\.\w{2,5}$/.test(f.name) ? '' : Object.keys(TYPES).find(k => TYPES[k].test(f.type)));

    // ---------- the shelf between two tabs ----------
    let shelf;
    const open = () => shelf = shelf || new Promise((done, no) => {
        const r = indexedDB.open(KEY, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => done(r.result);
        r.onerror = r.onblocked = () => no(r.error);
    });
    const act = async (mode, fn) => {
        const t = (await open()).transaction('files', mode), r = fn(t.objectStore('files'));
        return new Promise((done, no) => { t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => no(t.error || r.error); });
    };
    const drop = id => act('readwrite', s => s.delete(id)).catch(() => {});
    // An id begins with its time, so that what is old is found without reading files.
    async function sweep() {
        // no shelf yet, no need to make one
        if (indexedDB.databases && !(await indexedDB.databases()).some(d => d.name === KEY)) return;
        for (const id of await act('readonly', s => s.getAllKeys())) if (!(Date.now() - parseInt(id, 36) < HOUR)) drop(id);
    }

    // ---------- the page the file arrives on ----------
    const sleep = ms => new Promise(go => setTimeout(go, ms));
    async function arrive(id) {
        let files;
        // The other tab may still be writing a long video.
        for (let i = 0; i < 40 && !files; i++) { files = await act('readonly', s => s.get(id)).catch(() => null); if (!files) await sleep(250); }
        if (!files) return say('The file did not arrive. Open it here as you would any other.');
        if (document.readyState !== 'complete') await new Promise(go => addEventListener('load', go, {once: true}));
        await sleep(150);      // what the page does on `load` itself comes first
        const list = files.map(f => new File([f.blob], f.name, {type: f.type, lastModified: Date.now()}));
        const fits = i => { const want = i.accept.toLowerCase().split(',').map(s => s.trim()).filter(Boolean), f = list[0];
            return !want.length || want.some(w => w[0] === '.' ? f.name.toLowerCase().endsWith(w) : w.endsWith('/*') ? f.type.startsWith(w.slice(0, -1)) : f.type === w); };
        const field = [...document.querySelectorAll('input[type=file]')].find(i => !i.webkitdirectory && !i.hasAttribute('capture') && fits(i));
        drop(id);
        if (!field) return say('This page cannot open ' + list[0].name + '.');
        const box = new DataTransfer();
        for (const f of field.multiple ? list : list.slice(0, 1)) box.items.add(f);
        field.files = box.files;
        for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, {bubbles: true}));
    }

    // ---------- what the page saves ----------
    const blobs = new Map(), make = URL.createObjectURL, free = URL.revokeObjectURL;
    // Many pages take the address back in the same breath as the click; the blob behind it is needed a moment longer.
    URL.createObjectURL = function (o) { const u = make.apply(URL, arguments); if (o instanceof Blob) blobs.set(u, o); return u; };
    URL.revokeObjectURL = function (u) { blobs.delete(String(u)); return free.apply(URL, arguments); };

    let saved = [], last = 0, pressed = null;
    function note(got) {                               // [{name, blob}], blob perhaps a promise
        const now = Date.now();
        saved = now - last < 2000 ? [...saved, ...got].slice(-40) : got;
        last = now;
        clearTimeout(note.timer);
        note.timer = setTimeout(offer, 700);
    }
    function link(a, e) {
        const url = a.href;
        if (!a.hasAttribute('download') || !/^(blob|data):/.test(url)) return;
        const name = a.download || 'file', guess = {name, type: ''};
        if (/\.\w{2,5}$/.test(name) && !kindOf(guess)) return;
        // asked for now, because the address may be gone in a moment
        const blob = blobs.get(url) || fetch(url).then(r => r.blob()).catch(() => null);
        setTimeout(() => { if (!e?.defaultPrevented) note([{name, blob}]); });
    }
    addEventListener('click', e => { const a = e.composedPath().find(n => n.localName === 'a'); if (a) link(a, e); }, true);
    addEventListener('pointerdown', e => { pressed = e.composedPath()[0]; if (pill && !e.composedPath().includes(host)) left = Math.min(left, 3); }, true);
    // A link that never was in the document is clicked without the window hearing of it.
    const A = HTMLAnchorElement.prototype, click = A.click, send = A.dispatchEvent;
    A.click = function () { if (!this.isConnected) link(this); return click.call(this); };
    A.dispatchEvent = function (e) { if (!this.isConnected && e.type === 'click') link(this, e); return send.call(this, e); };
    if (navigator.share) {
        const share = navigator.share;
        try {
            navigator.share = function (data) {
                const files = [...data?.files || []];
                return share.apply(navigator, arguments).then(v => { if (files.length) note(files.map(f => ({name: f.name, blob: f}))); return v; });
            };
        } catch (e) { /* then only downloads count */ }
    }

    // ---------- the line and the list ----------
    const CSS = `:host{all:initial}*{box-sizing:border-box}[hidden]{display:none!important}
.pill,dialog{font:500 15px/1.35 system-ui,sans-serif;color:#fff;background:#16181d;box-shadow:0 0 0 1px #ffffff40,0 6px 24px #0006}
.pill{position:fixed;z-index:2147483646;left:50%;transform:translateX(-50%);display:flex;align-items:stretch;width:max-content;max-width:calc(100vw - 24px);border-radius:23px;animation:in .25s ease-out}
button,a{font:inherit;color:inherit;background:none;border:0;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.go{display:flex;align-items:center;gap:8px;min-height:46px;padding:0 6px 0 18px;border-radius:23px 0 0 23px;text-align:left}
.go svg{flex:none}.x{flex:none;width:44px;font-size:17px;border-radius:0 23px 23px 0;opacity:.8}
.say{padding:12px 4px 12px 18px}
dialog{border:0;padding:0;width:min(460px,calc(100vw - 20px));max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);border-radius:18px;overflow:auto;overscroll-behavior:contain}
dialog[open]{animation:in .2s ease-out}dialog::backdrop{background:#0009}
header{position:sticky;top:0;background:#16181d;display:flex;align-items:flex-start;gap:8px;padding:14px 4px 8px 18px}
h2{flex:1;margin:0;font-size:17px;line-height:1.3;font-weight:700;overflow-wrap:anywhere}header button{margin-top:-10px;height:44px}
ul{list-style:none;margin:0;padding:0 8px}
li a{display:grid;grid-template-columns:40px 1fr;gap:12px;align-items:center;padding:7px 10px;border-radius:12px;text-decoration:none}
img{display:block;width:40px;height:40px;border-radius:9px;background:#ffffff1a}
strong{display:block;font-weight:600}small{display:block;font-size:13px;color:#c3c7d0}
p{margin:0;padding:8px 18px 16px;font-size:13px;color:#c3c7d0}
@media (hover:hover){li a:hover{background:#ffffff1a}.go:hover b,.x:hover{text-decoration:underline;opacity:1}}
:focus-visible{outline:2px solid #fff;outline-offset:-3px}
@media (min-width:480px) and (max-height:520px){ul{display:grid;grid-template-columns:1fr 1fr}dialog{width:min(680px,calc(100vw - 20px))}}
@keyframes in{from{opacity:0}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}@media print{:host{display:none!important}}`;
    const node = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
    const button = (text, label, cls, fn) => { const b = node('button', text, cls); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.onclick = fn; return b; };
    let left = 0, host, root, pill = null, quiet = false, ignored = 0, timer = 0;

    function stage() {
        if (!host) {
            host = document.createElement('onward-files');
            root = host.attachShadow({mode: 'open'});
            root.append(node('style', CSS));
            // the page's own shortcuts and drags are not meant while somebody is in here
            for (const t of ['keydown', 'keyup', 'keypress', 'pointerdown', 'mousedown', 'touchstart', 'click']) host.addEventListener(t, e => e.stopPropagation());
        }
        // Behind an open dialog of the page's nothing can be pressed, so the line goes into it, and out again when it closes
        const modal = [...document.querySelectorAll('dialog[open]')].filter(d => d.matches(':modal')).pop(), home = modal || document.documentElement;
        if (host.parentNode !== home) home.append(host);
        modal?.addEventListener('close', () => { if (host.parentNode === modal) { document.documentElement.append(host); if (pill) settle(); } }, {once: true});
    }
    function away() { clearTimeout(timer); pill?.remove(); pill = null; }
    // At the lower edge, or wherever it covers neither a control nor another message of the page's.
    function settle() {
        const w = pill.offsetWidth, h = pill.offsetHeight, x = (innerWidth - w) / 2, places = [];
        const bottom = window.visualViewport ? Math.min(innerHeight, visualViewport.height + visualViewport.offsetTop) : innerHeight;
        // The page's own "Saved": it mostly lets taps through, so elementFromPoint does not see it
        const says = [...document.querySelectorAll('[role=status],[role=alert],[aria-live],[class*=toast],[id*=toast]')].filter(e => e !== host && e.textContent.trim()
            && (!e.checkVisibility || e.checkVisibility({opacityProperty: true, visibilityProperty: true}))).map(e => e.getBoundingClientRect()).filter(b => b.width > 1 && b.height > 1 && b.height < innerHeight / 2);
        for (const y of [bottom - h - 14, bottom - h - 72, bottom - h - 130, 10, 66]) {
            let bad = 0;
            pill.style.visibility = 'hidden';
            for (const px of [.03, .25, .5, .75, .97]) for (const py of [.1, .5, .9]) {
                let e = document.elementFromPoint(x + w * px, y + h * py);
                if (pressed && e && (e === pressed || pressed.contains?.(e) || e.contains(pressed) && e.closest('button,a'))) bad += 9;
                if (e?.closest('button,a,input,select,textarea,label,summary,[role=button],[contenteditable]')) bad += 2;
                for (; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') { bad++; break; }
            }
            pill.style.visibility = '';
            const over = says.some(b => b.left < x + w && b.right > x && b.top < y + h && b.bottom > y);
            if (over) bad += 7;
            places.push([bad, y, over]);
            if (!bad) break;
        }
        const [, y, over] = places.reduce((a, b) => b[0] < a[0] ? b : a);
        pill.style.top = Math.max(8, y) + 'px';
        return over;
    }
    function show(...parts) {
        stage(); away();
        pill = node('div', '', 'pill');
        pill.setAttribute('role', 'status');
        root.append(pill);                             // first the region, then its words, or a screen reader stays silent
        pill.append(...parts);
        return settle();
    }
    function say(text) {
        const mine = node('span', text, 'say');
        show(mine, button('\u2715', 'Close', 'x', away));
        timer = setTimeout(away, 9000);
    }

    async function offer() {
        const got = saved;
        if (quiet || !got.length || root?.querySelector('dialog[open]')) return;
        const files = (await Promise.all(got.map(async f => ({name: f.name, blob: await f.blob})))).filter(f => f.blob?.size).map(f => ({...f, type: f.blob.type}));
        const kind = files.length && kindOf(files.at(-1)), mine = files.filter(f => kindOf(f) === kind);
        if (!kind || got !== saved) return;
        const many = mine.length > 1, tools = TOOLS[kind][1].filter(t => t[0] !== HERE && (!many || t[2]));
        if (!tools.length) return;
        const what = TOOLS[kind][0], go = button('', '', 'go', () => { ignored = 0; list(mine, tools, what); });
        go.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3H3v12h12v-4M10 3h5v5M15 3 8 10"/></svg>';
        go.append(node('b', many ? `Open these ${mine.length} ${what}s in another tool` : `Open this ${what} in another tool`));
        go.setAttribute('aria-haspopup', 'dialog');
        // No room but on top of the page's "Saved"? Then once that has gone, or after five seconds.
        for (let i = 0; show(go, button('\u2715', 'Close', 'x', () => { quiet = true; away(); })) && i < 5; i++) {
            away();
            await new Promise(next => setTimeout(next, 1000));
            if (got !== saved) return;
        }
        // Time runs only while somebody can see it: an iPhone asks about the download first.
        left = 20;
        const tick = () => {
            if (!document.hidden && !pill.matches(':hover,:focus-within')) left--;
            if (left > 0) return timer = setTimeout(tick, 1000);
            away();
            if (++ignored > 2) quiet = true;
        };
        timer = setTimeout(tick, 1000);
    }

    function list(files, tools, what) {
        const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        const put = list => act('readwrite', s => s.put(list, id));
        // Safari's private windows keep no blobs there, only their bytes
        const stored = put(files).catch(async () => put(await Promise.all(files.map(async f => ({...f, blob: await f.blob.arrayBuffer()})))))
            .then(() => true, () => false);
        away();
        const box = node('dialog'), head = node('header'), h = node('h2'), ul = node('ul'), foot = node('p', 'Opens in a new tab. The file stays on your device.');
        let gone = false;
        const name = node('span', files.length > 1 ? `these ${files.length} ${what}s` : files[0].name);
        name.translate = files.length > 1;
        h.id = 'h'; h.append('Open ', name, ' in another tool');
        box.setAttribute('aria-labelledby', 'h');
        head.append(h, button('\u2715', 'Close', 'x', () => box.close()));
        for (const [tool, wish] of tools) {
            const li = node('li'), a = node('a'), img = node('img'), text = node('span');
            a.href = new URL(`tools/${tool}.html?${KEY}=${id}`, ROOT);
            // An iPhone's home-screen app would open a new tab in Safari, which has a storage of its own
            if (!navigator.standalone) { a.target = '_blank'; a.rel = 'noopener'; }
            img.src = new URL(`apps/tools/${tool}.png`, ROOT);
            img.alt = ''; img.width = img.height = 40;
            text.append(node('strong', wish), node('small', NAMES[tool]));
            a.append(img, text); li.append(a); ul.append(li);
            // the browser follows the link first
            a.addEventListener('click', () => { gone = true; setTimeout(() => box.close()); });
            a.addEventListener('auxclick', () => { gone = true; });
        }
        if (navigator.standalone) foot.textContent = 'The file stays on your device.';
        box.append(head, ul, foot);
        box.addEventListener('click', e => { if (e.target === box) box.close(); });
        box.addEventListener('close', () => { box.remove(); if (!gone) stored.then(() => drop(id)); });
        root.append(box);
        box.showModal();
        stored.then(yes => { if (!yes) { box.close(); say('This browser has no room to hand the file over. Open the saved file in the other tool.'); } });
    }
    const NAMES = {
        image_compressor: 'Image Compressor', image_cropper: 'Image Cropper', image_resizer: 'Image Resizer', image_background_remover: 'Image Background Remover', image_editor: 'Photo Editor',
        photo_filter_editor: 'Photo Filter Editor', jpg_to_pdf: 'JPG to PDF Converter', image_converter: 'Image Converter', pixelate: 'Pixelate', image_to_text_converter: 'Image to Text',
        svg_path_editor: 'SVG Path Editor', favicon_generator: 'Favicon Generator', pdf_editor: 'PDF Editor', pdf_sign: 'Sign PDF', pdf_compressor: 'PDF Compressor', pdf_merger: 'PDF Merger',
        pdf_splitter: 'PDF Splitter', pdf_page_rotator: 'PDF Page Rotator', pdf_to_image_converter: 'PDF to Image Converter', video_cutter: 'Video Cutter', video_compressor: 'Video Compressor',
        video_to_gif_converter: 'Video to GIF', video_frame_extractor: 'Video Frame Extractor', online_video_editor: 'Online Video Editor', audio_cutter: 'Audio Cutter',
        audio_normalizer: 'Audio Normalizer', audio_pitch_shifter: 'Audio Pitch Shifter', music_video_maker: 'Music Video Maker'};

    const here = new URL(location), id = here.searchParams.get(KEY);
    if (id) {
        here.searchParams.delete(KEY);                 // a reload, a bookmark or a copied link is to have nothing of it
        history.replaceState(history.state, '', here);
        arrive(id);
    }
    addEventListener('resize', () => { if (pill) settle(); });
    setTimeout(() => sweep().catch(() => {}), 3000);
})();
