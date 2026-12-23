/* What a visitor makes on a page is still there after a reload, or after the phone dropped the tab.

     <script src="../keep.js"></script>             in the head, before the page's own scripts
     <kept-work what="table"></kept-work>           where a line may say that it came back; empty and gone until then
     if (window.Keep) Keep.work({key, read, write}) once the page stands there as a new visitor sees it

   key    the page's name; the work is in localStorage under `kept.<key>`, in this browser and nowhere else
   read   returns the work as something JSON can hold. What it returns at the time of the call is the untouched page:
          work equal to that is never stored, so an example nobody changed does not come back as "yours"
   write  puts such a value on the page, preview and output included. It throws on a value it cannot use, and must not
          put half of one there; the page then starts afresh
   old    optional: {key, work}: where an earlier version of the page stored its work, and what turns that text into a
          value for `write` (or null, if it holds nothing worth having). Moved over once, then removed
   told   optional: told(true) after each time something was stored, told(false) when the browser had no room for it
   address  optional: returns the part of the address that brings work of its own (a shared link), or ''. It wins over
          what is kept, unless the kept work was last changed under that same address

   Saves half a second after a click, key or drawn line, and at once when the page is hidden. Returns {save}.
   For work somebody makes by hand and would have to make again: a table, a drawing, a letter. Not for signatures,
   passwords or text that is only passed through a converter; on a shared computer the next person would find it.
   Test: npm run test:kept */
(() => {
    const copy = v => JSON.parse(JSON.stringify(v));

    class Note extends HTMLElement {
        say(text, label, act) {
            this.textContent = '';
            Object.assign(this.style, {display: 'flex', flexWrap: 'wrap', gap: '0 12px', alignItems: 'center', font: '14px/1.4 system-ui, sans-serif'});
            this.setAttribute('role', 'status');
            const line = document.createElement('span');
            // Where it is kept is said only where that fits on the same line.
            line.textContent = typeof text === 'string' ? text : text[0] + (this.clientWidth < 560 ? '' : ' ' + text[1]);
            const go = this.button(label, act), x = this.button('\u00d7', () => { this.textContent = ''; this.style.display = 'none'; });
            x.setAttribute('aria-label', 'Hide this line');
            x.style.textDecoration = 'none';
            x.style.padding = '8px 10px';
            this.append(line, go, x);
            return go;
        }
        // Pages style their buttons in every way there is; these are quiet links with room for a finger.
        button(label, act) {
            const b = Object.assign(document.createElement('button'), {type: 'button', textContent: label, onclick: act});
            b.style.cssText = 'all:unset;box-sizing:border-box;cursor:pointer;font:14px/1.4 system-ui,sans-serif;color:inherit;text-decoration:underline;text-underline-offset:3px;padding:8px 0;border-radius:4px';
            b.onfocus = () => { if (b.matches(':focus-visible')) b.style.outline = '2px solid currentColor'; };
            b.onblur = () => { b.style.outline = ''; };
            return b;
        }
    }
    if (window.customElements && !customElements.get('kept-work')) customElements.define('kept-work', Note);

    window.Keep = {
        work({key, read, write, old, told, address = () => ''}) {
            const KEY = 'kept.' + key, fresh = copy(read()), blank = JSON.stringify(fresh), note = document.querySelector('kept-work');
            const what = (note && note.getAttribute('what')) || 'work';
            let last = blank, timer = 0, saysBack = false;

            const save = () => {
                clearTimeout(timer);
                let now, ok = true;
                try { now = JSON.stringify(read()); } catch { return; }
                if (now === last) return;
                try {
                    if (now === blank) localStorage.removeItem(KEY);
                    else localStorage.setItem(KEY, JSON.stringify({v: 1, address: address(), work: JSON.parse(now)}));
                    last = now;
                    if (now === blank && saysBack) { note.textContent = ''; note.style.display = 'none'; saysBack = false; }
                } catch { ok = false; }
                if (told) told(ok);
            };
            const put = work => {
                try { write(copy(work)); return true; } catch { write(copy(fresh)); return false; }
            };
            const offerFreshStart = () => note && (saysBack = true) && note.say([`Your last ${what} is back.`, 'It is kept in this browser only.'], 'Start over', () => {
                const was = copy(read());
                saysBack = false;
                put(fresh); save();
                note.say('Started over.', 'Undo', () => { put(was); save(); offerFreshStart(); }).focus();
            });

            let kept = null, text = null, moved = false;
            try { kept = JSON.parse(localStorage.getItem(KEY)); } catch {}
            if (!kept || typeof kept !== 'object' || kept.v !== 1) kept = null;
            if (old) {
                try { text = localStorage.getItem(old.key); } catch {}
                try { const work = !kept && text !== null && old.work(text); if (work) kept = {work, address: ''}, moved = true; } catch {}
            }
            const here = address();
            if (kept && (!here || kept.address === here)) {
                if (!put(kept.work)) { if (!moved) try { localStorage.removeItem(KEY); } catch {} }
                else if (JSON.stringify(read()) !== blank) { save(); offerFreshStart(); }
            } else if (kept && note) {
                note.say(`This ${what} came with the link. Your own last one is still kept until you change this one.`, 'Open mine', () => {
                    if (put(kept.work)) { save(); offerFreshStart(); }
                });
            }
            // The old copy goes only once the new one is safely stored, or if there was nothing in it.
            if (text !== null && (!moved || last !== blank || JSON.stringify(read()) === blank)) try { localStorage.removeItem(old.key); } catch {}

            const soon = () => { clearTimeout(timer); timer = setTimeout(save, 500); };
            // On the window and in the capture phase, so that a page that stops an event does not stop the saving.
            for (const type of ['input', 'change', 'click', 'keyup', 'pointerup', 'pointercancel', 'paste', 'drop']) addEventListener(type, soon, true);
            document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
            addEventListener('pagehide', save);
            return {save};
        },

        // read and write for a page whose work is its own form fields. ids: their ids; after: draws the page again.
        fields(ids, after) {
            const all = ids.map(id => document.getElementById(id)).filter(Boolean), box = e => e.type === 'checkbox' || e.type === 'radio';
            return {
                read: () => Object.fromEntries(all.map(e => [e.id, box(e) ? e.checked : e.value])),
                write(work) {
                    if (!work || typeof work !== 'object' || Array.isArray(work)) throw new TypeError('not a set of fields');
                    for (const e of all) if (e.id in work) {
                        if (box(e)) { e.checked = work[e.id] === true; continue; }
                        const was = e.value;
                        e.value = String(work[e.id]);
                        if (e.tagName === 'SELECT' && e.selectedIndex < 0) e.value = was;   // an option that is gone
                    }
                    if (after) after(work);
                }
            };
        }
    };
})();
