/* A Windows contrast theme (the CSS calls it "forced colours"; Firefox has it on every system) leaves a page's words readable and takes away every
   background, shadow and gradient. A button without a border is a loose word then, no tab shows which one is open, and a slider drawn by the page has
   no thumb. This gives them back, for whoever has such a theme and nobody else:

     <script src="../contrast.js" defer></script>      only on a page without related.js, which loads it by itself when it is needed

   * Buttons, tabs and the like get an edge where they have none; what is pressed, picked or checked (aria-pressed, -selected, -checked, -current, or a
     class such as "on" and "active") gets a thick one in the theme's own colour for that.
     Where there is no room for an edge the word is underlined, and an icon whose own colour cannot be seen on the theme's ground takes the text's.
     A label around a radio button or a box that the page hides counts as a button, too.
   * Sliders whose look is the page's own get a line and a thumb.
   * An empty element that has its background or its width from a style attribute is a colour sample or the filling of a bar: it keeps its colour.
   * What is marked in a text (<mark>) gets a dotted frame, and the text's colour: the browser takes it for black on yellow and writes it in black, on black
     where the page has given it another background.
   What it cannot know is a page's own to say: a board, pieces, colour samples, whatever is drawn by backgrounds alone or means something by its colour.
   Such a part keeps its colours with one line of the page's CSS, and this file then leaves everything in it alone:

     @media (forced-colors: active) { #board { forced-color-adjust: none } }

   The page's background and text colour around it are the theme's, so the part needs a background and a text colour of its own. Not for running text: who
   sets such a theme needs it there most.
   Test: npm run test:contrast */
