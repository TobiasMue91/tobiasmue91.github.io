/* Pages of PDFs put together into a new PDF: nothing of a page that was left out comes along, and what belongs to the pages does.

     importScripts(pdf-lib, '../pdfpages.js')   or   <script src="../pdfpages.js"></script>     after pdf-lib, in a worker or a page
     const doc = PdfPages.assemble(PDFLib, {a: docA, b: docB}, [{id: 'a', page: 0}, {id: 'b', page: 4, rotate: 90}]);
     await doc.save({updateFieldAppearances: false});

   The sources are PDFDocuments (load them with {updateMetadata: false}) and are not changed; `page` counts from 0, `rotate` is added to the
   page's own turn. A page may be asked for twice. onPage(done, total) is called after each page.

   pdf-lib's own copyPages follows every reference a page holds. A contents page split from a report of 60 pages brought the 59 others along,
   out of sight but in the file, because it links to them. Links led nowhere after a merge, bookmarks were gone, and two copies of one form
   had fields of the same name, so Chrome showed the first person's answers in the second person's form. Here instead:
   * a link or bookmark to a page that is in the new file leads there, named places included; one to a page that is not is left out;
   * form fields stay fields. Where two files use the same names, the later one's stand under a name of their own ("form2.city"), and lose
     their automatic sums, which would add up the first form's numbers;
   * a signed signature cannot survive a merge or a split: its picture stays, the claim that the file is signed goes. signed(PDFLib, doc) tells;
   * a list of pictures and fonts that serves pages left out as well keeps only what the drawing commands here name;
   * layers that were switched off stay off.
   Not carried over: tags for screen readers, page labels, attached files, scripts of the whole document.
   Test: npm run test:pdfpages */
