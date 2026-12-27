/* A file dropped or pasted anywhere on a page that opens files is opened by the page.

     <script src="../drop.js" defer></script>        in the head, after the viewport tag

   Without this a file let go beside the drop box, or anywhere on a page that has none, is opened by the browser itself:
   in a new tab, or in some browsers in place of the page. This takes only what the page's own handlers left alone (they
   call preventDefault() on what they want) and hands it to the page's <input type=file>, as if it had been chosen there. The page
   needs no code for it, only a field that is in the document. A frame marks the page while a file is over it.
   With several fields the one nearest the spot gets the file, of those whose `accept` fits (the one in the same card or
   section, else the first on the page); one in a closed panel or tab is left out, and an open
   modal dialog counts alone. Folder and camera fields never do, nor one marked `data-nodrop`. A file nobody wants is
   not opened either: a line says which ones the page opens.
   Ctrl+V does the same with a screenshot, a copied picture or a file copied in Explorer or Finder, which the browser otherwise ignores.
   With several fields the paste goes to the one nearest the text field it lands in, or the place last pressed. Text comes first: cells
   from Excel bring a picture of themselves along, and stay text. With the cursor in a one-line field or among words already typed
   nothing is opened, and a line says how to; only an empty text area takes a file.
   Text, links and things dragged within the page are none of its business.
   Test: npm run test:drop */
