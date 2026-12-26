// pdfpages.js puts pages of PDFs together into a new one, for the PDF Merger, the PDF Splitter and the Everything Converter.
//   node test/pdfpages.mjs            # all of it, about 10 s
//   node test/pdfpages.mjs core       # Node alone
//
// core   PDFs made here, taken apart and put together, the result read back object by object: a page split off holds nothing of the
//        others, whatever points at them (links, bookmarks, fields, a list of pictures shared by all pages); links and bookmarks lead to
//        the right page after pages were left out, turned round or asked for twice, by page, by number and by name; two copies of one form
//        keep their own answers, fonts and looks; sums; buttons and their values; signatures; hidden layers; chains of 20,000 objects; the source is not changed.
// page   the real pages in Chromium, their libraries answered from node_modules: a merge and a split, downloaded and read back.
// Both need `npm i --no-save pdf-lib@1.17.1`, page also pdfjs-dist@3.11.174 and jszip@3.10.1 and Playwright's Chromium; without them they are skipped and say so.
// By hand, for a change to the copier: draw real PDFs before and after with other readers (December 2026: 345 from the source packages of
// pikepdf, pypdf, pdfminer.six, PyMuPDF and OCRmyPDF, page for page alike in MuPDF and PDFium), and look at a merged form in Chrome's own viewer.
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';

const need = createRequire(import.meta.url), ROOT = fileURLToPath(new URL('..', import.meta.url)), only = process.argv[2];
const optional = name => { try { return need(name); } catch { return null; } };
const L = optional('pdf-lib');
if (!L) { console.log('pdfpages: skipped, npm i --no-save pdf-lib@1.17.1'); process.exit(0); }
const P = need('../pdfpages.js');
const {PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFStream, PDFRawStream, PDFString} = L, N = s => PDFName.of(s);

