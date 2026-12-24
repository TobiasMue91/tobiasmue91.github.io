/* The key a phone's number pad lacks, beside the field that needs it.

     <script src="../keys.js" defer></script>            in the head, after the viewport tag
     <input inputmode="decimal" data-keys="-">            a number that may be negative: ± puts the minus in front, or takes it away
     <input inputmode="decimal" data-keys=":">            a time or a ratio: the colon goes in at the cursor
     <input inputmode="decimal" data-keys="yr mo">        several, with a space between them; each is typed as it stands

   On an iPhone inputmode="numeric" is the ten digits and "decimal" the digits and one decimal sign: no minus, no colon, nothing else, and no way
   to another keyboard (WebKit bug 193825). Many an Android pad has no colon either. While such a field has the cursor on a touch
   screen, its missing keys stand in a small bar beside it, where it covers least. The number pad stays up, and the page
   gets an ordinary `input` event, as if the key had been typed, and a `change` when the field is left.
   data-keys is read when the field gets the cursor and may be set and removed by script (say so with dispatchEvent(new Event('keyschange')) on the field if it
   has the cursor just then). Text fields only: type="number" hides its text from scripts, and without inputmode iPhones give it a keyboard with a minus.
   A field that takes mostly words wants inputmode="text" and no keys.
   Test: npm run test:keys */
