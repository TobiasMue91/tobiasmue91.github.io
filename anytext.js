/* Text files from Excel and older programs are read in their own letters, not as "M�ller".

     <script src="../anytext.js"></script>        in the head, right after the viewport tag, before the page's own scripts

   file.text() and FileReader.readAsText(file) take every file for UTF-8. Excel's plain "CSV", an old Notepad, an old web page or
   a .tex file from 2005 is in the code page of its country instead, and its accented letters came out as � without a word.
   With this script both calls find out first how a file is written; the page's own code stays as it is.
   In this order: a mark at the start; UTF-16 without one; valid UTF-8, a file with a few damaged bytes included; what an HTML, XML
   or LaTeX file says of itself; else the code page whose letters, read that way, look most like a language that used it.
   Only for a File the visitor chose or dropped: a Blob, a fetch() and readAsText(file, 'some-encoding') are left alone, and what is not
   text at all (zero bytes, control characters) comes out as it always did, so a page's own check for binary files still works.
   A page that reads the bytes itself calls anytext(bytes), which gives the name of the encoding for TextDecoder.
   DOS code pages other than the Russian one are not known to browsers and stay wrong.
   Test: npm run test:anytext */
(() => {
    // Accented or foreign letters of the languages that used each page, commonest first.
    const WEST = ['éàèêœçùâîôûëï', 'äüöß', 'áóíéñú¿¡ü', 'ãçáéóêíúõâàô', 'èàùòìé', 'åäöéæø', 'øåæéöü', 'ðáíöéþóæúý', 'éëïèöüó'];
    const RUSSIAN = 'оеаинтсрвлкмдпуяыьгзбчйхжшюцщэфъё';
    const PAGES = {
        'windows-1252': WEST,
        'windows-1250': ['ęąłóśżćńź', 'íáěéřščžýůúňťďó', 'áéöóőüíúű', 'čšžćđ', 'ăîâşţ', 'áíéčšžýúľťôňďäóĺŕ', 'ëç'],
        'windows-1254': ['ıüşğçöİâî'],
        'windows-1257': ['ėšųžįąūęč', 'āīēšņļūžģčķ', 'äõüöšž'],
        'windows-1251': [RUSSIAN, 'оаиніевртлсукдмпязьбгйчїхжцєшющфґ', 'аеиотнрсвлдкпмзъбгучяйщцжхшюфь', 'аиоенрсјтукдвмлпзгбчшцжћњљхђфџѓќѕ'],
        'windows-1253': ['αοιετσνηυρπκμςλάίόέώγδήωχθφύβξζψϊΐϋΰ'],
        'windows-1255': ['יוהלארתבשמנםכדחקעפסטגןץזךצף'],
        'windows-1256': ['اليمونرتبعدسفهكقحجشصخطذةأىزءغئضثظإؤآًٌٍَُِّْ', 'ایندرهمتسوبشکزفگخعقحجپلآچطصغضثظذژيك'],
        'windows-874': ['านรอกเงมยลวดทสตะปบคหแจพชขใไผโศธษณซฐฉภถฝฟั่้ีิื็ุู์ำๆ'],
        'koi8-r': [RUSSIAN],
        'ibm866': [RUSSIAN],
        'macintosh': WEST,
    };
    const LATIN = new Set(['windows-1252', 'windows-1250', 'windows-1254', 'windows-1257', 'macintosh']);
    // A file mostly comes from a computer like the visitor's own: where two pages fit equally well, theirs is taken.
    const HOME = {pl: 1250, cs: 1250, sk: 1250, hu: 1250, sl: 1250, hr: 1250, bs: 1250, ro: 1250, sq: 1250, tr: 1254, az: 1254, lt: 1257, lv: 1257, et: 1257,
        ru: 1251, uk: 1251, be: 1251, bg: 1251, mk: 1251, sr: 1251, el: 1253, he: 1255, ar: 1256, fa: 1256, ur: 1256, th: 874};
    const MARKS = '“”‘’„‚–—…«»‹›·°´¨€£§©®™\u00a0\u200e\u200f،؟؛־';
    const SIGNS = '¥¢¶•²³¹¼½¾×÷±µºª¬¦';       // in Latin pages, and not inside a word: there they are a ş or ą misread
    const fits = (b, enc) => { try { return new TextDecoder(enc, {fatal: true}).decode(b); } catch (e) { return null; } };

    // How much do the letters beyond ASCII look like this language? 0 is best.
    function likeness(text, letters, latin) {
        let sum = 0, n = 0, run = 0, seen = 0;
        for (let i = 0; i < text.length && n < 8000; i++) {
            const c = text[i];
            if (c < '\x80') { run = 0; continue; }
            n++;
            if (MARKS.includes(c)) { sum -= .5; run = 0; continue; }
            if (latin && SIGNS.includes(c)) { sum -= /[a-z]/i.test(text[i + 1] || ' ') && ('²³¹ºª'.includes(c) || /[a-z]/i.test(text[i - 1] || ' ')) ? 8 : .5; run = 0; continue; }
            const low = c.toLowerCase(), rank = letters.includes(c) ? letters.indexOf(c) : low.length === 1 ? letters.indexOf(low) : -1;
            run++; seen++;
            if (rank < 0) { sum -= 8; continue; }
            sum -= .12 * rank;
            const before = text[i - 1] || ' ';
            if (c !== low) sum -= before !== before.toUpperCase() ? 3 : .3;
            const after = text[i + 1] || ' ';
            if (latin ? run > 3 : /[a-z]/i.test(before) || /[a-z]/i.test(after)) sum -= 3;
            if (!latin && before < '\x80' && after < '\x80') sum -= 2;         // "10 × 20" is no Russian word
            if (low === 'þ' && /[a-z]/i.test(before)) sum -= 3;                 // begins a word in Icelandic; elsewhere it is a Turkish ş
        }
        return seen || latin && n ? sum / n : -9;
    }

    // Two bytes to a sign: how many of the pairs lie where that language keeps its everyday signs?
    function pairs(b, first, last, extra) {
        let all = 0, good = 0;
        for (let i = 0; i < b.length; i++) {
            if (b[i] < 0x80) continue;
            all++;
            if ((b[i] >= first && b[i] <= last) || extra.includes(b[i])) good++;
            i++;
        }
        return all ? good / all : 0;
    }

    // UTF-8 all the same, with a byte lost or a letter cut in half? In a code page, bytes hardly ever form a valid sequence by chance.
    function damaged(b) {
        let good = 0, bad = 0;
        for (let i = 0; i < b.length; i++) {
            if (b[i] < 0x80) continue;
            const more = b[i] >= 0xC2 && b[i] < 0xE0 ? 1 : b[i] >= 0xE0 && b[i] < 0xF0 ? 2 : b[i] >= 0xF0 && b[i] < 0xF5 ? 3 : 0;
            let k = 0;
            while (k < more && b[i + k + 1] >> 6 === 2) k++;
            if (more && k === more) good++; else bad++;
            i += k;
        }
        return good > 0 && good >= bad;
    }

    function east(b) {
        const kana = enc => { const t = fits(b, enc); return t !== null && !/[\uff61-\uff9f]{4}/.test(t) && (t.match(/[\u3040-\u30ff]/g) || []).length > (t.match(/[^\x00-\x7f]/g) || []).length * .3; };
        if (kana('shift_jis')) return 'shift_jis';
        if (kana('euc-jp')) return 'euc-jp';
        // Lone accented letters pass as pairs too, so most bytes must stand in rows of four and more.
        let row = 0, rows = 0, high = 0;
        for (const x of b) if (x >= 0x80) { high++; if (++row === 4) rows += 4; else if (row > 4) rows++; } else row = 0;
        if (rows <= high * .5) return '';
        if (fits(b, 'euc-kr') !== null && pairs(b, 0xB0, 0xC8, [0xA1, 0xA3]) > .97) return 'euc-kr';
        const gb = fits(b, 'gb18030') === null ? 0 : pairs(b, 0xB0, 0xD7, [0xA1, 0xA3]), big = fits(b, 'big5') === null ? 0 : pairs(b, 0xA4, 0xC6, [0xA1]);
        return Math.max(gb, big) > .9 ? big > gb ? 'big5' : 'gb18030' : '';
    }

    // <meta charset="…">, <?xml encoding="…"?>, \usepackage[…]{inputenc}
    function said(b) {
        const head = new TextDecoder('windows-1252').decode(b.subarray(0, 4096));
        const m = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)|<\?xml[^>]+encoding\s*=\s*["']([\w-]+)|\\usepackage\[(\w+)\]\{inputenc\}/i.exec(head);
        if (!m) return '';
        try { const enc = new TextDecoder({ansinew: 'cp1252', applemac: 'macintosh', utf8x: 'utf-8'}[m[3]] || m[1] || m[2] || m[3]).encoding; return /^utf/.test(enc) || fits(b, enc) === null ? '' : enc; } catch (e) { return ''; }
    }

    function anytext(bytes) {
        const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return 'utf-8';
        if (b[0] === 0xFF && b[1] === 0xFE) return 'utf-16le';
        if (b[0] === 0xFE && b[1] === 0xFF) return 'utf-16be';
        const head = b.subarray(0, 4000), zero = [0, 0];
        let control = 0;
        head.forEach((x, i) => { if (!x) zero[i % 2]++; else if (x < 9 || (x > 13 && x < 32 && x !== 27)) control++; });
        if (zero[0] + zero[1]) {        // English in UTF-16 is every other byte a zero; anything else with zeros is no text
            const [le, be] = [zero[1], zero[0]], most = Math.max(le, be);
            return most > head.length * .3 && Math.min(le, be) < most * .02 && !control ? le > be ? 'utf-16le' : 'utf-16be' : 'utf-8';
        }
        if (fits(b, 'utf-8') !== null || control > head.length * .02) return 'utf-8';
        // From the first line with such a letter on, 0.2 MB are enough to tell.
        const at = b.findIndex(x => x > 127), from = b.lastIndexOf(10, at) + 1, end = b.indexOf(10, from + 2e5);
        const part = b.subarray(from, end < 0 ? b.length : end);
        if (damaged(b)) return 'utf-8';
        const known = said(b) || east(part);
        if (known) return known;
        const home = 'windows-' + (HOME[(self.navigator && navigator.language || '').slice(0, 2).toLowerCase()] || 1252);
        let best = 'windows-1252', top = -Infinity;
        for (const enc in PAGES) {
            const text = new TextDecoder(enc).decode(part);
            for (const letters of PAGES[enc]) {
                const s = likeness(text, letters, LATIN.has(enc)) + (enc === home ? .3 : enc === 'macintosh' ? -.5 : 0);
                if (s > top + 1e-9) { top = s; best = enc; }
            }
        }
        return top < -3 ? 'utf-8' : best;      // like no language at all: a stray byte stays a visible �
    }
    self.anytext = anytext;

    const asText = FileReader.prototype.readAsText;
    File.prototype.text = async function () {
        const b = new Uint8Array(await this.arrayBuffer());
        return new TextDecoder(anytext(b)).decode(b);
    };
    FileReader.prototype.readAsText = function (file, encoding) {
        if (encoding || !(file instanceof File)) return asText.apply(this, arguments);
        const go = enc => asText.call(this, file, enc);
        file.arrayBuffer().then(b => go(anytext(b)), () => go());      // a file that cannot be read fails in the page's own onerror
    };
})();