(function (root) {
    'use strict';

    function assemble(L, sources, steps, onPage) {
        const {PDFName, PDFDict, PDFArray, PDFRef, PDFStream, PDFRawStream, PDFNull, PDFNumber, PDFBool, PDFString, PDFHexString, PDFPageLeaf, PDFPage} = L;
        const N = s => PDFName.of(s), isDict = o => o instanceof PDFDict, isText = o => o instanceof PDFString || o instanceof PDFHexString;
        const bytesOf = o => String.fromCharCode(...o.asBytes());        // a name or a string, to compare one with the other
        const todo = [], doc = empty();
        let draining = false;
        return build();

        function empty() {                 // PDFDocument.create() does the same, but only as a promise
            const ctx = L.PDFContext.create(), tree = ctx.register(L.PDFPageTree.withContext(ctx));
            ctx.trailerInfo.Root = ctx.register(L.PDFCatalog.withContextAndPages(ctx, tree));
            return new L.PDFDocument(ctx, false, false);
        }

        function build() {
            const out = doc.context, parts = new Map(), order = [];
            // 1. Which page goes where. A page asked for a second time belongs to a second "copy" of its file, with fields of its own.
            steps.forEach((step, at) => {
                let part = parts.get(step.id);
                if (!part) parts.set(step.id, part = open(sources[step.id]));
                if (!(step.page in part.pages)) throw new Error(`There is no page ${step.page + 1}`);
                const nth = part.times[step.page] = (part.times[step.page] || 0) + 1;
                const copy = part.copies[nth - 1] = part.copies[nth - 1] || {part, map: new Map(), fields: [], items: [], tops: [], boxes: []};
                const item = {copy, src: part.pages[step.page], ref: out.nextRef(), rotate: step.rotate || 0, annots: []};
                copy.map.set(item.src.ref, item.ref);
                copy.items.push(item);
                order.push(item);
            });
            // 2. Which annotations and fields come along, so that whatever points at one of them later finds it.
            for (const part of parts.values()) for (const copy of part.copies) for (const item of copy.items) listAnnots(copy, item);
            // 3. The pages.
            order.forEach((item, i) => {
                addPage(item);
                if (onPage) onPage(i + 1, order.length);
            });
            // 4. What belongs to the document: form, bookmarks, layers.
            const copies = [...parts.values()].flatMap(p => p.copies);
            form(copies);
            outline([...parts.values()]);
            layers([...parts.values()]);
            return doc;
        }

        function open(src) {
            const ctx = src.context, pages = src.getPages(), index = new Map(pages.map((p, i) => [p.ref, i]));
            const get = o => { for (let n = 0; o instanceof PDFRef && n < 20; n++) o = ctx.lookup(o); return o; };
            return {src, get, pages, index, at: (d, k) => isDict(d) ? get(d.get(N(k))) : undefined, times: [], copies: [], shared: new Map(), places: null};
        }

        // ---- copying ----
        // Everything a page needs is copied once per file and shared. Pages, annotations and fields are never followed: they are here
        // because they were chosen, or they are not here at all.
        function value(copy, o) {
            const {part} = copy;
            if (o instanceof PDFRef) {
                const own = copy.map.get(o) || part.index.has(o) && part.copies[0].map.get(o);
                if (own) return own;
                const target = part.get(o);
                if (target === undefined || target === PDFNull || barred(part, target)) return PDFNull;
                // a page used twice shares its pictures, fonts and layers, but a button of the second copy acts on the second copy
                const heavy = target instanceof PDFStream || isDict(target) && ['Font', 'FontDescriptor', 'OCG', 'OCMD'].some(t => part.at(target, 'Type') === N(t));
                const made = copy === part.copies[0] || heavy ? part.shared : copy.map;
                if (made.has(o)) return made.get(o);
                const ref = doc.context.nextRef();
                made.set(o, ref);
                todo.push([copy, target, ref]);
                if (!draining) drain();
                return ref;
            }
            if (o instanceof PDFArray) {
                const a = PDFArray.withContext(doc.context);
                for (const v of o.asArray()) a.push(value(copy, v));
                return a;
            }
            if (o instanceof PDFStream) return PDFRawStream.of(dict(copy, o.dict, ['Length'], [o]), o.getContents());
            if (isDict(o)) return dict(copy, o);
            return o;
        }
        function dict(copy, o, skip = [], commands = null) {
            const {part} = copy, d = PDFDict.withContext(doc.context), jump = part.at(o, 'S') === N('GoTo');
            const glyphs = part.at(o, 'CharProcs');                            // a font whose letters are drawn by commands
            for (const [k, v] of o.entries()) {
                const key = k.decodeText();
                if (skip.includes(key)) continue;
                if (key === 'D' && jump) d.set(k, place(copy, v) || PDFNull);
                else if (key === 'Resources' && (commands || isDict(glyphs))) d.set(k, resources(copy, commands || glyphs.values().map(part.get), v));
                else d.set(k, value(copy, v));
            }
            return d;
        }
        function drain() {                 // a queue, not a recursion: some files chain thousands of objects
            draining = true;
            while (todo.length) { const [copy, o, ref] = todo.pop(); doc.context.assign(ref, value(copy, o)); }
            draining = false;
        }
        function barred(part, o) {
            if (!isDict(o)) return false;
            const type = part.at(o, 'Type');
            if (type === N('Page') || type === N('Pages') || type === N('Catalog') || type === N('Annot') || type === N('StructElem') || type === N('StructTreeRoot')) return true;
            if (part.at(o, 'Subtype') instanceof PDFName && part.at(o, 'Rect') instanceof PDFArray) return true;            // an annotation that does not say so
            return o.has(N('T')) && (o.has(N('FT')) || o.has(N('Kids')));                                                     // a field
        }

        // ---- where links lead ----
        function places(part) {
            if (part.places) return part.places;
            const all = part.places = new Map(), seen = new Set(), cat = part.src.catalog;
            const old = part.at(cat, 'Dests');
            if (isDict(old)) for (const [k, v] of old.entries()) all.set(bytesOf(k), v);
            const nodes = [part.at(part.at(cat, 'Names'), 'Dests')];
            while (nodes.length) {
                const n = nodes.pop();
                if (!isDict(n) || seen.has(n)) continue;
                seen.add(n);
                const kids = part.at(n, 'Kids'), names = part.at(n, 'Names');
                if (kids instanceof PDFArray) for (const k of kids.asArray()) nodes.push(part.get(k));
                if (names instanceof PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) { const k = part.get(names.get(i)); if (isText(k)) all.set(bytesOf(k), names.get(i + 1)); }
            }
            return all;
        }
        // A destination as an array in the new file; null: its page is not here; undefined: nothing that can be read.
        function place(copy, dest) {
            const {part} = copy;
            let d = part.get(dest);
            if (isText(d) || d instanceof PDFName) d = part.get(places(part).get(bytesOf(d)));
            if (isDict(d)) d = part.at(d, 'D');
            if (!(d instanceof PDFArray) || !d.size()) return undefined;
            let page = d.get(0);
            if (page instanceof PDFNumber) page = (part.pages[page.asNumber()] || {}).ref;
            const ref = part.index.has(page) && (copy.map.get(page) || part.copies[0].map.get(page));
            if (!ref) return null;
            const a = PDFArray.withContext(doc.context);
            a.push(ref);
            for (const v of d.asArray().slice(1)) a.push(value(copy, part.get(v) || PDFNull));
            return a;
        }
        // What a link, a bookmark or a button does within its document: {dest}, or null if it does something else.
        function goes(copy, o) {
            const {part} = copy, act = part.at(o, 'A');
            if (o.has(N('Dest'))) return {dest: place(copy, o.get(N('Dest')))};
            if (isDict(act) && part.at(act, 'S') === N('GoTo')) return {dest: place(copy, act.get(N('D')))};
            return null;
        }

        // ---- annotations and fields ----
        function listAnnots(copy, item) {
            const {part} = copy, list = part.at(item.src.node, 'Annots');
            if (!(list instanceof PDFArray)) return;
            for (const entry of list.asArray()) {
                const o = part.get(entry);
                if (!isDict(o)) continue;
                const kind = part.at(o, 'Subtype'), go = goes(copy, o);
                if (kind === N('Link') && go && !go.dest) continue;
                const a = {o, go, ref: doc.context.nextRef(), widget: kind === N('Widget')};
                if (entry instanceof PDFRef && !copy.map.has(entry)) copy.map.set(entry, a.ref);
                if (a.widget) a.chain = chain(copy, o);
                item.annots.push(a);
            }
        }
        // From a box on the page up to the field it belongs to. The fields above get their places in the new file here.
        function chain(copy, o) {
            const {part} = copy, up = [];
            const seen = new Set([o]);
            for (let ref = o.get(N('Parent')), p = part.get(ref); isDict(p) && !seen.has(p); ref = p.get(N('Parent')), p = part.get(ref)) {
                seen.add(p);
                let f = copy.fields.find(f => f.o === p);
                if (!f) {
                    copy.fields.push(f = {o: p, ref: doc.context.nextRef(), kids: [], parent: null});
                    if (ref instanceof PDFRef) copy.map.set(ref, f.ref);
                }
                up.push(f);
            }
            const find = k => { for (const d of [o, ...up.map(f => f.o)]) if (d.has(N(k))) return part.at(d, k); };
            return {up, type: find('FT'), value: find('V'), named: !!find('T')};
        }
        function addPage(item) {
            const {copy, src, ref} = item, {part} = copy, node = PDFPageLeaf.fromMapWithContext(new Map(), doc.context);
            // B: article threads, StructParents: tags for screen readers. Both live in the document that stays behind.
            for (const [k, v] of src.node.entries()) if (!['Parent', 'Annots', 'B', 'StructParents', 'Resources'].includes(k.decodeText())) node.set(k, value(copy, v));
            for (const k of ['MediaBox', 'CropBox', 'Rotate']) if (!node.has(N(k))) { const v = src.node.getInheritableAttribute(N(k)); if (v) node.set(N(k), value(copy, v)); }
            const res = src.node.getInheritableAttribute(N('Resources'));
            if (res) node.set(N('Resources'), resources(copy, streams(part, src.node.get(N('Contents'))), res));
            const annots = [];
            for (const a of item.annots) if (addAnnot(copy, item, a)) annots.push(a.ref);
            if (annots.length) node.set(N('Annots'), doc.context.obj(annots));
            doc.context.assign(ref, node);
            const page = PDFPage.of(node, ref, doc);
            doc.addPage(page);
            if (item.rotate) page.setRotation(L.degrees(((page.getRotation().angle + item.rotate) % 360 + 360) % 360));
        }
        function addAnnot(copy, item, a) {
            const {part} = copy, o = a.o, c = a.chain;
            const signed = c && c.type === N('Sig') && isDict(c.value);
            const skip = ['P', 'StructParent'];
            if (a.go) skip.push('Dest', 'A');
            if (a.widget) skip.push('Parent');
            // A signature vouches for a file that no longer exists: what is left of it is its picture.
            if (signed) skip.push('FT', 'T', 'TU', 'TM', 'Ff', 'V', 'DV', 'Lock', 'SV', 'A', 'AA', 'MK', 'DA', 'Subtype');
            const d = dict(copy, o, skip);
            d.set(N('P'), item.ref);
            if (a.go && a.go.dest) d.set(N('A'), doc.context.obj({S: 'GoTo', D: a.go.dest}));
            if (signed) {
                if (!part.at(part.at(o, 'AP'), 'N')) return false;
                d.set(N('Subtype'), N('Stamp'));
            } else if (a.widget && c.type && c.named) {
                // hang the box under its field, and that under the one above
                let below = {ref: a.ref}, top = null;
                for (const f of c.up) { if (!f.kids.includes(below.ref)) f.kids.push(below.ref); if (below.o) below.parent = f.ref; else d.set(N('Parent'), f.ref); below = f; top = f; }
                if (!top || !copy.tops.includes(top)) copy.tops.push(top || {ref: a.ref, box: d, o});
                copy.boxes.push(d);
            }
            doc.context.assign(a.ref, d);
            return true;
        }

        // ---- the form ----
        function form(copies) {
            const all = [], names = new Set(), fonts = {}, faces = new Map(), order = [];
            const wants = new Set();
            let count = 0, dr = null, plain = false;
            for (const copy of copies) {
                if (!copy.tops.length) continue;
                const {part} = copy, af = part.at(part.src.catalog, 'AcroForm');
                count++;
                const made = new Map();
                for (const f of copy.fields) if (f.kids.length) {
                    // Options (/Opt) go by the place among the boxes: the source's order, and an empty box for one on a page left out
                    const was = part.at(f.o, 'Kids');
                    if (was instanceof PDFArray) {
                        const at = new Map(was.asArray().map((r, i) => [copy.map.get(r), i])), kids = new Map(f.kids.map((r, i) => [at.has(r) ? at.get(r) : was.size() + i, r]));
                        if (part.at(f.o, 'Opt') instanceof PDFArray && part.at(f.o, 'FT') === N('Btn'))
                            for (let i = 0; i < was.size(); i++) if (!kids.has(i)) kids.set(i, doc.context.register(doc.context.obj({Type: 'Annot', Subtype: 'Widget', Rect: [0, 0, 0, 0], F: 2, Parent: f.ref})));
                        f.kids = [...kids].sort((a, b) => a[0] - b[0]).map(k => k[1]);
                    }
                    const d = dict(copy, f.o, ['Kids', 'Parent']);
                    d.set(N('Kids'), doc.context.obj(f.kids));
                    if (f.parent) d.set(N('Parent'), f.parent);
                    doc.context.assign(f.ref, d);
                    made.set(f, d);
                }
                const tops = copy.tops.map(t => ({ref: t.ref, d: t.box || made.get(t), name: part.at(t.o, 'T')}));
                const own = tops.map(t => isText(t.name) ? t.name.decodeText() : '');
                // what the whole form says about its letters each field now says for itself
                for (const t of tops) for (const k of ['DA', 'Q']) if (!t.d.has(N(k)) && isDict(af) && af.has(N(k))) t.d.set(N(k), value(copy, af.get(N(k))));
                if (own.some(n => names.has(n))) {
                    let n = count, name;
                    while (names.has(name = 'form' + n)) n++;
                    const over = doc.context.obj({T: PDFHexString.fromText(name), Kids: tops.map(t => t.ref)}), ref = doc.context.register(over);
                    for (const t of tops) t.d.set(N('Parent'), ref);
                    for (const d of [...copy.boxes, ...made.values()]) {        // sums ask for fields by name and would find the other form's
                        const aa = d.has(N('AA')) && d.lookup(N('AA'));
                        if (isDict(aa) && aa.has(N('C'))) { const less = PDFDict.fromMapWithContext(new Map(aa.entries()), doc.context); less.delete(N('C')); d.set(N('AA'), less); }
                    }
                    names.add(name);
                    all.push(ref);
                } else {
                    own.forEach(n => names.add(n));
                    all.push(...tops.map(t => t.ref));
                    const co = part.at(af, 'CO');
                    if (co instanceof PDFArray) for (const r of co.asArray()) if (copy.map.has(r)) order.push(copy.map.get(r));
                }
                if (!isDict(af)) { plain = true; continue; }
                if (part.at(af, 'NeedAppearances') === PDFBool.True) for (const x of [...copy.fields, ...copy.items.flatMap(i => i.annots)]) wants.add(x.ref);
                else plain = true;
                // Fonts for typing. Only those a field asks for: the others, often a megabyte, are for fields on pages left out.
                const res = part.at(af, 'DR'), dicts = [...copy.boxes, ...made.values()].filter(d => d.has(N('DA')) && isText(d.lookup(N('DA'))));
                const asked = new Set(['Helv', 'ZaDb']), other = new Map();
                for (const d of dicts) for (const m of bytesOf(d.lookup(N('DA'))).matchAll(/\/([^\s\/]+)/g)) asked.add(m[1]);
                if (isDict(res)) for (const [k, v] of res.entries()) {
                    const list = part.get(v), kind = k.decodeText();
                    if (!isDict(list)) continue;
                    dr = dr || doc.context.obj({});
                    if (!fonts[kind]) dr.set(k, fonts[kind] = doc.context.obj({}));
                    for (const [name, x] of list.entries()) {
                        let key = name;
                        if (kind === 'Font') {
                            if (!asked.has(bytesOf(name))) continue;
                            // most forms mean the same font by the same name; where not, the later one gets a new name
                            const base = String(part.at(part.get(x), 'BaseFont')), same = k => fonts[kind].has(k) && String(faces.get(k)) === base;
                            for (let n = 2; fonts[kind].has(key) && !same(key); n++) key = N(bytesOf(name) + '_' + n);
                            if (key !== name) other.set(bytesOf(name), bytesOf(key));
                            faces.set(key, base);
                        }
                        if (!fonts[kind].has(key)) fonts[kind].set(key, value(copy, x));
                    }
                }
                if (other.size) for (const d of dicts) {
                    const da = bytesOf(d.lookup(N('DA'))).replace(/\/([^\s\/]+)/g, (m, n) => other.has(n) ? '/' + other.get(n) : m);
                    d.set(N('DA'), PDFHexString.of([...da].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')));
                }
            }
            if (!all.length) return;
            const af = doc.context.obj({Fields: all});
            if (dr) af.set(N('DR'), dr);
            if (order.length) af.set(N('CO'), doc.context.obj(order));
            doc.catalog.set(N('AcroForm'), doc.context.register(af));
            // A form may leave it to the viewer to draw its answers, but the viewer then redraws those of every form. Beside others they are drawn here.
            if (wants.size && !(plain && drawn(wants))) af.set(N('NeedAppearances'), PDFBool.True);
        }

        function drawn(wants) {
            try {
                const font = doc.embedStandardFont(L.StandardFonts.Helvetica);
                for (const f of doc.getForm().getFields()) {
                    if (!wants.has(f.ref)) continue;
                    if (f instanceof L.PDFTextField || f instanceof L.PDFDropdown || f instanceof L.PDFOptionList) f.updateAppearances(font);
                    else if (f.needsAppearancesUpdate()) f.defaultUpdateAppearances(font);
                }
                return true;
            } catch (e) { return false; }                                      // letters Helvetica lacks: the viewer has to do it
        }

        // ---- bookmarks ----
        function outline(parts) {
            const top = [];
            for (const part of parts) {
                const copy = part.copies[0], seen = new Set(), whole = part.pages.every((_, i) => part.times[i]);
                const read = first => {
                    const items = [];
                    for (let o = part.get(first); isDict(o) && !seen.has(o); o = part.at(o, 'Next')) {
                        seen.add(o);
                        const kids = read(o.get(N('First'))), go = goes(copy, o), closed = part.at(o, 'Count');
                        const it = {o, copy, kids, dest: go && go.dest, closed: closed instanceof PDFNumber && closed.asNumber() < 0};
                        // the heading of a page left out goes, what stands below it moves up; one that only holds others together stays with them
                        if (whole || (go ? go.dest : kids.length || o.has(N('A')))) items.push(it); else items.push(...kids);
                    }
                    return items;
                };
                top.push(...read(part.at(part.at(part.src.catalog, 'Outlines'), 'First')));
            }
            if (!top.length) return;
            const root = doc.context.nextRef();
            const write = (items, parent) => {
                let shown = 0;
                items.forEach(it => { it.ref = doc.context.nextRef(); });
                items.forEach((it, i) => {
                    const d = dict(it.copy, it.o, ['Parent', 'Prev', 'Next', 'First', 'Last', 'Count', 'SE', ...(it.dest ? ['A', 'Dest'] : [])]);
                    d.set(N('Parent'), parent);
                    if (i) d.set(N('Prev'), items[i - 1].ref);
                    if (items[i + 1]) d.set(N('Next'), items[i + 1].ref);
                    if (it.dest) d.set(N('Dest'), it.dest);
                    if (it.kids.length) {
                        const n = write(it.kids, it.ref);
                        d.set(N('First'), it.kids[0].ref);
                        d.set(N('Last'), it.kids[it.kids.length - 1].ref);
                        d.set(N('Count'), PDFNumber.of(it.closed ? -n : n));
                        if (!it.closed) shown += n;
                    }
                    shown++;
                    doc.context.assign(it.ref, d);
                });
                return shown;
            };
            const count = write(top, root);
            doc.context.assign(root, doc.context.obj({Type: 'Outlines', First: top[0].ref, Last: top[top.length - 1].ref, Count: count}));
            doc.catalog.set(N('Outlines'), root);
        }

        // ---- layers ----
        function layers(parts) {
            const all = [], off = [], shown = [];
            for (const part of parts) {
                const props = part.at(part.src.catalog, 'OCProperties'), list = part.at(props, 'OCGs'), d = part.at(props, 'D');
                if (!(list instanceof PDFArray)) continue;
                const refs = k => { const a = part.at(d, k); return new Set(a instanceof PDFArray ? a.asArray() : []); };
                const on = refs('ON'), not = refs('OFF'), base = part.at(d, 'BaseState') === N('OFF');
                for (const r of list.asArray()) {
                    const ref = part.shared.get(r);
                    if (!ref) continue;
                    all.push(ref);
                    if (not.has(r) || base && !on.has(r)) off.push(ref);
                }
                const tree = a => {                                            // the list a viewer shows, without the layers of other pages
                    const out = [];
                    for (const v of a.asArray()) {
                        const o = part.get(v);
                        if (part.shared.has(v) && isDict(o)) out.push(part.shared.get(v));
                        else if (o instanceof PDFArray) { const t = tree(o); if (t.length) out.push(t); }
                        else if (isText(o)) out.push(o);
                    }
                    return out.some(x => !isText(x)) ? out : [];
                };
                const ord = part.at(d, 'Order');
                if (ord instanceof PDFArray) shown.push(...tree(ord));
            }
            if (all.length) doc.catalog.set(N('OCProperties'), doc.context.obj({OCGs: all, D: {OFF: off, Order: shown}}));
        }

        // ---- pictures and fonts ----
        // Some programs write one list for the whole document and give it to every page, or to every drawing on it. A page split off would bring
        // all pictures along, so where pages are left out each list keeps what the commands it serves name. If they cannot be read it stays whole.
        function resources(copy, commands, res) {
            const {part} = copy, r = part.get(res);
            if (part.whole === undefined) part.whole = part.pages.every((_, i) => part.times[i]);
            const used = !part.whole && isDict(r) && named(part, commands, r);
            if (!used) return value(copy, res);
            const lists = ['XObject', 'Font', 'Pattern', 'Properties', 'ExtGState', 'Shading', 'ColorSpace'];
            const d = PDFDict.withContext(doc.context);
            for (const [k, v] of r.entries()) {
                const list = part.get(v);
                if (!isDict(list) || !lists.includes(k.decodeText())) { d.set(k, value(copy, v)); continue; }
                const less = PDFDict.withContext(doc.context);
                for (const [name, x] of list.entries()) if (used.has(bytesOf(name)) || /^Default/.test(bytesOf(name))) less.set(name, value(copy, x));
                d.set(k, less);
            }
            return d;
        }
        function latin(bytes) {
            let s = '';
            for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
            return s;
        }
        function streams(part, contents) {
            const c = part.get(contents);
            return c instanceof PDFArray ? c.asArray().map(part.get) : c ? [c] : [];
        }
        // Every name that stands in the drawing commands, those of drawings without a list of their own included; null if one cannot be read.
        function named(part, commands, res) {
            const used = new Set(), queue = [...commands], seen = new Set();
            while (queue.length) {
                const s = queue.pop();
                if (seen.has(s) || !(s instanceof PDFStream)) continue;
                seen.add(s);
                let text;
                try { text = latin(s instanceof PDFRawStream ? L.decodePDFRawStream(s).decode() : s.getContents()); } catch (e) { return null; }
                for (const m of text.matchAll(/\/([^\x00\t\n\f\r ()<>[\]{}\/%]+)/g)) {
                    const name = m[1].replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
                    if (used.has(name)) continue;
                    used.add(name);
                    const mask = part.at(part.at(part.at(res, 'ExtGState'), name), 'SMask'), font = part.at(part.at(res, 'Font'), name);
                    for (const x of [part.at(part.at(res, 'XObject'), name), part.at(part.at(res, 'Pattern'), name), part.at(mask, 'G')])
                        if (x instanceof PDFStream && part.at(x.dict, 'Subtype') !== N('Image') && !x.dict.has(N('Resources'))) queue.push(x);
                    const glyphs = part.at(font, 'CharProcs');                 // letters drawn by commands
                    if (isDict(glyphs) && !font.has(N('Resources'))) queue.push(...glyphs.values().map(part.get));
                }
            }
            return used;
        }
    }
    // Does the file carry a signature that merging or splitting takes away?
    function signed(L, doc) {
        const N = s => L.PDFName.of(s), get = (d, k) => d instanceof L.PDFDict ? doc.context.lookup(d.get(N(k))) : undefined;
        const seen = new Set(), queue = [];
        const add = a => { if (a instanceof L.PDFArray) for (const r of a.asArray()) queue.push(doc.context.lookup(r)); };
        add(get(get(doc.catalog, 'AcroForm'), 'Fields'));
        while (queue.length) {
            const f = queue.pop();
            if (!(f instanceof L.PDFDict) || seen.has(f)) continue;
            seen.add(f);
            if (get(f, 'FT') === N('Sig') && get(f, 'V') instanceof L.PDFDict) return true;
            add(get(f, 'Kids'));
        }
        return false;
    }

    const api = {assemble, signed};
    if (typeof module !== 'undefined' && module.exports && !root.document && !root.importScripts) module.exports = api;
    else root.PdfPages = api;
})(typeof self !== 'undefined' ? self : globalThis);