(() => {
    const forced = matchMedia('(forced-colors: active)');
    const PRESSABLE = 'button,summary,input[type=button],input[type=submit],input[type=reset],[role=button],[role=tab],[role=radio],[role=option],[role=switch],[role=checkbox],[role=menuitemradio],a[class],a:has(> svg),label:has(input[type=radio],input[type=checkbox])';
    const PICKED = '[aria-pressed=true],[aria-selected=true],[aria-checked=true],[aria-current]:not([aria-current=false]),.on,.active,.selected,.sel,.current,.is-active,.is-on,.picked,.chosen';
    const CSS = `@media (forced-colors: active) {
[data-contrast=edge] { outline: 1px solid ButtonBorder; outline-offset: -1px }
input[data-contrast=hidden] + :is(label, span) { outline: 1px solid ButtonBorder; outline-offset: -1px }
[data-contrast]:not(html):is(${PICKED}, :has(input:checked)), input[data-contrast=hidden]:checked + :is(label, span) { outline: 3px solid Highlight; outline-offset: -2px }
[data-contrast]:is(:focus-visible, :has(input:focus-visible)), input[data-contrast=hidden]:focus-visible + :is(label, span) { outline: 4px double CanvasText; outline-offset: 1px }
[data-contrast=word] { text-decoration: underline }
[data-contrast=word]:is(${PICKED}) { outline-offset: 2px }
:where(${PICKED}):where([data-contrast]:not(html)) { z-index: 1 }
mark { background: none !important; color: CanvasText !important; outline: 2px dotted CanvasText }
:is(div, span, i, b, em, button):is([style*="background"], [style*="width:"]):empty { forced-color-adjust: none }
:is(div, span, i, b):has(> :is(div, span, i, b)[style*="width:"]:empty:only-child) { outline: 1px solid GrayText }
input[data-contrast=slider] { forced-color-adjust: none; background: linear-gradient(CanvasText, CanvasText) center / 100% 3px no-repeat !important; box-shadow: none !important }
input[data-contrast=slider]::-webkit-slider-runnable-track { background: none !important; box-shadow: none !important }
input[data-contrast=slider]::-moz-range-track { background: none !important; box-shadow: none !important }
input[data-contrast=slider]::-webkit-slider-thumb { background: Highlight !important; border: 2px solid CanvasText !important; box-shadow: none !important; opacity: 1 !important }
input[data-contrast=slider]::-moz-range-thumb { background: Highlight !important; border: 2px solid CanvasText !important; box-shadow: none !important; opacity: 1 !important }
}`;

    const hidden = e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.opacity === '0' || s.visibility === 'hidden' || s.display === 'none' || s.appearance === 'none' || s.clipPath !== 'none' || s.clip !== 'auto' || r.width < 3; };
    const look = e => {
        const s = getComputedStyle(e);
        if (s.forcedColorAdjust === 'none' && e.dataset.contrast !== 'slider') return;
        if (e.type === 'range') { if (s.appearance === 'none') e.dataset.contrast = 'slider'; return; }
        const box = e.tagName === 'LABEL' && e.querySelector('input[type=radio],input[type=checkbox]');
        if (box) { // words beside a box that can be seen need nothing; `input + span` inside is a button or switch of its own
            const next = box.nextElementSibling;
            if (!hidden(box) || box.dataset.contrast === 'hidden') return;
            if (next && /^(SPAN|LABEL)$/.test(next.tagName)) { box.dataset.contrast = 'hidden'; return; }
        }
        const edge = ['Top', 'Bottom', 'Left', 'Right'].filter(k => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none').length;
        // A link counts only where the page has made a button of it; a word in a sentence has the theme's own colour for links
        const word = e.innerText?.trim(), roomy = parseFloat(s.paddingTop) >= 4 && parseFloat(s.paddingLeft) >= 6;
        if (e.tagName === 'A' && !word && e.offsetWidth) return icon(e);
        if (e.tagName === 'A' && !(/inline-|block|flex|grid/.test(s.display) && roomy)) return;
        e.dataset.contrast = edge > 2 || e.tagName === 'SUMMARY' ? 'plain' : tight(e) ? 'word' : 'edge';
        if (!e.offsetWidth) return shown.observe(e); // its room and its icon can only be looked at once it is there
        icon(e);
    };
    const shown = new IntersectionObserver(list => list.forEach(x => { if (x.target.offsetWidth) { shown.unobserve(x.target); look(x.target); } }));
    // A frame on a word without room around it would touch its letters: such a button is underlined instead
    const tight = e => {
        if (!e.innerText || e.innerText.trim().length < 2) return false;
        const r = document.createRange(), b = e.getBoundingClientRect();
        r.selectNodeContents(e);
        const t = r.getBoundingClientRect();
        return t.width > 0 && Math.min(t.left - b.left, b.right - t.right) < 3;
    };
    // An icon drawn in a colour of the page's own, dark on dark or white on white now, takes the colour of the words on buttons; so do bars made of thin
    // empty elements, and the knob of a switch. The button gets a ground, for it may lie on a picture
    const light = c => { const m = c.match(/[\d.]+/g); return !m || m[3] === '0' ? null : m[0] * .3 + m[1] * .55 + m[2] * .15; };
    const set = (e, k, v) => e.style.setProperty(k, v, 'important');
    const icon = e => {
        const ground = light(getComputedStyle(document.documentElement).backgroundColor) ?? light(getComputedStyle(document.body).backgroundColor) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 0 : 255);
        const pictures = [...e.querySelectorAll('svg')];
        for (const svg of pictures) {
            const inks = [];
            for (const part of svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon,use')) {
                const s = getComputedStyle(part);
                for (const k of ['fill', 'stroke']) { const v = s[k] === 'none' ? null : light(s[k]); if (v !== null) inks.push([part, k, v]); }
            }
            if (inks.length && inks.every(([, , v]) => Math.abs(v - ground) < 70)) inks.forEach(([part, k]) => set(part, k, 'ButtonText'));
        }
        if (e.innerText?.trim() || e.offsetWidth > 70 || e.offsetHeight > 70 || e.querySelector('img,canvas')) return;
        const bars = pictures.length ? [] : [...e.querySelectorAll('i,span,b')].filter(b => !b.childNodes.length && !b.style.background && b.offsetWidth && (Math.min(b.offsetWidth, b.offsetHeight) < 7 || e.matches('[role=switch]')));
        for (const b of bars) {
            set(b, 'transition', 'none');
            set(b, 'forced-color-adjust', 'none');
            const shadow = getComputedStyle(b).boxShadow; // two of three bars of a menu are often its shadows
            set(b, 'background', 'ButtonText');
            if (shadow !== 'none') set(b, 'box-shadow', shadow.replace(/rgba?\([^)]*\)/g, 'ButtonText'));
        }
        if (pictures.length || bars.length) set(e, 'background-color', 'ButtonFace');
    };
    const all = root => { if (root.matches?.(PRESSABLE + ',input[type=range]')) look(root); root.querySelectorAll?.(PRESSABLE + ',input[type=range]').forEach(look); };

    let on = false;
    const go = () => {
        if (on || !forced.matches) return;
        on = true;
        const style = document.createElement('style');
        style.textContent = CSS;
        document.head.append(style);
        all(document);
        document.documentElement.dataset.contrast = 'on';
        // What a page makes later: gathered, and looked at a moment afterwards
        let fresh = new Set(), wait = 0;
        new MutationObserver(list => {
            for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) fresh.add(n);
            if (fresh.size && !wait) wait = setTimeout(() => { wait = 0; const now = fresh; fresh = new Set(); now.forEach(n => { if (!n.isConnected) return; all(n); if (n.closest('svg') || n.tagName === 'svg') { const b = n.closest('[data-contrast]:not(html)'); if (b) icon(b); } }); }, 60);
        }).observe(document.body, {childList: true, subtree: true});
    };
    go();
    forced.addEventListener('change', go);
})();