// ---- PDFs to work on ----
const text = (d, s) => d.context.register(d.context.stream(`BT /F1 20 Tf 50 200 Td (${s}) Tj ET`));
async function plain(name, n, more = () => {}) {         // n pages, each of its own width, each with a text of its own
    const d = await PDFDocument.create({updateMetadata: false}), c = d.context;
    const font = c.register(c.obj({Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica'}));
    for (let i = 0; i < n; i++) {
        const p = d.addPage([300 + i, 400]);
        p.node.set(N('Contents'), text(d, `${name}-page-${i + 1}.`));
        p.node.set(N('Resources'), c.obj({Font: {F1: font}}));
        p.node.set(N('Annots'), c.obj([]));
    }
    await more(d, c, d.getPages());
    return d;
}
const annot = (d, page, o) => { const ref = d.context.register(d.context.obj({Type: 'Annot', Rect: [10, 10, 90, 30], F: 4, ...o})); page.node.Annots().push(ref); return ref; };
const look = (d, s) => d.context.register(d.context.stream(`BT /Helv 12 Tf (${s}) Tj ET`, {Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 80, 20]}));
async function book(n = 6) {
    return plain('book', n, (d, c, pages) => {
        const to = (i, y = 0) => [pages[i].ref, 'XYZ', 0, y, null];
        for (let i = 1; i < n; i++) annot(d, pages[0], {Subtype: 'Link', Dest: to(i, i)});
        annot(d, pages[1], {Subtype: 'Link', A: {S: 'GoTo', D: PDFString.of('there')}});                       // a named place in a tree
        annot(d, pages[1], {Subtype: 'Link', Dest: N('old')});                                                 // the older kind
        annot(d, pages[1], {Subtype: 'Link', Dest: [3, 'Fit']});                                               // a page by its number
        annot(d, pages[1], {Subtype: 'Link', A: {S: 'URI', URI: PDFString.of('https://example.com/')}});
        const leaf = c.register(c.obj({Names: [PDFString.of('there'), {D: to(4, 77)}]}));
        d.catalog.set(N('Names'), c.obj({Dests: {Kids: [leaf]}}));
        d.catalog.set(N('Dests'), c.obj({old: to(5)}));
        const root = c.nextRef(), refs = pages.map(() => c.nextRef());                                         // page 2 stands above 3 and 4
        const item = (i, parent, o) => c.assign(refs[i], c.obj({Title: PDFString.of(`Chapter ${i + 1}`), Parent: parent, Dest: to(i), ...o}));
        item(0, root, {Next: refs[1]});
        item(1, root, {Prev: refs[0], Next: refs[4], First: refs[2], Last: refs[3], Count: -2});
        item(2, refs[1], {Next: refs[3]}); item(3, refs[1], {Prev: refs[2]});
        item(4, root, {Prev: refs[1], Next: refs[5]}); item(5, root, {Prev: refs[4]});
        c.assign(root, c.obj({Type: 'Outlines', First: refs[0], Last: refs[5], Count: 4}));
        d.catalog.set(N('Outlines'), root);
    });
}
// A form: city on page 1, a sum over two fields, a choice whose two buttons lie on pages 1 and 2, a signature on page 2
async function application(who) {
    return plain('form ' + who, 2, (d, c, pages) => {
        const F = [], field = (page, o) => { const r = annot(d, page, {Subtype: 'Widget', P: page.ref, ...o}); if (!o.Parent) F.push(r); return r; };
        field(pages[0], {FT: 'Tx', T: PDFString.of('city'), V: PDFString.of('City of ' + who), AP: {N: look(d, 'City of ' + who)}});
        const sum = field(pages[0], {FT: 'Tx', T: PDFString.of('sum'), V: PDFString.of('7'), AA: {C: {S: 'JavaScript', JS: PDFString.of('AFSimple_Calculate("SUM", ["a"])')}, F: {S: 'JavaScript', JS: PDFString.of('format')}}});
        const choice = c.nextRef();
        const kids = pages.map((p, i) => field(p, {Parent: choice, AS: i ? 'Off' : 'Yes', AP: {N: {Yes: look(d, `${who} button on page ${i + 1}`)}}}));
        c.assign(choice, c.obj({FT: 'Btn', T: PDFString.of('choice'), V: 'Yes', Kids: kids}));
        F.push(choice);
        field(pages[1], {FT: 'Sig', T: PDFString.of('sign'), V: {Type: 'Sig', Contents: PDFString.of('SEAL-' + who)}, AP: {N: look(d, 'Signed by ' + who)}});
        annot(d, pages[1], {Subtype: 'Link', A: {S: 'ResetForm', Fields: [F[0]]}});
        d.catalog.set(N('AcroForm'), c.obj({Fields: F, CO: [sum], DA: PDFString.of('/Helv 0 Tf 0 g'), NeedAppearances: true, SigFlags: 3,
            DR: {Font: {Helv: c.register(c.obj({Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica'})), Big: c.register(c.stream('x'.repeat(5000)))}}}));
    });
}

// ---- reading a result, after it was written and opened again ----
const reopen = async d => PDFDocument.load(await d.save({updateFieldAppearances: false}), {updateMetadata: false});
const load = async d => PDFDocument.load(await d.save({updateFieldAppearances: false}), {updateMetadata: false});
const put = async (sources, steps) => reopen(P.assemble(L, sources, steps));
const all = (id, d) => d.getPageIndices().map(page => ({id, page}));
const words = d => {                                   // every stream and every string of the file, used or not
    let s = '';
    for (const [, o] of d.context.enumerateIndirectObjects()) {
        if (o instanceof PDFRawStream && !/Image/.test(String(o.dict.get(N('Subtype'))))) s += Buffer.from(L.decodePDFRawStream(o).decode()).toString('latin1') + '\n';
        else s += String(o) + '\n';
    }
    return s;
};
const pagesInFile = d => d.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFDict && o.get(N('Type')) === N('Page')).length;
const has = (d, dict, k) => d.context.lookup(dict.get(N(k)));
const target = (d, dest) => { const a = d.context.lookup(dest); return a ? d.getPages().findIndex(p => p.ref === a.get(0)) + 1 : undefined; };
const links = (d, i) => (d.getPages()[i].node.Annots()?.asArray() || []).map(r => d.context.lookup(r)).filter(a => a.get(N('Subtype')) === N('Link'))
    .map(a => { const act = has(d, a, 'A'); return act.get(N('S')) === N('GoTo') ? target(d, act.get(N('D'))) : act.get(N('S')).decodeText(); });
const tree = (d, node = d.catalog.lookup(N('Outlines'))) => {
    const out = [];
    for (let o = node && has(d, node, 'First'), prev; o; prev = o, o = has(d, o, 'Next')) {
        assert.equal(has(d, o, 'Parent'), node); assert.equal(has(d, o, 'Prev'), prev);
        const kids = o.has(N('First')) ? [tree(d, o)] : [];
        out.push([o.lookup(N('Title')).decodeText(), target(d, o.get(N('Dest'))), ...kids]);
        if (!o.has(N('Next'))) assert.equal(has(d, node, 'Last'), o);
    }
    return out;
};
function fields(d) {                                   // {full name: {value, pages its boxes lie on}}, and that every box and field know each other
    const out = {}, af = d.catalog.lookup(N('AcroForm'));
    const walk = (ref, name, parent) => {
        const f = d.context.lookup(ref), t = f.lookup(N('T')), full = t ? (name ? name + '.' : '') + t.decodeText() : name;
        assert.equal(f.get(N('Parent')) || null, parent);
        const v = f.lookup(N('V'));
        if (t && f.has(N('FT'))) out[full] = {value: v && v.decodeText(), on: []};
        if (f.get(N('Subtype')) === N('Widget')) {
            const page = d.getPages().findIndex(p => p.node.Annots()?.asArray().includes(ref));
            assert.equal(f.get(N('P')), d.getPages()[page].ref);
            out[full].on.push(page + 1);
        }
        for (const k of f.lookup(N('Kids'))?.asArray() || []) walk(k, full, ref);
    };
    for (const r of af?.lookup(N('Fields')).asArray() || []) walk(r, '', null);
    return out;
}

async function core() {
    const six = await load(await book()), before = six.context.enumerateIndirectObjects().map(([r, o]) => r + String(o)).join();

    // one page alone: nothing of the others, though it links to them all
    for (let i = 0; i < 6; i++) {
        const d = await put({a: six}, [{id: 'a', page: i}]), w = words(d);
        assert.equal(pagesInFile(d), 1);
        assert.deepEqual(w.match(/book-page-\d/g), [`book-page-${i + 1}`]);
        assert.deepEqual(links(d, 0), i === 1 ? ['URI'] : []);
        assert.deepEqual(tree(d), [[`Chapter ${i + 1}`, 1]]);
        assert.equal(d.getPages()[0].getWidth(), 300 + i);
    }
    // links and bookmarks follow the pages
    assert.deepEqual(links(await put({a: six}, all('a', six)), 0), [2, 3, 4, 5, 6]);
    const whole = await put({a: six}, all('a', six));
    assert.deepEqual(links(whole, 1), [5, 6, 4, 'URI']);
    assert.deepEqual(tree(whole), [['Chapter 1', 1], ['Chapter 2', 2, [['Chapter 3', 3], ['Chapter 4', 4]]], ['Chapter 5', 5], ['Chapter 6', 6]]);
    const top = whole.catalog.lookup(N('Outlines'));
    assert.equal(top.lookup(N('Count')).asNumber(), 4, 'a folded bookmark stays folded');
    const back = await put({a: six}, [5, 3, 1, 0].map(page => ({id: 'a', page})));
    assert.deepEqual(links(back, 3), [3, 2, 1]);
    assert.deepEqual(links(back, 2), [1, 2, 'URI'], 'the named place on page 5 is gone');
    const under = await put({a: six}, [0, 2, 3].map(page => ({id: 'a', page})));
    assert.deepEqual(tree(under), [['Chapter 1', 1], ['Chapter 3', 2], ['Chapter 4', 3]], 'below a heading that is gone the others move up');
    // two files, between each other, one page turned, one asked for twice
    const three = await load(await book(6)), mixed = await put({a: six, b: three}, [{id: 'a', page: 0}, {id: 'b', page: 0}, {id: 'b', page: 4, rotate: 90}, {id: 'a', page: 4}, {id: 'a', page: 0, rotate: -90}]);
    assert.deepEqual([0, 1, 4].map(i => links(mixed, i)), [[4], [3], [4]]);
    assert.deepEqual(mixed.getPages().map(p => p.getRotation().angle), [0, 0, 90, 0, 270]);
    assert.equal(six.context.enumerateIndirectObjects().map(([r, o]) => r + String(o)).join(), before, 'the source is not changed');
    assert.throws(() => P.assemble(L, {a: six}, [{id: 'a', page: 6}]), /no page 7/);

    // forms
    const ann = await load(await application('Ann')), bob = await load(await application('Bob'));
    assert.equal(P.signed(L, ann), true); assert.equal(P.signed(L, six), false);
    const one = await put({a: ann}, all('a', ann));
    assert.deepEqual(fields(one), {city: {value: 'City of Ann', on: [1]}, sum: {value: '7', on: [1]}, choice: {value: 'Yes', on: [1, 2]}});
    const form = one.catalog.lookup(N('AcroForm'));
    assert.equal(form.lookup(N('CO')).size(), 1); assert.equal(form.lookup(N('NeedAppearances')), L.PDFBool.True);
    assert.deepEqual(form.lookup(N('DR')).lookup(N('Font')).keys().map(k => k.decodeText()), ['Helv'], 'only fonts a field asks for');
    assert.ok(!/SEAL|\/Sig\b/.test(words(one)) && /Signed by Ann/.test(words(one)), 'the signature is a picture now');
    const both = await put({a: ann, b: bob}, [...all('a', ann), ...all('b', bob)]);
    const f = fields(both);
    assert.deepEqual(Object.keys(f), ['city', 'sum', 'choice', 'form2.city', 'form2.sum', 'form2.choice']);
    assert.deepEqual([f.city.value, f['form2.city'].value, f['form2.city'].on, f['form2.choice'].on], ['City of Ann', 'City of Bob', [3], [3, 4]]);
    assert.equal(both.catalog.lookup(N('AcroForm')).lookup(N('CO')).size(), 1);
    assert.equal(words(both).match(/AFSimple_Calculate/g).length, 1, 'the second form no longer adds up the first one');
    assert.equal(words(both).match(/\(format\)/g).length, 2);
    const twice = fields(await put({a: ann}, [{id: 'a', page: 0}, {id: 'a', page: 0}]));
    assert.deepEqual([twice.city.on, twice['form2.city'].on], [[1], [2]]);
    const second = await put({a: ann}, [{id: 'a', page: 1}]), w = words(second);
    assert.ok(!/City of Ann|button on page 1|form Ann-page-1/.test(w), 'no answer from the page left out'); assert.deepEqual(fields(second), {choice: {value: 'Yes', on: [1]}});
    // roads to a page left out that are no links: what a program noted, a field above its boxes, a box that does not say what it is
    const odd = await load(await plain('odd', 2, (d, c, pages) => {
        const above = c.nextRef(), box = c.register(c.obj({Subtype: 'Widget', Rect: [0, 0, 9, 9], Parent: above, V: PDFString.of('SECRET box')}));
        const note = c.register(c.obj({Subtype: 'Text', Rect: [0, 0, 9, 9], Contents: PDFString.of('SECRET note')}));
        c.assign(above, c.obj({T: PDFString.of('above'), FT: 'Tx', V: PDFString.of('SECRET field'), Kids: [box]}));
        pages[0].node.set(N('Annots'), c.obj([box, note]));
        pages[1].node.set(N('PieceInfo'), c.obj({Seen: {Page: pages[0].ref}}));
        annot(d, pages[1], {Subtype: 'Screen', A: {S: 'Hide', T: above}, AA: {E: {S: 'Hide', T: note}}});
    }));
    const odd2 = await put({a: odd}, [{id: 'a', page: 1}]);
    assert.equal(pagesInFile(odd2), 1); assert.ok(!/SECRET|odd-page-1/.test(words(odd2)));
    // a list of pictures that hangs on a drawing, not on the page
    const inner = await load(await plain('inner', 2, (d, c, pages) => {
        const list = c.obj({XObject: {}}), ref = c.register(list);
        pages.forEach((p, i) => {
            list.lookup(N('XObject')).set(N('In' + i), c.register(c.stream(`BT (SECRET${i}) Tj ET`, {Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9]})));
            p.node.set(N('Resources'), c.obj({XObject: {Out: c.register(c.stream(`/In${i} Do`, {Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9], Resources: ref}))}}));
            p.node.set(N('Contents'), c.register(c.stream('/Out Do')));
        });
    }));
    assert.deepEqual(words(await put({a: inner}, [{id: 'a', page: 1}])).match(/SECRET\d/g), ['SECRET1']);

    // what buttons stand for goes by their place in the list: it stays when a page goes or the order changes
    const pay = await load(await plain('pay', 3, (d, c, pages) => {
        const f = c.nextRef(), kids = pages.map((p, i) => annot(d, p, {Subtype: 'Widget', Parent: f, AS: 'Off', AP: {N: {['' + i]: look(d, 'x')}}}));
        c.assign(f, c.obj({FT: 'Btn', Ff: 32768, T: PDFString.of('pay'), Opt: ['Cash', 'Card', 'Cheque'].map(t => PDFString.of(t)), Kids: kids}));
        d.catalog.set(N('AcroForm'), c.obj({Fields: [f]}));
    }));
    for (const [pages, want] of [[[1, 2], [0, 1, 2]], [[2, 1, 0], [3, 2, 1]]]) {
        const d = await put({a: pay}, pages.map(page => ({id: 'a', page})));
        const kids = d.catalog.lookup(N('AcroForm')).lookup(N('Fields')).lookup(0).lookup(N('Kids')).asArray();
        assert.deepEqual(kids.map(r => d.getPages().findIndex(p => p.node.Annots().asArray().includes(r)) + 1), want);
    }

    // a page used twice: the button of the second copy empties the second copy, though both share one action in the source
    const reset = await load(await plain('reset', 1, (d, c, [p]) => {
        const f = annot(d, p, {Subtype: 'Widget', FT: 'Tx', T: PDFString.of('t')});
        annot(d, p, {Subtype: 'Widget', FT: 'Btn', T: PDFString.of('clear'), A: c.register(c.obj({S: 'ResetForm', Fields: c.register(c.obj([f]))}))});
    }));
    const two = await put({a: reset}, [{id: 'a', page: 0}, {id: 'a', page: 0}]);
    for (const p of two.getPages()) { const [f, b] = p.node.Annots().asArray(); assert.equal(two.context.lookup(b).lookup(N('A')).lookup(N('Fields')).get(0), f); }

    // two forms that mean different fonts by one name, and one of them leaves the drawing of its answers to the viewer
    const face = (base, need, value = 'typed') => plain(base, 1, (d, c, [p]) => {
        const f = annot(d, p, {Subtype: 'Widget', FT: 'Tx', T: PDFString.of(base), V: PDFString.of(value), DA: PDFString.of('/F1 12 Tf 0 g'), ...(need ? {} : {AP: {N: look(d, 'drawn')}})});
        d.catalog.set(N('AcroForm'), c.obj({Fields: [f], DR: {Font: {F1: {Type: 'Font', Subtype: 'Type1', BaseFont: base}}}, ...(need ? {NeedAppearances: true} : {})}));
    });
    const times = await load(await face('Times-Roman', false)), courier = await load(await face('Courier', true)), faces = await put({a: times, b: courier}, [{id: 'a', page: 0}, {id: 'b', page: 0}]);
    const boxes = faces.getPages().map(p => p.node.Annots().lookup(0)), known = faces.catalog.lookup(N('AcroForm')).lookup(N('DR')).lookup(N('Font'));
    assert.deepEqual(['F1', 'F1_2'].map(k => known.lookup(N(k)).get(N('BaseFont'))), [N('Times-Roman'), N('Courier')]);
    assert.ok(faces.catalog.lookup(N('AcroForm')).get(N('NeedAppearances')) === undefined, 'or a viewer draws the first form anew as well');
    assert.match(Buffer.from(L.decodePDFRawStream(boxes[0].lookup(N('AP')).lookup(N('N'))).decode()).toString(), /drawn/);
    assert.ok(boxes[1].lookup(N('AP')).lookup(N('N')) instanceof PDFStream, 'the second one is drawn here');
    const greek = await put({a: times, b: await load(await face('Courier', true, 'x').then(d => { d.getPages()[0].node.Annots().lookup(0).set(N('V'), L.PDFHexString.fromText('\u0391\u03b8')); return d; }))}, [{id: 'a', page: 0}, {id: 'b', page: 0}]);
    assert.equal(greek.catalog.lookup(N('AcroForm')).get(N('NeedAppearances')), L.PDFBool.True, 'letters that cannot be drawn here are left to the viewer');

    // a form in no form at all, as this site's own merger wrote them until December 2026
    ann.catalog.delete(N('AcroForm'));
    assert.deepEqual(Object.keys(fields(await put({a: ann}, all('a', ann)))), ['city', 'sum', 'choice']);

    // one list of pictures and layers for all pages
    const shared = await load(await plain('list', 3, (d, c, pages) => {
        const image = i => c.register(PDFRawStream.of(c.obj({Type: 'XObject', Subtype: 'Image', Width: 50, Height: 50, ColorSpace: 'DeviceGray', BitsPerComponent: 8}), new Uint8Array(2500).fill(65 + i)));
        const draft = c.register(c.obj({Type: 'OCG', Name: PDFString.of('Draft')})), seen = c.register(c.obj({Type: 'OCG', Name: PDFString.of('Seen')}));
        const names = ['A', 'B c', 'C'], res = c.obj({XObject: {}, Properties: {L0: draft, L1: seen}});
        names.forEach((n, i) => res.lookup(N('XObject')).set(N(n), image(i)));
        res.lookup(N('XObject')).set(N('Inner'), c.register(c.stream('/C Do', {Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 9, 9]})));       // finds C in the page's list
        const ref = c.register(res);
        ['/A Do /OC /L0 BDC EMC', '/B#20c Do /OC /L1 BDC EMC', '/Inner Do'].forEach((s, i) => { pages[i].node.set(N('Resources'), ref); pages[i].node.set(N('Contents'), c.register(c.stream(s))); });
        d.catalog.set(N('OCProperties'), c.obj({OCGs: [draft, seen], D: {OFF: [draft], Order: [draft, seen]}}));
    }));
    const pictures = d => d.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFStream && o.dict.get(N('Subtype')) === N('Image')).map(([, o]) => String.fromCharCode(o.getContents()[0])).join('');
    for (const [i, want] of ['A', 'B', 'C'].entries()) assert.equal(pictures(await put({a: shared}, [{id: 'a', page: i}])), want);
    assert.equal(pictures(await put({a: shared}, all('a', shared))).length, 3, 'a picture once, however many pages use it');
    const off = d => { const p = d.catalog.lookup(N('OCProperties')); return p && [p.lookup(N('OCGs')).size(), p.lookup(N('D')).lookup(N('OFF')).size()]; };
    assert.deepEqual([off(await put({a: shared}, [{id: 'a', page: 0}])), off(await put({a: shared}, [{id: 'a', page: 1}])), off(await put({a: shared}, [{id: 'a', page: 2}]))], [[1, 1], [1, 0], undefined]);

    // values written higher up in the page tree, and a chain that would overflow a recursion
    const deep = await load(await plain('deep', 2, (d, c, pages) => {
        const root = d.catalog.lookup(N('Pages'));
        root.set(N('MediaBox'), c.obj([0, 0, 123, 45])); root.set(N('Rotate'), L.PDFNumber.of(90));
        pages.forEach(p => p.node.delete(N('MediaBox')));
        let next = c.register(c.obj({End: true}));
        for (let i = 0; i < 20000; i++) next = c.register(c.obj({Next: next}));
        pages[0].node.set(N('PieceInfo'), next);
    }));
    const d0 = await put({a: deep}, all('a', deep));
    assert.deepEqual(d0.getPages().map(p => [p.getWidth(), p.getRotation().angle]), [[123, 90], [123, 90]]);
    assert.ok(d0.context.enumerateIndirectObjects().length > 20000);
    console.log('core: ok');
}

async function page() {
    const pw = optional('playwright') || optional('/usr/local/lib/node_modules/playwright'), lib = {'pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js', 'pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'jszip.min.js': 'jszip/dist/jszip.min.js'};
    const missing = !pw ? 'Playwright' : Object.values(lib).find(f => !existsSync(join(ROOT, 'node_modules', f)));
    if (missing) return console.log(`page: skipped, ${missing} is not here`);
    const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp'};
    const server = createServer((q, r) => {
        const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (!f.startsWith(ROOT) || !existsSync(f) || !extname(f)) return r.writeHead(404).end();
        r.writeHead(200, {'content-type': TYPES[extname(f)] || 'application/octet-stream'}).end(readFileSync(f));
    });
    await new Promise(go => server.listen(0, '127.0.0.1', go));
    const base = `http://127.0.0.1:${server.address().port}/`, browser = await pw.chromium.launch();
    const open = async path => {
        const context = await browser.newContext(), p = await context.newPage(), errors = [];
        p.on('pageerror', e => errors.push(e.message));
        await context.route(u => u.hostname !== '127.0.0.1' && /^http/.test(u.protocol), r => {
            const f = lib[r.request().url().split('/').pop()];
            return f ? r.fulfill({contentType: 'text/javascript', body: readFileSync(join(ROOT, 'node_modules', f)), headers: {'access-control-allow-origin': '*'}}) : r.abort();
        });
        await p.goto(base + path);
        return {p, errors};
    };
    const file = async (name, d) => ({name, mimeType: 'application/pdf', buffer: Buffer.from(await d.save({updateFieldAppearances: false}))});
    const saved = async (p, click) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); return PDFDocument.load(readFileSync(await d.path()), {updateMetadata: false}); };
    try {
        await Promise.all([(async () => {
            const {p, errors} = await open('tools/pdf_merger.html');
            await p.setInputFiles('#pick', [await file('ann.pdf', await application('Ann')), await file('bob.pdf', await application('Bob')), await file('book.pdf', await book())]);
            await p.waitForFunction(() => /10 pages/.test(document.querySelector('#count').textContent));
            assert.match(await p.textContent('#files'), /digitally signed: merging keeps the picture/);
            await p.locator('#files input').nth(2).fill('1, 5');
            const d = await saved(p, () => p.click('#dl'));
            assert.equal(d.getPageCount(), 6); assert.equal(pagesInFile(d), 6);
            assert.deepEqual([fields(d).city.value, fields(d)['form2.city'].value], ['City of Ann', 'City of Bob']);
            assert.deepEqual(links(d, 4), [6]); assert.deepEqual(tree(d), [['Chapter 1', 5], ['Chapter 5', 6]]);
            assert.deepEqual(errors, []);
        })(), (async () => {
            const {p, errors} = await open('tools/pdf_splitter.html#extract');
            await p.setInputFiles('input[type=file]', await file('book.pdf', await book()));
            await p.waitForFunction(() => /^6 pages/.test(document.querySelector('#meta').textContent));
            await p.fill('#q', '1');
            const d = await saved(p, () => p.click('#dl'));
            assert.equal(pagesInFile(d), 1); assert.deepEqual(words(d).match(/book-page-\d/g), ['book-page-1']);
            assert.deepEqual(errors, []);
        })(), (async () => {
            const {p, errors} = await open('tools/everything_converter.html');
            const files = [await file('ann.pdf', await application('Ann')), await file('bob.pdf', await application('Bob'))].map(f => [...f.buffer]);
            const bytes = await p.evaluate(async files => [...new Uint8Array(await (await mergeBlobs(files.map(f => ({targetMime: 'application/pdf', convertedBlob: new Blob([new Uint8Array(f)])})))).arrayBuffer())], files);
            const d = await PDFDocument.load(new Uint8Array(bytes), {updateMetadata: false});
            assert.equal(d.getPageCount(), 4); assert.equal(fields(d)['form2.city'].value, 'City of Bob');
            assert.deepEqual(errors, []);
        })()]);
        console.log('page: ok');
    } finally { await browser.close(); server.close(); }
}

if (!only || only === 'core') await core();
if (!only || only === 'page') await page();