(() => {
    const touch = matchMedia('(pointer: coarse)');
    const NAMES = {'-': 'Plus or minus', ':': 'Colon', '/': 'Slash'};
    let bar = null, row = null, field = null, away = 0, spot = 0, edited = false;

    const build = () => {
        bar = document.createElement('div');
        bar.id = 'missing-keys';
        // Outside the page's flow and, where the browser knows popovers, above everything in it
        bar.style.cssText = 'all:initial;position:absolute;left:0;top:0;z-index:2147483647';
        if (bar.showPopover) bar.popover = 'manual';
        const root = bar.attachShadow({mode: 'open'});
        root.innerHTML = `<style>
div{display:flex;gap:4px}
button{all:unset;box-sizing:border-box;min-width:44px;height:44px;padding:0 10px;border-radius:10px;background:#33373f;color:#fff;font:500 21px/44px system-ui,sans-serif;
  box-shadow:0 0 0 1px #ffffff59,0 2px 8px #00000066;
  text-align:center;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
button:active{background:#6a7080}
</style><div role="toolbar" translate="no" aria-label="Keys the number pad lacks"></div>`;
        row = root.querySelector('div');
        // The field keeps the cursor, and with it the number pad; a page that closes something on a tap elsewhere does not see this one
        for (const type of ['mousedown', 'pointerdown', 'touchstart', 'touchend', 'pointerup', 'mouseup']) bar.addEventListener(type, e => { if (type === 'mousedown') e.preventDefault(); e.stopPropagation(); }, {passive: type !== 'mousedown'});
        bar.addEventListener('click', e => {
            e.stopPropagation();
            const key = e.composedPath().find(x => x.dataset && x.dataset.key);
            if (key && field) press(key.dataset.key);
        });
    };

    const press = key => {
        clearTimeout(away);
        const el = field;
        if (document.activeElement !== el) el.focus({preventScroll: true});
        const text = el.value, from = el.selectionStart ?? text.length, to = el.selectionEnd ?? from;
        if (key === '-') {
            const sign = /^\s*[-\u2212\u2013]\s*/.exec(text), all = to > from && from === 0 && to === text.length;
            if (!sign && el.maxLength >= 0 && text.length >= el.maxLength) return;
            el.setRangeText(sign ? '' : '-', 0, sign ? sign[0].length : 0, 'preserve');
            // A page that marks the number when it is tapped: the digits stay marked, so the number can be kept or typed anew behind its sign
            if (all) el.setSelectionRange(sign ? 0 : 1, el.value.length);
            else if (!sign && !to) el.setSelectionRange(1, 1);
        } else {
            if (el.maxLength >= 0 && text.length - (to - from) + key.length > el.maxLength) return;
            el.setRangeText(key, from, to, 'end');
        }
        edited = true;
        el.dispatchEvent(new InputEvent('input', {bubbles: true, inputType: 'insertText', data: key}));
        if (!el.isConnected) hide();
    };

    // Where the bar may stand: above, beside or below the field. Its label mostly stands at the left, its message below.
    const GAP = 5, SPOTS = [
        (f, w, h) => [f.right - w, f.top - h - GAP], (f, w, h) => [f.left, f.top - h - GAP], (f, w, h) => [f.right + GAP, f.top + (f.height - h) / 2],
        (f, w, h) => [f.left - w - GAP, f.top + (f.height - h) / 2], (f, w, h) => [f.right - w, f.bottom + GAP], (f, w, h) => [f.left, f.bottom + GAP]];
    const sight = () => {
        const v = self.visualViewport;
        return v ? {left: v.offsetLeft, top: v.offsetTop, right: v.offsetLeft + v.width, bottom: v.offsetTop + v.height} : {left: 0, top: 0, right: innerWidth, bottom: innerHeight};
    };
    // What a bar there would cover: something to tap weighs more than words, words more than nothing
    const covers = (x, y, w, h) => {
        const met = new Set();
        for (const px of [2, w / 2, w - 2]) for (const py of [2, h / 2, h - 2]) { const e = document.elementFromPoint(x + px, y + py); if (e && e !== bar) met.add(e); }
        let cost = 0;
        for (const e of met) {
            if (e === field || e.closest('a,button,input,select,textarea,summary,label input,[role=button],[role=slider]')) cost += 4;
            const range = document.createRange();
            for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) {
                range.selectNodeContents(n);
                if ([...range.getClientRects()].some(t => t.left < x + w && t.right > x && t.top < y + h && t.bottom > y)) { cost += 2; break; }
            }
        }
        return cost;
    };
    const place = again => {
        if (!field) return;
        if (!field.isConnected) return hide();
        const f = field.getBoundingClientRect(), v = sight();
        const cx = f.left + f.width / 2, cy = f.top + f.height / 2, over = document.elementFromPoint(cx, cy);
        // Scrolled out of sight, or under a bar of the page
        const gone = cy < v.top || cy > v.bottom || !!over && over !== bar && over !== field && !over.contains(field) && !field.closest('label')?.contains(over);
        bar.style.visibility = gone ? 'hidden' : '';
        if (gone) return;
        const {width: w, height: h} = bar.getBoundingClientRect();
        const at = i => { const [x, y] = SPOTS[i](f, w, h); return [Math.max(v.left + 4, Math.min(x, v.right - w - 4)), y]; };
        const fits = i => { const [x, y] = at(i); return y >= v.top + 2 && y + h <= v.bottom - 2 && (x + w <= f.left || x >= f.right || y + h <= f.top || y >= f.bottom); };
        if (again === true || !fits(spot)) {
            bar.style.visibility = 'hidden';                       // so that it does not stand in its own way
            let least = Infinity;
            spot = 0;
            for (let i = 0; i < SPOTS.length; i++) if (fits(i)) { const c = covers(...at(i), w, h) + (i > 3 ? 1.5 : 0) + i / 10; if (c < least) { least = c; spot = i; } }
            bar.style.visibility = '';
        }
        const [x, y] = at(spot);
        bar.style.left = bar.style.top = '0px';
        const b = bar.getBoundingClientRect();
        bar.style.left = x - b.left + 'px';
        bar.style.top = y - b.top + 'px';
    };
    // The browser says `change` only for what it typed itself
    const settle = () => { if (edited && field) { edited = false; field.dispatchEvent(new Event('change', {bubbles: true})); } };

    const hide = () => { clearTimeout(away); field = null; if (bar) bar.remove(); };

    const show = el => {
        clearTimeout(away);
        const keys = (el.dataset.keys || '').split(' ').filter(Boolean);
        if (!keys.length || !touch.matches || el.readOnly || el.disabled) return hide();
        if (!bar) build();
        if (field !== el) edited = false;
        field = el;
        row.replaceChildren(...keys.map(k => {
            const b = document.createElement('button');
            b.type = 'button'; b.tabIndex = -1; b.dataset.key = k;
            b.textContent = k === '-' ? '±' : k;
            b.setAttribute('aria-label', NAMES[k] || k);
            return b;
        }));
        // An open modal dialog takes no taps outside itself
        const home = el.closest('dialog') || document.documentElement;
        if (bar.parentNode !== home) home.append(bar);
        if (bar.popover && !bar.matches(':popover-open')) bar.showPopover();
        place(true);
    };

    document.addEventListener('focusin', e => { if (e.target.matches?.('input,textarea')) show(e.target); });
    document.addEventListener('focusout', e => { if (e.target === field) { settle(); clearTimeout(away); away = setTimeout(hide, 150); } });
    document.addEventListener('change', e => { if (e.target === field) edited = false; }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === field) settle(); }, true);
    document.addEventListener('keyschange', e => { if (e.target === document.activeElement) show(e.target); }, true);
    addEventListener('scroll', () => place(), {capture: true, passive: true});
    addEventListener('resize', () => place(true));
    if (self.visualViewport) for (const type of ['resize', 'scroll']) visualViewport.addEventListener(type, () => place(type === 'resize'));
    if (document.activeElement?.dataset?.keys) show(document.activeElement);
})();