(() => {
    let own = false, frame = null, pill = null, idle = 0;
    const files = e => !own && !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const EXT = {image: /\.(png|jpe?g|jfif|gif|webp|avif|bmp|svg|ico|hei[cf]|tiff?)$/i, audio: /\.(mp3|wav|m4a|aac|flac|og[ga]|opus|weba|aiff?|wma)$/i, video: /\.(mp4|mov|mkv|webm|m4v|avi|ogv|wmv|flv)$/i, text: /\.(txt|md|csv|tsv|log|srt|vtt|html?|css|js|xml|ya?ml|ini)$/i};

    // Systems leave out the type of a file they do not know, so its ending counts as well.
    function fits(file, field) {
        const want = field.accept.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
        const name = file.name.toLowerCase(), type = file.type.toLowerCase();
        return !want.length || want.some(w => w === '*' || w === '*/*' || (w[0] === '.' ? name.endsWith(w)
            : w.endsWith('/*') ? type.startsWith(w.slice(0, -1)) || (!type && !!EXT[w.slice(0, -2)]?.test(name)) : type === w));
    }

    const shown = el => !el || (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);
    const dialog = () => [...document.querySelectorAll('dialog[open]')].filter(d => d.matches(':modal')).pop();
    // The field itself is often hidden behind a button; what must be on the page is the place it stands in.
    const fields = () => [...(dialog() || document).querySelectorAll('input[type=file]')].filter(f =>
        !f.disabled && !f.webkitdirectory && !f.hasAttribute('capture') && !f.hasAttribute('data-nodrop') && shown(f.parentElement));

    function put(el) { const host = dialog() || document.documentElement; if (el.parentNode !== host) host.append(el); }
    // A preview in a frame would take the drop into itself, out of reach: while a file is over the page, frames let it through.
    // Not where the page has no use for a file: then a program running in the frame may have one.
    const shield = document.createElement('style');
    shield.textContent = 'iframe{pointer-events:none!important}';
    let shut = 0;
    function cover(on) {
        clearTimeout(shut);
        if (!on) return shield.remove();
        if (!shield.isConnected) document.head.append(shield);
        shut = setTimeout(() => shield.remove(), 700);
    }
    function mark(on) {
        clearTimeout(idle);
        if (!on) { frame?.remove(); return; }
        if (!frame) {
            frame = document.createElement('div');
            frame.setAttribute('aria-hidden', 'true');
            frame.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646;box-sizing:border-box;pointer-events:none;border:4px solid #2f7bff;box-shadow:inset 0 0 0 2px #fff';
        }
        put(frame);
        idle = setTimeout(() => frame.remove(), 700);   // dragover repeats while a file is over the page; no more of it: it has left
    }
    function say(text) {
        if (!pill) {
            pill = document.createElement('div');
            pill.setAttribute('role', 'status');
            pill.style.cssText = 'all:initial;position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483647;' +
                'box-sizing:border-box;width:max-content;max-width:min(560px,calc(100vw - 32px));padding:11px 18px;border-radius:22px;background:#16181d;color:#fff;' +
                'font:500 15px/1.35 system-ui,sans-serif;text-align:center;overflow-wrap:anywhere;box-shadow:0 0 0 1px #ffffff40,0 6px 24px #0006;pointer-events:none';
        }
        put(pill);
        pill.textContent = text;
        clearTimeout(pill.timer);
        pill.timer = setTimeout(() => pill.remove(), 6000);
    }
    const NAMES = {'image/*': 'pictures', 'audio/*': 'audio', 'video/*': 'video', 'text/*': 'text files'};
    function kinds(list) {
        const all = [...new Set(list.flatMap(f => f.accept.toLowerCase().split(',')).map(s => s.trim()).filter(Boolean))];
        const wide = all.filter(w => NAMES[w]).map(w => NAMES[w]);
        const covered = w => Object.keys(EXT).some(k => all.includes(k + '/*') && EXT[k].test(w));
        const ends = all.map(w => w[0] === '.' ? w : /^(image|audio|video)\/[a-z0-9]+$/.test(w) ? '.' + w.split('/')[1].replace('jpeg', 'jpg') : '')
            .filter(w => w && !covered(w));
        const out = [...wide, ...new Set(ends)];
        return out.length > 8 ? out.slice(0, 7).join(', ') + ' and more' : out.join(', ').replace(/, ([^,]*)$/, ' and $1');
    }

    // Let go on a visible file field, the browser itself puts the file in there.
    const native = e => e.composedPath()[0]?.type === 'file';

    function over(e) {
        if (native(e)) return mark(false);
        if (e.defaultPrevented) return mark(false);     // over the page's own drop box, which shows it in its own way
        e.preventDefault();
        const any = fields().length > 0 || !!dialog();     // behind a dialog the drop says why nothing opens
        e.dataTransfer.dropEffect = any ? 'copy' : 'none';
        mark(any);
    }
    const folder = i => !!i.webkitGetAsEntry?.()?.isDirectory;
    // Puts what came by drop or paste into a field: of those that fit, the one nearest to where it landed.
    function hand(data, at, act) {
        const folders = new Set([...data.items].filter(i => i.kind === 'file').map((i, n) => folder(i) ? n : -1));
        const got = [...data.files].filter((f, n) => !folders.has(n)), list = fields();
        if (!list.length) return dialog() && say('Close this window first, then drop the file again.');
        if (!got.length) return data.files.length && say(document.querySelector('input[webkitdirectory]') && act === 'drop' ? 'That is a folder. Drop it on the box for files.' : `That is a folder. ${act === 'drop' ? 'Drop' : 'Copy and paste'} the files in it instead.`);
        const able = list.filter(f => got.some(g => fits(g, f)));
        let field = able[0];
        for (; able.length > 1 && at; at = at.parentElement) {
            const near = able.find(f => at.contains(f));
            if (near) { field = near; break; }
        }
        if (!field) return say(`${got[0].name} cannot be opened here. This page opens ${kinds(list)}.`);
        const good = got.filter(g => fits(g, field)), take = field.multiple ? good : good.slice(0, 1);
        const box = new DataTransfer();
        for (const f of take) box.items.add(f);
        field.files = box.files;
        field.dispatchEvent(new Event('input', {bubbles: true}));
        field.dispatchEvent(new Event('change', {bubbles: true}));
        if (take.length < got.length) say(field.multiple ? `${got.length - take.length} of ${got.length} files cannot be opened here.` : `One file at a time: opened ${take[0].name}.`);
        return true;
    }
    function drop(e) {
        mark(false);
        if (e.defaultPrevented || native(e)) return;
        e.preventDefault();
        hand(e.dataTransfer, e.composedPath()[0], 'drop');
    }

    let pressed = null;
    addEventListener('pointerdown', e => { pressed = e.composedPath()[0]; }, true);
    function paste(e) {
        const data = e.clipboardData, to = e.composedPath()[0];
        if (e.defaultPrevented || !data?.files.length) return;
        // Text goes where it always went. Only a file manager's own note, the name or path of each file, is no text.
        const lines = data.getData('text/plain').split(/[\r\n]+/).filter(l => l.trim());
        if (!lines.every(l => [...data.files].some(f => l.trim().endsWith(f.name) || l.trim().endsWith(encodeURIComponent(f.name))))) return;
        if (to.isContentEditable && to.closest('[contenteditable]')?.contentEditable !== 'plaintext-only') return;    // rich text takes pictures itself
        // Whoever has the cursor among words wants words, and most often forgot that a screenshot is in the clipboard: it must not replace what they typed.
        const typing = !to.readOnly && (to.tagName === 'TEXTAREA' ? !!to.value : to.tagName === 'INPUT' && /^(text|search|url|tel|email|password|number|date|time|month|week|datetime-local)$/.test(to.type));
        if (typing && fields().some(f => [...data.files].some(g => fits(g, f)))) return lines.length || say(`Click beside the text first, then paste ${data.files[0].name} to open it.`);
        if (dialog() && !fields().length) return;
        const loose = !to.matches?.('input, textarea, select, button, [contenteditable]') && pressed?.isConnected;
        if (hand(data, loose ? pressed : to, 'paste')) e.preventDefault();
    }

    // Last in line: put behind every listener the page has, anew for each event.
    for (const [type, fn] of [['dragover', over], ['drop', drop]]) addEventListener(type, e => {
        removeEventListener(type, fn);
        if (!files(e)) return mark(false);
        cover(type !== 'drop' && fields().length > 0);
        addEventListener(type, fn, {once: true});
    }, true);
    addEventListener('paste', e => { removeEventListener('paste', paste); addEventListener('paste', paste, {once: true}); }, true);
    addEventListener('dragenter', e => { if (files(e)) cover(fields().length > 0); }, true);
    // A picture dragged from the page itself comes as a file, too.
    addEventListener('dragstart', () => { own = true; }, true);
    // No pointer moves during a drag, so a move ends it, too: a page that rebuilds its list never hears `dragend`.
    for (const type of ['dragend', 'pointermove']) addEventListener(type, () => { own = false; }, true);
})();
