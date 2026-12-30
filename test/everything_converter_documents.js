// Office files, e-books and rich text for the `documents` suite of everything_converter.mjs, built in the page from their
// parts, so that each holds exactly what one of the checks looks for.
window.__buildDocuments = async () => {
    if (!window.JSZip) await loadLibrary(JSZIP_URL, 'JSZip');
    if (!window.XLSX) await loadLibrary('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'SheetJS');
    const zip = async (name, files) => {
        const z = new JSZip();
        for (const [path, text] of Object.entries(files)) z.file(path, text, path === 'mimetype' ? {compression: 'STORE'} : {});
        return new File([await z.generateAsync({type: 'arraybuffer', compression: 'DEFLATE'})], name);
    };
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 20;
    c.getContext('2d').fillRect(0, 0, 40, 20);
    const png = Uint8Array.from(atob(c.toDataURL().split(',')[1]), x => x.charCodeAt(0));
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', rels = list => `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
    const p = (t, style = '', more = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${more}</w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
    const field = code => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>77</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const row = cells => `<w:tr>${cells.map(t => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${p(t)}</w:tc>`).join('')}</w:tr>`;
    const size = (w, h, more = '') => `<w:sectPr>${more}<w:pgSz w:w="${w}" w:h="${h}"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr>`;
    const filler = n => Array.from({length: n}, (_, i) => p(`Line ${i + 1} of the body, long enough to fill the page and to run over onto the next one after a while.`)).join('');
    const word = body => ({
        '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
        '_rels/.rels': rels([['rId1', 'officeDocument', 'word/document.xml']]),
        'word/_rels/document.xml.rels': rels([['rId1', 'styles', 'styles.xml'], ['rId2', 'header', 'header1.xml'], ['rId3', 'footer', 'footer1.xml'], ['rId4', 'header', 'header2.xml']]),
        'word/styles.xml': `${X}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Standard"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style></w:styles>`,
        'word/header1.xml': `${X}<w:hdr ${W}>${p('Running head')}</w:hdr>`,
        'word/header2.xml': `${X}<w:hdr ${W}>${p('Letterhead')}</w:hdr>`,
        'word/footer1.xml': `${X}<w:ftr ${W}><w:p><w:r><w:t xml:space="preserve">Page </w:t></w:r>${field('PAGE')}<w:r><w:t xml:space="preserve"> of </w:t></w:r>${field('NUMPAGES')}</w:p></w:ftr>`,
        'word/document.xml': `${X}<w:document ${W}><w:body>${body}</w:body></w:document>`
    });
    const refs = '<w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/>';
    const out = {};
    // A heading that would stand alone at the foot of page 1, a table, a section turned sideways that inherits the head and foot.
    out.report = await zip('report.docx', word(p('Quarterly report Grüße', 'berschrift1') + `<w:p><w:r><w:t xml:space="preserve">Some </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>bold</w:t></w:r><w:r><w:t xml:space="preserve"> text, Привет, 日本</w:t></w:r></w:p>`
        + `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>${row(['Region', 'Sales'])}${row(['Zürich', '1,200'])}</w:tbl>`
        + `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9000"/></w:tabs></w:pPr><w:r><w:t>Chapter</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>42</w:t></w:r></w:p>`
        + filler(60) + `<w:p><w:pPr>${size(11906, 16838, refs)}</w:pPr></w:p>` + p('Sideways page') + size(16838, 11906)));
    // Its first page has a head of its own.
    out.letter = await zip('letter.docx', word(filler(70) + size(11906, 16838, '<w:headerReference w:type="first" r:id="rId4"/>' + refs).replace('</w:sectPr>', '<w:titlePg/></w:sectPr>')));
    // Headings at every place of the page: none may be the last thing on one.
    out.headings = await zip('headings.docx', word(Array.from({length: 40}, (_, i) => p(`Heading ${i + 1}`, 'berschrift1') + p('Two sentences below it. '.repeat(3 + i % 7))).join('') + size(11906, 16838)));
    out.columns = await zip('columns.docx', word(Array.from({length: 120}, (_, i) => p(`Item${i + 1} in a narrow column.`)).join('') + size(11906, 16838).replace('</w:sectPr>', '<w:cols w:num="2" w:space="720"/></w:sectPr>')));

    const O = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"';
    out.odt = await zip('letter.odt', {mimetype: 'application/vnd.oasis.opendocument.text', 'content.xml': `${X}<office:document-content ${O}><office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles><office:body><office:text><text:h text:outline-level="1">Open heading</text:h><text:p>Plain and <text:span text:style-name="T1">bold</text:span> words<text:s text:c="2"/>here.</text:p><text:list><text:list-item><text:p>first point</text:p></text:list-item></text:list><table:table><table:table-row><table:table-cell><text:p>Cell A</text:p></table:table-cell><table:table-cell><text:p>Cell B</text:p></table:table-cell></table:table-row></table:table></office:text></office:body></office:document-content>`});
    out.epub = await zip('book.epub', {
        mimetype: 'application/epub+zip',
        'META-INF/container.xml': `${X}<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
        'OEBPS/book.opf': `${X}<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>A Book</dc:title></metadata><manifest><item id="b" href="two.xhtml" media-type="application/xhtml+xml"/><item id="a" href="one.xhtml" media-type="application/xhtml+xml"/><item id="p" href="p.png" media-type="image/png"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`,
        'OEBPS/one.xhtml': `${X}<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><h1>Chapter the first</h1><p>It began.</p><img src="p.png" alt=""/></body></html>`,
        'OEBPS/two.xhtml': `${X}<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><h1>Chapter the second</h1><p>It ended.</p></body></html>`,
        'OEBPS/p.png': png
    });
    out.rtf = new File(["{\\rtf1\\ansi\\ansicpg1252{\\fonttbl{\\f0 Arial;}{\\f1\\fcharset2 Symbol;}}{\\colortbl;\\red200\\green0\\blue0;}{\\*\\generator Secret 1.0;}\\pard\\sa200{\\b Rich heading}\\par Gr\\'fc\\'dfe {\\cf1 red} \\u1055?\\u1088?\\par\\pard\\li360{\\f1\\'b7\\tab}point\\par\\trowd\\cellx3000\\cellx6000\\pard\\intbl Left\\cell Right\\cell\\row\\pard The end\\par}"], 'note.rtf');
    const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const shape = (id, x, y, t) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="s"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="4000000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"/><a:solidFill><a:srgbClr val="2E75B6"/></a:solidFill></p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr sz="2400"/><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp>`;
    const slide = s => `${X}<p:sld ${A}><p:cSld><p:spTree><p:nvGrpSpPr/><p:grpSpPr/>${s}</p:spTree></p:cSld></p:sld>`;
    out.pptx = await zip('talk.pptx', {
        '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
        'ppt/presentation.xml': `${X}<p:presentation ${A}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
        'ppt/_rels/presentation.xml.rels': rels([['rId1', 'slide', 'slides/slide1.xml'], ['rId2', 'slide', 'slides/slide2.xml']]),
        'ppt/embeddings/Sheet1.xlsx': 'PK xl/workbook.xml xl/worksheets/sheet1.xml', // the numbers of a chart do not make it a spreadsheet
        'ppt/slides/slide1.xml': slide(shape(2, 500000, 500000, 'Shown second')),
        'ppt/slides/slide2.xml': slide(shape(2, 500000, 500000, 'Shown first') + shape(3, 6000000, 4000000, 'Low right'))
    });
    const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet([['Day', 'Item', 'Price', 'ZIP'], [46082, 'Tea', 2.5, '01067'], [46083, 'Käse', 10, '80331']]);
    ws.A2.z = ws.A3.z = 'yyyy-mm-dd';
    ws.C2.z = ws.C3.z = '0.00';
    XLSX.utils.book_append_sheet(wb, ws, 'Sales');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Second'], ['sheet too']]), 'Costs');
    out.xlsx = new File([XLSX.write(wb, {type: 'array', bookType: 'xlsx', cellStyles: true})], 'book.xlsx');
    out.xls = new File([XLSX.write(wb, {type: 'array', bookType: 'biff8'})], 'book.xls');
    out.csv = new File([new Uint8Array([...'Name;Wert\r\n"M'].map(x => x.charCodeAt(0)).concat(0xFC, [...'ller; A";3,50\r\n'].map(x => x.charCodeAt(0))))], 'excel.csv');
    out.md = new File(['# A *heading*\n\nWords with **bold**.\n\n| A | B |\n|---|---|\n| 1 | 2 |\n'], 'notes.md');
    out.html = new File(['<h1>Hi</h1><script>window.top.__evil = 1</scr' + 'ipt><img src=x onerror="top.__evil=2"><img src="https://evil.example/a.png"><p style="background:url(https://evil.example/b.png)">words</p><link rel="stylesheet" href="https://evil.example/c.css"><a href="javascript:top.__evil=3">js</a> <a href="https://example.org/x">link</a>'], 'page.html');
    out.txt = new File(['A    table\n1    2\nПривет €\n'], 'plain.txt');
    const ole = new Uint8Array(1536);
    ole.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
    out.oldDoc = new File([ole], 'old.doc');
    out.locked = new File([ole], 'locked.docx');
    out.damaged = new File([(await out.letter.arrayBuffer()).slice(0, 1200)], 'damaged.docx');
    window.__D = out;
    return Object.keys(out);
};
// Converts one of them the way a visitor does and says what came out; a PDF as its pages with the place of every word.
window.__convertDocument = async (name, target, options = {}) => {
    resetAll();
    Object.assign(conversionOptions, options);
    await handleFiles([window.__D[name]]);
    const node = inputFiles[0], first = node.targetMime;
    if (target) updateFileTarget(node.id, target);
    await executeBatchChain();
    const r = {mime: node.mime, first, status: node.status, error: node.errorMsg, notes: node.notes, unknown: node.unknown, path: (getNodePath(node) || []).map(s => s.converter.id).join(' > ')};
    const blob = node.convertedBlob;
    if (blob && node.targetMime === 'application/pdf') {
        const pdf = await openPdf(blob);
        r.pages = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i), v = page.getViewport({scale: 1}), t = await page.getTextContent(), links = (await page.getAnnotations()).map(a => a.url).filter(Boolean);
            r.pages.push({w: Math.round(v.width), h: Math.round(v.height), links, words: t.items.filter(x => x.str.trim()).map(x => ({t: x.str, x: Math.round(x.transform[4]), y: Math.round(v.height - x.transform[5]), w: Math.round(x.width)}))});
        }
        r.text = r.pages.map(q => q.words.map(x => x.t).join(' ')).join('\n');
    } else if (blob && !/^image|zip|sheet/.test(node.targetMime)) r.text = await blob.text();
    else if (blob && /^image/.test(node.targetMime)) { const b = await createImageBitmap(blob); r.size = [b.width, b.height]; }
    else if (blob && window.XLSX) { try { r.sheets = XLSX.read(new Uint8Array(await blob.arrayBuffer()), {type: 'array'}).SheetNames; } catch (e) { /* not a workbook */ } }
    resetAll();
    return r;
};
